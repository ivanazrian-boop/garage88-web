-- Scoped direct POST_NEW claim, reuses the existing fenced publication RPC.
-- Never invoke from anon/authenticated clients.
CREATE OR REPLACE FUNCTION public.telegram_direct_claim_post_new(
  p_input_id uuid, p_expected_updated_at timestamptz,
  p_expected_photo_snapshot jsonb, p_public_description text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE
  d public.telegram_car_inputs%ROWTYPE;
  snapshot jsonb;
  ids jsonb;
  normalized_plate text;
BEGIN
  SELECT * INTO d FROM public.telegram_car_inputs WHERE id=p_input_id FOR UPDATE;
  IF NOT FOUND OR d.updated_at IS DISTINCT FROM p_expected_updated_at
    OR d.status IS DISTINCT FROM 'NEEDS_REVIEW'
    OR d.publish_status IS DISTINCT FROM 'NOT_STARTED'
    OR d.resulting_car_id IS NOT NULL
    OR d.review_decision IS DISTINCT FROM 'REVIEW_MANUAL'
    OR d.direct_review_result->>'source' IS DISTINCT FROM 'CHATGPT_DIRECT'
    OR d.parser_status NOT IN ('COMPLETED','PARTIAL') THEN
    RAISE EXCEPTION USING ERRCODE='40001', MESSAGE='Draft changed, not reviewed, or publication already started';
  END IF;
  IF NULLIF(trim(d.brand),'') IS NULL OR NULLIF(trim(d.model),'') IS NULL
    OR NULLIF(trim(d.variant),'') IS NULL OR d.year IS NULL
    OR NULLIF(trim(d.color),'') IS NULL OR d.odometer IS NULL OR d.odometer<0
    OR NULLIF(trim(d.branch),'') IS NULL OR NULLIF(trim(d.transmission),'') IS NULL
    OR NULLIF(trim(d.fuel),'') IS NULL OR d.cash_price IS NULL OR d.cash_price<=0
    OR (NOT coalesce(d.cash_only,false) AND (d.credit_price IS NULL OR d.credit_price<=0 OR d.dp IS NULL OR d.dp<0))
    OR NULLIF(trim(p_public_description),'') IS NULL OR length(p_public_description)>15000 THEN
    RAISE EXCEPTION 'Required listing data missing';
  END IF;
  normalized_plate:=regexp_replace(upper(coalesce(d.plate_number,'')),'[^A-Z0-9]','','g');
  IF normalized_plate !~ '^[A-Z]{1,2}[0-9]{1,4}[A-Z]{0,3}$' THEN
    RAISE EXCEPTION 'Valid plate required';
  END IF;
  IF position(lower(trim(d.branch)) in lower(p_public_description))>0 THEN
    RAISE EXCEPTION 'Public description must not include branch';
  END IF;
  PERFORM id FROM public.telegram_car_input_images WHERE input_id=p_input_id ORDER BY id FOR UPDATE;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'photo_sequence',photo_sequence,'is_selected',is_selected,'upload_status',upload_status) ORDER BY photo_sequence,id),'[]'::jsonb),
         coalesce(jsonb_agg(to_jsonb(id) ORDER BY photo_sequence,id),'[]'::jsonb)
  INTO snapshot,ids FROM public.telegram_car_input_images WHERE input_id=p_input_id AND photo_sequence BETWEEN 2 AND 25;
  IF snapshot IS DISTINCT FROM p_expected_photo_snapshot OR ids IS DISTINCT FROM d.direct_review_result->'photo_order' THEN
    RAISE EXCEPTION USING ERRCODE='40001', MESSAGE='Photo snapshot/order changed; review again';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.telegram_car_input_images WHERE input_id=p_input_id AND is_selected=true)
     OR EXISTS(SELECT 1 FROM public.telegram_car_input_images WHERE input_id=p_input_id AND is_selected=true AND
       (photo_sequence NOT BETWEEN 2 AND 25 OR upload_status IS DISTINCT FROM 'UPLOADED'
        OR coalesce(staging_object_key,r2_object_key,'') NOT LIKE 'telegram-staging/'||p_input_id::text||'/%')) THEN
    RAISE EXCEPTION 'Selected photos unavailable or outside reviewed scope';
  END IF;
  -- Prevent concurrent direct claims for the same plate. Existing manual route is unchanged.
  PERFORM pg_advisory_xact_lock(hashtextextended('telegram-direct-plate:'||normalized_plate,0));
  IF EXISTS(SELECT 1 FROM public.cars WHERE regexp_replace(upper(coalesce(plate_number,'')),'[^A-Z0-9]','','g')=normalized_plate) THEN
    RAISE EXCEPTION 'Existing plate; manual review required';
  END IF;
  UPDATE public.telegram_car_inputs SET description=trim(p_public_description),
    review_decision='POST_NEW', decision_car_id=NULL, decision_at=clock_timestamp(),
    updated_at=clock_timestamp()
  WHERE id=p_input_id;
  RETURN public.telegram_review_claim_post_new(p_input_id);
END;
$$;
REVOKE ALL ON FUNCTION public.telegram_direct_claim_post_new(uuid,timestamptz,jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.telegram_direct_claim_post_new(uuid,timestamptz,jsonb,text) TO service_role;
