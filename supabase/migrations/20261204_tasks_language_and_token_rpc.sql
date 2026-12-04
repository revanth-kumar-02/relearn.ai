-- Fix tasks.language missing column (PGRST204) and ensure record_ai_token_usage RPC is granted & cached

-- 1. Add intended `language` column to public.tasks
ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS language text;

-- 2. Ensure execute grants exist for AI token usage RPCs (defined in 20261203_ai_token_usage.sql)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc
    WHERE pronamespace = 'public'::regnamespace
      AND proname = 'record_ai_token_usage'
  ) THEN
    GRANT EXECUTE ON FUNCTION public.record_ai_token_usage(
      text, text, text, text, integer, integer, integer, integer, text, text, text
    ) TO authenticated;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_proc
    WHERE pronamespace = 'public'::regnamespace
      AND proname = 'get_admin_token_analytics'
  ) THEN
    GRANT EXECUTE ON FUNCTION public.get_admin_token_analytics(integer) TO authenticated;
  END IF;
END;
$$;

-- 3. Reload PostgREST schema cache so tasks.language and RPCs are immediately visible
NOTIFY pgrst, 'reload schema';
