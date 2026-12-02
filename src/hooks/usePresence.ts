import { useEffect, useRef } from 'react';
import { adminService } from '../services/api/adminService';
import {
  PRESENCE_HEARTBEAT_INTERVAL_MS,
  trackRealtimePresence,
} from '../services/api/presenceService';

/**
 * Maintains the authenticated user's live presence:
 * - Updates last_active_at / last_seen UTC timestamps in Supabase on a 45s heartbeat
 * - Tracks per-tab presence via Supabase Realtime Presence (multi-tab safe)
 * - Recovers automatically on tab focus, visibility, and network reconnection
 */
export const usePresence = (userId?: string, _pathname?: string) => {
  const presenceInterval = useRef<ReturnType<typeof setInterval> | null>(null);
  const tabIdRef = useRef<string>(
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2)
  );

  useEffect(() => {
    if (!userId) return;

    const tabId = tabIdRef.current;

    const sendHeartbeat = (reason: string) => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      if (import.meta.env.DEV) {
        console.debug('[Presence] Heartbeat:', {
          userId,
          tabId,
          reason,
          timestamp: new Date().toISOString(),
        });
      }
      adminService.updatePresence(userId);
    };

    // Initial heartbeat + Realtime Presence tracking
    sendHeartbeat('init');
    const stopRealtime = trackRealtimePresence(userId, tabId);

    presenceInterval.current = setInterval(() => {
      if (document.visibilityState === 'visible') {
        sendHeartbeat('interval');
      }
    }, PRESENCE_HEARTBEAT_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        sendHeartbeat('visibility');
      }
    };

    const handleFocus = () => sendHeartbeat('focus');
    const handleOnline = () => sendHeartbeat('network_online');

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);

    return () => {
      if (presenceInterval.current) clearInterval(presenceInterval.current);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
      stopRealtime();
    };
  }, [userId]);
};
