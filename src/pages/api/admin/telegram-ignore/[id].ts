
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createClient } from "@supabase/supabase-js";

export const prerender = false;

const ADMIN_KEY = "garage88";

function getRequiredEnv(name: string): string {
  const cloudflareValue =
    (env as Record<string, unknown>)[name];

  if (
    typeof cloudflareValue === "string" &&
    cloudflareValue.trim()
  ) {
    return cloudflareValue.trim();
  }

  const localValue =
    (import.meta.env as Record<string, unknown>)[name];

  if (
    typeof localValue === "string" &&
    localValue.trim()
  ) {
    return localValue.trim();
  }

  throw new Error(`Missing server environment: ${name}`);
}

function getSupabase() {
  return createClient(
    getRequiredEnv("SUPABASE_URL"),
    getRequiredEnv("SUPABASE_SERVICE_KEY"),
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    }
  );
}

function getR2Bucket(): R2BucketBinding {
  const bucket = (env as Record<string, unknown>)
    .R2_BUCKET as R2BucketBinding | undefined;

  if (!bucket) {
    throw new Error("R2_BUCKET binding tidak tersedia.");
  }

  return bucket;
}

export const POST: APIRoute = async ({ params, request }) => {
  const inputId = params.id ?? "";

  try {
    if (!inputId) {
      return Response.json(
        { ok: false, error: "ID draft tidak ditemukan." },
        { status: 400 }
      );
    }

    const form = await request.formData();

    if (String(form.get("key") ?? "") !== ADMIN_KEY) {
      return Response.json(
        { ok: false, error: "Akses admin tidak valid." },
        { status: 403 }
      );
    }

    if (String(form.get("confirm") ?? "") !== "DELETE_STAGING") {
      return Response.json(
        { ok: false, error: "Konfirmasi penghapusan tidak valid." },
        { status: 400 }
      );
    }

    const supabase = getSupabase();
    const bucket = getR2Bucket();

    const { data: draft, error: draftError } = await supabase
      .from("telegram_car_inputs")
      .select("id, status, review_decision, publish_status, cleanup_status")
      .eq("id", inputId)
      .single();

    if (draftError || !draft) {
      throw new Error("Draft Telegram tidak ditemukan.");
    }

    if (
      draft.review_decision !== "IGNORE_REPOST" ||
      draft.status !== "NEEDS_REVIEW"
    ) {
      throw new Error(
        "Draft bukan IGNORE_REPOST yang masih dapat diproses."
      );
    }

    if (draft.publish_status === "PUBLISHED") {
      throw new Error(
        "Draft sudah dipublikasikan. Penghapusan ditolak."
      );
    }

    if (draft.cleanup_status === "COMPLETED") {
      return Response.json({
        ok: true,
        already_completed: true,
        message: "Foto staging sudah pernah dibersihkan.",
      });
    }

    const { error: startError } = await supabase
      .from("telegram_car_inputs")
      .update({
        cleanup_status: "PROCESSING",
        cleanup_error: null,
      })
      .eq("id", inputId)
      .eq("review_decision", "IGNORE_REPOST")
      .eq("status", "NEEDS_REVIEW");

    if (startError) {
      throw new Error(startError.message);
    }

    try {
      const prefix = `telegram-staging/${inputId}/`;
      let cursor: string | undefined;

      do {
        const page = await bucket.list({
          prefix,
          cursor,
          limit: 1000,
        });

        const keys = page.objects.map((item) => item.key);

        if (keys.length > 0) {
          await bucket.delete(keys);
        }

        cursor = page.truncated ? page.cursor : undefined;

        if (page.truncated && !cursor) {
          throw new Error(
            "R2 mengembalikan halaman terpotong tanpa cursor."
          );
        }
      } while (cursor);

      const { error: imageDeleteError } = await supabase
        .from("telegram_car_input_images")
        .delete()
        .eq("input_id", inputId);

      if (imageDeleteError) {
        throw new Error(
          `Gagal menghapus record foto: ${imageDeleteError.message}`
        );
      }

      const { error: completeError } = await supabase
        .from("telegram_car_inputs")
        .update({
          cleanup_status: "COMPLETED",
          cleanup_error: null,
          cleanup_completed_at: new Date().toISOString(),
        })
        .eq("id", inputId)
        .eq("review_decision", "IGNORE_REPOST");

      if (completeError) {
        throw new Error(completeError.message);
      }

      return Response.json({
        ok: true,
        deleted: true,
        message: "Foto staging berhasil dihapus.",
      });
    } catch (cleanupError) {
      const message =
        cleanupError instanceof Error
          ? cleanupError.message
          : String(cleanupError);

      await supabase
        .from("telegram_car_inputs")
        .update({
          cleanup_status: "FAILED",
          cleanup_error: message.slice(0, 2000),
        })
        .eq("id", inputId);

      throw cleanupError;
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : String(error);

    console.error("telegram-ignore:", message);

    return Response.json(
      { ok: false, error: message },
      { status: 500 }
    );
  }
};
