
import type { APIRoute } from "astro";
import { createSupabaseServerClient } from "../../../../lib/supabaseServer";

export const prerender = false;

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 500;

const RESPONSE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  "X-Content-Type-Options": "nosniff",
};

export const GET: APIRoute = async ({ url }) => {
  try {
    const supabase = createSupabaseServerClient();

    const statuses = (url.searchParams.get("status") || "READY")
      .split(",")
      .map(s => s.trim().toUpperCase());

    if (statuses.some(s => !["READY", "BOOKED"].includes(s))) {
      return Response.json(
        { success: false, message: "Invalid status." },
        { status: 400, headers: RESPONSE_HEADERS }
      );
    }

    // Pagination
    const rawPage = Number(url.searchParams.get("page") || 1);
    const rawLimit = Number(
      url.searchParams.get("limit") || DEFAULT_LIMIT
    );

    if (
      !Number.isSafeInteger(rawPage) ||
      !Number.isSafeInteger(rawLimit) ||
      rawPage < 1 ||
      rawLimit < 1
    ) {
      return Response.json(
        {
          success: false,
          message: "Invalid pagination parameters."
        },
        {
          status: 400,
          headers: RESPONSE_HEADERS
        }
      );
    }

    const page = rawPage;
    const limit = Math.min(rawLimit, MAX_LIMIT);

    const from = (page - 1) * limit;
    const to = from + limit - 1;

    // Get only public vehicle fields.
    const { data, error, count } = await supabase
      .from("cars")
      .select(
        `
          id,
          slug,
          brand,
          model,
          variant,
          year,
          color,
          fuel,
          transmission,
          odometer,
          plate_number,
          credit_price,
          cash_price,
          dp,
          branch,
          status,
          description,
          created_at,
          updated_at,
          images:car_images (
            id,
            image_url,
            sort_order
          )
        `,
        { count: "exact" }
      )
      .in("status", statuses)
      .order("created_at", { ascending: false })
      .range(from, to);

    if (error) {
      // Keep internal database errors out of public responses.
      console.error("UCD inventory query failed:", error);

      return Response.json(
        {
          success: false,
          message: "Unable to retrieve vehicle inventory."
        },
        {
          status: 500,
          headers: RESPONSE_HEADERS
        }
      );
    }

    const total = count ?? 0;

    const cars = (data ?? []).map((car) => {
      const photos = [...(car.images ?? [])]
        .filter((image) => {
          if (!image.image_url) return false;

          try {
            const pathname = new URL(image.image_url).pathname;

            // Exclude generated design assets.
            return (
              !pathname.includes("/generated/") &&
              !pathname.includes("/cover-source/")
            );
          } catch {
            return false;
          }
        })
        .sort(
          (a, b) =>
            (a.sort_order ?? 999999) -
            (b.sort_order ?? 999999)
        )
        .map((image) => ({
          url: image.image_url,
          sort_order: image.sort_order
        }));

      const name = [
        car.brand,
        car.model,
        car.variant,
        car.year
      ]
        .filter(
          (value) =>
            value !== null &&
            value !== undefined &&
            String(value).trim() !== ""
        )
        .join(" ");

      return {
        id: car.id,
        name,

        brand: car.brand,
        model: car.model,
        variant: car.variant,
        year: car.year,

        specifications: {
          transmission: car.transmission,
          fuel: car.fuel,
          color: car.color
        },

        odometer: car.odometer,

        plate_number: car.plate_number,
        pricing: {
          credit_price: car.credit_price,
          cash_price: car.cash_price,
          dp_minimum: car.dp
        },

        branch: car.branch,
        status: car.status,
        publishable: car.status === "READY",

        description: car.description,

        cover_image: photos[0]?.url ?? null,
        photos,

        // Video support can be added when a source is available.
        videos: [],

        detail_url: car.slug
          ? `https://garage88.site/detail/${encodeURIComponent(car.slug)}`
          : null,

        updated_at: car.updated_at
      };
    });

    return Response.json(
      {
        success: true,
        source: "garage88",
        version: "v1",

        pagination: {
          page,
          limit,
          total,
          total_pages: Math.ceil(total / limit),
          has_next_page: page * limit < total
        },

        total: cars.length,
        data: cars,

        timestamp: new Date().toISOString()
      },
      {
        status: 200,
        headers: RESPONSE_HEADERS
      }
    );

  } catch (error) {
    console.error("UCD cars API error:", error);

    return Response.json(
      {
        success: false,
        message: "Internal server error."
      },
      {
        status: 500,
        headers: RESPONSE_HEADERS
      }
    );
  }
};
