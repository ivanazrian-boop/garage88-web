import { createSupabaseServerClient } from "./supabaseServer";

export const IG_RESPONSE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  "X-Content-Type-Options": "nosniff",
};

export function getEligibleIgCars() {
  const supabase = createSupabaseServerClient();

  return supabase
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
        credit_price,
        cash_price,
        dp,
        branch,
        status,
        description,
        ig_image_url,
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
    .eq("status", "READY")
    .not("ig_image_url", "is", null)
    .ilike("ig_image_url", "https://%")
    .not("branch", "ilike", "%bali%")
    .not("branch", "ilike", "%pekalongan%");
}

type IgCar = {
  id: string;
  slug: string | null;
  brand: string | null;
  model: string | null;
  variant: string | null;
  year: number | null;
  color: string | null;
  fuel: string | null;
  transmission: string | null;
  odometer: number | null;
  credit_price: number | null;
  cash_price: number | null;
  dp: number | null;
  status: string;
  description: string | null;
  ig_image_url: string;
  created_at: string | null;
  updated_at: string | null;
  images?: {
    id: string;
    image_url: string | null;
    sort_order: number | null;
  }[] | null;
};

export function mapIgCar(car: IgCar) {
  const photos = [...(car.images ?? [])]
    .filter((image) => {
      if (!image.image_url) return false;

      try {
        const url = new URL(image.image_url);

        return (
          url.protocol === "https:" &&
          !url.pathname.includes("/generated/") &&
          !url.pathname.includes("/cover-source/")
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
      sort_order: image.sort_order,
    }));

  const name = [
    car.brand,
    car.model,
    car.variant,
    car.year,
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
      color: car.color,
    },

    odometer: car.odometer,

    pricing: {
      credit_price: car.credit_price,
      cash_price: car.cash_price,
      dp_minimum: car.dp,
    },

    status: car.status,
    publishable: car.status === "READY",

    description: car.description,

    ig_cover_url: car.ig_image_url,

    cover_image: photos[0]?.url ?? null,

    photos,

    detail_url: car.slug
      ? `https://garage88.site/detail/${encodeURIComponent(car.slug)}`
      : null,

    created_at: car.created_at,
    updated_at: car.updated_at,
  };
}