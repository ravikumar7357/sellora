#!/usr/bin/env node
/* SERVE THE PAGE WITHOUT DOCKER: public/ on http://localhost:8081, with the same rules as nginx.conf / Firebase Hosting
 * (unknown paths answer index.html; pages no-cache; pictures a day; dot-files never). No dependencies.
 *
 *   node scripts/serve.js              port 8081 (PORT=xxxx to change), this computer only
 *   Ctrl+C stops it.
 * Build first: node scripts/assemble.js */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');

const PUB = path.join(__dirname, '..', 'public');
const PORT = Number(process.env.PORT || 8081);
const HOST = process.env.HOST || '127.0.0.1';
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};

if (!fs.existsSync(path.join(PUB, 'index.html'))) {
  console.error('public/index.html is missing — run: node scripts/assemble.js');
  process.exit(1);
}

http.createServer((req, res) => {
  let rel;
  try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
  if (rel === '/healthz') { res.writeHead(200, { 'content-type': 'text/plain' }).end('ok\n'); return; }
  if (rel.split('/').some(p => p.startsWith('.'))) { res.writeHead(404).end(); return; }
  let file = path.join(PUB, path.normalize(rel));
  if (!file.startsWith(PUB)) { res.writeHead(404).end(); return; }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  const ext = path.extname(file).toLowerCase();
  if (!fs.existsSync(file)) {
    if (/\.(png|jpg|jpeg|svg|ico|woff2)$/.test(ext)) { res.writeHead(404).end(); return; }
    file = path.join(PUB, 'index.html');
  }
  const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
  const cache = /\.(png|jpg|jpeg|svg|ico|woff2)$/.test(file) ? 'public, max-age=86400' : 'no-cache, max-age=0, must-revalidate';
  res.writeHead(200, { 'content-type': type, 'cache-control': cache, 'x-content-type-options': 'nosniff' });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, HOST, () => console.log(`Sellora (new frontend) on http://localhost:${PORT} — Ctrl+C to stop`));
