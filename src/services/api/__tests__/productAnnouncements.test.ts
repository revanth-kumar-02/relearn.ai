import crypto from 'node:crypto';
import {
  renderProductAnnouncementEmail,
  sanitizeContentToSafeHtml,
  validateAnnouncementPayload,
  validateSafeUrl,
} from '../../../shared/productAnnouncementEmail';
import { createUnsubscribeToken, verifyUnsubscribeToken } from '../../../../netlify/functions/utils/adminAuth';
import { EMAIL_RE, isUserOptedOut } from '../../../../netlify/functions/utils/resendDelivery';
import adminAnnouncementsHandler from '../../../../netlify/functions/admin-announcements.mts';
import resendWebhookHandler from '../../../../netlify/functions/resend-webhook.mts';
import unsubscribeHandler from '../../../../netlify/functions/announcement-unsubscribe.mts';

let passed = 0;
let failed = 0;

function assert(condition: boolean, msg: string) {
  if (condition) {
    console.log(`  ✓ ${msg}`);
    passed++;
  } else {
    console.error(`  ✗ ${msg}`);
    failed++;
  }
}

async function runTests() {
  console.log('=== Running Product Updates & Email Announcement Test Suite ===\n');

  // 1. Validation & URL Safety
  console.log('1. Testing Announcement Validation & URL Sanitization...');
  const invalidPayload = validateAnnouncementPayload({
    title: '',
    category: 'new_feature',
    summary: '',
    content: '',
  });
  assert(!invalidPayload.valid && invalidPayload.errors.length >= 3, 'Rejects missing title, summary, and content');

  const xssUrl = validateSafeUrl('javascript:alert(1)', { allowRelative: true });
  assert(!xssUrl.valid, 'Rejects javascript: URL');

  const dataUrl = validateSafeUrl('data:text/html,<script>alert(1)</script>', { allowRelative: false });
  assert(!dataUrl.valid, 'Rejects data: URL');

  const relUrl = validateSafeUrl('/dashboard?tab=plans', { allowRelative: true });
  assert(relUrl.valid && relUrl.normalized === '/dashboard?tab=plans', 'Allows safe relative action URL');

  const validPayload = validateAnnouncementPayload({
    title: 'Interactive Workspace 2.0',
    category: 'new_feature',
    summary: 'Faster AI study plan generation and live code sandboxes.',
    content: 'We rebuilt the workspace engine.\n\nTry it today!',
    release_notes: ['2x faster plan loading', 'Improved mobile drawer'],
    image_url: '',
    action_label: 'Open Workspace',
    action_url: '/dashboard',
    is_essential: false,
    send_email: true,
    send_in_app: true,
  });
  assert(validPayload.valid && validPayload.sanitized?.release_notes.length === 2, 'Accepts valid announcement payload');

  // 2. HTML Escaping, XSS Prevention & Email Template Rendering
  console.log('\n2. Testing Email Template Rendering, XSS Escaping & Mobile Layout...');
  const renderedNoImg = renderProductAnnouncementEmail({
    announcement: {
      title: 'Security <script>alert("xss")</script> Update',
      category: 'important_update',
      summary: 'Summary with "quotes" & <tags>',
      content: 'Paragraph 1 with <img src=x onerror=alert(1)>.\n\n**Bold Note** works safely.',
      release_notes: ['Item <script>1</script>'],
      image_url: null,
      action_label: 'Review Settings',
      action_url: '/settings/notifications',
      is_essential: false,
    },
    appBaseUrl: 'https://relearn.ai',
    unsubscribeUrl: 'https://relearn.ai/.netlify/functions/announcement-unsubscribe?token=abc',
  });

  assert(!renderedNoImg.html.includes('<script>'), 'Escapes <script> tags in HTML email');
  assert(
    !renderedNoImg.html.includes('<img src=x') && renderedNoImg.html.includes('&lt;img src=x onerror=alert(1)&gt;'),
    'Escapes injected <img> tag and inline event handlers in HTML email'
  );
  assert(renderedNoImg.html.includes('<strong>Bold Note</strong>'), 'Renders safe bold formatting');
  assert(!renderedNoImg.html.includes('<img '), 'Omits <img> tag completely when no feature image is supplied');
  assert(renderedNoImg.html.includes('name="viewport"'), 'Includes mobile viewport meta tag');
  assert(renderedNoImg.html.includes('Unsubscribe from product updates'), 'Includes unsubscribe link for non-essential email');
  assert(renderedNoImg.text.includes('RELEARN.AI — IMPORTANT UPDATE'), 'Generates plain-text alternative');

  const renderedWithImg = renderProductAnnouncementEmail({
    announcement: {
      title: 'Visual Release',
      category: 'performance',
      summary: 'Faster load times',
      content: 'Details here.',
      image_url: 'https://relearn.ai/og-image.png',
      is_essential: true,
    },
  });
  assert(renderedWithImg.html.includes('<img src="https://relearn.ai/og-image.png"'), 'Renders validated feature image');
  assert(
    renderedWithImg.html.includes('essential service or security update') &&
      !renderedWithImg.html.includes('Unsubscribe from product updates'),
    'Uses essential notice footer when is_essential is true'
  );

  const safeHtml = sanitizeContentToSafeHtml('<script>bad()</script>');
  assert(!safeHtml.includes('<script>'), 'sanitizeContentToSafeHtml escapes raw HTML');

  // 3. Opt-out & Email Validation
  console.log('\n3. Testing Recipient Eligibility & Unsubscribe Preferences...');
  assert(EMAIL_RE.test('learner@relearn.ai'), 'Accepts valid email');
  assert(!EMAIL_RE.test('not-an-email'), 'Rejects invalid email');
  assert(isUserOptedOut({ id: '1', email: 'a@b.com', email_product_updates_opt_out: true }), 'Detects column opt-out');
  assert(
    isUserOptedOut({
      id: '2',
      email: 'b@c.com',
      preferences: { notifications: { productUpdates: false } },
    }),
    'Detects preferences.notifications.productUpdates opt-out'
  );
  assert(
    !isUserOptedOut({
      id: '3',
      email: 'c@d.com',
      email_product_updates_opt_out: false,
      preferences: { notifications: { productUpdates: true } },
    }),
    'Allows subscribed user'
  );

  // 4. Signed Unsubscribe Token Verification
  console.log('\n4. Testing Signed Unsubscribe Tokens...');
  const token = createUnsubscribeToken('user-123', 'Learner@Relearn.ai');
  const verified = verifyUnsubscribeToken(token);
  assert(verified?.uid === 'user-123' && verified?.email === 'learner@relearn.ai', 'Verifies valid HMAC token');
  assert(verifyUnsubscribeToken(token + 'tamper') === null, 'Rejects tampered HMAC token');

  // 5. Server-side Auth & Webhook Signature Guards
  console.log('\n5. Testing Netlify Function Auth & Webhook Security...');
  const prevUrl = process.env.SUPABASE_URL;
  const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_URL = 'https://example.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'dummy-service-role-key';

  const unauthReq = new Request('http://localhost/.netlify/functions/admin-announcements', {
    method: 'GET',
  });
  const unauthRes = await adminAnnouncementsHandler(unauthReq, {} as any);
  assert(unauthRes.status === 401, `Rejects unauthenticated admin-announcements request (HTTP ${unauthRes.status})`);

  const prevWebhookSecret = process.env.RESEND_WEBHOOK_SECRET;
  const secretBytes = Buffer.from('test-webhook-secret-key-12345678');
  process.env.RESEND_WEBHOOK_SECRET = `whsec_${secretBytes.toString('base64')}`;

  const badWebhookReq = new Request('http://localhost/.netlify/functions/resend-webhook', {
    method: 'POST',
    headers: {
      'svix-id': 'msg_1',
      'svix-timestamp': String(Math.floor(Date.now() / 1000)),
      'svix-signature': 'v1,invalidsig',
    },
    body: JSON.stringify({ type: 'email.delivered', data: { email_id: 're_123' } }),
  });
  const badWebhookRes = await resendWebhookHandler(badWebhookReq, {} as any);
  assert(badWebhookRes.status === 401, `Rejects invalid Resend Svix webhook signature (HTTP ${badWebhookRes.status})`);

  const ts = String(Math.floor(Date.now() / 1000));
  const webhookBody = JSON.stringify({ type: 'email.ping' });
  const sig = crypto.createHmac('sha256', secretBytes).update(`msg_2.${ts}.${webhookBody}`).digest('base64');
  const goodWebhookReq = new Request('http://localhost/.netlify/functions/resend-webhook', {
    method: 'POST',
    headers: {
      'svix-id': 'msg_2',
      'svix-timestamp': ts,
      'svix-signature': `v1,${sig}`,
    },
    body: webhookBody,
  });
  const goodWebhookRes = await resendWebhookHandler(goodWebhookReq, {} as any);
  assert(goodWebhookRes.status === 200, `Accepts valid Resend Svix webhook signature (HTTP ${goodWebhookRes.status})`);

  const badUnsubReq = new Request('http://localhost/.netlify/functions/announcement-unsubscribe?token=invalid', {
    method: 'GET',
  });
  const badUnsubRes = await unsubscribeHandler(badUnsubReq, {} as any);
  assert(badUnsubRes.status === 400, `Rejects invalid unsubscribe token with HTTP ${badUnsubRes.status}`);

  // Restore env
  process.env.SUPABASE_URL = prevUrl;
  process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
  process.env.RESEND_WEBHOOK_SECRET = prevWebhookSecret;

  console.log(`\n=== Test Summary: ${passed} passed, ${failed} failed ===`);
  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Test runner crashed:', err);
  process.exit(1);
});
