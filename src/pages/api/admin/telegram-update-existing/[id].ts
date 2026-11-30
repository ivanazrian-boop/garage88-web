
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

export const POST: APIRoute = async ({ params, request }) => {
  try {
    const inputId = params.id ?? "";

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

    const { data, error } = await supabase.rpc(
      "telegram_review_publish_update_existing",
      {
        p_input_id: inputId,
      }
    );

    if (error) {
      throw new Error(error.message);
    }

    if (!data || data.success !== true || !data.car_id) {
      throw new Error("Respons UPDATE EXISTING tidak valid.");
    }

    return Response.json({
      ok: true,
      updated: true,
      already_published: data.already_published === true,
      car_id: data.car_id,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : String(error);

    console.error("telegram-update-existing:", message);

    return Response.json(
      {
        ok: false,
        error: message,
      },
      { status: 500 }
    );
  }
};
