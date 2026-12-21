// Turn song files (plain text, ChordPro, OpenSong XML) into { title, ccli, copyright, lyrics }.
// Chords are dropped: the projector only shows words.
const CHORD = /^[A-G][#b]?(m|maj|min|dim|aug|sus|add)?\d*(\/[A-G][#b]?)?$/;
const OS_LABEL = { V: 'Verse', C: 'Chorus', B: 'Bridge', P: 'Pre-Chorus', T: 'Tag', I: 'Intro', E: 'Ending' };
const decode = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, '&');
const tag = (xml, name) => { const m = new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i').exec(xml); return m ? decode(m[1].replace(/<!\[CDATA\[|\]\]>/g, '')).trim() : ''; };
const isChordLine = (l) => { const t = l.trim().split(/\s+/); return t.length > 0 && t[0] !== '' && t.every((x) => CHORD.test(x)) && !/^[A-G]$/.test(l.trim()) ; };

function stripChords(text) {
  return text.replace(/\r\n?/g, '\n').split('\n').filter((l) => !isChordLine(l) && !l.startsWith('.')).map((l) => l.replace(/\[[A-G][^\]]{0,8}\]/g, '').replace(/\s+$/, '')).join('\n');
}

function fromOpenSong(xml) {
  let lyrics = tag(xml, 'lyrics'); if (!lyrics) return null;
  const lines = lyrics.replace(/\r\n?/g, '\n').split('\n'); const out = [];
  for (const raw of lines) {
    if (raw.startsWith('.') || raw.startsWith(';') || raw.startsWith('_')) continue;
    const m = /^\[([A-Za-z]+)\s*(\d*)\]\s*$/.exec(raw.trim());
    if (m) { out.push(''); out.push(`${OS_LABEL[m[1].toUpperCase()] || m[1]}${m[2] ? ' ' + m[2] : ''}`); continue; }
    out.push(raw.replace(/^ /, '').replace(/\|+/g, '').replace(/\s+$/, ''));
  }
  return { title: tag(xml, 'title'), ccli: tag(xml, 'ccli'), copyright: tag(xml, 'copyright'), lyrics: out.join('\n').replace(/\n{3,}/g, '\n\n').trim() };
}

function fromChordPro(text) {
  const meta = {}; const out = []; let open = false;
  const close = () => { if (open) { out.push(''); open = false; } };
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const d = /^\s*\{\s*([a-z_]+)\s*:?\s*(.*?)\s*\}\s*$/i.exec(raw);
    if (d) {
      const k = d[1].toLowerCase(), v = d[2];
      if (k === 't' || k === 'title') meta.title = v;
      else if (k === 'ccli' || k === 'ccli_song') meta.ccli = v;
      else if (k === 'copyright') meta.copyright = v;
      else if (k === 'soc' || k === 'start_of_chorus') { close(); out.push('', 'Chorus'); }
      else if (k === 'sov' || k === 'start_of_verse') { close(); out.push('', v || 'Verse'); }
      else if (k === 'sob' || k === 'start_of_bridge') { close(); out.push('', 'Bridge'); }
      else if (k === 'eoc' || k === 'eov' || k === 'eob' || k === 'end_of_chorus' || k === 'end_of_verse' || k === 'end_of_bridge') out.push('');
      else if (k === 'c' || k === 'comment' || k === 'ci') out.push('', v);
      continue;
    }
    if (raw.trim().startsWith('#')) continue;
    out.push(raw.replace(/\[[^\]]{1,10}\]/g, '').replace(/\s+$/, ''));
  }
  return { title: meta.title || '', ccli: meta.ccli || '', copyright: meta.copyright || '', lyrics: out.join('\n').replace(/\n{3,}/g, '\n\n').trim() };
}

function fromText(chunk, fallbackTitle, titleFirst) {
  const meta = {}; let lines = stripChords(chunk).split('\n');
  while (lines.length && !lines[0].trim()) lines.shift();
  if (titleFirst && lines.length) meta.title = lines.shift().trim();
  while (lines.length) { const m = /^(title|ccli|copyright|author)\s*[:=]\s*(.*)$/i.exec(lines[0].trim()); if (!m) break; meta[m[1].toLowerCase()] = m[2].trim(); lines.shift(); }
  return { title: meta.title || fallbackTitle, ccli: meta.ccli || '', copyright: meta.copyright || '', lyrics: lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() };
}

/** One file or pasted blob -> array of songs. Text containing lines of --- or === is several songs, each starting with its title. */
export function parseSongText(name, text) {
  const base = String(name || '').replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
  const body = String(text || '').replace(/^\uFEFF/, '');
  let songs = [];
  if (/<song[\s>]/i.test(body) && /<lyrics/i.test(body)) songs = [fromOpenSong(body)];
  else if (/^\s*\{\s*(t|title|start_of_|soc|sov)/im.test(body)) songs = [fromChordPro(body)];
  else if (/^\s*(-{3,}|={3,})\s*$/m.test(body)) songs = body.split(/^\s*(?:-{3,}|={3,})\s*$/m).filter((c) => c.trim()).map((c) => fromText(c, '', true));
  else songs = [fromText(body, base, false)];
  return songs.filter(Boolean).map((s) => ({ ...s, title: s.title || base || 'Untitled' })).filter((s) => s.lyrics);
}
