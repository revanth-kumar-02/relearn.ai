-- Genuine UTC-based Admin Engagement, Cohort Retention & Registration RPC
DROP FUNCTION IF EXISTS public.get_admin_analytics_dashboard();

CREATE OR REPLACE FUNCTION public.get_admin_analytics_dashboard()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_role text;
  v_today_utc date := (now() AT TIME ZONE 'UTC')::date;
  v_dau int := 0;
  v_wau int := 0;
  v_mau int := 0;
  v_returning int := 0;
  v_new_today int := 0;
  v_new_week int := 0;
  v_new_month int := 0;
  v_d1_cohort int := 0;
  v_d1_returned int := 0;
  v_d1_rate int := NULL;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT role INTO v_caller_role FROM public.users WHERE id = auth.uid();
  IF v_caller_role IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Forbidden: Administrator privileges required';
  END IF;

  WITH user_days AS (
    SELECT user_id, (created_at AT TIME ZONE 'UTC')::date AS active_day
    FROM public.activities
    WHERE created_at >= (v_today_utc - interval '60 days')
    UNION
    SELECT id AS user_id, (COALESCE(last_active_at, last_seen) AT TIME ZONE 'UTC')::date AS active_day
    FROM public.users
    WHERE COALESCE(last_active_at, last_seen) >= (v_today_utc - interval '60 days')
  ),
  distinct_days AS (
    SELECT user_id, count(DISTINCT active_day) AS day_count
    FROM user_days
    GROUP BY user_id
  )
  SELECT
    COUNT(DISTINCT CASE WHEN ud.active_day = v_today_utc THEN ud.user_id END),
    COUNT(DISTINCT CASE WHEN ud.active_day >= (v_today_utc - 6) AND ud.active_day <= v_today_utc THEN ud.user_id END),
    COUNT(DISTINCT CASE WHEN ud.active_day >= (v_today_utc - 29) AND ud.active_day <= v_today_utc THEN ud.user_id END),
    (SELECT COUNT(*) FROM distinct_days WHERE day_count >= 2)
  INTO v_dau, v_wau, v_mau, v_returning
  FROM user_days ud;

  SELECT
    COUNT(*) FILTER (WHERE ("createdAt" AT TIME ZONE 'UTC')::date = v_today_utc),
    COUNT(*) FILTER (WHERE ("createdAt" AT TIME ZONE 'UTC')::date >= (v_today_utc - 6) AND ("createdAt" AT TIME ZONE 'UTC')::date <= v_today_utc),
    COUNT(*) FILTER (WHERE ("createdAt" AT TIME ZONE 'UTC')::date >= (v_today_utc - 29) AND ("createdAt" AT TIME ZONE 'UTC')::date <= v_today_utc)
  INTO v_new_today, v_new_week, v_new_month
  FROM public.users;

  WITH cohorts AS (
    SELECT id, ("createdAt" AT TIME ZONE 'UTC')::date AS signup_day
    FROM public.users
    WHERE "createdAt" IS NOT NULL
      AND (v_today_utc - ("createdAt" AT TIME ZONE 'UTC')::date) >= 2
  ),
  user_days AS (
    SELECT DISTINCT user_id, (created_at AT TIME ZONE 'UTC')::date AS active_day
    FROM public.activities
    UNION
    SELECT DISTINCT id AS user_id, (COALESCE(last_active_at, last_seen) AT TIME ZONE 'UTC')::date AS active_day
    FROM public.users
    WHERE COALESCE(last_active_at, last_seen) IS NOT NULL
  )
  SELECT
    COUNT(*),
    COUNT(*) FILTER (
      WHERE EXISTS (
        SELECT 1 FROM user_days ud
        WHERE ud.user_id = c.id AND ud.active_day = (c.signup_day + 1)
      )
    )
  INTO v_d1_cohort, v_d1_returned
  FROM cohorts c;

  IF v_d1_cohort > 0 THEN
    v_d1_rate := ROUND((v_d1_returned::numeric / v_d1_cohort::numeric) * 100)::int;
  END IF;

  RETURN jsonb_build_object(
    'dau', v_dau,
    'wau', v_wau,
    'mau', v_mau,
    'returningUsers', v_returning,
    'retentionDay1', v_d1_rate,
    'd1CohortSize', v_d1_cohort,
    'd1ReturnedCount', v_d1_returned,
    'newToday', v_new_today,
    'newThisWeek', v_new_week,
    'newThisMonth', v_new_month,
    'timezoneConvention', 'UTC'
  );
END;
$$;
