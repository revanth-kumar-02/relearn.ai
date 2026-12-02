import QRCode from 'qrcode';
import { supabase } from '../../lib/supabase';

export interface VisibilitySettings {
  showAvatar: boolean;
  showPlans: boolean;
  showStats: boolean;
  showBadges: boolean;
  showProgress: boolean;
}

export const DEFAULT_VISIBILITY_SETTINGS: VisibilitySettings = {
  showAvatar: true,
  showPlans: true,
  showStats: true,
  showBadges: true,
  showProgress: true,
};

export interface PublicProfileSettings {
  user_id: string;
  public_profile_id: string;
  is_public: boolean;
  visibility_settings: VisibilitySettings;
}

export interface PublicLearnerProfile {
  status: 'ok' | 'private' | 'not_found';
  user_id?: string;
  public_profile_id?: string;
  is_public?: boolean;
  visibility_settings?: VisibilitySettings;
  display_name?: string;
  username?: string;
  profile_picture?: string | null;
  level?: number;
  xp?: number | null;
  stats?: Record<string, any> | null;
  plans?: Array<{
    id: string;
    title: string;
    subject: string;
    difficulty: string;
    progress?: number | null;
    totalDays?: number;
  }>;
  credentials?: Array<{
    credential_id: string;
    badge_id: string;
    badge_name: string;
    badge_description: string;
    badge_category: string;
    issued_at: string;
    verification_status: 'verified' | 'revoked';
  }>;
}

export interface CredentialVerificationResult {
  status: 'verified' | 'revoked' | 'invalid' | 'not_found';
  credential_id?: string;
  badge_id?: string;
  badge_name?: string;
  badge_description?: string;
  badge_category?: string;
  issued_at?: string;
  revoked_at?: string | null;
  issuing_platform?: string;
  learner_name?: string;
  public_profile_id?: string | null;
}

export interface DigitalIdCardData {
  displayName: string;
  publicProfileId: string;
  level: number;
  levelTitle: string;
  profilePicture?: string | null;
  plansCreated: number;
  completionRate: number;
  streak: number;
  totalHours: number;
  verifiedCount: number;
  publicUrl: string;
}

function getAppOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return 'https://relearn-ai.netlify.app';
}

export function getCanonicalPublicProfileUrl(publicProfileId: string): string {
  return `${getAppOrigin()}/#/u/${encodeURIComponent(publicProfileId)}`;
}

export function getCanonicalVerifyUrl(credentialId: string): string {
  return `${getAppOrigin()}/#/verify/${encodeURIComponent(credentialId)}`;
}

export function generatePublicProfileSlug(userId: string, username?: string, name?: string): string {
  const base = (username || name || 'learner')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 18) || 'learner';
  let hash = 2166136261;
  for (let i = 0; i < userId.length; i++) {
    hash ^= userId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const suffix = (hash >>> 0).toString(36).slice(0, 6);
  return `${base}-${suffix}`;
}

export function buildCredentialId(userId: string, badgeId: string): string {
  let hash = 2166136261;
  const input = `${userId}:${badgeId}`;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const code = (hash >>> 0).toString(36).toUpperCase().padStart(6, '0').slice(0, 6);
  const cleanBadge = badgeId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6);
  return `RLN-${cleanBadge}-${code}`;
}

export async function generateQrDataUrl(text: string, width = 220): Promise<string> {
  return QRCode.toDataURL(text, {
    width,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: { dark: '#111111', light: '#FFFFFF' },
  });
}

export async function getOrCreatePublicProfile(
  userId: string,
  name?: string,
  username?: string
): Promise<PublicProfileSettings> {
  const localKey = `relearn_public_profile:${userId}`;
  try {
    const { data, error } = await supabase
      .from('public_profiles')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (!error && data) {
      const settings: PublicProfileSettings = {
        user_id: data.user_id,
        public_profile_id: data.public_profile_id,
        is_public: Boolean(data.is_public),
        visibility_settings: { ...DEFAULT_VISIBILITY_SETTINGS, ...(data.visibility_settings || {}) },
      };
      localStorage.setItem(localKey, JSON.stringify(settings));
      return settings;
    }

    const publicId = generatePublicProfileSlug(userId, username, name);
    const { data: inserted, error: insertErr } = await supabase
      .from('public_profiles')
      .insert({
        user_id: userId,
        public_profile_id: publicId,
        is_public: true,
        visibility_settings: DEFAULT_VISIBILITY_SETTINGS,
      })
      .select()
      .single();

    if (!insertErr && inserted) {
      const settings: PublicProfileSettings = {
        user_id: inserted.user_id,
        public_profile_id: inserted.public_profile_id,
        is_public: Boolean(inserted.is_public),
        visibility_settings: { ...DEFAULT_VISIBILITY_SETTINGS, ...(inserted.visibility_settings || {}) },
      };
      localStorage.setItem(localKey, JSON.stringify(settings));
      return settings;
    }
  } catch {
    // Fall through to local cache
  }

  try {
    const cached = localStorage.getItem(localKey);
    if (cached) return JSON.parse(cached) as PublicProfileSettings;
  } catch {
    // ignore
  }

  const fallback: PublicProfileSettings = {
    user_id: userId,
    public_profile_id: generatePublicProfileSlug(userId, username, name),
    is_public: true,
    visibility_settings: DEFAULT_VISIBILITY_SETTINGS,
  };
  try {
    localStorage.setItem(localKey, JSON.stringify(fallback));
  } catch {
    // ignore
  }
  return fallback;
}

export async function updatePublicProfileSettings(
  userId: string,
  updates: { is_public?: boolean; visibility_settings?: VisibilitySettings }
): Promise<PublicProfileSettings> {
  const current = await getOrCreatePublicProfile(userId);
  const next: PublicProfileSettings = {
    ...current,
    is_public: updates.is_public !== undefined ? updates.is_public : current.is_public,
    visibility_settings: updates.visibility_settings || current.visibility_settings,
  };

  const { error } = await supabase
    .from('public_profiles')
    .upsert({
      user_id: userId,
      public_profile_id: next.public_profile_id,
      is_public: next.is_public,
      visibility_settings: next.visibility_settings,
      updated_at: new Date().toISOString(),
    });

  if (error) {
    throw new Error(error.message || 'Failed to save privacy settings.');
  }

  try {
    localStorage.setItem(`relearn_public_profile:${userId}`, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export async function fetchPublicLearnerProfile(publicProfileId: string): Promise<PublicLearnerProfile> {
  if (!publicProfileId || !publicProfileId.trim()) {
    return { status: 'not_found' };
  }

  const { data, error } = await supabase.rpc('get_public_learner_profile', {
    p_public_id: publicProfileId.trim(),
  });

  if (error) {
    throw new Error(error.message || 'Failed to load public profile.');
  }

  return (data as PublicLearnerProfile) || { status: 'not_found' };
}

export async function ensureBadgeCredential(
  userId: string,
  badge: { id: string; name: string; description: string; category?: string }
): Promise<string> {
  const credentialId = buildCredentialId(userId, badge.id);
  const { error } = await supabase.from('achievement_credentials').upsert(
    {
      credential_id: credentialId,
      user_id: userId,
      badge_id: badge.id,
      badge_name: badge.name,
      badge_description: badge.description,
      badge_category: badge.category || 'Learning Achievement',
      verification_status: 'verified',
    },
    { onConflict: 'user_id,badge_id', ignoreDuplicates: true }
  );

  if (error) {
    console.warn('[IdentityService] ensureBadgeCredential warning:', error.message);
  }
  return credentialId;
}

export async function verifyCredential(credentialId: string): Promise<CredentialVerificationResult> {
  if (!credentialId || !credentialId.trim()) {
    return { status: 'invalid' };
  }

  const { data, error } = await supabase.rpc('verify_achievement_credential', {
    p_credential_id: credentialId.trim(),
  });

  if (error) {
    throw new Error(error.message || 'Failed to verify credential.');
  }

  return (data as CredentialVerificationResult) || { status: 'not_found' };
}

/**
 * Renders a high-resolution (1280x760) black-and-gold Digital Learner ID PNG
 * using HTML5 Canvas + local QR code so downloads never fail due to CORS.
 */
export async function renderDigitalIdToPng(card: DigitalIdCardData): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 760;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  // Background gradient (premium black-and-gold)
  const bg = ctx.createLinearGradient(0, 0, 1280, 760);
  bg.addColorStop(0, '#09090b');
  bg.addColorStop(0.55, '#141418');
  bg.addColorStop(1, '#09090b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1280, 760);

  // Gold border
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.55)';
  ctx.lineWidth = 4;
  ctx.strokeRect(24, 24, 1232, 712);

  // Top magnetic/accent stripe
  ctx.fillStyle = 'rgba(212, 175, 55, 0.14)';
  ctx.fillRect(26, 72, 1228, 56);

  // Relearn.ai branding
  ctx.fillStyle = '#D4AF37';
  ctx.font = 'bold 28px system-ui, -apple-system, sans-serif';
  ctx.fillText('RELEARN.AI', 68, 110);
  ctx.fillStyle = '#a1a1aa';
  ctx.font = '600 18px ui-monospace, monospace';
  ctx.fillText('DIGITAL LEARNER IDENTITY', 250, 108);

  // Level badge on right
  ctx.fillStyle = '#D4AF37';
  ctx.font = 'bold 24px ui-monospace, monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`LEVEL ${card.level} · ${card.levelTitle.toUpperCase()}`, 1208, 108);
  ctx.textAlign = 'left';

  // Avatar circle or initials
  ctx.save();
  ctx.beginPath();
  ctx.arc(136, 250, 64, 0, Math.PI * 2);
  ctx.closePath();
  ctx.fillStyle = '#27272a';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#D4AF37';
  ctx.stroke();
  ctx.clip();

  let avatarDrawn = false;
  if (card.profilePicture) {
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const i = new Image();
        i.crossOrigin = 'anonymous';
        i.onload = () => resolve(i);
        i.onerror = reject;
        i.src = card.profilePicture!;
      });
      ctx.drawImage(img, 72, 186, 128, 128);
      avatarDrawn = true;
    } catch {
      avatarDrawn = false;
    }
  }
  if (!avatarDrawn) {
    ctx.fillStyle = '#D4AF37';
    ctx.font = 'bold 48px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((card.displayName || 'L').charAt(0).toUpperCase(), 136, 252);
  }
  ctx.restore();

  // Display name & Public ID
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 44px system-ui, -apple-system, sans-serif';
  ctx.fillText(card.displayName || 'Relearn.ai Learner', 230, 240);

  ctx.fillStyle = '#a1a1aa';
  ctx.font = '600 22px ui-monospace, monospace';
  ctx.fillText(`ID: ${card.publicProfileId}`, 230, 282);

  // Stats row
  const statItems = [
    { label: 'PLANS', value: String(card.plansCreated) },
    { label: 'COMPLETION', value: `${card.completionRate}%` },
    { label: 'STREAK', value: `${card.streak}d` },
    { label: 'HOURS', value: `${card.totalHours}h` },
    { label: 'BADGES', value: String(card.verifiedCount) },
  ];
  statItems.forEach((item, idx) => {
    const x = 68 + idx * 175;
    const y = 430;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.fillRect(x, y, 155, 110);
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, 155, 110);

    ctx.fillStyle = '#D4AF37';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.fillText(item.value, x + 20, y + 54);
    ctx.fillStyle = '#a1a1aa';
    ctx.font = '600 14px ui-monospace, monospace';
    ctx.fillText(item.label, x + 20, y + 86);
  });

  // Footer note
  ctx.fillStyle = '#71717a';
  ctx.font = '500 16px ui-monospace, monospace';
  ctx.fillText('Scan QR to view public learner profile & connect on Relearn.ai', 68, 680);

  // Crisp QR Code on bottom-right
  const qrDataUrl = await generateQrDataUrl(card.publicUrl, 240);
  const qrImg = await new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = reject;
    i.src = qrDataUrl;
  });
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(976, 446, 232, 232);
  ctx.drawImage(qrImg, 986, 456, 212, 212);

  return canvas.toDataURL('image/png');
}
