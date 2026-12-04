-- Shared YouTube Data API Daily Quota Guard & Telemetry (UTC daily budget)

CREATE TABLE IF NOT EXISTS public.youtube_quota_daily (
  usage_date date PRIMARY KEY DEFAULT ((now() AT TIME ZONE 'UTC')::date),
  estimated_units integer NOT NULL DEFAULT 0 CHECK (estimated_units >= 0),
  search_calls integer NOT NULL DEFAULT 0 CHECK (search_calls >= 0),
  video_detail_calls integer NOT NULL DEFAULT 0 CHECK (video_detail_calls >= 0),
  cache_hits integer NOT NULL DEFAULT 0 CHECK (cache_hits >= 0),
  cache_misses integer NOT NULL DEFAULT 0 CHECK (cache_misses >= 0),
  blocked_requests integer NOT NULL DEFAULT 0 CHECK (blocked_requests >= 0),
  quota_errors integer NOT NULL DEFAULT 0 CHECK (quota_errors >= 0),
  last_error text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.youtube_quota_daily ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can read youtube quota" ON public.youtube_quota_daily;
CREATE POLICY "Admins can read youtube quota"
  ON public.youtube_quota_daily
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = auth.uid() AND u.role = 'admin'
    )
  );

-- Atomically check and consume daily YouTube API quota across all users
CREATE OR REPLACE FUNCTION public.check_and_consume_youtube_quota(
  p_endpoint text,
  p_cost integer,
  p_budget integer DEFAULT 700
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today date := (now() AT TIME ZONE 'UTC')::date;
  v_budget integer := GREATEST(1, COALESCE(p_budget, 700));
  v_cost integer := GREATEST(0, COALESCE(p_cost, 0));
  v_row public.youtube_quota_daily%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN jsonb_build_object('allowed', true, 'estimated_units', 0, 'remaining_budget', v_budget);
  END IF;

  INSERT INTO public.youtube_quota_daily (usage_date)
  VALUES (v_today)
  ON CONFLICT (usage_date) DO NOTHING;

  SELECT * INTO v_row
  FROM public.youtube_quota_daily
  WHERE usage_date = v_today
  FOR UPDATE;

  IF v_row.estimated_units + v_cost > v_budget THEN
    UPDATE public.youtube_quota_daily
    SET blocked_requests = blocked_requests + 1,
        updated_at = now()
    WHERE usage_date = v_today
    RETURNING * INTO v_row;

    RETURN jsonb_build_object(
      'allowed', false,
      'estimated_units', v_row.estimated_units,
      'remaining_budget', GREATEST(0, v_budget - v_row.estimated_units),
      'blocked_requests', v_row.blocked_requests
    );
  END IF;

  UPDATE public.youtube_quota_daily
  SET estimated_units = estimated_units + v_cost,
      search_calls = search_calls + CASE WHEN p_endpoint = 'search.list' THEN 1 ELSE 0 END,
      video_detail_calls = video_detail_calls + CASE WHEN p_endpoint = 'videos.list' THEN 1 ELSE 0 END,
      updated_at = now()
  WHERE usage_date = v_today
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'allowed', true,
    'estimated_units', v_row.estimated_units,
    'remaining_budget', GREATEST(0, v_budget - v_row.estimated_units),
    'search_calls', v_row.search_calls,
    'video_detail_calls', v_row.video_detail_calls
  );
END;
$$;

-- Record cache hits/misses and provider quota errors
CREATE OR REPLACE FUNCTION public.record_youtube_quota_event(
  p_event text,
  p_detail text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today date := (now() AT TIME ZONE 'UTC')::date;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO public.youtube_quota_daily (usage_date)
  VALUES (v_today)
  ON CONFLICT (usage_date) DO NOTHING;

  UPDATE public.youtube_quota_daily
  SET cache_hits = cache_hits + CASE WHEN p_event = 'cache_hit' THEN 1 ELSE 0 END,
      cache_misses = cache_misses + CASE WHEN p_event = 'cache_miss' THEN 1 ELSE 0 END,
      quota_errors = quota_errors + CASE WHEN p_event = 'quota_error' THEN 1 ELSE 0 END,
      last_error = CASE WHEN p_event = 'quota_error' AND p_detail IS NOT NULL THEN left(p_detail, 300) ELSE last_error END,
      updated_at = now()
  WHERE usage_date = v_today;
END;
$$;

-- Admin-only quota analytics RPC
CREATE OR REPLACE FUNCTION public.get_youtube_quota_stats(
  p_daily_limit integer DEFAULT 1000,
  p_app_budget integer DEFAULT 700
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_role text;
  v_today date := (now() AT TIME ZONE 'UTC')::date;
  v_limit integer := GREATEST(1, COALESCE(p_daily_limit, 1000));
  v_budget integer := GREATEST(1, COALESCE(p_app_budget, 700));
  v_row public.youtube_quota_daily%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT role INTO v_caller_role FROM public.users WHERE id = auth.uid();
  IF v_caller_role IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Forbidden: Administrator privileges required';
  END IF;

  SELECT * INTO v_row
  FROM public.youtube_quota_daily
  WHERE usage_date = v_today;

  RETURN jsonb_build_object(
    'usageDate', v_today,
    'dailyLimit', v_limit,
    'appBudget', v_budget,
    'safetyReserve', GREATEST(0, v_limit - v_budget),
    'estimatedUnits', COALESCE(v_row.estimated_units, 0),
    'remainingBudget', GREATEST(0, v_budget - COALESCE(v_row.estimated_units, 0)),
    'searchCalls', COALESCE(v_row.search_calls, 0),
    'videoDetailCalls', COALESCE(v_row.video_detail_calls, 0),
    'cacheHits', COALESCE(v_row.cache_hits, 0),
    'cacheMisses', COALESCE(v_row.cache_misses, 0),
    'blockedRequests', COALESCE(v_row.blocked_requests, 0),
    'quotaErrors', COALESCE(v_row.quota_errors, 0),
    'lastError', v_row.last_error,
    'updatedAt', v_row.updated_at,
    'isEstimate', true
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.check_and_consume_youtube_quota(text, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_youtube_quota_event(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_youtube_quota_stats(integer, integer) TO authenticated;

NOTIFY pgrst, 'reload schema';
