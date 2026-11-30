import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createClient } from "@supabase/supabase-js";

export const prerender = false;

const ADMIN_KEY = "garage88";
const MAX_LIVE_PHOTOS = 10;

type R2ObjectBody = {
  arrayBuffer: () => Promise<ArrayBuffer>;
  httpMetadata?: {
    contentType?: string;
  };
};

type R2BucketBinding = {
  get: (key: string) => Promise<R2ObjectBody | null>;

  put: (
    key: string,
    value: Uint8Array,
    options?: {
      httpMetadata?: {
        contentType?: string;
        cacheControl?: string;
      };
    }
  ) => Promise<unknown>;

  list: (options?: {
    prefix?: string;
    cursor?: string;
    limit?: number;
  }) => Promise<{
    objects: Array<{ key: string }>;
    truncated: boolean;
    cursor?: string;
  }>;

  delete: (keys: string | string[]) => Promise<void>;
};

type StagingImage = {
  id: string;
  photo_sequence: number;
  upload_status: string;
  staging_object_key: string | null;
  r2_object_key: string | null;
  r2_public_url: string | null;
  is_selected: boolean;
};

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

function getExtension(
  objectKey: string,
  contentType: string
): string {
  const match = objectKey.match(/\.([a-zA-Z0-9]+)$/);

  if (match) {
    const extension = match[1].toLowerCase();

    if (["jpg", "jpeg", "png", "webp", "avif"].includes(extension)) {
      return extension === "jpeg" ? "jpg" : extension;
    }
  }

  switch (contentType.toLowerCase()) {
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    case "image/avif":
      return "avif";
    default:
      return "jpg";
  }
}

async function cleanupStaging(
  inputId: string,
  supabase: ReturnType<typeof getSupabase>,
  bucket: R2BucketBinding
): Promise<{ ok: boolean; error?: string }> {
  const prefix = `telegram-staging/${inputId}/`;

  try {
    await supabase
      .from("telegram_car_inputs")
      .update({
        cleanup_status: "PROCESSING",
        cleanup_error: null,
      })
      .eq("id", inputId)
      .eq("publish_status", "PUBLISHED");

    // Hapus seluruh object staging, termasuk foto cadangan.
    // Pagination diperlukan jika jumlah object melebihi batas list.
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

    // Hapus child rows setelah semua object staging berhasil dihapus.
    const { error: imageDeleteError } = await supabase
      .from("telegram_car_input_images")
      .delete()
      .eq("input_id", inputId);

    if (imageDeleteError) {
      throw new Error(
        `Gagal menghapus row foto staging: ${imageDeleteError.message}`
      );
    }

    const { error: messageDeleteError } = await supabase
      .from("telegram_car_input_messages")
      .delete()
      .eq("input_id", inputId);

    if (messageDeleteError) {
      throw new Error(
        `Gagal menghapus row pesan staging: ${messageDeleteError.message}`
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
      .eq("publish_status", "PUBLISHED");

    if (completeError) {
      throw new Error(
        `Gagal menyimpan status cleanup: ${completeError.message}`
      );
    }

    return { ok: true };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : String(error);

    console.error("Telegram staging cleanup:", message);

    await supabase
      .from("telegram_car_inputs")
      .update({
        cleanup_status: "FAILED",
        cleanup_error: message.slice(0, 2000),
      })
      .eq("id", inputId)
      .eq("publish_status", "PUBLISHED");

    return {
      ok: false,
      error: message,
    };
  }
}

export const POST: APIRoute = async ({ params, request }) => {
  let inputId = "";
  let attemptId = "";
  let claimed = false;

  try {
    inputId = params.id ?? "";

    if (!inputId) {
      return Response.json(
        { ok: false, error: "ID draft tidak ditemukan." },
        { status: 400 }
      );
    }

    const formData = await request.formData();
    const submittedKey = String(formData.get("key") ?? "");

    if (submittedKey !== ADMIN_KEY) {
      return Response.json(
        { ok: false, error: "Akses admin tidak valid." },
        { status: 403 }
      );
    }

    const supabase = getSupabase();
    const bucket = getR2Bucket();
    const publicBase = getRequiredEnv("R2_PUBLIC_URL")
      .replace(/\/+$/, "");

    // 1. Claim publikasi. RPC mencegah pembuatan mobil duplikat.
    const { data: claimData, error: claimError } =
      await supabase.rpc("telegram_review_claim_post_new", {
        p_input_id: inputId,
      });

    if (claimError) {
      throw new Error(`Claim publikasi gagal: ${claimError.message}`);
    }

    if (
      !claimData ||
      typeof claimData !== "object" ||
      Array.isArray(claimData)
    ) {
      throw new Error("Respons claim publikasi tidak valid.");
    }

    const claim = claimData as {
      car_id?: string;
      attempt_id?: string;
      publish_status?: string;
    };

    const carId = claim.car_id;
    attemptId = claim.attempt_id ?? "";

    if (!carId) {
      throw new Error("Claim tidak mengembalikan car_id.");
    }

    // Jika sebelumnya sudah PUBLISHED, jangan ulangi pemindahan foto.
    if (claim.publish_status === "PUBLISHED") {
      const cleanup = await cleanupStaging(
        inputId,
        supabase,
        bucket
      );

      return Response.json({
        ok: true,
        published: true,
        car_id: carId,
        already_published: true,
        cleanup_status: cleanup.ok ? "COMPLETED" : "FAILED",
        cleanup_error: cleanup.error ?? null,
      });
    }

    if (!attemptId || claim.publish_status !== "PROCESSING") {
      throw new Error("Status atau attempt token publikasi tidak valid.");
    }

    claimed = true;

    // 2. Ambil maksimal 10 foto terpilih sesuai urutan tersimpan.
    const { data: images, error: imagesError } = await supabase
      .from("telegram_car_input_images")
      .select(`
        id,
        photo_sequence,
        upload_status,
        staging_object_key,
        r2_object_key,
        r2_public_url,
        is_selected
      `)
      .eq("input_id", inputId)
      .eq("is_selected", true)
      .order("photo_sequence", { ascending: true })
      .limit(MAX_LIVE_PHOTOS);

    if (imagesError) {
      throw new Error(
        `Gagal membaca foto staging: ${imagesError.message}`
      );
    }

    const selectedImages = (images ?? []) as StagingImage[];

    if (selectedImages.length === 0) {
      throw new Error("Belum ada foto yang dipilih untuk LIVE.");
    }

    for (const image of selectedImages) {
      if (image.upload_status !== "UPLOADED") {
        throw new Error(
          `Foto Telegram #${image.photo_sequence} belum berhasil di-upload ke staging.`
        );
      }

      if (!image.staging_object_key && !image.r2_object_key) {
        throw new Error(
          `Object key foto Telegram #${image.photo_sequence} tidak tersedia.`
        );
      }
    }

    // 3. Pindahkan staging ke LIVE.
    // Object key LIVE deterministik agar retry tidak membuat object duplikat.
    const gallery: Array<{
      image_url: string;
      sort_order: number;
    }> = [];

    for (let index = 0; index < selectedImages.length; index++) {
      const image = selectedImages[index];
      const stagingKey =
        image.staging_object_key ?? image.r2_object_key;

      if (!stagingKey) {
        throw new Error("Staging object key tidak tersedia.");
      }

      const sourceObject = await bucket.get(stagingKey);

      if (!sourceObject) {
        throw new Error(
          `Foto staging tidak ditemukan: ${stagingKey}`
        );
      }

      const contentType =
        sourceObject.httpMetadata?.contentType || "image/jpeg";

      if (!contentType.toLowerCase().startsWith("image/")) {
        throw new Error(
          `Object staging bukan gambar: ${stagingKey}`
        );
      }

      const extension = getExtension(stagingKey, contentType);
      const liveKey = `cars/${carId}/${image.id}.${extension}`;

      const bytes = new Uint8Array(
        await sourceObject.arrayBuffer()
      );

      await bucket.put(liveKey, bytes, {
        httpMetadata: {
          contentType,
          cacheControl: "public, max-age=31536000",
        },
      });

      gallery.push({
        image_url: `${publicBase}/${liveKey}`,
        sort_order: index + 1,
      });
    }

    // 4. Simpan galeri secara atomik melalui RPC.
    const { error: galleryError } = await supabase.rpc(
      "telegram_review_save_post_new_gallery",
      {
        p_input_id: inputId,
        p_car_id: carId,
        p_attempt_id: attemptId,
        p_images: gallery,
      }
    );

    if (galleryError) {
      throw new Error(
        `Gagal menyimpan galeri LIVE: ${galleryError.message}`
      );
    }

    // 5. Finalisasi. Mobil berubah menjadi READY di dalam transaksi DB.
    const { data: finalizedCount, error: finalizeError } =
      await supabase.rpc("telegram_review_finalize_post_new", {
        p_input_id: inputId,
        p_car_id: carId,
        p_attempt_id: attemptId,
      });

    if (finalizeError) {
      throw new Error(
        `Finalisasi publikasi gagal: ${finalizeError.message}`
      );
    }

    if (Number(finalizedCount) !== gallery.length) {
      throw new Error(
        "Jumlah foto hasil finalisasi tidak sesuai dengan galeri."
      );
    }

    // Pastikan status PUBLISHED sudah benar-benar tersimpan.
    const { data: publishedDraft, error: verifyError } = await supabase
      .from("telegram_car_inputs")
      .select("publish_status")
      .eq("id", inputId)
      .single();

    if (verifyError || publishedDraft?.publish_status !== "PUBLISHED") {
      throw new Error(
        "Publikasi belum dapat diverifikasi sebagai PUBLISHED."
      );
    }

    // 6. Cleanup baru boleh dilakukan setelah PUBLISHED terverifikasi.
    const cleanup = await cleanupStaging(
      inputId,
      supabase,
      bucket
    );

    return Response.json({
      ok: true,
      published: true,
      car_id: carId,
      photo_count: gallery.length,
      cleanup_status: cleanup.ok ? "COMPLETED" : "FAILED",
      cleanup_error: cleanup.error ?? null,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : String(error);

    console.error("telegram-publish:", message);

    // Jangan tandai FAILED jika finalisasi sebenarnya sudah berhasil.
    if (claimed && attemptId) {
      try {
        const supabase = getSupabase();

        const { data: currentDraft } = await supabase
          .from("telegram_car_inputs")
          .select("publish_status")
          .eq("id", inputId)
          .maybeSingle();

        if (currentDraft?.publish_status !== "PUBLISHED") {
          const { error: failError } = await supabase.rpc(
            "telegram_review_fail_post_new",
            {
              p_input_id: inputId,
              p_attempt_id: attemptId,
              p_error: message,
            }
          );

          if (failError) {
            console.error(
              "Gagal mencatat publish failure:",
              failError.message
            );
          }
        }
      } catch (failError) {
        console.error(
          "Gagal memeriksa status publikasi:",
          failError
        );
      }
    }

    return Response.json(
      {
        ok: false,
        error: message,
      },
      { status: 500 }
    );
  }
};
