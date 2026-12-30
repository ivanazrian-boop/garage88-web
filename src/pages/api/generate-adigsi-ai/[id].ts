
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createClient } from "@supabase/supabase-js";

type R2BucketBinding = {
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
};

function getRequiredEnv(name: string): string {
  const cloudflareValue =
    (env as unknown as Record<string, unknown>)[name];

  if (
    typeof cloudflareValue === "string" &&
    cloudflareValue.trim()
  ) {
    return cloudflareValue.trim();
  }

  const localValue =
    (import.meta.env as unknown as Record<string, unknown>)[name];

  if (
    typeof localValue === "string" &&
    localValue.trim()
  ) {
    return localValue.trim();
  }

  throw new Error(`Missing Cloudflare env: ${name}`);
}

export const POST: APIRoute = async ({ params }) => {
  try {
    const id = params.id;

    if (!id) {
      return Response.json(
        { ok: false, error: "ID mobil tidak ditemukan" },
        { status: 400 }
      );
    }

    const supabase = createClient(
      getRequiredEnv("SUPABASE_URL"),
      getRequiredEnv("SUPABASE_SERVICE_KEY"),
      { auth: { persistSession: false } }
    );

    const bindings = env as unknown as Record<string, unknown>;
    const bucket = bindings.R2_BUCKET as R2BucketBinding | undefined;

    if (!bucket) {
      throw new Error("R2_BUCKET binding tidak tersedia");
    }

    const publicBase = getRequiredEnv("R2_PUBLIC_URL")
      .replace(/\/+$/, "");

    const briaToken = getRequiredEnv("BRIA_API_TOKEN");

    // Ambil foto asli pertama berdasarkan sort_order.
    const { data: images, error: imagesError } = await supabase
      .from("car_images")
      .select("image_url, sort_order")
      .eq("car_id", id)
      .order("sort_order", { ascending: true });

    if (imagesError) {
      throw new Error(
        `Gagal mengambil foto mobil: ${imagesError.message}`
      );
    }

    const sourceImageUrl = String(
      images?.find((image) => image.image_url)?.image_url ?? ""
    ).trim();

    if (!sourceImageUrl) {
      return Response.json(
        { ok: false, error: "Foto asli mobil belum tersedia." },
        { status: 400 }
      );
    }

    // GARAGE88 ADIGSI-AI
    // Premium Urban Boulevard
    // PhotoRoom-inspired automotive photography.

    const sceneDescription = `
PHOTOREALISTIC PREMIUM AUTOMOTIVE COMMERCIAL PHOTOGRAPHY.

Create a luxurious modern urban boulevard environment
for a professional automotive dealership advertisement.

VEHICLE PRESERVATION:

Preserve the exact original vehicle from the input image.
Maintain its original body shape, proportions, paint color,
wheels, tires, headlights, grille, badges, windows,
mirrors, accessories and license plate.

Preserve the original camera angle, viewing direction
and perspective of the vehicle.

Do not redesign, retouch, replace, rotate or distort
the original vehicle.

The vehicle must remain sharp, realistic and detailed.

BACKGROUND:

A beautiful modern metropolitan business district,
inspired by premium urban boulevards in Jakarta.

Contemporary blue-tinted glass skyscrapers,
elegant modern architecture and lush green tropical
street trees on both sides of the boulevard.

The buildings should form a realistic modern city
skyline in the middle distance.

Bright natural blue sky with a few soft white clouds.

Keep the upper portion of the image visually clean,
bright and spacious, with generous open blue sky.

The background must feel authentic, sophisticated,
clean, expensive and naturally photographed.

No recognizable commercial signs or advertisements.
No additional vehicles.
No pedestrians.
No crowds.
No street traffic.

ROAD AND GROUND:

A wide, clean, dry grey asphalt boulevard.

Natural asphalt texture with realistic perspective
leading into the background.

The lower foreground should contain uninterrupted
clean asphalt with sufficient open space for
additional advertising graphics.

No prominent lane markings.
No reflective wet surfaces.
No puddles.
No road damage.
No artificial studio floor.
No mirror reflection.

LIGHTING:

Bright, clear and natural daytime sunlight.

Balanced exposure with natural highlights,
realistic shadows and authentic outdoor colors.

Use soft natural daylight consistent with
the original vehicle lighting.

Maintain realistic paint, chrome and glass details.

Create a realistic contact shadow directly
underneath the vehicle and tires.

The vehicle must appear naturally grounded
on the asphalt surface.

Avoid artificial lighting, excessive contrast,
strong lens flare or dramatic cinematic effects.

COMPOSITION:

Professional vertical automotive advertisement
in a 4:5 portrait aspect ratio.

The complete vehicle is the main subject.

Position the vehicle horizontally centered,
slightly below the vertical center of the image.

Keep the vehicle fully visible with comfortable
margins on the left and right.

Maintain generous open sky above the vehicle
for an advertising headline.

Maintain generous clean asphalt below the vehicle
for pricing and additional advertising information.

The background perspective must align naturally
with the original vehicle perspective.

Use realistic architectural scale and natural
street-level automotive photography composition.

VISUAL STYLE:

High-end automotive dealership advertising.
Premium commercial car photography.
Bright and refreshing outdoor environment.
Modern urban skyline.
Natural green trees.
Clear blue sky.
Realistic clean asphalt.
Photorealistic details.
Natural colors.
Professional automotive catalog quality.

The final image should resemble a high-quality
PhotoRoom automotive lifestyle background,
not an artificial CGI rendering.

STRICT EXCLUSIONS:

No generated text.
No typography.
No prices.
No watermarks.
No additional logos.
No license plate modifications.
No vehicle modifications.
No duplicated vehicles.
No additional cars.
No pedestrians.
No blurry vehicle.
No motion blur on the vehicle.
No excessive background blur.
No smoke.
No fog.
No rain.
No artificial haze.
No neon lights.
No dramatic sunset.
No nighttime.
No studio background.
No wet asphalt.
No mirror reflections.
No excessive saturation.
No cartoon or illustration style.
No cropped vehicle.
No distorted proportions.
`;

    // Generate image using Bria AI.
    const briaResponse = await fetch(
      "https://engine.prod.bria-api.com/v1/product/vehicle/shot_by_text",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          api_token: briaToken,
        },
        body: JSON.stringify({
          image_url: sourceImageUrl,

          mode: "high_control",

          scene_description: sceneDescription,

          placement_type: "custom_coordinates",

          // Vehicle foreground size
          foreground_image_size: [860, 645],

          // Horizontally centered
          // with generous top and bottom space
          foreground_image_location: [110, 390],

          // Instagram portrait 4:5
          shot_size: [1080, 1350],

          num_results: 1,

          original_quality: true,

          optimize_description: false,

          sync: true,
        }),
      }
    );

    const briaBody = await briaResponse.json()
      .catch(() => null) as {
        result?: unknown;
        message?: string;
        error?: string;
      } | null;

    if (!briaResponse.ok) {
      throw new Error(
        `Bria gagal (${briaResponse.status}): ${
          briaBody?.message ??
          briaBody?.error ??
          JSON.stringify(briaBody)
        }`
      );
    }

    const result = briaBody?.result;

    const firstResult = Array.isArray(result)
      ? result[0]
      : null;

    const generatedUrl = Array.isArray(firstResult)
      ? firstResult[0]
      : firstResult;

    if (
      typeof generatedUrl !== "string" ||
      !/^https:\/\/[^\s]+$/i.test(generatedUrl)
    ) {
      throw new Error(
        `URL hasil Bria tidak ditemukan: ${
          JSON.stringify(briaBody)
        }`
      );
    }

    // Unduh hasil Bria sebelum URL sementara kedaluwarsa.
    const imageResponse = await fetch(generatedUrl);

    if (!imageResponse.ok) {
      throw new Error(
        `Gagal mengunduh hasil Bria (${imageResponse.status})`
      );
    }

    const contentType = (
      imageResponse.headers.get("content-type") ?? ""
    ).split(";")[0].trim().toLowerCase();

    const formats: Record<string, string> = {
      "image/png": "png",
      "image/jpeg": "jpg",
      "image/webp": "webp",
    };

    const ext = formats[contentType];

    if (!ext) {
      throw new Error(
        `Format gambar tidak didukung: ${
          contentType || "unknown"
        }`
      );
    }

    const bytes = new Uint8Array(
      await imageResponse.arrayBuffer()
    );

    if (!bytes.length) {
      throw new Error("Hasil gambar Bria kosong");
    }

    // Simpan dengan nama unik; jangan hapus gambar lama.
    const path =
      `cars/${id}/cover-source/adigsi-ai-${Date.now()}-${crypto.randomUUID()}.${ext}`;

    await bucket.put(path, bytes, {
      httpMetadata: {
        contentType,
        cacheControl: "public, max-age=31536000, immutable",
      },
    });

    const publicUrl = `${publicBase}/${path}`;

    // Update hanya kolom PhotoRoom Polos
    // yang sudah dipakai sistem.
    const { error: updateError } = await supabase
      .from("cars")
      .update({
        cover_source_image_url: publicUrl,
      })
      .eq("id", id);

    if (updateError) {
      throw new Error(
        `Gambar tersimpan di R2 tetapi database gagal diperbarui: ${
          updateError.message
        }`
      );
    }

    return Response.json({
      ok: true,
      cover_source_image_url: publicUrl,
      message: "ADIGSI-AI berhasil dibuat",
    });

  } catch (error) {
    console.error("generate-adigsi-ai:", error);

    return Response.json(
      {
        ok: false,
        error: error instanceof Error
          ? error.message
          : String(error),
      },
      { status: 500 }
    );
  }
};
