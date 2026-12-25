/**
 * Internal intent classification & context-aware behaviour routing for Luna.
 *
 * Purely deterministic and zero-latency (no extra LLM call per message).
 * Internal classifications are NEVER surfaced to users; Luna always remains
 * one consistent assistant identity.
 */

export type LunaBehaviour =
  | 'coding'
  | 'learning'
  | 'reasoning'
  | 'writing'
  | 'planning'
  | 'conversation';

export type LunaIntent =
  | 'greeting'
  | 'casual_chat'
  | 'code_generation'
  | 'code_modification'
  | 'code_conversion'
  | 'debugging'
  | 'code_explanation'
  | 'concept_explanation'
  | 'reasoning_analysis'
  | 'writing_task'
  | 'study_planning'
  | 'general_question';

export type LunaComplexity = 'beginner' | 'intermediate' | 'advanced';

export interface LunaIntentClassification {
  readonly intent: LunaIntent;
  readonly behaviours: readonly LunaBehaviour[];
  readonly complexity: LunaComplexity;
  readonly responseStyle: string;
  readonly isFollowUp: boolean;
  readonly referencesPreviousCode: boolean;
  readonly shouldValidateCode: boolean;
  readonly recommendedTemperature: number;
  readonly confidence: 'high' | 'medium' | 'low';
}

export interface HistorySummaryInput {
  readonly role: 'user' | 'assistant';
  readonly content: string;
}

const CODE_FENCE_RE = /```[a-zA-Z0-9_+#.-]*\s*[\s\S]*?```/;
const CODE_TOKEN_RE =
  /\b(?:python|py|java|javascript|js|typescript|ts|jsx|tsx|react|html|css|sql|sqlite|c\+\+|cpp|golang|go|rust|php|ruby|swift|kotlin|bash|shell|regex|json|yaml|xml|code|script|program|snippet|function|method|class|loop|recursion|array|dict|dictionary|list|api|endpoint|query|calculator|game|app|cli|module)\b/i;

const GREETING_RE =
  /^(?:hi|hey|hello|yo|sup|good\s+(?:morning|afternoon|evening)|howdy)(?:\s+(?:luna|there|bro|friend|mate))?[!.,?]*$/i;
const THANKS_OR_BYE_RE =
  /^(?:thanks|thank\s+you|thx|ty|cheers|awesome|cool|great|nice|got\s+it|ok|okay|bye|goodbye|see\s+ya|gn|good\s+night)(?:\s+(?:luna|bro|a\s+lot|so\s+much|for\s+(?:the\s+)?help))?[!.,?]*$/i;
const CASUAL_CHECKIN_RE =
  /^(?:how\s+are\s+you|what'?s\s+up|who\s+are\s+you|what\s+can\s+you\s+do)(?:\s+luna)?[!.,?]*$/i;

const FOLLOW_UP_REF_RE =
  /\b(?:it|that|this|those|these|previous|earlier|above|same|the\s+(?:code|program|script|function|loop|calculator|algorithm|example|answer|solution))\b/i;

const DEBUG_RE =
  /\b(?:fix|debug|bug|error|exception|traceback|stack\s*overflow|crash|failing|fails|doesn'?t\s+work|not\s+working|broken|issue|wrong\s+output|syntaxerror|typeerror|valueerror|nullpointer|undefined|segfault|infinite\s+loop|troubleshoot)\b/i;

const CONVERT_RE =
  /\b(?:convert|translate|rewrite|port)\b.*\b(?:to|into|in)\s+(?:python|java|javascript|js|typescript|ts|c\+\+|cpp|c#|csharp|go|rust|ruby|php|swift|kotlin|sql)\b|\b(?:now\s+)?(?:do|give)\s+(?:it|that|this)\s+in\s+(?:python|java|javascript|js|typescript|ts|c\+\+|cpp|go|rust)\b/i;

const MODIFY_CODE_RE =
  /\b(?:add|remove|change|update|modify|extend|support|refactor|optimize|simplify|shorten|clean\s+up|improve|replace|handle|include|make\s+(?:it|this|that|the\s+[a-z_]+))\b/i;

const CODE_GEN_RE =
  /\b(?:give\s+(?:me\s+)?(?:a\s+|an\s+)?(?:[a-z+#]+\s+){0,4}(?:code|script|program|function|method|class|query|component|calculator|game|app|bot|parser|api|cli|snippet)|write\s+(?:a\s+|an\s+|me\s+)?(?:[a-z+#]+\s+){0,4}(?:code|script|program|function|method|class|query|component|calculator|game|app|bot|parser|api|test)|build\s+(?:a\s+|an\s+|me\s+)?(?:[a-z+#]+\s+){0,4}(?:calculator|game|app|application|script|program|tool|api|page|component|bot|cli|crud|website|dashboard)|create\s+(?:a\s+|an\s+|me\s+)?(?:[a-z+#]+\s+){0,4}(?:code|script|program|function|method|class|calculator|game|app|component|query|api|cli)|generate\s+(?:a\s+|an\s+)?(?:[a-z+#]+\s+){0,4}(?:code|script|program|function|snippet)|implement\s+|code\s+(?:for|to)\s+|show\s+(?:me\s+)?(?:a\s+)?(?:[a-z+#]+\s+){0,4}(?:code|example\s+code|script|program))\b/i;

const EXPLAIN_RE =
  /\b(?:explain|teach|how\s+does|how\s+do|what\s+is|what\s+are|what\s+does|what\s+do\s+you\s+mean|tell\s+me\s+about|walk\s+me\s+through|help\s+me\s+understand|break\s+down|meaning\s+of|difference\s+between|step\s+by\s+step|i\s+don'?t\s+understand|beginner\s+guide|tutorial)\b/i;

const REASONING_RE =
  /\b(?:why\s+does|why\s+do|why\s+is|why\s+did|why\s+would|why\s+can'?t|analyze|analyse|compare|vs\.?|versus|trade-?off|pros?\s+and\s+cons?|better\s+than|should\s+i\s+use|time\s+complexity|space\s+complexity|big\s*o|prove|derive|evaluate|architecture|design\s+decision|root\s+cause|reason|logic\s+behind|algorithm\s+work)\b/i;

const WRITING_RE =
  /\b(?:write\s+(?:me\s+)?(?:a\s+|an\s+|the\s+)?(?:documentation|docs|readme|report|summary|essay|article|blog|email|letter|proposal|spec|specification|release\s+notes|changelog|cover\s+letter|bio|description|notes|post|copy|abstract)|draft\s+|proofread|rephrase|paraphrase|summarize|polish|edit\s+this\s+text|rewrite\s+(?:this\s+)?(?:paragraph|sentence|email|doc|documentation|report|text)|project\s+documentation)\b/i;

const PLANNING_RE =
  /\b(?:study\s+plan|learning\s+plan|roadmap|schedule|timetable|curriculum|\d+[- ]day\s+plan|\d+[- ]week\s+plan|milestone|action\s+plan|project\s+plan|plan\s+(?:to|for|my|a|out)|break\s+down\s+(?:the\s+|this\s+|my\s+)?project|organize\s+(?:my\s+)?tasks?|sprint\s+plan|study\s+schedule|preparation\s+plan|exam\s+plan)\b/i;

const ADVANCED_CUE_RE =
  /\b(?:production[- ]ready|scalable|distributed|concurrent|concurrency|async|thread[- ]?safe|architecture|microservice|performance|optimi[sz]e|benchmark|big\s*o|complexity|memory\s+leak|security|cryptograph|compiler|ast|algorithm|dynamic\s+programming|graph|dijkstra|trade-?off)\b/i;

const BEGINNER_CUE_RE =
  /\b(?:simple|basic|easy|beginner|intro|short|quick|tiny|starter|eli5|like\s+i'?m\s+5|from\s+scratch|new\s+to)\b/i;

const INTERMEDIATE_CUE_RE =
  /\b(?:reusable|modular|using\s+functions|extensible|oop|class|object[- ]oriented|error\s+handling|validation|unit\s+test|refactor|debug|fix)\b/i;

function inferComplexity(
  message: string,
  intent: LunaIntent
): LunaComplexity {
  if (ADVANCED_CUE_RE.test(message)) return 'advanced';
  if (BEGINNER_CUE_RE.test(message)) return 'beginner';
  if (INTERMEDIATE_CUE_RE.test(message)) return 'intermediate';
  if (intent === 'debugging' || intent === 'reasoning_analysis' || intent === 'code_conversion') {
    return 'intermediate';
  }
  return 'beginner';
}

function getLastAssistantHasCode(history?: readonly HistorySummaryInput[]): boolean {
  if (!history || history.length === 0) return false;
  // Inspect up to the last 4 assistant turns for active code context.
  let seen = 0;
  for (let i = history.length - 1; i >= 0 && seen < 4; i--) {
    const entry = history[i];
    if (entry.role !== 'assistant') continue;
    seen++;
    if (CODE_FENCE_RE.test(entry.content)) return true;
  }
  return false;
}

function getLastAssistantContent(history?: readonly HistorySummaryInput[]): string {
  if (!history) return '';
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].role === 'assistant' && history[i].content.trim()) {
      return history[i].content;
    }
  }
  return '';
}

function buildResult(
  intent: LunaIntent,
  behaviours: LunaBehaviour[],
  complexity: LunaComplexity,
  responseStyle: string,
  isFollowUp: boolean,
  referencesPreviousCode: boolean,
  confidence: 'high' | 'medium' | 'low'
): LunaIntentClassification {
  const uniqueBehaviours = Array.from(new Set(behaviours));
  // Enable code validation for coding tasks AND for executable code blocks that
  // appear inside learning/reasoning responses (skeletons exempted by validator).
  const shouldValidateCode =
    (uniqueBehaviours.includes('coding') && intent !== 'code_explanation') ||
    uniqueBehaviours.includes('learning') ||
    uniqueBehaviours.includes('reasoning');

  let recommendedTemperature = 0.35;
  if (uniqueBehaviours.includes('conversation') && uniqueBehaviours.length === 1) {
    recommendedTemperature = 0.55;
  } else if (uniqueBehaviours.includes('writing') && !uniqueBehaviours.includes('coding')) {
    recommendedTemperature = 0.5;
  } else if (uniqueBehaviours.includes('reasoning') && !uniqueBehaviours.includes('coding')) {
    recommendedTemperature = 0.3;
  } else if (uniqueBehaviours.includes('planning') && !uniqueBehaviours.includes('coding')) {
    recommendedTemperature = 0.4;
  } else if (uniqueBehaviours.includes('learning') && !uniqueBehaviours.includes('coding')) {
    recommendedTemperature = 0.4;
  } else {
    recommendedTemperature = 0.35;
  }

  return {
    intent,
    behaviours: uniqueBehaviours,
    complexity,
    responseStyle,
    isFollowUp,
    referencesPreviousCode,
    shouldValidateCode,
    recommendedTemperature,
    confidence,
  };
}

/**
 * Classifies the user's current intent and selects internal Luna behaviours
 * using the latest message and relevant conversation history.
 */
export function classifyLunaIntent(
  message: string,
  history?: readonly HistorySummaryInput[],
  hasCodeAttachment: boolean = false
): LunaIntentClassification {
  const trimmed = (message || '').trim();
  const hasPreviousCode = getLastAssistantHasCode(history);
  const lastAssistantText = getLastAssistantContent(history);
  const isFollowUp =
    (history?.length ?? 0) > 0 &&
    (FOLLOW_UP_REF_RE.test(trimmed) || trimmed.split(/\s+/).length <= 5);
  const refsCodeWord = /\b(?:code|script|program|function|method|class|loop|calculator|variable|array|list|syntax|error|bug|snippet)\b/i.test(
    trimmed
  );
  const referencesPreviousCode =
    hasPreviousCode && (FOLLOW_UP_REF_RE.test(trimmed) || refsCodeWord || isFollowUp);

  // 1. Conversation: greetings, thanks, farewells, quick check-ins
  if (GREETING_RE.test(trimmed) || THANKS_OR_BYE_RE.test(trimmed) || CASUAL_CHECKIN_RE.test(trimmed)) {
    const intent: LunaIntent = GREETING_RE.test(trimmed) ? 'greeting' : 'casual_chat';
    return buildResult(
      intent,
      ['conversation'],
      'beginner',
      'natural_and_brief',
      false,
      false,
      'high'
    );
  }

  // 2. Planning: study plans, roadmaps, project breakdowns, schedules
  // Checked before writing/coding so "Create a 30-day study plan" routes to planning.
  if (PLANNING_RE.test(trimmed)) {
    const behaviours: LunaBehaviour[] = ['planning'];
    if (CODE_TOKEN_RE.test(trimmed) && /\b(?:project|app|build)\b/i.test(trimmed) && /\b(?:implement|code)\b/i.test(trimmed)) {
      behaviours.push('coding');
    }
    return buildResult(
      'study_planning',
      behaviours,
      inferComplexity(trimmed, 'study_planning'),
      'structured_and_actionable',
      isFollowUp,
      false,
      'high'
    );
  }

  // 3. Writing: documentation, README, reports, essays, rewriting prose
  if (WRITING_RE.test(trimmed)) {
    const behaviours: LunaBehaviour[] = ['writing'];
    // Technical/project docs can benefit from concise reasoning if comparing or structuring specs.
    if (/\b(?:architecture|spec|specification|technical)\b/i.test(trimmed)) {
      behaviours.push('reasoning');
    }
    return buildResult(
      'writing_task',
      behaviours,
      inferComplexity(trimmed, 'writing_task'),
      'clear_and_structured',
      isFollowUp,
      referencesPreviousCode && /\b(?:doc|documentation|readme)\b/i.test(trimmed),
      'high'
    );
  }

  // 4. Debugging: error/bug/crash/fix — combines Coding + Reasoning
  if (DEBUG_RE.test(trimmed) && (CODE_TOKEN_RE.test(trimmed) || hasPreviousCode || hasCodeAttachment || CODE_FENCE_RE.test(trimmed))) {
    return buildResult(
      'debugging',
      ['coding', 'reasoning'],
      inferComplexity(trimmed, 'debugging'),
      'diagnostic_and_explanatory',
      isFollowUp,
      referencesPreviousCode || hasCodeAttachment,
      'high'
    );
  }

  // 5. Contextual code conversion ("Convert it into Java")
  if (CONVERT_RE.test(trimmed) && (hasPreviousCode || hasCodeAttachment || CODE_FENCE_RE.test(trimmed))) {
    return buildResult(
      'code_conversion',
      ['coding'],
      inferComplexity(trimmed, 'code_conversion'),
      'complete_and_faithful',
      true,
      true,
      'high'
    );
  }

  // 6. Contextual code modification ("Add multiplication to that calculator", "Make it shorter")
  if (MODIFY_CODE_RE.test(trimmed) && (referencesPreviousCode || (hasPreviousCode && /\b(?:calculator|loop|game|function|program|script|code|it|that)\b/i.test(trimmed)))) {
    const behaviours: LunaBehaviour[] = ['coding'];
    if (/\b(?:optimize|faster|complexity|better)\b/i.test(trimmed)) {
      behaviours.push('reasoning');
    }
    return buildResult(
      'code_modification',
      behaviours,
      inferComplexity(trimmed, 'code_modification'),
      'complete_and_concise',
      true,
      true,
      'high'
    );
  }

  // 7. Explaining existing code / loops ("Explain how that loop works")
  if (EXPLAIN_RE.test(trimmed) && (referencesPreviousCode || (hasPreviousCode && /\b(?:line|loop|block|part|variable|function|recursion|this|that)\b/i.test(trimmed)))) {
    const behaviours: LunaBehaviour[] = ['learning'];
    if (REASONING_RE.test(trimmed)) {
      behaviours.push('reasoning');
    }
    return buildResult(
      'code_explanation',
      behaviours,
      inferComplexity(trimmed, 'code_explanation'),
      'clear_and_explanatory',
      true,
      true,
      'high'
    );
  }

  // 8. Reasoning / analysis ("Why does this algorithm work?", "Compare X vs Y")
  if (REASONING_RE.test(trimmed) && !CODE_GEN_RE.test(trimmed)) {
    const behaviours: LunaBehaviour[] = ['reasoning'];
    if (EXPLAIN_RE.test(trimmed)) {
      behaviours.push('learning');
    }
    return buildResult(
      'reasoning_analysis',
      behaviours,
      inferComplexity(trimmed, 'reasoning_analysis'),
      'analytical_and_structured',
      isFollowUp,
      referencesPreviousCode,
      'high'
    );
  }

  // 9. Concept learning ("Explain recursion", "Teach me Python loops")
  if (EXPLAIN_RE.test(trimmed) && !CODE_GEN_RE.test(trimmed)) {
    return buildResult(
      'concept_explanation',
      ['learning'],
      inferComplexity(trimmed, 'concept_explanation'),
      'clear_and_explanatory',
      isFollowUp,
      referencesPreviousCode,
      'high'
    );
  }

  // 10. Explicit code generation ("Give me Python code", "Build a calculator")
  if (CODE_GEN_RE.test(trimmed) || (hasCodeAttachment && !EXPLAIN_RE.test(trimmed))) {
    const behaviours: LunaBehaviour[] = ['coding'];
    if (REASONING_RE.test(trimmed)) {
      behaviours.push('reasoning');
    }
    return buildResult(
      'code_generation',
      behaviours,
      inferComplexity(trimmed, 'code_generation'),
      'complete_and_concise',
      isFollowUp,
      referencesPreviousCode,
      'high'
    );
  }

  // 11. Ambiguous follow-up ("Why?", "Continue", "Give another example")
  if (isFollowUp && lastAssistantText) {
    if (/^why\b/i.test(trimmed)) {
      return buildResult(
        'reasoning_analysis',
        ['reasoning', 'learning'],
        'intermediate',
        'analytical_and_explanatory',
        true,
        hasPreviousCode,
        'medium'
      );
    }
    if (hasPreviousCode && /\b(?:another|more|next|continue|shorter|simpler|cleaner)\b/i.test(trimmed)) {
      return buildResult(
        'code_modification',
        ['coding'],
        inferComplexity(trimmed, 'code_modification'),
        'complete_and_concise',
        true,
        true,
        'medium'
      );
    }
  }

  // 12. Fallback: natural general question (uses Learning only if technical topic appears)
  if (CODE_TOKEN_RE.test(trimmed) || /\b(?:algorithm|database|network|math|physics|chemistry|biology|history|economics|calculus|matrix|probability|statistics)\b/i.test(trimmed)) {
    return buildResult(
      'concept_explanation',
      ['learning'],
      inferComplexity(trimmed, 'concept_explanation'),
      'clear_and_explanatory',
      isFollowUp,
      referencesPreviousCode,
      'medium'
    );
  }

  return buildResult(
    'general_question',
    ['conversation'],
    'beginner',
    'natural_and_direct',
    isFollowUp,
    false,
    'low'
  );
}
