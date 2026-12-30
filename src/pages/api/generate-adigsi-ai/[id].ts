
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

    // ====================================================
    // GARAGE88 ADIGSI-AI
    // PREMIUM URBAN BOULEVARD V3
    // CUSTOM GARAGE 88 JAKARTA ROAD SIGN
    // ====================================================

    const sceneDescription = `
PREMIUM PHOTOREALISTIC AUTOMOTIVE COMMERCIAL PHOTOGRAPHY.

A luxurious, spacious modern metropolitan boulevard
on a beautiful clear sunny day.

The visual style should resemble a premium professional
automotive dealership advertising photograph.

1. ORIGINAL VEHICLE - CRITICAL

Preserve the exact original vehicle from the source image.

Maintain its original:
- Body shape and proportions.
- Paint color.
- Wheels and rims.
- Tires.
- Headlights and taillights.
- Grille.
- Badges and emblems.
- Windows and mirrors.
- Accessories.
- License plate.

Preserve the original vehicle camera angle,
viewing direction and perspective.

Do not redesign, retouch, replace, rotate,
enlarge or distort the vehicle.

Keep the entire original vehicle sharp,
photorealistic and completely visible.

2. SKY AND UPPER COMPOSITION - HIGHEST PRIORITY

Create a large, open and beautiful natural blue sky.

The upper 30 percent of the entire portrait image
must consist predominantly of unobstructed blue sky.

Extend the visible sky naturally toward the middle
of the background.

Use a soft, natural light-to-medium blue sky
with a few small white clouds near the outer edges.

Keep the upper center of the image clean,
bright, spacious and visually uncluttered.

This open sky area will be used for advertising titles.

The central sky must remain clean and simple.

No large buildings in the uppermost portion.
No tree branches covering the upper center.
No overhead wires.
No streetlights extending into the upper center.
No large distracting clouds.
No dark objects behind the headline area.

3. DISTANT CITY SKYLINE

Create a sophisticated modern metropolitan skyline
inspired by the premium business districts of Jakarta.

Use elegant contemporary glass skyscrapers
located far in the background.

The skyscrapers must appear distant,
moderately sized and naturally proportioned.

Show the complete tops of the buildings
with visible blue sky above them.

Do not place large buildings directly
behind or immediately beside the vehicle.

No buildings dominating the upper half of the image.

No extreme close-up architecture.
No giant glass facades.
No oversized skyscrapers.
No buildings extending beyond the top image edge.

The skyline should appear as a refined architectural
element in the distance rather than the main subject.

Use muted blue-grey glass facades
with realistic architectural details.

Avoid intensely saturated blue glass.

4. GREENERY AND LANDSCAPING

Create elegant roadside landscaping
with natural green tropical trees.

Position trees primarily along the left
and right sides of the boulevard.

Use balanced, realistic medium green foliage.

Keep the trees slightly lower than the distant skyline.

The center upper background must remain open.

Use natural greens with restrained saturation.

Avoid artificial bright lime green.
Avoid yellow-green foliage.
Avoid neon green.
Avoid excessive vegetation.
Avoid trees dominating the composition.

The landscaping should complement the vehicle
without competing with it.

5. GARAGE 88 JAKARTA ROADSIDE DIRECTIONAL SIGN

Add exactly ONE realistic roadside directional sign
on the right side of the boulevard.

The sign must look like an authentic physical
directional road sign installed beside the road.

SIGN APPEARANCE:

- Rectangular dark forest green metal sign.
- Thin white rectangular border.
- Clean white uppercase lettering.
- Simple white right-pointing directional arrow.
- Mounted on a slim galvanized metal pole.
- Professional modern road signage design.
- Realistic materials and outdoor lighting.

The sign must display the following exact text:

GARAGE 88
JAKARTA

Include a simple white arrow pointing to the right.

The sign must contain no other text.

SIGN PLACEMENT:

Position the sign near the right edge of the image,
beside the roadside landscaping.

Place it naturally in the middle-distance background,
slightly behind the vehicle.

Keep the sign below and outside the main
advertising headline area.

The sign must remain clearly visible
without overlapping the vehicle.

The sign should occupy approximately
15 to 18 percent of the image width.

Use a realistic roadside scale.

The sign should be noticeable and readable
but must not dominate the composition.

Maintain realistic perspective and proportions.

The sign must blend naturally with
the surrounding architecture and greenery.

It must look like a real directional road sign
captured in the original photograph.

Do not create a large advertising billboard.
Do not create a floating logo.
Do not create a yellow sign.
Do not create a neon sign.
Do not create multiple signs.
Do not create oversized lettering.
Do not place the sign in the middle of the road.
Do not place the sign in front of the vehicle.
Do not cover the vehicle.
Do not cover the upper headline area.
Do not add any other text.

6. ROAD AND FOREGROUND - CRITICAL

Create a wide, clean, dry and smooth grey asphalt
boulevard suitable for premium automotive photography.

The road surface must have a refined,
medium-light neutral grey appearance.

Use fine, subtle asphalt texture
with natural perspective.

Avoid excessive grain or rough asphalt texture.

The lower 25 percent of the image must remain
clean, uninterrupted grey asphalt.

This lower area will be used for displaying
vehicle pricing and specifications.

The entire advertising foreground should be
visually simple and consistent.

ABSOLUTELY NO ROAD MARKINGS.

No white lane markings.
No yellow lane markings.
No arrows painted on the road.
No pedestrian crossings.
No painted symbols.
No road lettering.
No cracks.
No potholes.
No puddles.
No manhole covers.
No distracting objects on the asphalt.

The road must look natural and realistic,
not like an artificial studio floor.

7. LIGHTING AND EXPOSURE

Use beautiful natural late-morning daylight.

Soft, balanced outdoor illumination.

Realistic automotive paint highlights
and natural reflections on glass and chrome.

Maintain natural exposure on the vehicle.

The background should be bright, inviting,
premium and refined.

Use realistic colors with slightly restrained
background saturation.

Avoid extreme contrast.
Avoid harsh highlights.
Avoid overexposure.
Avoid dramatic cinematic lighting.
Avoid artificial glow.
Avoid lens flare.
Avoid excessive HDR effects.

The vehicle must remain the strongest
visual subject of the image.

8. NATURAL VEHICLE CONTACT SHADOW

Create a realistic soft contact shadow
directly underneath the vehicle and tires.

The shadow must connect naturally
with the asphalt surface.

Keep it soft, natural and believable.

The tires must appear firmly grounded.

Avoid oversized dark shadows.
Avoid exceptionally harsh shadows.
Avoid artificial floating vehicle effects.

No mirrored vehicle reflection.
No wet road reflection.
No artificial floor reflection.

9. PORTRAIT ADVERTISING COMPOSITION

Use a professional 4:5 portrait composition.

Horizontally center the original vehicle
slightly below the vertical center.

Keep the complete vehicle fully visible
with comfortable left and right margins.

Maintain three clean visual regions:

UPPER REGION:

Spacious blue sky and distant city skyline
for advertising headlines.

MIDDLE REGION:

The original vehicle as the dominant subject,
with one small Garage 88 Jakarta directional sign
located naturally beside the road on the right.

LOWER REGION:

Clean, uninterrupted medium-light grey asphalt
for prices and vehicle specifications.

The entire composition should feel balanced,
spacious, natural and professionally photographed.

Do not allow background elements
to compete with the vehicle.

10. FINAL VISUAL STYLE

Premium automotive commercial advertising.
Luxury modern urban boulevard.
Large open blue sky.
Distant elegant metropolitan skyline.
Natural muted green roadside trees.
Clean smooth grey asphalt.
Soft realistic contact shadows.
Natural bright daylight.
Balanced realistic color saturation.
High-quality automotive catalog photography.

One authentic dark green roadside directional sign
with the exact white lettering GARAGE 88 JAKARTA
and a white right-pointing arrow.

The final result must resemble a professionally
photographed vehicle on a prestigious modern
city boulevard.

The overall appearance should be clean,
luxurious, realistic and suitable for a consistent
premium used-car dealership catalog.

11. STRICT EXCLUSIONS

No generated text or typography except the single
GARAGE 88 JAKARTA roadside directional sign.

No generated prices.
No watermarks.
No added logos.
No floating graphics.
No advertising billboards.
No additional road signs.
No additional cars.
No pedestrians.
No traffic.
No road markings.
No white or yellow lines painted on the road.
No oversized buildings.
No close-up architecture.
No buildings cropped by the top edge.
No trees blocking the upper center.
No excessive background saturation.
No yellow-green foliage.
No rough asphalt texture.
No wet asphalt.
No smoke.
No fog.
No cinematic haze.
No rain.
No sunset.
No nighttime.
No neon lights.
No studio background.
No mirror reflection.
No modified vehicle.
No altered license plate.
No changed paint color.
No changed wheels.
No vehicle distortion.
No cropped vehicle.
No duplicated vehicle.
No artificial CGI appearance.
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

          // Pertahankan ukuran kendaraan.
          foreground_image_size: [860, 645],

          // Pertahankan posisi kendaraan.
          foreground_image_location: [110, 390],

          // Instagram portrait 4:5.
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
