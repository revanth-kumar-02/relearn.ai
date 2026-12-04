import assert from 'node:assert/strict';
import { aggregateTokenUsageRows, RawTokenUsageRow } from '../tokenUsageService';

function runTests() {
  const nowMs = Date.parse('2026-12-03T10:00:00.000Z');

  // 1. Empty history
  const empty = aggregateTokenUsageRows([], 1_000_000, nowMs);
  assert.equal(empty.verifiedTotalTokens, 0);
  assert.equal(empty.totalRequests, 0);
  assert.equal(empty.trackingStartedAt, null);

  // 2. Mixed verified, estimated, failed, and duplicate request_id rows
  const rows: RawTokenUsageRow[] = [
    {
      request_id: 'req-1',
      feature: 'chatbot',
      provider: 'groq',
      model: 'openai/gpt-oss-120b',
      input_tokens: 120,
      output_tokens: 80,
      total_tokens: 200,
      measurement_type: 'actual',
      status: 'success',
      created_at: '2026-12-03T09:00:00.000Z',
    },
    // Duplicate request_id must be deduplicated
    {
      request_id: 'req-1',
      feature: 'chatbot',
      provider: 'groq',
      model: 'openai/gpt-oss-120b',
      input_tokens: 120,
      output_tokens: 80,
      total_tokens: 200,
      measurement_type: 'actual',
      status: 'success',
      created_at: '2026-12-03T09:00:00.000Z',
    },
    {
      request_id: 'req-2',
      feature: 'learning_plan',
      provider: 'groq',
      model: 'openai/gpt-oss-120b',
      input_tokens: 400,
      output_tokens: 600,
      total_tokens: 1000,
      measurement_type: 'actual',
      status: 'success',
      created_at: '2026-11-30T10:00:00.000Z',
    },
    // Estimated tokens kept separate from verified
    {
      request_id: 'req-3',
      feature: 'flashcards',
      provider: 'groq',
      model: 'llama-3.3-70b-versatile',
      input_tokens: 50,
      output_tokens: 50,
      total_tokens: 100,
      measurement_type: 'estimated',
      status: 'success',
      created_at: '2026-12-03T08:00:00.000Z',
    },
    // Failed request counted in failedRequests, 0 verified tokens
    {
      request_id: 'req-4',
      feature: 'quizzes',
      provider: 'groq',
      model: 'openai/gpt-oss-120b',
      input_tokens: 0,
      output_tokens: 0,
      total_tokens: 0,
      measurement_type: 'unavailable',
      status: 'failed',
      created_at: '2026-12-03T07:00:00.000Z',
    },
  ];

  const res = aggregateTokenUsageRows(rows, 1_000_000, nowMs);
  assert.equal(res.totalRequests, 4, 'Duplicate req-1 must be counted once');
  assert.equal(res.failedRequests, 1);
  assert.equal(res.verifiedInputTokens, 520);
  assert.equal(res.verifiedOutputTokens, 680);
  assert.equal(res.verifiedTotalTokens, 1200);
  assert.equal(res.estimatedTotalTokens, 100, 'Estimated tokens must stay separate');
  assert.equal(res.byTime.today, 200);
  assert.equal(res.byTime.last7d, 1200);
  assert.equal(res.byFeature[0].feature, 'learning_plan');

  console.log('ALL AI TOKEN ACCOUNTING TESTS PASSED');
}

runTests();
