-- PayHere checkout schema for Curiosity Lab.
-- Applied to Supabase project vkyyhhcpyxvvcuaoewwm.
-- Run only against a project whose payments, purchases, subscriptions and user_entitlements
-- tables match the current Curiosity Lab schema.

CREATE TABLE IF NOT EXISTS public.plan_purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  plan_id uuid NOT NULL REFERENCES public.pricing_plans(id) ON DELETE RESTRICT,
  payment_id uuid NOT NULL UNIQUE REFERENCES public.payments(id) ON DELETE RESTRICT,
  price_paid numeric NOT NULL CHECK (price_paid >= 0),
  currency text NOT NULL DEFAULT 'LKR' CHECK (currency ~ '^[A-Z]{3}$'),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','completed','cancelled','refunded')),
  purchased_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.plan_purchases ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.plan_purchases TO authenticated;

DROP POLICY IF EXISTS "Users can read their own plan purchases" ON public.plan_purchases;
CREATE POLICY "Users can read their own plan purchases"
ON public.plan_purchases FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Owner can manage plan purchases" ON public.plan_purchases;
CREATE POLICY "Owner can manage plan purchases"
ON public.plan_purchases FOR ALL TO authenticated
USING ((SELECT auth.uid()) = '0f31d142-f07f-4e90-b06c-7cada46e1b49'::uuid)
WITH CHECK ((SELECT auth.uid()) = '0f31d142-f07f-4e90-b06c-7cada46e1b49'::uuid);

CREATE INDEX IF NOT EXISTS plan_purchases_user_created_idx
ON public.plan_purchases(user_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.curiosity_lab_finalize_payhere_payment(
  p_payment_id uuid,
  p_provider_payment_id text,
  p_status_code integer,
  p_amount numeric,
  p_currency text,
  p_notification jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_payment public.payments%ROWTYPE;
  v_meta jsonb;
  v_purchase_id uuid;
  v_subscription_id uuid;
  v_plan_purchase_id uuid;
  v_ends_at timestamptz;
  v_product_id uuid;
  v_product_ids uuid[];
BEGIN
  IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_payment
  FROM public.payments
  WHERE id = p_payment_id AND provider = 'payhere'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_payment.amount <> p_amount OR v_payment.currency <> upper(p_currency) THEN
    RAISE EXCEPTION 'Payment amount or currency mismatch' USING ERRCODE = '22023';
  END IF;

  IF p_status_code = -3 THEN
    IF v_payment.status = 'refunded' THEN
      RETURN jsonb_build_object('ok', true, 'already_processed', true);
    END IF;
    UPDATE public.payments
    SET status = 'refunded',
        provider_payment_id = COALESCE(NULLIF(p_provider_payment_id, ''), provider_payment_id),
        metadata = metadata || jsonb_build_object('payhere_notification', COALESCE(p_notification, '{}'::jsonb)),
        updated_at = now()
    WHERE id = p_payment_id;
    UPDATE public.purchases SET status = 'refunded' WHERE payment_id = p_payment_id AND status = 'completed';
    UPDATE public.plan_purchases SET status = 'refunded' WHERE payment_id = p_payment_id AND status = 'completed';
    UPDATE public.subscriptions SET status = 'refunded' WHERE payment_id = p_payment_id AND status = 'active';
    UPDATE public.user_entitlements ue
    SET status = 'revoked'
    WHERE (ue.source_type = 'purchase' AND ue.source_id IN (
      SELECT id FROM public.purchases WHERE payment_id = p_payment_id
      UNION
      SELECT id FROM public.plan_purchases WHERE payment_id = p_payment_id
    ))
    OR (ue.source_type = 'subscription' AND ue.source_id IN (
      SELECT id FROM public.subscriptions WHERE payment_id = p_payment_id
    ));
    RETURN jsonb_build_object('ok', true, 'refunded', true);
  END IF;

  IF v_payment.status IN ('paid', 'refunded') THEN
    RETURN jsonb_build_object('ok', true, 'already_processed', true);
  END IF;

  IF p_status_code = 0 THEN
    UPDATE public.payments
    SET provider_payment_id = COALESCE(NULLIF(p_provider_payment_id, ''), provider_payment_id),
        metadata = metadata || jsonb_build_object('payhere_notification', COALESCE(p_notification, '{}'::jsonb)),
        updated_at = now()
    WHERE id = p_payment_id;
    RETURN jsonb_build_object('ok', true, 'pending', true);
  ELSIF p_status_code <> 2 THEN
    UPDATE public.payments
    SET status = 'failed',
        provider_payment_id = COALESCE(NULLIF(p_provider_payment_id, ''), provider_payment_id),
        metadata = metadata || jsonb_build_object('payhere_notification', COALESCE(p_notification, '{}'::jsonb)),
        updated_at = now()
    WHERE id = p_payment_id;
    UPDATE public.purchases SET status = 'cancelled' WHERE payment_id = p_payment_id AND status = 'pending';
    UPDATE public.plan_purchases SET status = 'cancelled' WHERE payment_id = p_payment_id AND status = 'pending';
    UPDATE public.subscriptions SET status = 'cancelled' WHERE payment_id = p_payment_id AND status = 'pending';
    RETURN jsonb_build_object('ok', true, 'paid', false);
  END IF;

  v_meta := v_payment.metadata;
  UPDATE public.payments
  SET status = 'paid',
      provider_payment_id = COALESCE(NULLIF(p_provider_payment_id, ''), provider_payment_id),
      metadata = metadata || jsonb_build_object('payhere_notification', COALESCE(p_notification, '{}'::jsonb)),
      updated_at = now()
  WHERE id = p_payment_id;

  IF v_meta->>'purchase_kind' = 'product' THEN
    v_product_id := (v_meta->>'product_id')::uuid;
    INSERT INTO public.purchases(user_id, product_id, payment_id, price_paid, currency, status)
    VALUES (v_payment.user_id, v_product_id, p_payment_id, v_payment.amount, v_payment.currency, 'completed')
    RETURNING id INTO v_purchase_id;

    INSERT INTO public.user_entitlements(user_id, product_id, source_type, source_id, starts_at, ends_at, status)
    VALUES (v_payment.user_id, v_product_id, 'purchase', v_purchase_id, now(),
      CASE WHEN NULLIF(v_meta->>'duration_days','') IS NULL THEN NULL
           ELSE now() + make_interval(days => (v_meta->>'duration_days')::integer) END,
      'active');
  ELSIF v_meta->>'purchase_kind' = 'plan' THEN
    v_product_ids := ARRAY(
      SELECT jsonb_array_elements_text(COALESCE(v_meta->'product_ids','[]'::jsonb))::uuid
    );
    IF COALESCE(array_length(v_product_ids,1),0) = 0 THEN
      RAISE EXCEPTION 'Plan contains no products' USING ERRCODE = '22023';
    END IF;

    v_ends_at := CASE WHEN NULLIF(v_meta->>'duration_days','') IS NULL THEN NULL
      ELSE now() + make_interval(days => (v_meta->>'duration_days')::integer) END;

    IF v_meta->>'plan_type' = 'subscription' THEN
      INSERT INTO public.subscriptions(user_id, plan_id, payment_id, status, starts_at, ends_at)
      VALUES (v_payment.user_id, (v_meta->>'plan_id')::uuid, p_payment_id, 'active', now(), v_ends_at)
      RETURNING id INTO v_subscription_id;

      FOREACH v_product_id IN ARRAY v_product_ids LOOP
        INSERT INTO public.user_entitlements(user_id, product_id, plan_id, subscription_id, source_type, source_id, starts_at, ends_at, status)
        VALUES (v_payment.user_id, v_product_id, (v_meta->>'plan_id')::uuid, v_subscription_id, 'subscription', v_subscription_id, now(), v_ends_at, 'active');
      END LOOP;
    ELSE
      INSERT INTO public.plan_purchases(user_id, plan_id, payment_id, price_paid, currency, status)
      VALUES (v_payment.user_id, (v_meta->>'plan_id')::uuid, p_payment_id, v_payment.amount, v_payment.currency, 'completed')
      RETURNING id INTO v_plan_purchase_id;

      FOREACH v_product_id IN ARRAY v_product_ids LOOP
        INSERT INTO public.user_entitlements(user_id, product_id, plan_id, source_type, source_id, starts_at, ends_at, status)
        VALUES (v_payment.user_id, v_product_id, (v_meta->>'plan_id')::uuid, 'purchase', v_plan_purchase_id, now(), v_ends_at, 'active');
      END LOOP;
    END IF;
  ELSE
    RAISE EXCEPTION 'Unknown purchase type' USING ERRCODE = '22023';
  END IF;

  RETURN jsonb_build_object('ok', true, 'paid', true);
END;
$function$;

REVOKE ALL ON FUNCTION public.curiosity_lab_finalize_payhere_payment(uuid,text,integer,numeric,text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.curiosity_lab_finalize_payhere_payment(uuid,text,integer,numeric,text,jsonb) TO service_role;
