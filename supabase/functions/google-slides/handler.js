// Fetches a link-shared Google Slides deck as .pptx for the signed-in team (the browser can't: Google doesn't allow it).
// Plain ES module with no platform code, so it runs in Supabase Edge Functions (Deno) and in Node tests.
const GOOGLE_HOST = /(^|\.)(google\.com|googleusercontent\.com)$/;
const MAX = 80 * 1024 * 1024;
export const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };

const json = (status, error) => new Response(JSON.stringify({ error }), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

// The platform has already checked the token's signature. Here we only insist it is a signed-in person's token, not the public key.
function role(auth) {
  try {
    const p = String(auth || '').replace(/^Bearer\s+/i, '').split('.')[1];
    const b = p.replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(b + '='.repeat((4 - (b.length % 4)) % 4))).role;
  } catch { return null; }
}

export async function handle(req, { fetchImpl = fetch } = {}) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json(405, 'Use POST.');
  if (role(req.headers.get('authorization')) !== 'authenticated') return json(401, 'Sign in first.');
  let body = {}; try { body = await req.json(); } catch { /* empty */ }
  const m = /^https:\/\/docs\.google\.com\/presentation\/d\/([A-Za-z0-9_-]{20,100})/.exec(String(body.url || '').trim());
  if (!m) return json(400, 'Paste a Google Slides link, like https://docs.google.com/presentation/d/…');
  let url = `https://docs.google.com/presentation/d/${m[1]}/export/pptx`;
  try {
    let r;
    for (let hop = 0; hop < 6; hop++) {
      r = await fetchImpl(url, { redirect: 'manual', headers: { 'User-Agent': 'Mozilla/5.0 (compatible; slide-import)' } });
      if (r.status >= 300 && r.status < 400 && r.headers.get('location')) {
        const next = new URL(r.headers.get('location'), url);
        if (next.protocol !== 'https:' || !GOOGLE_HOST.test(next.hostname)) return json(502, 'Google sent us somewhere unexpected.');
        if (next.hostname === 'accounts.google.com') return json(403, 'That deck is private. In Google Slides choose Share → General access → “Anyone with the link” (Viewer), then try again — or download it as .pptx and upload that instead.');
        url = next.toString(); continue;
      }
      break;
    }
    if (!r.ok) return json(r.status === 404 ? 404 : 403, r.status === 404 ? 'Google couldn’t find that presentation.' : 'Google wouldn’t share that deck. Set sharing to “Anyone with the link” (Viewer), or upload the .pptx file instead.');
    if (Number(r.headers.get('content-length') || 0) > MAX) return json(413, 'That deck is too large to import (80 MB limit).');
    const buf = new Uint8Array(await r.arrayBuffer());
    if (buf.length > MAX) return json(413, 'That deck is too large to import (80 MB limit).');
    if (buf.length < 4 || buf[0] !== 0x50 || buf[1] !== 0x4b) return json(403, 'Google didn’t return a presentation. Set sharing to “Anyone with the link” (Viewer), or upload the .pptx file instead.');
    return new Response(buf, { status: 200, headers: { ...CORS, 'Content-Type': 'application/octet-stream' } });
  } catch { return json(502, 'Couldn’t reach Google. Check the connection, or upload the .pptx file instead.'); }
}
