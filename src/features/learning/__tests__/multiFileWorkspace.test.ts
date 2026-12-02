import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  createDefaultHtmlProject,
  createDefaultReactProject,
} from '../workspace/projectTypes';
import {
  bundleHtmlProject,
  resolveRelativeFile,
} from '../workspace/projectBundler';
import { buildReactMultiFileSandboxDoc } from '../sandboxHtmlBuilder';
import { extractRequiredPackages } from '../../../services/compiler/codeExecutionService';

const require = createRequire(import.meta.url);
const ts = require('typescript');

// 1. HTML Multi-File Workspace Tests
{
  const htmlProj = createDefaultHtmlProject();
  assert.deepEqual(Object.keys(htmlProj.files).sort(), ['index.html', 'script.js', 'style.css']);

  // Add an additional CSS file and reference it
  htmlProj.files['styles/extra.css'] = '.badge { color: #9a3412; }';
  htmlProj.files['index.html'] = htmlProj.files['index.html'].replace(
    '</head>',
    '  <link rel="stylesheet" href="./styles/extra.css" />\n</head>'
  );

  const bundled = bundleHtmlProject(htmlProj.files, htmlProj.entryPoint);
  assert.equal(bundled.warnings.length, 0);
  assert.ok(bundled.html.includes('<style data-file="style.css">'));
  assert.ok(bundled.html.includes('<style data-file="styles/extra.css">'));
  assert.ok(bundled.html.includes('<script data-file="script.js">'));

  // Missing relative file produces warning
  htmlProj.files['index.html'] += '<script src="./missing.js"></script>';
  const missingBundled = bundleHtmlProject(htmlProj.files, htmlProj.entryPoint);
  assert.equal(missingBundled.warnings.length, 1);
  assert.ok(missingBundled.warnings[0].includes('missing.js'));
}

// 2. React Multi-File Workspace Tests (App + Header + Footer + App.css + Recharts + Lucide)
{
  const reactProj = createDefaultReactProject();
  reactProj.files['src/components/Footer.jsx'] = `export default function Footer() { return <footer>Footer</footer>; }`;
  reactProj.files['src/App.jsx'] = `
    import { useState } from 'react';
    import Header from './components/Header';
    import Footer from './components/Footer';
    import { Activity } from 'lucide-react';
    import { LineChart, Line } from 'recharts';
    import './styles/App.css';

    export default function App() {
      const [n, setN] = useState(0);
      return (
        <div>
          <Header title="App" subtitle="Sub" />
          <Activity />
          <LineChart data={[]}><Line dataKey="v" /></LineChart>
          <button onClick={() => setN(n + 1)}>{n}</button>
          <Footer />
        </div>
      );
    }
  `;

  // Verify relative resolution from src/App.jsx -> src/components/Footer.jsx & src/styles/App.css
  assert.equal(
    resolveRelativeFile('src/App.jsx', './components/Footer', reactProj.files),
    'src/components/Footer.jsx'
  );
  assert.equal(
    resolveRelativeFile('src/App.jsx', './styles/App.css', reactProj.files),
    'src/styles/App.css'
  );

  // Transpile all JS/JSX files
  const modules: Record<string, string> = {};
  for (const [filePath, content] of Object.entries(reactProj.files)) {
    if (!/\.(jsx|tsx|js|ts)$/.test(filePath)) continue;
    const out = ts.transpileModule(content, {
      fileName: filePath,
      reportDiagnostics: true,
      compilerOptions: {
        jsx: ts.JsxEmit.React,
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
        esModuleInterop: true,
      },
    });
    assert.equal((out.diagnostics || []).length, 0, `Unexpected diagnostics in ${filePath}`);
    modules[filePath] = out.outputText;
  }

  const npmDeps = extractRequiredPackages(Object.values(modules).join('\n'));
  assert.deepEqual(npmDeps.sort(), ['lucide-react', 'recharts']);

  const doc = buildReactMultiFileSandboxDoc(
    '/* runtime */',
    modules,
    { 'src/styles/App.css': reactProj.files['src/styles/App.css'] },
    { 'package.json': reactProj.files['package.json'] },
    reactProj.entryPoint,
    ['/* pkg */'],
    '/* tailwind */'
  );
  assert.ok(doc.includes('src/components/Footer.jsx'));
  assert.ok(doc.includes('data-file="src/styles/App.css"'));
  assert.ok(doc.includes('__RelearnModules'));
}

console.log('ALL MULTI-FILE HTML & REACT WORKSPACE TESTS PASSED');
