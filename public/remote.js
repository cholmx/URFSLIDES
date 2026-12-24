'use strict';
(async () => {
  const CFG = window.WP_SUPABASE || null;
  const backend = CFG && CFG.url ? (await import('/backend.mjs')).createBackend(CFG) : null; // null = the Node server
  const token = location.pathname.split('/').filter(Boolean).pop();
  const $ = (id) => document.getElementById(id);
  const main = $('main'), banner = $('banner');
  let ws = null, outline = null, live = null, operators = 0, connected = false, tab = 'control', revoked = false, delay = 1000, openGroups = null;
  const ICON = {
    prev: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M18 5v14L7 12z"/></svg>',
    next: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 5v14l11-7z"/></svg>',
  };
  const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) { if (k === 'class') e.className = v; else if (k === 'html') e.innerHTML = v; else if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'style') e.style.cssText = v; else e.setAttribute(k, v); } for (const c of kids.flat()) if (c) e.append(c); return e; };
  const buzz = () => { try { navigator.vibrate && navigator.vibrate(12); } catch { /* */ } };
  const msgIn = el('input', { type: 'text', maxlength: 140, placeholder: 'Message to the screens…', enterkeyhint: 'send' });
  const msgSend = () => { const v = msgIn.value.trim(); if (v) send({ action: 'alert', text: v }); msgIn.blur(); };
  msgIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') msgSend(); });
  const msgHide = el('button', { class: 'b', text: 'Hide', onclick: () => send({ action: 'alert', text: '' }) });
  const msgRow = el('div', { class: 'msgrow' }, msgIn, el('button', { class: 'b', text: 'Show', onclick: msgSend }), msgHide);
  const send = (obj) => { if (ws && ws.readyState === 1) { ws.send(JSON.stringify({ type: 'rc', ...obj })); buzz(); } };

  function connect() {
    ws = backend ? backend.socket('remote', token) : new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + `/ws?role=remote&token=${encodeURIComponent(token)}`);
    ws.onopen = () => { connected = true; delay = 1000; status(); };
    ws.onclose = (e) => { connected = false; status(); if (e.code === 4001) { revoked = true; showBanner('This remote link was replaced. Ask for the new link or QR code.', true); return; } if (!revoked) { setTimeout(connect, delay); delay = Math.min(delay * 2, 8000); } };
    ws.onerror = () => ws.close();
    ws.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      if (m.type === 'live') { live = m.payload; render(); }
      else if (m.type === 'outline') { outline = m.outline; render(); }
      else if (m.type === 'presence') { operators = m.operators; status(); }
      else if (m.type === 'rcack' && m.ok === false) showBanner('No operator screen is open. Open the app on the computer.', false, 3000);
    };
  }
  function showBanner(t, bad, ms) { banner.textContent = t; banner.className = bad ? 'bad' : ''; banner.classList.remove('hide'); if (ms) setTimeout(() => banner.classList.add('hide'), ms); }
  function status() {
    const s = $('status'); const t = $('stext');
    s.className = 'chip ' + (!connected ? 'bad' : operators ? 'ok' : 'warn');
    t.textContent = !connected ? 'Reconnecting…' : operators ? 'Connected' : 'Computer not open';
    if (connected && !operators) showBanner('Open the app on the computer and sign in — the remote drives that screen.', false); else if (!revoked) banner.classList.add('hide');
  }

  const cur = () => {
    if (!outline) return null; const L = outline.live || {};
    const g = outline.groups.find((x) => x.id === L.groupId); const s = g && g.slides.find((x) => x.id === L.slideId);
    return g && s ? { g, s, i: g.slides.indexOf(s) } : null;
  };
  function render() {
    $('title').textContent = (outline && outline.service) || 'Remote';
    if (tab === 'control') drawControl(); else if (tab === 'slides') drawSlides(); else drawAudio();
  }
  function drawControl() {
    const c = cur(); const L = (outline && outline.live) || {};
    const txt = !outline ? 'Waiting for the computer…' : L.mode === 'blank' ? '— Blank —' : L.mode === 'clear' ? '— Text cleared —' : L.mode === 'logo' ? '— Logo —' : c ? (c.s.text || (c.s.media ? '[' + c.s.media + ']' : '')) : 'Nothing live yet. Tap Next to start.';
    const nextT = live && live.next ? live.next.text : '';
    const now = el('div', { class: 'card', id: 'nowcard' }, el('div', { class: 'bar', style: `background:${c ? c.s.color || c.g.color : 'var(--mute)'}` }),
      el('div', { class: 'lbl' }, el('span', { text: c ? c.g.title + (c.s.label ? ' · ' + c.s.label : '') : 'Live' }), el('span', { text: outline && outline.frozen ? 'FROZEN' : outline && outline.countdown ? outline.countdown : '' })),
      el('div', { id: 'now', class: txt.startsWith('—') || !c ? 'dim' : '', text: txt }));
    const next = el('div', { class: 'card' }, el('div', { class: 'lbl', text: 'Next' }), el('div', { id: 'next', text: nextT || '—' }));
    const L2 = L.mode; msgHide.classList.toggle('on', !!(outline && outline.alert));
    main.replaceChildren(now, next,
      el('div', { class: 'big' }, el('button', { class: 'b', html: ICON.prev + ' Prev', 'aria-label': 'Previous slide', onclick: () => send({ action: 'prev' }) }), el('button', { class: 'b next', html: ICON.next + ' Next', onclick: () => send({ action: 'next' }) })),
      el('div', { class: 'row4' },
        el('button', { class: 'b' + (L2 === 'blank' ? ' on' : ''), text: 'Black', onclick: () => send({ action: 'blank' }) }),
        el('button', { class: 'b' + (L2 === 'clear' ? ' on' : ''), text: 'Hide words', onclick: () => send({ action: 'clear' }) }),
        el('button', { class: 'b' + (L2 === 'logo' ? ' on' : ''), text: 'Logo', onclick: () => send({ action: 'logo' }) }),
        el('button', { class: 'b' + (outline && outline.frozen ? ' on' : ''), text: outline && outline.frozen ? 'Release' : 'Hold', onclick: () => send({ action: 'freeze' }) }),
        el('button', { class: 'b', text: 'Back', onclick: () => send({ action: 'back' }) })),
      el('div', { class: 'row2' }, el('button', { class: 'b', text: 'Welcome screen', onclick: () => send({ action: 'welcome' }) }), el('button', { class: 'b', text: outline && outline.music && outline.music.on ? 'Stop music' : 'Start music', onclick: () => send({ action: 'music' }) })),
      msgRow);
    // swipe on the card
    let x0 = null; now.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
    now.addEventListener('touchend', (e) => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 60) send({ action: dx < 0 ? 'next' : 'prev' }); });
  }
  function drawSlides() {
    if (!outline) return main.replaceChildren(el('div', { class: 'note', text: 'Waiting for the computer…' }));
    const L = outline.live || {};
    if (!openGroups) openGroups = new Set([L.groupId || (outline.groups[0] && outline.groups[0].id)]);
    main.replaceChildren(el('div', { class: 'note', text: 'Tap a slide to put it on screen.' }), ...outline.groups.map((g) => {
      const open = openGroups.has(g.id);
      return el('div', { class: 'grp' },
        el('div', { class: 'gh', onclick: () => { open ? openGroups.delete(g.id) : openGroups.add(g.id); drawSlides(); } }, el('i', { style: `background:${g.color}` }), el('span', { text: g.title }), el('span', { class: 'n', text: g.slides.length + (open ? ' ▾' : ' ▸') })),
        ...(open ? g.slides.map((s, i) => el('button', { class: 'sl' + (L.slideId === s.id && L.mode === 'slide' ? ' live' : ''), onclick: () => send({ action: 'goto', groupId: g.id, slideId: s.id }) },
          el('div', { class: 'bar', style: `background:${s.color || g.color}` }), el('span', { class: 't', text: s.text || (s.media ? '[' + s.media + ']' : s.label || 'Slide ' + (i + 1)) }), el('span', { class: 'k', text: s.label ? s.label.replace(/^Verse /, 'V').replace(/^Chorus.*/, 'C').slice(0, 4) : String(i + 1) }))) : []));
    }));
    const live2 = main.querySelector('.sl.live'); if (live2 && !drawSlides.scrolled) { live2.scrollIntoView({ block: 'center' }); drawSlides.scrolled = true; }
  }
  function drawAudio() {
    const mu = (outline && outline.music) || {}; const mix = (outline && outline.mix) || { music: 1, video: 1 };
    const slider = (label, key, act) => el('div', { class: 'card slider' }, el('div', { class: 'lbl' }, el('span', { text: label }), el('span', { text: Math.round(mix[key] * 100) + '%' })),
      el('input', { type: 'range', min: 0, max: 100, value: Math.round(mix[key] * 100), oninput: (e) => { e.target.previousSibling.lastChild.textContent = e.target.value + '%'; if (!slider.t) slider.t = setTimeout(() => { slider.t = 0; send({ action: act, value: Number(e.target.value) / 100 }); }, 80); }, onchange: (e) => send({ action: act, value: Number(e.target.value) / 100 }) }));
    main.replaceChildren(
      el('div', { class: 'card' }, el('div', { class: 'lbl', text: 'Background music' }), el('div', { style: 'margin-bottom:10px', text: mu.name || (mu.has ? 'Track ready' : 'No music on this item') }),
        el('button', { class: 'b', style: 'height:56px;width:100%;font-size:16px', text: mu.on ? 'Stop music' : 'Start music', onclick: () => send({ action: 'music' }) })),
      slider('Music volume', 'music', 'mixMusic'), slider('Video volume', 'video', 'mixVideo'),
      outline && outline.video ? el('div', { class: 'card' }, el('div', { class: 'lbl', text: 'Video on screen' }), el('div', { class: 'row2', style: 'margin:0' },
        el('button', { class: 'b', text: outline.videoPaused ? 'Play' : 'Pause', onclick: () => send({ action: outline.videoPaused ? 'play' : 'pause' }) }), el('button', { class: 'b', text: 'Restart', onclick: () => send({ action: 'restart' }) }))) : null);
  }

  $('tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; tab = b.dataset.t; document.querySelectorAll('#tabs button').forEach((x) => x.classList.toggle('on', x === b)); drawSlides.scrolled = false; render(); });
  // keep the screen awake while presenting
  let lock = null; $('wake').addEventListener('click', async () => {
    try { if (lock) { await lock.release(); lock = null; $('wake').textContent = 'Keep awake'; } else if (navigator.wakeLock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; $('wake').textContent = 'Keep awake'; }); $('wake').textContent = 'Awake ✓'; } else showBanner('This browser can’t keep the screen awake.', false, 3000); } catch { showBanner('Couldn’t keep the screen awake.', false, 3000); }
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ws && ws.readyState > 1 && !revoked) connect(); });
  status(); render(); connect();
})();
