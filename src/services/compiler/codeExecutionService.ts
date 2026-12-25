/**
 * ─────────────────────────────────────────────────────────────────
 *  Relearn.ai — Code Execution & Compiler Service
 * ─────────────────────────────────────────────────────────────────
 *
 *  Provides real headless compilation and execution for Playground
 *  and Project Workspaces using self-hosted Piston / Judge0 runners,
 *  with local sandboxing for client runtimes.
 *
 *  Adheres strictly to the Anti-AI-Slop standard:
 *  NEVER hallucinates fake compiler output with an LLM prompt.
 */

export interface CodeFile {
  name: string;
  content: string;
  encoding?: 'utf-8' | 'base64';
}

export interface ExecutionRequest {
  language: string;
  code?: string;
  files?: CodeFile[];
  stdin?: string;
  args?: string[];
  compileTimeoutMs?: number;
  runTimeoutMs?: number;
}

export interface ExecutionResult {
  success: boolean;
  stdout: string;
  stderr: string;
  exitCode: number;
  executionTimeMs: number;
  runtimeVersion?: string;
  runner: 'piston' | 'onecompiler' | 'codapi' | 'judge0' | 'local-worker' | 'offline';
  rows?: Record<string, unknown>[];
  images?: string[];
  loadedPackages?: string[];
  errorDetails?: string;
}

export interface PackageInstallResult {
  installed: string[];
  failed: Array<{ name: string; error: string }>;
  loadedPackages: string[];
}

const DEFAULT_RUNNER_URL =
  (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_PISTON_URL) ||
  '';

const PROXY_RUNNER_URL = '/api/code-runner';

/**
 * Normalizes user-facing language labels to standard execution engine identifiers.
 */
export function normalizeExecutionLanguage(lang: string): { language: string; version: string; defaultFilename: string } {
  const l = (lang || '').toLowerCase().trim();

  switch (l) {
    case 'python':
    case 'py':
    case 'python3':
      return { language: 'python', version: '3.10.0', defaultFilename: 'main.py' };
    case 'rust':
    case 'rs':
      return { language: 'rust', version: '1.68.2', defaultFilename: 'src/main.rs' };
    case 'csharp':
    case 'cs':
    case 'c#':
    case '.net':
    case 'dotnet':
      return { language: 'csharp.net', version: '8.0.0', defaultFilename: 'Program.cs' };
    case 'cpp':
    case 'c++':
    case 'cplusplus':
      return { language: 'cpp', version: '10.2.0', defaultFilename: 'main.cpp' };
    case 'c':
    case 'gcc':
      return { language: 'c', version: '10.2.0', defaultFilename: 'main.c' };
    case 'javascript':
    case 'js':
    case 'node':
      return { language: 'javascript', version: '18.15.0', defaultFilename: 'index.js' };
    case 'typescript':
    case 'ts':
      return { language: 'typescript', version: '5.0.3', defaultFilename: 'index.ts' };
    case 'sql':
    case 'sqlite':
    case 'sqlite3':
      return { language: 'sqlite3', version: '3.36.0', defaultFilename: 'query.sql' };
    case 'dart':
    case 'flutter':
      return { language: 'dart', version: '3.0.0', defaultFilename: 'lib/main.dart' };
    case 'go':
    case 'golang':
      return { language: 'go', version: '1.20.2', defaultFilename: 'main.go' };
    case 'java':
      return { language: 'java', version: '15.0.2', defaultFilename: 'Main.java' };
    default:
      return { language: l, version: '*', defaultFilename: 'main.txt' };
  }
}

/**
 * Executes code using a real headless engine (Piston-compatible endpoint).
 */
export async function executeCode(request: ExecutionRequest): Promise<ExecutionResult> {
  const startTime = performance.now();
  const { language, defaultFilename } = normalizeExecutionLanguage(request.language);

  // Prepare multi-file payload
  let files: CodeFile[] = [];
  if (Array.isArray(request.files) && request.files.length > 0) {
    files = request.files;
  } else if (request.code !== undefined) {
    files = [{ name: defaultFilename, content: request.code }];
  } else {
    return {
      success: false,
      stdout: '',
      stderr: 'Error: No code or files provided for execution.',
      exitCode: 1,
      executionTimeMs: 0,
      runner: 'offline',
    };
  }

  // Fast-path: Isolated browser Web Workers (zero server cost, no credit card required)
  if (typeof window !== 'undefined' && typeof Worker !== 'undefined') {
    if (language === 'javascript' || language === 'typescript') {
      return executeInWorker(
        'js',
        () => new Worker(new URL('../../workers/jsSandbox.worker.ts', import.meta.url), { type: 'module' }),
        { code: files[0]?.content || '', isTypeScript: language === 'typescript' },
        request.runTimeoutMs || (language === 'typescript' ? 10000 : 5000),
        startTime,
        language === 'typescript'
      );
    }

    if (language === 'python') {
      return executeInWorker(
        'python',
        () => new Worker(new URL('../../workers/pythonSandbox.worker.ts', import.meta.url), { type: 'module' }),
        { type: 'run', code: files[0]?.content || '', stdin: request.stdin || '' },
        request.runTimeoutMs || 20000,
        startTime,
        true
      );
    }

    if (language === 'sqlite3' || language === 'sql') {
      return executeInWorker(
        'sql',
        () => new Worker(new URL('../../workers/sqlSandbox.worker.ts', import.meta.url), { type: 'module' }),
        { code: files[0]?.content || '' },
        request.runTimeoutMs || 10000,
        startTime,
        true
      );
    }
  }

  // Remote execution via configured Piston URL or Netlify code-runner proxy
  const endpoint = DEFAULT_RUNNER_URL ? `${DEFAULT_RUNNER_URL}/execute` : PROXY_RUNNER_URL;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), (request.runTimeoutMs || 10000) + 5000);

    const payload = {
      language,
      version: '*',
      files,
      stdin: request.stdin || '',
      args: request.args || [],
      compile_timeout: request.compileTimeoutMs || 10000,
      run_timeout: request.runTimeoutMs || 5000,
    };

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (response.ok) {
      const data = await response.json();
      const duration = Number((performance.now() - startTime).toFixed(1));

      // Normalized proxy response format
      if (typeof data.exitCode === 'number' && typeof data.stdout === 'string') {
        return {
          success: Boolean(data.success),
          stdout: data.stdout,
          stderr: data.stderr || '',
          exitCode: data.exitCode,
          executionTimeMs: data.executionTimeMs || duration,
          runtimeVersion: data.runtimeVersion || data.language,
          runner: data.runner || 'onecompiler',
        };
      }

      // Raw Piston response format
      const run = data.run || {};
      const compile = data.compile || {};
      const stdout = run.stdout || compile.stdout || '';
      const stderr = [compile.stderr, run.stderr].filter(Boolean).join('\n');
      const exitCode = typeof run.code === 'number' ? run.code : typeof compile.code === 'number' ? compile.code : 0;

      return {
        success: exitCode === 0 && !stderr,
        stdout,
        stderr,
        exitCode,
        executionTimeMs: duration,
        runtimeVersion: data.version || data.language,
        runner: 'piston',
      };
    }
  } catch (err: any) {
    console.warn('[CodeExecutionService] Remote execution runner unreachable:', err?.message || err);
  }

  // If remote runner is offline, provide transparent and actionable status
  const elapsed = Number((performance.now() - startTime).toFixed(1));
  const offlineMessage = [
    `[Execution Server Status: Offline / Not Connected]`,
    `Real toolchain compilation requires a running Piston or container sandbox instance.`,
    ``,
    `To execute ${language} in production or local development:`,
    `1. Deploy Piston runner (docker run -d -p 2000:2000 ghcr.io/engineer-man/piston)`,
    `2. Set VITE_PISTON_URL="http://localhost:2000/api/v2" in your .env`,
    `3. Or launch the Eclipse Theia workspace to run native commands in the interactive terminal.`,
  ].join('\n');

  return {
    success: false,
    stdout: '',
    stderr: offlineMessage,
    exitCode: 126,
    executionTimeMs: elapsed,
    runner: 'offline',
    errorDetails: 'Execution host unreachable',
  };
}

const cachedWorkers = new Map<string, Worker>();

/**
 * Executes code inside an isolated Web Worker with a hard timeout kill switch.
 * Cached workers (e.g. Pyodide / SQLite-WASM) are terminated and evicted on timeout.
 */
function executeInWorker(
  key: string,
  createWorker: () => Worker,
  payload: Record<string, unknown>,
  timeoutMs: number,
  startTime: number,
  reuseWorker: boolean
): Promise<ExecutionResult> {
  return new Promise((resolve) => {
    let worker = reuseWorker ? cachedWorkers.get(key) : undefined;
    if (!worker) {
      worker = createWorker();
      if (reuseWorker) {
        cachedWorkers.set(key, worker);
      }
    }

    let settled = false;
    const cleanup = (terminate: boolean) => {
      worker!.onmessage = null;
      worker!.onerror = null;
      if (terminate || !reuseWorker) {
        worker!.terminate();
        cachedWorkers.delete(key);
      }
    };

    const startTimer = (limitMs: number, label: string) =>
      setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup(true);
        resolve({
          success: false,
          stdout: '',
          stderr: label,
          exitCode: 124,
          executionTimeMs: Number((performance.now() - startTime).toFixed(1)),
          runner: 'local-worker',
        });
      }, limitMs);

    // Allow extra time while WASM runtimes cold-boot from CDN, then enforce strict run timeout.
    const coldStartMs = key === 'python' ? Math.max(timeoutMs, 60000) : timeoutMs;
    let timer = startTimer(
      coldStartMs,
      `Execution Timeout: Runtime initialization or program exceeded ${coldStartMs}ms limit and was terminated.`
    );

    worker.onmessage = (
      event: MessageEvent<{
        type?: string;
        stdout?: string;
        stderr?: string;
        exitCode?: number;
        rows?: Record<string, unknown>[];
        images?: string[];
        loadedPackages?: string[];
      }>
    ) => {
      if (settled) return;
      if (event.data?.type === 'runtime_ready') {
        clearTimeout(timer);
        timer = startTimer(
          timeoutMs,
          `Execution Timeout: Program exceeded ${timeoutMs}ms limit and was terminated.`
        );
        return;
      }
      settled = true;
      clearTimeout(timer);
      const { stdout = '', stderr = '', exitCode = 0, rows, images, loadedPackages } = event.data || {};
      cleanup(false);
      resolve({
        success: exitCode === 0 && !stderr,
        stdout,
        stderr,
        exitCode,
        executionTimeMs: Number((performance.now() - startTime).toFixed(1)),
        runner: 'local-worker',
        rows,
        images,
        loadedPackages,
      });
    };

    worker.onerror = (err: ErrorEvent) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanup(true);
      resolve({
        success: false,
        stdout: '',
        stderr: `WorkerError: ${err.message || 'Sandbox execution failed.'}`,
        exitCode: 1,
        executionTimeMs: Number((performance.now() - startTime).toFixed(1)),
        runner: 'local-worker',
      });
    };

    worker.postMessage(payload);
  });
}

/**
 * Installs Python packages inside the cached Pyodide Web Worker via loadPackage / micropip.
 */
export function installPythonPackages(
  packages: string[],
  onProgress?: (message: string) => void,
  timeoutMs = 60000
): Promise<PackageInstallResult> {
  if (typeof window === 'undefined' || typeof Worker === 'undefined') {
    return Promise.resolve({
      installed: [],
      failed: [{ name: 'worker', error: 'Web Workers are unavailable in this environment.' }],
      loadedPackages: [],
    });
  }

  return new Promise((resolve) => {
    let worker = cachedWorkers.get('python');
    if (!worker) {
      worker = new Worker(new URL('../../workers/pythonSandbox.worker.ts', import.meta.url), { type: 'module' });
      cachedWorkers.set('python', worker);
    }

    let settled = false;
    const cleanup = (terminate: boolean) => {
      worker!.onmessage = null;
      worker!.onerror = null;
      if (terminate) {
        worker!.terminate();
        cachedWorkers.delete('python');
      }
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup(true);
      resolve({
        installed: [],
        failed: [{ name: 'timeout', error: `Package installation exceeded ${timeoutMs / 1000}s timeout.` }],
        loadedPackages: [],
      });
    }, timeoutMs);

    worker.onmessage = (
      event: MessageEvent<{
        type?: string;
        message?: string;
        installed?: string[];
        failed?: Array<{ name: string; error: string }>;
        loadedPackages?: string[];
      }>
    ) => {
      const data = event.data || {};
      if (data.type === 'install_progress' && data.message) {
        onProgress?.(data.message);
        return;
      }
      if (data.type === 'install_result') {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        cleanup(false);
        resolve({
          installed: Array.isArray(data.installed) ? data.installed : [],
          failed: Array.isArray(data.failed) ? data.failed : [],
          loadedPackages: Array.isArray(data.loadedPackages) ? data.loadedPackages : [],
        });
      }
    };

    worker.onerror = (err: ErrorEvent) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanup(true);
      resolve({
        installed: [],
        failed: [{ name: 'worker', error: err.message || 'Package installation worker failed.' }],
        loadedPackages: [],
      });
    };

    worker.postMessage({ type: 'install', packages });
  });
}

let cachedReactRuntime: string | null = null;
let reactRuntimeFetchPromise: Promise<string> | null = null;
let cachedTailwindCss: string | null = null;
let tailwindFetchPromise: Promise<string> | null = null;

/**
 * Fetches and caches the locally generated Tailwind utility CSS (/sandbox/tailwind.css).
 */
export async function getLocalTailwindCss(): Promise<string> {
  if (cachedTailwindCss !== null) return cachedTailwindCss;
  if (!tailwindFetchPromise) {
    tailwindFetchPromise = fetch('/sandbox/tailwind.css')
      .then((res) => (res.ok ? res.text() : ''))
      .then((css) => {
        cachedTailwindCss = css;
        return css;
      })
      .catch(() => '');
  }
  return tailwindFetchPromise;
}

/**
 * Fetches and caches the locally bundled React 19 + ReactDOM runtime (/sandbox/react-runtime.js).
 */
export async function getLocalReactRuntime(): Promise<string> {
  if (cachedReactRuntime) return cachedReactRuntime;
  if (!reactRuntimeFetchPromise) {
    reactRuntimeFetchPromise = (async () => {
      const res = await fetch('/sandbox/react-runtime.js');
      if (!res.ok) {
        throw new Error(`Failed to load local React runtime (HTTP ${res.status})`);
      }
      const text = await res.text();
      if (!text || text.length < 1000) {
        throw new Error('Local React runtime bundle is empty or corrupted.');
      }
      cachedReactRuntime = text;
      return text;
    })().catch((err) => {
      reactRuntimeFetchPromise = null;
      throw err;
    });
  }
  return reactRuntimeFetchPromise;
}

interface PendingTranspileRequest {
  fileName: string;
  cacheKey: string;
  resolve: (result: { compiledJs?: string; error?: string }) => void;
  timer: ReturnType<typeof setTimeout>;
}

const MAX_TRANSPILE_CACHE_ENTRIES = 200;
const transpileCache = new Map<string, { compiledJs?: string; error?: string }>();
const pendingTranspileRequests = new Map<string, PendingTranspileRequest>();
let transpileRequestSeq = 0;

function getOrCreateReactTranspilerWorker(): Worker {
  const existing = cachedWorkers.get('react-transpiler');
  if (existing) return existing;

  const worker = new Worker(new URL('../../workers/jsSandbox.worker.ts', import.meta.url), {
    type: 'module',
  });

  worker.onmessage = (
    event: MessageEvent<{
      type?: string;
      requestId?: string;
      fileName?: string;
      compiledJs?: string;
      error?: string;
    }>
  ) => {
    if (event.data?.type !== 'transpile_result') return;
    const reqId = event.data.requestId;
    if (!reqId) return;

    const pending = pendingTranspileRequests.get(reqId);
    if (!pending) return;

    clearTimeout(pending.timer);
    pendingTranspileRequests.delete(reqId);

    const result = { compiledJs: event.data.compiledJs, error: event.data.error };
    if (result.compiledJs && !result.error) {
      if (transpileCache.size >= MAX_TRANSPILE_CACHE_ENTRIES) {
        const oldestKey = transpileCache.keys().next().value;
        if (oldestKey !== undefined) transpileCache.delete(oldestKey);
      }
      transpileCache.set(pending.cacheKey, result);
    }
    pending.resolve(result);
  };

  worker.onerror = (err: ErrorEvent) => {
    const errMsg = `JSX Transpiler Worker Error: ${err.message || 'Unknown error'}`;
    for (const [reqId, pending] of pendingTranspileRequests.entries()) {
      clearTimeout(pending.timer);
      pendingTranspileRequests.delete(reqId);
      pending.resolve({ error: `${pending.fileName}: ${errMsg}` });
    }
    worker.terminate();
    cachedWorkers.delete('react-transpiler');
  };

  cachedWorkers.set('react-transpiler', worker);
  return worker;
}

/**
 * Transpiles React JSX/TSX locally inside a dedicated, request-multiplexed Web Worker.
 * Concurrent calls for multi-file projects are routed by requestId and cached by file+source.
 */
export function transpileReactCode(
  code: string,
  fileName = 'App.tsx',
  timeoutMs = 15000
): Promise<{ compiledJs?: string; error?: string }> {
  const cacheKey = `${fileName}\0${code}`;
  const cached = transpileCache.get(cacheKey);
  if (cached) {
    return Promise.resolve(cached);
  }

  if (typeof window === 'undefined' || typeof Worker === 'undefined') {
    return Promise.resolve({ error: 'Web Workers are unavailable in this environment.' });
  }

  return new Promise((resolve) => {
    const worker = getOrCreateReactTranspilerWorker();
    const requestId = `tr_${++transpileRequestSeq}`;

    const timer = setTimeout(() => {
      const pending = pendingTranspileRequests.get(requestId);
      if (!pending) return;
      pendingTranspileRequests.delete(requestId);
      // If no other requests remain, reset the worker in case the compiler actually hung.
      if (pendingTranspileRequests.size === 0) {
        worker.terminate();
        cachedWorkers.delete('react-transpiler');
      }
      pending.resolve({
        error: `JSX transpilation timed out after ${timeoutMs / 1000}s for "${fileName}".`,
      });
    }, timeoutMs);

    pendingTranspileRequests.set(requestId, {
      fileName,
      cacheKey,
      resolve,
      timer,
    });

    worker.postMessage({ type: 'transpile_react', requestId, code, fileName });
  });
}

export interface SandboxPackageManifest {
  packages: Record<string, { version: string; file: string; bytes: number }>;
}

const CORE_REACT_IMPORTS = new Set([
  'react',
  'react-dom',
  'react-dom/client',
  'react/jsx-runtime',
]);

let cachedManifest: SandboxPackageManifest | null = null;
let manifestFetchPromise: Promise<SandboxPackageManifest> | null = null;
const cachedPackageBundles = new Map<string, string>();
const inFlightPackageFetches = new Map<string, Promise<string>>();

/**
 * Extracts unique package names from TypeScript CommonJS `require("...")` calls.
 */
export function extractRequiredPackages(compiledJs: string): string[] {
  const found = new Set<string>();
  const re = /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(compiledJs)) !== null) {
    const spec = match[1].trim();
    if (!spec || spec.startsWith('.') || spec.startsWith('/') || CORE_REACT_IMPORTS.has(spec)) continue;
    // Normalize subpath imports to package name (e.g. 'lucide-react/icons' -> 'lucide-react')
    const pkgName = spec.startsWith('@')
      ? spec.split('/').slice(0, 2).join('/')
      : spec.split('/')[0];
    if (!CORE_REACT_IMPORTS.has(pkgName)) {
      found.add(pkgName);
    }
  }
  return Array.from(found);
}

async function getSandboxManifest(): Promise<SandboxPackageManifest> {
  if (cachedManifest) return cachedManifest;
  if (!manifestFetchPromise) {
    manifestFetchPromise = (async () => {
      const res = await fetch('/sandbox/manifest.json');
      if (!res.ok) {
        throw new Error(`Failed to load sandbox package manifest (HTTP ${res.status})`);
      }
      const data = (await res.json()) as SandboxPackageManifest;
      cachedManifest = data;
      return data;
    })().catch((err) => {
      manifestFetchPromise = null;
      throw err;
    });
  }
  return manifestFetchPromise;
}

async function fetchPackageBundle(pkgName: string, fileUrl: string): Promise<string> {
  const cached = cachedPackageBundles.get(pkgName);
  if (cached) return cached;

  const existing = inFlightPackageFetches.get(pkgName);
  if (existing) return existing;

  const promise = (async () => {
    const res = await fetch(fileUrl);
    if (!res.ok) {
      throw new Error(`Failed to load package "${pkgName}" (HTTP ${res.status})`);
    }
    const code = await res.text();
    cachedPackageBundles.set(pkgName, code);
    return code;
  })().finally(() => {
    inFlightPackageFetches.delete(pkgName);
  });

  inFlightPackageFetches.set(pkgName, promise);
  return promise;
}

/**
 * Resolves and caches all third-party npm packages imported by transpiled React code
 * against the local /sandbox/manifest.json registry.
 */
export async function resolveReactDependencies(
  compiledJs: string,
  timeoutMs = 15000
): Promise<{
  bundles: string[];
  resolved: Array<{ name: string; version: string }>;
  error?: string;
}> {
  const required = extractRequiredPackages(compiledJs);
  if (required.length === 0) {
    return { bundles: [], resolved: [] };
  }

  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error(`Dependency resolution timed out after ${timeoutMs / 1000}s.`)), timeoutMs)
  );

  try {
    return await Promise.race([
      (async () => {
        const manifest = await getSandboxManifest();
        const missing = required.filter((pkg) => !manifest.packages?.[pkg]);
        if (missing.length > 0) {
          return {
            bundles: [],
            resolved: [],
            error: `Unsupported or unavailable package(s): ${missing.map((m) => `"${m}"`).join(', ')}. These package(s) are not available in the current React runtime.`,
          };
        }

        const bundles = await Promise.all(
          required.map((pkg) => fetchPackageBundle(pkg, manifest.packages[pkg].file))
        );
        const resolved = required.map((pkg) => ({
          name: pkg,
          version: manifest.packages[pkg].version,
        }));

        return { bundles, resolved };
      })(),
      timeoutPromise,
    ]);
  } catch (err: any) {
    return {
      bundles: [],
      resolved: [],
      error: err?.message || 'Dependency resolution failed.',
    };
  }
}
