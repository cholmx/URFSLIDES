#!/usr/bin/env node
'use strict';
// Builds the static site into dist/ for hosts like Bolt: the app files, plus the Supabase connection.
// Reads SUPABASE_URL / SUPABASE_ANON_KEY (or the VITE_ versions Bolt sets) from the environment or a .env file.
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');

function env(name) {
  for (const k of [name, 'VITE_' + name]) if (process.env[k]) return process.env[k].trim();
  try {
    const m = new RegExp(`^(?:VITE_)?${name}\\s*=\\s*["']?([^"'\\r\\n]+)`, 'm').exec(fs.readFileSync(path.join(root, '.env'), 'utf8'));
    if (m) return m[1].trim();
  } catch { /* no .env */ }
  return '';
}

(async () => {
  fs.rmSync(dist, { recursive: true, force: true });
  fs.cpSync(path.join(root, 'public'), dist, { recursive: true });
  fs.writeFileSync(path.join(dist, 'fonts.css'), '/* imported fonts load from Supabase */\n');
  try { fs.copyFileSync(path.join(root, 'server', 'data', 'web.json.gz'), path.join(dist, 'bible-web.bin')); } // the bundled Bible, read by the browser
  catch { console.warn('! server/data/web.json.gz is missing: Scripture lookup will not work.'); }
  const url = env('SUPABASE_URL'), anonKey = env('SUPABASE_ANON_KEY');
  if (!url || !anonKey) {
    console.warn('! SUPABASE_URL / SUPABASE_ANON_KEY not found. The site will build, but will ask for them when opened.');
    fs.writeFileSync(path.join(dist, 'config.js'), 'window.WP_SUPABASE = null;\nwindow.WP_NEEDS_CONFIG = true;\n');
  } else {
    const vsn = env('SUPABASE_REALTIME_VSN'); // only for testing against a stand-in server; leave unset on Bolt
    fs.writeFileSync(path.join(dist, 'config.js'), `window.WP_SUPABASE = ${JSON.stringify({ url, anonKey, ...(vsn ? { vsn } : {}) })};\n`);
  }
  await require('esbuild').build({ entryPoints: [path.join(root, 'supabase/client/backend.mjs')], bundle: true, format: 'esm', platform: 'browser', target: 'es2022', minify: true, outfile: path.join(dist, 'backend.mjs'), logLevel: 'warning' });
  console.log('Built dist/ (' + (url ? 'Supabase connected' : 'no Supabase keys') + ')');
})().catch((e) => { console.error(e); process.exit(1); });
