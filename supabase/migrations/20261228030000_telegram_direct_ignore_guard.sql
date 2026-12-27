-- ChatGPT Direct Reviewer: staging only, no production writes.
ALTER TABLE public.telegram_car_inputs ADD COLUMN IF NOT EXISTS direct_review_result jsonb;
-- Existing raw_description is immutable to the reviewer. Keep source messages
-- in the parent row and use the confirmed published car relationship.
CREATE INDEX IF NOT EXISTS telegram_review_published_source_idx
ON public.telegram_car_inputs (resulting_car_id, started_at DESC)
WHERE publish_status = 'PUBLISHED';

CREATE OR REPLACE FUNCTION public.telegram_direct_apply_review(
  p_input_id uuid,
  p_expected_updated_at timestamptz,
  p_changes jsonb,
  p_expected_photo_snapshot jsonb,
  p_photo_order uuid[],
  p_review_note text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_draft public.telegram_car_inputs%ROWTYPE;
  v_corrected public.telegram_car_inputs%ROWTYPE;
  v_photos jsonb;
  v_changed_at timestamptz;
  v_before jsonb;
  v_audit jsonb;
  v_field text;
BEGIN
  IF jsonb_typeof(p_changes) IS DISTINCT FROM 'object'
     OR p_expected_updated_at IS NULL
     OR NULLIF(trim(p_review_note),'') IS NULL OR length(p_review_note)>2000
     OR (p_changes='{}'::jsonb AND p_photo_order IS NULL) THEN
    RAISE EXCEPTION 'Invalid review arguments';
  END IF;

  FOR v_field IN SELECT jsonb_object_keys(p_changes) LOOP
    IF v_field NOT IN ('brand','model','variant','color','odometer','branch','year','plate_number','transmission','fuel','credit_price','cash_price','dp')
       OR p_changes->v_field = 'null'::jsonb THEN
      RAISE EXCEPTION 'Unsafe review field';
    END IF;
    IF v_field IN ('odometer','year','credit_price','cash_price','dp') THEN
      IF jsonb_typeof(p_changes->v_field)<>'number' OR (p_changes->>v_field)!~'^[0-9]+$' THEN
        RAISE EXCEPTION 'Invalid review number';
      END IF;
      IF v_field='year' AND ((p_changes->>v_field)::numeric<1900 OR (p_changes->>v_field)::numeric>extract(year from current_date)+1) THEN
        RAISE EXCEPTION 'Invalid year';
      END IF;
    ELSE
      IF jsonb_typeof(p_changes->v_field)<>'string' OR length(trim(p_changes->>v_field)) NOT BETWEEN 1 AND 150 THEN
        RAISE EXCEPTION 'Invalid review text';
      END IF;
    END IF;
  END LOOP;
  IF p_changes?'branch' AND p_changes->>'branch' NOT IN ('AHA Gallery','AHA Nusantara','AHA Gajah Mada Cipondoh','AHA Gajah Mada Cipete','AHA Royal','Garage88 Kebayoran','Garage88 Basura','Garage88 Joglo','Garage88 Ciater','AHA ADEX') THEN
    RAISE EXCEPTION 'Unknown branch';
  END IF;
  IF p_changes?'fuel' AND p_changes->>'fuel' NOT IN ('Bensin','Diesel','Hybrid','Electric Vehicle') THEN
    RAISE EXCEPTION 'Invalid fuel';
  END IF;

  SELECT * INTO v_draft FROM public.telegram_car_inputs WHERE id=p_input_id FOR UPDATE;
  IF NOT FOUND OR v_draft.status IS DISTINCT FROM 'NEEDS_REVIEW'
      OR v_draft.publish_status IS NULL OR v_draft.publish_status NOT IN ('NOT_STARTED','FAILED')
      OR v_draft.parser_status IS NULL OR v_draft.parser_status NOT IN ('COMPLETED','PARTIAL')
      OR v_draft.review_decision = 'IGNORE_REPOST'
      OR v_draft.resulting_car_id IS NOT NULL
      OR v_draft.updated_at IS DISTINCT FROM p_expected_updated_at THEN
    RAISE EXCEPTION USING ERRCODE='40001', MESSAGE='Draft changed or is not editable';
  END IF;

  IF p_photo_order IS NOT NULL THEN
    PERFORM id FROM public.telegram_car_input_images WHERE input_id=p_input_id AND photo_sequence BETWEEN 2 AND 25 ORDER BY id FOR UPDATE;
    SELECT COALESCE(jsonb_agg(jsonb_build_object('id',id,'photo_sequence',photo_sequence,'is_selected',is_selected,'upload_status',upload_status) ORDER BY photo_sequence,id),'[]'::jsonb)
    INTO v_photos FROM public.telegram_car_input_images WHERE input_id=p_input_id AND photo_sequence BETWEEN 2 AND 25;
    IF v_photos IS DISTINCT FROM p_expected_photo_snapshot THEN
      RAISE EXCEPTION USING ERRCODE='40001', MESSAGE='Photo snapshot changed';
    END IF;
    IF EXISTS(SELECT 1 FROM public.telegram_car_input_images WHERE input_id=p_input_id AND photo_sequence BETWEEN 2 AND 25 AND is_selected=true AND upload_status IS DISTINCT FROM 'UPLOADED') THEN
      RAISE EXCEPTION 'Selected photo unavailable';
    END IF;
    PERFORM public.telegram_review_save_photo_order(p_input_id,p_photo_order);
  END IF;

  SELECT COALESCE(jsonb_object_agg(k,to_jsonb(v_draft)->k),'{}'::jsonb)
    INTO v_before FROM jsonb_object_keys(p_changes) AS keys(k);
  SELECT * INTO v_corrected FROM jsonb_populate_record(v_draft,p_changes);
  v_changed_at:=clock_timestamp();
  v_audit:=jsonb_build_object('source','CHATGPT_DIRECT','reviewed_at',v_changed_at,'before',v_before,'applied',p_changes,'photo_order',p_photo_order,'original_parser_warnings',v_draft.parser_warnings,'note',p_review_note);

  -- Revoke any stale publish decision after a staging change. User must review and choose again.
  UPDATE public.telegram_car_inputs SET
    brand=v_corrected.brand, model=v_corrected.model, variant=v_corrected.variant,
    color=v_corrected.color, odometer=v_corrected.odometer, branch=v_corrected.branch, year=v_corrected.year,
    plate_number=v_corrected.plate_number, transmission=v_corrected.transmission, fuel=v_corrected.fuel,
    credit_price=v_corrected.credit_price, cash_price=v_corrected.cash_price, dp=v_corrected.dp,
    direct_review_result=v_audit, review_decision='REVIEW_MANUAL',decision_car_id=NULL,
    decision_at=v_changed_at,updated_at=v_changed_at
  WHERE id=p_input_id;
  RETURN jsonb_build_object('success',true,'input_id',p_input_id,'updated_at',v_changed_at,'review_decision','REVIEW_MANUAL','applied',p_changes,'photo_order',p_photo_order,'production_changed',false);
END;
$$;
REVOKE ALL ON FUNCTION public.telegram_direct_apply_review(uuid,timestamptz,jsonb,jsonb,uuid[],text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.telegram_direct_apply_review(uuid,timestamptz,jsonb,jsonb,uuid[],text) TO service_role;
