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

    const publicBase = getRequiredEnv("R2_PUBLIC_URL").replace(/\/+$/, "");
    const briaToken = getRequiredEnv("BRIA_API_TOKEN");

    // Ambil foto asli pertama berdasarkan sort_order.
    const { data: images, error: imagesError } = await supabase
      .from("car_images")
      .select("image_url, sort_order")
      .eq("car_id", id)
      .order("sort_order", { ascending: true });

    if (imagesError) {
      throw new Error(`Gagal mengambil foto mobil: ${imagesError.message}`);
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

    
const sceneDescription = `
PREMIUM LUXURY AUTOMOTIVE COMMERCIAL PHOTOGRAPHY.
MINIMALIST MEDIUM SILVER GREY AUTOMOTIVE STUDIO.

1. VEHICLE SCALE AND POSITION - CRITICAL

Keep the vehicle at a controlled medium-large scale.

The vehicle must remain completely visible within the frame.

Do not crop any part of the vehicle.

Maintain the original vehicle size, scale and position
as closely as possible to the source image.

Position the vehicle in the lower-middle portion
of the portrait composition.

Maintain generous negative space above the vehicle.

Do not enlarge the vehicle.
Do not create an oversized vehicle.
Do not create an extreme close-up.

The vehicle must remain naturally grounded
on the studio floor.

2. VEHICLE IDENTITY - ABSOLUTELY CRITICAL

Preserve the exact original vehicle.

Maintain:
- Original body shape and proportions.
- Original paint color.
- Original wheels and rims.
- Original tires.
- Original headlights and taillights.
- Original grille.
- Original badges and emblems.
- Original windows and mirrors.
- Original license plate.
- Original door handles.
- All original vehicle details.

Do not redesign the vehicle.
Do not replace the vehicle.
Do not change the vehicle model.
Do not modify any vehicle components.
Do not add or remove accessories.
Do not change the original paint color.

The vehicle must remain photorealistic
and highly detailed.

3. CAMERA AND VIEW

Maintain the original camera angle and perspective
from the source vehicle image.

Preserve the natural front three-quarter
automotive viewing angle when present.

Do not rotate the vehicle.
Do not change the viewing direction.
Do not create a different camera angle.
Do not dramatically change perspective.

The vehicle must look like a real professionally
photographed automobile.

4. BACKGROUND - PREMIUM MEDIUM SILVER GREY STUDIO

Create a sophisticated premium automotive
photography studio with a seamless medium silver grey
background.

The background must have a refined neutral silver grey tone.

Use a smooth elegant gradient with:

- Medium silver grey in the center.
- Slightly darker silver grey shading
  along the LEFT vertical side.
- Slightly darker silver grey shading
  along the RIGHT vertical side.
- A naturally brighter central area.
- Smooth transitions between all tonal areas.

The center background must remain MEDIUM SILVER GREY.

Do not make the center pure white.

Do not create an excessively bright background.

The darker shading on both sides should be subtle,
balanced and symmetrical.

Create a realistic professional studio wall
that transitions naturally into the floor.

Add a subtle horizontal transition
between the studio wall and glossy floor.

The wall-to-floor boundary must be softly visible
and elegant, never a sharp artificial line.

The background must feel like a premium
professional automotive photography studio.

NO smoke.
NO fog.
NO atmospheric clouds.
NO cinematic haze.
NO dramatic spotlight.
NO visible wall corners.
NO showroom furniture.
NO pillars.
NO windows.
NO outdoor scenery.
NO road.
NO people.
NO props.
NO additional vehicles.

5. LIGHTING - SOFT PREMIUM STUDIO LIGHTING

Use professional luxury automotive studio lighting.

Soft, large and diffused lighting from above
and slightly in front of the vehicle.

Create realistic controlled highlights on:
- Hood.
- Roof.
- Windshield.
- Grille.
- Headlights.
- Side panels.
- Chrome details.

Use balanced soft illumination.

The vehicle must remain clearly visible,
well exposed and naturally illuminated.

Maintain realistic paint reflections
and natural material characteristics.

Avoid harsh highlights and excessive contrast.

Do not overexpose the vehicle.

Do not create artificial glowing edges.

No blue lighting.
No red lighting.
No purple lighting.
No neon lighting.
No colored lighting.

6. FLOOR - PREMIUM SILVER GREY GLOSSY STUDIO FLOOR

Create a smooth medium silver grey glossy studio floor.

The floor color should visually match
the silver grey background.

Create a seamless professional photography studio
environment.

Use a refined satin-gloss finish.

The floor should have a realistic subtle reflection
of the original vehicle.

Maintain natural contact shadows directly
beneath the tires.

The floor should remain clean, smooth and uncluttered.

Do not create a pure white floor.

Do not create a black floor.

Do not create an excessively reflective mirror floor.

7. REFLECTION - NATURAL AND CONTROLLED

Maintain a subtle realistic vehicle reflection
on the glossy silver grey floor.

The reflection must remain soft and natural.

Preserve the original reflection characteristics
and contact shadows as much as possible.

Do not significantly increase reflection intensity.

Do not extend the reflection beyond its natural appearance.

The reflection should show a soft continuation
of the vehicle beneath the tires and lower body.

Use low-opacity reflections with smooth fading.

The reflection must blend naturally
into the silver grey floor.

No sharp mirror reflection.
No duplicated vehicle.
No second vehicle.
No exaggerated reflection.
No artificial reflected objects.

8. CONTACT SHADOW

Maintain realistic soft contact shadows
directly beneath the tires.

The shadows should be:
- Natural.
- Soft.
- Subtle.
- Realistic.
- Closely connected to the tires.
- Naturally blended into the studio floor.

Avoid oversized dark shadows.

Avoid artificial floating vehicle effects.

9. COMPOSITION

Use a premium luxury automotive portrait composition.

Maintain generous negative space above the vehicle.

Keep the vehicle in the lower-middle portion
of the composition.

Do not place the roof too close to the top edge.

Do not push the vehicle against the left
or right edges.

Keep the complete vehicle comfortably
inside the portrait frame.

Maintain balanced proportions
and a sophisticated commercial photography aesthetic.

10. FINAL VISUAL STYLE

High-end luxury automotive dealership photography.

Premium minimalist medium silver grey studio.

Sophisticated silver grey gradient background.

Slightly darker vertical shading on both sides.

Naturally brighter center background.

Smooth glossy silver grey studio floor.

Soft realistic vehicle reflection.

Natural tire contact shadows.

Professional diffused studio lighting.

Photorealistic vehicle details.

Realistic automotive paint and glass.

Clean premium commercial photography.

The final image must look like a professionally
photographed vehicle inside a luxury automotive
photography studio.

The overall visual appearance must be consistent
with premium PhotoRoom automotive studio photography.

ABSOLUTELY NO:

Dark charcoal background.
Black studio.
Black floor.
Pure white background.
Overexposed white background.
Blue background.
Colored background.
Smoke.
Fog.
Atmospheric clouds.
Cinematic haze.
Dramatic spotlight.
Neon lighting.
Colored lighting.
Furniture.
Pillars.
Windows.
People.
Props.
Additional vehicles.
Road.
Outdoor scenery.
Text.
Price.
Specifications.
Watermark.
Invented logos.
Modified vehicle.
Changed vehicle color.
Changed wheels.
Changed vehicle model.
Changed camera angle.
Oversized vehicle.
Extreme close-up.
Cropped vehicle.
Distorted vehicle.
Artificial reflection.
Duplicated vehicle.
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
          foreground_image_size: [720, 540],
          foreground_image_location: [155, 390],
          shot_size: [1080, 1350],
          num_results: 1,
          original_quality: true,
          optimize_description: false,
          sync: true,
        }),
      }
    );

    const briaBody = await briaResponse.json().catch(() => null) as {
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
    const firstResult = Array.isArray(result) ? result[0] : null;
    const generatedUrl = Array.isArray(firstResult)
      ? firstResult[0]
      : firstResult;

    if (
      typeof generatedUrl !== "string" ||
      !/^https:\/\/[^\s]+$/i.test(generatedUrl)
    ) {
      throw new Error(
        `URL hasil Bria tidak ditemukan: ${JSON.stringify(briaBody)}`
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
        `Format gambar tidak didukung: ${contentType || "unknown"}`
      );
    }

    const bytes = new Uint8Array(await imageResponse.arrayBuffer());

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

    // Update hanya kolom PhotoRoom Polos yang sudah dipakai sistem.
    const { error: updateError } = await supabase
      .from("cars")
      .update({ cover_source_image_url: publicUrl })
      .eq("id", id);

    if (updateError) {
      throw new Error(
        `Gambar tersimpan di R2 tetapi database gagal diperbarui: ${updateError.message}`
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
        error: error instanceof Error ? error.message : String(error),
      },
      { status: 500 }
    );
  }
};