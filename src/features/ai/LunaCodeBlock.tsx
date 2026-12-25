import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Check, Copy, Play } from 'lucide-react';
import type { PlaygroundLanguage } from '../learning/CodePlaygroundModule';
import { highlightCode } from './lunaSyntaxHighlight';

interface LunaCodeBlockProps {
  children?: React.ReactNode;
  onRunInPlayground?: (code: string, language: PlaygroundLanguage) => void;
}

const LANGUAGE_TO_PLAYGROUND: Record<string, PlaygroundLanguage> = {
  js: 'javascript',
  javascript: 'javascript',
  ts: 'typescript',
  typescript: 'typescript',
  jsx: 'react',
  tsx: 'react',
  react: 'react',
  html: 'html',
  py: 'python',
  python: 'python',
  sql: 'sql',
  sqlite: 'sql',
  c: 'c',
  cpp: 'cpp',
  'c++': 'cpp',
  java: 'java',
  go: 'go',
  rs: 'rust',
  rust: 'rust',
};

function extractText(node: React.ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractText).join('');
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractText(node.props.children);
  }
  return '';
}

function extractLanguage(node: React.ReactNode): string {
  const child = Array.isArray(node) ? node[0] : node;
  if (React.isValidElement<{ className?: string }>(child)) {
    const match = /language-([a-zA-Z0-9_+#.-]+)/.exec(child.props.className || '');
    if (match) return match[1].toLowerCase();
  }
  return 'code';
}

const LunaCodeBlock: React.FC<LunaCodeBlockProps> = ({ children, onRunInPlayground }) => {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const language = extractLanguage(children);
  const rawCode = extractText(children).replace(/\n$/, '');
  const playgroundLanguage = LANGUAGE_TO_PLAYGROUND[language];
  const highlighted = useMemo(
    () => highlightCode(rawCode, language),
    [rawCode, language]
  );

  const handleCopy = async () => {
    if (!rawCode) return;
    try {
      await navigator.clipboard.writeText(rawCode);
      setCopied(true);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="my-3 max-w-full min-w-0 rounded-2xl border border-zinc-800 bg-[#09090b] overflow-hidden shadow-[0_4px_12px_-2px_rgb(0_0_0/0.35)]">
      <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-zinc-800/80 bg-zinc-950/90">
        <span className="text-[11px] font-mono font-medium uppercase tracking-[0.08em] text-zinc-400 select-none">
          {language}
        </span>
        <div className="flex items-center gap-1">
          {onRunInPlayground && playgroundLanguage && rawCode && (
            <button
              type="button"
              onClick={() => onRunInPlayground(rawCode, playgroundLanguage)}
              aria-label={`Run ${language} code in Playground`}
              title="Open in Playground"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium text-emerald-300 hover:text-emerald-200 hover:bg-emerald-500/15 active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70 transition-all duration-100"
            >
              <Play className="w-3 h-3 fill-current" />
              <span>Run</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            aria-label={copied ? 'Code copied' : `Copy ${language} code`}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium text-zinc-300 hover:text-white hover:bg-white/10 active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70 transition-all duration-100"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-emerald-400">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </div>
      <pre className="!m-0 !rounded-none !border-0 !shadow-none !bg-transparent !px-4 !py-3.5 overflow-x-auto max-w-full min-w-0">
        <code className={`language-${language}`}>{highlighted}</code>
      </pre>
    </div>
  );
};

export default LunaCodeBlock;
