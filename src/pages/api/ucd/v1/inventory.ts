import type { APIRoute } from "astro";
import { createSupabaseServerClient } from "../../../../lib/supabaseServer";

export const prerender = false;

const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

export const GET: APIRoute = async ({ url, request, locals }) => {
  try {
    const runtime = (locals as any).runtime?.env;

    const token =
      runtime?.UCD_INVENTORY_READ_TOKEN ??
      import.meta.env.UCD_INVENTORY_READ_TOKEN;

    if (!token) {
      return Response.json(
        { success: false, message: "API not configured." },
        { status: 503, headers }
      );
    }

    if (request.headers.get("Authorization") !== `Bearer ${token}`) {
      return Response.json(
        { success: false, message: "Unauthorized." },
        { status: 401, headers }
      );
    }

    const statuses = (url.searchParams.get("status") || "READY,BOOKED")
      .split(",")
      .map(s => s.trim().toUpperCase());

    const page = Number(url.searchParams.get("page") || 1);
    const limit = Number(url.searchParams.get("limit") || 100);

    if (
      statuses.some(s => !["READY", "BOOKED"].includes(s)) ||
      !Number.isSafeInteger(page) ||
      !Number.isSafeInteger(limit) ||
      page < 1 || page > 100000 ||
      limit < 1 || limit > 100
    ) {
      return Response.json(
        { success: false, message: "Invalid parameters." },
        { status: 400, headers }
      );
    }

    const supabase = createSupabaseServerClient();

    const { data, error, count } = await supabase
      .from("cars")
      .select(`
        id,
        plate_number,
        brand,
        model,
        variant,
        year,
        color,
        transmission,
        fuel,
        odometer,
        credit_price,
        cash_price,
        dp,
        branch,
        status,
        updated_at
      `, { count: "exact" })
      .in("status", statuses)
      .order("id", { ascending: true })
      .range((page - 1) * limit, page * limit - 1);

    if (error || count === null) {
      return Response.json(
        { success: false, message: "Unable to retrieve inventory." },
        { status: 503, headers }
      );
    }

    const cars = (data ?? []).map(car => ({
      ...car,
      plate_normalized: car.plate_number
        ? car.plate_number.toUpperCase().replace(/[\s.-]+/g, "")
        : null
    }));

    return Response.json({
      success: true,
      source: "garage88",
      audit_only: true,
      pagination: {
        page,
        limit,
        total: count,
        total_pages: Math.ceil(count / limit),
        has_next_page: page * limit < count
      },
      data: cars,
      timestamp: new Date().toISOString()
    }, { status: 200, headers });

  } catch {
    return Response.json(
      { success: false, message: "Internal server error." },
      { status: 500, headers }
    );
  }
};
