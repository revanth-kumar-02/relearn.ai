import { supabase } from '../../lib/supabase';

export const PRESENCE_ONLINE_THRESHOLD_MS = 5 * 60 * 1000; // 5 minutes
export const PRESENCE_HEARTBEAT_INTERVAL_MS = 45 * 1000; // 45 seconds

export function isUserOnline(
  lastActiveIso?: string | null,
  realtimeOnlineIds?: Set<string>,
  userId?: string
): boolean {
  if (userId && realtimeOnlineIds?.has(userId)) {
    return true;
  }
  if (!lastActiveIso) return false;
  const ts = new Date(lastActiveIso).getTime();
  if (!Number.isFinite(ts)) return false;
  return Date.now() - ts <= PRESENCE_ONLINE_THRESHOLD_MS;
}

export function formatLastSeen(iso?: string | null): string {
  if (!iso) return 'Offline';
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return 'Offline';
  const diffMins = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (diffMins < 1) return 'Last seen just now';
  if (diffMins < 60) return `Last seen ${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `Last seen ${diffHours} hour${diffHours === 1 ? '' : 's'} ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `Last seen ${diffDays} day${diffDays === 1 ? '' : 's'} ago`;
}

/**
 * Tracks the authenticated user's live presence on Supabase Realtime Presence
 * using a per-tab presence key so closing one tab does not mark other open tabs offline.
 */
export function trackRealtimePresence(userId: string, tabId: string): () => void {
  const channel = supabase.channel('relearn:presence', {
    config: { presence: { key: `${userId}:${tabId}` } },
  });

  channel.subscribe(async (status) => {
    if (import.meta.env.DEV) {
      console.debug('[Presence] Realtime channel status:', { userId, tabId, status });
    }
    if (status === 'SUBSCRIBED') {
      try {
        await channel.track({
          user_id: userId,
          tab_id: tabId,
          online_at: new Date().toISOString(),
        });
      } catch (err) {
        if (import.meta.env.DEV) {
          console.debug('[Presence] track() failed:', err);
        }
      }
    }
  });

  return () => {
    try {
      channel.untrack();
      supabase.removeChannel(channel);
    } catch {
      // Ignore cleanup errors
    }
  };
}

/**
 * Subscribes to live presence changes (Supabase Realtime Presence + users table updates).
 * Used by Admin Dashboard and Friend List without duplicate polling.
 */
export function subscribeToPresenceUpdates(callbacks: {
  onOnlineUsersChange: (onlineIds: Set<string>) => void;
  onUserTimestampUpdate?: (userId: string, lastActiveAt: string, lastSeen: string) => void;
}): () => void {
  const channel = supabase.channel(`relearn:presence-listener:${crypto.randomUUID()}`);

  channel
    .on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState<{ user_id?: string }>();
      const onlineIds = new Set<string>();
      for (const [key, presences] of Object.entries(state)) {
        const uidFromKey = key.split(':')[0];
        if (uidFromKey) onlineIds.add(uidFromKey);
        for (const p of presences || []) {
          if (p?.user_id) onlineIds.add(p.user_id);
        }
      }
      callbacks.onOnlineUsersChange(onlineIds);
    })
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'users' },
      (payload) => {
        const row = payload.new as { id?: string; last_active_at?: string; last_seen?: string } | undefined;
        if (row?.id && (row.last_active_at || row.last_seen)) {
          callbacks.onUserTimestampUpdate?.(
            row.id,
            row.last_active_at || row.last_seen || new Date().toISOString(),
            row.last_seen || row.last_active_at || new Date().toISOString()
          );
        }
      }
    )
    .subscribe((status) => {
      if (import.meta.env.DEV) {
        console.debug('[Presence] Listener subscription status:', status);
      }
    });

  return () => {
    try {
      supabase.removeChannel(channel);
    } catch {
      // Ignore cleanup errors
    }
  };
}
