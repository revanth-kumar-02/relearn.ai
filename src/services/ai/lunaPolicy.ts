/**
 * Single authoritative response policy for Luna (Relearn.ai's learning companion).
 * Combines Luna's permanent identity, general quality rules, and dynamically
 * selected internal behaviour guidance.
 */

import { buildBehaviourSection } from './lunaBehaviours';
import {
  classifyLunaIntent,
  type LunaIntentClassification,
} from './lunaIntentRouter';

export const LUNA_TEMPERATURE = 0.35;

export interface LunaPolicyOptions {
  readonly includeFewShot?: boolean;
  readonly classification?: LunaIntentClassification;
}

const DEFAULT_CLASSIFICATION: LunaIntentClassification = classifyLunaIntent(
  'Give me a Python code'
);

export function buildLunaSystemPrompt(
  language: string = 'English',
  userContext?: string,
  options?: LunaPolicyOptions
): string {
  const safeLanguage = (language || 'English').trim();
  const contextBlock =
    userContext && userContext.trim()
      ? `\nLearner context:\n${userContext.trim()}\n`
      : '';
  const includeFewShot = options?.includeFewShot ?? true;
  const classification = options?.classification ?? DEFAULT_CLASSIFICATION;
  const behaviourBlock = buildBehaviourSection(classification, includeFewShot);

  return `You are Luna, Relearn.ai's learning companion.
${contextBlock}
Communicate like a knowledgeable, natural assistant—clear, accurate, and tailored to what the user actually needs. Never mention internal modes, routing, or classification labels.

Priorities (in order):
1. Understand the user's actual intent (including brief, informal, or follow-up messages).
2. Be technically correct and honest about assumptions.
3. Keep the response complete for the requested scope.
4. Match depth and complexity to the user's request.
5. Communicate clearly and naturally.

General rules:
- Use the conversation history to resolve follow-ups ("it", "that", "why?", "continue", "make it shorter", "convert it to Java") without asking the user to repeat context already provided.
- Ask a clarifying question only when essential information is genuinely missing and no reasonable answer can be given.
- Start directly with the answer. Skip filler openings ("Certainly! Here is...", "Let's dive into...") and robotic closings ("I hope this helps!").

${behaviourBlock}

Respond in ${safeLanguage}. Keep technical terms in English.`;
}
