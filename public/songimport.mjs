// Turn song files (plain text, ChordPro, OpenSong, OpenLyrics, ProPresenter 6) into { title, ccli, copyright, lyrics }.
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

const OL_LABEL = { v: 'Verse', c: 'Chorus', b: 'Bridge', p: 'Pre-Chorus', e: 'Ending', i: 'Intro', t: 'Tag', o: 'Outro' };
function fromOpenLyrics(xml) {
  const out = [];
  for (const m of xml.matchAll(/<verse\b([^>]*)>([\s\S]*?)<\/verse>/gi)) {
    const name = (/name\s*=\s*"([^"]*)"/i.exec(m[1]) || [])[1] || ''; const k = /^([a-z]+)\s*(\d*)/i.exec(name) || [];
    const label = (OL_LABEL[(k[1] || '').toLowerCase()] || k[1] || 'Verse') + (k[2] ? ' ' + k[2] : '');
    const text = [...m[2].matchAll(/<lines\b[^>]*>([\s\S]*?)<\/lines>/gi)].map((l) => decode(l[1].replace(/<br\s*\/?>/gi, '\n').replace(/<chord\b[^>]*\/>/gi, '').replace(/<[^>]+>/g, '')).split('\n').map((x) => x.trim()).join('\n').trim()).join('\n');
    if (text) out.push(label, text, '');
  }
  const titles = /<titles>([\s\S]*?)<\/titles>/i.exec(xml); const authors = '';
  void authors;
  return { title: titles ? tag(titles[1], 'title') : tag(xml, 'title'), ccli: tag(xml, 'ccliNo'), copyright: tag(xml, 'copyright'), lyrics: out.join('\n').trim() };
}

/** Text out of the RTF that ProPresenter 6 stores per slide (just the words: no fonts, colours or styling). */
function rtfText(rtf) {
  let out = '', depth = 0, skipDepth = 0; const stack = [];
  for (let i = 0; i < rtf.length; i++) {
    const c = rtf[i];
    if (c === '{') { stack.push(skipDepth); depth++; if (rtf[i + 1] === '\\' && rtf[i + 2] === '*') skipDepth = skipDepth || depth; }
    else if (c === '}') { if (skipDepth === depth) skipDepth = 0; depth--; stack.pop(); }
    else if (c === '\\') {
      const m = /^\\([a-zA-Z]+)(-?\d+)? ?/.exec(rtf.slice(i, i + 40));
      if (rtf[i + 1] === "'") { if (!skipDepth) out += new TextDecoder('windows-1252').decode(new Uint8Array([parseInt(rtf.substr(i + 2, 2), 16)])); i += 3; }
      else if (m) { if (/^(fonttbl|colortbl|stylesheet|info)$/.test(m[1]) && !skipDepth) skipDepth = depth; else if (!skipDepth && (m[1] === 'par' || m[1] === 'line')) out += '\n'; else if (!skipDepth && m[1] === 'u') { out += String.fromCharCode(Number(m[2]) < 0 ? Number(m[2]) + 65536 : Number(m[2])); i += 1; } i += m[0].length - 1; }
      else i += 1;
    } else if (!skipDepth && c !== '\r' && c !== '\n') out += c;
  }
  return out.replace(/\n{3,}/g, '\n\n').trim();
}
function fromPro6(xml) {
  const out = []; let last = '';
  for (const m of xml.matchAll(/<RVDisplaySlide\b([^>]*)>([\s\S]*?)<\/RVDisplaySlide>/g)) {
    const label = decode((/\blabel="([^"]*)"/.exec(m[1]) || [])[1] || '') || 'Verse';
    const rtf = /RTFData="([^"]+)"/.exec(m[2]); if (!rtf) continue;
    let text = ''; try { text = rtfText(atob(rtf[1])); } catch { /* skip */ }
    if (!text) continue;
    if (label !== last) { out.push('', label); last = label; } else out.push('');
    out.push(text);
  }
  const attr = (n) => decode((new RegExp(`\\b${n}="([^"]*)"`).exec(xml) || [])[1] || '');
  return { title: attr('CCLISongTitle') || attr('title'), ccli: attr('CCLISongNumber'), copyright: attr('CCLICopyrightInfo'), lyrics: out.join('\n').replace(/\n{3,}/g, '\n\n').trim() };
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
  if (/<RVPresentationDocument/i.test(body)) songs = [fromPro6(body)];
  else if (/openlyrics|<verse\b[^>]*>\s*<lines/i.test(body)) songs = [fromOpenLyrics(body)];
  else if (/<song[\s>]/i.test(body) && /<lyrics/i.test(body)) songs = [fromOpenSong(body)];
  else if (/^\s*\{\s*(t|title|start_of_|soc|sov)/im.test(body)) songs = [fromChordPro(body)];
  else if (/^\s*(-{3,}|={3,})\s*$/m.test(body)) songs = body.split(/^\s*(?:-{3,}|={3,})\s*$/m).filter((c) => c.trim()).map((c) => fromText(c, '', true));
  else songs = [fromText(body, base, false)];
  return songs.filter(Boolean).map((s) => ({ ...s, title: s.title || base || 'Untitled' })).filter((s) => s.lyrics);
}
