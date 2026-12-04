import type { Context } from '@netlify/functions';
import { createClient } from '@supabase/supabase-js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async (req: Request, _context: Context) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204 });
  }
  if (req.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405 });
  }

  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    return Response.json(
      { error: 'Server-side Supabase service role is not configured.' },
      { status: 500 }
    );
  }

  const authHeader = req.headers.get('authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return Response.json({ error: 'Unauthorized: Missing bearer token.' }, { status: 401 });
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // 1. Verify caller identity & admin role server-side
  const { data: callerAuth, error: authErr } = await supabaseAdmin.auth.getUser(token);
  if (authErr || !callerAuth?.user) {
    return Response.json({ error: 'Unauthorized: Invalid session.' }, { status: 401 });
  }

  const callerId = callerAuth.user.id;
  const { data: callerProfile, error: profileErr } = await supabaseAdmin
    .from('users')
    .select('role')
    .eq('id', callerId)
    .single();

  if (profileErr || callerProfile?.role !== 'admin') {
    return Response.json({ error: 'Forbidden: Administrator privileges required.' }, { status: 403 });
  }

  // 2. Validate targetUserId
  let body: { targetUserId?: string } = {};
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const targetUserId = (body.targetUserId || '').trim();
  if (!UUID_RE.test(targetUserId)) {
    return Response.json({ error: 'Invalid target user ID.' }, { status: 400 });
  }

  // 3. Prevent self-deletion
  if (targetUserId === callerId) {
    return Response.json(
      { error: 'Administrators cannot delete their own account.' },
      { status: 400 }
    );
  }

  // 4. Prevent deleting the last active administrator
  const { data: targetProfile } = await supabaseAdmin
    .from('users')
    .select('id, role')
    .eq('id', targetUserId)
    .maybeSingle();

  if (targetProfile?.role === 'admin') {
    const { count: adminCount } = await supabaseAdmin
      .from('users')
      .select('id', { count: 'exact', head: true })
      .eq('role', 'admin');
    if ((adminCount ?? 0) <= 1) {
      return Response.json(
        { error: 'Cannot delete the last active administrator account.' },
        { status: 400 }
      );
    }
  }

  // 5. Clean up user-owned records safely using actual schema column names
  const cleanupTables: Array<{ table: string; filter: string }> = [
    { table: 'friendships', filter: `requester_id.eq.${targetUserId},receiver_id.eq.${targetUserId}` },
    { table: 'activity', filter: `userId.eq.${targetUserId}` },
    { table: 'tasks', filter: `userId.eq.${targetUserId}` },
    { table: 'plans', filter: `userId.eq.${targetUserId}` },
    { table: 'notifications', filter: `userId.eq.${targetUserId}` },
    { table: 'mistakes', filter: `userId.eq.${targetUserId}` },
    { table: 'public_profiles', filter: `user_id.eq.${targetUserId}` },
    { table: 'achievement_credentials', filter: `user_id.eq.${targetUserId}` },
  ];

  for (const item of cleanupTables) {
    const { error: cleanupErr } = await supabaseAdmin.from(item.table).delete().or(item.filter);
    if (cleanupErr && !['42P01', 'PGRST205'].includes(cleanupErr.code || '')) {
      console.warn(`[admin-delete-user] Cleanup warning on ${item.table}:`, cleanupErr.message);
    }
  }

  const { error: userDeleteErr } = await supabaseAdmin
    .from('users')
    .delete()
    .eq('id', targetUserId);

  if (userDeleteErr) {
    return Response.json(
      { error: `Failed to delete user profile: ${userDeleteErr.message}` },
      { status: 500 }
    );
  }

  // 6. Delete Supabase Auth account so user can no longer authenticate
  const { error: authDeleteErr } = await supabaseAdmin.auth.admin.deleteUser(targetUserId);
  if (authDeleteErr && !/not found/i.test(authDeleteErr.message)) {
    return Response.json(
      { error: `Profile removed, but auth deletion failed: ${authDeleteErr.message}` },
      { status: 500 }
    );
  }

  return Response.json({ success: true, deletedUserId: targetUserId });
};
