export type WorkspaceMode = 'html' | 'react';

export interface ProjectWorkspaceState {
  mode: WorkspaceMode;
  files: Record<string, string>;
  savedFiles: Record<string, string>;
  folders: string[];
  openTabs: string[];
  activeFile: string;
  entryPoint: string;
}

export function createDefaultHtmlProject(): ProjectWorkspaceState {
  const files: Record<string, string> = {
    'index.html': `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>HTML Project</title>
  <link rel="stylesheet" href="./style.css" />
</head>
<body>

  <script src="./script.js"></script>
</body>
</html>`,
    'style.css': '',
    'script.js': '',
  };

  return {
    mode: 'html',
    files: { ...files },
    savedFiles: { ...files },
    folders: [],
    openTabs: ['index.html', 'style.css', 'script.js'],
    activeFile: 'index.html',
    entryPoint: 'index.html',
  };
}

export function createDefaultReactProject(): ProjectWorkspaceState {
  const files: Record<string, string> = {
    'index.html': `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>React Project</title>
</head>
<body>
  <div id="root"></div>
</body>
</html>`,
    'package.json': `{
  "name": "relearn-react-workspace",
  "version": "1.0.0",
  "main": "src/main.jsx",
  "dependencies": {
    "react": "^19.0.0",
    "react-dom": "^19.0.0",
    "lucide-react": "^0.577.0",
    "recharts": "^2.15.4"
  }
}`,
    'src/main.jsx': `import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles/App.css';

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(<App />);
}`,
    'src/App.jsx': '',
    'src/components/Header.jsx': '',
    'src/styles/App.css': '',
  };

  return {
    mode: 'react',
    files: { ...files },
    savedFiles: { ...files },
    folders: ['src', 'src/components', 'src/styles'],
    openTabs: ['src/App.jsx', 'src/components/Header.jsx', 'src/styles/App.css'],
    activeFile: 'src/App.jsx',
    entryPoint: 'src/main.jsx',
  };
}

function getStorageKey(userId: string | undefined, mode: WorkspaceMode): string {
  return `relearn_playground_ws_v1:${userId || 'anon'}:${mode}`;
}

export function loadProjectState(userId: string | undefined, mode: WorkspaceMode): ProjectWorkspaceState {
  const fallback = mode === 'html' ? createDefaultHtmlProject() : createDefaultReactProject();
  if (typeof window === 'undefined') return fallback;

  try {
    const raw = localStorage.getItem(getStorageKey(userId, mode));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.files !== 'object' || Object.keys(parsed.files).length === 0) {
      return fallback;
    }
    const fileKeys = Object.keys(parsed.files);
    const openTabs = Array.isArray(parsed.openTabs)
      ? parsed.openTabs.filter((t: string) => Boolean(parsed.files[t]))
      : [fileKeys[0]];
    const activeFile = parsed.files[parsed.activeFile] ? parsed.activeFile : openTabs[0] || fileKeys[0];
    return {
      mode,
      files: parsed.files,
      savedFiles: parsed.savedFiles || { ...parsed.files },
      folders: Array.isArray(parsed.folders) ? parsed.folders : [],
      openTabs: openTabs.length > 0 ? openTabs : [activeFile],
      activeFile,
      entryPoint: parsed.entryPoint && parsed.files[parsed.entryPoint] ? parsed.entryPoint : fallback.entryPoint,
    };
  } catch {
    return fallback;
  }
}

export function saveProjectState(userId: string | undefined, state: ProjectWorkspaceState): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(getStorageKey(userId, state.mode), JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}
