import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { LogOut, AlertTriangle } from 'lucide-react';
import { CodePlaygroundModule, PlaygroundLanguage } from './CodePlaygroundModule';
import Icon from '../../components/ui/Icon';

interface PlaygroundNavState {
  initialCode?: string;
  initialLanguage?: PlaygroundLanguage;
  nonce?: number;
}

export const PlaygroundPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const navState = (location.state as PlaygroundNavState | null) || null;
  const initialLang: PlaygroundLanguage = navState?.initialLanguage || 'javascript';
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const [workspaceMeta, setWorkspaceMeta] = useState<{ language: PlaygroundLanguage; projectName: string }>({
    language: initialLang,
    projectName: 'Engineering Sandbox',
  });

  // Guard browser tab close / reload when there are unsaved file edits
  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges]);

  const handleExitClick = useCallback(() => {
    if (hasUnsavedChanges) {
      setShowExitConfirm(true);
      return;
    }
    navigate('/dashboard');
  }, [hasUnsavedChanges, navigate]);

  const confirmExit = useCallback(() => {
    setShowExitConfirm(false);
    navigate('/dashboard');
  }, [navigate]);

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-stone-950 text-stone-100">
      {/* Minimal Dedicated IDE Header */}
      <header className="h-12 px-3 sm:px-4 bg-stone-950 border-b border-stone-800/90 flex items-center justify-between gap-3 flex-shrink-0">
        {/* Left: Relearn.ai Logo + Workspace Name */}
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={handleExitClick}
            className="flex items-center gap-2 group focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-lg pr-1"
            title="Return to Dashboard"
          >
            <div className="w-7 h-7 rounded-lg bg-primary flex items-center justify-center text-white shadow-sm shadow-primary/25 group-hover:scale-105 active:scale-95 transition-transform">
              <Icon name="school" className="text-base" />
            </div>
            <span className="text-sm font-bold tracking-tight text-stone-100 font-display">
              Relearn.ai
            </span>
          </button>

          <span className="text-stone-700 hidden sm:inline">/</span>

          <div className="hidden sm:flex items-center gap-2 min-w-0">
            <span className="text-xs font-semibold text-stone-300 truncate">
              {workspaceMeta.projectName}
            </span>
            {hasUnsavedChanges && (
              <span
                className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 flex-shrink-0"
                title="Unsaved file edits (auto-cached locally)"
              >
                Unsaved
              </span>
            )}
          </div>
        </div>

        {/* Right: Shortcut hint + Runtime Status + Exit Playground */}
        <div className="flex items-center gap-2 flex-shrink-0">
          <div className="hidden md:flex items-center gap-1.5 text-[11px] font-mono text-stone-400 bg-stone-900 px-2 py-1 rounded-md border border-stone-800">
            <kbd className="font-semibold text-stone-200">Ctrl + Enter</kbd>
            <span>to run</span>
          </div>

          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="hidden sm:inline">Runtime Active</span>
            <span className="sm:hidden">Ready</span>
          </span>

          <button
            type="button"
            onClick={handleExitClick}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 active:scale-[0.98] border border-stone-700/80 text-xs font-semibold text-stone-200 hover:text-white transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            aria-label="Exit Playground"
            title="Exit Playground to Dashboard"
          >
            <LogOut size={13} />
            <span>Exit Playground</span>
          </button>
        </div>
      </header>

      {/* Full-Viewport IDE Workspace */}
      <main className="flex-1 min-h-0 flex flex-col overflow-hidden">
        <CodePlaygroundModule
          key={navState?.nonce ?? 'default'}
          topic="Interactive Sandbox"
          title="Engineering Editor"
          initialLanguage={initialLang}
          initialCode={navState?.initialCode}
          fullViewport
          onDirtyStateChange={setHasUnsavedChanges}
          onWorkspaceMetaChange={setWorkspaceMeta}
        />
      </main>

      {/* Unsaved Changes Confirmation Dialog */}
      {showExitConfirm && (
        <div
          className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="exit-playground-title"
        >
          <div className="w-full max-w-sm rounded-xl bg-stone-900 border border-stone-800 shadow-2xl p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 flex-shrink-0">
                <AlertTriangle size={18} />
              </div>
              <div className="space-y-1">
                <h2 id="exit-playground-title" className="text-sm font-bold text-stone-100">
                  Unsaved workspace changes
                </h2>
                <p className="text-xs text-stone-400 leading-relaxed">
                  You have unsaved edits in your workspace files. Your draft is cached locally, or you can stay and press Ctrl+S to mark all files saved.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowExitConfirm(false)}
                className="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs font-semibold text-stone-200 transition-colors"
              >
                Stay in Playground
              </button>
              <button
                type="button"
                onClick={confirmExit}
                className="px-3 py-1.5 rounded-lg bg-primary hover:bg-primary-dark text-xs font-semibold text-white transition-colors"
              >
                Exit to Dashboard
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PlaygroundPage;
