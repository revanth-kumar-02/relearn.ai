import React, { useState, useEffect, useRef } from 'react';
import { 
  Play, 
  RotateCcw, 
  Terminal, 
  Sparkles, 
  Copy, 
  Check, 
  Maximize2, 
  Minimize2, 
  Code2, 
  Eye, 
  Bug, 
  Zap, 
  HelpCircle,
  Database,
  Trash2,
  CheckCircle2,
  Loader2,
  ChevronDown
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { generateAI } from '../../services/ai/pipeline';
import { sanitizeInput } from '../../utils/sanitize';
import { useAuth } from '../../contexts/AuthContext';
import { addActivity } from '../../services/api/dataService';
import { triggerHaptic } from '../../utils/haptics';
import { executeCode, installPythonPackages } from '../../services/compiler/codeExecutionService';
import { ViewportToolbar } from './ViewportToolbar';
import {
  VIEWPORT_PRESETS,
  getOrientedDimensions,
  type ViewportCategory,
  type ViewportOrientation,
  type ViewportZoom,
  type ViewportDiagnostics,
} from './viewportPresets';

export type PlaygroundLanguage = 'javascript' | 'html' | 'python' | 'sql' | 'rust' | 'cpp';

interface ConsoleLog {
  id: string;
  type: 'log' | 'info' | 'warn' | 'error';
  message: string;
  timestamp: string;
}

interface CodePlaygroundProps {
  initialCode?: string;
  initialLanguage?: PlaygroundLanguage;
  topic?: string;
  title?: string;
  onCodeChange?: (code: string) => void;
  readOnly?: boolean;
}

const DEFAULT_SNIPPETS: Record<PlaygroundLanguage, string> = {
  javascript: '',
  html: '',
  python: '',
  sql: '',
  rust: '',
  cpp: ''
};

export const CodePlaygroundModule: React.FC<CodePlaygroundProps> = ({
  initialCode,
  initialLanguage = 'javascript',
  topic = 'General Practice',
  title = 'Interactive Editor',
  onCodeChange,
  readOnly = false,
}) => {
  const { user } = useAuth();
  const [language, setLanguage] = useState<PlaygroundLanguage>(initialLanguage);
  const [code, setCode] = useState<string>(initialCode || DEFAULT_SNIPPETS[initialLanguage]);
  const [logs, setLogs] = useState<ConsoleLog[]>([]);
  const [activeTab, setActiveTab] = useState<'console' | 'preview'>('console');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [executionTime, setExecutionTime] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [sqlResult, setSqlResult] = useState<any[] | null>(null);
  const [chartImages, setChartImages] = useState<string[]>([]);
  const [isRunning, setIsRunning] = useState(false);

  // Python dependency management state (tracked from real Pyodide loadedPackages)
  const [pyPkgInput, setPyPkgInput] = useState<string>('');
  const [installedPyPackages, setInstalledPyPackages] = useState<string[]>([]);
  const [isInstallingPyPkg, setIsInstallingPyPkg] = useState<boolean>(false);
  const [pyInstallStatus, setPyInstallStatus] = useState<string | null>(null);

  // AI Assistant states
  const [showAiMenu, setShowAiMenu] = useState(false);
  const [aiPromptType, setAiPromptType] = useState<'explain' | 'debug' | 'optimize' | 'tests' | null>(null);
  const [aiResponse, setAiResponse] = useState<string | null>(null);
  const [isAiLoading, setIsAiLoading] = useState(false);

  const [htmlSrcDoc, setHtmlSrcDoc] = useState<string>('');
  const previewFrameRef = useRef<HTMLIFrameElement>(null);
  const previewStageRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const isHtmlPreviewFullscreen = isFullscreen && language === 'html' && activeTab === 'preview';

  // Responsive Viewport Testing state (scoped to HTML preview)
  const [vpCategory, setVpCategory] = useState<ViewportCategory>('responsive');
  const [vpPresetId, setVpPresetId] = useState<string>('mobile-std');
  const [vpWidth, setVpWidth] = useState<number>(375);
  const [vpHeight, setVpHeight] = useState<number>(812);
  const [vpOrientation, setVpOrientation] = useState<ViewportOrientation>('portrait');
  const [vpZoom, setVpZoom] = useState<ViewportZoom>('fit');
  const [stageSize, setStageSize] = useState<{ width: number; height: number }>({ width: 800, height: 500 });
  const [vpDiagnostics, setVpDiagnostics] = useState<ViewportDiagnostics | null>(null);

  // Track available preview stage dimensions for 'fit' zoom calculation
  useEffect(() => {
    const el = previewStageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) {
        setStageSize({ width: rect.width, height: rect.height });
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [language, activeTab, isFullscreen]);

  const effectiveScale = React.useMemo(() => {
    if (vpCategory === 'responsive') return 1;
    if (vpZoom !== 'fit') return vpZoom;
    const pad = isHtmlPreviewFullscreen ? 32 : 24;
    const availW = Math.max(200, stageSize.width - pad);
    const availH = Math.max(200, stageSize.height - pad);
    return Math.min(1, availW / vpWidth, availH / vpHeight);
  }, [vpCategory, vpZoom, stageSize, vpWidth, vpHeight, isHtmlPreviewFullscreen]);

  const handleSelectCategory = (cat: ViewportCategory) => {
    setVpCategory(cat);
    if (cat === 'responsive' || cat === 'custom') return;
    const first = VIEWPORT_PRESETS.find((p) => p.category === cat);
    if (first) {
      setVpPresetId(first.id);
      setVpWidth(first.width);
      setVpHeight(first.height);
      setVpOrientation(first.width <= first.height ? 'portrait' : 'landscape');
    }
  };

  const handleSelectPreset = (id: string) => {
    const preset = VIEWPORT_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    setVpPresetId(preset.id);
    setVpWidth(preset.width);
    setVpHeight(preset.height);
    setVpOrientation(preset.width <= preset.height ? 'portrait' : 'landscape');
  };

  const handleCustomSizeChange = (w: number, h: number) => {
    setVpCategory('custom');
    setVpWidth(w);
    setVpHeight(h);
    setVpOrientation(w <= h ? 'portrait' : 'landscape');
  };

  const handleToggleOrientation = () => {
    const next: ViewportOrientation = vpOrientation === 'portrait' ? 'landscape' : 'portrait';
    const oriented = getOrientedDimensions(vpWidth, vpHeight, next);
    setVpOrientation(next);
    setVpWidth(oriented.width);
    setVpHeight(oriented.height);
  };

  const handleResetViewport = () => {
    setVpCategory('responsive');
    setVpZoom('fit');
  };

  // Exit fullscreen mode with Escape key
  useEffect(() => {
    if (!isFullscreen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFullscreen]);

  useEffect(() => {
    if (initialCode) {
      setCode(initialCode);
    }
  }, [initialCode]);

  useEffect(() => {
    if (initialLanguage) {
      setLanguage(initialLanguage);
      if (initialLanguage === 'html') {
        setActiveTab('preview');
      }
    }
  }, [initialLanguage]);

  const handleLanguageChange = (newLang: PlaygroundLanguage) => {
    triggerHaptic('light');
    setLanguage(newLang);
    setCode(DEFAULT_SNIPPETS[newLang]);
    setLogs([]);
    setSqlResult(null);
    if (newLang === 'html') {
      setActiveTab('preview');
    } else {
      setActiveTab('console');
    }
    if (onCodeChange) onCodeChange(DEFAULT_SNIPPETS[newLang]);
  };

  const handleCodeChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setCode(val);
    if (onCodeChange) onCodeChange(val);
  };

  // Keyboard shortcut: Cmd/Ctrl + Enter to run code, Tab for 2-space indent
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      runCode();
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const start = e.currentTarget.selectionStart;
      const end = e.currentTarget.selectionEnd;
      const newCode = code.substring(0, start) + '  ' + code.substring(end);
      setCode(newCode);
      if (onCodeChange) onCodeChange(newCode);
      setTimeout(() => {
        if (textareaRef.current) {
          textareaRef.current.selectionStart = textareaRef.current.selectionEnd = start + 2;
        }
      }, 0);
    }
  };

  const handleInstallPackages = async (rawList?: string) => {
    const raw = (rawList ?? pyPkgInput).trim();
    if (!raw || isInstallingPyPkg) return;
    const pkgs = raw
      .replace(/^!?\s*pip3?\s+install\s+/i, '')
      .split(/[\s,]+/)
      .map(s => s.trim())
      .filter(Boolean);
    if (pkgs.length === 0) return;

    setActiveTab('console');
    setIsInstallingPyPkg(true);
    setPyInstallStatus(`Installing ${pkgs.join(', ')}...`);
    setLogs(prev => [
      ...prev,
      {
        id: crypto.randomUUID(),
        type: 'info',
        message: `[Pyodide] Installing packages: ${pkgs.join(', ')}`,
        timestamp: new Date().toLocaleTimeString(),
      },
    ]);

    const res = await installPythonPackages(pkgs, (progressMsg) => {
      setPyInstallStatus(progressMsg);
    });

    if (res.loadedPackages.length > 0) {
      setInstalledPyPackages(res.loadedPackages);
    }

    const newLogs: ConsoleLog[] = [];
    if (res.installed.length > 0) {
      newLogs.push({
        id: crypto.randomUUID(),
        type: 'log',
        message: `[Pyodide] Ready: ${res.installed.join(', ')}`,
        timestamp: new Date().toLocaleTimeString(),
      });
    }
    for (const fail of res.failed) {
      newLogs.push({
        id: crypto.randomUUID(),
        type: 'error',
        message: `[Pyodide] Failed to install "${fail.name}": ${fail.error}`,
        timestamp: new Date().toLocaleTimeString(),
      });
    }
    setLogs(prev => [...prev, ...newLogs]);
    setPyInstallStatus(null);
    setIsInstallingPyPkg(false);
    if (!rawList) setPyPkgInput('');
  };

  const runCode = async () => {
    if (isRunning) return;
    triggerHaptic('medium');
    setIsRunning(true);
    const startTime = performance.now();
    setLogs([]);
    setSqlResult(null);
    setChartImages([]);

    if (!code.trim()) {
      setLogs([{
        id: crypto.randomUUID(),
        type: 'info',
        message: 'Empty buffer. Type some code and click Run.',
        timestamp: new Date().toLocaleTimeString(),
      }]);
      setIsRunning(false);
      return;
    }

    // HTML Rendering in sandboxed client iframe (opaque origin + strict CSP)
    if (language === 'html') {
      setActiveTab('preview');
      const cspMeta = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline' https:; font-src https: data:; script-src 'unsafe-inline'; img-src https: data: blob:; connect-src 'none';">`;
      const consoleBridge = `
        <script>
          const _log = console.log;
          const _error = console.error;
          const _warn = console.warn;
          console.log = function(...args) {
            window.parent.postMessage({ type: 'CONSOLE_LOG', level: 'log', message: args.join(' ') }, '*');
            _log.apply(console, args);
          };
          console.error = function(...args) {
            window.parent.postMessage({ type: 'CONSOLE_LOG', level: 'error', message: args.join(' ') }, '*');
            _error.apply(console, args);
          };
          console.warn = function(...args) {
            window.parent.postMessage({ type: 'CONSOLE_LOG', level: 'warn', message: args.join(' ') }, '*');
            _warn.apply(console, args);
          };
          window.onerror = function(msg, url, line) {
            window.parent.postMessage({ type: 'CONSOLE_LOG', level: 'error', message: msg + ' (Line: ' + line + ')' }, '*');
          };
          (function() {
            var rafId = null;
            function reportMetrics() {
              if (rafId) cancelAnimationFrame(rafId);
              rafId = requestAnimationFrame(function() {
                var vw = window.innerWidth;
                var vh = window.innerHeight;
                var doc = document.documentElement;
                var sw = doc ? doc.scrollWidth : vw;
                var sh = doc ? doc.scrollHeight : vh;
                var hasOverflow = sw > vw + 1;
                var overflowing = [];
                if (hasOverflow && document.body) {
                  var nodes = document.body.querySelectorAll('*');
                  var limit = Math.min(nodes.length, 1500);
                  for (var i = 0; i < limit && overflowing.length < 5; i++) {
                    var el = nodes[i];
                    var r = el.getBoundingClientRect();
                    if (r.width > 0 && r.right > vw + 1) {
                      var tag = el.tagName.toLowerCase();
                      var cls = typeof el.className === 'string' && el.className.trim()
                        ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.')
                        : '';
                      overflowing.push(tag + (el.id ? '#' + el.id : cls));
                    }
                  }
                }
                window.parent.postMessage({
                  type: 'VIEWPORT_METRICS',
                  viewportWidth: vw,
                  viewportHeight: vh,
                  scrollWidth: sw,
                  scrollHeight: sh,
                  hasOverflow: hasOverflow,
                  overflowingSelectors: overflowing
                }, '*');
              });
            }
            window.addEventListener('load', reportMetrics);
            window.addEventListener('resize', reportMetrics);
            if (typeof ResizeObserver !== 'undefined' && document.documentElement) {
              new ResizeObserver(reportMetrics).observe(document.documentElement);
            }
          })();
        </script>
      `;
      setHtmlSrcDoc(`${cspMeta}${consoleBridge}${code}`);
      setExecutionTime(Number((performance.now() - startTime).toFixed(1)));
      setIsRunning(false);
      return;
    }

    // JavaScript isolated Web Worker execution (no DOM/localStorage/network, 5s timeout)
    if (language === 'javascript') {
      setActiveTab('console');
      const newLogs: ConsoleLog[] = [];
      try {
        const result = await executeCode({ language: 'javascript', code });
        if (result.stdout) {
          for (const l of result.stdout.split('\n')) {
            if (l.trim()) {
              newLogs.push({
                id: crypto.randomUUID(),
                type: 'log',
                message: l,
                timestamp: new Date().toLocaleTimeString(),
              });
            }
          }
        }
        if (result.stderr) {
          for (const l of result.stderr.split('\n')) {
            if (l.trim()) {
              newLogs.push({
                id: crypto.randomUUID(),
                type: 'error',
                message: l,
                timestamp: new Date().toLocaleTimeString(),
              });
            }
          }
        }
        if (newLogs.length === 0) {
          newLogs.push({
            id: crypto.randomUUID(),
            type: 'info',
            message: 'Program completed with no output.',
            timestamp: new Date().toLocaleTimeString(),
          });
        }
        setExecutionTime(result.executionTimeMs);
      } catch (err: any) {
        newLogs.push({
          id: crypto.randomUUID(),
          type: 'error',
          message: `Execution Error: ${err?.message || err}`,
          timestamp: new Date().toLocaleTimeString(),
        });
        setExecutionTime(Number((performance.now() - startTime).toFixed(1)));
      }

      setLogs(newLogs);
      setIsRunning(false);

      if (user?.id) {
        addActivity(user.id, {
          id: crypto.randomUUID(),
          title: `Ran code in Playground: ${topic}`,
          time: new Date().toISOString(),
          icon: 'code',
          color: 'text-indigo-500',
          bg: 'bg-indigo-500/10',
        });
      }
      return;
    }

    // SQL Relational Engine (SQLite-WASM in Web Worker)
    if (language === 'sql') {
      setActiveTab('console');
      const newLogs: ConsoleLog[] = [
        {
          id: crypto.randomUUID(),
          type: 'info',
          message: 'Executing SQL query in SQLite-WASM...',
          timestamp: new Date().toLocaleTimeString(),
        },
      ];
      setLogs(newLogs);

      try {
        const result = await executeCode({ language: 'sql', code });
        if (result.rows && result.rows.length > 0) {
          setSqlResult(result.rows);
          newLogs.push({
            id: crypto.randomUUID(),
            type: 'log',
            message: `Query completed: ${result.rows.length} rows returned.`,
            timestamp: new Date().toLocaleTimeString(),
          });
        } else if (result.stdout) {
          newLogs.push({
            id: crypto.randomUUID(),
            type: 'log',
            message: result.stdout,
            timestamp: new Date().toLocaleTimeString(),
          });
        }
        if (result.stderr) {
          newLogs.push({
            id: crypto.randomUUID(),
            type: 'error',
            message: result.stderr,
            timestamp: new Date().toLocaleTimeString(),
          });
        }
        setExecutionTime(result.executionTimeMs);
      } catch (err: any) {
        newLogs.push({
          id: crypto.randomUUID(),
          type: 'error',
          message: `SQL Error: ${err?.message || err}`,
          timestamp: new Date().toLocaleTimeString(),
        });
        setExecutionTime(Number((performance.now() - startTime).toFixed(1)));
      }

      setLogs([...newLogs]);
      setIsRunning(false);
      return;
    }

    // Python, Rust, C++ (Real Sandboxed / Server Execution)
    if (language === 'python' || language === 'rust' || language === 'cpp') {
      setActiveTab('console');
      const langLabel = language === 'python' ? 'Python 3' : language === 'rust' ? 'Rust (rustc)' : 'C++20 (GCC)';
      const newLogs: ConsoleLog[] = [
        {
          id: crypto.randomUUID(),
          type: 'info',
          message: `Compiling & executing ${langLabel}...`,
          timestamp: new Date().toLocaleTimeString(),
        },
      ];
      setLogs(newLogs);

      try {
        const result = await executeCode({
          language,
          code,
        });

        if (result.images && result.images.length > 0) {
          setChartImages(result.images);
        }
        if (result.loadedPackages && result.loadedPackages.length > 0) {
          setInstalledPyPackages(result.loadedPackages);
        }

        if (result.stdout) {
          const lines = result.stdout.split('\n');
          for (const l of lines) {
            if (l.trim()) {
              newLogs.push({
                id: crypto.randomUUID(),
                type: 'log',
                message: l,
                timestamp: new Date().toLocaleTimeString(),
              });
            }
          }
        }

        if (result.stderr) {
          const lines = result.stderr.split('\n');
          for (const l of lines) {
            if (l.trim()) {
              newLogs.push({
                id: crypto.randomUUID(),
                type: 'error',
                message: l,
                timestamp: new Date().toLocaleTimeString(),
              });
            }
          }
        }

        if (!result.stdout && !result.stderr) {
          newLogs.push({
            id: crypto.randomUUID(),
            type: 'log',
            message: `Process completed with exit code ${result.exitCode} (${result.runner})`,
            timestamp: new Date().toLocaleTimeString(),
          });
        }
      } catch (err: any) {
        newLogs.push({
          id: crypto.randomUUID(),
          type: 'error',
          message: `Execution failed: ${err?.message || err}`,
          timestamp: new Date().toLocaleTimeString(),
        });
      }

      setLogs([...newLogs]);
      setExecutionTime(Number((performance.now() - startTime).toFixed(1)));
      setIsRunning(false);
    }
  };

  // Iframe console & viewport diagnostics listener
  useEffect(() => {
    const handleMessage = (e: MessageEvent) => {
      if (e.data && e.data.type === 'CONSOLE_LOG') {
        setLogs(prev => [
          ...prev,
          {
            id: crypto.randomUUID(),
            type: e.data.level || 'log',
            message: e.data.message,
            timestamp: new Date().toLocaleTimeString(),
          },
        ]);
      } else if (e.data && e.data.type === 'VIEWPORT_METRICS') {
        setVpDiagnostics({
          viewportWidth: Number(e.data.viewportWidth) || 0,
          viewportHeight: Number(e.data.viewportHeight) || 0,
          scrollWidth: Number(e.data.scrollWidth) || 0,
          scrollHeight: Number(e.data.scrollHeight) || 0,
          hasOverflow: Boolean(e.data.hasOverflow),
          overflowingSelectors: Array.isArray(e.data.overflowingSelectors) ? e.data.overflowingSelectors : [],
        });
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  const handleCopy = () => {
    triggerHaptic('light');
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleReset = () => {
    triggerHaptic('light');
    setCode(DEFAULT_SNIPPETS[language]);
    setLogs([]);
    setSqlResult(null);
    if (onCodeChange) onCodeChange(DEFAULT_SNIPPETS[language]);
  };

  // AI Assistant action
  const askAiMentor = async (type: 'explain' | 'debug' | 'optimize' | 'tests') => {
    triggerHaptic('light');
    setAiPromptType(type);
    setIsAiLoading(true);
    setAiResponse(null);
    setShowAiMenu(false);

    const prompts = {
      explain: `Explain what this code does in plain English:
1. **Overview** (1–2 sentences on the goal).
2. **Step-by-step** (short bullet points per logical block — do NOT use markdown tables or HTML <br> tags).
3. **Key Takeaway** (time/space complexity or main concept in 1 sentence).`,
      debug: `Check if this code has any actual syntax errors, runtime bugs, or logic flaws. If the code is already correct, state "No bugs found." first, then optionally list up to 2 brief edge-case notes (e.g. empty input). Do NOT invent problems or use markdown tables.`,
      optimize: `Suggest 2–3 concrete improvements for readability, edge-case safety, or performance, followed by a clean refactored snippet. Do NOT use markdown tables.`,
      tests: `Provide 3 practical test cases (normal, edge case, error/empty case) with expected outputs in a clean fenced code block.`,
    };

    const prompt = `${prompts[type]}
Language: ${language}

\`\`\`${language}
${code.slice(0, 4000)}
\`\`\``;

    try {
      const response = await generateAI({
        task: 'chatbot',
        prompt,
        systemPrompt: 'You are a concise, practical coding mentor. Write clean Markdown using short headings, bullet points, and fenced code blocks. Never output wide Markdown tables or raw HTML tags like <br>.',
        options: { temperature: 0.2 },
      });

      setAiResponse(response.text || 'No response generated.');
    } catch (err: any) {
      setAiResponse(`AI Assistant unavailable: ${err?.message || 'Please try again.'}`);
    } finally {
      setIsAiLoading(false);
    }
  };

  const lineCount = code ? code.split('\n').length : 1;

  return (
    <div className={`flex flex-col bg-stone-900 border border-stone-800 overflow-hidden shadow-xl transition-all ${
      isFullscreen ? 'fixed inset-0 z-50 rounded-none border-0' : 'w-full rounded-2xl'
    }`}>
      {/* Top Header: Minimal Full-Screen Preview Bar OR Full Editor Toolbar */}
      {isHtmlPreviewFullscreen ? (
        <div className="flex items-center justify-between px-3 sm:px-4 py-2 bg-stone-950 border-b border-stone-800/80 gap-2 flex-shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-stone-200">
              <Eye size={13} className="text-emerald-400" />
              <span>Full-Screen Preview</span>
            </span>
            {executionTime !== null && (
              <span className="text-[11px] font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded">
                {executionTime}ms
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={runCode}
              disabled={isRunning}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white rounded-lg text-xs font-bold transition-all shadow-sm disabled:opacity-50"
              title="Re-run Website (Ctrl + Enter)"
            >
              {isRunning ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} fill="currentColor" />}
              <span>Run</span>
            </button>

            <button
              onClick={() => setIsFullscreen(false)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-stone-800 hover:bg-stone-700 active:scale-95 text-stone-100 border border-stone-700 rounded-lg text-xs font-semibold transition-all"
              title="Exit Full-Screen Preview (Esc)"
              aria-label="Exit Full-Screen Preview"
            >
              <Minimize2 size={13} />
              <span>Exit Preview</span>
              <kbd className="hidden sm:inline text-[10px] font-mono text-stone-400 bg-stone-900 px-1.5 py-0.5 rounded border border-stone-700">Esc</kbd>
            </button>
          </div>
        </div>
      ) : (
      <div className="flex flex-wrap items-center justify-between px-3 sm:px-4 py-2.5 bg-stone-950 border-b border-stone-800/80 gap-2 flex-shrink-0">
        {/* Languages */}
        <div className="flex items-center gap-1 bg-stone-900/80 p-0.5 rounded-lg border border-stone-800/80">
          {(['javascript', 'html', 'python', 'sql', 'rust', 'cpp'] as PlaygroundLanguage[]).map(lang => (
            <button
              key={lang}
              onClick={() => handleLanguageChange(lang)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-mono font-semibold transition-all ${
                language === lang
                  ? 'bg-primary text-white shadow-sm'
                  : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              {lang === 'javascript' ? 'JS' : lang === 'rust' ? 'Rust' : lang === 'cpp' ? 'C++' : lang.toUpperCase()}
            </button>
          ))}
        </div>

        {/* Primary Actions */}
        <div className="flex items-center gap-2">
          {/* AI Assistant Menu Toggle */}
          <div className="relative">
            <button
              onClick={() => setShowAiMenu(!showAiMenu)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 text-xs font-semibold transition-colors"
              title="AI Code Mentor"
            >
              <Sparkles size={13} className="text-amber-400" />
              <span className="hidden sm:inline">Assist</span>
              <ChevronDown size={12} className="text-stone-400" />
            </button>

            <AnimatePresence>
              {showAiMenu && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 6 }}
                  className="absolute right-0 top-full mt-1.5 w-36 bg-stone-900 border border-stone-800 rounded-xl shadow-xl p-1 z-30 space-y-0.5"
                >
                  <button
                    onClick={() => askAiMentor('explain')}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs text-stone-300 hover:bg-stone-800 rounded-lg text-left"
                  >
                    <HelpCircle size={13} className="text-primary" />
                    <span>Explain</span>
                  </button>
                  <button
                    onClick={() => askAiMentor('debug')}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs text-stone-300 hover:bg-stone-800 rounded-lg text-left"
                  >
                    <Bug size={13} className="text-amber-400" />
                    <span>Find Bugs</span>
                  </button>
                  <button
                    onClick={() => askAiMentor('optimize')}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs text-stone-300 hover:bg-stone-800 rounded-lg text-left"
                  >
                    <Zap size={13} className="text-emerald-400" />
                    <span>Optimize</span>
                  </button>
                  <button
                    onClick={() => askAiMentor('tests')}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs text-stone-300 hover:bg-stone-800 rounded-lg text-left"
                  >
                    <CheckCircle2 size={13} className="text-cyan-400" />
                    <span>Unit Tests</span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Run Button */}
          <button
            onClick={runCode}
            disabled={isRunning}
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white rounded-lg text-xs font-bold transition-all shadow-sm disabled:opacity-50"
            title="Execute Code (Ctrl + Enter)"
          >
            {isRunning ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <Play size={13} fill="currentColor" />
            )}
            <span>Run</span>
          </button>

          {/* Icon Utilities */}
          <div className="flex items-center gap-0.5 pl-1 border-l border-stone-800">
            <button
              onClick={handleCopy}
              className="p-1.5 text-stone-400 hover:text-stone-200 rounded-md hover:bg-stone-800/80 transition-colors"
              title="Copy Code"
            >
              {copied ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
            </button>
            <button
              onClick={handleReset}
              className="p-1.5 text-stone-400 hover:text-stone-200 rounded-md hover:bg-stone-800/80 transition-colors"
              title="Reset Buffer"
            >
              <RotateCcw size={14} />
            </button>
            <button
              onClick={() => {
                if (language === 'html' && !isFullscreen) {
                  setActiveTab('preview');
                }
                setIsFullscreen(!isFullscreen);
              }}
              className="p-1.5 text-stone-400 hover:text-stone-200 rounded-md hover:bg-stone-800/80 transition-colors"
              title={
                isFullscreen
                  ? 'Exit Fullscreen (Esc)'
                  : language === 'html'
                  ? 'Full-Screen Preview'
                  : 'Fullscreen'
              }
              aria-label={
                isFullscreen
                  ? 'Exit Fullscreen'
                  : language === 'html'
                  ? 'Full-Screen Preview'
                  : 'Fullscreen'
              }
            >
              {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            </button>
          </div>
        </div>
      </div>
      )}

      {/* Main Split Grid: Code Editor (Left) & Output Console / Preview (Right) */}
      <div
        className={`grid divide-stone-800 ${
          isHtmlPreviewFullscreen
            ? 'grid-cols-1 flex-1 min-h-0'
            : isFullscreen
            ? 'grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x flex-1 min-h-0'
            : 'grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x h-[540px]'
        }`}
      >
        {/* Editor Buffer (hidden in HTML Full-Screen Preview without unmounting state) */}
        <div className={`flex-col h-full min-h-0 bg-stone-950/60 overflow-hidden ${isHtmlPreviewFullscreen ? 'hidden' : 'flex'}`}>
          <div className="flex items-center justify-between px-3 py-1.5 bg-stone-950/80 border-b border-stone-800/60 text-[10px] font-mono text-stone-500 flex-shrink-0">
            <span>Buffer: {language}</span>
            <span>{lineCount}L • {code.length}C</span>
          </div>

          {/* Python Dependency Bar (separated from Python source code) */}
          {language === 'python' && (
            <div className="px-2.5 py-1.5 bg-stone-950/90 border-b border-stone-800/60 flex flex-wrap items-center justify-between gap-1.5 text-[10px] font-mono flex-shrink-0">
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-stone-400 font-semibold mr-0.5">Packages:</span>
                {(['numpy', 'pandas', 'matplotlib', 'seaborn', 'sympy', 'scikit-learn'] as const).map((pkg) => {
                  const isInstalled = installedPyPackages.some(
                    (p) => p.toLowerCase() === pkg || (pkg === 'scikit-learn' && p.toLowerCase() === 'scikit_learn')
                  );
                  return (
                    <button
                      key={pkg}
                      type="button"
                      disabled={isInstallingPyPkg || isInstalled}
                      onClick={() => handleInstallPackages(pkg)}
                      title={isInstalled ? `${pkg} is installed in Pyodide` : `Install ${pkg} via Pyodide/micropip`}
                      className={`px-1.5 py-0.5 rounded border transition-colors ${
                        isInstalled
                          ? 'bg-emerald-950/60 border-emerald-700/60 text-emerald-300 cursor-default'
                          : 'bg-stone-900 border-stone-800 text-stone-300 hover:border-primary hover:text-white disabled:opacity-50'
                      }`}
                    >
                      {isInstalled ? `✓ ${pkg}` : `+ ${pkg}`}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1">
                <input
                  type="text"
                  value={pyPkgInput}
                  onChange={(e) => setPyPkgInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleInstallPackages();
                    }
                  }}
                  placeholder="pkg1 pkg2..."
                  aria-label="Python packages to install"
                  className="w-28 bg-stone-900 border border-stone-800 text-stone-200 rounded px-1.5 py-0.5 text-[10px] outline-none focus:border-primary"
                />
                <button
                  type="button"
                  disabled={isInstallingPyPkg || !pyPkgInput.trim()}
                  onClick={() => handleInstallPackages()}
                  className="px-2 py-0.5 rounded bg-primary hover:bg-primary/90 text-white font-semibold disabled:opacity-40"
                >
                  {isInstallingPyPkg ? 'Installing...' : 'Install'}
                </button>
              </div>

              {pyInstallStatus && (
                <div className="w-full text-[10px] text-amber-300 truncate">{pyInstallStatus}</div>
              )}
            </div>
          )}

          <div className="flex flex-1 min-h-0 overflow-y-auto font-mono text-xs sm:text-sm items-start">
            {/* Line numbers */}
            <div className="py-3 px-2 bg-stone-950/40 select-none text-stone-600 text-right font-mono text-xs w-10 flex-shrink-0 border-r border-stone-800/40 min-h-full">
              {Array.from({ length: Math.max(lineCount, 20) }).map((_, i) => (
                <div key={i} className="leading-6">
                  {i + 1}
                </div>
              ))}
            </div>

            {/* Code Textarea */}
            <textarea
              ref={textareaRef}
              value={code}
              onChange={handleCodeChange}
              onKeyDown={handleKeyDown}
              readOnly={readOnly}
              spellCheck={false}
              rows={Math.max(lineCount, 20)}
              className="flex-1 p-3 bg-transparent text-stone-100 resize-none outline-none leading-6 font-mono selection:bg-primary/30 w-full overflow-x-auto overflow-y-hidden whitespace-pre tab-2 min-h-full"
              placeholder={
                language === 'html'
                  ? '<!-- Write HTML/CSS/JS here... -->'
                  : language === 'python'
                  ? '# Write Python 3 code here...'
                  : language === 'sql'
                  ? '-- Write SQL queries here...'
                  : language === 'rust'
                  ? '// Write Rust code here...'
                  : language === 'cpp'
                  ? '// Write C++ code here...'
                  : '// Write JavaScript code here...'
              }
            />
          </div>
        </div>

        {/* Output Side */}
        <div className="flex flex-col h-full min-h-0 bg-stone-950 overflow-hidden">
          {/* Output Switcher Tabs (hidden in HTML Full-Screen Preview) */}
          {!isHtmlPreviewFullscreen && (
          <div className="flex items-center justify-between px-3 py-1.5 bg-stone-950 border-b border-stone-800 text-xs flex-shrink-0">
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setActiveTab('console')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono font-semibold transition-colors ${
                  activeTab === 'console'
                    ? 'bg-stone-800 text-stone-100'
                    : 'text-stone-500 hover:text-stone-300'
                }`}
              >
                <Terminal size={12} />
                <span>Console</span>
                {logs.length > 0 && <span className="text-[10px] text-stone-400">({logs.length})</span>}
              </button>

              {language === 'html' && (
                <button
                  onClick={() => setActiveTab('preview')}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono font-semibold transition-colors ${
                    activeTab === 'preview'
                      ? 'bg-stone-800 text-stone-100'
                      : 'text-stone-500 hover:text-stone-300'
                  }`}
                >
                  <Eye size={12} />
                  <span>Preview</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {executionTime !== null && (
                <span className="text-[10px] font-mono text-emerald-400">
                  {executionTime}ms
                </span>
              )}
              {(logs.length > 0 || chartImages.length > 0) && (
                <button
                  onClick={() => {
                    setLogs([]);
                    setSqlResult(null);
                    setChartImages([]);
                  }}
                  className="p-1 text-stone-500 hover:text-stone-300"
                  title="Clear Console"
                >
                  <Trash2 size={12} />
                </button>
              )}
              {language === 'html' && activeTab === 'preview' && (
                <button
                  onClick={() => setIsFullscreen(true)}
                  className="flex items-center gap-1 px-2 py-0.5 rounded bg-stone-800 hover:bg-stone-700 text-stone-200 text-[10px] font-mono transition-colors"
                  title="Full-Screen Preview"
                  aria-label="Full-Screen Preview"
                >
                  <Maximize2 size={11} />
                  <span>Full-Screen</span>
                </button>
              )}
            </div>
          </div>
          )}

          {/* Responsive Viewport Testing Toolbar (works in both Split & Full-Screen Preview) */}
          {language === 'html' && activeTab === 'preview' && (
            <ViewportToolbar
              category={vpCategory}
              presetId={vpPresetId}
              width={vpWidth}
              height={vpHeight}
              orientation={vpOrientation}
              zoom={vpZoom}
              effectiveScale={effectiveScale}
              diagnostics={vpDiagnostics}
              onSelectCategory={handleSelectCategory}
              onSelectPreset={handleSelectPreset}
              onCustomSizeChange={handleCustomSizeChange}
              onToggleOrientation={handleToggleOrientation}
              onZoomChange={setVpZoom}
              onReset={handleResetViewport}
            />
          )}

          {/* Active Tab View */}
          <div
            ref={previewStageRef}
            className={`flex-1 min-h-0 font-mono text-xs leading-relaxed ${
              activeTab === 'preview' && language === 'html'
                ? vpCategory === 'responsive'
                  ? isHtmlPreviewFullscreen
                    ? 'p-0 overflow-hidden'
                    : 'p-2 overflow-hidden'
                  : 'p-3 overflow-auto bg-stone-900/80 flex items-start justify-center'
                : 'overflow-auto p-3'
            }`}
          >
            {activeTab === 'preview' && language === 'html' ? (
              vpCategory === 'responsive' ? (
                <iframe
                  ref={previewFrameRef}
                  title="Preview"
                  sandbox="allow-scripts"
                  srcDoc={htmlSrcDoc}
                  className={`w-full h-full border-0 bg-white ${
                    isHtmlPreviewFullscreen ? 'rounded-none' : 'rounded-lg shadow-inner'
                  }`}
                />
              ) : (
                <div
                  className="flex-shrink-0 border border-stone-700/80 shadow-2xl bg-white overflow-hidden"
                  style={{
                    width: `${Math.round(vpWidth * effectiveScale)}px`,
                    height: `${Math.round(vpHeight * effectiveScale)}px`,
                  }}
                >
                  <iframe
                    ref={previewFrameRef}
                    title="Preview"
                    sandbox="allow-scripts"
                    srcDoc={htmlSrcDoc}
                    className="border-0 bg-white block"
                    style={{
                      width: `${vpWidth}px`,
                      height: `${vpHeight}px`,
                      transform: `scale(${effectiveScale})`,
                      transformOrigin: 'top left',
                    }}
                  />
                </div>
              )
            ) : (
              <div className="space-y-1.5">
                {/* SQL Table */}
                {sqlResult && sqlResult.length > 0 && (
                  <div className="mb-3 overflow-x-auto rounded-lg border border-stone-800 bg-stone-900/50 p-2">
                    <div className="text-[10px] font-mono font-bold text-cyan-400 uppercase tracking-widest mb-1.5 flex items-center gap-1">
                      <Database size={11} /> Result ({sqlResult.length} rows)
                    </div>
                    <table className="w-full text-left text-[11px] border-collapse font-mono">
                      <thead>
                        <tr className="border-b border-stone-800 text-stone-400">
                          {Object.keys(sqlResult[0]).map(key => (
                            <th key={key} className="p-1.5 font-bold uppercase">{key}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {sqlResult.map((row, idx) => (
                          <tr key={idx} className="border-b border-stone-800/40 hover:bg-stone-800/20">
                            {Object.values(row).map((val: any, vIdx) => (
                              <td key={vIdx} className="p-1.5 text-stone-200">{String(val)}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Rendered Matplotlib / Seaborn Charts */}
                {chartImages.length > 0 && (
                  <div className="mb-3 space-y-2">
                    {chartImages.map((src, idx) => (
                      <div key={idx} className="rounded-lg border border-stone-800 bg-white p-2 overflow-hidden">
                        <img src={src} alt={`Python Chart ${idx + 1}`} className="max-w-full h-auto mx-auto block" />
                      </div>
                    ))}
                  </div>
                )}

                {/* Empty State */}
                {logs.length === 0 && !sqlResult && chartImages.length === 0 && (
                  <div className="flex flex-col items-center justify-center h-48 text-stone-600 space-y-1">
                    <Terminal size={24} className="opacity-30" />
                    <span className="text-[11px]">Ready. Run code to view output.</span>
                  </div>
                )}

                {/* Console Log Items */}
                {logs.map(log => (
                  <div
                    key={log.id}
                    className={`p-1.5 rounded-md flex items-start gap-2 ${
                      log.type === 'error'
                        ? 'bg-rose-950/40 border border-rose-900/50 text-rose-300'
                        : log.type === 'warn'
                        ? 'bg-amber-950/30 border border-amber-900/40 text-amber-300'
                        : log.type === 'info'
                        ? 'bg-sky-950/30 border border-sky-900/40 text-sky-300'
                        : 'text-stone-300'
                    }`}
                  >
                    <span className="text-[9px] text-stone-500 select-none pt-0.5">
                      {log.timestamp}
                    </span>
                    <pre className="flex-1 whitespace-pre-wrap font-mono break-all m-0 text-xs">
                      {log.message}
                    </pre>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* AI Assistant Drawer (hidden in HTML Full-Screen Preview) */}
      <AnimatePresence>
        {!isHtmlPreviewFullscreen && (aiPromptType || aiResponse || isAiLoading) && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="border-t border-stone-800 bg-stone-950 p-3 relative"
          >
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-1.5 text-amber-400 font-mono font-bold text-xs">
                <Sparkles size={13} />
                <span>AI Assist: {aiPromptType?.toUpperCase()}</span>
              </div>
              <button
                onClick={() => {
                  setAiPromptType(null);
                  setAiResponse(null);
                }}
                className="text-stone-500 hover:text-stone-300 text-xs px-1.5 py-0.5 rounded hover:bg-stone-800"
              >
                Close
              </button>
            </div>

            {isAiLoading && (
              <div className="flex items-center gap-2 text-stone-400 text-xs py-2 font-mono">
                <Loader2 size={13} className="animate-spin text-amber-400" />
                <span>Analyzing code...</span>
              </div>
            )}

            {aiResponse && !isAiLoading && (
              <div className="max-h-64 overflow-y-auto pr-1 bg-stone-900 p-3.5 rounded-lg border border-stone-800 text-xs text-stone-200 leading-relaxed space-y-2">
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  components={{
                    h1: ({ children }) => <h3 className="text-sm font-bold text-stone-100 mt-2 mb-1">{children}</h3>,
                    h2: ({ children }) => <h3 className="text-xs font-bold text-amber-300 uppercase tracking-wider mt-2.5 mb-1">{children}</h3>,
                    h3: ({ children }) => <h4 className="text-xs font-bold text-stone-100 mt-2 mb-1">{children}</h4>,
                    p: ({ children }) => <p className="text-xs text-stone-300 leading-relaxed mb-1.5">{children}</p>,
                    ul: ({ children }) => <ul className="list-disc pl-4 space-y-1 text-stone-300 mb-2">{children}</ul>,
                    ol: ({ children }) => <ol className="list-decimal pl-4 space-y-1 text-stone-300 mb-2">{children}</ol>,
                    li: ({ children }) => <li className="text-xs leading-relaxed">{children}</li>,
                    strong: ({ children }) => <strong className="font-semibold text-stone-100">{children}</strong>,
                    code: ({ className, children }) => {
                      const isBlock = Boolean(className);
                      return isBlock ? (
                        <code className="block bg-stone-950 border border-stone-800 rounded-md p-2.5 my-1.5 font-mono text-[11px] text-emerald-300 overflow-x-auto whitespace-pre">
                          {children}
                        </code>
                      ) : (
                        <code className="bg-stone-800 text-amber-300 px-1 py-0.5 rounded font-mono text-[11px]">
                          {children}
                        </code>
                      );
                    },
                    pre: ({ children }) => <pre className="m-0">{children}</pre>,
                    table: ({ children }) => (
                      <div className="overflow-x-auto my-2">
                        <table className="w-full text-left border-collapse text-[11px] border border-stone-800">{children}</table>
                      </div>
                    ),
                    th: ({ children }) => <th className="p-1.5 bg-stone-950 border-b border-stone-800 font-semibold text-stone-200">{children}</th>,
                    td: ({ children }) => <td className="p-1.5 border-b border-stone-800/60 text-stone-300">{children}</td>,
                  }}
                >
                  {aiResponse}
                </ReactMarkdown>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default CodePlaygroundModule;
