-- Genuine AI Token Usage Accounting Table, RLS, Ingestion RPC & Admin Analytics RPC

CREATE TABLE IF NOT EXISTS public.ai_token_usage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id text UNIQUE NOT NULL,
  user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  feature text NOT NULL,
  provider text NOT NULL,
  model text NOT NULL,
  input_tokens integer NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens integer NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  total_tokens integer NOT NULL DEFAULT 0 CHECK (total_tokens >= 0),
  cached_tokens integer NOT NULL DEFAULT 0 CHECK (cached_tokens >= 0),
  measurement_type text NOT NULL DEFAULT 'actual' CHECK (measurement_type IN ('actual', 'estimated', 'unavailable')),
  status text NOT NULL DEFAULT 'success' CHECK (status IN ('success', 'failed')),
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_token_usage_created_at ON public.ai_token_usage (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_token_usage_user_id ON public.ai_token_usage (user_id);
CREATE INDEX IF NOT EXISTS idx_ai_token_usage_feature ON public.ai_token_usage (feature);
CREATE INDEX IF NOT EXISTS idx_ai_token_usage_model ON public.ai_token_usage (model);
CREATE INDEX IF NOT EXISTS idx_ai_token_usage_provider ON public.ai_token_usage (provider);

ALTER TABLE public.ai_token_usage ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can read token usage" ON public.ai_token_usage;
CREATE POLICY "Admins can read token usage"
  ON public.ai_token_usage
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = auth.uid() AND u.role = 'admin'
    )
  );

DROP POLICY IF EXISTS "Authenticated users can insert own token usage" ON public.ai_token_usage;
CREATE POLICY "Authenticated users can insert own token usage"
  ON public.ai_token_usage
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- Idempotent ingestion RPC (prevents duplicate accounting on retries and uses auth.uid())
CREATE OR REPLACE FUNCTION public.record_ai_token_usage(
  p_request_id text,
  p_feature text,
  p_provider text,
  p_model text,
  p_input_tokens integer DEFAULT 0,
  p_output_tokens integer DEFAULT 0,
  p_total_tokens integer DEFAULT 0,
  p_cached_tokens integer DEFAULT 0,
  p_measurement_type text DEFAULT 'actual',
  p_status text DEFAULT 'success',
  p_error_message text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO public.ai_token_usage (
    request_id,
    user_id,
    feature,
    provider,
    model,
    input_tokens,
    output_tokens,
    total_tokens,
    cached_tokens,
    measurement_type,
    status,
    error_message
  )
  VALUES (
    p_request_id,
    auth.uid(),
    COALESCE(NULLIF(p_feature, ''), 'unknown'),
    COALESCE(NULLIF(p_provider, ''), 'unknown'),
    COALESCE(NULLIF(p_model, ''), 'unknown'),
    GREATEST(0, COALESCE(p_input_tokens, 0)),
    GREATEST(0, COALESCE(p_output_tokens, 0)),
    GREATEST(0, COALESCE(p_total_tokens, 0)),
    GREATEST(0, COALESCE(p_cached_tokens, 0)),
    CASE WHEN p_measurement_type IN ('actual', 'estimated', 'unavailable') THEN p_measurement_type ELSE 'unavailable' END,
    CASE WHEN p_status IN ('success', 'failed') THEN p_status ELSE 'success' END,
    p_error_message
  )
  ON CONFLICT (request_id) DO NOTHING;
END;
$$;

-- Admin-only aggregated token analytics RPC
CREATE OR REPLACE FUNCTION public.get_admin_token_analytics(p_limit integer DEFAULT 1000000)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_role text;
  v_today_utc date := (now() AT TIME ZONE 'UTC')::date;
  v_verified_input bigint := 0;
  v_verified_output bigint := 0;
  v_verified_total bigint := 0;
  v_estimated_total bigint := 0;
  v_total_requests bigint := 0;
  v_failed_requests bigint := 0;
  v_tracking_started timestamptz;
  v_today_tokens bigint := 0;
  v_7d_tokens bigint := 0;
  v_30d_tokens bigint := 0;
  v_by_feature jsonb := '[]'::jsonb;
  v_by_model jsonb := '[]'::jsonb;
  v_by_provider jsonb := '[]'::jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT role INTO v_caller_role FROM public.users WHERE id = auth.uid();
  IF v_caller_role IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Forbidden: Administrator privileges required';
  END IF;

  SELECT
    COALESCE(SUM(input_tokens) FILTER (WHERE measurement_type = 'actual' AND status = 'success'), 0),
    COALESCE(SUM(output_tokens) FILTER (WHERE measurement_type = 'actual' AND status = 'success'), 0),
    COALESCE(SUM(total_tokens) FILTER (WHERE measurement_type = 'actual' AND status = 'success'), 0),
    COALESCE(SUM(total_tokens) FILTER (WHERE measurement_type = 'estimated' AND status = 'success'), 0),
    COUNT(*),
    COUNT(*) FILTER (WHERE status = 'failed'),
    MIN(created_at),
    COALESCE(SUM(total_tokens) FILTER (WHERE measurement_type = 'actual' AND status = 'success' AND (created_at AT TIME ZONE 'UTC')::date = v_today_utc), 0),
    COALESCE(SUM(total_tokens) FILTER (WHERE measurement_type = 'actual' AND status = 'success' AND (created_at AT TIME ZONE 'UTC')::date >= v_today_utc - 6), 0),
    COALESCE(SUM(total_tokens) FILTER (WHERE measurement_type = 'actual' AND status = 'success' AND (created_at AT TIME ZONE 'UTC')::date >= v_today_utc - 29), 0)
  INTO
    v_verified_input,
    v_verified_output,
    v_verified_total,
    v_estimated_total,
    v_total_requests,
    v_failed_requests,
    v_tracking_started,
    v_today_tokens,
    v_7d_tokens,
    v_30d_tokens
  FROM public.ai_token_usage;

  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb) INTO v_by_feature
  FROM (
    SELECT
      feature,
      COALESCE(SUM(input_tokens) FILTER (WHERE measurement_type = 'actual' AND status = 'success'), 0) AS input_tokens,
      COALESCE(SUM(output_tokens) FILTER (WHERE measurement_type = 'actual' AND status = 'success'), 0) AS output_tokens,
      COALESCE(SUM(total_tokens) FILTER (WHERE measurement_type = 'actual' AND status = 'success'), 0) AS total_tokens,
      COUNT(*) AS requests,
      COUNT(*) FILTER (WHERE status = 'failed') AS failed
    FROM public.ai_token_usage
    GROUP BY feature
    ORDER BY total_tokens DESC
  ) t;

  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb) INTO v_by_model
  FROM (
    SELECT
      model,
      COALESCE(SUM(input_tokens) FILTER (WHERE measurement_type = 'actual' AND status = 'success'), 0) AS input_tokens,
      COALESCE(SUM(output_tokens) FILTER (WHERE measurement_type = 'actual' AND status = 'success'), 0) AS output_tokens,
      COALESCE(SUM(total_tokens) FILTER (WHERE measurement_type = 'actual' AND status = 'success'), 0) AS total_tokens,
      COUNT(*) AS requests
    FROM public.ai_token_usage
    GROUP BY model
    ORDER BY total_tokens DESC
  ) t;

  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb) INTO v_by_provider
  FROM (
    SELECT
      provider,
      COALESCE(SUM(total_tokens) FILTER (WHERE measurement_type = 'actual' AND status = 'success'), 0) AS total_tokens,
      COUNT(*) AS requests,
      COUNT(*) FILTER (WHERE status = 'failed') AS failed
    FROM public.ai_token_usage
    GROUP BY provider
    ORDER BY total_tokens DESC
  ) t;

  RETURN jsonb_build_object(
    'verifiedInputTokens', v_verified_input,
    'verifiedOutputTokens', v_verified_output,
    'verifiedTotalTokens', v_verified_total,
    'estimatedTotalTokens', v_estimated_total,
    'configuredLimit', GREATEST(1, COALESCE(p_limit, 1000000)),
    'totalRequests', v_total_requests,
    'failedRequests', v_failed_requests,
    'trackingStartedAt', v_tracking_started,
    'byTime', jsonb_build_object(
      'today', v_today_tokens,
      'last7d', v_7d_tokens,
      'last30d', v_30d_tokens,
      'allTime', v_verified_total
    ),
    'byFeature', v_by_feature,
    'byModel', v_by_model,
    'byProvider', v_by_provider
  );
END;
$$;
