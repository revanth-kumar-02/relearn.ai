import assert from 'node:assert/strict';
import {
  KNOWLEDGE_DOMAINS,
  buildPairKey,
  normalizeConcept,
  tokenSimilarity,
  selectDiverseConceptPair,
  recordCollisionHistory,
  loadCollisionHistory,
  clearCollisionHistory,
  isQuestionTooSimilar,
} from '../conceptCollisionHistory';

function runTests() {
  // 1. Domain coverage >= 23 domains
  assert.ok(KNOWLEDGE_DOMAINS.length >= 23, `Expected >= 23 domains, got ${KNOWLEDGE_DOMAINS.length}`);

  // 2. Normalization & reversed pair deduplication
  assert.equal(normalizeConcept('Day 1: REST APIs'), normalizeConcept('REST API'));
  assert.equal(
    buildPairKey('Neural Networks', 'Natural Selection'),
    buildPairKey('Natural Selection', 'Neural Networks'),
    'Reversed pairs must produce identical canonical pairKey'
  );

  // 3. Token similarity & question similarity guard
  assert.ok(tokenSimilarity('REST APIs', 'REST API Design') > 0.5);
  assert.equal(
    isQuestionTooSimilar('How does caching mirror human working memory in retrieval?', [
      {
        conceptA: 'Caching',
        conceptB: 'Working Memory',
        normA: 'caching',
        normB: 'memory working',
        pairKey: 'caching::memory working',
        domainA: 'Computer Science',
        domainB: 'Psychology',
        question: 'How does caching mirror human working memory during retrieval?',
        timestamp: Date.now(),
        userId: 'u1',
      },
    ]),
    true
  );

  // 4. 30 consecutive challenges for a fresh user: zero exact or reversed pair repeats, broad domain diversity
  const userId = 'test-user-30';
  clearCollisionHistory(userId);
  const seenPairs = new Set<string>();
  const seenDomains = new Set<string>();
  const samplePairs: Array<{ topicA: string; topicB: string; domainA: string; domainB: string }> = [];

  for (let i = 0; i < 30; i++) {
    const pair = selectDiverseConceptPair(['REST APIs', 'State Machines'], userId);
    const pk = buildPairKey(pair.topicA, pair.topicB);

    assert.equal(seenPairs.has(pk), false, `Duplicate or reversed pair at step ${i + 1}: ${pair.topicA} x ${pair.topicB}`);
    assert.notEqual(pair.domainA, pair.domainB, `Pair ${i + 1} must cross distinct domains`);

    seenPairs.add(pk);
    seenDomains.add(pair.domainA);
    seenDomains.add(pair.domainB);
    samplePairs.push(pair);

    recordCollisionHistory({
      conceptA: pair.topicA,
      conceptB: pair.topicB,
      domainA: pair.domainA,
      domainB: pair.domainB,
      question: `Challenge ${i + 1}: Connect ${pair.topicA} with ${pair.topicB}`,
      userId,
    });
  }

  assert.equal(seenPairs.size, 30, 'All 30 consecutive pairs must be unique');
  assert.ok(seenDomains.size >= 14, `Expected broad domain coverage (>= 14 domains), got ${seenDomains.size}`);

  // 5. User-scoped isolation: fresh user has empty history
  clearCollisionHistory('fresh-user-2');
  assert.equal(loadCollisionHistory('fresh-user-2').length, 0);
  assert.equal(loadCollisionHistory(userId).length, 30);

  console.log('ALL CONCEPT COLLISION 30-CHALLENGE DIVERSITY & DEDUP TESTS PASSED');
  console.log(`Unique pairs: ${seenPairs.size}/30 | Unique domains covered: ${seenDomains.size}/${KNOWLEDGE_DOMAINS.length}`);
  console.log('Sample 5 pairs:', JSON.stringify(samplePairs.slice(0, 5)));
}

runTests();
