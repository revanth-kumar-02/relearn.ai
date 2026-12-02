/**
 * Isolated Web Worker for JavaScript execution.
 * Runs off the main thread with no access to DOM, localStorage, cookies, or network APIs.
 */

const MAX_OUTPUT_BYTES = 64 * 1024;
const TS_LOCAL_URL = '/sandbox/ts-transpiler.js';
const nativeFetch = typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null;
let tsCompilerPromise: Promise<any> | null = null;

async function getTypeScriptCompiler() {
  if ((globalThis as any).ts) return (globalThis as any).ts;
  if (!tsCompilerPromise) {
    tsCompilerPromise = (async () => {
      if (!nativeFetch) {
        throw new Error('Fetch API is unavailable in worker.');
      }
      const res = await nativeFetch(TS_LOCAL_URL);
      if (!res.ok) {
        throw new Error(`Failed to load TypeScript runtime (HTTP ${res.status})`);
      }
      const scriptText = await res.text();
      // Execute the self-contained IIFE bundle once in worker scope to populate globalThis.ts
      const init = new Function(scriptText);
      init();
      if (!(globalThis as any).ts) {
        throw new Error('TypeScript runtime initialized without global ts object.');
      }
      return (globalThis as any).ts;
    })().catch((err) => {
      tsCompilerPromise = null;
      throw err;
    });
  }
  return tsCompilerPromise;
}

// Disable outbound network primitives inside the worker sandbox.
try {
  const blocked = () => {
    throw new Error('Network access is disabled inside the sandbox.');
  };
  Object.defineProperty(globalThis, 'fetch', { value: blocked, writable: false, configurable: false });
  if ('XMLHttpRequest' in globalThis) {
    Object.defineProperty(globalThis, 'XMLHttpRequest', { value: blocked, writable: false, configurable: false });
  }
  if ('WebSocket' in globalThis) {
    Object.defineProperty(globalThis, 'WebSocket', { value: blocked, writable: false, configurable: false });
  }
} catch {
  // Ignore if runtime prevents redefining globals
}

function formatArg(arg: unknown): string {
  if (arg === null) return 'null';
  if (arg === undefined) return 'undefined';
  if (typeof arg === 'object') {
    try {
      const compact = JSON.stringify(arg);
      return compact.length <= 80 ? compact : JSON.stringify(arg, null, 2);
    } catch {
      return String(arg);
    }
  }
  return String(arg);
}

function truncateOutput(text: string): string {
  if (text.length <= MAX_OUTPUT_BYTES) return text;
  return text.slice(0, MAX_OUTPUT_BYTES) + '\n[Output truncated at 64 KB]';
}

self.onmessage = async (event: MessageEvent<{ type?: string; requestId?: string; code: string; fileName?: string; isTypeScript?: boolean }>) => {
  const { type, requestId, code, fileName = 'App.tsx', isTypeScript = false } = event.data;

  if (type === 'transpile_react') {
    try {
      const ts = await getTypeScriptCompiler();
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

      const errors = (result.diagnostics || []).filter(
        (d: any) => d.category === ts.DiagnosticCategory.Error
      );
      if (errors.length > 0) {
        const formatted = errors
          .map((d: any) => {
            const msg = ts.flattenDiagnosticMessageText(d.messageText, '\n');
            if (d.file && typeof d.start === 'number') {
              const { line, character } = d.file.getLineAndCharacterOfPosition(d.start);
              return `${fileName} (Line ${line + 1}, Col ${character + 1}): ${msg}`;
            }
            return `${fileName}: ${msg}`;
          })
          .join('\n');
        self.postMessage({ type: 'transpile_result', requestId, fileName, error: formatted });
        return;
      }

      self.postMessage({ type: 'transpile_result', requestId, fileName, compiledJs: result.outputText });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      self.postMessage({ type: 'transpile_result', requestId, fileName, error: `${fileName} Transpiler Error: ${message}` });
    }
    return;
  }

  const logs: string[] = [];
  const errors: string[] = [];

  const sandboxConsole = {
    log: (...args: unknown[]) => logs.push(args.map(formatArg).join(' ')),
    info: (...args: unknown[]) => logs.push(args.map(formatArg).join(' ')),
    warn: (...args: unknown[]) => logs.push('[WARN] ' + args.map(formatArg).join(' ')),
    error: (...args: unknown[]) => errors.push(args.map(formatArg).join(' ')),
  };

  try {
    let executableCode = code;
    if (isTypeScript) {
      const ts = await getTypeScriptCompiler();
      executableCode = ts.transpileModule(code, {
        compilerOptions: {
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.None,
          removeComments: false,
        },
      }).outputText;
    }

    // Shadow global console inside the executed function
    const runner = new Function('console', executableCode);
    const returnVal = runner(sandboxConsole);
    if (returnVal !== undefined) {
      logs.push(`↳ Return: ${formatArg(returnVal)}`);
    }

    self.postMessage({
      stdout: truncateOutput(logs.join('\n')),
      stderr: truncateOutput(errors.join('\n')),
      exitCode: errors.length > 0 ? 1 : 0,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    errors.push(`RuntimeError: ${message}`);
    self.postMessage({
      stdout: truncateOutput(logs.join('\n')),
      stderr: truncateOutput(errors.join('\n')),
      exitCode: 1,
    });
  }
};
