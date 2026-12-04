-- Collaborative Learning: Server-side peer invite RPC
-- Adds the invited peer to plans."teamMembers", sets "isTeamPlan" = true,
-- and inserts a real notification row into public.notifications for the peer.

CREATE OR REPLACE FUNCTION public.invite_peer_to_plan(
  p_plan_id text,
  p_target_identifier text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_caller_name text;
  v_plan record;
  v_target record;
  v_identifier text := trim(COALESCE(p_target_identifier, ''));
  v_members jsonb;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF v_identifier = '' THEN
    RAISE EXCEPTION 'Target user identifier is required';
  END IF;

  SELECT id, title, "userId", COALESCE("teamMembers", '[]'::jsonb) AS "teamMembers"
  INTO v_plan
  FROM public.plans
  WHERE id = p_plan_id
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Learning plan not found';
  END IF;

  IF v_plan."userId" IS DISTINCT FROM v_caller_id
     AND NOT (v_plan."teamMembers" ? v_caller_id::text) THEN
    RAISE EXCEPTION 'Forbidden: You do not have permission to invite peers to this plan';
  END IF;

  SELECT name INTO v_caller_name FROM public.users WHERE id = v_caller_id LIMIT 1;

  -- Resolve target user by UUID, email (case-insensitive), or username (case-insensitive)
  SELECT id, name, email
  INTO v_target
  FROM public.users
  WHERE id::text = v_identifier
     OR lower(email) = lower(v_identifier)
     OR lower(COALESCE(username, '')) = lower(v_identifier)
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'status', 'not_found',
      'message', 'No registered ReLearn.ai account found for that user.'
    );
  END IF;

  IF v_target.id = v_caller_id THEN
    RETURN jsonb_build_object(
      'status', 'self',
      'message', 'You are already a member of this plan.'
    );
  END IF;

  v_members := v_plan."teamMembers";
  IF NOT (v_members ? v_target.id::text) THEN
    v_members := v_members || to_jsonb(v_target.id::text);
  END IF;

  UPDATE public.plans
  SET "teamMembers" = v_members,
      "isTeamPlan" = true
  WHERE id = p_plan_id;

  -- Insert notification directly for the invited peer (bypasses client-side userId RLS safely)
  INSERT INTO public.notifications (id, "userId", type, title, message, time, read)
  VALUES (
    gen_random_uuid(),
    v_target.id,
    'plan',
    'Collaborative Plan Invite',
    format('%s invited you to collaborate on "%s".', COALESCE(NULLIF(v_caller_name, ''), 'A peer'), v_plan.title),
    to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    false
  );

  RETURN jsonb_build_object(
    'status', 'ok',
    'invitedUserId', v_target.id,
    'invitedName', v_target.name,
    'teamMembers', v_members
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.invite_peer_to_plan(text, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
