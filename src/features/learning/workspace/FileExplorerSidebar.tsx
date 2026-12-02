import React, { useState } from 'react';
import {
  FilePlus,
  FolderPlus,
  Folder,
  FileCode,
  Pencil,
  Trash2,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';

interface FileExplorerSidebarProps {
  files: Record<string, string>;
  savedFiles: Record<string, string>;
  folders: string[];
  activeFile: string;
  entryPoint: string;
  collapsed: boolean;
  width?: number;
  onToggleCollapse: () => void;
  onSelectFile: (path: string) => void;
  onCreateFile: (path: string) => void;
  onCreateFolder: (folderPath: string) => void;
  onRenameFile: (oldPath: string, newPath: string) => void;
  onDeleteFile: (path: string) => void;
  onSetEntryPoint: (path: string) => void;
}

function getFileBadgeColor(path: string): string {
  if (path.endsWith('.html')) return 'text-orange-400';
  if (path.endsWith('.css')) return 'text-sky-400';
  if (path.endsWith('.jsx') || path.endsWith('.tsx')) return 'text-cyan-300';
  if (path.endsWith('.js') || path.endsWith('.ts')) return 'text-amber-300';
  if (path.endsWith('.json')) return 'text-emerald-400';
  return 'text-stone-400';
}

export const FileExplorerSidebar: React.FC<FileExplorerSidebarProps> = ({
  files,
  savedFiles,
  folders,
  activeFile,
  entryPoint,
  collapsed,
  width,
  onToggleCollapse,
  onSelectFile,
  onCreateFile,
  onCreateFolder,
  onRenameFile,
  onDeleteFile,
  onSetEntryPoint,
}) => {
  const [creatingType, setCreatingType] = useState<'file' | 'folder' | null>(null);
  const [newName, setNewName] = useState('');
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  if (collapsed) {
    return (
      <div className="w-8 bg-stone-950 border-r border-stone-800/80 flex flex-col items-center py-2 flex-shrink-0">
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Expand Files Explorer"
          aria-label="Expand Files Explorer"
          className="p-1 rounded text-stone-400 hover:text-white hover:bg-stone-800"
        >
          <PanelLeftOpen size={13} />
        </button>
      </div>
    );
  }

  const filePaths = Object.keys(files).sort((a, b) => a.localeCompare(b));
  const folderSet = new Set<string>(folders);
  for (const fp of filePaths) {
    const parts = fp.split('/');
    for (let i = 1; i < parts.length; i++) {
      folderSet.add(parts.slice(0, i).join('/'));
    }
  }
  const sortedFolders = Array.from(folderSet).sort((a, b) => a.localeCompare(b));

  const submitCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newName.trim().replace(/^\/+|\/+$/g, '');
    if (!cleaned) {
      setCreatingType(null);
      return;
    }
    if (creatingType === 'file') {
      onCreateFile(cleaned);
    } else if (creatingType === 'folder') {
      onCreateFolder(cleaned);
    }
    setNewName('');
    setCreatingType(null);
  };

  const submitRename = (oldPath: string) => {
    const cleaned = renameValue.trim().replace(/^\/+|\/+$/g, '');
    if (cleaned && cleaned !== oldPath) {
      onRenameFile(oldPath, cleaned);
    }
    setRenamingPath(null);
  };

  const totalFiles = filePaths.length;

  return (
    <aside
      style={width ? { width: `${width}px` } : undefined}
      className={`${width ? '' : 'w-44 sm:w-48'} bg-stone-950 border-r border-stone-800/80 flex flex-col min-h-0 flex-shrink-0 select-none`}
    >
      <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-stone-800/60 text-[10px] font-mono font-bold uppercase tracking-wider text-stone-400">
        <span>Files</span>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => {
              setCreatingType('file');
              setNewName('');
            }}
            title="New File"
            aria-label="New File"
            className="p-1 rounded hover:bg-stone-800 text-stone-400 hover:text-white"
          >
            <FilePlus size={12} />
          </button>
          <button
            type="button"
            onClick={() => {
              setCreatingType('folder');
              setNewName('');
            }}
            title="New Folder"
            aria-label="New Folder"
            className="p-1 rounded hover:bg-stone-800 text-stone-400 hover:text-white"
          >
            <FolderPlus size={12} />
          </button>
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Collapse Files Explorer"
            aria-label="Collapse Files Explorer"
            className="p-1 rounded hover:bg-stone-800 text-stone-400 hover:text-white"
          >
            <PanelLeftClose size={12} />
          </button>
        </div>
      </div>

      {creatingType && (
        <form onSubmit={submitCreate} className="p-1.5 border-b border-stone-800 bg-stone-900/70">
          <input
            autoFocus
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onBlur={() => setCreatingType(null)}
            placeholder={creatingType === 'file' ? 'e.g. components/Card.jsx' : 'e.g. src/utils'}
            className="w-full bg-stone-950 border border-stone-700 rounded px-1.5 py-1 text-[11px] font-mono text-stone-200 outline-none focus:border-primary"
          />
        </form>
      )}

      <div className="flex-1 overflow-y-auto py-1 space-y-0.5 text-[11px] font-mono">
        {sortedFolders.map((folder) => {
          const depth = folder.split('/').length - 1;
          const label = folder.split('/').pop() || folder;
          return (
            <div
              key={`dir:${folder}`}
              style={{ paddingLeft: `${8 + depth * 10}px` }}
              className="flex items-center gap-1.5 pr-2 py-1 text-stone-500"
            >
              <Folder size={12} className="flex-shrink-0 text-stone-500" />
              <span className="truncate">{label}</span>
            </div>
          );
        })}

        {filePaths.map((filePath) => {
          const depth = filePath.split('/').length - 1;
          const isDirty = files[filePath] !== savedFiles[filePath];
          const isActive = filePath === activeFile;
          const isEntry = filePath === entryPoint;
          const canBeEntry = /\.(html|jsx|tsx|js|ts)$/.test(filePath);

          return (
            <div
              key={filePath}
              style={{ paddingLeft: `${8 + depth * 10}px` }}
              className={`group flex items-center justify-between gap-1 pr-1.5 py-1 cursor-pointer transition-colors ${
                isActive
                  ? 'bg-stone-800/90 text-white'
                  : 'text-stone-300 hover:bg-stone-900/80'
              }`}
              onClick={() => onSelectFile(filePath)}
            >
              {renamingPath === filePath ? (
                <input
                  autoFocus
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  onBlur={() => submitRename(filePath)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      submitRename(filePath);
                    } else if (e.key === 'Escape') {
                      setRenamingPath(null);
                    }
                  }}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full bg-stone-950 border border-primary rounded px-1 py-0.5 text-[11px] text-white outline-none"
                />
              ) : (
                <>
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <FileCode size={12} className={`flex-shrink-0 ${getFileBadgeColor(filePath)}`} />
                    <span className="truncate" title={filePath}>
                      {filePath.split('/').pop()}
                    </span>
                    {isDirty && <span className="text-amber-400 text-xs leading-none" title="Unsaved changes">•</span>}
                    {isEntry && (
                      <span className="text-[9px] px-1 rounded bg-primary/20 text-primary font-semibold">
                        entry
                      </span>
                    )}
                  </div>

                  <div className="hidden group-hover:flex items-center gap-0.5 flex-shrink-0">
                    {canBeEntry && !isEntry && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSetEntryPoint(filePath);
                        }}
                        title="Set as Entry Point"
                        className="px-1 text-[9px] rounded bg-stone-800 hover:bg-primary text-stone-300 hover:text-white"
                      >
                        run
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setRenamingPath(filePath);
                        setRenameValue(filePath);
                      }}
                      title="Rename File"
                      aria-label={`Rename ${filePath}`}
                      className="p-0.5 rounded hover:bg-stone-700 text-stone-400 hover:text-white"
                    >
                      <Pencil size={10} />
                    </button>
                    {totalFiles > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteFile(filePath);
                        }}
                        title="Delete File"
                        aria-label={`Delete ${filePath}`}
                        className="p-0.5 rounded hover:bg-rose-900/60 text-stone-400 hover:text-rose-300"
                      >
                        <Trash2 size={10} />
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
};
