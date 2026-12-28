import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const PORT = Number(process.env.SEO_PREVIEW_PORT || 4187);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
};

const EXACT_SPA_ROUTES = new Set([
  '/login',
  '/signup',
  '/reset-password',
  '/dashboard',
  '/progress',
  '/plan-details',
  '/learning-workspace',
  '/playground',
  '/admin',
]);

const PREFIX_SPA_ROUTES = ['/shared/', '/u/', '/verify/'];

function isNoIndexPath(pathname) {
  if (EXACT_SPA_ROUTES.has(pathname)) return true;
  if (PREFIX_SPA_ROUTES.some((p) => pathname.startsWith(p))) return true;
  if (pathname === '/404.html') return true;
  return false;
}

async function fileExists(filePath) {
  try {
    const stat = await fs.stat(filePath);
    return stat.isFile();
  } catch {
    return false;
  }
}

async function sendFile(res, filePath, statusCode, pathname) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME[ext] || 'application/octet-stream';
  const data = await fs.readFile(filePath);
  const headers = {
    'Content-Type': contentType,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  };
  if (isNoIndexPath(pathname) || statusCode === 404) {
    headers['X-Robots-Tag'] = 'noindex, nofollow';
  }
  res.writeHead(statusCode, headers);
  res.end(data);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
    const pathname = decodeURIComponent(url.pathname);

    // Block path traversal
    const safeRel = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '').replace(/^[/\\]+/, '');

    // Direct asset or root file
    if (safeRel) {
      const candidate = path.join(DIST_DIR, safeRel);
      if (candidate.startsWith(DIST_DIR) && (await fileExists(candidate))) {
        await sendFile(res, candidate, 200, pathname);
        return;
      }

      // Directory index (e.g., /learn/ or /learn/flutter/)
      const dirIndex = path.join(DIST_DIR, safeRel, 'index.html');
      if (dirIndex.startsWith(DIST_DIR) && (await fileExists(dirIndex))) {
        await sendFile(res, dirIndex, 200, pathname);
        return;
      }
    } else {
      const homeIndex = path.join(DIST_DIR, 'index.html');
      if (await fileExists(homeIndex)) {
        await sendFile(res, homeIndex, 200, '/');
        return;
      }
    }

    // Explicit SPA routes mirroring netlify.toml
    if (EXACT_SPA_ROUTES.has(pathname) || PREFIX_SPA_ROUTES.some((p) => pathname.startsWith(p))) {
      const spaIndex = path.join(DIST_DIR, 'index.html');
      await sendFile(res, spaIndex, 200, pathname);
      return;
    }

    // Genuine HTTP 404 for unknown paths and missing assets
    const notFoundPath = path.join(DIST_DIR, '404.html');
    if (await fileExists(notFoundPath)) {
      await sendFile(res, notFoundPath, 404, '/404.html');
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex, nofollow' });
    res.end('404 Not Found');
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(String(err));
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[SEO Preview] Serving dist/ at http://127.0.0.1:${PORT}`);
});
