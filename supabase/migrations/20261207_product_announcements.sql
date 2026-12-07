-- Product Updates & Email Announcements System
-- Creates product_announcements, product_announcement_deliveries, product_announcement_reads,
-- and user email opt-out column with strict RLS, indexes, and uniqueness constraints.

-- 1. Add email opt-out flag on public.users (for one-click email unsubscribe & preferences sync)
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS email_product_updates_opt_out boolean NOT NULL DEFAULT false;

-- 2. Main product_announcements table
CREATE TABLE IF NOT EXISTS public.product_announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 200),
  category text NOT NULL CHECK (
    category IN (
      'new_feature',
      'improvement',
      'bug_fix',
      'performance',
      'important_update',
      'maintenance'
    )
  ),
  summary text NOT NULL CHECK (char_length(trim(summary)) BETWEEN 1 AND 500),
  content text NOT NULL CHECK (char_length(trim(content)) >= 1),
  release_notes jsonb NOT NULL DEFAULT '[]'::jsonb,
  image_url text,
  action_label text,
  action_url text,
  audience_type text NOT NULL DEFAULT 'all_users' CHECK (
    audience_type IN ('all_users')
  ),
  is_essential boolean NOT NULL DEFAULT false,
  send_in_app boolean NOT NULL DEFAULT true,
  send_email boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'draft' CHECK (
    status IN ('draft', 'publishing', 'published', 'failed')
  ),
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  sent_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_product_announcements_status_created
  ON public.product_announcements (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_product_announcements_published_feed
  ON public.product_announcements (published_at DESC)
  WHERE status = 'published' AND send_in_app = true;

-- 3. Individual recipient delivery tracking
CREATE TABLE IF NOT EXISTS public.product_announcement_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  announcement_id uuid NOT NULL REFERENCES public.product_announcements(id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  recipient_email text NOT NULL,
  delivery_status text NOT NULL DEFAULT 'pending' CHECK (
    delivery_status IN ('pending', 'processing', 'sent', 'delivered', 'failed', 'skipped')
  ),
  provider_message_id text,
  error_message text,
  attempt_count integer NOT NULL DEFAULT 0,
  last_attempt_at timestamptz,
  provider_accepted_at timestamptz,
  delivered_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_announcement_recipient_email UNIQUE (announcement_id, recipient_email)
);

CREATE INDEX IF NOT EXISTS idx_announcement_deliveries_announcement_status
  ON public.product_announcement_deliveries (announcement_id, delivery_status);

CREATE INDEX IF NOT EXISTS idx_announcement_deliveries_provider_msg
  ON public.product_announcement_deliveries (provider_message_id)
  WHERE provider_message_id IS NOT NULL;

-- 4. In-app read receipts per user
CREATE TABLE IF NOT EXISTS public.product_announcement_reads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  announcement_id uuid NOT NULL REFERENCES public.product_announcements(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  read_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_announcement_user_read UNIQUE (announcement_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_announcement_reads_user
  ON public.product_announcement_reads (user_id, announcement_id);

-- 5. Updated-at trigger helper
CREATE OR REPLACE FUNCTION public.set_product_announcement_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_product_announcements_updated_at ON public.product_announcements;
CREATE TRIGGER trg_product_announcements_updated_at
  BEFORE UPDATE ON public.product_announcements
  FOR EACH ROW EXECUTE FUNCTION public.set_product_announcement_updated_at();

DROP TRIGGER IF EXISTS trg_product_announcement_deliveries_updated_at ON public.product_announcement_deliveries;
CREATE TRIGGER trg_product_announcement_deliveries_updated_at
  BEFORE UPDATE ON public.product_announcement_deliveries
  FOR EACH ROW EXECUTE FUNCTION public.set_product_announcement_updated_at();

-- 6. Enable RLS
ALTER TABLE public.product_announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_announcement_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_announcement_reads ENABLE ROW LEVEL SECURITY;

-- 7. RLS Policies for product_announcements
DROP POLICY IF EXISTS "Admins can manage product announcements" ON public.product_announcements;
CREATE POLICY "Admins can manage product announcements"
  ON public.product_announcements
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = auth.uid() AND u.role = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = auth.uid() AND u.role = 'admin'
    )
  );

DROP POLICY IF EXISTS "Users can view published in-app announcements" ON public.product_announcements;
CREATE POLICY "Users can view published in-app announcements"
  ON public.product_announcements
  FOR SELECT
  TO authenticated
  USING (
    status = 'published' AND send_in_app = true
  );

-- 8. RLS Policies for product_announcement_deliveries (Admin read-only; writes via service_role)
DROP POLICY IF EXISTS "Admins can view announcement deliveries" ON public.product_announcement_deliveries;
CREATE POLICY "Admins can view announcement deliveries"
  ON public.product_announcement_deliveries
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = auth.uid() AND u.role = 'admin'
    )
  );

-- 9. RLS Policies for product_announcement_reads
DROP POLICY IF EXISTS "Users can view own announcement reads" ON public.product_announcement_reads;
CREATE POLICY "Users can view own announcement reads"
  ON public.product_announcement_reads
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can mark announcements as read" ON public.product_announcement_reads;
CREATE POLICY "Users can mark announcements as read"
  ON public.product_announcement_reads
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.product_announcements pa
      WHERE pa.id = announcement_id AND pa.status = 'published' AND pa.send_in_app = true
    )
  );

DROP POLICY IF EXISTS "Admins can view all announcement reads" ON public.product_announcement_reads;
CREATE POLICY "Admins can view all announcement reads"
  ON public.product_announcement_reads
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = auth.uid() AND u.role = 'admin'
    )
  );

NOTIFY pgrst, 'reload schema';
