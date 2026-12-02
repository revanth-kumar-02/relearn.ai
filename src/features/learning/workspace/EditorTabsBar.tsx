import React from 'react';
import { X, Save } from 'lucide-react';

interface EditorTabsBarProps {
  openTabs: string[];
  activeFile: string;
  files: Record<string, string>;
  savedFiles: Record<string, string>;
  onSelectTab: (path: string) => void;
  onCloseTab: (path: string) => void;
  onSaveProject: () => void;
}

export const EditorTabsBar: React.FC<EditorTabsBarProps> = ({
  openTabs,
  activeFile,
  files,
  savedFiles,
  onSelectTab,
  onCloseTab,
  onSaveProject,
}) => {
  const hasAnyDirty = openTabs.some((p) => files[p] !== savedFiles[p]) ||
    Object.keys(files).some((p) => files[p] !== savedFiles[p]);

  return (
    <div className="flex items-center justify-between bg-stone-950/90 border-b border-stone-800/80 px-1.5 flex-shrink-0 overflow-x-auto">
      <div className="flex items-center gap-0.5 min-w-0 overflow-x-auto">
        {openTabs.map((tabPath) => {
          const isActive = tabPath === activeFile;
          const isDirty = files[tabPath] !== savedFiles[tabPath];
          const fileName = tabPath.split('/').pop() || tabPath;

          return (
            <div
              key={tabPath}
              onClick={() => onSelectTab(tabPath)}
              title={tabPath}
              className={`group flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-mono cursor-pointer border-b-2 transition-colors flex-shrink-0 ${
                isActive
                  ? 'bg-stone-900 text-white border-primary'
                  : 'text-stone-400 hover:text-stone-200 border-transparent hover:bg-stone-900/50'
              }`}
            >
              <span className="truncate max-w-[120px]">{fileName}</span>
              {isDirty && <span className="text-amber-400 leading-none" title="Unsaved">•</span>}
              {openTabs.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(tabPath);
                  }}
                  aria-label={`Close ${fileName}`}
                  className="p-0.5 rounded opacity-60 group-hover:opacity-100 hover:bg-stone-700"
                >
                  <X size={10} />
                </button>
              )}
            </div>
          );
        })}
      </div>

      <button
        type="button"
        onClick={onSaveProject}
        disabled={!hasAnyDirty}
        title="Save project changes (Ctrl + S)"
        className={`flex items-center gap-1 px-2 py-1 rounded text-[10px] font-mono font-semibold flex-shrink-0 transition-colors ${
          hasAnyDirty
            ? 'text-amber-300 hover:bg-stone-800'
            : 'text-stone-600 cursor-default'
        }`}
      >
        <Save size={11} />
        <span className="hidden sm:inline">{hasAnyDirty ? 'Save' : 'Saved'}</span>
      </button>
    </div>
  );
};
