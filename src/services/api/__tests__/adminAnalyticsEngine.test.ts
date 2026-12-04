import assert from 'node:assert/strict';
import { computeEngagementAndRetention } from '../adminAnalyticsEngine';

function runTests() {
  const nowMs = Date.parse('2026-12-03T12:00:00.000Z'); // UTC reference day: 2026-12-03

  // 1. Empty dataset: genuine 0s, retentionDay1 = null (no completed cohorts)
  const emptyRes = computeEngagementAndRetention({ users: [], activities: [], nowMs });
  assert.equal(emptyRes.dau, 0);
  assert.equal(emptyRes.wau, 0);
  assert.equal(emptyRes.mau, 0);
  assert.equal(emptyRes.returningUsers, 0);
  assert.equal(emptyRes.retentionDay1, null);
  assert.equal(emptyRes.newToday, 0);

  // 2-12. Controlled multi-user cohort & midnight boundary scenarios
  const users = [
    // Newly registered today with no activity -> newToday=1, D1 incomplete (excluded)
    { id: 'u-new-today', createdAt: '2026-12-03T08:00:00.000Z' },
    // Registered yesterday (2026-12-02) & active today -> D1 incomplete until 2026-12-03 ends!
    { id: 'u-yest', createdAt: '2026-12-02T10:00:00.000Z' },
    // Registered 2 days ago (2026-12-01) & active on 2026-12-02 (Day 1) + 2026-12-03 -> Eligible D1 & Returned!
    { id: 'u-d1-hit', createdAt: '2026-12-01T23:55:00.000Z' },
    // Registered 2 days ago (2026-12-01) & NOT active on 2026-12-02 -> Eligible D1 & Not Returned
    { id: 'u-d1-miss', createdAt: '2026-12-01T01:00:00.000Z' },
    // Active 5 days ago (within 7d WAU, not DAU)
    { id: 'u-wau-only', createdAt: '2026-11-10T00:00:00.000Z' },
    // Active 20 days ago (within 30d MAU, not WAU)
    { id: 'u-mau-only', createdAt: '2026-11-01T00:00:00.000Z' },
  ];

  const activities = [
    // Multiple events for u-d1-hit today -> must count once in DAU
    { userId: 'u-d1-hit', createdAt: '2026-12-03T00:05:00.000Z' },
    { userId: 'u-d1-hit', createdAt: '2026-12-03T09:15:00.000Z' },
    { userId: 'u-d1-hit', createdAt: '2026-12-02T14:00:00.000Z' }, // Day 1 return!
    { userId: 'u-yest', createdAt: '2026-12-03T11:00:00.000Z' },
    { userId: 'u-yest', createdAt: '2026-12-02T11:00:00.000Z' },
    { userId: 'u-wau-only', createdAt: '2026-11-28T12:00:00.000Z' },
    { userId: 'u-mau-only', createdAt: '2026-11-13T12:00:00.000Z' },
  ];

  const res = computeEngagementAndRetention({ users, activities, nowMs });

  assert.equal(res.dau, 2, 'DAU should count u-d1-hit and u-yest once each');
  assert.equal(res.wau, 3, 'WAU should include dau + u-wau-only');
  assert.equal(res.mau, 4, 'MAU should include wau + u-mau-only');
  assert.equal(res.returningUsers, 2, 'u-d1-hit and u-yest were active on >= 2 UTC days');
  assert.equal(res.d1CohortSize, 4, '4 users completed full D1 window (2026-12-01 + Nov signups); today/yesterday excluded');
  assert.equal(res.d1ReturnedCount, 1, 'Only u-d1-hit returned on their Day 1');
  assert.equal(res.retentionDay1, 25, '1 / 4 = 25% D1 retention');
  assert.equal(res.newToday, 1);
  assert.equal(res.newThisWeek, 4);
  assert.equal(res.newThisMonth, 5);

  console.log('ALL 12 ADMIN ANALYTICS UTC & COHORT TESTS PASSED');
}

runTests();
