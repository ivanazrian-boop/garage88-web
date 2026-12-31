
import { env } from "cloudflare:workers";
import { createClient } from "@supabase/supabase-js";

type R2BucketBinding = {
  head: (key: string) => Promise<{customMetadata?: Record<string,string>} | null>;
  put: (
    key: string,
    value: Uint8Array,
    options?: {
      customMetadata?: Record<string,string>;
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

export async function generateAdigsiAi(id: string | undefined, jobId?: string, savedSourceRequired = false) {
  try {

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

    // Reuse one R2 object per car rather than creating one source per queue job.
    // The job ID in metadata prevents retries from accidentally using another job's image.
    const jobPath = jobId ? `cars/${id}/cover-source/adigsi-ai.image` : null;
    const jobUrl = jobPath ? `${publicBase}/${jobPath}?v=${jobId}` : null;
    async function saveSource(publicUrl: string) {
      // PhotoRoom 1 is the only active source field; PhotoRoom 2 is untouched.
      let update = supabase.from("cars")
        .update({cover_source_image_url: publicUrl, ...(jobId ? {cover_needs_regenerate: true} : {})}).eq("id", id);
      if (jobId) {
        update = update.eq("status", "READY");
        // If a saved job has already set PhotoRoom 1, protect a subsequent manual edit.
        if (savedSourceRequired) update = update.eq("cover_source_image_url",publicUrl);
        const {data,error} = await update.select("id").maybeSingle();
        if(error) throw new Error("Failed to save PhotoRoom 1: "+error.message);
        if(!data) throw new Error("Car is no longer READY or PhotoRoom 1 was changed after this job.");
      } else {
        const {error} = await update;
        if(error) throw new Error("Failed to save legacy source: "+error.message);
      }
    }
    if (jobPath && jobUrl) {
      const current = await bucket.head(jobPath);
      if (current?.customMetadata?.jobId === jobId) {
        await saveSource(jobUrl);
        return Response.json({ok:true,cover_source_image_url:jobUrl,recovered:true});
      }
      if (savedSourceRequired) {
        throw new Error("Saved source unavailable or overwritten by a later job. No new Bria request sent.");
      }
    }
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
    // PREMIUM URBAN BOULEVARD V4
    // BLUE SKY & VOLUMETRIC PUFFY CLOUDS
    // ====================================================

    const sceneDescription = `
PREMIUM PHOTOREALISTIC AUTOMOTIVE COMMERCIAL PHOTOGRAPHY.

A luxurious, spacious modern metropolitan boulevard
on a beautiful bright tropical sunny day.

A vibrant natural blue sky filled with beautiful
large, thick, fluffy white cumulus clouds.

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

2. BLUE SKY AND VOLUMETRIC CUMULUS CLOUDS

Create a large, open and beautiful natural blue sky.

The upper 35 percent of the entire portrait composition
should be dominated by blue sky and beautiful white clouds.

Use a rich but natural medium sky-blue color.

Create large, thick, fluffy, three-dimensional
white cumulus clouds with realistic volume and depth.

The clouds should have:

- Soft cotton-like shapes.
- Large rounded cloud formations.
- Thick volumetric structures.
- Natural bright white sunlit surfaces.
- Subtle soft grey shading underneath.
- Realistic layered depth.
- Organic and irregular edges.
- Beautiful natural highlights.
- Realistic tropical daytime atmosphere.

The clouds should occupy approximately
40 to 50 percent of the visible sky area.

Maintain beautiful open blue sky between
the individual cloud formations.

Place larger cloud formations behind the distant skyline
and toward the upper left and upper right portions.

Allow some beautiful thick clouds to extend
naturally across the upper background.

Keep the central headline area visually balanced,
bright and relatively uncluttered.

The clouds must feel alive, fresh, expressive
and naturally formed.

Create an uplifting premium tropical atmosphere
similar to a beautiful sunny afternoon in Jakarta.

The sky must not look empty, flat or artificial.

Avoid a completely cloudless sky.
Avoid small scattered insignificant clouds.
Avoid thin wispy cirrus clouds as the dominant cloud type.
Avoid flat two-dimensional clouds.
Avoid dark grey storm clouds.
Avoid thunderstorms.
Avoid overcast weather.
Avoid fog and haze.
Avoid dramatic sunset colors.

Keep the scene bright, sunny, optimistic
and naturally photorealistic.

No buildings extending into the uppermost portion.
No overhead wires.
No tree branches covering the upper center.

3. DISTANT CITY SKYLINE

Create a sophisticated modern metropolitan skyline
inspired by the premium business districts of Jakarta.

Use elegant contemporary glass skyscrapers
located far in the background.

The skyscrapers must appear distant,
moderately sized and naturally proportioned.

Show the complete tops of the buildings
with visible blue sky and fluffy clouds above them.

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

The skyline should blend naturally with
the beautiful tropical blue sky and thick white clouds.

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

5. ROAD AND FOREGROUND - CRITICAL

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
No arrows.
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

6. LIGHTING AND EXPOSURE

Use beautiful natural late-morning daylight
on a bright tropical partly cloudy day.

Soft, balanced outdoor illumination.

Create natural daylight that complements
the bright blue sky and thick white clouds.

Realistic automotive paint highlights
and natural reflections on glass and chrome.

Maintain natural exposure on the vehicle.

The background should be bright, inviting,
premium and refined.

Use realistic colors with slightly restrained
background saturation.

The blue sky should appear vivid but natural.

The white clouds must have realistic highlights
without losing their volumetric details.

Avoid extreme contrast.
Avoid harsh highlights.
Avoid overexposure.
Avoid dramatic cinematic lighting.
Avoid artificial glow.
Avoid lens flare.
Avoid excessive HDR effects.

The vehicle must remain the strongest
visual subject of the image.

7. NATURAL VEHICLE CONTACT SHADOW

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

8. PORTRAIT ADVERTISING COMPOSITION

Use a professional 4:5 portrait composition.

Horizontally center the original vehicle
slightly below the vertical center.

Keep the complete vehicle fully visible
with comfortable left and right margins.

Maintain three clean visual regions:

UPPER REGION:

Beautiful expansive natural blue sky,
large thick fluffy white cumulus clouds,
and a distant modern city skyline.

The upper region should feel lively,
fresh, spacious and premium.

MIDDLE REGION:

The original vehicle as the dominant subject.

LOWER REGION:

Clean, uninterrupted medium-light grey asphalt
for prices and vehicle specifications.

The entire composition should feel balanced,
spacious, natural and professionally photographed.

Do not allow background elements
to compete with the vehicle.

9. FINAL VISUAL STYLE

Premium automotive commercial advertising.
Luxury modern urban boulevard.
Beautiful expansive blue sky.
Large thick fluffy white cumulus clouds.
Natural volumetric cloud formations.
Bright tropical sunny atmosphere.
Distant elegant metropolitan skyline.
Natural muted green roadside trees.
Clean smooth grey asphalt.
Soft realistic contact shadows.
Natural bright daylight.
Balanced realistic color saturation.
High-quality automotive catalog photography.

The final result must resemble a professionally
photographed vehicle on a prestigious modern
city boulevard during a beautiful tropical day.

The sky should appear particularly beautiful,
fresh, lively and naturally photorealistic.

The overall appearance should be clean,
luxurious, realistic and suitable for a consistent
premium used-car dealership catalog.

10. STRICT EXCLUSIONS

No generated text.
No typography.
No prices.
No watermarks.
No added logos.
No advertisements.
No billboards.
No roadside signs.
No additional cars.
No pedestrians.
No traffic.
No road markings.
No white or yellow lines.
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
No thunderstorms.
No dark storm clouds.
No overcast sky.
No flat artificial clouds.
No empty cloudless sky.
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
        ...(jobId ? { signal: AbortSignal.timeout(180_000) } : {}),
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
    const imageResponse = await fetch(generatedUrl, jobId ? {signal: AbortSignal.timeout(30_000)} : undefined);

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

    // Queue overwrites its single stable R2 source; legacy button keeps its old behavior.
    const path = jobPath ??
      `cars/${id}/cover-source/adigsi-ai-${Date.now()}-${crypto.randomUUID()}.${ext}`;

    await bucket.put(path, bytes, {
      ...(jobId ? {customMetadata:{jobId}} : {}),
      httpMetadata: {
        contentType,
        cacheControl: jobId ? "no-store, no-cache, max-age=0, must-revalidate" : "public, max-age=31536000, immutable",
      },
    });

    const publicUrl = jobUrl ?? `${publicBase}/${path}`;

    await saveSource(publicUrl);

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
}
