import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { extractRequiredPackages } from '../../../services/compiler/codeExecutionService';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const reactRuntimePath = path.resolve('public/sandbox/react-runtime.js');
const tsTranspilerPath = path.resolve('public/sandbox/ts-transpiler.js');

assert.ok(fs.existsSync(reactRuntimePath), 'public/sandbox/react-runtime.js must exist');
assert.ok(fs.existsSync(tsTranspilerPath), 'public/sandbox/ts-transpiler.js must exist');

const runtimeContent = fs.readFileSync(reactRuntimePath, 'utf8');
assert.ok(runtimeContent.length > 50000, 'react-runtime.js should contain bundled React & ReactDOM');
assert.equal(/cdn\.jsdelivr\.net|unpkg\.com|esm\.sh/.test(runtimeContent), false, 'react-runtime.js must not reference external CDNs');

function transpile(code: string) {
  const source = /export\s+default\b/.test(code)
    ? code
    : `${code}\nexport default typeof App !== "undefined" ? App : undefined;`;
  return ts.transpileModule(source, {
    fileName: 'App.tsx',
    reportDiagnostics: true,
    compilerOptions: {
      jsx: ts.JsxEmit.React,
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
  });
}

// Test 1: Basic component without export default
{
  const res = transpile(`function App() { return <h1>Hello Relearn.ai!</h1>; }`);
  assert.equal((res.diagnostics || []).length, 0);
  assert.ok(res.outputText.includes('React.createElement("h1"'));
  assert.ok(res.outputText.includes('exports.default'));
}

// Test 2 & 3: State + Event handling
{
  const res = transpile(`
    import { useState } from 'react';
    export default function App() {
      const [count, setCount] = useState(0);
      return <button onClick={() => setCount(c => c + 1)}>Count: {count}</button>;
    }
  `);
  assert.equal((res.diagnostics || []).length, 0);
  assert.ok(res.outputText.includes('useState'));
  assert.ok(res.outputText.includes('onClick'));
}

// Test 4 & 5: Conditional rendering & Lists with keys
{
  const res = transpile(`
    function App() {
      const items = ['A', 'B'];
      const show = true;
      return (
        <>
          {show ? <ul>{items.map((x, i) => <li key={i}>{x}</li>)}</ul> : null}
        </>
      );
    }
  `);
  assert.equal((res.diagnostics || []).length, 0);
  assert.ok(res.outputText.includes('React.Fragment'));
}

// Test 6: Invalid JSX produces diagnostic error
{
  const res = transpile(`function App() { return <div><h1>Broken</div>; }`);
  const errors = (res.diagnostics || []).filter((d) => d.category === ts.DiagnosticCategory.Error);
  assert.ok(errors.length > 0, 'Expected JSX syntax diagnostic error for mismatched tags');
}

// Test 7: Manifest & third-party React ecosystem bundles (recharts, lucide-react, framer-motion, react-router-dom)
{
  const manifestPath = path.resolve('public/sandbox/manifest.json');
  assert.ok(fs.existsSync(manifestPath), 'public/sandbox/manifest.json must exist');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  for (const pkg of ['recharts', 'lucide-react', 'framer-motion', 'react-router-dom']) {
    assert.ok(manifest.packages[pkg], `Manifest must include ${pkg}`);
    const pkgPath = path.resolve('public' + manifest.packages[pkg].file);
    assert.ok(fs.existsSync(pkgPath), `Bundle file for ${pkg} must exist`);
    const content = fs.readFileSync(pkgPath, 'utf8');
    assert.ok(content.includes('__RelearnModules'), `${pkg} bundle must register on __RelearnModules`);
  }

  // Test 8: Combined Recharts + Lucide dashboard transpilation & dependency extraction
  const dashboardRes = transpile(`
    import React, { useState, useMemo } from "react";
    import { LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
    import { Activity, Users, TrendingUp, RefreshCw } from "lucide-react";
    export default function App() {
      const [mode, setMode] = useState("line");
      return <div><Activity /><ResponsiveContainer><LineChart data={[]}><Line dataKey="v" /></LineChart></ResponsiveContainer></div>;
    }
  `);
  assert.equal((dashboardRes.diagnostics || []).length, 0);
  const extracted = extractRequiredPackages(dashboardRes.outputText);
  assert.deepEqual(extracted.sort(), ['lucide-react', 'recharts']);

  // Test 9: Missing package detection
  const missingRes = transpile(`import { format } from "date-fns"; export default function App() { return <div>{format(new Date(), 'yyyy')}</div>; }`);
  const missingExtracted = extractRequiredPackages(missingRes.outputText);
  assert.deepEqual(missingExtracted, ['date-fns']);
  assert.equal(Boolean(manifest.packages['date-fns']), false);
}

console.log('ALL LOCAL REACT RUNTIME & THIRD-PARTY PACKAGE TESTS PASSED (9/9)');
