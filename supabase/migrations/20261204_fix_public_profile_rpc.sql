-- Fix get_public_learner_profile RPC: public.plans uses "userId" and "createdAt" (not user_id / "updatedAt")

CREATE OR REPLACE FUNCTION public.get_public_learner_profile(p_public_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pub public.public_profiles%ROWTYPE;
  v_user record;
  v_plans jsonb := '[]'::jsonb;
  v_creds jsonb := '[]'::jsonb;
  v_vis jsonb;
BEGIN
  SELECT * INTO v_pub
  FROM public.public_profiles
  WHERE public_profile_id = p_public_id
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF v_pub.is_public = false AND auth.uid() IS DISTINCT FROM v_pub.user_id THEN
    RETURN jsonb_build_object('status', 'private', 'public_profile_id', v_pub.public_profile_id);
  END IF;

  SELECT id, name, username, "profilePicture", xp, level, stats
  INTO v_user
  FROM public.users
  WHERE id = v_pub.user_id
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  v_vis := v_pub.visibility_settings;

  IF COALESCE((v_vis->>'showPlans')::boolean, true) THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', p.id,
      'title', p.title,
      'subject', p.subject,
      'difficulty', p.difficulty,
      'progress', CASE WHEN COALESCE((v_vis->>'showProgress')::boolean, true) THEN p.progress ELSE NULL END,
      'totalDays', p."totalDays"
    )), '[]'::jsonb)
    INTO v_plans
    FROM (
      SELECT id, title, subject, difficulty, progress, "totalDays"
      FROM public.plans
      WHERE "userId" = v_pub.user_id AND status = 'active'
      ORDER BY "createdAt" DESC NULLS LAST
      LIMIT 6
    ) p;
  END IF;

  IF COALESCE((v_vis->>'showBadges')::boolean, true) THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'credential_id', c.credential_id,
      'badge_id', c.badge_id,
      'badge_name', c.badge_name,
      'badge_description', c.badge_description,
      'badge_category', c.badge_category,
      'issued_at', c.issued_at,
      'verification_status', c.verification_status
    )), '[]'::jsonb)
    INTO v_creds
    FROM public.achievement_credentials c
    WHERE c.user_id = v_pub.user_id AND c.verification_status = 'verified';
  END IF;

  RETURN jsonb_build_object(
    'status', 'ok',
    'user_id', v_user.id,
    'public_profile_id', v_pub.public_profile_id,
    'is_public', v_pub.is_public,
    'visibility_settings', v_vis,
    'display_name', v_user.name,
    'username', v_user.username,
    'profile_picture', CASE WHEN COALESCE((v_vis->>'showAvatar')::boolean, true) THEN v_user."profilePicture" ELSE NULL END,
    'level', COALESCE(v_user.level, 1),
    'xp', CASE WHEN COALESCE((v_vis->>'showStats')::boolean, true) THEN COALESCE(v_user.xp, 0) ELSE NULL END,
    'stats', CASE WHEN COALESCE((v_vis->>'showStats')::boolean, true) THEN v_user.stats ELSE NULL END,
    'plans', v_plans,
    'credentials', v_creds
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_public_learner_profile(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_achievement_credential(text) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
