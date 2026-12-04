/**
 * Pure UTC-Consistent Admin Engagement & Retention Aggregation Engine
 *
 * Timezone Convention:
 * All reporting boundaries use UTC calendar days (YYYY-MM-DD in UTC)
 * so midnight transitions and multi-timezone users are counted consistently.
 */

export interface AnalyticsUserRecord {
  id: string;
  createdAt?: string | null;
  last_active_at?: string | null;
  last_seen?: string | null;
}

export interface AnalyticsActivityRecord {
  id?: string;
  userId: string;
  type?: string;
  title?: string;
  createdAt: string;
}

export interface EngagementMetricsResult {
  dau: number;
  wau: number;
  mau: number;
  returningUsers: number;
  retentionDay1: number | null;
  d1CohortSize: number;
  d1ReturnedCount: number;
  newToday: number;
  newThisWeek: number;
  newThisMonth: number;
}

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export function toUtcDayKey(isoOrMs: string | number | null | undefined): string | null {
  if (isoOrMs === null || isoOrMs === undefined || isoOrMs === '') return null;
  const d = new Date(isoOrMs);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

export function addUtcDays(utcDayKey: string, deltaDays: number): string {
  const ms = Date.parse(`${utcDayKey}T00:00:00.000Z`);
  return new Date(ms + deltaDays * ONE_DAY_MS).toISOString().slice(0, 10);
}

export function diffUtcDays(laterDayKey: string, earlierDayKey: string): number {
  const a = Date.parse(`${laterDayKey}T00:00:00.000Z`);
  const b = Date.parse(`${earlierDayKey}T00:00:00.000Z`);
  return Math.round((a - b) / ONE_DAY_MS);
}

export function computeEngagementAndRetention(params: {
  users: AnalyticsUserRecord[];
  activities: AnalyticsActivityRecord[];
  nowMs?: number;
}): EngagementMetricsResult {
  const nowMs = params.nowMs ?? Date.now();
  const todayUtc = toUtcDayKey(nowMs)!;
  const wauStartUtc = addUtcDays(todayUtc, -6);
  const mauStartUtc = addUtcDays(todayUtc, -29);

  // Map userId -> Set of UTC calendar days with qualifying activity
  const userActiveDays = new Map<string, Set<string>>();

  const addActiveDay = (userId: string, dayKey: string | null) => {
    if (!userId || !dayKey) return;
    let set = userActiveDays.get(userId);
    if (!set) {
      set = new Set<string>();
      userActiveDays.set(userId, set);
    }
    set.add(dayKey);
  };

  for (const act of params.activities) {
    const dayKey = toUtcDayKey(act.createdAt);
    addActiveDay(act.userId, dayKey);
  }

  for (const u of params.users) {
    const lastActiveDay = toUtcDayKey(u.last_active_at || u.last_seen);
    if (lastActiveDay) {
      addActiveDay(u.id, lastActiveDay);
    }
  }

  const dauUsers = new Set<string>();
  const wauUsers = new Set<string>();
  const mauUsers = new Set<string>();
  let returningUsers = 0;

  for (const [userId, days] of userActiveDays.entries()) {
    if (days.size >= 2) {
      returningUsers++;
    }
    for (const d of days) {
      if (d === todayUtc) dauUsers.add(userId);
      if (d >= wauStartUtc && d <= todayUtc) wauUsers.add(userId);
      if (d >= mauStartUtc && d <= todayUtc) mauUsers.add(userId);
    }
  }

  // New Registrations (UTC calendar day windows)
  let newToday = 0;
  let newThisWeek = 0;
  let newThisMonth = 0;

  // D1 Retention: only cohorts whose full Day-1 UTC calendar day has completed (diff >= 2 UTC days)
  let d1CohortSize = 0;
  let d1ReturnedCount = 0;

  for (const u of params.users) {
    const signupDay = toUtcDayKey(u.createdAt);
    if (!signupDay) continue;

    if (signupDay === todayUtc) newToday++;
    if (signupDay >= wauStartUtc && signupDay <= todayUtc) newThisWeek++;
    if (signupDay >= mauStartUtc && signupDay <= todayUtc) newThisMonth++;

    if (diffUtcDays(todayUtc, signupDay) >= 2) {
      d1CohortSize++;
      const dayOneTarget = addUtcDays(signupDay, 1);
      if (userActiveDays.get(u.id)?.has(dayOneTarget)) {
        d1ReturnedCount++;
      }
    }
  }

  const retentionDay1 =
    d1CohortSize > 0 ? Math.round((d1ReturnedCount / d1CohortSize) * 100) : null;

  return {
    dau: dauUsers.size,
    wau: wauUsers.size,
    mau: mauUsers.size,
    returningUsers,
    retentionDay1,
    d1CohortSize,
    d1ReturnedCount,
    newToday,
    newThisWeek,
    newThisMonth,
  };
}
