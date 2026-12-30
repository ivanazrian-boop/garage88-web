import type { APIRoute } from "astro";

import {
  getEligibleIgCars,
  mapIgCar,
  IG_RESPONSE_HEADERS,
} from "../../../../../lib/igInventory";

export const prerender = false;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const GET: APIRoute = async ({ params }) => {
  try {
    const uuid = params.uuid;

    if (!uuid || !UUID_PATTERN.test(uuid)) {
      return Response.json(
        {
          success: false,
          message: "Invalid vehicle UUID.",
        },
        {
          status: 400,
          headers: IG_RESPONSE_HEADERS,
        }
      );
    }

    const { data, error } =
      await getEligibleIgCars()
        .eq("id", uuid)
        .maybeSingle();

    if (error) {
      console.error("IG vehicle query failed:", error);

      return Response.json(
        {
          success: false,
          message: "Unable to retrieve vehicle.",
        },
        {
          status: 500,
          headers: IG_RESPONSE_HEADERS,
        }
      );
    }

    if (!data) {
      return Response.json(
        {
          success: false,
          message: "Vehicle not eligible for Instagram posting.",
        },
        {
          status: 404,
          headers: IG_RESPONSE_HEADERS,
        }
      );
    }

    return Response.json(
      {
        success: true,
        source: "garage88",
        channel: "instagram",
        version: "v1",

        data: mapIgCar(data),

        timestamp: new Date().toISOString(),
      },
      {
        status: 200,
        headers: IG_RESPONSE_HEADERS,
      }
    );
  } catch (error) {
    console.error("IG vehicle API error:", error);

    return Response.json(
      {
        success: false,
        message: "Internal server error.",
      },
      {
        status: 500,
        headers: IG_RESPONSE_HEADERS,
      }
    );
  }
};