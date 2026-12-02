/**
 * Isolated Web Worker for JavaScript execution.
 * Runs off the main thread with no access to DOM, localStorage, cookies, or network APIs.
 */

const MAX_OUTPUT_BYTES = 64 * 1024;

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

self.onmessage = (event: MessageEvent<{ code: string }>) => {
  const { code } = event.data;
  const logs: string[] = [];
  const errors: string[] = [];

  const sandboxConsole = {
    log: (...args: unknown[]) => logs.push(args.map(formatArg).join(' ')),
    info: (...args: unknown[]) => logs.push(args.map(formatArg).join(' ')),
    warn: (...args: unknown[]) => logs.push('[WARN] ' + args.map(formatArg).join(' ')),
    error: (...args: unknown[]) => errors.push(args.map(formatArg).join(' ')),
  };

  try {
    // Shadow global console inside the executed function
    const runner = new Function('console', code);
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
