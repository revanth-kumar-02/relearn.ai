-- Digital Learner Identity System: Public Profiles & Verifiable Achievement Credentials
-- Non-destructive migration adding public_profiles, achievement_credentials, indexes, RLS, and safe RPCs.

CREATE TABLE IF NOT EXISTS public.public_profiles (
  user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  public_profile_id text UNIQUE NOT NULL,
  is_public boolean NOT NULL DEFAULT true,
  visibility_settings jsonb NOT NULL DEFAULT '{"showAvatar": true, "showPlans": true, "showStats": true, "showBadges": true, "showProgress": true}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_public_profiles_public_id ON public.public_profiles (public_profile_id);

ALTER TABLE public.public_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public profiles readable when public or owner" ON public.public_profiles;
CREATE POLICY "Public profiles readable when public or owner"
  ON public.public_profiles
  FOR SELECT
  USING (is_public = true OR auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own public profile" ON public.public_profiles;
CREATE POLICY "Users can insert own public profile"
  ON public.public_profiles
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own public profile" ON public.public_profiles;
CREATE POLICY "Users can update own public profile"
  ON public.public_profiles
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Achievement Credentials
CREATE TABLE IF NOT EXISTS public.achievement_credentials (
  credential_id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  badge_id text NOT NULL,
  badge_name text NOT NULL,
  badge_description text NOT NULL,
  badge_category text NOT NULL DEFAULT 'Learning Achievement',
  issued_at timestamptz NOT NULL DEFAULT now(),
  verification_status text NOT NULL DEFAULT 'verified' CHECK (verification_status IN ('verified', 'revoked')),
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, badge_id)
);

CREATE INDEX IF NOT EXISTS idx_achievement_credentials_user ON public.achievement_credentials (user_id);

ALTER TABLE public.achievement_credentials ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Credentials readable for verification" ON public.achievement_credentials;
CREATE POLICY "Credentials readable for verification"
  ON public.achievement_credentials
  FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Users can issue own earned credentials" ON public.achievement_credentials;
CREATE POLICY "Users can issue own earned credentials"
  ON public.achievement_credentials
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- Safe RPC for unauthenticated/authenticated public profile lookup (never exposes email or private fields)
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
      WHERE user_id = v_pub.user_id AND status = 'active'
      ORDER BY "updatedAt" DESC NULLS LAST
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

-- Authoritative credential verification RPC
CREATE OR REPLACE FUNCTION public.verify_achievement_credential(p_credential_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cred public.achievement_credentials%ROWTYPE;
  v_pub public.public_profiles%ROWTYPE;
  v_user_name text;
BEGIN
  SELECT * INTO v_cred
  FROM public.achievement_credentials
  WHERE credential_id = p_credential_id
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  SELECT * INTO v_pub FROM public.public_profiles WHERE user_id = v_cred.user_id LIMIT 1;
  SELECT name INTO v_user_name FROM public.users WHERE id = v_cred.user_id LIMIT 1;

  RETURN jsonb_build_object(
    'status', v_cred.verification_status,
    'credential_id', v_cred.credential_id,
    'badge_id', v_cred.badge_id,
    'badge_name', v_cred.badge_name,
    'badge_description', v_cred.badge_description,
    'badge_category', v_cred.badge_category,
    'issued_at', v_cred.issued_at,
    'revoked_at', v_cred.revoked_at,
    'issuing_platform', 'Relearn.ai',
    'learner_name', CASE WHEN v_pub.is_public IS DISTINCT FROM false THEN v_user_name ELSE 'Private Learner' END,
    'public_profile_id', CASE WHEN v_pub.is_public IS DISTINCT FROM false THEN v_pub.public_profile_id ELSE NULL END
  );
END;
$$;
