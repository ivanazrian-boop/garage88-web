import { env } from "cloudflare:workers";
import { createClient } from "@supabase/supabase-js";

import {
  buildGarage88IgCoverHtml,
  buildGarage88AutoHeroTitle,
} from "./igCoverTemplate";

import {
  buildGarage88MetaSquareHtml,
} from "./metaSquareTemplate";


type BrowserBinding = {
  quickAction: (
    action: "screenshot",
    options: Record<string, unknown>
  ) => Promise<Response>;
};

type CoverSourceSlot = "1" | "2";
type CoverFontMode = "black" | "white";

function getRequiredEnv(name: string): string {
  const value = (env as unknown as Record<string, unknown>)[name];

  if (!value || typeof value !== "string") {
    throw new Error(`Missing Cloudflare env: ${name}`);
  }

  return value;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function renderJpeg(
  browser: BrowserBinding,
  html: string,
  width: number,
  height: number
): Promise<Uint8Array> {
  const maxAttempts = 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const response = await browser.quickAction("screenshot", {
      html,
      viewport: {
        width,
        height,
        deviceScaleFactor: 1,
      },
      screenshotOptions: {
        type: "jpeg",
        quality: 92,
        fullPage: false,
      },
      gotoOptions: {
        waitUntil: "networkidle0",
        timeout: 30000,
      },
    });

    if (response.ok) {
      return new Uint8Array(await response.arrayBuffer());
    }

    if (response.status === 429 && attempt < maxAttempts) {
      console.log(
        `Browser rate limit. Retry ${attempt}/${maxAttempts}`
      );

      await sleep(11_000);
      continue;
    }

    throw new Error(
      `Browser screenshot failed (${response.status}): ${await response.text()}`
    );
  }

  throw new Error("Browser screenshot failed after retries");
}

export async function getGarage88Logo(){
  const bindings=env as unknown as Record<string,unknown>;
  const assets=bindings.ASSETS as {fetch:(request:Request)=>Promise<Response>}|undefined;
  if(!assets)throw new Error("ASSETS binding missing");
  const response=await assets.fetch(new Request("https://garage88.site/logo-garage-88.png"));
  if(!response.ok||!response.headers.get("content-type")?.includes("image/png"))throw new Error("Garage88 logo unavailable");
  const bytes=new Uint8Array(await response.arrayBuffer());if(bytes.length<10||bytes.length>2_000_000)throw new Error("Logo invalid");
  let binary="";for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return "data:image/png;base64,"+btoa(binary);
}

type QueueCover = { jobId: string; sourceUrl: string; logoDataUrl: string; force: boolean };
export async function generateCovers(id: string | undefined, request: Request, ai?: QueueCover) {
  try {

    if (!id) {
      return new Response("Missing car id", {
        status: 400,
      });
    }

    /* =================================
       READ OPTIONS FROM ADMIN
       ================================= */

    let heroFromAdmin: string | null = null;
    let sourceSlot: CoverSourceSlot = "1";
    let fontMode: CoverFontMode = "black";

    const contentType = request.headers.get("content-type") ?? "";

    if (contentType.includes("application/json")) {
      try {
        const body = (await request.json()) as {
          hero_title?: unknown;
          source_slot?: unknown;
          font_mode?: unknown;
        };

        /*
         * null = hero_title field tidak dikirim.
         * ""   = user mengosongkan field, kembali ke AUTO.
         */
        if (
          Object.prototype.hasOwnProperty.call(body, "hero_title")
        ) {
          heroFromAdmin =
            typeof body.hero_title === "string"
              ? body.hero_title.trim()
              : "";
        }

        // Backward compatible: request lama otomatis memakai PhotoRoom 1.
        if (body.source_slot === "1" || body.source_slot === "2") {
          sourceSlot = body.source_slot;
        }

        // Backward compatible: request lama otomatis memakai Black Font.
        if (body.font_mode === "black" || body.font_mode === "white") {
          fontMode = body.font_mode;
        }
      } catch {
        heroFromAdmin = null;
        sourceSlot = "1";
        fontMode = "black";
      }
    }

    /* =================================
       ENV
       ================================= */

    const supabaseUrl = getRequiredEnv("SUPABASE_URL");
    const serviceKey = getRequiredEnv("SUPABASE_SERVICE_KEY");

    const browser = (env as unknown as Record<string, unknown>).BROWSER as
      | BrowserBinding
      | undefined;

    if (!browser) {
      throw new Error("Missing Cloudflare BROWSER binding");
    }

    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: {
        persistSession: false,
      },
    });

    /* =================================
       GET CAR
       ================================= */

    const { data: car, error: carError } = await supabase
      .from("cars")
      .select("*")
      .eq("id", id)
      .single();

    if (carError || !car) {
      throw new Error(carError?.message || "Car not found");
    }

    /* =================================
       SELECT PHOTOROOM SOURCE
       ================================= */

    if (ai && (car.status !== "READY" || (!ai.force && car.ig_image_url?.trim() && car.meta_image_url?.trim()))) {
      return Response.json({ok:false,skipped:true,error:"Unit not READY or covers already complete"}, {status:409});
    }
    const sourceImageUrl = ai?.sourceUrl ?? String(
      sourceSlot === "2"
        ? car.cover_source_image_url_2 ?? ""
        : car.cover_source_image_url ?? ""
    ).trim();

    if (ai && car.cover_source_image_url !== ai.sourceUrl) {
      throw new Error("PhotoRoom 1 changed before rendering; covers not published.");
    }

    if (!sourceImageUrl) {
      return new Response(
        sourceSlot === "2"
          ? "PhotoRoom 2 belum diupload. Pilih PhotoRoom 1 atau upload PhotoRoom 2 terlebih dahulu."
          : "PhotoRoom 1 belum diupload. Upload PHOTOROOM POLOS terlebih dahulu.",
        {
          status: 400,
        }
      );
    }

    console.log("Cover source slot:", sourceSlot);
    console.log("Cover font mode:", fontMode);

    /* =================================
       HERO
       ================================= */

    const existingHero = String(car.cover_hero_title ?? "").trim();

    let resolvedHero = "";

    /*
     * Kalau admin mengirim field:
     * ada isi -> pakai isi admin
     * kosong   -> buat AUTO lagi
     */
    if (heroFromAdmin !== null) {
      resolvedHero =
        heroFromAdmin || buildGarage88AutoHeroTitle(car);
    }
    /*
     * Kalau request lama / script lain:
     * gunakan yang sudah tersimpan.
     */
    else if (existingHero) {
      resolvedHero = existingHero;
    }
    /*
     * Belum pernah punya Hero:
     * generate otomatis.
     */
    else {
      resolvedHero = buildGarage88AutoHeroTitle(car);
    }

    resolvedHero = resolvedHero
      .replace(/\s+/g, " ")
      .trim()
      .toUpperCase();

    console.log("Cover Hero:", resolvedHero);

    /*
     * Data yang diberikan ke kedua template.
     */
    const carForCover = {
      ...car,
      cover_hero_title: resolvedHero,
    };

    /* =================================
       BUILD HTML
       ================================= */

    let igHtml = buildGarage88IgCoverHtml(
      carForCover,
      sourceImageUrl,
      fontMode
    );

    let metaHtml = buildGarage88MetaSquareHtml(
      carForCover,
      sourceImageUrl,
      fontMode
    );

    /* =================================
       IG
       ================================= */

    // Queue source stays plain; when manually rendering it later, preserve its yellow logo too.
    const logoDataUrl = ai?.logoDataUrl ?? (/\/cover-source\/adigsi-ai\.image(?:\?|$)/.test(sourceImageUrl) ? await getGarage88Logo() : null);
    if (logoDataUrl) {
      const overlay = (html: string, width: number, height: number) => {
        const marker = '<div class="cover">';
        if (!html.includes(marker)) throw new Error("Cover template changed; logo insertion point missing");
        const logo = `<div style="position:absolute;left:56px;top:0;width:${width}px;height:${height}px;background:#ffeb3b;display:flex;align-items:center;justify-content:center;z-index:4"><img src="${logoDataUrl}" style="width:78%;height:80%;object-fit:contain" alt="Garage88"></div>`;
        return html.replace(marker, marker + logo);
      };
      igHtml = overlay(igHtml, 176, 148);
      // Meta auto titles can start at y=92; keep the badge above that line.
      metaHtml = overlay(metaHtml, 136, 84);
    }

    console.log("Render IG Cover...");

    const igJpeg = await renderJpeg(
      browser,
      igHtml,
      1080,
      1350
    );

    await sleep(11_000);

    /* =================================
       META
       ================================= */

    console.log("Render Meta Cover...");

    const metaJpeg = await renderJpeg(
      browser,
      metaHtml,
      1080,
      1080
    );

    /* =================================
       CLOUDFLARE R2 STORAGE
       ================================= */

    const bindings = env as unknown as Record<string, unknown>;

    const bucket = bindings.R2_BUCKET as
      | {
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
        }
      | undefined;

    if (!bucket) {
      throw new Error("R2_BUCKET binding tidak tersedia");
    }

    const publicBase = getRequiredEnv("R2_PUBLIC_URL").replace(
      /\/+$/,
      ""
    );

    // Pertahankan path R2 lama agar hasil tetap overwrite.
    const igPath = ai ? `cars/${id}/generated/adigsi-${ai.jobId}-ig.jpg` : `cars/${id}/generated/ig-cover.jpg`;
    const metaPath = ai ? `cars/${id}/generated/adigsi-${ai.jobId}-meta.jpg` : `cars/${id}/generated/meta-cover.jpg`;

    if (igJpeg.length === 0 || metaJpeg.length === 0) {
      throw new Error("Hasil render IG atau Meta kosong");
    }

    await Promise.all([
      bucket.put(igPath, igJpeg, {
        httpMetadata: {
          contentType: "image/jpeg",
          cacheControl: "public, max-age=3600",
        },
      }),
      bucket.put(metaPath, metaJpeg, {
        httpMetadata: {
          contentType: "image/jpeg",
          cacheControl: "public, max-age=3600",
        },
      }),
    ]);

    const igUrl = `${publicBase}/${igPath}`;
    const metaUrl = `${publicBase}/${metaPath}`;

    /* =================================
       SAVE EVERYTHING
       ================================= */

    let update = supabase
      .from("cars")
      .update({
        cover_hero_title: resolvedHero,
        cover_needs_regenerate: false,
        ig_image_url: igUrl,
        meta_image_url: metaUrl,
      })
      .eq("id", id);
    if (ai) {
      // Do not overwrite a concurrently edited hero/cover or a booked unit.
      update = update.eq("status", "READY");
      for (const col of ["cover_hero_title","ig_image_url","meta_image_url","cover_source_image_url"] as const) {
        update = car[col] == null ? update.is(col,null) : update.eq(col,car[col]);
      }
    }
    const {data: changed, error: updateError} = await update.select("id").maybeSingle();
    if (!changed && !updateError) throw new Error("Car changed while rendering; covers not published");

    if (updateError) {
      throw new Error(`DB update: ${updateError.message}`);
    }

    return Response.json({
      ok: true,
      car_id: id,
      cover_hero_title: resolvedHero,
      source_slot: sourceSlot,
      font_mode: fontMode,
      source_image_url: sourceImageUrl,
      ig_image_url: igUrl,
      meta_image_url: metaUrl,
    });
  } catch (error) {
    console.error("generate-covers:", error);

    return Response.json(
      {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : String(error),
      },
      {
        status: 500,
      }
    );
  }
}
