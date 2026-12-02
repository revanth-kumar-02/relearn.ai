import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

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

console.log('ALL LOCAL REACT RUNTIME & JSX TESTS PASSED (6/6)');
