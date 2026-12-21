#!/usr/bin/env node
'use strict';
// Tiny static file server for dist/ (used for previews). Mirrors the _redirects rules.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const dist = path.join(__dirname, '..', 'dist');
const TYPES = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', webmanifest: 'application/manifest+json', svg: 'image/svg+xml', png: 'image/png', ico: 'image/x-icon' };
http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.startsWith('/output/')) p = '/output.html'; else if (p.startsWith('/remote/')) p = '/remote.html'; else if (p === '/') p = '/index.html';
  const f = path.join(dist, path.normalize(p));
  if (!f.startsWith(dist) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404).end('Not found'); return; }
  res.writeHead(200, { 'Content-Type': TYPES[f.split('.').pop()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(f).pipe(res);
}).listen(Number(process.env.PORT) || 3000, '0.0.0.0', () => console.log('Serving dist/ on port ' + (process.env.PORT || 3000)));
