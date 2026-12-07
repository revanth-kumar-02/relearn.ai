import type { Context } from '@netlify/functions';
import { requireAdminAuth } from './utils/adminAuth';
import {
  EMAIL_RE,
  EligibleUserRow,
  getResendConfig,
  isUserOptedOut,
  processAnnouncementDeliveries,
} from './utils/resendDelivery';
import {
  ProductAnnouncementInput,
  ProductAnnouncementRecord,
  validateAnnouncementPayload,
} from '../../src/shared/productAnnouncementEmail';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function fetchAllRegisteredUsers(supabaseAdmin: any): Promise<EligibleUserRow[]> {
  const pageSize = 1000;
  let from = 0;
  const allUsers: EligibleUserRow[] = [];

  while (true) {
    const { data, error } = await supabaseAdmin
      .from('users')
      .select('id, email, name, email_product_updates_opt_out, preferences')
      .order('createdAt', { ascending: true })
      .range(from, from + pageSize - 1);

    if (error) {
      throw new Error(`Failed to load registered users: ${error.message}`);
    }

    const batch = (data || []) as EligibleUserRow[];
    allUsers.push(...batch);
    if (batch.length < pageSize) break;
    from += pageSize;
  }

  return allUsers;
}

export default async (req: Request, _context: Context) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204 });
  }

  const auth = await requireAdminAuth(req);
  if ('response' in auth) {
    return auth.response;
  }
  const { supabaseAdmin, callerUser } = auth.data;

  if (req.method === 'GET') {
    const url = new URL(req.url);
    const action = url.searchParams.get('action') || 'list';

    if (action === 'eligible_count') {
      const isEssential = url.searchParams.get('isEssential') === 'true';
      try {
        const users = await fetchAllRegisteredUsers(supabaseAdmin);
        const seen = new Set<string>();
        let totalUsers = 0;
        let eligibleCount = 0;
        let optedOutCount = 0;
        let invalidEmailCount = 0;

        for (const u of users) {
          totalUsers++;
          const email = (u.email || '').trim().toLowerCase();
          if (!EMAIL_RE.test(email)) {
            invalidEmailCount++;
            continue;
          }
          if (seen.has(email)) continue;
          seen.add(email);

          if (!isEssential && isUserOptedOut(u)) {
            optedOutCount++;
            continue;
          }
          eligibleCount++;
        }

        return Response.json({
          totalUsers,
          eligibleCount,
          optedOutCount,
          invalidEmailCount,
          providerConfigured: Boolean(getResendConfig()),
        });
      } catch (err: any) {
        return Response.json({ error: err?.message || 'Failed to compute eligible recipients.' }, { status: 500 });
      }
    }

    if (action === 'deliveries') {
      const announcementId = (url.searchParams.get('announcementId') || '').trim();
      const statusFilter = (url.searchParams.get('status') || 'all').trim();
      if (!UUID_RE.test(announcementId)) {
        return Response.json({ error: 'Invalid announcementId.' }, { status: 400 });
      }

      let query = supabaseAdmin
        .from('product_announcement_deliveries')
        .select('*')
        .eq('announcement_id', announcementId)
        .order('updated_at', { ascending: false })
        .limit(500);

      if (statusFilter !== 'all') {
        query = query.eq('delivery_status', statusFilter);
      }

      const { data, error } = await query;
      if (error) {
        return Response.json({ error: error.message }, { status: 500 });
      }

      return Response.json({ deliveries: data || [] });
    }

    // Default: list announcements + aggregate analytics
    const [{ data: announcements, error: annErr }, { data: deliveries, error: delErr }] = await Promise.all([
      supabaseAdmin
        .from('product_announcements')
        .select('*')
        .order('created_at', { ascending: false }),
      supabaseAdmin
        .from('product_announcement_deliveries')
        .select('announcement_id, delivery_status'),
    ]);

    if (annErr) {
      return Response.json({ error: annErr.message }, { status: 500 });
    }
    if (delErr) {
      return Response.json({ error: delErr.message }, { status: 500 });
    }

    const statsByAnnouncement: Record<string, NonNullable<ProductAnnouncementRecord['delivery_stats']>> = {};
    const globalSummary = {
      totalAnnouncements: (announcements || []).length,
      publishedAnnouncements: 0,
      draftAnnouncements: 0,
      totalRecipients: 0,
      acceptedEmails: 0,
      deliveredEmails: 0,
      failedEmails: 0,
      pendingEmails: 0,
      skippedEmails: 0,
      providerConfigured: Boolean(getResendConfig()),
    };

    for (const row of deliveries || []) {
      const aid = row.announcement_id;
      if (!statsByAnnouncement[aid]) {
        statsByAnnouncement[aid] = {
          total: 0,
          pending: 0,
          processing: 0,
          sent: 0,
          delivered: 0,
          failed: 0,
          skipped: 0,
        };
      }
      const bucket = statsByAnnouncement[aid];
      const st = row.delivery_status as keyof typeof bucket;
      bucket.total++;
      if (st in bucket && st !== 'total') {
        bucket[st]++;
      }

      globalSummary.totalRecipients++;
      if (row.delivery_status === 'sent') {
        globalSummary.acceptedEmails++;
      } else if (row.delivery_status === 'delivered') {
        globalSummary.acceptedEmails++;
        globalSummary.deliveredEmails++;
      } else if (row.delivery_status === 'failed') {
        globalSummary.failedEmails++;
      } else if (row.delivery_status === 'pending' || row.delivery_status === 'processing') {
        globalSummary.pendingEmails++;
      } else if (row.delivery_status === 'skipped') {
        globalSummary.skippedEmails++;
      }
    }

    const enriched = (announcements || []).map((a: any) => {
      if (a.status === 'published') globalSummary.publishedAnnouncements++;
      if (a.status === 'draft') globalSummary.draftAnnouncements++;
      return {
        ...a,
        delivery_stats: statsByAnnouncement[a.id] || {
          total: 0,
          pending: 0,
          processing: 0,
          sent: 0,
          delivered: 0,
          failed: 0,
          skipped: 0,
        },
      };
    });

    return Response.json({ announcements: enriched, summary: globalSummary });
  }

  if (req.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405 });
  }

  let body: any = {};
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const action = body?.action;

  if (action === 'save_draft') {
    const payload = body?.announcement as Partial<ProductAnnouncementInput> | undefined;
    if (!payload) {
      return Response.json({ error: 'Missing announcement payload.' }, { status: 400 });
    }

    const validation = validateAnnouncementPayload(payload);
    if (!validation.valid || !validation.sanitized) {
      return Response.json({ error: validation.errors.join(' ') }, { status: 400 });
    }

    if (payload.id) {
      if (!UUID_RE.test(payload.id)) {
        return Response.json({ error: 'Invalid announcement ID.' }, { status: 400 });
      }
      const { data: existing, error: fetchErr } = await supabaseAdmin
        .from('product_announcements')
        .select('id, status')
        .eq('id', payload.id)
        .maybeSingle();

      if (fetchErr || !existing) {
        return Response.json({ error: 'Draft announcement not found.' }, { status: 404 });
      }
      if (existing.status === 'published' || existing.status === 'publishing') {
        return Response.json({ error: 'Published announcements cannot be reverted to draft.' }, { status: 409 });
      }

      const { data: updated, error: updateErr } = await supabaseAdmin
        .from('product_announcements')
        .update({
          ...validation.sanitized,
          status: 'draft',
        })
        .eq('id', payload.id)
        .select('*')
        .single();

      if (updateErr) {
        return Response.json({ error: updateErr.message }, { status: 500 });
      }
      return Response.json({ announcement: updated });
    }

    const { data: created, error: insertErr } = await supabaseAdmin
      .from('product_announcements')
      .insert({
        ...validation.sanitized,
        status: 'draft',
        created_by: callerUser.id,
      })
      .select('*')
      .single();

    if (insertErr) {
      return Response.json({ error: insertErr.message }, { status: 500 });
    }
    return Response.json({ announcement: created });
  }

  if (action === 'delete_draft') {
    const announcementId = String(body?.announcementId || '').trim();
    if (!UUID_RE.test(announcementId)) {
      return Response.json({ error: 'Invalid announcementId.' }, { status: 400 });
    }

    const { data: existing } = await supabaseAdmin
      .from('product_announcements')
      .select('id, status')
      .eq('id', announcementId)
      .maybeSingle();

    if (!existing) {
      return Response.json({ error: 'Announcement not found.' }, { status: 404 });
    }
    if (existing.status !== 'draft') {
      return Response.json({ error: 'Only draft announcements can be deleted.' }, { status: 409 });
    }

    const { error: delErr } = await supabaseAdmin
      .from('product_announcements')
      .delete()
      .eq('id', announcementId);

    if (delErr) {
      return Response.json({ error: delErr.message }, { status: 500 });
    }
    return Response.json({ success: true, deletedId: announcementId });
  }

  if (action === 'publish_and_send') {
    const payload = body?.announcement as Partial<ProductAnnouncementInput> | undefined;
    const targetId = payload?.id || body?.announcementId;

    if (!payload) {
      return Response.json({ error: 'Missing announcement payload.' }, { status: 400 });
    }

    const validation = validateAnnouncementPayload(payload);
    if (!validation.valid || !validation.sanitized) {
      return Response.json({ error: validation.errors.join(' ') }, { status: 400 });
    }

    let announcementRecord: ProductAnnouncementRecord;

    if (targetId) {
      if (!UUID_RE.test(targetId)) {
        return Response.json({ error: 'Invalid announcement ID.' }, { status: 400 });
      }

      // Atomic transition: only draft or failed can enter 'publishing'
      const { data: locked, error: lockErr } = await supabaseAdmin
        .from('product_announcements')
        .update({
          ...validation.sanitized,
          status: 'publishing',
        })
        .eq('id', targetId)
        .in('status', ['draft', 'failed'])
        .select('*')
        .maybeSingle();

      if (lockErr) {
        return Response.json({ error: lockErr.message }, { status: 500 });
      }
      if (!locked) {
        return Response.json(
          { error: 'Announcement is already published or currently publishing. Duplicate send blocked.' },
          { status: 409 }
        );
      }
      announcementRecord = locked as ProductAnnouncementRecord;
    } else {
      const { data: created, error: createErr } = await supabaseAdmin
        .from('product_announcements')
        .insert({
          ...validation.sanitized,
          status: 'publishing',
          created_by: callerUser.id,
        })
        .select('*')
        .single();

      if (createErr) {
        return Response.json({ error: createErr.message }, { status: 500 });
      }
      announcementRecord = created as ProductAnnouncementRecord;
    }

    let deliveryResult = {
      acceptedCount: 0,
      failedCount: 0,
      skippedCount: 0,
      providerConfigured: true,
      configError: undefined as string | undefined,
    };

    if (announcementRecord.send_email) {
      try {
        const users = await fetchAllRegisteredUsers(supabaseAdmin);
        const seenEmails = new Set<string>();
        const rowsToInsert: Array<{
          announcement_id: string;
          user_id: string | null;
          recipient_email: string;
          delivery_status: string;
          error_message: string | null;
        }> = [];

        for (const u of users) {
          const email = (u.email || '').trim().toLowerCase();
          if (!email || !EMAIL_RE.test(email)) {
            if (email) {
              rowsToInsert.push({
                announcement_id: announcementRecord.id,
                user_id: u.id,
                recipient_email: email,
                delivery_status: 'skipped',
                error_message: 'Invalid email address format',
              });
            }
            continue;
          }

          if (seenEmails.has(email)) continue;
          seenEmails.add(email);

          if (!announcementRecord.is_essential && isUserOptedOut(u)) {
            rowsToInsert.push({
              announcement_id: announcementRecord.id,
              user_id: u.id,
              recipient_email: email,
              delivery_status: 'skipped',
              error_message: 'User opted out of product update emails',
            });
            continue;
          }

          rowsToInsert.push({
            announcement_id: announcementRecord.id,
            user_id: u.id,
            recipient_email: email,
            delivery_status: 'pending',
            error_message: null,
          });
        }

        if (rowsToInsert.length > 0) {
          // Idempotent insert guarded by UNIQUE (announcement_id, recipient_email)
          const { error: upsertErr } = await supabaseAdmin
            .from('product_announcement_deliveries')
            .upsert(rowsToInsert, {
              onConflict: 'announcement_id,recipient_email',
              ignoreDuplicates: true,
            });

          if (upsertErr) {
            throw new Error(`Failed to queue recipient deliveries: ${upsertErr.message}`);
          }
        }

        deliveryResult.skippedCount = rowsToInsert.filter((r) => r.delivery_status === 'skipped').length;

        const { data: pendingRows, error: pendingErr } = await supabaseAdmin
          .from('product_announcement_deliveries')
          .select('id, user_id, recipient_email, attempt_count')
          .eq('announcement_id', announcementRecord.id)
          .eq('delivery_status', 'pending');

        if (pendingErr) {
          throw new Error(`Failed to read pending deliveries: ${pendingErr.message}`);
        }

        if (pendingRows && pendingRows.length > 0) {
          const res = await processAnnouncementDeliveries(supabaseAdmin, announcementRecord, pendingRows);
          deliveryResult.acceptedCount = res.acceptedCount;
          deliveryResult.failedCount = res.failedCount;
          deliveryResult.providerConfigured = res.providerConfigured;
          deliveryResult.configError = res.configError;
        }
      } catch (err: any) {
        // Publish in-app if send_in_app is true; otherwise mark failed
        await supabaseAdmin
          .from('product_announcements')
          .update({
            status: announcementRecord.send_in_app ? 'published' : 'failed',
            published_at: announcementRecord.send_in_app ? new Date().toISOString() : null,
          })
          .eq('id', announcementRecord.id);

        return Response.json(
          { error: err?.message || 'Failed during email delivery orchestration.' },
          { status: 500 }
        );
      }
    }

    const nowIso = new Date().toISOString();
    const { data: published, error: pubErr } = await supabaseAdmin
      .from('product_announcements')
      .update({
        status: 'published',
        published_at: nowIso,
        sent_at: announcementRecord.send_email && deliveryResult.providerConfigured ? nowIso : null,
      })
      .eq('id', announcementRecord.id)
      .select('*')
      .single();

    if (pubErr) {
      return Response.json({ error: pubErr.message }, { status: 500 });
    }

    return Response.json({
      announcement: published,
      delivery: deliveryResult,
    });
  }

  if (action === 'retry_failed') {
    const announcementId = String(body?.announcementId || '').trim();
    const deliveryIds = Array.isArray(body?.deliveryIds)
      ? body.deliveryIds.filter((id: any) => UUID_RE.test(String(id)))
      : null;

    if (!UUID_RE.test(announcementId)) {
      return Response.json({ error: 'Invalid announcementId.' }, { status: 400 });
    }

    const { data: announcement, error: annErr } = await supabaseAdmin
      .from('product_announcements')
      .select('*')
      .eq('id', announcementId)
      .single();

    if (annErr || !announcement) {
      return Response.json({ error: 'Announcement not found.' }, { status: 404 });
    }

    let query = supabaseAdmin
      .from('product_announcement_deliveries')
      .select('id, user_id, recipient_email, attempt_count')
      .eq('announcement_id', announcementId)
      .eq('delivery_status', 'failed');

    if (deliveryIds && deliveryIds.length > 0) {
      query = query.in('id', deliveryIds);
    }

    const { data: failedRows, error: failErr } = await query;
    if (failErr) {
      return Response.json({ error: failErr.message }, { status: 500 });
    }

    if (!failedRows || failedRows.length === 0) {
      return Response.json({
        retriedCount: 0,
        acceptedCount: 0,
        failedCount: 0,
        providerConfigured: Boolean(getResendConfig()),
      });
    }

    const res = await processAnnouncementDeliveries(
      supabaseAdmin,
      announcement as ProductAnnouncementRecord,
      failedRows
    );

    if (res.acceptedCount > 0 && !announcement.sent_at) {
      await supabaseAdmin
        .from('product_announcements')
        .update({ sent_at: new Date().toISOString() })
        .eq('id', announcementId);
    }

    return Response.json({
      retriedCount: failedRows.length,
      ...res,
    });
  }

  return Response.json({ error: `Unsupported action: ${String(action)}` }, { status: 400 });
};
