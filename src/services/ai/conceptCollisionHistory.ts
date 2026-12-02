/**
 * Concept Collision Diversity & History Engine
 *
 * Manages 23+ knowledge domains, normalized concept/pair deduplication,
 * token-level semantic similarity checks, domain rotation, and user-scoped history.
 */

export interface DomainEntry {
  domain: string;
  concepts: string[];
}

export const KNOWLEDGE_DOMAINS: DomainEntry[] = [
  { domain: 'Computer Science', concepts: ['Database Indexing', 'Caching', 'Recursion', 'State Machines', 'Garbage Collection', 'Hash Tables'] },
  { domain: 'Software Engineering', concepts: ['Dependency Injection', 'Circuit Breaker Pattern', 'Event-Driven Architecture', 'Version Control', 'Load Balancing'] },
  { domain: 'Artificial Intelligence', concepts: ['Neural Networks', 'Reinforcement Learning', 'Attention Mechanisms', 'Gradient Descent', 'Decision Trees'] },
  { domain: 'Mathematics', concepts: ['Game Theory', 'Probability Distributions', 'Graph Theory', 'Linear Transformations', 'Fractals'] },
  { domain: 'Physics', concepts: ['Thermodynamics', 'Resonance', 'Wave Interference', 'Entropy', 'Conservation of Momentum'] },
  { domain: 'Chemistry', concepts: ['Catalysis', 'Chemical Equilibrium', 'Molecular Bonding', 'Phase Transitions', 'Electrochemistry'] },
  { domain: 'Biology', concepts: ['Natural Selection', 'Ecosystem Food Webs', 'Immune Memory', 'Cellular Respiration', 'Symbiosis'] },
  { domain: 'Psychology', concepts: ['Cognitive Load', 'Operant Conditioning', 'Confirmation Bias', 'Working Memory', 'Flow State'] },
  { domain: 'Economics', concepts: ['Supply and Demand', 'Opportunity Cost', 'Network Effects', 'Incentive Design', 'Tragedy of the Commons'] },
  { domain: 'Business', concepts: ['Value Proposition', 'Feedback Loops', 'Bottleneck Management', 'Brand Positioning', 'Risk Diversification'] },
  { domain: 'Design', concepts: ['Visual Hierarchy', 'Typography', 'Affordance', 'Design Systems', 'Negative Space'] },
  { domain: 'Art', concepts: ['Color Theory', 'Perspective Drawing', 'Chiaroscuro', 'Composition Balance', 'Printmaking'] },
  { domain: 'Music', concepts: ['Counterpoint', 'Rhythm and Syncopation', 'Harmonic Tension', 'Improvisation', 'Acoustics'] },
  { domain: 'Film', concepts: ['Montage Editing', 'Storyboarding', 'Lighting Mood', 'Sound Design', 'Pacing'] },
  { domain: 'History', concepts: ['Printing Press Revolution', 'Silk Road Trade', 'checks and Balances', 'Industrialization', 'Ancient Secret Writing'] },
  { domain: 'Geography', concepts: ['Watershed Basins', 'Urban Zoning', 'Plate Tectonics', 'Microclimates', 'Cartography'] },
  { domain: 'Environmental Science', concepts: ['Carbon Cycle', 'Watershed Restoration', 'Renewable Grids', 'Biodiversity Resilience', 'Soil Regeneration'] },
  { domain: 'Medicine', concepts: ['Triage Prioritization', 'Antibiotic Resistance', 'Homeostasis', 'Diagnostic Differential', 'Preventive Screening'] },
  { domain: 'Engineering', concepts: ['Bridge Load Distribution', 'PID Control Loops', 'Redundancy Systems', 'Thermal Dissipation', 'Aerodynamic Drag'] },
  { domain: 'Communication', concepts: ['Active Listening', 'Rhetorical Framing', 'Signal-to-Noise Ratio', 'Nonverbal Cues', 'Storytelling Arcs'] },
  { domain: 'Philosophy', concepts: ['Occam’s Razor', 'Socratic Questioning', 'Epistemic Humility', 'First Principles Thinking', 'Ethical Trade-offs'] },
  { domain: 'Cybersecurity', concepts: ['Zero-Trust Architecture', 'Public-Key Cryptography', 'Defense in Depth', 'Threat Modeling', 'Least Privilege'] },
  { domain: 'Data Science', concepts: ['A/B Testing', 'Signal Filtering', 'Overfitting vs Generalization', 'Clustering', 'Anomaly Detection'] },
];

export interface CollisionHistoryEntry {
  conceptA: string;
  conceptB: string;
  normA: string;
  normB: string;
  pairKey: string;
  domainA: string;
  domainB: string;
  question: string;
  timestamp: number;
  userId: string;
}

const STOPWORDS = new Set([
  'the', 'a', 'an', 'of', 'in', 'on', 'for', 'to', 'and', 'or', 'with', 'vs', 'how', 'what', 'why', 'is', 'are', 'can', 'be',
]);

const MAX_HISTORY = 50;
const memoryHistoryFallback = new Map<string, CollisionHistoryEntry[]>();

export function normalizeConcept(text: string): string {
  const cleaned = text
    .replace(/^(day|week)\s*\d+[:\s-]*/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !STOPWORDS.has(w))
    .map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));
  return Array.from(new Set(cleaned)).sort().join(' ');
}

export function buildPairKey(conceptA: string, conceptB: string): string {
  const a = normalizeConcept(conceptA);
  const b = normalizeConcept(conceptB);
  return [a, b].sort().join('::');
}

export function tokenSimilarity(textA: string, textB: string): number {
  const tokA = new Set(normalizeConcept(textA).split(' ').filter(Boolean));
  const tokB = new Set(normalizeConcept(textB).split(' ').filter(Boolean));
  if (tokA.size === 0 || tokB.size === 0) return 0;
  let intersection = 0;
  for (const t of tokA) {
    if (tokB.has(t)) intersection++;
  }
  const union = new Set([...tokA, ...tokB]).size;
  return union === 0 ? 0 : intersection / union;
}

function getStorageKey(userId?: string): string {
  return `relearn_cc_history_v1:${userId || 'anon'}`;
}

export function loadCollisionHistory(userId?: string): CollisionHistoryEntry[] {
  const key = getStorageKey(userId);
  if (typeof window === 'undefined') {
    return memoryHistoryFallback.get(key) || [];
  }
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function recordCollisionHistory(
  entry: Omit<CollisionHistoryEntry, 'normA' | 'normB' | 'pairKey' | 'timestamp'>,
): void {
  const key = getStorageKey(entry.userId);
  const fullEntry: CollisionHistoryEntry = {
    ...entry,
    normA: normalizeConcept(entry.conceptA),
    normB: normalizeConcept(entry.conceptB),
    pairKey: buildPairKey(entry.conceptA, entry.conceptB),
    timestamp: Date.now(),
  };

  const existing = loadCollisionHistory(entry.userId);
  const next = [fullEntry, ...existing].slice(0, MAX_HISTORY);

  if (typeof window === 'undefined') {
    memoryHistoryFallback.set(key, next);
    return;
  }
  try {
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearCollisionHistory(userId?: string): void {
  const key = getStorageKey(userId);
  memoryHistoryFallback.delete(key);
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignore
    }
  }
}

export function isQuestionTooSimilar(question: string, history: CollisionHistoryEntry[]): boolean {
  const recent = history.slice(0, 15);
  return recent.some((h) => tokenSimilarity(question, h.question) >= 0.72);
}

/**
 * Selects two distinct, cross-domain concepts while actively avoiding recent pairs,
 * recent concepts, reversed pairs, and recently overused domains.
 */
export function selectDiverseConceptPair(
  userTopics: string[],
  userId?: string
): { topicA: string; topicB: string; domainA: string; domainB: string } {
  const history = loadCollisionHistory(userId);
  const recentPairs = new Set(history.slice(0, 30).map((h) => h.pairKey));
  const recentConcepts = new Set(
    history.slice(0, 12).flatMap((h) => [h.normA, h.normB])
  );
  const recentDomains = new Set(
    history.slice(0, 4).flatMap((h) => [h.domainA, h.domainB])
  );

  // Clean user topics (strip "Day N:" prefixes)
  const cleanUserTopics = Array.from(
    new Set(
      userTopics
        .map((t) => t.replace(/^(day|week)\s*\d+[:\s-]*/i, '').trim())
        .filter((t) => t.length >= 3)
    )
  );

  // Build candidate pool from all 23 knowledge domains
  const domainCandidates = KNOWLEDGE_DOMAINS.flatMap((d) =>
    d.concepts.map((c) => ({ concept: c, domain: d.domain }))
  );

  // Filter out recently used domains first; fall back to all domains if needed
  const freshDomainCandidates = domainCandidates.filter((c) => !recentDomains.has(c.domain));
  const poolA = freshDomainCandidates.length >= 6 ? freshDomainCandidates : domainCandidates;

  // Pick Concept A: prefer a fresh user topic not recently used, otherwise from poolA
  let chosenA: { concept: string; domain: string } | null = null;
  const freshUserTopics = cleanUserTopics.filter(
    (t) => !recentConcepts.has(normalizeConcept(t))
  );
  if (freshUserTopics.length > 0 && Math.random() < 0.45) {
    const picked = freshUserTopics[Math.floor(Math.random() * freshUserTopics.length)];
    chosenA = { concept: picked, domain: 'Learner Study Topic' };
  } else {
    const freshA = poolA.filter((c) => !recentConcepts.has(normalizeConcept(c.concept)));
    const sourceA = freshA.length > 0 ? freshA : poolA;
    chosenA = sourceA[Math.floor(Math.random() * sourceA.length)];
  }

  // Pick Concept B from a DIFFERENT domain, not in recentPairs, not semantically similar to A
  const candidatesB = domainCandidates.filter((c) => {
    if (c.domain === chosenA!.domain) return false;
    if (tokenSimilarity(c.concept, chosenA!.concept) >= 0.4) return false;
    const pk = buildPairKey(chosenA!.concept, c.concept);
    if (recentPairs.has(pk)) return false;
    return true;
  });

  const nonRecentDomainB = candidatesB.filter(
    (c) => !recentDomains.has(c.domain) && !recentConcepts.has(normalizeConcept(c.concept))
  );
  const nonRecentConceptB = candidatesB.filter(
    (c) => !recentConcepts.has(normalizeConcept(c.concept))
  );

  const poolB =
    nonRecentDomainB.length > 0
      ? nonRecentDomainB
      : nonRecentConceptB.length > 0
      ? nonRecentConceptB
      : candidatesB.length > 0
      ? candidatesB
      : domainCandidates.filter((c) => c.domain !== chosenA!.domain);

  const chosenB = poolB[Math.floor(Math.random() * poolB.length)];

  return {
    topicA: chosenA.concept,
    topicB: chosenB.concept,
    domainA: chosenA.domain,
    domainB: chosenB.domain,
  };
}
