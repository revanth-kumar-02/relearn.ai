-- Fix Admin User Deletion RPC (actual table/column names) and Admin Audit Logs RLS

-- 1. Hardened Admin User Deletion RPC
CREATE OR REPLACE FUNCTION public.delete_user_by_admin(target_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_role text;
  v_target_role text;
  v_admin_count int;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT role INTO v_caller_role FROM public.users WHERE id = auth.uid();
  IF v_caller_role IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Forbidden: Administrator privileges required';
  END IF;

  IF target_user_id = auth.uid() THEN
    RAISE EXCEPTION 'Administrators cannot delete their own account';
  END IF;

  SELECT role INTO v_target_role FROM public.users WHERE id = target_user_id;
  IF v_target_role = 'admin' THEN
    SELECT count(*) INTO v_admin_count FROM public.users WHERE role = 'admin';
    IF v_admin_count <= 1 THEN
      RAISE EXCEPTION 'Cannot delete the last active administrator account';
    END IF;
  END IF;

  -- Clean up dependent records using actual schema column names
  IF to_regclass('public.friendships') IS NOT NULL THEN
    DELETE FROM public.friendships WHERE requester_id = target_user_id OR receiver_id = target_user_id;
  END IF;
  IF to_regclass('public.activity') IS NOT NULL THEN
    DELETE FROM public.activity WHERE "userId" = target_user_id;
  END IF;
  IF to_regclass('public.tasks') IS NOT NULL THEN
    DELETE FROM public.tasks WHERE "userId" = target_user_id;
  END IF;
  IF to_regclass('public.plans') IS NOT NULL THEN
    DELETE FROM public.plans WHERE "userId" = target_user_id;
  END IF;
  IF to_regclass('public.notifications') IS NOT NULL THEN
    DELETE FROM public.notifications WHERE "userId" = target_user_id;
  END IF;
  IF to_regclass('public.mistakes') IS NOT NULL THEN
    DELETE FROM public.mistakes WHERE "userId" = target_user_id;
  END IF;
  IF to_regclass('public.public_profiles') IS NOT NULL THEN
    DELETE FROM public.public_profiles WHERE user_id = target_user_id;
  END IF;
  IF to_regclass('public.achievement_credentials') IS NOT NULL THEN
    DELETE FROM public.achievement_credentials WHERE user_id = target_user_id;
  END IF;

  DELETE FROM public.users WHERE id = target_user_id;

  -- Remove from Supabase Auth if accessible in SECURITY DEFINER context
  BEGIN
    DELETE FROM auth.users WHERE id = target_user_id;
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END;
$$;

GRANT EXECUTE ON FUNCTION public.delete_user_by_admin(uuid) TO authenticated;

-- 2. Fix admin_audit_logs RLS so verified admins can read and insert their own audit entries
DO $$
BEGIN
  IF to_regclass('public.admin_audit_logs') IS NOT NULL THEN
    ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

    DROP POLICY IF EXISTS "Admins can read audit logs" ON public.admin_audit_logs;
    CREATE POLICY "Admins can read audit logs"
      ON public.admin_audit_logs
      FOR SELECT
      USING (
        EXISTS (
          SELECT 1 FROM public.users u
          WHERE u.id = auth.uid() AND u.role = 'admin'
        )
      );

    DROP POLICY IF EXISTS "Admins can insert own audit logs" ON public.admin_audit_logs;
    CREATE POLICY "Admins can insert own audit logs"
      ON public.admin_audit_logs
      FOR INSERT
      WITH CHECK (
        admin_id = auth.uid()
        AND EXISTS (
          SELECT 1 FROM public.users u
          WHERE u.id = auth.uid() AND u.role = 'admin'
        )
      );
  END IF;
END;
$$;

NOTIFY pgrst, 'reload schema';
