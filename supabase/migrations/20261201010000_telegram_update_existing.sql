CREATE OR REPLACE FUNCTION public.telegram_review_publish_update_existing(
  p_input_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_draft public.telegram_car_inputs%ROWTYPE;
  v_car public.cars%ROWTYPE;
BEGIN
  -- Lock draft Telegram
  SELECT *
  INTO v_draft
  FROM public.telegram_car_inputs
  WHERE id = p_input_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Draft Telegram tidak ditemukan.';
  END IF;

  -- Validasi keputusan review
  IF v_draft.review_decision IS DISTINCT FROM 'UPDATE_EXISTING'
     OR v_draft.status IS DISTINCT FROM 'NEEDS_REVIEW'
     OR v_draft.decision_car_id IS NULL THEN
    RAISE EXCEPTION 'Keputusan UPDATE_EXISTING atau target mobil tidak valid.';
  END IF;

  -- Idempotency: jangan update ulang jika sudah berhasil
  IF v_draft.publish_status = 'PUBLISHED' THEN
    IF v_draft.resulting_car_id IS DISTINCT FROM v_draft.decision_car_id THEN
      RAISE EXCEPTION 'Target mobil publikasi tidak cocok.';
    END IF;

    RETURN jsonb_build_object(
      'success', true,
      'already_published', true,
      'car_id', v_draft.decision_car_id
    );
  END IF;

  IF COALESCE(v_draft.publish_status, 'NOT_STARTED')
       NOT IN ('NOT_STARTED', 'FAILED') THEN
    RAISE EXCEPTION 'Status publikasi tidak valid untuk UPDATE_EXISTING.';
  END IF;

  -- Lock mobil LIVE tujuan
  SELECT *
  INTO v_car
  FROM public.cars
  WHERE id = v_draft.decision_car_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Mobil LIVE tujuan tidak ditemukan.';
  END IF;

  IF v_car.status IS DISTINCT FROM 'READY' THEN
    RAISE EXCEPTION 'Mobil tujuan tidak berstatus READY.';
  END IF;

  IF NULLIF(TRIM(v_draft.brand), '') IS NULL
     OR NULLIF(TRIM(v_draft.model), '') IS NULL THEN
    RAISE EXCEPTION 'Brand dan model wajib tersedia.';
  END IF;

  -- Update hanya data kendaraan.
  -- Foto, galeri, cover, slug, branch, featured, dan status tidak disentuh.
  UPDATE public.cars
  SET
    brand = COALESCE(NULLIF(TRIM(v_draft.brand), ''), brand),
    model = COALESCE(NULLIF(TRIM(v_draft.model), ''), model),
    variant = COALESCE(NULLIF(TRIM(v_draft.variant), ''), variant),
    year = COALESCE(v_draft.year, year),
    color = COALESCE(NULLIF(TRIM(v_draft.color), ''), color),
    fuel = COALESCE(NULLIF(TRIM(v_draft.fuel), ''), fuel),
    transmission = COALESCE(NULLIF(TRIM(v_draft.transmission), ''), transmission),
    odometer = COALESCE(v_draft.odometer, odometer),
    credit_price = COALESCE(v_draft.credit_price, credit_price),
    cash_price = COALESCE(v_draft.cash_price, cash_price),
    dp = COALESCE(v_draft.dp, dp),
    plate_number = COALESCE(NULLIF(TRIM(v_draft.plate_number), ''), plate_number),
    tax_valid_until = COALESCE(NULLIF(TRIM(v_draft.tax_valid_until), ''), tax_valid_until),
    description = COALESCE(NULLIF(TRIM(v_draft.description), ''), description),
    cash_only = COALESCE(v_draft.cash_only, cash_only),
    updated_at = now()
  WHERE id = v_car.id;

  -- Tandai draft berhasil diproses
  UPDATE public.telegram_car_inputs
  SET
    resulting_car_id = v_car.id,
    publish_status = 'PUBLISHED',
    publish_error = NULL,
    publish_started_at = NULL,
    publish_attempt_id = gen_random_uuid(),
    updated_at = now()
  WHERE id = p_input_id;

  RETURN jsonb_build_object(
    'success', true,
    'already_published', false,
    'car_id', v_car.id
  );
END;
$function$;

REVOKE ALL ON FUNCTION
  public.telegram_review_publish_update_existing(uuid)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.telegram_review_publish_update_existing(uuid)
  TO service_role;
