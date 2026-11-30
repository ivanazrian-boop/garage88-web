
import type { APIRoute } from "astro";
import { supabase } from "../../../lib/supabase";

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = (await request.json()) as {
      images?: Array<{
        id: string;
        sort_order: number;
      }>;
    };

    const { images } = body;

    if (!Array.isArray(images) || images.length === 0) {
      return new Response(
        JSON.stringify({ error: "Invalid data" }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        }
      );
    }

    const valid = images.every(
      (item) =>
        typeof item.id === "string" &&
        item.id.length > 0 &&
        Number.isInteger(item.sort_order) &&
        item.sort_order >= 1
    );

    if (!valid) {
      return new Response(
        JSON.stringify({ error: "Invalid image data" }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        }
      );
    }

    const { data, error } = await supabase.rpc(
      "reorder_car_images",
      {
        p_images: images,
      }
    );

    if (error) {
      console.error("Reorder RPC error:", error);

      return new Response(
        JSON.stringify({ error: error.message }),
        {
          status: 500,
          headers: { "Content-Type": "application/json" },
        }
      );
    }

    return new Response(
      JSON.stringify({
        success: true,
        result: data,
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }
    );
  } catch (error) {
    console.error("Reorder server error:", error);

    return new Response(
      JSON.stringify({ error: "Server error" }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      }
    );
  }
};
