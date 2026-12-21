// Shared helpers (used by the operator app, the output page and tests).

export const SECTION_KINDS = {
  verse:     { label: 'Verse',      color: '#3b82f6' },
  prechorus: { label: 'Pre-chorus', color: '#a855f7' },
  chorus:    { label: 'Chorus',     color: '#22c55e' },
  bridge:    { label: 'Bridge',     color: '#f59e0b' },
  intro:     { label: 'Intro',      color: '#9ca3af' },
  ending:    { label: 'Ending',     color: '#9ca3af' },
  tag:       { label: 'Tag',        color: '#ef4444' },
};

export const GROUP_TYPES = {
  song:          { label: 'Song',          color: '#3b82f6' },
  sermon:        { label: 'Sermon',        color: '#8b5cf6' },
  looping:       { label: 'Looping',       color: '#14b8a6' },
  announcements: { label: 'Announcements', color: '#f59e0b' },
  welcome:       { label: 'Welcome',       color: '#ec4899' },
};

export const kindColor = (kind) => (SECTION_KINDS[kind] || {}).color || 'transparent';

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

const LABEL_RE = /^\s*[\[(]?\s*(verse|chorus|refrain|pre[\s-]?chorus|bridge|intro|outro|ending|tag|interlude|instrumental)\b\s*(\d+)?\s*[:\])]?\s*$/i;

function kindFromWord(word) {
  const w = word.toLowerCase().replace(/[\s-]/g, '');
  if (w === 'verse') return 'verse';
  if (w === 'chorus' || w === 'refrain') return 'chorus';
  if (w === 'prechorus') return 'prechorus';
  if (w === 'bridge') return 'bridge';
  if (w === 'intro' || w === 'interlude' || w === 'instrumental') return 'intro';
  if (w === 'outro' || w === 'ending') return 'ending';
  if (w === 'tag') return 'tag';
  return 'verse';
}

/**
 * Turn pasted lyrics into sections. Blocks are separated by blank lines.
 * A first line like "Verse 1" or "[Chorus]" labels the block. A label with no
 * lines under it repeats the most recent section of that kind.
 */
export function parseLyrics(raw) {
  const blocks = String(raw || '').replace(/\r\n?/g, '\n').split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const sections = [];
  const counts = {};
  const lastByKind = {};
  for (const block of blocks) {
    const lines = block.split('\n');
    const m = LABEL_RE.exec(lines[0]);
    let kind = 'verse', label = '', body = block;
    if (m) {
      kind = kindFromWord(m[1]);
      const num = m[2];
      body = lines.slice(1).join('\n').trim();
      label = SECTION_KINDS[kind].label + (num ? ` ${num}` : '');
      if (!body && lastByKind[kind]) body = lastByKind[kind].text;
      if (!body) continue;
      if (!num && (kind === 'verse')) label = '';
    }
    if (!label) {
      counts[kind] = (counts[kind] || 0) + 1;
      label = kind === 'verse' ? `Verse ${counts[kind]}` : SECTION_KINDS[kind].label;
    } else if (kind === 'verse') {
      counts[kind] = Math.max(counts[kind] || 0, Number((/\d+/.exec(label) || [0])[0]));
    }
    const section = { kind, label, text: body };
    lastByKind[kind] = section;
    sections.push(section);
  }
  return sections;
}

/** Sections -> slides, splitting any section longer than maxLines. */
export function sectionsToSlides(sections, maxLines = 4) {
  const slides = [];
  for (const s of sections) {
    const lines = s.text.split('\n');
    const parts = [];
    for (let i = 0; i < lines.length; i += maxLines) parts.push(lines.slice(i, i + maxLines).join('\n'));
    parts.forEach((text, i) => slides.push({
      id: uid(), kind: s.kind, text,
      label: parts.length > 1 ? `${s.label} (${i + 1}/${parts.length})` : s.label,
    }));
  }
  return slides;
}

/** Flat list of every slide in a service, with its group. */
export function flattenService(groups) {
  const out = [];
  for (const g of groups) for (const s of g.slides) out.push({ group: g, slide: s });
  return out;
}

/** Shrink font until the text fits its box (binary search). */
export function fitText(box, textEl, { min = 10, max = 400 } = {}) {
  const h = box.clientHeight, w = box.clientWidth;
  if (!h || !w) return;
  let lo = min, hi = Math.min(max, h);
  textEl.style.fontSize = hi + 'px';
  if (textEl.scrollHeight <= h && textEl.scrollWidth <= w) return;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    textEl.style.fontSize = mid + 'px';
    if (textEl.scrollHeight <= h && textEl.scrollWidth <= w) lo = mid; else hi = mid;
  }
  textEl.style.fontSize = lo + 'px';
}

export const DEFAULT_THEME = { bg: 'linear-gradient(135deg,#0a1e3d 0%,#0e4a63 100%)', color: '#ffffff', font: 'system-ui, sans-serif', uppercase: false };

export const KIND_BADGE = { verse: null, prechorus: 'P', chorus: 'C', bridge: 'B', intro: 'I', ending: 'E', tag: 'T' };
