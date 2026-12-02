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
  <main class="card">
    <span class="tag">Multi-File HTML</span>
    <h1>Relearn.ai Workspace</h1>
    <p>Edit <code>index.html</code>, <code>style.css</code>, and <code>script.js</code> independently.</p>
    <div class="row">
      <button id="counterBtn">Click me</button>
      <span id="counterOut" class="mono">Clicks: 0</span>
    </div>
  </main>
  <script src="./script.js"></script>
</body>
</html>`,
    'style.css': `* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  font-family: system-ui, -apple-system, sans-serif;
  background: #f5f4ef;
  color: #1c1917;
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 24px;
}
.card {
  width: 100%;
  max-width: 420px;
  background: #ffffff;
  border: 1px solid #e7e5e4;
  border-radius: 14px;
  padding: 24px;
  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.06);
}
.tag {
  display: inline-block;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #0f766e;
  margin-bottom: 8px;
}
h1 { font-size: 22px; margin-bottom: 8px; }
p { font-size: 13px; color: #57534e; margin-bottom: 18px; line-height: 1.5; }
.row { display: flex; align-items: center; gap: 12px; }
button {
  background: #0f766e;
  color: #ffffff;
  border: 0;
  border-radius: 8px;
  padding: 8px 14px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.mono { font-family: ui-monospace, monospace; font-size: 13px; }`,
    'script.js': `let count = 0;
const btn = document.getElementById('counterBtn');
const out = document.getElementById('counterOut');

if (btn && out) {
  btn.addEventListener('click', () => {
    count += 1;
    out.textContent = 'Clicks: ' + count;
    console.log('Button clicked:', count);
  });
}`,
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
    'src/App.jsx': `import { useState } from 'react';
import Header from './components/Header';

export default function App() {
  const [count, setCount] = useState(0);

  return (
    <div className="min-h-screen bg-stone-50 p-6">
      <div className="max-w-lg mx-auto bg-white border border-stone-200 rounded-2xl p-6 shadow-sm space-y-4">
        <Header title="Multi-File React" subtitle="Edit components & CSS independently" />
        <div className="flex items-center gap-3">
          <button
            onClick={() => {
              setCount((c) => c + 1);
              console.log('Count:', count + 1);
            }}
            className="px-4 py-2 rounded-lg bg-teal-700 text-white text-sm font-semibold cursor-pointer"
          >
            Increment: {count}
          </button>
        </div>
      </div>
    </div>
  );
}`,
    'src/components/Header.jsx': `export default function Header({ title, subtitle }) {
  return (
    <header className="border-b border-stone-200 pb-3">
      <p className="text-xs font-bold uppercase tracking-wider text-teal-700">React Workspace</p>
      <h1 className="text-xl font-bold text-stone-900">{title}</h1>
      <p className="text-sm text-stone-500">{subtitle}</p>
    </header>
  );
}`,
    'src/styles/App.css': `.app-accent {
  color: #0f766e;
}`,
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
