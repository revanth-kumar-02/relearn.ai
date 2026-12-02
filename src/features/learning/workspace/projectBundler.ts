export function normalizePath(p: string): string {
  const parts = p.replace(/\\/g, '/').split('/');
  const stack: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      stack.pop();
    } else {
      stack.push(part);
    }
  }
  return stack.join('/');
}

export function getDirname(filePath: string): string {
  const norm = normalizePath(filePath);
  const idx = norm.lastIndexOf('/');
  return idx === -1 ? '' : norm.slice(0, idx);
}

/**
 * Resolves a relative import or asset path (e.g. ./Header, ../styles/App.css) against files map.
 */
export function resolveRelativeFile(
  fromFile: string,
  specifier: string,
  files: Record<string, string>,
  extensions: string[] = ['', '.jsx', '.tsx', '.js', '.ts', '.css', '.json', '/index.jsx', '/index.tsx', '/index.js', '/index.ts']
): string | null {
  if (!specifier) return null;
  const cleanSpec = specifier.split('?')[0].split('#')[0];
  const baseDir = getDirname(fromFile);
  const candidateBase = cleanSpec.startsWith('/')
    ? normalizePath(cleanSpec.slice(1))
    : normalizePath(baseDir ? `${baseDir}/${cleanSpec}` : cleanSpec);

  for (const ext of extensions) {
    const candidate = candidateBase + ext;
    if (Object.prototype.hasOwnProperty.call(files, candidate)) {
      return candidate;
    }
  }
  return null;
}

export interface HtmlBundleResult {
  html: string;
  warnings: string[];
  resolvedFiles: string[];
}

/**
 * Bundles a multi-file HTML project by resolving relative <link rel="stylesheet" href="...">
 * and <script src="..."> references in exact document order.
 */
export function bundleHtmlProject(
  files: Record<string, string>,
  entryPath = 'index.html'
): HtmlBundleResult {
  const entryHtml = files[entryPath];
  if (typeof entryHtml !== 'string') {
    return {
      html: '',
      warnings: [`Entry file "${entryPath}" not found.`],
      resolvedFiles: [],
    };
  }

  const warnings: string[] = [];
  const resolvedFiles: string[] = [entryPath];

  // Replace relative <link rel="stylesheet" href="..."> with inline <style>
  let out = entryHtml.replace(
    /<link\b[^>]*rel\s*=\s*["']stylesheet["'][^>]*>/gi,
    (tag) => {
      const hrefMatch = tag.match(/href\s*=\s*["']([^"']+)["']/i);
      if (!hrefMatch) return tag;
      const href = hrefMatch[1].trim();
      if (/^(https?:)?\/\//i.test(href) || href.startsWith('data:')) {
        return tag;
      }
      const resolved = resolveRelativeFile(entryPath, href, files, ['', '.css']);
      if (!resolved) {
        warnings.push(`Missing stylesheet referenced in ${entryPath}: "${href}"`);
        return `<!-- Missing stylesheet: ${href} -->`;
      }
      resolvedFiles.push(resolved);
      return `<style data-file="${resolved}">\n${files[resolved]}\n</style>`;
    }
  );

  // Replace relative <script src="..."></script> with inline <script> preserving order
  out = out.replace(
    /<script\b[^>]*src\s*=\s*["']([^"']+)["'][^>]*>\s*<\/script>/gi,
    (tag, src) => {
      const cleanSrc = String(src).trim();
      if (/^(https?:)?\/\//i.test(cleanSrc) || cleanSrc.startsWith('data:')) {
        return tag;
      }
      const resolved = resolveRelativeFile(entryPath, cleanSrc, files, ['', '.js', '.mjs']);
      if (!resolved) {
        warnings.push(`Missing script referenced in ${entryPath}: "${cleanSrc}"`);
        return `<!-- Missing script: ${cleanSrc} -->`;
      }
      resolvedFiles.push(resolved);
      const safeJs = files[resolved].replace(/<\/script/gi, '<\\/script');
      return `<script data-file="${resolved}">\n${safeJs}\n</script>`;
    }
  );

  return { html: out, warnings, resolvedFiles };
}

/**
 * Extracts relative import specifiers (`./...`, `../...`) from CommonJS `require(...)` calls.
 */
export function extractRelativeImports(compiledJs: string): string[] {
  const found = new Set<string>();
  const re = /\brequire\s*\(\s*["'](\.[^"']+)["']\s*\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(compiledJs)) !== null) {
    found.add(m[1]);
  }
  return Array.from(found);
}
