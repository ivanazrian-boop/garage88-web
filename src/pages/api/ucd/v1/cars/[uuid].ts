
import type { APIRoute } from "astro";
import { createSupabaseServerClient } from "../../../../../lib/supabaseServer";

export const prerender = false;

const RESPONSE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  "X-Content-Type-Options": "nosniff",
};

// Validate UUID before querying Supabase.
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const GET: APIRoute = async ({ params }) => {
  try {
    const uuid = params.uuid;

    if (!uuid || !UUID_REGEX.test(uuid)) {
      return Response.json(
        {
          success: false,
          message: "Invalid vehicle UUID."
        },
        {
          status: 400,
          headers: RESPONSE_HEADERS
        }
      );
    }

    const supabase = createSupabaseServerClient();

    // Fetch latest vehicle data directly from Garage88.
    // No inventory snapshot or external cache is used.
    const { data: car, error } = await supabase
      .from("cars")
      .select(`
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
      `)
      .eq("id", uuid)
      .maybeSingle();

    if (error) {
      console.error("UCD vehicle detail query failed:", error);

      return Response.json(
        {
          success: false,
          message: "Unable to retrieve vehicle details."
        },
        {
          status: 500,
          headers: RESPONSE_HEADERS
        }
      );
    }

    if (!car) {
      return Response.json(
        {
          success: false,
          message: "Vehicle not found.",
          id: uuid
        },
        {
          status: 404,
          headers: RESPONSE_HEADERS
        }
      );
    }

    const photos = [...(car.images ?? [])]
      .filter((image) => {
        if (!image.image_url) return false;

        try {
          const pathname = new URL(image.image_url).pathname;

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

    const result = {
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

      // Only READY vehicles can be published.
      publishable: car.status === "READY",

      description: car.description,

      cover_image: photos[0]?.url ?? null,
      photos,

      videos: [],

      detail_url: car.slug
        ? `https://garage88.site/detail/${encodeURIComponent(car.slug)}`
        : null,

      created_at: car.created_at,
      updated_at: car.updated_at
    };

    return Response.json(
      {
        success: true,
        source: "garage88",
        version: "v1",
        data: result,
        timestamp: new Date().toISOString()
      },
      {
        status: 200,
        headers: RESPONSE_HEADERS
      }
    );

  } catch (error) {
    console.error("UCD vehicle detail API error:", error);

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
