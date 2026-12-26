import { env } from "cloudflare:workers";
import type { APIRoute } from "astro";
import { createSupabaseServerClient } from "../../../../../../lib/supabaseServer";

export const prerender = false;

const headers = {
  "Cache-Control": "private, no-store, max-age=0",
  "X-Content-Type-Options": "nosniff",
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const ALLOWED_STATUSES = ["READY", "BOOKED"];

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers });
}

export const PATCH: APIRoute = async ({ params, request }) => {
  try {
    // Dedicated write token.
    const token = (
      env as unknown as Record<string, string>
    ).UCD_INVENTORY_WRITE_TOKEN;

    if (!token) {
      return json({
        success: false,
        message: "API not configured."
      }, 503);
    }

    if (
      request.headers.get("Authorization") !== `Bearer ${token}`
    ) {
      return json({
        success: false,
        message: "Unauthorized."
      }, 401);
    }

    const uuid = params.uuid;

    if (!uuid || !UUID_REGEX.test(uuid)) {
      return json({
        success: false,
        message: "Invalid vehicle UUID."
      }, 400);
    }

    let body;

    try {
      body = await request.json();
    } catch {
      return json({
        success: false,
        message: "Invalid JSON body."
      }, 400);
    }

    const status = String(body?.status ?? "")
      .trim().toUpperCase();

    const expectedStatus = String(body?.expected_status ?? "")
      .trim().toUpperCase();

    if (
      !ALLOWED_STATUSES.includes(status) ||
      !ALLOWED_STATUSES.includes(expectedStatus) ||
      status === expectedStatus
    ) {
      return json({
        success: false,
        message: "Only READY to BOOKED or BOOKED to READY transitions are allowed."
      }, 400);
    }

    const supabase = createSupabaseServerClient();

    // Atomic update with current-status verification.
    const { data: updated, error } = await supabase
      .from("cars")
      .update({
        status,
        updated_at: new Date().toISOString()
      })
      .eq("id", uuid)
      .eq("status", expectedStatus)
      .select(`
        id,
        plate_number,
        brand,
        model,
        variant,
        year,
        branch,
        status,
        updated_at
      `)
      .maybeSingle();

    if (error) {
      console.error("UCD status update failed:", error);

      return json({
        success: false,
        message: "Unable to update vehicle status."
      }, 500);
    }

    if (updated) {
      return json({
        success: true,
        changed: true,
        previous_status: expectedStatus,
        new_status: updated.status,
        data: updated,
        timestamp: new Date().toISOString()
      });
    }

    // Check why no record was updated.
    const { data: current, error: readError } = await supabase
      .from("cars")
      .select(`
        id,
        plate_number,
        brand,
        model,
        variant,
        year,
        branch,
        status
      `)
      .eq("id", uuid)
      .maybeSingle();

    if (readError) {
      return json({
        success: false,
        message: "Unable to verify vehicle status."
      }, 500);
    }

    if (!current) {
      return json({
        success: false,
        message: "Vehicle not found."
      }, 404);
    }

    if (current.status === status) {
      return json({
        success: true,
        changed: false,
        message: "Vehicle already has the requested status.",
        data: current
      });
    }

    return json({
      success: false,
      message: "Current vehicle status does not match expected_status.",
      data: current
    }, 409);

  } catch (error) {
    console.error("UCD status API error:", error);

    return json({
      success: false,
      message: "Internal server error."
    }, 500);
  }
};
