/**
 * Isolated Web Worker for Python execution via Pyodide (WebAssembly).
 * Lazy-loads Pyodide on first execution and supports stdin + stdout/stderr capture.
 */

const PYODIDE_CDN_URL = 'https://cdn.jsdelivr.net/pyodide/v0.27.5/full/pyodide.mjs';
const MAX_OUTPUT_BYTES = 64 * 1024;

let pyodideInstance: any = null;
let pyodideLoadPromise: Promise<any> | null = null;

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

function truncateOutput(text: string): string {
  if (text.length <= MAX_OUTPUT_BYTES) return text;
  return text.slice(0, MAX_OUTPUT_BYTES) + '\n[Output truncated at 64 KB]';
}

self.onmessage = async (event: MessageEvent<{ code: string; stdin?: string }>) => {
  const { code, stdin = '' } = event.data;

  try {
    const pyodide = await getPyodide();

    // Reset stdout/stderr buffers and wire stdin lines for this run
    pyodide.globals.set('__relearn_stdin__', stdin);
    pyodide.globals.set('__relearn_code__', code);

    const harness = `
import sys, io, builtins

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

_exit_code = 0
try:
    exec(compile(__relearn_code__, "<playground>", "exec"), {"__name__": "__main__"})
except SystemExit as e:
    _exit_code = int(e.code) if isinstance(e.code, int) else (0 if e.code is None else 1)
except BaseException:
    import traceback
    traceback.print_exc(file=_stderr_buf)
    _exit_code = 1
finally:
    sys.stdout = _orig_stdout
    sys.stderr = _orig_stderr
    builtins.input = _orig_input

(_stdout_buf.getvalue(), _stderr_buf.getvalue(), _exit_code)
`;

    const result = await pyodide.runPythonAsync(harness);
    const [stdout, stderr, exitCode] = result.toJs();
    if (typeof result.destroy === 'function') result.destroy();

    self.postMessage({
      stdout: truncateOutput(String(stdout || '')),
      stderr: truncateOutput(String(stderr || '')),
      exitCode: Number(exitCode || 0),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    self.postMessage({
      stdout: '',
      stderr: `Python Sandbox Error: ${message}`,
      exitCode: 1,
    });
  }
};
