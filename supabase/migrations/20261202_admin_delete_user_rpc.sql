-- Hardened Admin User Deletion RPC (defense-in-depth alongside Netlify Admin API function)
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

  DELETE FROM public.friendships WHERE requester_id = target_user_id OR receiver_id = target_user_id;
  DELETE FROM public.activities WHERE user_id = target_user_id;
  DELETE FROM public.tasks WHERE user_id = target_user_id;
  DELETE FROM public.plans WHERE user_id = target_user_id;
  DELETE FROM public.users WHERE id = target_user_id;
END;
$$;
