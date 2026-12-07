import crypto from 'node:crypto';
import { createClient, SupabaseClient, User } from '@supabase/supabase-js';

export interface AdminAuthResult {
  supabaseAdmin: SupabaseClient;
  callerUser: User;
}

export function getServiceSupabase(): SupabaseClient {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error('Server-side Supabase service role is not configured (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY).');
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function requireAdminAuth(
  req: Request
): Promise<{ ok: true; data: AdminAuthResult } | { ok: false; response: Response }> {
  let supabaseAdmin: SupabaseClient;
  try {
    supabaseAdmin = getServiceSupabase();
  } catch (err: any) {
    return {
      ok: false,
      response: Response.json({ error: err?.message || 'Server configuration error.' }, { status: 500 }),
    };
  }

  const authHeader = req.headers.get('authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return {
      ok: false,
      response: Response.json({ error: 'Unauthorized: Missing bearer token.' }, { status: 401 }),
    };
  }

  const { data: callerAuth, error: authErr } = await supabaseAdmin.auth.getUser(token);
  if (authErr || !callerAuth?.user) {
    return {
      ok: false,
      response: Response.json({ error: 'Unauthorized: Invalid session.' }, { status: 401 }),
    };
  }

  const callerUser = callerAuth.user;
  const { data: callerProfile, error: profileErr } = await supabaseAdmin
    .from('users')
    .select('role')
    .eq('id', callerUser.id)
    .single();

  if (profileErr || callerProfile?.role !== 'admin') {
    return {
      ok: false,
      response: Response.json({ error: 'Forbidden: Administrator privileges required.' }, { status: 403 }),
    };
  }

  return { ok: true, data: { supabaseAdmin, callerUser } };
}

function getUnsubscribeSecret(): string {
  return (
    process.env.UNSUBSCRIBE_TOKEN_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    'relearn-dev-unsubscribe-secret'
  );
}

export function createUnsubscribeToken(userId: string, email: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      uid: userId,
      email: email.toLowerCase(),
      iat: Date.now(),
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', getUnsubscribeSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyUnsubscribeToken(token: string): { uid: string; email: string } | null {
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', getUnsubscribeSecret()).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!decoded?.uid || !decoded?.email) return null;
    return { uid: String(decoded.uid), email: String(decoded.email).toLowerCase() };
  } catch {
    return null;
  }
}
