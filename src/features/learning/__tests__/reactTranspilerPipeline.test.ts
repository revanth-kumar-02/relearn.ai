import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { compileReactWorkspace } from '../workspace/reactPipeline';
import { buildReactMultiFileSandboxDoc } from '../sandboxHtmlBuilder';
import { extractRequiredPackages } from '../../../services/compiler/codeExecutionService';

const rootDir = process.cwd();
const tsTranspilerPath = path.join(rootDir, 'public', 'sandbox', 'ts-transpiler.js');
const manifestPath = path.join(rootDir, 'public', 'sandbox', 'manifest.json');
const runtimePath = path.join(rootDir, 'public', 'sandbox', 'react-runtime.js');
const tailwindPath = path.join(rootDir, 'public', 'sandbox', 'tailwind.css');

// Initialize real local TypeScript compiler from public/sandbox/ts-transpiler.js
const tsContext: any = { globalThis: {} };
tsContext.globalThis = tsContext;
vm.createContext(tsContext);
vm.runInContext(fs.readFileSync(tsTranspilerPath, 'utf8'), tsContext);
const ts = tsContext.ts;
assert.ok(ts && typeof ts.transpileModule === 'function', 'Local TS transpiler must initialize');

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const reactRuntime = fs.readFileSync(runtimePath, 'utf8');
const tailwindCss = fs.readFileSync(tailwindPath, 'utf8');

const transpileCache = new Map<string, { compiledJs?: string; error?: string }>();
let workerTranspileCount = 0;

async function realLocalTranspile(code: string, fileName: string): Promise<{ compiledJs?: string; error?: string }> {
  const key = `${fileName}\0${code}`;
  const hit = transpileCache.get(key);
  if (hit) return hit;

  workerTranspileCount++;
  const isEntryLike = /\.(jsx|tsx|js|ts)$/.test(fileName) && !/createRoot\s*\(/.test(code);
  const source =
    /export\s+default\b/.test(code) || /export\s+\{/.test(code) || /createRoot\s*\(/.test(code) || !isEntryLike
      ? code
      : `${code}\nexport default typeof App !== "undefined" ? App : undefined;`;

  const result = ts.transpileModule(source, {
    fileName,
    reportDiagnostics: true,
    compilerOptions: {
      jsx: ts.JsxEmit.React,
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
  });

  const errors = (result.diagnostics || []).filter((d: any) => d.category === ts.DiagnosticCategory.Error);
  const out =
    errors.length > 0
      ? { error: errors.map((d: any) => ts.flattenDiagnosticMessageText(d.messageText, '\n')).join('\n') }
      : { compiledJs: result.outputText };
  if (out.compiledJs) transpileCache.set(key, out);
  return out;
}

async function realResolveDeps(compiledJs: string) {
  const required = extractRequiredPackages(compiledJs);
  const missing = required.filter((pkg) => !manifest.packages?.[pkg]);
  if (missing.length > 0) {
    return {
      bundles: [],
      resolved: [],
      error: `Missing or unsupported package(s) in React sandbox: ${missing.join(', ')}`,
    };
  }
  const bundles = required.map((pkg) => {
    const relFile = manifest.packages[pkg].file.replace(/^\//, '');
    return fs.readFileSync(path.join(rootDir, 'public', relFile), 'utf8');
  });
  return {
    bundles,
    resolved: required.map((pkg) => ({ name: pkg, version: manifest.packages[pkg].version })),
  };
}

async function runTests() {
  // Test 1: Basic React
  const t1 = await compileReactWorkspace({
    projectId: 'test-1',
    files: {
      'src/App.jsx': `export default function App() { return <div><h1>Hello</h1><button>Go</button></div>; }`,
    },
    entryPoint: 'src/App.jsx',
    transpileFn: realLocalTranspile,
    getRuntimeFn: async () => reactRuntime,
    getTailwindFn: async () => tailwindCss,
    resolveDepsFn: realResolveDeps,
    buildDocFn: buildReactMultiFileSandboxDoc,
  });
  assert.ok(t1.html && !t1.error, `Test 1 failed: ${t1.error}`);

  // Test 2: Multi-file React (main.jsx, App.jsx, Header.jsx, Footer.jsx, App.css)
  const t2Files = {
    'src/main.jsx': `import React from 'react'; import { createRoot } from 'react-dom/client'; import App from './App'; import './styles/App.css'; createRoot(document.getElementById('root')).render(<App />);`,
    'src/App.jsx': `import Header from './components/Header'; import Footer from './components/Footer'; export default function App() { return <div><Header title="Hi" /><Footer /></div>; }`,
    'src/components/Header.jsx': `export default function Header({ title }) { return <header>{title}</header>; }`,
    'src/components/Footer.jsx': `export default function Footer() { return <footer>Done</footer>; }`,
    'src/styles/App.css': `body { background: #111; color: #eee; }`,
  };
  const t2 = await compileReactWorkspace({
    projectId: 'test-2',
    files: t2Files,
    entryPoint: 'src/main.jsx',
    transpileFn: realLocalTranspile,
    getRuntimeFn: async () => reactRuntime,
    getTailwindFn: async () => tailwindCss,
    resolveDepsFn: realResolveDeps,
    buildDocFn: buildReactMultiFileSandboxDoc,
  });
  assert.ok(t2.html && !t2.error, `Test 2 failed: ${t2.error}`);
  assert.strictEqual(t2.diagnostics.resolvedModuleCount, 4);
  assert.ok(t2.html.includes('src/components/Header.jsx') && t2.html.includes('src/components/Footer.jsx'));

  // Test 3: React state
  const t3 = await compileReactWorkspace({
    projectId: 'test-3',
    files: {
      'src/App.jsx': `import { useState } from 'react'; export default function App() { const [n, setN] = useState(0); return <button onClick={() => setN(n + 1)}>{n}</button>; }`,
    },
    entryPoint: 'src/App.jsx',
    transpileFn: realLocalTranspile,
    getRuntimeFn: async () => reactRuntime,
    getTailwindFn: async () => tailwindCss,
    resolveDepsFn: realResolveDeps,
    buildDocFn: buildReactMultiFileSandboxDoc,
  });
  assert.ok(t3.html && !t3.error, `Test 3 failed: ${t3.error}`);

  // Test 4, 5, 6: Recharts + Lucide React + Combined Dashboard + CSS
  const t6 = await compileReactWorkspace({
    projectId: 'test-6',
    files: {
      'src/main.jsx': `import { createRoot } from 'react-dom/client'; import App from './App'; import './App.css'; createRoot(document.getElementById('root')).render(<App />);`,
      'src/App.jsx': `import { LineChart, Line, XAxis, YAxis } from 'recharts'; import { Activity, Users } from 'lucide-react'; export default function App() { return <div><Activity /><Users /><LineChart width={300} height={150} data={[{a:1}]}><XAxis dataKey="a" /><YAxis /><Line dataKey="a" /></LineChart></div>; }`,
      'src/App.css': `.card { padding: 12px; }`,
    },
    entryPoint: 'src/main.jsx',
    transpileFn: realLocalTranspile,
    getRuntimeFn: async () => reactRuntime,
    getTailwindFn: async () => tailwindCss,
    resolveDepsFn: realResolveDeps,
    buildDocFn: buildReactMultiFileSandboxDoc,
  });
  assert.ok(t6.html && !t6.error, `Test 6 failed: ${t6.error}`);
  assert.ok(t6.diagnostics.importedPackages.includes('recharts'));
  assert.ok(t6.diagnostics.importedPackages.includes('lucide-react'));

  // Test 7: Repeated execution uses cache (0 new transpiles on identical files)
  const beforeCount = workerTranspileCount;
  const t7 = await compileReactWorkspace({
    projectId: 'test-6-repeat',
    files: {
      'src/main.jsx': `import { createRoot } from 'react-dom/client'; import App from './App'; import './App.css'; createRoot(document.getElementById('root')).render(<App />);`,
      'src/App.jsx': `import { LineChart, Line, XAxis, YAxis } from 'recharts'; import { Activity, Users } from 'lucide-react'; export default function App() { return <div><Activity /><Users /><LineChart width={300} height={150} data={[{a:1}]}><XAxis dataKey="a" /><YAxis /><Line dataKey="a" /></LineChart></div>; }`,
      'src/App.css': `.card { padding: 12px; }`,
    },
    entryPoint: 'src/main.jsx',
    transpileFn: realLocalTranspile,
    getRuntimeFn: async () => reactRuntime,
    getTailwindFn: async () => tailwindCss,
    resolveDepsFn: realResolveDeps,
    buildDocFn: buildReactMultiFileSandboxDoc,
  });
  assert.ok(t7.html && !t7.error);
  assert.strictEqual(workerTranspileCount, beforeCount, 'Repeated identical run should hit transpile cache');

  // Test 8: Larger multi-component project
  const t8 = await compileReactWorkspace({
    projectId: 'test-8',
    files: {
      'src/main.jsx': `import { createRoot } from 'react-dom/client'; import App from './App'; createRoot(document.getElementById('root')).render(<App />);`,
      'src/App.jsx': `import Nav from './components/Nav'; import Sidebar from './components/Sidebar'; import Card from './components/Card'; import { formatDate } from './utils/date'; export default function App() { return <div><Nav /><Sidebar /><Card label={formatDate()} /></div>; }`,
      'src/components/Nav.jsx': `import { Bell } from 'lucide-react'; export default function Nav() { return <nav><Bell /></nav>; }`,
      'src/components/Sidebar.jsx': `import { Home } from 'lucide-react'; export default function Sidebar() { return <aside><Home /></aside>; }`,
      'src/components/Card.jsx': `export default function Card({ label }) { return <div>{label}</div>; }`,
      'src/utils/date.js': `export function formatDate() { return '2026-12-02'; }`,
      'src/styles/theme.css': `:root { --bg: #0a0a0a; }`,
    },
    entryPoint: 'src/main.jsx',
    transpileFn: realLocalTranspile,
    getRuntimeFn: async () => reactRuntime,
    getTailwindFn: async () => tailwindCss,
    resolveDepsFn: realResolveDeps,
    buildDocFn: buildReactMultiFileSandboxDoc,
  });
  assert.ok(t8.html && !t8.error, `Test 8 failed: ${t8.error}`);
  assert.strictEqual(t8.diagnostics.fileCount, 7);

  // Test 9a: Missing relative import reports actionable relative_imports stage error
  const t9Missing = await compileReactWorkspace({
    projectId: 'test-9-missing',
    files: {
      'src/App.jsx': `import MissingComp from './components/DoesNotExist'; export default function App() { return <MissingComp />; }`,
    },
    entryPoint: 'src/App.jsx',
    transpileFn: realLocalTranspile,
    getRuntimeFn: async () => reactRuntime,
    getTailwindFn: async () => tailwindCss,
    resolveDepsFn: realResolveDeps,
    buildDocFn: buildReactMultiFileSandboxDoc,
  });
  assert.strictEqual(t9Missing.diagnostics.failedStage, 'relative_imports');
  assert.ok(t9Missing.error?.includes('Relative import could not be resolved'));
  assert.ok(t9Missing.error?.includes('./components/DoesNotExist'));

  // Test 9b: Circular relative import is detected without hanging
  const t9Circular = await compileReactWorkspace({
    projectId: 'test-9-circular',
    files: {
      'src/A.jsx': `import B from './B'; export default function A() { return <B />; }`,
      'src/B.jsx': `import A from './A'; export default function B() { return <div />; }`,
    },
    entryPoint: 'src/A.jsx',
    transpileFn: realLocalTranspile,
    getRuntimeFn: async () => reactRuntime,
    getTailwindFn: async () => tailwindCss,
    resolveDepsFn: realResolveDeps,
    buildDocFn: buildReactMultiFileSandboxDoc,
  });
  assert.ok(t9Circular.diagnostics.circularImports.length > 0, 'Circular import should be detected cleanly');

  // Test 9c: Unsupported package reports dependency_resolution stage error (never transpilation timeout)
  const t9Pkg = await compileReactWorkspace({
    projectId: 'test-9-pkg',
    files: {
      'src/App.jsx': `import foo from 'nonexistent-pkg-xyz'; export default function App() { return <div>{String(foo)}</div>; }`,
    },
    entryPoint: 'src/App.jsx',
    transpileFn: realLocalTranspile,
    getRuntimeFn: async () => reactRuntime,
    getTailwindFn: async () => tailwindCss,
    resolveDepsFn: realResolveDeps,
    buildDocFn: buildReactMultiFileSandboxDoc,
  });
  assert.strictEqual(t9Pkg.diagnostics.failedStage, 'dependency_resolution');
  assert.ok(t9Pkg.error?.includes('nonexistent-pkg-xyz'));

  console.log('ALL REACT TRANSPILER PIPELINE TESTS PASSED (9/9)');
  console.log('Sample Stage Timings (Test 6 Combined Dashboard):', JSON.stringify(t6.diagnostics.timings));
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
