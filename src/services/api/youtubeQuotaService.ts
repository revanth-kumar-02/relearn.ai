import { supabase } from '../../lib/supabase';

export const YOUTUBE_DAILY_QUOTA_LIMIT = 1000;
export const YOUTUBE_APP_QUOTA_BUDGET = 700;
export const YOUTUBE_SAFETY_RESERVE = YOUTUBE_DAILY_QUOTA_LIMIT - YOUTUBE_APP_QUOTA_BUDGET;

export const YOUTUBE_ENDPOINT_COSTS = {
  'search.list': 100,
  'videos.list': 1,
} as const;

export type YouTubeEndpointCostKey = keyof typeof YOUTUBE_ENDPOINT_COSTS;

export interface QuotaCheckResult {
  allowed: boolean;
  estimatedUnits: number;
  remainingBudget: number;
  source: 'supabase' | 'memory';
}

export interface YouTubeQuotaStats {
  usageDate: string;
  dailyLimit: number;
  appBudget: number;
  safetyReserve: number;
  estimatedUnits: number;
  remainingBudget: number;
  searchCalls: number;
  videoDetailCalls: number;
  cacheHits: number;
  cacheMisses: number;
  blockedRequests: number;
  quotaErrors: number;
  lastError: string | null;
  updatedAt: string | null;
  isEstimate: boolean;
}

// In-memory fallback only when Supabase session/RPC is unavailable (never authoritative)
let memDate = new Date().toISOString().slice(0, 10);
let memUnits = 0;

function resetMemoryIfNewDay() {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== memDate) {
    memDate = today;
    memUnits = 0;
  }
}

export async function checkAndConsumeYouTubeQuota(
  endpoint: YouTubeEndpointCostKey,
  budget: number = YOUTUBE_APP_QUOTA_BUDGET
): Promise<QuotaCheckResult> {
  const cost = YOUTUBE_ENDPOINT_COSTS[endpoint];

  try {
    const { data, error } = await supabase.rpc('check_and_consume_youtube_quota', {
      p_endpoint: endpoint,
      p_cost: cost,
      p_budget: budget,
    });
    if (!error && data && typeof data.allowed === 'boolean') {
      return {
        allowed: data.allowed,
        estimatedUnits: Number(data.estimated_units ?? 0),
        remainingBudget: Number(data.remaining_budget ?? Math.max(0, budget - Number(data.estimated_units ?? 0))),
        source: 'supabase',
      };
    }
  } catch {
    // Fall through to in-memory guard if offline
  }

  resetMemoryIfNewDay();
  if (memUnits + cost > budget) {
    return {
      allowed: false,
      estimatedUnits: memUnits,
      remainingBudget: Math.max(0, budget - memUnits),
      source: 'memory',
    };
  }
  memUnits += cost;
  return {
    allowed: true,
    estimatedUnits: memUnits,
    remainingBudget: Math.max(0, budget - memUnits),
    source: 'memory',
  };
}

export async function recordYouTubeQuotaEvent(
  event: 'cache_hit' | 'cache_miss' | 'quota_error',
  detail?: string
): Promise<void> {
  try {
    await supabase.rpc('record_youtube_quota_event', {
      p_event: event,
      p_detail: detail ? detail.slice(0, 300) : null,
    });
  } catch {
    // Non-blocking telemetry
  }
}

export async function getAdminYouTubeQuotaStats(): Promise<YouTubeQuotaStats> {
  const { data, error } = await supabase.rpc('get_youtube_quota_stats', {
    p_daily_limit: YOUTUBE_DAILY_QUOTA_LIMIT,
    p_app_budget: YOUTUBE_APP_QUOTA_BUDGET,
  });

  if (error || !data) {
    throw new Error(error?.message || 'Failed to load YouTube quota metrics');
  }

  return {
    usageDate: String(data.usageDate || new Date().toISOString().slice(0, 10)),
    dailyLimit: Number(data.dailyLimit ?? YOUTUBE_DAILY_QUOTA_LIMIT),
    appBudget: Number(data.appBudget ?? YOUTUBE_APP_QUOTA_BUDGET),
    safetyReserve: Number(data.safetyReserve ?? YOUTUBE_SAFETY_RESERVE),
    estimatedUnits: Number(data.estimatedUnits ?? 0),
    remainingBudget: Number(data.remainingBudget ?? YOUTUBE_APP_QUOTA_BUDGET),
    searchCalls: Number(data.searchCalls ?? 0),
    videoDetailCalls: Number(data.videoDetailCalls ?? 0),
    cacheHits: Number(data.cacheHits ?? 0),
    cacheMisses: Number(data.cacheMisses ?? 0),
    blockedRequests: Number(data.blockedRequests ?? 0),
    quotaErrors: Number(data.quotaErrors ?? 0),
    lastError: data.lastError || null,
    updatedAt: data.updatedAt || null,
    isEstimate: true,
  };
}
