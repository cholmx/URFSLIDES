// Reads a .pptx (what Google Slides and PowerPoint export) in the browser: no libraries, nothing uploaded until you confirm.
const MAX_ENTRIES = 6000, MAX_ENTRY = 120 * 1024 * 1024, MAX_TOTAL = 400 * 1024 * 1024;

async function inflate(bytes, limit) {
  const rs = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')); const rd = rs.getReader(); const parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.length; if (n > limit) { await rd.cancel(); throw new Error('A file inside is too large.'); } parts.push(value); }
  const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out;
}

/** Index a zip file: name -> async () => Uint8Array. Supports stored and deflated entries. */
export function openZip(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf); const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1; for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('This is not a .pptx file.');
  const count = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true);
  if (count > MAX_ENTRIES) throw new Error('This file has too many parts.');
  const entries = new Map(); let total = 0; const dec = new TextDecoder();
  for (let i = 0; i < count; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('This file looks damaged.');
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true);
    const nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen)); p += 46 + nlen + elen + clen;
    if (name.endsWith('/')) continue;
    total += usize; if (total > MAX_TOTAL || usize > MAX_ENTRY) throw new Error('This file is too large to import.');
    entries.set(name, async () => {
      if (dv.getUint32(off, true) !== 0x04034b50) throw new Error('This file looks damaged.');
      const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true); const raw = u8.subarray(start, start + csize);
      if (method === 0) return raw.slice(); if (method === 8) return inflate(raw, Math.min(MAX_ENTRY, usize + 1024)); throw new Error('Unsupported compression.');
    });
  }
  return entries;
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unesc = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e] ?? m));
const attr = (tag, name) => { const m = new RegExp('\\b' + name + '="([^"]*)"').exec(tag); return m ? unesc(m[1]) : ''; };
const text = async (zip, name) => (zip.has(name) ? new TextDecoder().decode(await zip.get(name)()) : '');
const rels = (xml) => { const out = {}; for (const m of xml.matchAll(/<Relationship\b[^>]*>/g)) out[attr(m[0], 'Id')] = attr(m[0], 'Target'); return out; };
const resolve = (base, target) => { if (target.startsWith('/')) return target.slice(1); const parts = base.split('/').slice(0, -1); for (const seg of target.split('/')) { if (seg === '..') parts.pop(); else if (seg !== '.') parts.push(seg); } return parts.join('/'); };
const IMG = { jpg: 'image', jpeg: 'image', png: 'image', gif: 'image', webp: 'image' };

/** Text of the shapes on one slide in reading order, and the pictures it contains. */
function readSlide(xml) {
  const items = []; // {kind:'text'|'pic', ...} in document order
  const re = /<p:sp\b[\s\S]*?<\/p:sp>|<p:pic\b[\s\S]*?<\/p:pic>|<p:graphicFrame\b[\s\S]*?<\/p:graphicFrame>/g;
  for (const m of xml.matchAll(re)) {
    const s = m[0];
    if (s.startsWith('<p:pic')) { const b = /<a:blip\b[^>]*>/.exec(s); if (b) items.push({ kind: 'pic', rid: attr(b[0], 'r:embed') }); continue; }
    const ph = /<p:ph\b[^>]*>/.exec(s); const type = ph ? attr(ph[0], 'type') : '';
    if (['sldNum', 'dt', 'ftr', 'hdr'].includes(type)) continue;
    const paras = [];
    for (const p of s.matchAll(/<a:p\b[\s\S]*?<\/a:p>/g)) {
      let line = ''; for (const t of p[0].matchAll(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>|<a:br\b[^>]*\/>/g)) line += t[0].startsWith('<a:br') ? '\n' : unesc(t[1]);
      line = line.replace(/\u000b/g, '\n').trim(); if (line) paras.push(line);
    }
    if (paras.length) items.push({ kind: 'text', title: type === 'title' || type === 'ctrTitle', text: paras.join('\n') });
  }
  return items;
}

/** -> { slides: [{ n, title, body, images: [{ path, ext, bytes() }] , skipped }], count } */
export async function parsePptx(buf) {
  const zip = openZip(buf);
  const pres = await text(zip, 'ppt/presentation.xml'); if (!pres) throw new Error('This doesn’t look like a PowerPoint / Google Slides export.');
  const prels = rels(await text(zip, 'ppt/_rels/presentation.xml.rels'));
  const order = [...pres.matchAll(/<p:sldId\b[^>]*>/g)].map((m) => resolve('ppt/presentation.xml', prels[attr(m[0], 'r:id')] || ''));
  const slides = [];
  for (const [i, path] of order.entries()) {
    if (!zip.has(path)) continue;
    const xml = await text(zip, path); const srels = rels(await text(zip, path.replace(/([^/]+)$/, '_rels/$1.rels')));
    const items = readSlide(xml); const images = []; let skipped = 0;
    for (const it of items.filter((x) => x.kind === 'pic')) {
      const target = srels[it.rid]; if (!target) continue; const p = resolve(path, target); const ext = (p.split('.').pop() || '').toLowerCase();
      if (!IMG[ext] || !zip.has(p)) { skipped++; continue; }
      if (!images.some((x) => x.path === p)) images.push({ path: p, ext, bytes: zip.get(p) });
    }
    const titles = items.filter((x) => x.kind === 'text' && x.title).map((x) => x.text.replace(/\s*\n\s*/g, ' '));
    const body = items.filter((x) => x.kind === 'text').map((x) => x.text).join('\n\n');
    slides.push({ n: i + 1, title: titles[0] || '', body, images, skipped });
  }
  return { slides };
}
