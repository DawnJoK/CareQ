// Fast static server for the production web build (minified, gzip/brotli-compressed, long-cache for hashed assets).
//   npm run web:prod        (builds apps/shell to dist-web/ and serves it on http://localhost:8081)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist-web');
const PORT = Number(process.env.PORT || 8081);
// Optional: forward API calls to the BFF so app and API share one origin (used in GitHub Codespaces).
const API = process.env.API_PROXY ? new URL(process.env.API_PROXY) : null;
const isApi = (url) => !!API && /^\/(graphql|ws)(\?|$)/.test(url);
const target = (req) => ({ hostname: API.hostname, port: API.port || 80, path: req.url, method: req.method, headers: { ...req.headers, host: API.host } });
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.woff2': 'font/woff2' };
const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.json', '.svg', '.ttf']);

if (!fs.existsSync(path.join(ROOT, 'index.html'))) { console.error('dist-web/ not found. Run: npm run web:build'); process.exit(1); }

// Read + compress each file once, keep it in memory.
const cache = new Map();
function load(file) {
  let hit = cache.get(file);
  if (hit) return hit;
  const ext = path.extname(file);
  const raw = fs.readFileSync(file);
  hit = { raw, ext, br: null, gz: null };
  if (COMPRESSIBLE.has(ext) && raw.length > 1024) {
    hit.br = zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } });
    hit.gz = zlib.gzipSync(raw, { level: 9 });
  }
  cache.set(file, hit);
  return hit;
}

const server = http.createServer((req, res) => {
  if (isApi(req.url)) {
    const up = http.request(target(req), (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    up.on('error', () => { res.writeHead(502); res.end('API not reachable'); });
    return req.pipe(up);
  }
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file = path.join(ROOT, url);
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); } // no path traversal
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(ROOT, 'index.html'); // single-page app fallback
  const { raw, ext, br, gz } = load(file);
  const accept = req.headers['accept-encoding'] || '';
  const headers = { 'Content-Type': TYPES[ext] || 'application/octet-stream', Vary: 'Accept-Encoding' };
  headers['Cache-Control'] = file.includes(`${path.sep}_expo${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache';
  let body = raw;
  if (br && /\bbr\b/.test(accept)) { headers['Content-Encoding'] = 'br'; body = br; } else if (gz && /\bgzip\b/.test(accept)) { headers['Content-Encoding'] = 'gzip'; body = gz; }
  headers['Content-Length'] = body.length;
  res.writeHead(200, headers);
  res.end(body);
});

// WebSocket upgrades (live notifications) are tunnelled to the BFF.
server.on('upgrade', (req, socket, head) => {
  if (!isApi(req.url)) return socket.destroy();
  const up = http.request(target(req));
  up.on('upgrade', (r, upSocket, upHead) => {
    const headers = r.rawHeaders.reduce((out, v, i) => (i % 2 ? `${out}${v}\r\n` : `${out}${v}: `), '');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\n${headers}\r\n`);
    if (upHead.length) socket.write(upHead);
    if (head.length) upSocket.write(head);
    upSocket.on('error', () => socket.destroy());
    socket.on('error', () => upSocket.destroy());
    upSocket.pipe(socket).pipe(upSocket);
  });
  up.on('error', () => socket.destroy());
  up.end();
});

server.listen(PORT, () => console.log(`CareQ web (production build) on http://localhost:${PORT}${API ? `, API forwarded to ${API.origin}` : ''}`));
