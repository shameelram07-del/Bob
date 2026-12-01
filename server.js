// Jarvis home server: serves the screen and the /api/* data.
// Run with:  node server.js   (Node 18+, no installs needed)
// Then open http://<this-computer's-ip>:8080 on the iPhone or tablet.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handle } from './lib/api.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 8080;

// Load .env if present (simple KEY=value lines).
const envFile = path.join(ROOT, '.env');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/i);
    if (m && !line.trim().startsWith('#') && process.env[m[1]] === undefined) {
      process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  }
}

// Only these folders/files are public.
const PUBLIC = ['index.html', 'css/', 'js/', 'manifest.webmanifest', 'icons/'];
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml',
};

function send(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (url.pathname.startsWith('/api/')) {
    const { status, body } = await handle(url.pathname.slice(5));
    return send(res, status, body);
  }

  let requested;
  try {
    requested = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname);
  } catch {
    return send(res, 400, 'Bad request', 'text/plain');
  }
  // Resolve first, THEN check, so tricks like "css/../.env" can't escape.
  const file = path.resolve(ROOT, '.' + path.posix.sep + requested.replace(/^\/+/, ''));
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  const allowed = !rel.startsWith('..') && !path.isAbsolute(rel)
    && PUBLIC.some((p) => rel === p || (p.endsWith('/') && rel.startsWith(p)));
  if (!allowed) return send(res, 404, 'Not found', 'text/plain');
  try {
    if (!(await stat(file)).isFile()) throw new Error('not a file');
    send(res, 200, await readFile(file), TYPES[path.extname(file)] ?? 'application/octet-stream');
  } catch {
    send(res, 404, 'Not found', 'text/plain');
  }
});

server.listen(PORT, () => console.log(`Jarvis running on http://localhost:${PORT}`));
