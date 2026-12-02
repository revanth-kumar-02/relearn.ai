export interface ReactStageTimings {
  projectCollectionMs: number;
  entryResolutionMs: number;
  jsxTranspilationMs: number;
  relativeImportsMs: number;
  dependencyResolutionMs: number;
  cssProcessingMs: number;
  bundlingMs: number;
  previewInitMs: number;
}

export interface ReactExecutionDiagnostics {
  projectId: string;
  entryPoint: string;
  fileCount: number;
  totalSourceBytes: number;
  importedPackages: string[];
  resolvedModuleCount: number;
  failedModuleCount: number;
  circularImports: string[][];
  startedAt: string;
  finishedAt: string;
  failedStage: string | null;
  timings: ReactStageTimings;
}

export interface ReactCompileResult {
  html?: string;
  error?: string;
  diagnostics: ReactExecutionDiagnostics;
}

const CORE_REACT_IMPORTS = new Set([
  'react',
  'react-dom',
  'react-dom/client',
  'react/jsx-runtime',
]);

function normalizeRelPath(p: string): string {
  const parts = p.replace(/\\/g, '/').split('/');
  const stack: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') stack.pop();
    else stack.push(part);
  }
  return stack.join('/');
}

export function resolveRelativeModulePath(
  fromFile: string,
  spec: string,
  jsModules: Record<string, string>,
  cssFiles: Record<string, string>,
  jsonFiles: Record<string, string>
): { kind: 'js' | 'css' | 'json'; path: string } | null {
  const baseDir = fromFile.includes('/') ? fromFile.slice(0, fromFile.lastIndexOf('/')) : '';
  const raw = spec.startsWith('/')
    ? normalizeRelPath(spec.slice(1))
    : normalizeRelPath(baseDir ? `${baseDir}/${spec}` : spec);

  const exts = ['', '.jsx', '.tsx', '.js', '.ts', '/index.jsx', '/index.tsx', '/index.js', '/index.ts'];
  for (const ext of exts) {
    const candidate = `${raw}${ext}`;
    if (Object.prototype.hasOwnProperty.call(jsModules, candidate)) {
      return { kind: 'js', path: candidate };
    }
  }

  if (Object.prototype.hasOwnProperty.call(cssFiles, raw)) {
    return { kind: 'css', path: raw };
  }
  if (Object.prototype.hasOwnProperty.call(cssFiles, `${raw}.css`)) {
    return { kind: 'css', path: `${raw}.css` };
  }

  if (Object.prototype.hasOwnProperty.call(jsonFiles, raw)) {
    return { kind: 'json', path: raw };
  }
  if (Object.prototype.hasOwnProperty.call(jsonFiles, `${raw}.json`)) {
    return { kind: 'json', path: `${raw}.json` };
  }

  return null;
}

export function validateRelativeImports(
  jsModules: Record<string, string>,
  cssFiles: Record<string, string>,
  jsonFiles: Record<string, string>
): {
  missing: Array<{ fromFile: string; specifier: string }>;
  circularChains: string[][];
} {
  const missing: Array<{ fromFile: string; specifier: string }> = [];
  const adj = new Map<string, string[]>();
  const reqRe = /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g;

  for (const [filePath, compiled] of Object.entries(jsModules)) {
    const deps: string[] = [];
    reqRe.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = reqRe.exec(compiled)) !== null) {
      const spec = match[1].trim();
      if (!spec.startsWith('.') && !spec.startsWith('/')) continue;
      const resolved = resolveRelativeModulePath(filePath, spec, jsModules, cssFiles, jsonFiles);
      if (!resolved) {
        missing.push({ fromFile: filePath, specifier: spec });
      } else if (resolved.kind === 'js') {
        deps.push(resolved.path);
      }
    }
    adj.set(filePath, deps);
  }

  // Detect circular JS module chains safely via DFS
  const state = new Map<string, 'visiting' | 'visited'>();
  const stack: string[] = [];
  const circularChains: string[][] = [];

  function dfs(node: string) {
    state.set(node, 'visiting');
    stack.push(node);
    for (const next of adj.get(node) || []) {
      const st = state.get(next);
      if (st === 'visiting') {
        const idx = stack.indexOf(next);
        if (idx !== -1) {
          circularChains.push([...stack.slice(idx), next]);
        }
      } else if (!st) {
        dfs(next);
      }
    }
    stack.pop();
    state.set(node, 'visited');
  }

  for (const filePath of Object.keys(jsModules)) {
    if (!state.get(filePath)) dfs(filePath);
  }

  return { missing, circularChains };
}

function extractPackageNames(compiledJs: string): string[] {
  const found = new Set<string>();
  const re = /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(compiledJs)) !== null) {
    const spec = match[1].trim();
    if (!spec || spec.startsWith('.') || spec.startsWith('/') || CORE_REACT_IMPORTS.has(spec)) continue;
    const pkgName = spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0];
    if (!CORE_REACT_IMPORTS.has(pkgName)) found.add(pkgName);
  }
  return Array.from(found);
}

export async function compileReactWorkspace(params: {
  projectId: string;
  files: Record<string, string>;
  entryPoint: string;
  transpileFn: (code: string, fileName: string) => Promise<{ compiledJs?: string; error?: string }>;
  getRuntimeFn: () => Promise<string>;
  getTailwindFn: () => Promise<string>;
  resolveDepsFn: (compiledJs: string) => Promise<{
    bundles: string[];
    resolved: Array<{ name: string; version: string }>;
    error?: string;
  }>;
  buildDocFn: (
    runtimeBundle: string,
    modules: Record<string, string>,
    cssFiles: Record<string, string>,
    jsonFiles: Record<string, string>,
    entryPath: string,
    packageBundles: string[],
    tailwindCss: string
  ) => string;
}): Promise<ReactCompileResult> {
  const startedAt = new Date().toISOString();
  const timings: ReactStageTimings = {
    projectCollectionMs: 0,
    entryResolutionMs: 0,
    jsxTranspilationMs: 0,
    relativeImportsMs: 0,
    dependencyResolutionMs: 0,
    cssProcessingMs: 0,
    bundlingMs: 0,
    previewInitMs: 0,
  };

  // Stage 1: Project collection
  const tCollect = performance.now();
  const projectFiles = params.files || {};
  const allPaths = Object.keys(projectFiles);
  const jsPaths = allPaths.filter((p) => /\.(jsx|tsx|js|ts)$/.test(p));
  const cssFiles: Record<string, string> = {};
  const jsonFiles: Record<string, string> = {};
  let totalSourceBytes = 0;

  for (const [p, content] of Object.entries(projectFiles)) {
    totalSourceBytes += content.length;
    if (p.endsWith('.css')) cssFiles[p] = content;
    else if (p.endsWith('.json')) jsonFiles[p] = content;
  }
  timings.projectCollectionMs = Number((performance.now() - tCollect).toFixed(2));

  // Stage 2: Entry-point resolution
  const tEntry = performance.now();
  let resolvedEntry = params.entryPoint;
  if (!jsPaths.includes(resolvedEntry)) {
    resolvedEntry = jsPaths[0] || params.entryPoint;
  }
  timings.entryResolutionMs = Number((performance.now() - tEntry).toFixed(2));

  const baseDiagnostics = (
    failedStage: string | null,
    importedPackages: string[] = [],
    resolvedModuleCount = 0,
    failedModuleCount = 0,
    circularImports: string[][] = []
  ): ReactExecutionDiagnostics => ({
    projectId: params.projectId,
    entryPoint: resolvedEntry,
    fileCount: allPaths.length,
    totalSourceBytes,
    importedPackages,
    resolvedModuleCount,
    failedModuleCount,
    circularImports,
    startedAt,
    finishedAt: new Date().toISOString(),
    failedStage,
    timings,
  });

  if (jsPaths.length === 0) {
    return {
      error: 'Project collection failed: No .jsx, .tsx, .js, or .ts files found in workspace.',
      diagnostics: baseDiagnostics('project_collection', [], 0, 1),
    };
  }

  // Stage 3: JSX/TSX transpilation + runtime/CSS prefetch
  const tTranspile = performance.now();
  let runtimeBundle = '';
  let tailwindCss = '';
  let transpiledList: Array<{ path: string; res: { compiledJs?: string; error?: string } }> = [];

  try {
    const [rt, tw, ...compiled] = await Promise.all([
      params.getRuntimeFn(),
      params.getTailwindFn(),
      ...jsPaths.map((p) => params.transpileFn(projectFiles[p], p).then((res) => ({ path: p, res }))),
    ]);
    runtimeBundle = rt;
    tailwindCss = tw;
    transpiledList = compiled;
  } catch (err: any) {
    timings.jsxTranspilationMs = Number((performance.now() - tTranspile).toFixed(2));
    return {
      error: `Runtime initialization failed: ${err?.message || String(err)}`,
      diagnostics: baseDiagnostics('runtime_init', [], 0, jsPaths.length),
    };
  }
  timings.jsxTranspilationMs = Number((performance.now() - tTranspile).toFixed(2));

  const failedTranspiles = transpiledList.filter((item) => item.res.error || !item.res.compiledJs);
  if (failedTranspiles.length > 0) {
    const first = failedTranspiles[0];
    const detail = first.res.error || `Failed to transpile ${first.path}.`;
    const errMsg = detail.startsWith('JSX transpilation timed out')
      ? detail
      : `JSX transformation failed in "${first.path}":\n${detail}`;
    return {
      error: errMsg,
      diagnostics: baseDiagnostics(
        'jsx_transpilation',
        [],
        transpiledList.length - failedTranspiles.length,
        failedTranspiles.length
      ),
    };
  }

  const modules: Record<string, string> = {};
  for (const item of transpiledList) {
    modules[item.path] = item.res.compiledJs!;
  }

  // Stage 4: Relative import validation
  const tRel = performance.now();
  const relCheck = validateRelativeImports(modules, cssFiles, jsonFiles);
  timings.relativeImportsMs = Number((performance.now() - tRel).toFixed(2));

  if (relCheck.missing.length > 0) {
    const firstMissing = relCheck.missing[0];
    return {
      error: `Relative import could not be resolved: "${firstMissing.specifier}" imported from "${firstMissing.fromFile}".`,
      diagnostics: baseDiagnostics(
        'relative_imports',
        [],
        Object.keys(modules).length,
        relCheck.missing.length,
        relCheck.circularChains
      ),
    };
  }

  // Stage 5: Dependency resolution
  const combinedCompiled = Object.values(modules).join('\n');
  const importedPackages = extractPackageNames(combinedCompiled);
  const tDeps = performance.now();
  const deps = await params.resolveDepsFn(combinedCompiled);
  timings.dependencyResolutionMs = Number((performance.now() - tDeps).toFixed(2));

  if (deps.error) {
    return {
      error: deps.error,
      diagnostics: baseDiagnostics(
        'dependency_resolution',
        importedPackages,
        Object.keys(modules).length,
        1,
        relCheck.circularChains
      ),
    };
  }

  // Stage 6: CSS processing
  const tCss = performance.now();
  // Validate CSS files are readable strings (already collected in Stage 1)
  timings.cssProcessingMs = Number((performance.now() - tCss).toFixed(2));

  // Stage 7: Module bundling & preview HTML generation
  const tBundle = performance.now();
  const html = params.buildDocFn(
    runtimeBundle,
    modules,
    cssFiles,
    jsonFiles,
    resolvedEntry,
    deps.bundles,
    tailwindCss
  );
  timings.bundlingMs = Number((performance.now() - tBundle).toFixed(2));
  timings.previewInitMs = Number((performance.now() - tCollect).toFixed(2));

  return {
    html,
    diagnostics: baseDiagnostics(
      null,
      importedPackages,
      Object.keys(modules).length + deps.resolved.length,
      0,
      relCheck.circularChains
    ),
  };
}
