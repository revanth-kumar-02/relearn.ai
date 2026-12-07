export type AnnouncementCategory =
  | 'new_feature'
  | 'improvement'
  | 'bug_fix'
  | 'performance'
  | 'important_update'
  | 'maintenance';

export type AnnouncementStatus = 'draft' | 'publishing' | 'published' | 'failed';

export type DeliveryStatus =
  | 'pending'
  | 'processing'
  | 'sent'
  | 'delivered'
  | 'failed'
  | 'skipped';

export interface ProductAnnouncementInput {
  id?: string;
  title: string;
  category: AnnouncementCategory;
  summary: string;
  content: string;
  release_notes?: string[];
  image_url?: string | null;
  action_label?: string | null;
  action_url?: string | null;
  audience_type?: 'all_users';
  is_essential?: boolean;
  send_in_app?: boolean;
  send_email?: boolean;
}

export interface ProductAnnouncementRecord extends Required<Pick<ProductAnnouncementInput, 'title' | 'category' | 'summary' | 'content'>> {
  id: string;
  release_notes: string[];
  image_url: string | null;
  action_label: string | null;
  action_url: string | null;
  audience_type: 'all_users';
  is_essential: boolean;
  send_in_app: boolean;
  send_email: boolean;
  status: AnnouncementStatus;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  published_at: string | null;
  sent_at: string | null;
  // Computed analytics fields returned by admin list endpoint
  delivery_stats?: {
    total: number;
    pending: number;
    processing: number;
    sent: number;
    delivered: number;
    failed: number;
    skipped: number;
  };
  is_read?: boolean;
}

export interface AnnouncementDeliveryRecord {
  id: string;
  announcement_id: string;
  user_id: string | null;
  recipient_email: string;
  delivery_status: DeliveryStatus;
  provider_message_id: string | null;
  error_message: string | null;
  attempt_count: number;
  last_attempt_at: string | null;
  provider_accepted_at: string | null;
  delivered_at: string | null;
  sent_at: string | null;
  created_at: string;
  updated_at: string;
}

export const ANNOUNCEMENT_CATEGORIES: Record<
  AnnouncementCategory,
  {
    label: string;
    emailBg: string;
    emailText: string;
    emailBorder: string;
    uiBadge: string;
    icon: string;
  }
> = {
  new_feature: {
    label: 'New Feature',
    emailBg: '#eef2ff',
    emailText: '#4338ca',
    emailBorder: '#c7d2fe',
    uiBadge: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20',
    icon: 'auto_awesome',
  },
  improvement: {
    label: 'Improvement',
    emailBg: '#ecfdf5',
    emailText: '#047857',
    emailBorder: '#a7f3d0',
    uiBadge: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
    icon: 'trending_up',
  },
  bug_fix: {
    label: 'Bug Fix',
    emailBg: '#fff7ed',
    emailText: '#c2410c',
    emailBorder: '#fed7aa',
    uiBadge: 'bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/20',
    icon: 'bug_report',
  },
  performance: {
    label: 'Performance',
    emailBg: '#f0f9ff',
    emailText: '#0369a1',
    emailBorder: '#bae6fd',
    uiBadge: 'bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/20',
    icon: 'bolt',
  },
  important_update: {
    label: 'Important Update',
    emailBg: '#fef2f2',
    emailText: '#b91c1c',
    emailBorder: '#fecaca',
    uiBadge: 'bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20',
    icon: 'priority_high',
  },
  maintenance: {
    label: 'Maintenance',
    emailBg: '#fffbeb',
    emailText: '#b45309',
    emailBorder: '#fde68a',
    uiBadge: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
    icon: 'build',
  },
};

export function escapeHtml(input: string): string {
  return String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function stripControlChars(input: string): string {
  // Preserve \n and \t, remove other ASCII control characters
  return String(input).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

/**
 * Strips potentially dangerous HTML tags while preserving readable text,
 * or escapes raw content into clean HTML paragraphs.
 */
export function sanitizeContentToSafeHtml(rawContent: string): string {
  const cleaned = stripControlChars(rawContent).trim();
  if (!cleaned) return '';

  const paragraphs = cleaned
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  return paragraphs
    .map((paragraph) => {
      const escaped = escapeHtml(paragraph)
        // Safe inline **bold** formatting after escaping
        .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
        .replace(/\n/g, '<br />');
      return `<p style="margin:0 0 16px 0;font-size:15px;line-height:1.65;color:#334155;">${escaped}</p>`;
    })
    .join('\n');
}

export function validateSafeUrl(
  rawUrl?: string | null,
  options: { allowRelative?: boolean } = {}
): { valid: boolean; normalized: string | null; error?: string } {
  if (!rawUrl || !rawUrl.trim()) {
    return { valid: true, normalized: null };
  }

  const trimmed = stripControlChars(rawUrl).trim();

  if (options.allowRelative && trimmed.startsWith('/') && !trimmed.startsWith('//') && !trimmed.includes('\\')) {
    return { valid: true, normalized: trimmed };
  }

  try {
    const parsed = new URL(trimmed);
    const protocol = parsed.protocol.toLowerCase();
    if (protocol !== 'https:' && protocol !== 'http:') {
      return { valid: false, normalized: null, error: 'URL must use https:// or http://' };
    }
    return { valid: true, normalized: parsed.toString() };
  } catch {
    return { valid: false, normalized: null, error: 'Invalid URL format' };
  }
}

export function validateAnnouncementPayload(input: Partial<ProductAnnouncementInput>): {
  valid: boolean;
  errors: string[];
  sanitized?: Required<Pick<ProductAnnouncementInput, 'title' | 'category' | 'summary' | 'content'>> & {
    release_notes: string[];
    image_url: string | null;
    action_label: string | null;
    action_url: string | null;
    audience_type: 'all_users';
    is_essential: boolean;
    send_in_app: boolean;
    send_email: boolean;
  };
} {
  const errors: string[] = [];

  const title = stripControlChars(input.title || '').trim();
  if (!title) errors.push('Announcement title is required.');
  else if (title.length > 200) errors.push('Announcement title must be 200 characters or fewer.');

  const category = input.category as AnnouncementCategory;
  if (!category || !(category in ANNOUNCEMENT_CATEGORIES)) {
    errors.push('Invalid announcement category.');
  }

  const summary = stripControlChars(input.summary || '').trim();
  if (!summary) errors.push('Short summary is required.');
  else if (summary.length > 500) errors.push('Short summary must be 500 characters or fewer.');

  const content = stripControlChars(input.content || '').trim();
  if (!content) errors.push('Full announcement description is required.');
  else if (content.length > 25000) errors.push('Announcement description is too long (max 25,000 chars).');

  const releaseNotesRaw = Array.isArray(input.release_notes) ? input.release_notes : [];
  const release_notes = releaseNotesRaw
    .map((item) => stripControlChars(String(item || '')).trim())
    .filter(Boolean)
    .slice(0, 25);

  const imageCheck = validateSafeUrl(input.image_url, { allowRelative: false });
  if (!imageCheck.valid) {
    errors.push(`Feature image URL: ${imageCheck.error}`);
  }

  const actionLabel = stripControlChars(input.action_label || '').trim() || null;
  const actionCheck = validateSafeUrl(input.action_url, { allowRelative: true });
  if (!actionCheck.valid) {
    errors.push(`Action destination URL: ${actionCheck.error}`);
  }
  if (actionLabel && !actionCheck.normalized) {
    errors.push('Action destination URL is required when an action button label is provided.');
  }
  if (!actionLabel && actionCheck.normalized) {
    errors.push('Action button label is required when an action destination URL is provided.');
  }
  if (actionLabel && actionLabel.length > 60) {
    errors.push('Action button label must be 60 characters or fewer.');
  }

  const send_in_app = input.send_in_app !== false;
  const send_email = input.send_email !== false;
  if (!send_in_app && !send_email) {
    errors.push('Select at least one delivery channel (Email or In-App).');
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: [],
    sanitized: {
      title,
      category,
      summary,
      content,
      release_notes,
      image_url: imageCheck.normalized,
      action_label: actionLabel,
      action_url: actionCheck.normalized,
      audience_type: 'all_users',
      is_essential: Boolean(input.is_essential),
      send_in_app,
      send_email,
    },
  };
}

export function resolveActionHref(actionUrl: string | null | undefined, appBaseUrl: string): string | null {
  if (!actionUrl) return null;
  const trimmed = actionUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/')) {
    const cleanBase = appBaseUrl.replace(/\/+$/, '');
    return `${cleanBase}/#${trimmed}`;
  }
  return trimmed;
}

export interface RenderEmailParams {
  announcement: ProductAnnouncementInput;
  appBaseUrl?: string;
  unsubscribeUrl?: string;
  preferencesUrl?: string;
  recipientName?: string;
}

export function renderProductAnnouncementEmail({
  announcement,
  appBaseUrl = 'https://relearn.ai',
  unsubscribeUrl,
  preferencesUrl,
}: RenderEmailParams): { subject: string; html: string; text: string } {
  const meta = ANNOUNCEMENT_CATEGORIES[announcement.category] || ANNOUNCEMENT_CATEGORIES.important_update;
  const cleanTitle = stripControlChars(announcement.title || 'Product Update').trim();
  const cleanSummary = stripControlChars(announcement.summary || '').trim();
  const cleanContent = stripControlChars(announcement.content || '').trim();
  const releaseNotes = (announcement.release_notes || [])
    .map((n) => stripControlChars(String(n || '')).trim())
    .filter(Boolean);

  const imageCheck = validateSafeUrl(announcement.image_url, { allowRelative: false });
  const safeImageUrl = imageCheck.valid ? imageCheck.normalized : null;

  const actionCheck = validateSafeUrl(announcement.action_url, { allowRelative: true });
  const safeActionHref =
    actionCheck.valid && actionCheck.normalized && announcement.action_label?.trim()
      ? resolveActionHref(actionCheck.normalized, appBaseUrl)
      : null;
  const safeActionLabel = announcement.action_label ? stripControlChars(announcement.action_label).trim() : null;

  const cleanBase = appBaseUrl.replace(/\/+$/, '');
  const accountSettingsHref = preferencesUrl || `${cleanBase}/#/settings/notifications`;
  const unsubHref = unsubscribeUrl || accountSettingsHref;

  const subject = `[Relearn.ai] ${meta.label}: ${cleanTitle}`;

  const releaseNotesHtml =
    releaseNotes.length > 0
      ? `
      <div style="margin:20px 0;padding:16px 20px;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;">
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#64748b;margin:0 0 10px 0;">Release Highlights</div>
        <ul style="margin:0;padding:0 0 0 18px;color:#334155;font-size:14px;line-height:1.6;">
          ${releaseNotes.map((item) => `<li style="margin-bottom:6px;">${escapeHtml(item)}</li>`).join('')}
        </ul>
      </div>`
      : '';

  const featureImageHtml = safeImageUrl
    ? `
      <div style="margin:0 0 24px 0;">
        <img src="${escapeHtml(safeImageUrl)}" alt="${escapeHtml(cleanTitle)}" style="display:block;width:100%;max-width:560px;height:auto;border-radius:12px;border:1px solid #e2e8f0;" />
      </div>`
    : '';

  const ctaHtml =
    safeActionHref && safeActionLabel
      ? `
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 8px 0;">
        <tr>
          <td align="center" style="border-radius:10px;background-color:#4f46e5;">
            <a href="${escapeHtml(safeActionHref)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 24px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px;">
              ${escapeHtml(safeActionLabel)} &rarr;
            </a>
          </td>
        </tr>
      </table>`
      : '';

  const footerNotice = announcement.is_essential
    ? `This is an essential service or security update regarding your Relearn.ai account. <a href="${escapeHtml(accountSettingsHref)}" style="color:#4f46e5;text-decoration:underline;">Manage notification settings</a>.`
    : `You are receiving this email because you have a registered Relearn.ai account. <a href="${escapeHtml(accountSettingsHref)}" style="color:#4f46e5;text-decoration:underline;">Notification preferences</a> &middot; <a href="${escapeHtml(unsubHref)}" style="color:#4f46e5;text-decoration:underline;">Unsubscribe from product updates</a>.`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <title>${escapeHtml(cleanTitle)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f4f5;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background-color:#ffffff;border-radius:16px;border:1px solid #e4e4e7;overflow:hidden;">
          <!-- Header -->
          <tr>
            <td style="padding:24px 28px;border-bottom:1px solid #f1f5f9;background-color:#ffffff;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="left" valign="middle">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td style="width:32px;height:32px;border-radius:8px;background-color:#4f46e5;text-align:center;vertical-align:middle;color:#ffffff;font-weight:900;font-size:16px;">R</td>
                        <td style="padding-left:10px;font-size:16px;font-weight:800;color:#0f172a;letter-spacing:-0.02em;">Relearn.ai</td>
                      </tr>
                    </table>
                  </td>
                  <td align="right" valign="middle">
                    <span style="display:inline-block;padding:4px 10px;border-radius:9999px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;background-color:${meta.emailBg};color:${meta.emailText};border:1px solid ${meta.emailBorder};">
                      ${escapeHtml(meta.label)}
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Body -->
          <tr>
            <td style="padding:28px;">
              <h1 style="margin:0 0 12px 0;font-size:24px;line-height:1.25;font-weight:800;color:#0f172a;letter-spacing:-0.02em;">
                ${escapeHtml(cleanTitle)}
              </h1>
              <p style="margin:0 0 22px 0;font-size:16px;line-height:1.55;color:#475569;font-weight:500;">
                ${escapeHtml(cleanSummary)}
              </p>

              ${featureImageHtml}

              <div style="margin:0;">
                ${sanitizeContentToSafeHtml(cleanContent)}
              </div>

              ${releaseNotesHtml}
              ${ctaHtml}
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:20px 28px;background-color:#fafafa;border-top:1px solid #f1f5f9;">
              <p style="margin:0 0 8px 0;font-size:12px;line-height:1.6;color:#64748b;">
                ${footerNotice}
              </p>
              <p style="margin:0;font-size:11px;color:#94a3b8;">
                &copy; ${new Date().getUTCFullYear()} Relearn.ai &middot; Adaptive Learning Workspace
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textParts: string[] = [
    `RELEARN.AI — ${meta.label.toUpperCase()}`,
    cleanTitle,
    '',
    cleanSummary,
    '',
    cleanContent,
  ];

  if (releaseNotes.length > 0) {
    textParts.push('', 'Release Highlights:');
    for (const note of releaseNotes) {
      textParts.push(`- ${note}`);
    }
  }

  if (safeActionHref && safeActionLabel) {
    textParts.push('', `${safeActionLabel}: ${safeActionHref}`);
  }

  textParts.push(
    '',
    '---',
    announcement.is_essential
      ? `Essential service/security update. Manage preferences: ${accountSettingsHref}`
      : `Manage notification preferences: ${accountSettingsHref}\nUnsubscribe from product updates: ${unsubHref}`
  );

  return {
    subject,
    html,
    text: textParts.join('\n'),
  };
}
