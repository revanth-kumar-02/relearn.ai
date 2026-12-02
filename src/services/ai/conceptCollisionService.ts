/**
 * Concept Collision Service
 *
 * Generates cross-domain analytical challenges using diverse domain rotation,
 * user-scoped history deduplication, difficulty adaptation, and structured teaching answers.
 */

import { generateAI } from './pipeline';
import { sanitizeInput } from '../../utils/sanitize';
import { safeParseAIResponse } from '../../utils/aiUtils';
import {
  selectDiverseConceptPair,
  recordCollisionHistory,
  loadCollisionHistory,
  isQuestionTooSimilar,
} from './conceptCollisionHistory';

export type CollisionDifficulty = 'Beginner' | 'Intermediate' | 'Advanced';

export interface ConceptCollision {
  topicA: string;
  topicB: string;
  domainA?: string;
  domainB?: string;
  difficulty?: CollisionDifficulty;
  question: string;
  hint: string;
  sampleAnswer: string;
}

export interface GenerateCollisionOptions {
  userId?: string;
  difficulty?: CollisionDifficulty;
}

const QUESTION_STYLES = [
  'Design Challenge: Ask the learner to apply a principle from Concept A to solve a concrete problem in Concept B.',
  'Cause-and-Effect Reasoning: Ask how a specific failure mode or bottleneck in Concept A mirrors a consequence in Concept B.',
  'System Trade-off: Ask the learner to compare a key trade-off (e.g. speed vs accuracy, flexibility vs safety) shared by both concepts.',
  'Transfer of Knowledge: Ask how someone who understands Concept A can use that mental model to grasp Concept B faster, including where the analogy breaks down.',
  'Problem-Solving Scenario: Present a realistic scenario in Concept B and ask how a mechanism from Concept A would improve or diagnose it.',
  'Critical Comparison: Ask what underlying mechanism both concepts share and one crucial difference that separates them.',
] as const;

let styleSeq = 0;

function getDifficultyGuidance(difficulty: CollisionDifficulty): string {
  switch (difficulty) {
    case 'Beginner':
      return 'Target level: Beginner. Use plain, accessible language, everyday examples, and minimal jargon. Briefly define any technical term when first introduced.';
    case 'Advanced':
      return 'Target level: Advanced. Explore deeper mechanisms, edge cases, limitations, trade-offs, and critical analysis while remaining clear and precise.';
    default:
      return 'Target level: Intermediate. Balance practical applications with clear conceptual reasoning; explain technical terms when first introduced.';
  }
}

/**
 * Generate a cross-domain Concept Collision challenge.
 */
export const generateConceptCollision = async (
  userTopics: string[],
  language: string = 'English',
  options: GenerateCollisionOptions = {}
): Promise<ConceptCollision> => {
  const difficulty: CollisionDifficulty = options.difficulty || 'Intermediate';
  const { topicA, topicB, domainA, domainB } = selectDiverseConceptPair(
    userTopics,
    options.userId
  );

  const questionStyle = QUESTION_STYLES[styleSeq++ % QUESTION_STYLES.length];
  const difficultyGuidance = getDifficultyGuidance(difficulty);

  const systemPrompt = `You are a cross-domain educator who designs analytical learning challenges.
Response MUST be valid JSON with this exact structure:
{
  "topicA": "string",
  "topicB": "string",
  "question": "string",
  "hint": "string",
  "sampleAnswer": "string"
}`;

  const prompt = `Create a cross-domain "Concept Collision" challenge connecting:
Concept A (${domainA}): <topic_input>${sanitizeInput(topicA)}</topic_input>
Concept B (${domainB}): <topic_input>${sanitizeInput(topicB)}</topic_input>

${difficultyGuidance}
Question style: ${questionStyle}

Requirements:
1. "question": Thought-provoking, analytical, and specific to these two concepts. Do NOT use generic templates like "How is X similar to Y?". Require reasoning rather than a one-sentence definition.
2. "hint": Challenge-specific guidance pointing toward the exact shared mechanism or relationship between Concept A and Concept B without revealing the full answer. Never return a generic hint.
3. "sampleAnswer": Teach clearly using Markdown formatting (short paragraphs, **bold** key terms, bullet points or numbered steps where helpful). Include:
   - **Core Idea**: The central connection in plain language.
   - **How They Work**: Brief explanation of each concept.
   - **The Connection**: Where they intersect AND where the analogy has limits (do not claim two systems work identically).
   - **Practical Example**: A concrete, understandable example.
   - **Key Takeaway**: One memorable lesson.
4. Write everything in ${language}. Keep it accurate, clear, and free of unexplained jargon.`;

  const response = await generateAI({
    task: 'concept_collision',
    prompt,
    systemPrompt,
    options: {
      temperature: 0.75,
      responseFormat: 'json',
    },
  });

  if (!response?.text) {
    throw new Error('AI returned an empty response. Please try again.');
  }

  const parsed = safeParseAIResponse<Partial<ConceptCollision>>(response.text);
  const question = (parsed?.question || '').trim();
  const hint = (parsed?.hint || '').trim();
  const sampleAnswer = (parsed?.sampleAnswer || '').trim();

  if (question.length < 15 || hint.length < 10 || sampleAnswer.length < 30) {
    throw new Error('Generated challenge was incomplete. Please try again.');
  }

  const history = loadCollisionHistory(options.userId);
  if (isQuestionTooSimilar(question, history)) {
    console.warn('[ConceptCollision] Generated question was similar to recent history.');
  }

  const finalTopicA = (parsed?.topicA || topicA).trim();
  const finalTopicB = (parsed?.topicB || topicB).trim();

  recordCollisionHistory({
    conceptA: finalTopicA,
    conceptB: finalTopicB,
    domainA,
    domainB,
    question,
    userId: options.userId || 'anon',
  });

  return {
    topicA: finalTopicA,
    topicB: finalTopicB,
    domainA,
    domainB,
    difficulty,
    question,
    hint,
    sampleAnswer,
  };
};
