export type DetectableLanguage =
  | 'javascript'
  | 'typescript'
  | 'react'
  | 'html'
  | 'python'
  | 'sql'
  | 'c'
  | 'cpp'
  | 'java'
  | 'go'
  | 'rust';

export interface LanguageDetectionResult {
  language: DetectableLanguage | null;
  confidence: number;
  scores: Record<DetectableLanguage, number>;
  shouldSwitch: boolean;
  suggestion: DetectableLanguage | null;
  reason: string;
}

const MIN_MEANINGFUL_CHARS = 18;
const AUTO_SWITCH_MIN_SCORE = 6;
const AUTO_SWITCH_MIN_MARGIN = 3;
const AUTO_SWITCH_MIN_CONFIDENCE = 0.58;

/**
 * Strips string literals and comments (preserving preprocessor #include in C/C++ and <!DOCTYPE in HTML)
 * so keywords inside strings/comments do not trigger false language switches.
 */
export function stripStringsAndComments(source: string): string {
  let out = source.replace(/<!--[\s\S]*?-->/g, ' ');
  out = out.replace(/\/\*[\s\S]*?\*\//g, ' ');
  out = out.replace(/(^|[^:])\/\/.*$/gm, '$1 ');
  out = out.replace(/--.*$/gm, ' ');
  out = out.replace(/("""[\s\S]*?"""|'''[\s\S]*?''')/g, ' "" ');
  out = out.replace(/`(?:\\[\s\S]|[^`])*`/g, ' "" ');
  out = out.replace(/^\s*#(?!include\b|define\b|pragma\b|ifdef\b|ifndef\b|if\b|endif\b).*$/gm, ' ');
  out = out
    .split('\n')
    .map((line) => {
      const trimmed = line.trim();
      if (trimmed.startsWith('<')) return line;
      return line.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""');
    })
    .join('\n');

  return out;
}

export function detectProgrammingLanguage(
  rawCode: string,
  currentLanguage?: DetectableLanguage
): LanguageDetectionResult {
  const emptyScores: Record<DetectableLanguage, number> = {
    javascript: 0,
    typescript: 0,
    react: 0,
    html: 0,
    python: 0,
    sql: 0,
    c: 0,
    cpp: 0,
    java: 0,
    go: 0,
    rust: 0,
  };

  const trimmed = (rawCode || '').trim();
  const compactLength = trimmed.replace(/\s+/g, '').length;

  if (compactLength < MIN_MEANINGFUL_CHARS) {
    return {
      language: null,
      confidence: 0,
      scores: emptyScores,
      shouldSwitch: false,
      suggestion: null,
      reason: 'Insufficient source length',
    };
  }

  // Reject shell commands such as `pip install ...` as valid Python source
  if (/^!?\s*pip3?\s+install\b/im.test(trimmed) && trimmed.split('\n').length <= 2) {
    return {
      language: null,
      confidence: 0,
      scores: emptyScores,
      shouldSwitch: false,
      suggestion: null,
      reason: 'Shell command ignored',
    };
  }

  const code = stripStringsAndComments(rawCode);
  const scores: Record<DetectableLanguage, number> = { ...emptyScores };

  // 1. HTML
  if (/<!doctype\s+html>/i.test(code)) scores.html += 7;
  if (/<html\b[^>]*>/i.test(code)) scores.html += 5;
  if (/<(head|body)\b[^>]*>/i.test(code)) scores.html += 4;
  const htmlOpenTags = code.match(/<(div|section|main|header|footer|nav|article|h[1-6]|p|ul|ol|li|form|input|button|style|script|table|span|a)\b[^>]*>/gi);
  if (htmlOpenTags) scores.html += Math.min(8, htmlOpenTags.length * 2);
  const htmlCloseTags = code.match(/<\/[a-z][a-z0-9-]*>/gi);
  if (htmlCloseTags) scores.html += Math.min(6, htmlCloseTags.length * 2);

  // 1b. React (JSX / TSX)
  if (/from\s+""|import\s+React\b/.test(code) && /\b(useState|useEffect|useRef|useMemo|useCallback)\s*\(/.test(rawCode)) {
    scores.react += 8;
  }
  if (/import\s+.*\bfrom\s+['"]react['"]/.test(rawCode)) scores.react += 8;
  if (/\b(useState|useEffect|useRef|useMemo|useCallback)\s*\(/.test(code)) scores.react += 5;
  if (/\breturn\s*\(\s*<[A-Za-z]/.test(code) || /\bclassName\s*=/.test(code)) scores.react += 5;
  if (/export\s+default\s+function\s+[A-Z]\w*\s*\(/.test(code)) scores.react += 4;

  // 2. C vs C++
  if (/^\s*#include\s*<(stdio|stdlib|string|math|stdbool|stdint)\.h>/m.test(code)) scores.c += 7;
  if (/\b(printf|scanf|fprintf|malloc|calloc|free)\s*\(/.test(code)) scores.c += 5;
  if (/^\s*#include\s*<(iostream|vector|string|algorithm|numeric|map|set|unordered_map|memory)>/m.test(code)) scores.cpp += 7;
  if (/\busing\s+namespace\s+std\s*;/m.test(code)) scores.cpp += 6;
  if (/\bstd::(cout|cin|cerr|endl|vector|string|map|set|accumulate|sort)\b/.test(code)) scores.cpp += 5;
  if (/\b(cout|cin)\s*(<<|>>)/.test(code)) scores.cpp += 4;
  if (/\bint\s+main\s*\([^)]*\)\s*\{/.test(code)) {
    scores.cpp += 3;
    scores.c += 3;
  }

  // 3. Java
  if (/\bpublic\s+class\s+[A-Z]\w*/.test(code)) scores.java += 6;
  if (/\bpublic\s+static\s+void\s+main\s*\(\s*String\s*(\[\s*\]|\.\.\.)\s*\w*\s*\)/.test(code)) scores.java += 7;
  if (/\bSystem\.(out|err)\.(println|print|printf)\s*\(/.test(code)) scores.java += 6;
  if (/^\s*import\s+java\./m.test(code)) scores.java += 5;

  // 4. Go
  if (/^\s*package\s+main\b/m.test(code)) scores.go += 7;
  if (/\bfunc\s+main\s*\(\s*\)\s*\{/.test(code)) scores.go += 6;
  if (/\bfunc\s+[a-zA-Z_]\w*\s*\([^)]*\)/.test(code)) scores.go += 4;
  if (/\bfmt\.(Println|Printf|Print|Sprintf)\s*\(/.test(code)) scores.go += 6;
  if (/\w+\s*:=\s*/.test(code)) scores.go += 3;

  // 5. Rust
  if (/\bfn\s+main\s*\(\s*\)\s*\{/.test(code)) scores.rust += 7;
  if (/\bfn\s+[a-zA-Z_]\w*\s*\([^)]*\)\s*(->\s*[^\{]+)?\{/.test(code)) scores.rust += 5;
  if (/\blet\s+mut\s+[a-zA-Z_]\w*/.test(code)) scores.rust += 5;
  if (/\b(println!|eprintln!|format!|vec!)\s*[(\[]/.test(code)) scores.rust += 5;
  if (/\b(impl\s+\w+|pub\s+fn|Option<|Result<|&str\b|&mut\b)/.test(code)) scores.rust += 3;

  // 6. Python
  if (/^\s*(async\s+)?def\s+[a-zA-Z_]\w*\s*\([^)]*\)\s*(->\s*[^:]+)?:/m.test(code)) scores.python += 6;
  if (/^\s*class\s+[A-Z]\w*(\([^)]*\))?\s*:/m.test(code)) scores.python += 4;
  if (/^\s*from\s+[a-zA-Z_][\w.]*\s+import\s+/m.test(code)) scores.python += 5;
  if (/^\s*import\s+[a-zA-Z_][\w.]*(\s+as\s+[a-zA-Z_]\w*)?\s*$/m.test(code)) scores.python += 4;
  if (/^\s*(if|elif|else|for|while|try|except|with)\b.*:\s*$/m.test(code)) scores.python += 4;
  if (/\bprint\s*\(/.test(code) && !/;\s*$/m.test(code)) scores.python += 3;
  if (/\b(None|True|False|self\.)\b/.test(code)) scores.python += 2;
  if (/\b(function|const|let|var)\b|=>/.test(code)) scores.python = Math.max(0, scores.python - 5);

  // 7. SQL
  if (/^\s*(SELECT|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|CREATE\s+TABLE|ALTER\s+TABLE|DROP\s+TABLE)\b/im.test(code)) {
    scores.sql += 6;
  }
  if (/\bSELECT\b[\s\S]+\bFROM\b/i.test(code)) scores.sql += 4;
  if (/\b(WHERE|GROUP\s+BY|ORDER\s+BY|INNER\s+JOIN|LEFT\s+JOIN|PRIMARY\s+KEY|VALUES\s*\()\b/i.test(code)) {
    scores.sql += 3;
  }
  if (/\b(INTEGER|VARCHAR|TEXT|NOT\s+NULL|AUTO_INCREMENT)\b/i.test(code)) scores.sql += 2;

  // 8. TypeScript vs JavaScript
  const tsAnnotations = code.match(/:\s*(string|number|boolean|any|unknown|void|never|Record<|Array<)\b/g);
  if (tsAnnotations) scores.typescript += Math.min(7, tsAnnotations.length * 3);
  if (/^\s*(export\s+)?(interface|type)\s+[A-Z]\w*/m.test(code)) scores.typescript += 6;
  if (/\bconsole\.(log|warn|error|info)\s*\(/.test(code)) {
    scores.javascript += 4;
    if (scores.typescript >= 4) scores.typescript += 3;
  }

  const jsDecl = code.match(/\b(const|let|var)\s+[a-zA-Z_$][\w$]*\s*=/g);
  if (jsDecl && !/\blet\s+mut\b/.test(code)) {
    scores.javascript += Math.min(6, jsDecl.length * 2 + 1);
    if (scores.typescript >= 4) scores.typescript += 2;
  }
  if (/=>\s*(\{|\(|[a-zA-Z0-9_$\[])/.test(code)) scores.javascript += 4;
  if (/\bfunction\s+[a-zA-Z_$][\w$]*\s*\([^)]*\)\s*\{/.test(code)) scores.javascript += 5;
  if (/\b(document\.(getElementById|querySelector)|window\.|Math\.(max|min|floor|round))\b/.test(code)) scores.javascript += 3;
  if (/\b(===|!==)\b/.test(code)) scores.javascript += 2;
  if (/^\s*export\s+(default|const|function|class)\b/m.test(code)) scores.javascript += 4;
  if (scores.html >= 8 && /<script\b/i.test(code)) {
    scores.javascript = Math.max(0, scores.javascript - 6);
  }
  if (scores.react >= 8) {
    scores.javascript = Math.max(0, scores.javascript - 10);
    scores.typescript = Math.max(0, scores.typescript - 6);
  }

  const ranked = (Object.entries(scores) as Array<[DetectableLanguage, number]>).sort((a, b) => b[1] - a[1]);
  const [topLang, topScore] = ranked[0];
  const [, secondScore] = ranked[1];
  const margin = topScore - secondScore;
  const confidence = Number((topScore / (topScore + secondScore + 4)).toFixed(2));

  const isConfident =
    topScore >= AUTO_SWITCH_MIN_SCORE &&
    margin >= AUTO_SWITCH_MIN_MARGIN &&
    confidence >= AUTO_SWITCH_MIN_CONFIDENCE;

  const shouldSwitch = Boolean(
    isConfident && currentLanguage && topLang !== currentLanguage
  );

  const suggestion =
    !isConfident &&
    topScore >= 4 &&
    margin >= 2 &&
    currentLanguage &&
    topLang !== currentLanguage
      ? topLang
      : null;

  return {
    language: topScore > 0 ? topLang : null,
    confidence,
    scores,
    shouldSwitch,
    suggestion,
    reason: isConfident
      ? `Detected ${topLang} (score ${topScore} vs ${secondScore}, confidence ${Math.round(confidence * 100)}%)`
      : `Low confidence (${topLang}: ${topScore}, runner-up: ${secondScore})`,
  };
}
