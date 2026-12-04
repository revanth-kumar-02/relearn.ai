import { sanitizeInput } from "../../utils/sanitize";

export interface QueryGenerationContext {
  lessonTitle: string;
  planTitle?: string;
  subject?: string;
  difficulty?: string;
  learningObjective?: string;
  lessonDescription?: string;
  requiredTools?: string[];
  tags?: string[];
  preferredLanguage?: string;
}

// Common tech keywords to extract tools from lesson metadata
const KNOWN_TOOLS = [
  'excel', 'power bi', 'tableau', 'sql', 'mysql', 'postgresql', 'pandas', 'numpy',
  'python', 'javascript', 'typescript', 'c#', 'c++', 'java', 'rust', 'go', 'html',
  'css', 'react', 'angular', 'vue', 'docker', 'git', 'linux', 'aws', 'azure',
  'gcc', 'clang', 'mingw', 'make', 'codeblocks'
];

/**
 * Accurately matches a word or symbol token in text respecting punctuation boundaries.
 * Correctly matches tokens containing symbols like 'c#', '.net', 'c++', while preventing
 * substring collisions like 'inputs' matching 'ts' or 'google' matching 'go'.
 */
export const matchWordOrSymbol = (text: string, token: string): boolean => {
  if (!text || !token) return false;
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(?:^|[^a-zA-Z0-9_#+.])${escaped}(?:[^a-zA-Z0-9_#+.]|$)`, 'i');
  return regex.test(text);
};

/**
 * Extracts explicit tool names from lesson title, objective, subject, or plan title
 */
export const extractLessonTools = (
  title: string = '',
  objective: string = '',
  subject: string = '',
  planTitle: string = ''
): string[] => {
  const cleanSubject = (subject && subject !== 'AI Generated') ? subject : '';
  const combined = `${title} ${objective} ${cleanSubject} ${planTitle}`.toLowerCase();
  const matched = new Set<string>();

  // Check special tech symbols and multi-word names first
  const hasCSharp = matchWordOrSymbol(combined, 'c#') || matchWordOrSymbol(combined, 'csharp') || matchWordOrSymbol(combined, '.net') || matchWordOrSymbol(combined, 'dotnet');
  const hasCPlusPlus = matchWordOrSymbol(combined, 'c++') || matchWordOrSymbol(combined, 'cpp');

  if (hasCSharp) matched.add('c#');
  if (hasCPlusPlus) matched.add('c++');
  if (matchWordOrSymbol(combined, 'power bi') || matchWordOrSymbol(combined, 'powerbi')) {
    matched.add('power bi');
  }

  // If not C# and not C++, check for C programming
  if (!hasCSharp && !hasCPlusPlus) {
    if (
      matchWordOrSymbol(combined, 'c programming') ||
      matchWordOrSymbol(combined, 'c language') ||
      matchWordOrSymbol(combined, 'learn c') ||
      matchWordOrSymbol(combined, 'c tutorial') ||
      matchWordOrSymbol(cleanSubject, 'c') ||
      matchWordOrSymbol(planTitle, 'c')
    ) {
      matched.add('c');
    }
  }

  for (const tool of KNOWN_TOOLS) {
    if (matchWordOrSymbol(combined, tool)) {
      matched.add(tool);
    }
  }

  return Array.from(matched);
};

const LANG_CODE_TO_LABEL: Record<string, string> = {
  en: 'English',
  hi: 'Hindi',
  ta: 'Tamil',
  te: 'Telugu',
  ml: 'Malayalam',
  bn: 'Bengali',
  es: 'Spanish',
  fr: 'French',
  de: 'German',
  ja: 'Japanese',
  ko: 'Korean',
  zh: 'Chinese',
};

/**
 * Builds a single high-signal YouTube search query locally (0ms, 0 LLM calls)
 * anchored to the lesson topic, required tools, subject, and target language.
 */
export const buildLocalYouTubeQuery = (
  topicOrContext: string | QueryGenerationContext,
  subject: string = '',
  language: string = '',
  videoLanguage: string = 'English'
): string => {
  let lessonTitle = '';
  let planSubject = subject;
  let learningObjective = '';
  let targetLang = videoLanguage;
  let tools: string[] = [];

  if (typeof topicOrContext === 'object' && topicOrContext !== null) {
    lessonTitle = topicOrContext.lessonTitle || '';
    const rawSub = topicOrContext.subject && topicOrContext.subject !== 'AI Generated' ? topicOrContext.subject : '';
    planSubject = rawSub || topicOrContext.planTitle || subject;
    learningObjective = topicOrContext.learningObjective || topicOrContext.lessonDescription || '';
    const rawLang = (videoLanguage && videoLanguage !== 'English' ? videoLanguage : topicOrContext.preferredLanguage) || videoLanguage;
    targetLang = LANG_CODE_TO_LABEL[rawLang.toLowerCase()] || rawLang;
    tools = topicOrContext.requiredTools?.length
      ? topicOrContext.requiredTools
      : extractLessonTools(lessonTitle, learningObjective, planSubject, topicOrContext.planTitle);
  } else {
    lessonTitle = String(topicOrContext || '');
    planSubject = subject && subject !== 'AI Generated' ? subject : '';
    targetLang = LANG_CODE_TO_LABEL[videoLanguage.toLowerCase()] || videoLanguage;
    tools = extractLessonTools(lessonTitle, '', planSubject);
  }

  const cleanTopic = lessonTitle.replace(/^(Day|Module|Week|Section|Lesson)\s*\d+[:\-]?\s*/i, '').trim();
  const langSuffix = targetLang && targetLang !== 'English'
    ? (targetLang.toLowerCase() === 'tamil' ? ' in Tamil தமிழ்' : ` in ${targetLang}`)
    : '';

  const primaryTool = tools[0] || (language || (planSubject && planSubject !== 'AI Generated' ? planSubject.split(/\s+/)[0] : ''));
  let baseConcept = cleanTopic;
  if (primaryTool && !cleanTopic.toLowerCase().includes(primaryTool.toLowerCase())) {
    const toolPrefix = primaryTool.toLowerCase() === 'c' ? 'C programming' : primaryTool;
    baseConcept = `${toolPrefix} ${cleanTopic}`;
  }

  return `${sanitizeInput(baseConcept)} tutorial${langSuffix}`.replace(/\s+/g, ' ').trim();
};

/**
 * Resolves the YouTube search query locally to avoid extra LLM latency and
 * ensure deterministic, quota-efficient single-search execution.
 */
export const generateYouTubeSearchQuery = async (
  topicOrContext: string | QueryGenerationContext,
  subject: string = '',
  language: string = '',
  videoLanguage: string = 'English'
): Promise<string> => buildLocalYouTubeQuery(topicOrContext, subject, language, videoLanguage);
