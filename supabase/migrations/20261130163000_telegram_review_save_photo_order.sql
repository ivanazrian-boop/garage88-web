CREATE OR REPLACE FUNCTION public.telegram_review_save_photo_order(
  p_input_id uuid,
  p_image_ids uuid[]
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_expected_count integer;
  v_requested_count integer;
  v_distinct_count integer;
  v_matched_count integer;
  v_max_sequence integer;
  v_offset integer;
BEGIN
  -- Pastikan draft masih dalam status NEEDS_REVIEW.
  PERFORM 1
  FROM public.telegram_car_inputs
  WHERE id = p_input_id
    AND status = 'NEEDS_REVIEW'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Draft tidak ditemukan atau bukan NEEDS_REVIEW';
  END IF;

  -- Hitung seluruh foto yang dapat diurutkan (Telegram #2–25).
  SELECT COUNT(*)
  INTO v_expected_count
  FROM public.telegram_car_input_images
  WHERE input_id = p_input_id
    AND photo_sequence BETWEEN 2 AND 25;

  SELECT COALESCE(MAX(photo_sequence), 0)
  INTO v_max_sequence
  FROM public.telegram_car_input_images
  WHERE input_id = p_input_id;

  v_offset := v_max_sequence + v_expected_count + 1;

  v_requested_count := COALESCE(cardinality(p_image_ids), 0);

  SELECT COUNT(DISTINCT image_id)
  INTO v_distinct_count
  FROM unnest(COALESCE(p_image_ids, ARRAY[]::uuid[]))
    AS requested(image_id);

  -- Pastikan seluruh ID yang dikirim memang milik draft ini.
  SELECT COUNT(*)
  INTO v_matched_count
  FROM public.telegram_car_input_images img
  JOIN unnest(COALESCE(p_image_ids, ARRAY[]::uuid[]))
    AS requested(image_id)
    ON requested.image_id = img.id
  WHERE img.input_id = p_input_id
    AND img.photo_sequence BETWEEN 2 AND 25;

  IF v_requested_count <> v_expected_count
     OR v_distinct_count <> v_requested_count
     OR v_matched_count <> v_expected_count THEN
    RAISE EXCEPTION 'Daftar foto tidak lengkap, duplikat, atau tidak valid';
  END IF;

  -- Tahap 1: pindahkan sequence sementara agar tidak bentrok
  -- dengan unique constraint (input_id, photo_sequence).
  UPDATE public.telegram_car_input_images
  SET photo_sequence = photo_sequence + v_offset
  WHERE input_id = p_input_id
    AND photo_sequence BETWEEN 2 AND 25;

  -- Tahap 2: tetapkan urutan akhir sesuai array yang dikirim.
  UPDATE public.telegram_car_input_images AS img
  SET photo_sequence = ordered.ordinality::integer + 1
  FROM unnest(p_image_ids) WITH ORDINALITY
    AS ordered(image_id, ordinality)
  WHERE img.id = ordered.image_id
    AND img.input_id = p_input_id;

END;
$$;

REVOKE ALL ON FUNCTION
  public.telegram_review_save_photo_order(uuid, uuid[])
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.telegram_review_save_photo_order(uuid, uuid[])
TO service_role;
