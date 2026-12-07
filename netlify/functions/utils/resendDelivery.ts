import { SupabaseClient } from '@supabase/supabase-js';
import {
  ProductAnnouncementRecord,
  renderProductAnnouncementEmail,
} from '../../../src/shared/productAnnouncementEmail';
import { createUnsubscribeToken } from './adminAuth';

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;

const RESEND_BATCH_SIZE = 50; // Resend supports up to 100/batch; 50 keeps payloads well under limits
const MAX_RETRY_ATTEMPTS = 3;

export interface EligibleUserRow {
  id: string;
  email: string;
  name?: string | null;
  email_product_updates_opt_out?: boolean | null;
  preferences?: any;
}

export function isUserOptedOut(user: EligibleUserRow): boolean {
  if (user.email_product_updates_opt_out === true) return true;
  if (user.preferences?.notifications?.productUpdates === false) return true;
  return false;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function getAppBaseUrl(): string {
  return (
    process.env.URL ||
    process.env.DEPLOY_PRIME_URL ||
    process.env.APP_BASE_URL ||
    'https://relearn.ai'
  ).replace(/\/+$/, '');
}

export function getResendConfig(): { apiKey: string; fromEmail: string } | null {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const fromEmail = (process.env.RESEND_FROM_EMAIL || '').trim();
  if (!apiKey || !fromEmail) return null;
  return { apiKey, fromEmail };
}

interface ResendBatchItem {
  from: string;
  to: string[];
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
}

async function sendResendBatchWithRetry(
  apiKey: string,
  items: ResendBatchItem[],
  idempotencyKey: string
): Promise<{ ok: true; ids: (string | null)[] } | { ok: false; error: string; retryable: boolean }> {
  let attempt = 0;

  while (attempt < MAX_RETRY_ATTEMPTS) {
    attempt++;
    try {
      const res = await fetch('https://api.resend.com/emails/batch', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify(items),
      });

      if (res.status === 429 || res.status >= 500) {
        const errText = await res.text().catch(() => `HTTP ${res.status}`);
        if (attempt < MAX_RETRY_ATTEMPTS) {
          const retryAfterHeader = res.headers.get('retry-after');
          const retryAfterSec = retryAfterHeader ? Number(retryAfterHeader) : NaN;
          const delayMs = !Number.isNaN(retryAfterSec) && retryAfterSec > 0
            ? Math.min(retryAfterSec * 1000, 10000)
            : 800 * Math.pow(2, attempt - 1);
          await sleep(delayMs);
          continue;
        }
        return {
          ok: false,
          error: `Resend temporary error (HTTP ${res.status}): ${errText.slice(0, 240)}`,
          retryable: true,
        };
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          ok: false,
          error: data?.message || data?.error || `Resend rejected request (HTTP ${res.status})`,
          retryable: false,
        };
      }

      const ids: (string | null)[] = Array.isArray(data?.data)
        ? data.data.map((entry: any) => (entry?.id ? String(entry.id) : null))
        : items.map(() => null);

      return { ok: true, ids };
    } catch (err: any) {
      if (attempt < MAX_RETRY_ATTEMPTS) {
        await sleep(800 * Math.pow(2, attempt - 1));
        continue;
      }
      return {
        ok: false,
        error: err?.message || 'Network error contacting Resend API',
        retryable: true,
      };
    }
  }

  return { ok: false, error: 'Exhausted retry attempts', retryable: true };
}

export async function processAnnouncementDeliveries(
  supabaseAdmin: SupabaseClient,
  announcement: ProductAnnouncementRecord,
  deliveryRows: Array<{
    id: string;
    user_id: string | null;
    recipient_email: string;
    attempt_count: number;
  }>
): Promise<{
  acceptedCount: number;
  failedCount: number;
  providerConfigured: boolean;
  configError?: string;
}> {
  const resendConfig = getResendConfig();
  if (!resendConfig) {
    const configMsg =
      'Email provider not configured: set RESEND_API_KEY and RESEND_FROM_EMAIL in server environment variables.';
    const rowIds = deliveryRows.map((r) => r.id);
    if (rowIds.length > 0) {
      await supabaseAdmin
        .from('product_announcement_deliveries')
        .update({
          delivery_status: 'failed',
          error_message: configMsg,
          last_attempt_at: new Date().toISOString(),
        })
        .in('id', rowIds);
    }
    return {
      acceptedCount: 0,
      failedCount: rowIds.length,
      providerConfigured: false,
      configError: configMsg,
    };
  }

  const appBaseUrl = getAppBaseUrl();
  let acceptedCount = 0;
  let failedCount = 0;

  for (let i = 0; i < deliveryRows.length; i += RESEND_BATCH_SIZE) {
    const batch = deliveryRows.slice(i, i + RESEND_BATCH_SIZE);
    const batchIds = batch.map((r) => r.id);
    const nowIso = new Date().toISOString();

    // Mark batch as processing
    await supabaseAdmin
      .from('product_announcement_deliveries')
      .update({
        delivery_status: 'processing',
        last_attempt_at: nowIso,
      })
      .in('id', batchIds);

    const payloadItems: ResendBatchItem[] = batch.map((row) => {
      const unsubToken = row.user_id
        ? createUnsubscribeToken(row.user_id, row.recipient_email)
        : '';
      const unsubscribeUrl = unsubToken
        ? `${appBaseUrl}/.netlify/functions/announcement-unsubscribe?token=${encodeURIComponent(unsubToken)}`
        : `${appBaseUrl}/#/settings/notifications`;

      const rendered = renderProductAnnouncementEmail({
        announcement,
        appBaseUrl,
        unsubscribeUrl,
        preferencesUrl: `${appBaseUrl}/#/settings/notifications`,
      });

      const headers: Record<string, string> = {};
      if (!announcement.is_essential) {
        headers['List-Unsubscribe'] = `<${unsubscribeUrl}>`;
        headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
      }

      return {
        from: resendConfig.fromEmail,
        to: [row.recipient_email],
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        headers,
      };
    });

    const idempotencyKey = `pa-${announcement.id}-b-${i}-a-${(batch[0]?.attempt_count || 0) + 1}`;
    const result = await sendResendBatchWithRetry(resendConfig.apiKey, payloadItems, idempotencyKey);
    const completedAt = new Date().toISOString();

    if ('ids' in result) {
      // Update each delivery row with its Resend message ID; status is 'sent' (accepted by provider),
      // NOT 'delivered' — actual delivery is confirmed via Resend webhook.
      await Promise.all(
        batch.map((row, idx) =>
          supabaseAdmin
            .from('product_announcement_deliveries')
            .update({
              delivery_status: 'sent',
              provider_message_id: result.ids[idx] || null,
              provider_accepted_at: completedAt,
              sent_at: completedAt,
              error_message: null,
              attempt_count: (row.attempt_count || 0) + 1,
            })
            .eq('id', row.id)
        )
      );
      acceptedCount += batch.length;
    } else {
      const errorMessage = 'error' in result ? result.error : 'Email delivery failed';
      await Promise.all(
        batch.map((row) =>
          supabaseAdmin
            .from('product_announcement_deliveries')
            .update({
              delivery_status: 'failed',
              error_message: errorMessage,
              attempt_count: (row.attempt_count || 0) + 1,
            })
            .eq('id', row.id)
        )
      );
      failedCount += batch.length;
    }

    // Gentle pacing between batches to stay well within Resend rate limits
    if (i + RESEND_BATCH_SIZE < deliveryRows.length) {
      await sleep(300);
    }
  }

  return {
    acceptedCount,
    failedCount,
    providerConfigured: true,
  };
}
