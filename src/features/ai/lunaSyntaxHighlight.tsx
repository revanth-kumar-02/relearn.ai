import React from 'react';

type TokenKind = 'keyword' | 'string' | 'comment' | 'number' | 'func' | 'plain';

const TOKEN_CLASSES: Record<TokenKind, string> = {
  keyword: 'text-[#c084fc]',
  string: 'text-[#86efac]',
  comment: 'text-zinc-500 italic',
  number: 'text-[#fdba74]',
  func: 'text-[#7dd3fc]',
  plain: 'text-zinc-100',
};

const KEYWORDS_BY_FAMILY: Record<string, Set<string>> = {
  python: new Set([
    'and', 'as', 'assert', 'async', 'await', 'break', 'class', 'continue', 'def',
    'del', 'elif', 'else', 'except', 'False', 'finally', 'for', 'from', 'global',
    'if', 'import', 'in', 'is', 'lambda', 'None', 'nonlocal', 'not', 'or', 'pass',
    'raise', 'return', 'True', 'try', 'while', 'with', 'yield',
  ]),
  js: new Set([
    'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue',
    'default', 'delete', 'do', 'else', 'export', 'extends', 'false', 'finally',
    'for', 'from', 'function', 'if', 'import', 'in', 'instanceof', 'interface',
    'let', 'new', 'null', 'of', 'return', 'static', 'switch', 'this', 'throw',
    'true', 'try', 'type', 'typeof', 'undefined', 'var', 'void', 'while',
  ]),
  c_like: new Set([
    'auto', 'bool', 'boolean', 'break', 'case', 'catch', 'char', 'class', 'const',
    'continue', 'default', 'do', 'double', 'else', 'enum', 'extends', 'false',
    'final', 'finally', 'float', 'fn', 'for', 'func', 'go', 'if', 'impl', 'import',
    'in', 'include', 'int', 'interface', 'let', 'long', 'match', 'mut', 'namespace',
    'new', 'null', 'package', 'private', 'protected', 'pub', 'public', 'return',
    'short', 'static', 'string', 'String', 'struct', 'switch', 'this', 'throw',
    'true', 'try', 'typedef', 'using', 'var', 'void', 'while',
  ]),
  sql: new Set([
    'SELECT', 'FROM', 'WHERE', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE',
    'CREATE', 'TABLE', 'DROP', 'ALTER', 'JOIN', 'LEFT', 'RIGHT', 'INNER', 'ON',
    'GROUP', 'BY', 'ORDER', 'ASC', 'DESC', 'LIMIT', 'AS', 'AND', 'OR', 'NOT',
    'NULL', 'IS', 'IN', 'LIKE', 'DISTINCT', 'COUNT', 'SUM', 'AVG', 'MIN', 'MAX',
    'select', 'from', 'where', 'insert', 'into', 'values', 'update', 'set', 'delete',
    'create', 'table', 'drop', 'alter', 'join', 'left', 'right', 'inner', 'on',
    'group', 'by', 'order', 'asc', 'desc', 'limit', 'as', 'and', 'or', 'not',
    'null', 'is', 'in', 'like', 'distinct', 'count', 'sum', 'avg', 'min', 'max',
  ]),
};

function getFamily(language: string): 'python' | 'js' | 'c_like' | 'sql' | null {
  const l = language.toLowerCase();
  if (l === 'python' || l === 'py') return 'python';
  if (['js', 'javascript', 'jsx', 'ts', 'typescript', 'tsx', 'react'].includes(l)) return 'js';
  if (['java', 'c', 'cpp', 'c++', 'cs', 'csharp', 'go', 'rust', 'rs'].includes(l)) return 'c_like';
  if (l === 'sql' || l === 'sqlite') return 'sql';
  return null;
}

/**
 * Lightweight, zero-dependency syntax highlighter returning safe React nodes
 * (never uses dangerouslySetInnerHTML).
 */
export function highlightCode(code: string, language: string): React.ReactNode {
  const family = getFamily(language);
  if (!family) return code;

  const keywords = KEYWORDS_BY_FAMILY[family];
  const nodes: React.ReactNode[] = [];
  const len = code.length;
  let i = 0;
  let plainBuf = '';
  let key = 0;

  const flushPlain = () => {
    if (plainBuf) {
      nodes.push(plainBuf);
      plainBuf = '';
    }
  };

  const pushToken = (kind: TokenKind, text: string) => {
    flushPlain();
    nodes.push(
      <span key={key++} className={TOKEN_CLASSES[kind]}>
        {text}
      </span>
    );
  };

  while (i < len) {
    const ch = code[i];
    const next = code[i + 1] || '';

    // Comments
    if (family === 'python' && ch === '#') {
      let end = code.indexOf('\n', i);
      if (end === -1) end = len;
      pushToken('comment', code.slice(i, end));
      i = end;
      continue;
    }
    if (family === 'sql' && ch === '-' && next === '-') {
      let end = code.indexOf('\n', i);
      if (end === -1) end = len;
      pushToken('comment', code.slice(i, end));
      i = end;
      continue;
    }
    if ((family === 'js' || family === 'c_like') && ch === '/' && next === '/') {
      let end = code.indexOf('\n', i);
      if (end === -1) end = len;
      pushToken('comment', code.slice(i, end));
      i = end;
      continue;
    }
    if ((family === 'js' || family === 'c_like' || family === 'sql') && ch === '/' && next === '*') {
      const endIdx = code.indexOf('*/', i + 2);
      const end = endIdx === -1 ? len : endIdx + 2;
      pushToken('comment', code.slice(i, end));
      i = end;
      continue;
    }

    // Triple-quoted Python strings
    if (family === 'python') {
      const three = code.slice(i, i + 3);
      if (three === '"""' || three === "'''") {
        const endIdx = code.indexOf(three, i + 3);
        const end = endIdx === -1 ? len : endIdx + 3;
        pushToken('string', code.slice(i, end));
        i = end;
        continue;
      }
    }

    // Quoted strings (and JS/TS template literals)
    if (ch === '"' || ch === "'" || (family === 'js' && ch === '`')) {
      const quote = ch;
      let j = i + 1;
      while (j < len) {
        if (code[j] === '\\') {
          j += 2;
          continue;
        }
        if (code[j] === quote) {
          j++;
          break;
        }
        j++;
      }
      pushToken('string', code.slice(i, j));
      i = j;
      continue;
    }

    // Numbers
    if (ch >= '0' && ch <= '9' && (i === 0 || !/[A-Za-z0-9_]/.test(code[i - 1]))) {
      let j = i + 1;
      while (j < len && /[0-9._xXbBoOa-fA-F]/.test(code[j])) j++;
      pushToken('number', code.slice(i, j));
      i = j;
      continue;
    }

    // Identifiers (keywords / function calls)
    if (/[A-Za-z_]/.test(ch)) {
      let j = i + 1;
      while (j < len && /[A-Za-z0-9_]/.test(code[j])) j++;
      const word = code.slice(i, j);
      if (keywords.has(word)) {
        pushToken('keyword', word);
      } else if (code[j] === '(') {
        pushToken('func', word);
      } else {
        plainBuf += word;
      }
      i = j;
      continue;
    }

    plainBuf += ch;
    i++;
  }

  flushPlain();
  return nodes;
}
