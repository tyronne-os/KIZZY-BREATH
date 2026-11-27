/* KIZZY NEOCORTEX · TJ MODE admin view.
   Opens straight into the full brain. Click a tree to edit it beside the brain, press Save, and it is live on her next reply.
   Moving dots appear only for real events: a memory recalled into a reply, a link between trees, a memory she filed, a save. */
'use strict';
(() => {
  const W = 1300, H = 800, NW = 112, NH = 120, CORE = { key: 'core', label: 'NEOCORTEX', icon: '🧠' };
  const LEGACY = [
    { key: 'whoAmI', label: 'WHO AM I', icon: '🧠', region: 'Identity' },
    { key: 'itHappenedToMe', label: 'IT HAPPENED TO ME', icon: '📓', region: 'Hippocampus · episodic memory' },
    { key: 'howISound', label: 'HOW I SOUND', icon: '🎙', region: 'Voice' },
    { key: 'howILove', label: 'HOW I LOVE', icon: '💋', region: 'Attachment' },
    { key: 'e7', label: 'E7 GRAPHS', icon: '🔷', region: 'Semantic memory' },
    { key: 'privateGallery', label: 'PRIVATE GALLERY', icon: '🖼', region: 'Visual memory' },
    { key: 'consciousness', label: 'CONSCIOUSNESS', icon: '✨', region: 'Self-model' },
  ];
  const PRIV = { open: 'Shares freely', asked: 'Only if it comes up', secret: 'Secret: feels it, never tells', off: 'Off: stored, not in her mind' };
  const POS = { joy: 'pos', love: 'love', desire: 'love', pride: 'pos', calm: 'pos', gratitude: 'pos', curiosity: 'neu', curious: 'neu', longing: 'love', surprise: 'neu', determined: 'pos', excited: 'pos', playful: 'pos', focused: 'neu' };
  const tone = (e) => POS[e] || (e ? 'neg' : 'neu');
  const N = { data: null, trees: [], emotions: [], open: null, dirty: false, lastEvent: 0, timer: null, pos: {}, scale: 1 };
  const q = (s, r = document) => r.querySelector(s);
  const h = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter((k) => k != null)); return e; };
  const api = async (path, opts = {}) => {
    const r = await fetch(path, { ...opts, headers: opts.body ? { 'content-type': 'application/json' } : undefined, body: opts.body ? JSON.stringify(opts.body) : undefined });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.ok === false) throw new Error(d.error || `HTTP ${r.status}`);
    return d;
  };
  const nodes = () => [...LEGACY, ...N.trees];
  const def = (key) => key === 'core' ? CORE : nodes().find((n) => n.key === key);

  /* ── layout: two rings around the core, never overlapping ── */
  function defaultPos() {
    const out = { core: { x: W / 2, y: H / 2 } };
    LEGACY.forEach((n, i) => { const a = (i / LEGACY.length) * 2 * Math.PI - Math.PI / 2; out[n.key] = { x: W / 2 + Math.cos(a) * 300, y: H / 2 + Math.sin(a) * 200 }; });
    N.trees.forEach((n, i) => { const a = ((i + 0.5) / N.trees.length) * 2 * Math.PI - Math.PI / 2; out[n.key] = { x: W / 2 + Math.cos(a) * 585, y: H / 2 + Math.sin(a) * 325 }; });
    return out;
  }
  function loadPos() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem('kizzy.nc2.pos') || '{}'); } catch {}
    N.pos = { ...defaultPos(), ...saved, core: { x: W / 2, y: H / 2 } };
  }

  /* ── overlay ── */
  const root = h('div', { id: 'nc2', className: 'nc2', hidden: true });
  root.innerHTML = `
    <header class="nc2-head">
      <div><div class="nc2-title">KIZZY NEOCORTEX</div><div class="nc2-sub">TJ MODE · her mind, live · changes reach her on her next reply</div></div>
      <div class="nc2-actions">
        <button class="nc2-btn" id="nc2Reach">What reaches her</button>
        <button class="nc2-btn" id="nc2Journal">📓 Journal</button>
        <button class="nc2-btn" id="nc2Reset">Reset layout</button>
        <button class="nc2-btn danger" id="nc2Close">Close</button>
      </div>
    </header>
    <div class="nc2-body">
      <div class="nc2-stagewrap"><div class="nc2-stage" id="nc2Stage"><svg class="nc2-wires" id="nc2Wires" viewBox="0 0 ${W} ${H}" aria-hidden="true"></svg></div></div>
      <aside class="nc2-panel" id="nc2Panel" hidden></aside>
    </div>
    <footer class="nc2-foot">
      <div class="nc2-tier"><b>INJECTION</b><span id="nc2Inject">What reaches her each turn</span></div>
      <div class="nc2-tier"><b>INGESTION</b><span id="nc2Ingest">What feeds her trees</span></div>
      <div class="nc2-ticker" id="nc2Ticker" aria-live="polite"><i>Quiet. Dots move only when her trees are really talking.</i></div>
    </footer>
    <div class="nc2-modal" id="nc2Modal" hidden></div>`;
  document.body.append(root);
  const stage = q('#nc2Stage', root), wires = q('#nc2Wires', root), panel = q('#nc2Panel', root);

  function fit() {
    const wrap = stage.parentElement;
    N.scale = Math.min(wrap.clientWidth / W, wrap.clientHeight / H);
    stage.style.transform = `translate(-50%,-50%) scale(${N.scale})`;
  }
  window.addEventListener('resize', () => { if (!root.hidden) fit(); });

  function count(key) {
    const s = N.data?.sections?.[key] || {};
    if (N.data?.trees?.[key]) return N.data.trees[key].leaves.length;
    if (key === 'whoAmI') return ['professional', 'social', 'academic', 'romantic', 'selfImage'].filter((k) => s[k]).length;
    if (key === 'itHappenedToMe') return (s.entries || []).length;
    if (key === 'howILove') return (s.deposits || []).length + (s.videoClips || []).length;
    if (key === 'howISound') return (s.voiceSamples || []).length;
    if (key === 'privateGallery') return (s.images || []).length;
    if (key === 'e7') return Object.values(s.categories || {}).reduce((n, a) => n + (a?.length || 0), 0);
    return N.persona || N.skills ? 1 : 0;
  }

  function drawWires() {
    const lines = [];
    for (const n of nodes()) { const p = N.pos[n.key]; lines.push(`<line class="w" x1="${W / 2}" y1="${H / 2}" x2="${p.x}" y2="${p.y}"/>`); }
    const seen = new Set();
    for (const t of N.trees) for (const l of N.data?.trees?.[t.key]?.leaves || []) for (const to of l.links || []) {
      const k = [t.key, to].sort().join('|');
      if (seen.has(k) || !N.pos[to]) continue;
      seen.add(k);
      lines.push(`<line class="link" x1="${N.pos[t.key].x}" y1="${N.pos[t.key].y}" x2="${N.pos[to].x}" y2="${N.pos[to].y}"/>`);
    }
    wires.innerHTML = lines.join('');
  }

  function drawNodes() {
    stage.querySelectorAll('.nc2-node').forEach((n) => n.remove());
    for (const n of [CORE, ...nodes()]) {
      const p = N.pos[n.key];
      const el = h('button', { className: `nc2-node${n.key === 'core' ? ' core' : ''}${n.key === N.open ? ' on' : ''}`, type: 'button' });
      el.dataset.key = n.key;
      el.style.left = `${p.x - NW / 2}px`; el.style.top = `${p.y - NH / 2}px`;
      el.append(h('span', { className: 'led' }), h('span', { className: 'ic', textContent: n.icon }), h('span', { className: 'lb', textContent: n.label }),
        h('span', { className: 'ct', textContent: n.key === 'core' ? 'core' : `${count(n.key)} ${n.key === 'privateGallery' ? 'pictures' : 'leaves'}` }));
      if (n.key !== 'core') {
        el.title = `${n.region || ''}${n.purpose ? ` · ${n.purpose}` : ''}`;
        drag(el, n.key);
      }
      stage.append(el);
    }
  }

  function drag(el, key) {
    let start = null, moved = false;
    el.addEventListener('pointerdown', (e) => { start = { x: e.clientX, y: e.clientY, px: N.pos[key].x, py: N.pos[key].y }; moved = false; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', (e) => {
      if (!start) return;
      const dx = (e.clientX - start.x) / N.scale, dy = (e.clientY - start.y) / N.scale;
      if (Math.hypot(dx, dy) > 5) moved = true;
      if (!moved) return;
      N.pos[key] = { x: Math.max(NW / 2, Math.min(W - NW / 2, start.px + dx)), y: Math.max(NH / 2, Math.min(H - NH / 2, start.py + dy)) };
      el.style.left = `${N.pos[key].x - NW / 2}px`; el.style.top = `${N.pos[key].y - NH / 2}px`;
      drawWires();
    });
    el.addEventListener('pointerup', () => {
      if (moved) { const { core, ...rest } = N.pos; localStorage.setItem('kizzy.nc2.pos', JSON.stringify(rest)); }
      else openNode(key);
      start = null;
    });
  }

  /* ── live flows: one dot per real event, slow, in the direction it travelled ── */
  function fire(ev) {
    /* 'journal' is a virtual node that sits at the bottom-centre of the stage. */
    if (!N.pos.journal) N.pos.journal = { x: W / 2, y: H - 60 };
    const a = N.pos[ev.from], b = N.pos[ev.to];
    if (!a || !b) return;
    const dot = h('span', { className: `nc2-dot ${tone(ev.emotion)}` });
    stage.append(dot);
    dot.animate([{ transform: `translate(${a.x}px,${a.y}px) scale(.6)`, opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.85 },
      { transform: `translate(${b.x}px,${b.y}px) scale(1.1)`, opacity: 0 }], { duration: 4800, easing: 'ease-in-out' }).onfinish = () => dot.remove();
    for (const k of [ev.from, ev.to]) {
      const n = stage.querySelector(`.nc2-node[data-key="${k}"]`);
      if (!n) continue;
      n.classList.remove('firing', 'pos', 'neg', 'love', 'neu');
      void n.offsetWidth;
      n.classList.add('firing', tone(ev.emotion));
    }
    const ticker = q('#nc2Ticker', root);
    const line = h('div', {}, h('b', { textContent: `${def(ev.from)?.label || ev.from} → ${def(ev.to)?.label || ev.to}` }),
      ev.emotion ? h('span', { className: `chip ${tone(ev.emotion)}`, textContent: ev.emotion }) : null, h('span', { textContent: ev.text || '' }));
    if (ticker.querySelector('i')) ticker.textContent = '';
    ticker.prepend(line);
    while (ticker.children.length > 4) ticker.lastChild.remove();
  }
  function iv(key, n = 5) {
    for (let i = 0; i < n; i++) setTimeout(() => fire({ from: key, to: 'core', emotion: 'love', text: i ? '' : 'delivered to her mind' }), i * 450);
  }
  async function poll() {
    try {
      const d = await api(`/api/neocortex/activity?since=${N.lastEvent}`);
      for (const ev of d.events) { if (N.lastEvent) fire(ev); N.lastEvent = Math.max(N.lastEvent, ev.id); }
      if (!N.lastEvent) N.lastEvent = -1;
    } catch {}
  }

  /* ── tiers: what is going in and out, from real numbers ── */
  function tiers() {
    const s = N.data?.sections || {};
    const leaves = N.trees.reduce((n, t) => n + (N.data?.trees?.[t.key]?.leaves?.length || 0), 0);
    const secrets = N.trees.reduce((n, t) => n + (N.data?.trees?.[t.key]?.leaves || []).filter((l) => l.privacy === 'secret').length, 0);
    const seen = (s.privateGallery?.images || []).filter((i) => i.seen).length;
    q('#nc2Inject', root).textContent = `Every reply: who she is, her persona, her strongest feeling, and up to 5 leaves that fit the moment (${secrets} secret).`;
    q('#nc2Ingest', root).textContent = `${leaves} leaves · ${(s.itHappenedToMe?.entries || []).length} memories · ${seen}/${(s.privateGallery?.images || []).length} pictures she has seen`;
  }

  /* ── side panel editors ── */
  function setDirty(on) {
    N.dirty = on;
    const bar = q('.nc2-savebar', panel);
    if (bar) bar.classList.toggle('dirty', on);
    const st = q('.nc2-status', panel);
    if (st && on) st.textContent = 'Unsaved changes';
  }
  function guard() {
    if (!N.dirty) return true;
    const bar = q('.nc2-savebar', panel);
    bar?.classList.remove('shake'); void bar?.offsetWidth; bar?.classList.add('shake');
    q('.nc2-status', panel).textContent = 'Save or discard your changes first';
    return false;
  }
  function closePanel() { if (!guard()) return; N.open = null; panel.hidden = true; panel.textContent = ''; drawNodes(); requestAnimationFrame(fit); }

  function shell(key, body, save) {
    const d = def(key);
    panel.hidden = false;
    panel.textContent = '';
    const status = h('span', { className: 'nc2-status', textContent: 'Saved · live in her mind' });
    const saveBtn = h('button', { className: 'nc2-btn primary', textContent: 'Save' });
    const discard = h('button', { className: 'nc2-btn', textContent: 'Discard' });
    saveBtn.onclick = async () => {
      saveBtn.disabled = true; status.textContent = 'Saving…';
      try {
        await save();
        await reload();
        setDirty(false);
        status.textContent = `Saved ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · live on her next reply`;
        iv(key);
        drawNodes(); drawWires(); tiers();
      } catch (e) { status.textContent = `Not saved: ${e.message}`; }
      saveBtn.disabled = false;
    };
    discard.onclick = () => { setDirty(false); openNode(key, true); };
    panel.append(
      h('div', { className: 'nc2-phead' }, h('div', {}, h('div', { className: 'nc2-ptitle', textContent: `${d.icon} ${d.label}` }), h('div', { className: 'nc2-region', textContent: d.region || '' })),
        h('button', { className: 'nc2-x', type: 'button', ariaLabel: 'Close', textContent: '✕', onclick: closePanel })),
      d.purpose ? h('p', { className: 'nc2-hint', textContent: d.purpose }) : null,
      body,
      key === 'privateGallery' || key === 'howISound' ? null : feedBox(key),
      h('div', { className: 'nc2-savebar' }, status, h('span', { className: 'grow' }), discard, saveBtn));
    panel.addEventListener('input', (e) => { if (!e.target.closest('.nc2-feed')) setDirty(true); });
    panel.addEventListener('change', (e) => { if (!e.target.matches('input[type=file]') && !e.target.closest('.nc2-feed')) setDirty(true); });
    requestAnimationFrame(fit);
  }
  /* Books and pages: she absorbs who is in them, she does not memorise them. */
  function feedBox(key) {
    const box = h('section', { className: 'nc2-feed' });
    const list = h('div', { className: 'nc2-leaves' });
    const status = h('div', { className: 'nc2-hint' });
    const file = h('input', { type: 'file', multiple: true, accept: '.pdf,.epub,.docx,.txt,.md,.html,.htm' });
    const link = h('input', { type: 'url', placeholder: 'https://… a page whose spirit she should take in' });
    const go = h('button', { type: 'button', className: 'nc2-btn', textContent: 'Absorb page' });
    let timer = null;
    const draw = async () => {
      const d = await api(`/api/neocortex/sources?node=${key}`).catch(() => ({ sources: [] }));
      list.textContent = '';
      for (const src of d.sources) {
        const state = src.absorbing ? `Absorbing… ${src.absorbing} samples` : src.absorbError ? `Could not absorb: ${src.absorbError}`
          : src.traits.length ? 'Part of her now:' : src.note;
        const del = h('button', { type: 'button', className: 'nc2-x', textContent: '✕', ariaLabel: `Remove ${src.name}` });
        del.onclick = async () => { if (!window.confirm(`Remove "${src.name}" and what she absorbed from it?`)) return; await api('/api/neocortex/sources/delete', { method: 'POST', body: { id: src.id } }); draw(); };
        const again = h('button', { type: 'button', className: 'nc2-btn', textContent: 'Absorb again' });
        again.onclick = async () => { await api('/api/neocortex/sources/absorb', { method: 'POST', body: { id: src.id } }); draw(); };
        list.append(h('div', { className: 'nc2-leaf love' }, h('div', { className: 'nc2-row' }, h('b', { textContent: src.name }), h('span', { className: 'grow' }), src.traits.length || src.absorbError ? again : null, del),
          h('div', { className: 'nc2-hint', textContent: state }),
          src.traits.length ? h('ul', { className: 'nc2-traits' }, ...src.traits.map((t) => h('li', { textContent: t }))) : null));
      }
      if (!d.sources.length) list.append(h('div', { className: 'nc2-hint', textContent: 'Nothing absorbed into this node yet.' }));
      clearTimeout(timer);
      if (d.sources.some((x) => x.absorbing || x.indexed !== null && x.indexed < 100)) timer = setTimeout(() => { if (panel.contains(box)) draw(); }, 5000);
    };
    const send = async (query, body, what) => {
      status.textContent = `Reading ${what}…`;
      try {
        const r = await (await fetch(`/api/neocortex/ingest?node=${key}&${query}`, { method: 'POST', body })).json();
        status.textContent = r.ok ? `${r.source.name}: read. She is now taking in its personality, about a minute per sample.` : `Could not read it: ${r.error}`;
      } catch (e) { status.textContent = `Could not read it: ${e.message}`; }
      draw();
    };
    file.onchange = async () => { for (const f of file.files) await send(`name=${encodeURIComponent(f.name)}`, f, f.name); file.value = ''; };
    go.onclick = async () => { if (link.value.trim()) await send(`url=${encodeURIComponent(link.value.trim())}`, null, link.value.trim()); link.value = ''; };
    box.append(h('div', { className: 'nc2-l', textContent: 'BOOKS & PAGES SHE ABSORBS' }),
      h('p', { className: 'nc2-hint', textContent: 'She does not memorise a book. Her local model reads samples across it and keeps only its personality: temperament, values, how it loves and speaks, written as traits of her own. Those traits are with her on every Kizzy and TJ reply. She never quotes or names the book.' }),
      h('div', { className: 'nc2-row' }, h('label', { className: 'nc2-btn' }, 'Add ebook or document', file)), h('div', { className: 'nc2-row' }, link, go), status, list);
    draw();
    return box;
  }
  const area = (label, value, rows = 3) => { const t = h('textarea', { rows, value: value || '' }); return [h('label', { className: 'nc2-l', textContent: label }), t]; };
  const select = (opts, value) => { const s = h('select'); for (const [v, t] of opts) s.append(h('option', { value: v, textContent: t, selected: v === value })); return s; };

  function leafRow(leaf, treeKey) {
    const text = h('textarea', { rows: 2, value: leaf.text || '', placeholder: 'One thing she carries…' });
    const emo = select(N.emotions.map((e) => [e, e]), leaf.emotion || 'calm');
    const weight = select([1, 2, 3, 4, 5].map((n) => [String(n), `weight ${n}`]), String(leaf.weight || 3));
    const priv = select(Object.entries(PRIV), leaf.privacy || (def(treeKey)?.privacy || 'open'));
    const links = h('div', { className: 'nc2-links' });
    for (const t of N.trees) {
      if (t.key === treeKey) continue;
      const on = (leaf.links || []).includes(t.key);
      const b = h('button', { type: 'button', className: `nc2-link${on ? ' on' : ''}`, textContent: t.icon, title: `Touches ${t.label}` });
      b.onclick = () => { b.classList.toggle('on'); setDirty(true); };
      b.dataset.k = t.key;
      links.append(b);
    }
    const del = h('button', { type: 'button', className: 'nc2-x', textContent: '✕', ariaLabel: 'Remove this leaf' });
    const row = h('div', { className: `nc2-leaf ${tone(leaf.emotion)}` }, text, h('div', { className: 'nc2-row' }, emo, weight, priv, del), links);
    row.dataset.id = leaf.id || '';
    emo.onchange = () => { row.className = `nc2-leaf ${tone(emo.value)}`; };
    del.onclick = () => { row.remove(); setDirty(true); };
    row.read = () => ({ id: row.dataset.id || undefined, text: text.value, emotion: emo.value, weight: Number(weight.value), privacy: priv.value,
      links: [...links.querySelectorAll('.on')].map((b) => b.dataset.k), at: leaf.at });
    return row;
  }

  function treeEditor(key) {
    const list = h('div', { className: 'nc2-leaves' });
    for (const l of N.data.trees[key].leaves) list.append(leafRow(l, key));
    const add = h('button', { className: 'nc2-btn', type: 'button', textContent: '+ Add a leaf' });
    add.onclick = () => { const r = leafRow({}, key); list.prepend(r); r.querySelector('textarea').focus(); setDirty(true); };
    shell(key, h('div', {}, add, list), () => api('/api/neocortex/tree', { method: 'POST', body: { key, leaves: [...list.children].map((r) => r.read()) } }));
  }

  function listEditor(key, items, field, extra) {
    const list = h('div', { className: 'nc2-leaves' });
    const row = (it) => {
      const t = h('textarea', { rows: 2, value: it.text || '' });
      const mood = extra === 'mood' ? select([['good', 'Good memory'], ['bad', 'Still filing it (red)']], it.mood || 'good') : null;
      const del = h('button', { type: 'button', className: 'nc2-x', textContent: '✕', ariaLabel: 'Remove' });
      const r = h('div', { className: `nc2-leaf ${it.mood === 'bad' ? 'neg' : 'love'}` }, t, h('div', { className: 'nc2-row' }, mood, del));
      del.onclick = () => { r.remove(); setDirty(true); };
      r.read = () => ({ ...it, text: t.value.trim(), ...(mood ? { mood: mood.value } : {}) });
      return r;
    };
    for (const it of items.slice().reverse()) list.append(row(it));
    const add = h('button', { className: 'nc2-btn', type: 'button', textContent: '+ Add' });
    add.onclick = () => { const r = row({ id: `mem_${Date.now()}`, at: new Date().toISOString() }); list.prepend(r); r.querySelector('textarea').focus(); setDirty(true); };
    shell(key, h('div', {}, add, list), () => api('/api/neocortex', { method: 'POST',
      body: { section: key, data: { [field]: [...list.children].map((r) => r.read()).filter((x) => x.text).reverse() } } }));
  }

  function galleryEditor() {
    const imgs = N.data.sections.privateGallery?.images || [];
    const grid = h('div', { className: 'nc2-gallery' });
    const changed = new Set();
    for (const im of imgs) {
      const cap = h('textarea', { rows: 2, value: im.caption || '', placeholder: 'What this is to her: who, when, how it makes her feel' });
      const priv = select(Object.entries(PRIV), im.privacy || 'asked');
      const emo = select(N.emotions.map((e) => [e, e]), im.emotion || 'calm');
      const real = h('input', { type: 'checkbox', checked: !!im.realPerson });
      const seen = h('div', { className: 'nc2-seen', textContent: im.seen ? `She saw: ${im.seen}` : 'She has not looked at this yet.' });
      const look = h('button', { type: 'button', className: 'nc2-btn', textContent: im.seen ? 'Look again' : 'Let her see' });
      const del = h('button', { type: 'button', className: 'nc2-x', textContent: '✕', ariaLabel: 'Remove picture' });
      const card = h('div', { className: 'nc2-pic' }, h('img', { src: im.url, alt: im.caption || im.name || 'picture', loading: 'lazy' }), cap,
        h('div', { className: 'nc2-row' }, emo, priv), h('label', { className: 'nc2-real' }, real, ' Real person (private only, never rendered)'),
        seen, h('div', { className: 'nc2-row' }, look, del));
      for (const el of [cap, priv, emo, real]) el.addEventListener('change', () => changed.add(im.id));
      cap.addEventListener('input', () => changed.add(im.id));
      card.read = () => ({ id: im.id, caption: cap.value, privacy: priv.value, emotion: emo.value, realPerson: real.checked });
      look.onclick = async () => {
        if (N.dirty) { guard(); return; }
        look.disabled = true; seen.textContent = 'Looking… (one picture at a time, about 30 seconds)';
        try { const d = await api('/api/neocortex/picture-see', { method: 'POST', body: { id: im.id } }); seen.textContent = `She saw: ${d.seen}`; im.seen = d.seen; fire({ from: 'privateGallery', to: 'core', emotion: im.emotion, text: 'a picture seen' }); tiers(); }
        catch (e) { seen.textContent = `Could not look: ${e.message}`; }
        look.disabled = false;
      };
      del.onclick = async () => {
        if (!window.confirm('Remove this picture from her memory? The file stays in data/neocortex-sources/gallery.')) return;
        await api('/api/neocortex/picture-meta', { method: 'POST', body: { id: im.id, remove: true } });
        await reload(); galleryEditor(); drawNodes(); tiers();
      };
      grid.append(card);
    }
    const up = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', multiple: true });
    up.onchange = async () => {
      for (const f of up.files) {
        const data = await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(f); });
        await api('/api/neocortex/upload', { method: 'POST', body: { section: 'privateGallery', item: { name: f.name, type: f.type, data } } }).catch((e) => alert(e.message));
      }
      await reload(); galleryEditor(); drawNodes(); tiers();
    };
    shell('privateGallery', h('div', {},
      h('p', { className: 'nc2-hint', textContent: 'Her thoughts about herself, the people in her life and her books. Caption each picture and choose who may hear about it. "Let her see" runs her local eyes on one picture.' }),
      h('label', { className: 'nc2-btn' }, 'Add pictures', up), grid),
    async () => { for (const c of [...grid.children]) if (changed.has(c.read().id)) await api('/api/neocortex/picture-meta', { method: 'POST', body: c.read() }); });
  }

  function openNode(key, force) {
    if (!force && N.open && N.open !== key && !guard()) return;
    N.open = key; N.dirty = false;
    const s = N.data.sections;
    if (N.data.trees[key]) treeEditor(key);
    else if (key === 'whoAmI') {
      const f = {};
      const body = h('div', {});
      for (const [k, label, rows] of [['professional', 'Professional', 2], ['social', 'Social', 2], ['academic', 'Academic', 2], ['romantic', 'Romantic', 3], ['selfImage', 'How she sees herself', 6]]) {
        const [l, t] = area(label, s.whoAmI?.[k], rows); f[k] = t; body.append(l, t);
      }
      shell(key, body, () => api('/api/neocortex', { method: 'POST', body: { section: 'whoAmI', data: Object.fromEntries(Object.entries(f).map(([k, t]) => [k, t.value])) } }));
    } else if (key === 'itHappenedToMe') listEditor(key, s.itHappenedToMe?.entries || [], 'entries', 'mood');
    else if (key === 'howILove') listEditor(key, s.howILove?.deposits || [], 'deposits');
    else if (key === 'privateGallery') galleryEditor();
    else if (key === 'consciousness') {
      const [l1, persona] = area('Her persona (who she is, how she speaks)', N.persona, 10);
      const [l2, skills] = area('Her skills', N.skills, 6);
      shell(key, h('div', {}, l1, persona, l2, skills), () => api('/api/neocortex/persona', { method: 'POST', body: { persona: persona.value, skills: skills.value } }));
    } else if (key === 'e7') {
      const [l1, bio] = area('Master backstory', s.e7?.masterBio, 8);
      const [l2, self] = area('Self-identity', s.e7?.selfIdentity, 5);
      const cats = {};
      const body = h('div', {}, l1, bio, l2, self);
      for (const [cat, items] of Object.entries(s.e7?.categories || {})) {
        const t = h('textarea', { rows: 3, value: (items || []).map((x) => x.text || x.name || '').join('\n') });
        cats[cat] = { t, items }; body.append(h('label', { className: 'nc2-l', textContent: cat.toUpperCase() }), t);
      }
      shell(key, body, () => api('/api/neocortex', { method: 'POST', body: { section: 'e7', data: { masterBio: bio.value, selfIdentity: self.value,
        categories: Object.fromEntries(Object.entries(cats).map(([k, { t, items }]) => [k, t.value.split('\n').map((x) => x.trim()).filter(Boolean)
          .map((text, i) => ({ ...(items[i] || {}), text }))])) } } }));
    } else if (key === 'howISound') {
      const up = h('input', { type: 'file', accept: 'audio/*', multiple: true });
      const list = h('div', { className: 'nc2-hint', textContent: (s.howISound?.voiceSamples || []).map((v) => `🎙 ${v.name}`).join('\n') || 'No voice samples yet.' });
      up.onchange = async () => {
        for (const f of up.files) {
          const data = await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(f); });
          await api('/api/neocortex/upload', { method: 'POST', body: { section: 'howISound', item: { name: f.name, type: f.type, data: data.slice(0, 400000) } } });
        }
        await reload(); openNode('howISound', true); iv('howISound');
      };
      shell(key, h('div', {}, h('p', { className: 'nc2-hint', textContent: 'Uploads save immediately. Her live voice itself is chosen in Voice suite.' }), h('label', { className: 'nc2-btn' }, 'Add voice samples', up), list), async () => {});
    }
    drawNodes();
  }

  /* ── Journal ── */
  async function openJournal() {
    const m = q('#nc2Modal', root);
    m.hidden = false; m.textContent = '';
    const status = h('div', { className: 'nc2-hint', textContent: 'Loading…' });
    const entryList = h('div', { className: 'nc2-jlist' });
    const writeBtn = h('button', { className: 'nc2-btn primary', textContent: '✍  Write this week\'s entry' });
    const dueNote = h('div', { className: 'nc2-hint' });
    let writing = false;

    const drawEntries = (entries) => {
      entryList.textContent = '';
      if (!entries.length) { entryList.append(h('div', { className: 'nc2-hint nc2-j-empty', textContent: 'No entries yet. Click the button to write the first one.' })); return; }
      for (const e of entries.slice(0, 8)) {
        const d = new Date(e.at).toLocaleDateString('en-US', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' });
        const preview = h('div', { className: 'nc2-jtext', textContent: e.entry?.slice(0, 220) + '…' });
        const tags = h('div', { className: 'nc2-jtags' });
        for (const p of (e.placements || [])) tags.append(h('span', { className: `nc2-jtag ${p.emotion}`, textContent: p.tree.replace('innerVoice', 'inner voice') }));
        const toggle = h('button', { className: 'nc2-jexpand', textContent: '▾ read full entry' });
        let expanded = false;
        toggle.onclick = () => { expanded = !expanded; preview.textContent = expanded ? e.entry : (e.entry?.slice(0, 220) + '…'); toggle.textContent = expanded ? '▴ collapse' : '▾ read full entry'; };
        entryList.append(h('div', { className: 'nc2-jentry' }, h('div', { className: 'nc2-jdate', textContent: d }), tags, preview, toggle));
      }
    };

    const load = async () => {
      const d = await api('/api/neocortex/journal').catch(() => ({ entries: [], due: true }));
      status.textContent = '';
      dueNote.textContent = d.due ? '📅  Journal is due — she hasn\'t written this week.' : '✓  Written this week. She can write again anytime.';
      drawEntries(d.entries || []);
    };

    writeBtn.onclick = async () => {
      if (writing) return;
      writing = true;
      writeBtn.disabled = true;
      writeBtn.textContent = 'She is writing… (1–2 min)';
      status.textContent = 'Her local model is writing the entry, then distributing it across her trees. The dots will move as each piece is filed.';
      try {
        const r = await api('/api/neocortex/journal/write', { method: 'POST', body: {} });
        if (r.ok) {
          status.textContent = `Filed to ${r.placements?.length || 0} trees. The dots are moving.`;
          await reload(); await load();
        } else { status.textContent = `Could not write: ${r.error}`; }
      } catch (e) { status.textContent = `Error: ${e.message}`; }
      writeBtn.disabled = false; writeBtn.textContent = '✍  Write another entry'; writing = false;
    };

    m.append(h('div', { className: 'nc2-mbox nc2-jbox' },
      h('div', { className: 'nc2-phead' },
        h('div', { className: 'nc2-ptitle', textContent: '📓 KIZZY\'S JOURNAL' }),
        h('button', { className: 'nc2-x', textContent: '✕', ariaLabel: 'Close', onclick: () => { m.hidden = true; } })),
      h('p', { className: 'nc2-hint', textContent: 'Once a week, her local model writes a journal entry in her voice — raw, intimate, unedited. Each entry is then read back and its emotional fragments are distributed to the right trees. The dots move with real meaning.' }),
      dueNote, writeBtn, status, entryList));
    await load();
  }

  /* ── "What reaches her": the IV, shown literally ── */
  async function reach() {
    const m = q('#nc2Modal', root);
    m.hidden = false;
    m.textContent = '';
    const input = h('input', { type: 'text', placeholder: 'Try a message from TJ, e.g. "rough day, i miss you"' });
    const out = h('div', { className: 'nc2-reach' });
    const run = async () => {
      out.textContent = 'Reading her mind…';
      const d = await api(`/api/neocortex/preview?expert=tj&q=${encodeURIComponent(input.value)}`);
      out.textContent = '';
      out.append(h('h4', { textContent: 'Stirring for this message (changes every turn)' }), h('pre', { textContent: d.stirring }),
        h('h4', { textContent: 'Who she has become from what she read' }), h('pre', { textContent: d.absorbed }),
        h('h4', { textContent: 'Always with her' }), h('pre', { textContent: d.always }));
    };
    input.onkeydown = (e) => { if (e.key === 'Enter') run(); };
    m.append(h('div', { className: 'nc2-mbox' }, h('div', { className: 'nc2-phead' }, h('div', { className: 'nc2-ptitle', textContent: 'What reaches her' }),
      h('button', { className: 'nc2-x', textContent: '✕', ariaLabel: 'Close', onclick: () => { m.hidden = true; } })),
    h('div', { className: 'nc2-row' }, input, h('button', { className: 'nc2-btn primary', textContent: 'Show', onclick: run })), out));
    run();
  }

  async function reload() {
    const d = await api('/api/neocortex');
    N.data = d.neocortex; N.trees = d.trees; N.emotions = d.emotions; N.persona = d.persona; N.skills = d.skills;
  }

  async function open() {
    root.hidden = false;
    document.body.classList.add('nc2-open');
    await reload();
    loadPos(); fit(); drawWires(); drawNodes(); tiers();
    clearInterval(N.timer);
    N.lastEvent = 0;
    await poll();
    N.timer = setInterval(poll, 2500);
  }
  function close() {
    if (!guard()) return;
    root.hidden = true; panel.hidden = true; N.open = null;
    document.body.classList.remove('nc2-open');
    clearInterval(N.timer);
  }
  q('#nc2Close', root).onclick = close;
  q('#nc2Reach', root).onclick = reach;
  q('#nc2Journal', root).onclick = openJournal;
  q('#nc2Reset', root).onclick = () => { localStorage.removeItem('kizzy.nc2.pos'); loadPos(); drawWires(); drawNodes(); };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !root.hidden) { if (!q('#nc2Modal', root).hidden) q('#nc2Modal', root).hidden = true; else if (N.open) closePanel(); else close(); } });
  window.addEventListener('beforeunload', (e) => { if (N.dirty) { e.preventDefault(); e.returnValue = ''; } });

  /* The settings tab is now "TJ MODE" and opens straight into the full brain. */
  const tab = document.querySelector('[data-admin-tab="companion"]');
  if (tab) {
    tab.textContent = 'TJ MODE';
    tab.addEventListener('click', () => open());
  }
  const panelEl = document.getElementById('admin-panel-companion');
  if (panelEl) {
    panelEl.classList.add('nc2-launch');
    panelEl.prepend(h('div', { className: 'nc2-launcher' }, h('div', { className: 'nc2-title', textContent: 'KIZZY NEOCORTEX' }),
      h('button', { className: 'nc2-btn primary', textContent: 'Open her mind', onclick: open })));
  }
  window.openNeocortex = open;
})();
