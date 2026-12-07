import crypto from 'node:crypto';
import type { Context } from '@netlify/functions';
import { getServiceSupabase } from './utils/adminAuth';

function verifySvixSignature(
  rawBody: string,
  headers: Headers,
  secret: string
): boolean {
  const svixId = headers.get('svix-id');
  const svixTimestamp = headers.get('svix-timestamp');
  const svixSignature = headers.get('svix-signature');

  if (!svixId || !svixTimestamp || !svixSignature) return false;

  // Replay protection: reject timestamps older than 5 minutes
  const tsNum = Number(svixTimestamp);
  if (Number.isNaN(tsNum) || Math.abs(Math.floor(Date.now() / 1000) - tsNum) > 300) {
    return false;
  }

  const secretKey = secret.startsWith('whsec_') ? secret.slice(6) : secret;
  const keyBytes = Buffer.from(secretKey, 'base64');
  const signedContent = `${svixId}.${svixTimestamp}.${rawBody}`;
  const expectedSig = crypto.createHmac('sha256', keyBytes).update(signedContent).digest('base64');

  const signatures = svixSignature.split(' ').map((part) => {
    const [, sig] = part.split(',');
    return sig || part;
  });

  return signatures.some((candidate) => {
    const a = Buffer.from(candidate);
    const b = Buffer.from(expectedSig);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  });
}

export default async (req: Request, _context: Context) => {
  if (req.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405 });
  }

  const rawBody = await req.text();
  const webhookSecret = (process.env.RESEND_WEBHOOK_SECRET || '').trim();

  if (webhookSecret) {
    const valid = verifySvixSignature(rawBody, req.headers, webhookSecret);
    if (!valid) {
      return Response.json({ error: 'Invalid webhook signature' }, { status: 401 });
    }
  }

  let event: any;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return Response.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const eventType = String(event?.type || '');
  const emailId = event?.data?.email_id ? String(event.data.email_id) : null;

  if (!emailId) {
    return Response.json({ received: true, ignored: true });
  }

  let supabaseAdmin;
  try {
    supabaseAdmin = getServiceSupabase();
  } catch (err: any) {
    return Response.json({ error: err?.message || 'Server not configured' }, { status: 500 });
  }

  const nowIso = new Date().toISOString();

  if (eventType === 'email.delivered') {
    await supabaseAdmin
      .from('product_announcement_deliveries')
      .update({
        delivery_status: 'delivered',
        delivered_at: nowIso,
        error_message: null,
      })
      .eq('provider_message_id', emailId);
  } else if (eventType === 'email.bounced' || eventType === 'email.complained') {
    const reason =
      event?.data?.bounce?.message ||
      (eventType === 'email.complained' ? 'Recipient marked email as spam/complaint' : 'Email bounced');

    await supabaseAdmin
      .from('product_announcement_deliveries')
      .update({
        delivery_status: 'failed',
        error_message: String(reason).slice(0, 500),
      })
      .eq('provider_message_id', emailId);
  } else if (eventType === 'email.delivery_delayed') {
    await supabaseAdmin
      .from('product_announcement_deliveries')
      .update({
        error_message: 'Delivery temporarily delayed by recipient mail server',
      })
      .eq('provider_message_id', emailId)
      .eq('delivery_status', 'sent');
  }

  return Response.json({ received: true, type: eventType, emailId });
};
