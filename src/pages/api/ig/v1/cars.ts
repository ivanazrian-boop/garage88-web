import type { APIRoute } from "astro";

import {
  getEligibleIgCars,
  mapIgCar,
  IG_RESPONSE_HEADERS,
} from "../../../../lib/igInventory";

export const prerender = false;

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 500;

export const GET: APIRoute = async ({ url }) => {
  try {
    const rawPage = Number(
      url.searchParams.get("page") || 1
    );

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
          message: "Invalid pagination parameters.",
        },
        {
          status: 400,
          headers: IG_RESPONSE_HEADERS,
        }
      );
    }

    const page = rawPage;
    const limit = Math.min(rawLimit, MAX_LIMIT);

    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const { data, error, count } =
      await getEligibleIgCars()
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, to);

    if (error) {
      console.error("IG inventory query failed:", error);

      return Response.json(
        {
          success: false,
          message: "Unable to retrieve Instagram inventory.",
        },
        {
          status: 500,
          headers: IG_RESPONSE_HEADERS,
        }
      );
    }

    const cars = (data ?? []).map(mapIgCar);

    const total = count ?? 0;

    return Response.json(
      {
        success: true,
        source: "garage88",
        channel: "instagram",
        version: "v1",

        pagination: {
          page,
          limit,
          total,
          total_pages: Math.ceil(total / limit),
          has_next_page: page * limit < total,
        },

        total: cars.length,
        data: cars,

        timestamp: new Date().toISOString(),
      },
      {
        status: 200,
        headers: IG_RESPONSE_HEADERS,
      }
    );
  } catch (error) {
    console.error("IG cars API error:", error);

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