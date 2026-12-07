import type { Context } from '@netlify/functions';
import { getServiceSupabase, verifyUnsubscribeToken } from './utils/adminAuth';
import { escapeHtml } from '../../src/shared/productAnnouncementEmail';

function renderHtmlPage(title: string, message: string, success: boolean): Response {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)} — Relearn.ai</title>
</head>
<body style="margin:0;padding:24px;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <div style="max-width:480px;margin:48px auto;background:#ffffff;border:1px solid #e4e4e7;border-radius:16px;padding:32px;text-align:center;">
    <div style="display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;border-radius:12px;background:${success ? '#eef2ff' : '#fef2f2'};color:${success ? '#4f46e5' : '#dc2626'};font-weight:900;font-size:18px;margin-bottom:16px;">R</div>
    <h1 style="margin:0 0 10px 0;font-size:20px;font-weight:800;">${escapeHtml(title)}</h1>
    <p style="margin:0 0 24px 0;font-size:14px;line-height:1.6;color:#475569;">${escapeHtml(message)}</p>
    <a href="/#/settings/notifications" style="display:inline-block;padding:10px 20px;background:#4f46e5;color:#ffffff;text-decoration:none;border-radius:10px;font-size:13px;font-weight:700;">Manage Notification Preferences</a>
  </div>
</body>
</html>`;

  return new Response(html, {
    status: success ? 200 : 400,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

export default async (req: Request, _context: Context) => {
  const url = new URL(req.url);
  let token = url.searchParams.get('token') || '';

  if (!token && req.method === 'POST') {
    const contentType = req.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const body = await req.json().catch(() => ({}));
      token = String(body?.token || '');
    }
  }

  const verified = verifyUnsubscribeToken(token);
  if (!verified) {
    if (req.method === 'POST') {
      return Response.json({ error: 'Invalid or expired unsubscribe token.' }, { status: 400 });
    }
    return renderHtmlPage(
      'Invalid Unsubscribe Link',
      'This unsubscribe link is invalid or malformed. You can manage your email preferences directly in your Relearn.ai notification settings.',
      false
    );
  }

  let supabaseAdmin;
  try {
    supabaseAdmin = getServiceSupabase();
  } catch (err: any) {
    return Response.json({ error: err?.message || 'Server not configured' }, { status: 500 });
  }

  const { data: userRow } = await supabaseAdmin
    .from('users')
    .select('id, preferences')
    .eq('id', verified.uid)
    .maybeSingle();

  if (userRow) {
    const currentPrefs = userRow.preferences && typeof userRow.preferences === 'object' ? userRow.preferences : {};
    const currentNotifs = currentPrefs.notifications && typeof currentPrefs.notifications === 'object' ? currentPrefs.notifications : {};

    await supabaseAdmin
      .from('users')
      .update({
        email_product_updates_opt_out: true,
        preferences: {
          ...currentPrefs,
          notifications: {
            ...currentNotifs,
            productUpdates: false,
          },
        },
      })
      .eq('id', verified.uid);
  }

  if (req.method === 'POST') {
    return Response.json({ success: true, email: verified.email, unsubscribed: true });
  }

  return renderHtmlPage(
    'Unsubscribed from Product Updates',
    `You (${verified.email}) will no longer receive non-essential product update emails from Relearn.ai. Essential service and security notices may still be sent when required.`,
    true
  );
};
