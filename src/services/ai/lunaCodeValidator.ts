/**
 * Application-level code validation layer for Luna responses.
 *
 * Runs purely statically in the browser or Node — never executes generated code
 * and never rewrites code via regex. Used to trigger at most one targeted retry
 * when a response contains syntax errors, unclosed fences, placeholders, or
 * incomplete program stubs.
 *
 * NOTE: Syntax and structural checks cannot prove functional correctness.
 */

export type ValidationIssueCode =
  | 'unclosed_fence'
  | 'empty_code_block'
  | 'placeholder_only'
  | 'syntax_error'
  | 'incomplete_program'
  | 'deprecated_api'
  | 'unsafe_pattern';

export interface LunaValidationOptions {
  /**
   * When true (learning/reasoning responses), validates substantial executable
   * code blocks while exempting conceptual syntax skeletons and snippet-only
   * examples (never flagging prose or math notation).
   */
  readonly learningMode?: boolean;
}

export interface LunaValidationIssue {
  readonly code: ValidationIssueCode;
  readonly language: string;
  readonly message: string;
  readonly line?: number;
}

export interface LunaValidationResult {
  readonly valid: boolean;
  readonly blockCount: number;
  readonly issues: readonly LunaValidationIssue[];
}

export interface ExtractedCodeBlock {
  readonly language: string;
  readonly code: string;
  readonly closed: boolean;
}

const PLACEHOLDER_LINE_RE =
  /^\s*(?:#|\/\/|\/\*|\*)\s*(?:todo|fixme|your code here|implement (?:this|here)|add .* here|\.{3}\s*rest)\b/i;

const BRACE_LANGUAGES = new Set([
  'js',
  'javascript',
  'jsx',
  'ts',
  'typescript',
  'tsx',
  'java',
  'c',
  'cpp',
  'c++',
  'cs',
  'csharp',
  'go',
  'rust',
  'rs',
  'kotlin',
  'swift',
  'php',
]);

const PYTHON_HEADER_RE =
  /^(?:async\s+)?(?:def|class|if|elif|else|for|while|try|except|finally|with|match|case)\b/;

/**
 * Extracts fenced Markdown code blocks (```lang ... ```).
 */
export function extractCodeBlocks(markdown: string): ExtractedCodeBlock[] {
  const blocks: ExtractedCodeBlock[] = [];
  const lines = markdown.split(/\r?\n/);

  let inBlock = false;
  let currentLang = '';
  let currentLines: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!inBlock) {
      const openMatch = /^```([a-zA-Z0-9_+#.-]*)\s*$/.exec(trimmed);
      if (openMatch) {
        inBlock = true;
        currentLang = (openMatch[1] || '').toLowerCase();
        currentLines = [];
      }
    } else if (/^```\s*$/.test(trimmed)) {
      blocks.push({
        language: currentLang,
        code: currentLines.join('\n'),
        closed: true,
      });
      inBlock = false;
      currentLang = '';
      currentLines = [];
    } else {
      currentLines.push(line);
    }
  }

  if (inBlock) {
    blocks.push({
      language: currentLang,
      code: currentLines.join('\n'),
      closed: false,
    });
  }

  return blocks;
}

/**
 * Detects whether the user explicitly asked for only a function/method/class
 * (so a standalone definition should NOT be flagged as an incomplete program).
 */
export function isDefinitionOnlyRequest(userMessage: string): boolean {
  const lower = userMessage.toLowerCase();
  return /\b(?:a|the|one|write|create|give|make|show|define|implement)\s+(?:me\s+)?(?:a\s+|an\s+|the\s+)?(?:python\s+|js\s+|javascript\s+|typescript\s+|java\s+)?(?:function|method|def|helper|lambda|class|interface|type)\b/.test(
    lower
  ) && !/\b(?:calculator|game|program|script|app|application|cli|tool|using\s+functions)\b/.test(lower);
}

/**
 * Detects whether a Python line ends with an unquoted colon.
 */
function endsWithCodeColon(line: string): boolean {
  let inSingle = false;
  let inDouble = false;
  let lastNonSpace = '';

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    const prev = i > 0 ? line[i - 1] : '';

    if (prev === '\\') continue;
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      lastNonSpace = ch;
    } else if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      lastNonSpace = ch;
    } else if (ch === '#' && !inSingle && !inDouble) {
      break;
    } else if (!/\s/.test(ch)) {
      lastNonSpace = ch;
    }
  }

  return lastNonSpace === ':';
}

/**
 * Checks whether a Python header line continues onto the next line via open brackets.
 */
function countBracketDelta(line: string, inSingle: boolean, inDouble: boolean): {
  parens: number;
  brackets: number;
  braces: number;
  inSingle: boolean;
  inDouble: boolean;
} {
  let parens = 0;
  let brackets = 0;
  let braces = 0;
  let s = inSingle;
  let d = inDouble;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    const prev = i > 0 ? line[i - 1] : '';
    if (prev === '\\') continue;
    if (ch === "'" && !d) s = !s;
    else if (ch === '"' && !s) d = !d;
    else if (ch === '#' && !s && !d) break;
    else if (!s && !d) {
      if (ch === '(') parens++;
      else if (ch === ')') parens--;
      else if (ch === '[') brackets++;
      else if (ch === ']') brackets--;
      else if (ch === '{') braces++;
      else if (ch === '}') braces--;
    }
  }

  return { parens, brackets, braces, inSingle: s, inDouble: d };
}

/**
 * Browser-safe static syntax & completeness validator for Python code.
 * Does NOT execute code.
 */
export function validatePythonCode(
  code: string,
  allowDefinitionOnly: boolean
): LunaValidationIssue[] {
  const issues: LunaValidationIssue[] = [];
  const lines = code.split(/\r?\n/);

  // 1. Delimiter & string tracking
  const stack: Array<{ ch: string; line: number }> = [];
  const pairs: Record<string, string> = { ')': '(', ']': '[', '}': '{' };
  let tripleQuote: string | null = null;
  let tripleLine = 0;

  // 2. Indentation / block tracking
  const indentStack: number[] = [0];
  let expectIndentAfterLine: number | null = null;
  let openContinuationDepth = 0;

  // 3. Structural tracking for placeholder/incomplete checks
  let hasDefOrClass = false;
  let hasTopLevelExec = false;
  let defBodyCount = 0;
  let defBodyNonPlaceholderCount = 0;
  let insideDefIndent: number | null = null;
  let nonCommentLines = 0;
  let placeholderHits = 0;

  for (let idx = 0; idx < lines.length; idx++) {
    const lineNum = idx + 1;
    const raw = lines[idx];

    // Triple-quoted string handling
    let i = 0;
    let inSingle = false;
    let inDouble = false;
    let codeOnly = '';

    while (i < raw.length) {
      const three = raw.slice(i, i + 3);
      if (tripleQuote) {
        if (three === tripleQuote && raw[i - 1] !== '\\') {
          tripleQuote = null;
          i += 3;
          continue;
        }
        i++;
        continue;
      }

      if (!inSingle && !inDouble && (three === '"""' || three === "'''")) {
        tripleQuote = three;
        tripleLine = lineNum;
        i += 3;
        continue;
      }

      const ch = raw[i];
      const prev = i > 0 ? raw[i - 1] : '';

      if (ch === "'" && !inDouble && prev !== '\\') {
        inSingle = !inSingle;
        codeOnly += ch;
      } else if (ch === '"' && !inSingle && prev !== '\\') {
        inDouble = !inDouble;
        codeOnly += ch;
      } else if (ch === '#' && !inSingle && !inDouble) {
        break;
      } else {
        if (!inSingle && !inDouble) {
          if (ch === '(' || ch === '[' || ch === '{') {
            stack.push({ ch, line: lineNum });
          } else if (ch === ')' || ch === ']' || ch === '}') {
            const top = stack[stack.length - 1];
            if (!top || top.ch !== pairs[ch]) {
              issues.push({
                code: 'syntax_error',
                language: 'python',
                line: lineNum,
                message: `Unmatched '${ch}' on line ${lineNum}.`,
              });
              return issues;
            }
            stack.pop();
          }
        }
        codeOnly += ch;
      }
      i++;
    }

    if (!tripleQuote && (inSingle || inDouble)) {
      issues.push({
        code: 'syntax_error',
        language: 'python',
        line: lineNum,
        message: `Unclosed string literal on line ${lineNum}.`,
      });
      return issues;
    }

    const trimmedRaw = raw.trim();
    if (PLACEHOLDER_LINE_RE.test(trimmedRaw)) {
      placeholderHits++;
    }

    const trimmed = codeOnly.trim();
    if (!trimmed) continue;

    nonCommentLines++;

    const indent = raw.match(/^\s*/)?.[0].replace(/\t/g, '    ').length ?? 0;

    // Skip indent checks on continuation lines inside open (), [], {}
    if (openContinuationDepth === 0) {
      if (expectIndentAfterLine !== null) {
        if (indent <= indentStack[indentStack.length - 1]) {
          issues.push({
            code: 'syntax_error',
            language: 'python',
            line: lineNum,
            message: `Expected an indented block after line ${expectIndentAfterLine}.`,
          });
          return issues;
        }
        indentStack.push(indent);
        expectIndentAfterLine = null;
      } else if (indent < indentStack[indentStack.length - 1]) {
        while (indentStack.length > 1 && indent < indentStack[indentStack.length - 1]) {
          indentStack.pop();
        }
        if (indent !== indentStack[indentStack.length - 1]) {
          issues.push({
            code: 'syntax_error',
            language: 'python',
            line: lineNum,
            message: `Inconsistent indentation on line ${lineNum}.`,
          });
          return issues;
        }
      } else if (indent > indentStack[indentStack.length - 1]) {
        issues.push({
          code: 'syntax_error',
          language: 'python',
          line: lineNum,
          message: `Unexpected indentation on line ${lineNum}.`,
        });
        return issues;
      }

      // Check common Python syntax mistake: `else if` instead of `elif`
      if (/^else\s+if\b/.test(trimmed)) {
        issues.push({
          code: 'syntax_error',
          language: 'python',
          line: lineNum,
          message: `Invalid Python syntax 'else if' on line ${lineNum}; use 'elif'.`,
        });
        return issues;
      }

      // Track top-level vs function body completeness
      if (indent === 0) {
        insideDefIndent = null;
        if (/^(?:async\s+)?def\s+\w+|^\s*class\s+\w+/.test(trimmed)) {
          hasDefOrClass = true;
          if (/^(?:async\s+)?def\s+\w+/.test(trimmed)) {
            insideDefIndent = 0;
          }
        } else if (
          !/^(?:import|from)\s+/.test(trimmed) &&
          !/^@/.test(trimmed) &&
          !/^["']/.test(trimmed)
        ) {
          hasTopLevelExec = true;
        }
      } else if (insideDefIndent !== null && indent > insideDefIndent) {
        defBodyCount++;
        if (
          trimmed !== 'pass' &&
          trimmed !== '...' &&
          !/^raise\s+NotImplementedError\b/.test(trimmed) &&
          !/^["']/.test(trimmed)
        ) {
          defBodyNonPlaceholderCount++;
        }
      }

      // Block header colon check
      if (PYTHON_HEADER_RE.test(trimmed)) {
        const delta = countBracketDelta(codeOnly, false, false);
        if (stack.length === 0 && delta.parens === 0 && !endsWithCodeColon(codeOnly)) {
          issues.push({
            code: 'syntax_error',
            language: 'python',
            line: lineNum,
            message: `Missing ':' at end of Python block header on line ${lineNum}.`,
          });
          return issues;
        }
        if (stack.length === 0 && endsWithCodeColon(codeOnly)) {
          expectIndentAfterLine = lineNum;
        }
      } else if (endsWithCodeColon(codeOnly) && stack.length === 0) {
        expectIndentAfterLine = lineNum;
      }
    }

    if (openContinuationDepth > 0 && stack.length === 0 && endsWithCodeColon(codeOnly)) {
      expectIndentAfterLine = lineNum;
    }
    openContinuationDepth = stack.length;
  }

  if (tripleQuote) {
    issues.push({
      code: 'syntax_error',
      language: 'python',
      line: tripleLine,
      message: `Unclosed triple-quoted string starting on line ${tripleLine}.`,
    });
    return issues;
  }

  if (stack.length > 0) {
    const unclosed = stack[stack.length - 1];
    issues.push({
      code: 'syntax_error',
      language: 'python',
      line: unclosed.line,
      message: `Unclosed '${unclosed.ch}' starting on line ${unclosed.line}.`,
    });
    return issues;
  }

  if (expectIndentAfterLine !== null) {
    issues.push({
      code: 'syntax_error',
      language: 'python',
      line: expectIndentAfterLine,
      message: `Block header on line ${expectIndentAfterLine} is missing its body.`,
    });
    return issues;
  }

  if (nonCommentLines === 0) {
    issues.push({
      code: 'empty_code_block',
      language: 'python',
      message: 'Code block contains no executable statements.',
    });
    return issues;
  }

  if (
    placeholderHits > 0 &&
    defBodyCount > 0 &&
    defBodyNonPlaceholderCount === 0
  ) {
    issues.push({
      code: 'placeholder_only',
      language: 'python',
      message: 'Function body contains only placeholder comments or pass statements.',
    });
    return issues;
  }

  if (
    hasDefOrClass &&
    defBodyCount > 0 &&
    defBodyNonPlaceholderCount === 0 &&
    !hasTopLevelExec
  ) {
    issues.push({
      code: 'placeholder_only',
      language: 'python',
      message: 'Function or class body contains only pass, ellipsis, or NotImplementedError.',
    });
    return issues;
  }

  if (hasDefOrClass && !hasTopLevelExec && !allowDefinitionOnly) {
    issues.push({
      code: 'incomplete_program',
      language: 'python',
      message:
        'Only function/class definitions were provided with no runnable top-level code calling them.',
    });
    return issues;
  }

  return issues;
}

/**
 * Lightweight, safe delimiter/string/comment balance check for brace languages
 * (JavaScript, TypeScript, Java, C/C++, Go, Rust, etc.). Does NOT execute code.
 */
export function validateBraceLanguageCode(
  code: string,
  language: string
): LunaValidationIssue[] {
  const issues: LunaValidationIssue[] = [];
  const stack: Array<{ ch: string; line: number }> = [];
  const pairs: Record<string, string> = { ')': '(', ']': '[', '}': '{' };

  let line = 1;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  let inLineComment = false;
  let inBlockComment = false;
  let placeholderHits = 0;

  for (const rawLine of code.split(/\r?\n/)) {
    if (PLACEHOLDER_LINE_RE.test(rawLine.trim())) placeholderHits++;
  }

  for (let i = 0; i < code.length; i++) {
    const ch = code[i];
    const next = code[i + 1] || '';
    const prev = i > 0 ? code[i - 1] : '';

    if (ch === '\n') {
      line++;
      inLineComment = false;
      continue;
    }

    if (inLineComment) continue;
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i++;
      }
      continue;
    }

    if (inSingle) {
      if (ch === "'" && prev !== '\\') inSingle = false;
      continue;
    }
    if (inDouble) {
      if (ch === '"' && prev !== '\\') inDouble = false;
      continue;
    }
    if (inTemplate) {
      if (ch === '`' && prev !== '\\') inTemplate = false;
      continue;
    }

    if (ch === '/' && next === '/') {
      inLineComment = true;
      i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i++;
      continue;
    }

    if (ch === "'") inSingle = true;
    else if (ch === '"') inDouble = true;
    else if (ch === '`' && (language.startsWith('js') || language.startsWith('ts') || language === 'javascript' || language === 'typescript')) {
      inTemplate = true;
    } else if (ch === '(' || ch === '[' || ch === '{') {
      stack.push({ ch, line });
    } else if (ch === ')' || ch === ']' || ch === '}') {
      const top = stack[stack.length - 1];
      if (!top || top.ch !== pairs[ch]) {
        issues.push({
          code: 'syntax_error',
          language,
          line,
          message: `Unmatched '${ch}' on line ${line}.`,
        });
        return issues;
      }
      stack.pop();
    }
  }

  if (inBlockComment) {
    issues.push({
      code: 'syntax_error',
      language,
      message: 'Unclosed block comment (/* ... */).',
    });
    return issues;
  }

  if (inSingle || inDouble || inTemplate) {
    issues.push({
      code: 'syntax_error',
      language,
      message: 'Unclosed string literal.',
    });
    return issues;
  }

  if (stack.length > 0) {
    const top = stack[stack.length - 1];
    issues.push({
      code: 'syntax_error',
      language,
      line: top.line,
      message: `Unclosed '${top.ch}' starting on line ${top.line}.`,
    });
    return issues;
  }

  const stripped = code
    .replace(/\/\/.*$/gm, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .trim();

  if (!stripped) {
    issues.push({
      code: 'empty_code_block',
      language,
      message: 'Code block contains no executable statements.',
    });
  } else if (placeholderHits > 0 && stripped.split(/\r?\n/).length <= 5) {
    issues.push({
      code: 'placeholder_only',
      language,
      message: 'Code block appears to contain only placeholder comments.',
    });
  }

  return issues;
}

/**
 * Detects intentional teaching syntax skeletons (e.g. a single header line
 * followed only by explanatory comments like `for item in iterable:\n    # code`).
 */
export function isTeachingSkeleton(block: ExtractedCodeBlock): boolean {
  if (!block.closed) return false;
  const lines = block.code.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return false;

  const isCommentLine = (line: string) =>
    /^\s*(?:#|\/\/|\/\*|\*|--)/.test(line);
  const codeLines = lines.filter((l) => !isCommentLine(l));
  const commentLines = lines.filter((l) => isCommentLine(l));

  // Single header line accompanied by explanatory comment(s), e.g.:
  // `for item in iterable:\n    # code that uses item`
  if (
    codeLines.length === 1 &&
    commentLines.length >= 1 &&
    /:\s*$/.test(codeLines[0].trim()) &&
    PYTHON_HEADER_RE.test(codeLines[0].trim())
  ) {
    return true;
  }

  // Brace-language skeleton: `if (condition) {\n    // ... }`
  if (
    codeLines.length <= 2 &&
    commentLines.length >= 1 &&
    /\{\s*\}?$/.test(codeLines[0].trim()) &&
    codeLines.slice(1).every((l) => l.trim() === '}')
  ) {
    return true;
  }

  return false;
}

/**
 * Detects known deprecated or unsafe code patterns that AST parsing alone misses.
 */
function checkCompatibilityAndSafety(
  code: string,
  language: string
): LunaValidationIssue[] {
  const issues: LunaValidationIssue[] = [];
  if (language === 'python' || language === 'py') {
    if (/\bast\.Num\b/.test(code)) {
      issues.push({
        code: 'deprecated_api',
        language: 'python',
        message:
          'Uses deprecated ast.Num (removed in Python 3.14). Use ast.Constant and isinstance(node.value, (int, float)) instead.',
      });
    }
    if (/\beval\s*\([^)]*__builtins__\s*['"]?\s*:\s*None/.test(code)) {
      issues.push({
        code: 'unsafe_pattern',
        language: 'python',
        message:
          'Restricted eval() with {"__builtins__": None} is not a secure sandbox. Use simple conditional arithmetic or a safe parser instead.',
      });
    }
  } else if (language === 'java') {
    if (/getEngineByName\s*\(\s*["'](?:JavaScript|js|nashorn)["']/i.test(code)) {
      issues.push({
        code: 'deprecated_api',
        language: 'java',
        message:
          'Uses Nashorn JavaScript ScriptEngine, which was removed in JDK 15+. Use standard Java logic instead.',
      });
    }
  }
  return issues;
}

/**
 * Validates all fenced code blocks in a Luna markdown response.
 * Normal conversational responses without code blocks pass with valid: true.
 */
export function validateLunaResponse(
  userMessage: string,
  responseText: string,
  options?: LunaValidationOptions
): LunaValidationResult {
  const blocks = extractCodeBlocks(responseText);
  if (blocks.length === 0) {
    return { valid: true, blockCount: 0, issues: [] };
  }

  const learningMode = options?.learningMode ?? false;
  const issues: LunaValidationIssue[] = [];
  const allowDefOnly = learningMode || isDefinitionOnlyRequest(userMessage);

  for (const block of blocks) {
    if (!block.closed) {
      issues.push({
        code: 'unclosed_fence',
        language: block.language || 'unknown',
        message: 'A fenced code block was not properly closed with ```.',
      });
      continue;
    }

    if (!block.code.trim()) {
      issues.push({
        code: 'empty_code_block',
        language: block.language || 'unknown',
        message: 'Code block is empty.',
      });
      continue;
    }

    // In learning/reasoning mode, exempt intentional teaching syntax skeletons.
    if (learningMode && isTeachingSkeleton(block)) {
      continue;
    }

    if (block.language === 'python' || block.language === 'py') {
      issues.push(...validatePythonCode(block.code, allowDefOnly));
      issues.push(...checkCompatibilityAndSafety(block.code, block.language));
    } else if (block.language === 'json') {
      try {
        JSON.parse(block.code);
      } catch (err: any) {
        issues.push({
          code: 'syntax_error',
          language: 'json',
          message: `Invalid JSON syntax: ${err?.message || 'parse error'}.`,
        });
      }
    } else if (BRACE_LANGUAGES.has(block.language)) {
      issues.push(...validateBraceLanguageCode(block.code, block.language));
      issues.push(...checkCompatibilityAndSafety(block.code, block.language));
    }
  }

  return {
    valid: issues.length === 0,
    blockCount: blocks.length,
    issues,
  };
}

/**
 * Builds a concise, targeted retry instruction when validation fails.
 */
export function buildValidationRetryPrompt(
  originalRequest: string,
  issues: readonly LunaValidationIssue[]
): string {
  const summary = issues.map((i) => `- [${i.language}] ${i.message}`).join('\n');
  return (
    `Your previous response failed automated code validation:\n${summary}\n\n` +
    `Please regenerate a complete, syntactically valid answer to the user's original request: "${originalRequest}". ` +
    `Fix the issues above, close all code fences, and do not leave placeholders or missing implementations.`
  );
}
