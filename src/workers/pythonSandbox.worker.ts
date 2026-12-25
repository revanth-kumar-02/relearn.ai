/**
 * Isolated Web Worker for Python execution via Pyodide (CPython WebAssembly).
 * Supports real package installation via Pyodide + micropip and captures Matplotlib/Seaborn charts.
 */

const PYODIDE_CDN_URL = 'https://cdn.jsdelivr.net/pyodide/v0.27.5/full/pyodide.mjs';
const MAX_OUTPUT_BYTES = 64 * 1024;
const VALID_PKG_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;

let pyodideInstance: any = null;
let pyodideLoadPromise: Promise<any> | null = null;
let micropipReady = false;

async function getPyodide() {
  if (pyodideInstance) return pyodideInstance;
  if (!pyodideLoadPromise) {
    pyodideLoadPromise = (async () => {
      const { loadPyodide } = await import(/* @vite-ignore */ PYODIDE_CDN_URL);
      pyodideInstance = await loadPyodide();
      return pyodideInstance;
    })();
  }
  return pyodideLoadPromise;
}

function getLoadedPackageList(pyodide: any): string[] {
  try {
    return Object.keys(pyodide?.loadedPackages || {}).sort();
  } catch {
    return [];
  }
}

function truncateOutput(text: string): string {
  if (text.length <= MAX_OUTPUT_BYTES) return text;
  return text.slice(0, MAX_OUTPUT_BYTES) + '\n[Output truncated at 64 KB]';
}

async function handleInstall(packages: string[]) {
  const pyodide = await getPyodide();
  const installed: string[] = [];
  const failed: Array<{ name: string; error: string }> = [];

  for (const rawName of packages) {
    const pkg = rawName.trim();
    if (!pkg) continue;
    if (!VALID_PKG_RE.test(pkg)) {
      failed.push({ name: pkg, error: 'Invalid package name.' });
      continue;
    }

    const loaded = pyodide.loadedPackages || {};
    if (loaded[pkg] || loaded[pkg.toLowerCase()]) {
      installed.push(pkg);
      self.postMessage({ type: 'install_progress', message: `${pkg}: already installed` });
      continue;
    }

    self.postMessage({ type: 'install_progress', message: `Installing ${pkg}...` });

    try {
      // Try official Pyodide binary/WASM package first (numpy, pandas, matplotlib, sympy, scikit-learn, etc.)
      await pyodide.loadPackage(pkg);
      installed.push(pkg);
      self.postMessage({ type: 'install_progress', message: `Installed ${pkg} (Pyodide)` });
    } catch {
      // Fall back to micropip for pure-Python PyPI wheels (e.g., seaborn)
      try {
        if (!micropipReady) {
          await pyodide.loadPackage('micropip');
          micropipReady = true;
        }
        const micropip = pyodide.pyimport('micropip');
        await micropip.install(pkg);
        installed.push(pkg);
        self.postMessage({ type: 'install_progress', message: `Installed ${pkg} (micropip)` });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        failed.push({ name: pkg, error: msg.split('\n').slice(-2).join(' ').trim() });
      }
    }
  }

  self.postMessage({
    type: 'install_result',
    installed,
    failed,
    loadedPackages: getLoadedPackageList(pyodide),
  });
}

async function handleRun(code: string, stdin = '') {
  // Detect shell-style pip commands before compiling as Python
  const lines = code.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (/^!?\s*pip3?\s+install\b/i.test(trimmed)) {
      self.postMessage({
        type: 'run_result',
        stdout: '',
        stderr:
          `Line ${i + 1}: "${trimmed}" is a shell command, not valid Python syntax.\n` +
          `Remove the pip line and import supported packages directly in your Python code.`,
        exitCode: 2,
        images: [],
      });
      return;
    }
  }

  const pyodide = await getPyodide();
  // Automatically resolve and load Pyodide-supported packages imported by user code
  try {
    await pyodide.loadPackagesFromImports(code);
  } catch {
    // Let Python execution report ModuleNotFoundError with full traceback if unavailable
  }
  // Signal main thread that runtime/packages are ready so execution timeout only counts user code.
  self.postMessage({ type: 'runtime_ready' });
  pyodide.globals.set('__relearn_stdin__', stdin);
  pyodide.globals.set('__relearn_code__', code);

  const harness = `
import sys, io, os, builtins, base64

os.environ["MPLBACKEND"] = "Agg"

_stdin_lines = __relearn_stdin__.splitlines()
_stdin_idx = 0

def _sandbox_input(prompt=""):
    global _stdin_idx
    if prompt:
        sys.stdout.write(str(prompt))
    if _stdin_idx < len(_stdin_lines):
        val = _stdin_lines[_stdin_idx]
        _stdin_idx += 1
        return val
    raise EOFError("EOF when reading a line (provide stdin input before running)")

_stdout_buf = io.StringIO()
_stderr_buf = io.StringIO()
_orig_stdout, _orig_stderr, _orig_input = sys.stdout, sys.stderr, builtins.input

sys.stdout = _stdout_buf
sys.stderr = _stderr_buf
builtins.input = _sandbox_input

_captured_images = []
_orig_plt_show = None
_plt_mod = None

try:
    import matplotlib
    matplotlib.use("Agg", force=True)
    import matplotlib.pyplot as _plt
    _plt_mod = _plt
    _orig_plt_show = _plt.show
    def _capture_show(*args, **kwargs):
        for num in list(_plt.get_fignums()):
            fig = _plt.figure(num)
            buf = io.BytesIO()
            fig.savefig(buf, format="png", dpi=140, bbox_inches="tight")
            buf.seek(0)
            _captured_images.append("data:image/png;base64," + base64.b64encode(buf.read()).decode("ascii"))
            _plt.close(fig)
    _plt.show = _capture_show
except Exception:
    pass

_exit_code = 0
try:
    _compiled = compile(__relearn_code__, "<playground>", "exec")
    exec(_compiled, {"__name__": "__main__"})
    # Also capture any un-shown open matplotlib figures after execution
    if _plt_mod is None and "matplotlib.pyplot" in sys.modules:
        import matplotlib.pyplot as _plt2
        _plt_mod = _plt2
    if _plt_mod is not None:
        for num in list(_plt_mod.get_fignums()):
            fig = _plt_mod.figure(num)
            buf = io.BytesIO()
            fig.savefig(buf, format="png", dpi=140, bbox_inches="tight")
            buf.seek(0)
            _captured_images.append("data:image/png;base64," + base64.b64encode(buf.read()).decode("ascii"))
            _plt_mod.close(fig)
except SystemExit as e:
    _exit_code = int(e.code) if isinstance(e.code, int) else (0 if e.code is None else 1)
except BaseException:
    import traceback
    traceback.print_exc(file=_stderr_buf)
    _exit_code = 1
finally:
    if _plt_mod is not None and _orig_plt_show is not None:
        _plt_mod.show = _orig_plt_show
    sys.stdout = _orig_stdout
    sys.stderr = _orig_stderr
    builtins.input = _orig_input

(_stdout_buf.getvalue(), _stderr_buf.getvalue(), _exit_code, _captured_images)
`;

  const result = await pyodide.runPythonAsync(harness);
  const [stdout, stderr, exitCode, images] = result.toJs();
  if (typeof result.destroy === 'function') result.destroy();

  self.postMessage({
    type: 'run_result',
    stdout: truncateOutput(String(stdout || '')),
    stderr: truncateOutput(String(stderr || '')),
    exitCode: Number(exitCode || 0),
    images: Array.isArray(images) ? images : [],
    loadedPackages: getLoadedPackageList(pyodide),
  });
}

self.onmessage = async (
  event: MessageEvent<{ type?: 'run' | 'install'; code?: string; stdin?: string; packages?: string[] }>
) => {
  const data = event.data || {};
  try {
    if (data.type === 'install') {
      await handleInstall(Array.isArray(data.packages) ? data.packages : []);
    } else {
      await handleRun(data.code || '', data.stdin || '');
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    self.postMessage({
      type: data.type === 'install' ? 'install_result' : 'run_result',
      stdout: '',
      stderr: `Python Sandbox Error: ${message}`,
      exitCode: 1,
      images: [],
      installed: [],
      failed: [{ name: 'runtime', error: message }],
    });
  }
};
