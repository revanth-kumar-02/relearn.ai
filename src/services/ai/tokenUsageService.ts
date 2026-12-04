import { supabase } from '../../lib/supabase';

export type TokenMeasurementType = 'actual' | 'estimated' | 'unavailable';

export interface TokenUsageRecordInput {
  requestId: string;
  feature: string;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  cachedTokens?: number;
  measurementType: TokenMeasurementType;
  status: 'success' | 'failed';
  errorMessage?: string;
}

export interface TokenBreakdownFeature {
  feature: string;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  requests: number;
  failed: number;
}

export interface TokenBreakdownModel {
  model: string;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  requests: number;
}

export interface TokenBreakdownProvider {
  provider: string;
  total_tokens: number;
  requests: number;
  failed: number;
}

export interface AdminTokenAnalytics {
  verifiedInputTokens: number;
  verifiedOutputTokens: number;
  verifiedTotalTokens: number;
  estimatedTotalTokens: number;
  configuredLimit: number;
  totalRequests: number;
  failedRequests: number;
  trackingStartedAt: string | null;
  byTime: {
    today: number;
    last7d: number;
    last30d: number;
    allTime: number;
  };
  byFeature: TokenBreakdownFeature[];
  byModel: TokenBreakdownModel[];
  byProvider: TokenBreakdownProvider[];
}

export interface RawTokenUsageRow {
  request_id: string;
  feature: string;
  provider: string;
  model: string;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  measurement_type: TokenMeasurementType;
  status: 'success' | 'failed';
  created_at: string;
}

/**
 * Records AI token usage idempotently via Supabase RPC (deduplicated by requestId).
 */
export async function recordAITokenUsage(input: TokenUsageRecordInput): Promise<void> {
  try {
    const { error } = await supabase.rpc('record_ai_token_usage', {
      p_request_id: input.requestId,
      p_feature: input.feature,
      p_provider: input.provider,
      p_model: input.model,
      p_input_tokens: Math.max(0, Math.round(input.inputTokens || 0)),
      p_output_tokens: Math.max(0, Math.round(input.outputTokens || 0)),
      p_total_tokens: Math.max(0, Math.round(input.totalTokens || 0)),
      p_cached_tokens: Math.max(0, Math.round(input.cachedTokens || 0)),
      p_measurement_type: input.measurementType,
      p_status: input.status,
      p_error_message: input.errorMessage ? input.errorMessage.slice(0, 300) : null,
    });
    if (error && import.meta.env.DEV) {
      console.debug('[TokenUsage] record_ai_token_usage warning:', error.message);
    }
  } catch {
    // Non-blocking telemetry
  }
}

/**
 * Pure aggregation helper for raw ai_token_usage rows (used in fallback & unit tests).
 */
export function aggregateTokenUsageRows(
  rows: RawTokenUsageRow[],
  configuredLimit = 1_000_000,
  nowMs = Date.now()
): AdminTokenAnalytics {
  const seenRequests = new Set<string>();
  const todayUtc = new Date(nowMs).toISOString().slice(0, 10);
  const d7Utc = new Date(nowMs - 6 * 86400000).toISOString().slice(0, 10);
  const d30Utc = new Date(nowMs - 29 * 86400000).toISOString().slice(0, 10);

  let verifiedInputTokens = 0;
  let verifiedOutputTokens = 0;
  let verifiedTotalTokens = 0;
  let estimatedTotalTokens = 0;
  let totalRequests = 0;
  let failedRequests = 0;
  let trackingStartedAt: string | null = null;
  let today = 0;
  let last7d = 0;
  let last30d = 0;

  const featureMap = new Map<string, TokenBreakdownFeature>();
  const modelMap = new Map<string, TokenBreakdownModel>();
  const providerMap = new Map<string, TokenBreakdownProvider>();

  for (const r of rows) {
    if (r.request_id) {
      if (seenRequests.has(r.request_id)) continue;
      seenRequests.add(r.request_id);
    }

    totalRequests++;
    if (r.status === 'failed') failedRequests++;

    if (!trackingStartedAt || r.created_at < trackingStartedAt) {
      trackingStartedAt = r.created_at;
    }

    const isVerified = r.measurement_type === 'actual' && r.status === 'success';
    const isEstimated = r.measurement_type === 'estimated' && r.status === 'success';

    if (isVerified) {
      verifiedInputTokens += r.input_tokens || 0;
      verifiedOutputTokens += r.output_tokens || 0;
      verifiedTotalTokens += r.total_tokens || 0;

      const day = r.created_at.slice(0, 10);
      if (day === todayUtc) today += r.total_tokens || 0;
      if (day >= d7Utc) last7d += r.total_tokens || 0;
      if (day >= d30Utc) last30d += r.total_tokens || 0;
    } else if (isEstimated) {
      estimatedTotalTokens += r.total_tokens || 0;
    }

    const f = featureMap.get(r.feature) || {
      feature: r.feature,
      input_tokens: 0,
      output_tokens: 0,
      total_tokens: 0,
      requests: 0,
      failed: 0,
    };
    f.requests++;
    if (r.status === 'failed') f.failed++;
    if (isVerified) {
      f.input_tokens += r.input_tokens || 0;
      f.output_tokens += r.output_tokens || 0;
      f.total_tokens += r.total_tokens || 0;
    }
    featureMap.set(r.feature, f);

    const m = modelMap.get(r.model) || {
      model: r.model,
      input_tokens: 0,
      output_tokens: 0,
      total_tokens: 0,
      requests: 0,
    };
    m.requests++;
    if (isVerified) {
      m.input_tokens += r.input_tokens || 0;
      m.output_tokens += r.output_tokens || 0;
      m.total_tokens += r.total_tokens || 0;
    }
    modelMap.set(r.model, m);

    const p = providerMap.get(r.provider) || {
      provider: r.provider,
      total_tokens: 0,
      requests: 0,
      failed: 0,
    };
    p.requests++;
    if (r.status === 'failed') p.failed++;
    if (isVerified) {
      p.total_tokens += r.total_tokens || 0;
    }
    providerMap.set(r.provider, p);
  }

  return {
    verifiedInputTokens,
    verifiedOutputTokens,
    verifiedTotalTokens,
    estimatedTotalTokens,
    configuredLimit: Math.max(1, configuredLimit),
    totalRequests,
    failedRequests,
    trackingStartedAt,
    byTime: {
      today,
      last7d,
      last30d,
      allTime: verifiedTotalTokens,
    },
    byFeature: Array.from(featureMap.values()).sort((a, b) => b.total_tokens - a.total_tokens),
    byModel: Array.from(modelMap.values()).sort((a, b) => b.total_tokens - a.total_tokens),
    byProvider: Array.from(providerMap.values()).sort((a, b) => b.total_tokens - a.total_tokens),
  };
}

export async function getAdminTokenAnalytics(configuredLimit = 1_000_000): Promise<AdminTokenAnalytics> {
  const { data, error } = await supabase.rpc('get_admin_token_analytics', {
    p_limit: configuredLimit,
  });
  if (!error && data) {
    return data as AdminTokenAnalytics;
  }

  // Fallback: direct RLS-protected query on ai_token_usage
  const { data: rows, error: tableErr } = await supabase
    .from('ai_token_usage')
    .select('request_id, feature, provider, model, input_tokens, output_tokens, total_tokens, measurement_type, status, created_at')
    .order('created_at', { ascending: false })
    .limit(5000);

  if (tableErr) {
    throw new Error(`Token analytics unavailable: ${tableErr.message}`);
  }

  return aggregateTokenUsageRows((rows || []) as RawTokenUsageRow[], configuredLimit);
}
