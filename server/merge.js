'use strict';
// Three-way merge of a service, so two people (or one person who edited offline) don't overwrite each other.
// base = the version both started from, mine = what is being saved, theirs = what is stored now.
// Compare by value, ignoring key order (Postgres stores JSON with its own key order).
const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
const same = (a, b) => JSON.stringify(canon(a ?? null)) === JSON.stringify(canon(b ?? null));

function order(primary, secondary, keep) {
  const out = primary.filter((id) => keep.has(id));
  const placed = new Set(out);
  for (const id of secondary.filter((x) => keep.has(x) && !placed.has(x))) {
    const i = secondary.indexOf(id);
    let after = -1;
    for (let j = i - 1; j >= 0; j--) { const k = out.indexOf(secondary[j]); if (k >= 0) { after = k; break; } }
    out.splice(after + 1, 0, id); placed.add(id);
  }
  return out;
}
const seqOf = (ids, among) => ids.filter((id) => among.has(id));

function mergeGroups(base, mine, theirs) {
  const map = (l) => new Map((l || []).map((g) => [g.id, g]));
  const B = map(base), M = map(mine), T = map(theirs);
  const ids = new Set([...B.keys(), ...M.keys(), ...T.keys()]);
  const result = new Map(); const conflicts = [];
  for (const id of ids) {
    const b = B.get(id), m = M.get(id), t = T.get(id);
    let pick;
    if (same(m, t)) pick = m;
    else if (same(m, b)) pick = t;
    else if (same(t, b)) pick = m;
    else { pick = t; conflicts.push({ id, title: (m || t || b).title || '', mine: m || null, theirs: t || null }); }
    if (pick) result.set(id, pick);
  }
  const bIds = (base || []).map((g) => g.id), mIds = (mine || []).map((g) => g.id), tIds = (theirs || []).map((g) => g.id);
  const moved = (ids2) => { const among = new Set(ids2); return !same(seqOf(ids2, new Set(bIds)), seqOf(bIds, among)); };
  const mineMoved = moved(mIds), theirsMoved = moved(tIds);
  const [primary, secondary] = mineMoved && !theirsMoved ? [mIds, tIds] : [tIds, mIds];
  const finalIds = order(primary, secondary, new Set(result.keys()));
  for (const id of result.keys()) if (!finalIds.includes(id)) finalIds.push(id);
  return { groups: finalIds.map((id) => result.get(id)), conflicts };
}

function scalar(b, m, t) { return same(m, t) ? m : same(m, b) ? t : same(t, b) ? m : t; }

function mergeService(base, mine, theirs) {
  const g = mergeGroups(base.groups, mine.groups, theirs.groups);
  return {
    state: { title: scalar(base.title, mine.title, theirs.title), date: scalar(base.date, mine.date, theirs.date), theme: scalar(base.theme, mine.theme, theirs.theme), groups: g.groups },
    conflicts: g.conflicts,
  };
}
module.exports = { mergeGroups, mergeService };
