
-- ============================================================
-- GARAGE88 - TELEGRAM REVIEW POST_NEW
-- Safe claim, retry, finalize and failure handling
-- ============================================================

-- 1. PUBLICATION STATE
ALTER TABLE public.telegram_car_inputs
  ADD COLUMN IF NOT EXISTS publish_status text
    NOT NULL DEFAULT 'NOT_STARTED',
  ADD COLUMN IF NOT EXISTS publish_error text,
  ADD COLUMN IF NOT EXISTS publish_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS publish_attempt_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.telegram_car_inputs'::regclass
      AND conname = 'telegram_car_inputs_publish_status_check'
  ) THEN
    ALTER TABLE public.telegram_car_inputs
      ADD CONSTRAINT telegram_car_inputs_publish_status_check
      CHECK (
        publish_status IN (
          'NOT_STARTED',
          'PROCESSING',
          'FAILED',
          'PUBLISHED'
        )
      );
  END IF;
END;
$$;


-- ============================================================
-- 2. CLAIM POST_NEW
-- Membuat mobil DRAFT satu kali.
-- Retry selalu menggunakan resulting_car_id yang sama.
-- ============================================================

CREATE OR REPLACE FUNCTION public.telegram_review_claim_post_new(
  p_input_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_draft public.telegram_car_inputs%ROWTYPE;
  v_car_id uuid;
  v_car_status text;
  v_attempt_id uuid;
  v_slug_base text;
  v_slug text;
  v_suffix integer := 1;
BEGIN
  SELECT *
  INTO v_draft
  FROM public.telegram_car_inputs
  WHERE id = p_input_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Draft Telegram tidak ditemukan.';
  END IF;

  IF v_draft.review_decision <> 'POST_NEW' THEN
    RAISE EXCEPTION 'Keputusan draft bukan POST_NEW.';
  END IF;

  IF v_draft.status <> 'NEEDS_REVIEW' THEN
    RAISE EXCEPTION 'Draft tidak berada dalam status NEEDS_REVIEW.';
  END IF;

  IF NULLIF(TRIM(v_draft.brand), '') IS NULL
     OR NULLIF(TRIM(v_draft.model), '') IS NULL
     OR v_draft.year IS NULL THEN
    RAISE EXCEPTION 'Brand, model, dan tahun wajib diisi.';
  END IF;

  -- Sudah memiliki mobil: jangan pernah membuat mobil kedua.
  IF v_draft.resulting_car_id IS NOT NULL THEN

    SELECT id, status
    INTO v_car_id, v_car_status
    FROM public.cars
    WHERE id = v_draft.resulting_car_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION
        'resulting_car_id terisi tetapi mobil tidak ditemukan. Perlu pemeriksaan manual.';
    END IF;

    -- Publikasi selesai: validasi status mobil.
    IF v_draft.publish_status = 'PUBLISHED' THEN

      IF v_car_status IS DISTINCT FROM 'READY' THEN
        RAISE EXCEPTION
          'Draft PUBLISHED tetapi mobil bukan READY.';
      END IF;

      RETURN jsonb_build_object(
        'car_id', v_car_id,
        'attempt_id', v_draft.publish_attempt_id,
        'publish_status', 'PUBLISHED'
      );
    END IF;

    -- Jangan mengambil alih proses yang belum selesai.
    IF v_draft.publish_status = 'PROCESSING' THEN
      RAISE EXCEPTION
        'Publikasi masih PROCESSING. Periksa proses sebelumnya sebelum retry.';
    END IF;

    -- Retry hanya boleh melanjutkan mobil DRAFT.
    IF v_car_status IS DISTINCT FROM 'DRAFT' THEN
      RAISE EXCEPTION
        'Mobil hasil sebelumnya bukan DRAFT. Retry dihentikan untuk pemeriksaan manual.';
    END IF;

    v_attempt_id := gen_random_uuid();

    UPDATE public.telegram_car_inputs
    SET
      publish_status = 'PROCESSING',
      publish_error = NULL,
      publish_started_at = now(),
      publish_attempt_id = v_attempt_id,
      updated_at = now()
    WHERE id = p_input_id;

    RETURN jsonb_build_object(
      'car_id', v_car_id,
      'attempt_id', v_attempt_id,
      'publish_status', 'PROCESSING'
    );
  END IF;

  -- Draft belum pernah membuat mobil.
  IF v_draft.publish_status NOT IN ('NOT_STARTED', 'FAILED') THEN
    RAISE EXCEPTION
      'Status publikasi tidak valid untuk membuat mobil baru.';
  END IF;

  -- Bentuk slug.
  v_slug_base := regexp_replace(
    lower(
      concat_ws(
        '-',
        v_draft.brand,
        v_draft.model,
        v_draft.variant,
        v_draft.year::text,
        v_draft.plate_number
      )
    ),
    '[^a-z0-9]+',
    '-',
    'g'
  );

  v_slug_base := trim(both '-' FROM v_slug_base);

  IF v_slug_base = '' THEN
    RAISE EXCEPTION 'Slug mobil tidak dapat dibuat.';
  END IF;

  -- Serialisasi slug untuk menghindari benturan bersamaan.
  PERFORM pg_advisory_xact_lock(
    hashtextextended(v_slug_base, 0)
  );

  v_slug := v_slug_base;

  WHILE EXISTS (
    SELECT 1
    FROM public.cars
    WHERE slug = v_slug
  ) LOOP
    v_suffix := v_suffix + 1;
    v_slug := v_slug_base || '-' || v_suffix::text;
  END LOOP;

  v_car_id := gen_random_uuid();
  v_attempt_id := gen_random_uuid();

  -- Buat mobil dalam status DRAFT.
  INSERT INTO public.cars (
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
    plate_number,
    tax_valid_until,
    description,
    branch,
    cash_only,
    status,
    featured,
    cover_needs_regenerate
  )
  VALUES (
    v_car_id,
    v_slug,
    TRIM(v_draft.brand),
    TRIM(v_draft.model),
    v_draft.variant,
    v_draft.year,
    v_draft.color,
    v_draft.fuel,
    v_draft.transmission,
    COALESCE(v_draft.odometer, 0),
    v_draft.credit_price,
    v_draft.cash_price,
    v_draft.dp,
    v_draft.plate_number,
    v_draft.tax_valid_until,
    v_draft.description,
    v_draft.branch,
    COALESCE(v_draft.cash_only, false),
    'DRAFT',
    false,
    false
  );

  UPDATE public.telegram_car_inputs
  SET
    resulting_car_id = v_car_id,
    publish_status = 'PROCESSING',
    publish_error = NULL,
    publish_started_at = now(),
    publish_attempt_id = v_attempt_id,
    updated_at = now()
  WHERE id = p_input_id;

  RETURN jsonb_build_object(
    'car_id', v_car_id,
    'attempt_id', v_attempt_id,
    'publish_status', 'PROCESSING'
  );
END;
$$;

REVOKE ALL ON FUNCTION
  public.telegram_review_claim_post_new(uuid)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.telegram_review_claim_post_new(uuid)
TO service_role;


-- ============================================================
-- 3. FINALIZE POST_NEW
-- Mobil READY hanya setelah galeri valid.
-- Minimal 1 foto, maksimal 10 foto.
-- ============================================================

CREATE OR REPLACE FUNCTION public.telegram_review_finalize_post_new(
  p_input_id uuid,
  p_car_id uuid,
  p_attempt_id uuid
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_draft public.telegram_car_inputs%ROWTYPE;
  v_car public.cars%ROWTYPE;
  v_photo_count integer;
  v_distinct_orders integer;
  v_min_order integer;
  v_max_order integer;
BEGIN
  SELECT *
  INTO v_draft
  FROM public.telegram_car_inputs
  WHERE id = p_input_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Draft Telegram tidak ditemukan.';
  END IF;

  -- Fence setiap proses dengan attempt token.
  IF v_draft.review_decision <> 'POST_NEW'
     OR v_draft.status <> 'NEEDS_REVIEW'
     OR v_draft.resulting_car_id IS DISTINCT FROM p_car_id
     OR v_draft.publish_attempt_id IS DISTINCT FROM p_attempt_id THEN
    RAISE EXCEPTION 'Token atau draft publikasi tidak cocok.';
  END IF;

  -- Idempotent finalize: publikasi yang sudah selesai.
  IF v_draft.publish_status = 'PUBLISHED' THEN

    SELECT *
    INTO v_car
    FROM public.cars
    WHERE id = p_car_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Mobil PUBLISHED tidak ditemukan.';
    END IF;

    IF v_car.status IS DISTINCT FROM 'READY' THEN
      RAISE EXCEPTION 'Draft PUBLISHED tetapi mobil bukan READY.';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.car_images
      WHERE car_id = p_car_id
        AND sort_order IS NULL
    ) THEN
      RAISE EXCEPTION 'Ada foto PUBLISHED tanpa sort_order.';
    END IF;

    SELECT
      count(*),
      count(DISTINCT sort_order),
      min(sort_order),
      max(sort_order)
    INTO
      v_photo_count,
      v_distinct_orders,
      v_min_order,
      v_max_order
    FROM public.car_images
    WHERE car_id = p_car_id;

    IF v_photo_count < 1 OR v_photo_count > 10 THEN
      RAISE EXCEPTION
        'Jumlah foto PUBLISHED harus antara 1 dan 10. Ditemukan: %.',
        v_photo_count;
    END IF;

    IF v_distinct_orders <> v_photo_count
       OR v_min_order <> 1
       OR v_max_order <> v_photo_count THEN
      RAISE EXCEPTION
        'Urutan foto PUBLISHED tidak lengkap atau memiliki duplikasi.';
    END IF;

    RETURN v_photo_count;
  END IF;

  IF v_draft.publish_status <> 'PROCESSING' THEN
    RAISE EXCEPTION 'Status publikasi bukan PROCESSING.';
  END IF;

  SELECT *
  INTO v_car
  FROM public.cars
  WHERE id = p_car_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Mobil tidak ditemukan.';
  END IF;

  IF v_car.status IS DISTINCT FROM 'DRAFT' THEN
    RAISE EXCEPTION 'Status mobil bukan DRAFT.';
  END IF;

  -- Tolak NULL pada urutan foto.
  IF EXISTS (
    SELECT 1
    FROM public.car_images
    WHERE car_id = p_car_id
      AND sort_order IS NULL
  ) THEN
    RAISE EXCEPTION 'Ada foto LIVE tanpa sort_order.';
  END IF;

  SELECT
    count(*),
    count(DISTINCT sort_order),
    min(sort_order),
    max(sort_order)
  INTO
    v_photo_count,
    v_distinct_orders,
    v_min_order,
    v_max_order
  FROM public.car_images
  WHERE car_id = p_car_id;

  IF v_photo_count < 1 OR v_photo_count > 10 THEN
    RAISE EXCEPTION
      'Jumlah foto LIVE harus antara 1 dan 10. Ditemukan: %.',
      v_photo_count;
  END IF;

  IF v_distinct_orders <> v_photo_count
     OR v_min_order <> 1
     OR v_max_order <> v_photo_count THEN
    RAISE EXCEPTION
      'Urutan foto LIVE tidak lengkap atau memiliki duplikasi.';
  END IF;

  -- Kedua update berlangsung dalam satu transaksi PostgreSQL.
  UPDATE public.cars
  SET
    status = 'READY',
    updated_at = now()
  WHERE id = p_car_id;

  UPDATE public.telegram_car_inputs
  SET
    publish_status = 'PUBLISHED',
    publish_error = NULL,
    publish_started_at = NULL,
    updated_at = now()
  WHERE id = p_input_id;

  RETURN v_photo_count;
END;
$$;

REVOKE ALL ON FUNCTION
  public.telegram_review_finalize_post_new(uuid, uuid, uuid)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.telegram_review_finalize_post_new(uuid, uuid, uuid)
TO service_role;


-- ============================================================
-- 4. FAIL POST_NEW
-- Mencatat error tanpa menghapus staging.
-- ============================================================

CREATE OR REPLACE FUNCTION public.telegram_review_fail_post_new(
  p_input_id uuid,
  p_attempt_id uuid,
  p_error text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.telegram_car_inputs
  SET
    publish_status = 'FAILED',
    publish_error = left(
      COALESCE(p_error, 'Unknown error'),
      2000
    ),
    publish_started_at = NULL,
    publish_attempt_id = NULL,
    updated_at = now()
  WHERE id = p_input_id
    AND review_decision = 'POST_NEW'
    AND status = 'NEEDS_REVIEW'
    AND resulting_car_id IS NOT NULL
    AND publish_attempt_id = p_attempt_id
    AND publish_status = 'PROCESSING';

  IF NOT FOUND THEN
    RAISE EXCEPTION
      'Draft tidak ditemukan, token tidak cocok, atau publikasi sudah selesai.';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION
  public.telegram_review_fail_post_new(uuid, uuid, text)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.telegram_review_fail_post_new(uuid, uuid, text)
TO service_role;


-- ============================================================
-- 5. CAR IMAGES UNIQUE ORDER
-- Satu sort_order hanya boleh digunakan sekali per mobil.
-- ============================================================

CREATE UNIQUE INDEX IF NOT EXISTS car_images_car_id_sort_order_uidx
ON public.car_images (car_id, sort_order)
WHERE sort_order IS NOT NULL;
