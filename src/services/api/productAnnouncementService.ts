import { supabase } from '../../lib/supabase';
import {
  AnnouncementDeliveryRecord,
  ProductAnnouncementInput,
  ProductAnnouncementRecord,
} from '../../shared/productAnnouncementEmail';

export interface AdminAnnouncementsSummary {
  totalAnnouncements: number;
  publishedAnnouncements: number;
  draftAnnouncements: number;
  totalRecipients: number;
  acceptedEmails: number;
  deliveredEmails: number;
  failedEmails: number;
  pendingEmails: number;
  skippedEmails: number;
  providerConfigured: boolean;
}

export interface EligibleAudienceEstimate {
  totalUsers: number;
  eligibleCount: number;
  optedOutCount: number;
  invalidEmailCount: number;
  providerConfigured: boolean;
}

async function getAccessToken(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) {
    throw new Error('Authentication session required.');
  }
  return token;
}

async function callAdminAnnouncementsApi<T>(
  method: 'GET' | 'POST',
  queryOrBody?: Record<string, any>
): Promise<T> {
  const token = await getAccessToken();
  let url = '/.netlify/functions/admin-announcements';
  const init: RequestInit = {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
    },
  };

  if (method === 'GET' && queryOrBody) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(queryOrBody)) {
      if (v !== undefined && v !== null) params.set(k, String(v));
    }
    const qs = params.toString();
    if (qs) url += `?${qs}`;
  } else if (method === 'POST' && queryOrBody) {
    init.body = JSON.stringify(queryOrBody);
  }

  const res = await fetch(url, init);
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload?.error || `Request failed (HTTP ${res.status})`);
  }
  return payload as T;
}

export const productAnnouncementService = {
  // ---- Admin Operations (Server-verified via Netlify Function) ----

  listAdminAnnouncements: async (): Promise<{
    announcements: ProductAnnouncementRecord[];
    summary: AdminAnnouncementsSummary;
  }> => {
    return callAdminAnnouncementsApi('GET', { action: 'list' });
  },

  getEligibleRecipientCount: async (isEssential: boolean): Promise<EligibleAudienceEstimate> => {
    return callAdminAnnouncementsApi('GET', {
      action: 'eligible_count',
      isEssential: isEssential ? 'true' : 'false',
    });
  },

  getAnnouncementDeliveries: async (
    announcementId: string,
    status: string = 'all'
  ): Promise<AnnouncementDeliveryRecord[]> => {
    const res = await callAdminAnnouncementsApi<{ deliveries: AnnouncementDeliveryRecord[] }>('GET', {
      action: 'deliveries',
      announcementId,
      status,
    });
    return res.deliveries || [];
  },

  saveDraft: async (announcement: ProductAnnouncementInput): Promise<ProductAnnouncementRecord> => {
    const res = await callAdminAnnouncementsApi<{ announcement: ProductAnnouncementRecord }>('POST', {
      action: 'save_draft',
      announcement,
    });
    return res.announcement;
  },

  deleteDraft: async (announcementId: string): Promise<void> => {
    await callAdminAnnouncementsApi('POST', {
      action: 'delete_draft',
      announcementId,
    });
  },

  publishAndSend: async (announcement: ProductAnnouncementInput): Promise<{
    announcement: ProductAnnouncementRecord;
    delivery: {
      acceptedCount: number;
      failedCount: number;
      skippedCount: number;
      providerConfigured: boolean;
      configError?: string;
    };
  }> => {
    return callAdminAnnouncementsApi('POST', {
      action: 'publish_and_send',
      announcement,
    });
  },

  retryFailedDeliveries: async (
    announcementId: string,
    deliveryIds?: string[]
  ): Promise<{
    retriedCount: number;
    acceptedCount: number;
    failedCount: number;
    providerConfigured: boolean;
    configError?: string;
  }> => {
    return callAdminAnnouncementsApi('POST', {
      action: 'retry_failed',
      announcementId,
      deliveryIds,
    });
  },

  // ---- User In-App Feed Operations (RLS-protected Supabase queries) ----

  getPublishedInAppAnnouncements: async (userId?: string): Promise<ProductAnnouncementRecord[]> => {
    const { data: announcements, error } = await supabase
      .from('product_announcements')
      .select('*')
      .eq('status', 'published')
      .eq('send_in_app', true)
      .order('published_at', { ascending: false })
      .limit(30);

    if (error) {
      throw error;
    }

    const list = (announcements || []) as ProductAnnouncementRecord[];
    if (!userId || list.length === 0) {
      return list.map((a) => ({ ...a, is_read: false }));
    }

    const { data: reads } = await supabase
      .from('product_announcement_reads')
      .select('announcement_id')
      .eq('user_id', userId)
      .in(
        'announcement_id',
        list.map((a) => a.id)
      );

    const readSet = new Set((reads || []).map((r: any) => r.announcement_id));
    return list.map((a) => ({
      ...a,
      is_read: readSet.has(a.id),
    }));
  },

  markAnnouncementAsRead: async (announcementId: string, userId: string): Promise<void> => {
    const { error } = await supabase
      .from('product_announcement_reads')
      .upsert(
        {
          announcement_id: announcementId,
          user_id: userId,
          read_at: new Date().toISOString(),
        },
        { onConflict: 'announcement_id,user_id' }
      );
    if (error) throw error;
  },

  markAllAnnouncementsAsRead: async (announcementIds: string[], userId: string): Promise<void> => {
    if (announcementIds.length === 0) return;
    const nowIso = new Date().toISOString();
    const rows = announcementIds.map((id) => ({
      announcement_id: id,
      user_id: userId,
      read_at: nowIso,
    }));
    const { error } = await supabase
      .from('product_announcement_reads')
      .upsert(rows, { onConflict: 'announcement_id,user_id' });
    if (error) throw error;
  },
};
