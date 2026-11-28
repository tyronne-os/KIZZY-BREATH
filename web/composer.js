/* Behaviour for the one-card composer. app.js still owns every control; this only handles layout. */
(() => {
  const root = document.querySelector('.composer.kc');
  if (!root) return;
  const input = document.getElementById('input');
  const code = document.getElementById('kcCode');
  const pops = [...root.querySelectorAll('details.kc-pop')];
  let coding = false;

  const show = (kind) => {
    root.dataset.kind = kind;
    code.classList.toggle('on', kind === 'code');
    if (kind === 'code') root.querySelectorAll('.ckind').forEach((b) => b.classList.remove('on'));
  };

  /* Code is the chat box in agent mode. toggleMode() advances one step, so set the step before it. */
  const ORDER = ['chat', 'kizzy', 'task', 'work', 'tj', 'research', 'write', 'beryl'];
  const goTo = (mode) => { S.mode = ORDER[(ORDER.indexOf(mode) + ORDER.length - 1) % ORDER.length]; toggleMode(); };
  let before = 'chat';
  function setCoding(on) {
    if (on === coding) return;
    coding = on;
    if (on) before = S.mode;
    /* Modes normally pull in their own cloud model. The tabs must never move your chat off the model you picked. */
    const model = S.selectedModel;
    goTo(on ? 'work' : before);
    setSelectedModel(model);
  }

  code.addEventListener('click', () => {
    setCreateKind('chat');
    setCoding(true);
    show('code');
    input.placeholder = 'Describe what to build or fix…';
    input.focus();
  });
  root.querySelectorAll('.ckind').forEach((b) => b.addEventListener('click', () => {
    setCoding(false);
    show(b.dataset.create);
    pops.forEach((d) => { d.open = false; });
  }));

  /* One sheet open at a time; clicking elsewhere or pressing Escape closes it. */
  pops.forEach((d) => d.addEventListener('toggle', () => { if (d.open) pops.forEach((o) => { if (o !== d) o.open = false; }); }));
  document.addEventListener('pointerdown', (e) => { pops.forEach((d) => { if (d.open && !d.contains(e.target)) d.open = false; }); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') pops.forEach((d) => { d.open = false; }); });
  /* A menu opens upward; keep it inside the chat column so its title bar and Close are never cut off. */
  const card = root.querySelector('.kc-card');
  const pane = document.getElementById('chatpane');
  const fit = () => pops.forEach((d) => {
    if (!d.open) return;
    const room = card.getBoundingClientRect().top - pane.getBoundingClientRect().top - 16;
    d.querySelector('.kc-sheet').style.maxHeight = `${Math.max(180, Math.min(520, room))}px`;
  });
  pops.forEach((d) => d.addEventListener('toggle', fit));
  window.addEventListener('resize', fit);

  /* Every menu gets a visible way out: a title bar with a close button that stays put while you scroll. */
  const TITLES = { kcProviders: 'Providers', kcProject: 'Projects', kwMenu: 'Keywords', showMeBar: 'Show me', refImagesBar: 'Reference images', kcLength: 'Length', kcMore: 'More' };
  pops.forEach((d) => {
    const head = document.createElement('div');
    head.className = 'kc-head';
    const title = document.createElement('b');
    title.textContent = TITLES[d.id] || '';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'kc-close';
    close.textContent = '✕ Close';
    close.addEventListener('click', () => { d.open = false; });
    head.append(title, close);
    d.querySelector('.kc-sheet').prepend(head);
  });

  /* The expert menu could show a different expert from the one actually answering. Keep them in step. */
  const expertMenu = document.getElementById('composerExpertSelect');
  const sync = () => { if (S.expert && [...expertMenu.options].some((o) => o.value === S.expert)) expertMenu.value = S.expert; };
  /* Old sessions still name a model that is not installed; show the one that actually answers. */
  const repairModel = () => { if (S.selectedModel === 'local/qwen2.5-3b-abliterated') setSelectedModel('local/phi-4-mini-heretic'); };
  [1500, 4000].forEach((ms) => setTimeout(() => { sync(); repairModel(); }, ms));

  /* ── Projects: GitHub repositories and the Hugging Face connection ── */
  const $id = (x) => document.getElementById(x);
  const get = async (url, body) => {
    const r = await fetch(url, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : undefined);
    const d = await r.json();
    if (!d.ok) throw new Error(d.error || `HTTP ${r.status}`);
    return d;
  };
  const el = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
  const say = (t) => { $id('kcMsg').textContent = t; };
  let repos = [];

  const folderName = (dir) => $id('kcProjectName').textContent = dir && !/\/Documents\/?$/.test(dir) ? `GitHub · ${dir.split('/').filter(Boolean).pop()}` : 'GitHub';

  async function refreshStatus() {
    try {
      const s = await get('/api/connect/status');
      folderName(s.workspace);
      $id('kcGh').textContent = s.github.ok ? `● GitHub: ${s.github.user}` : `○ ${s.github.error}`;
      $id('kcHf').textContent = s.hf.ok ? `● Hugging Face: ${s.hf.user}${s.hf.pro ? ' (Pro)' : ''}` : `○ ${s.hf.error}`;
      $id('kcGhDot').classList.toggle('on', s.github.ok && s.hf.ok);
      const all = s.hf.spaces || [];
      /* Only what matters here: the Kizzy Spaces and anything running. The rest is one link away. */
      const shown = all.filter((x) => /\/kizzy/i.test(x.id) || x.stage === 'RUNNING');
      const more = el('a', `all ${all.length} Spaces ↗`);
      more.href = `https://huggingface.co/${s.hf.user}`; more.target = '_blank'; more.rel = 'noopener';
      $id('kcSpaces').replaceChildren(...shown.map((x) => {
        const a = el('a', `${x.id.split('/')[1]} · ${x.stage.toLowerCase().replace(/_/g, ' ')}`, x.stage === 'RUNNING' && x.hardware && !/cpu-basic|zero/.test(x.hardware) ? 'billing' : '');
        a.href = `https://huggingface.co/spaces/${x.id}`; a.target = '_blank'; a.rel = 'noopener';
        a.title = `${x.private ? 'private' : 'PUBLIC'} · ${x.hardware}`;
        return a;
      }), ...(s.hf.ok ? [more] : []));
      return s.github.ok;
    } catch (e) { say(e.message); return false; }
  }

  function drawRepos() {
    const q = $id('kcRepoSearch').value.toLowerCase();
    const list = repos.filter((r) => `${r.nameWithOwner} ${r.description || ''}`.toLowerCase().includes(q)).slice(0, 40);
    $id('kcRepos').replaceChildren(...(list.length ? list.map((r) => {
      const row = el('button', '', 'kc-repo');
      row.type = 'button';
      row.append(el('b', r.nameWithOwner.split('/')[1]), el('span', `${r.isPrivate ? 'private' : 'public'}${r.local ? ' · on this laptop' : ''}`), el('small', r.description || ''));
      row.onclick = async () => {
        say(`Opening ${r.nameWithOwner}…`);
        try { const o = await get('/api/connect/open', { repo: r.nameWithOwner }); folderName(o.dir); say(`Working in ${o.dir}`); r.local = true; drawRepos(); }
        catch (e) { say(e.message); }
      };
      return row;
    }) : [el('div', repos.length ? 'No match.' : '', 'kc-msg')]));
  }

  async function loadRepos() {
    if (!(await refreshStatus())) return;
    try { repos = (await get('/api/connect/repos')).repos; drawRepos(); } catch (e) { say(e.message); }
  }
  $id('kcProject').addEventListener('toggle', () => { if ($id('kcProject').open) { say(''); loadRepos(); } });
  $id('kcRepoSearch').addEventListener('input', drawRepos);
  $id('kcCreate').addEventListener('click', async () => {
    const name = $id('kcNewName').value.trim().replace(/\s+/g, '-');
    const isPublic = $id('kcNewPublic').checked;
    if (!name) return say('Give the project a name.');
    if (isPublic && !window.confirm(`Create "${name}" as a PUBLIC repository anyone can see?`)) return;
    $id('kcCreate').disabled = true;
    say('Creating…');
    try {
      const o = await get('/api/connect/create', { name, description: $id('kcNewDesc').value.trim(), isPublic });
      folderName(o.dir); say(`Created ${o.repo} · working in ${o.dir}`);
      $id('kcNewName').value = ''; $id('kcNewDesc').value = ''; $id('kcNewPublic').checked = false;
      await loadRepos();
    } catch (e) { say(e.message); }
    $id('kcCreate').disabled = false;
  });
  refreshStatus();

  /* The same panel, reachable from the Projects tab. Deferred so this click does not count as "outside" and close it. */
  let fromTab = false;
  $id('ppGithub')?.addEventListener('click', () => setTimeout(() => { fromTab = true; $id('kcProject').open = true; }, 0));
  const backToChat = () => document.querySelector('.chat-tab[data-chat-tab="chat"]').click();
  $id('ppBack')?.addEventListener('click', backToChat);
  /* Closing the panel you opened from the Projects tab puts you back in the chat. */
  $id('kcProject').querySelector('.kc-close').addEventListener('click', () => { if (fromTab) backToChat(); fromTab = false; });

  /* ── Pilot: in the Code tab, Send hands the task to the tool-using agent ── */
  const bar = el('div', '', 'kc-approve');
  root.prepend(bar);
  let pilotOn = false;
  let flight = null;
  $id('kcPilot').addEventListener('click', () => {
    pilotOn = !pilotOn;
    $id('kcPilot').textContent = `✈ Pilot: ${pilotOn ? 'on' : 'off'}`;
    $id('kcPilot').setAttribute('aria-pressed', String(pilotOn));
    input.focus();
  });

  function askApproval(ev) {
    const what = ev.tool === 'write_file' ? 'write this file' : ev.tool === 'run' ? 'run this command (sandboxed, no internet)' : 'go online after reading your files';
    const box = el('div', '', 'kc-approve-box');
    const yes = el('button', 'Allow', 'yes'); const no = el('button', 'No', 'no');
    yes.type = no.type = 'button';
    const decide = async (ok) => { box.remove(); await get('/api/pilot/approve', { id: ev.id, ok }).catch(() => {}); };
    yes.onclick = () => decide(true); no.onclick = () => decide(false);
    const row = el('div', '', 'kc-row'); row.append(yes, no);
    box.append(el('b', `Pilot wants to ${what}`), el('pre', ev.detail), row);
    bar.replaceChildren(box);
  }

  async function fly(task) {
    flight = new AbortController();
    S.messages.push({ role: 'user', content: `✈ ${task}` }, { role: 'assistant', content: 'Pilot is thinking…', streaming: true, tools: [] });
    const msg = S.messages[S.messages.length - 1];
    const lines = [];
    const paint = (tail) => { msg.content = [...lines, tail].filter(Boolean).join('\n'); renderMessages(); };
    S.streaming = true;
    const stop = el('button', '■ Stop Pilot', 'kc-stop'); stop.type = 'button'; stop.onclick = () => flight.abort();
    bar.replaceChildren(stop);
    renderMessages();
    try {
      const r = await fetch('/api/pilot', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ task }), signal: flight.signal });
      const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const parts = buf.split('\n'); buf = parts.pop();
        for (const part of parts) {
          if (!part) continue;
          const ev = JSON.parse(part);
          if (ev.type === 'start') lines.push(ev.project ? `Project: ${ev.project}` : 'No project open: search and reading only.');
          if (ev.type === 'thinking') paint(`… thinking (step ${ev.step}; this laptop can take a minute or more)`);
          if (ev.type === 'step') { lines.push(`${ev.step}. ${ev.tool}: ${ev.detail.slice(0, 160)}`); paint(); }
          if (ev.type === 'approve') { askApproval(ev); paint('⏸ Waiting for you to Allow or say No'); }
          if (ev.type === 'result') { lines.push(`   → ${ev.text.replace(/\s+/g, ' ').slice(0, 180)}`); bar.replaceChildren(stop); paint(); }
          if (ev.type === 'answer' || ev.type === 'error') { lines.push('', ev.type === 'error' ? `⚠ ${ev.text}` : ev.text); paint(); }
        }
      }
    } catch (e) { lines.push(e.name === 'AbortError' ? 'Stopped.' : `⚠ ${e.message}`); paint(); }
    msg.streaming = false; S.streaming = false; flight = null;
    bar.replaceChildren();
    renderMessages(); saveSession(); persistActiveChat();
  }

  async function takeOff() {
    const task = input.value.trim();
    if (!task || S.streaming) return;
    input.value = ''; input.dispatchEvent(new Event('input', { bubbles: true }));
    if (!S.activeChatId) await newChat(S.projectId || 'default');
    S.view = 'thread';
    fly(task);
  }
  /* Capture phase: runs before the ordinary send, only while Pilot is on in the Code tab. */
  const flying = () => pilotOn && root.dataset.kind === 'code';
  document.addEventListener('click', (e) => { if (flying() && e.target.closest('#sendBtn')) { e.stopImmediatePropagation(); e.preventDefault(); takeOff(); } }, true);
  document.addEventListener('keydown', (e) => { if (flying() && e.target === input && e.key === 'Enter' && !e.shiftKey) { e.stopImmediatePropagation(); e.preventDefault(); takeOff(); } }, true);

  /* ── Providers: search, press Enter, paste the key, press Enter ── */
  let providers = [];
  let openId = null;
  const provSay = (t) => { $id('kcProvMsg').textContent = t; };
  const matches = () => { const q = $id('kcProvSearch').value.trim().toLowerCase(); return providers.filter((p) => `${p.label} ${p.id} ${p.aliases}`.toLowerCase().includes(q)); };

  /* Amber while checking, then green or red. */
  function light(state, text) {
    const l = $id('kcProvLight');
    l.className = `kc-light ${state}`;
    l.textContent = text;
    clearTimeout(l._t);
    if (state === 'good') l._t = setTimeout(() => { l.className = 'kc-light'; l.textContent = ''; }, 8000);
  }
  let pending = null; // the key box that is open and not yet saved
  let busy = false;

  async function connectProvider(p, keyBox, baseBox) {
    const key = keyBox.value.trim();
    if (!key) { light('bad', 'Paste the key first.'); return false; }
    if (busy) return false;
    busy = true;
    light('checking', `● Checking your ${p.label} key… this can take a minute`);
    provSay('');
    try {
      const r = await get('/api/byo/connect', { id: p.id, key, base: baseBox?.value.trim() });
      keyBox.value = '';
      openId = null;
      pending = null;
      await loadModelCatalog();
      await loadProviders();
      if (r.warning) light('checking', `⚠ SAVED, but ${r.warning}`);
      else light('good', p.media ? `✔ SAVED: ${p.label} key is healthy · ${balance(p, r.credits)}` : `✔ SAVED: ${p.label} key is healthy · ${r.count} models in your model menu`);
      return true;
    } catch (e) {
      light('bad', `✖ NOT saved: ${p.label}: ${e.message}`);
      toast(`${p.label} key NOT saved: ${e.message}`, 'err');
      return false;
    } finally { busy = false; }
  }

  const balance = (p, n) => (p.money ? '$' + (n ?? 0).toFixed(2) + ' credit' : (n ?? 0).toLocaleString() + ' credits');

  async function checkKey(p) {
    light('checking', `● Checking ${p.label}…`);
    try {
      const r = await get('/api/byo/check', { id: p.id });
      if (r.healthy && r.warning) light('checking', `⚠ ${p.label}: key works, but ${r.warning}`);
      else light(r.healthy ? 'good' : 'bad', r.healthy ? `✔ ${p.label} is healthy` : `✖ ${p.label}: ${r.error}`);
      return r.healthy;
    } catch (e) { light('bad', `✖ ${p.label}: ${e.message}`); return false; }
  }

  const day = (iso) => iso ? new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—';
  function drawLedger(log) {
    const saved = providers.filter((p) => p.connected);
    $id('kcLedger').replaceChildren(...(saved.length ? saved.map((p) => {
      const card = el('div', '', 'kc-card-key');
      const left = p.expires ? Math.ceil((new Date(`${p.expires}T23:59:59`) - Date.now()) / 86400000) : null;
      const head = el('div', '', 'kc-row');
      head.append(el('span', '', `kc-lamp ${!p.health?.ok ? 'bad' : p.health.warning ? 'warn' : 'good'}`), el('b', p.label), el('small', !p.health?.ok ? 'FAILED check' : p.health.warning ? `⚠ ${p.health.warning}` : 'healthy'));
      const again = el('button', 'Check', 'kc-plain'); again.type = 'button';
      again.onclick = async () => { await checkKey(p); await loadProviders(); };
      head.append(again);
      const when = el('small', `Added ${day(p.addedAt)} · last checked ${day(p.health?.at)}`);
      const expiry = el('label', left === null ? 'Expires: not reported by the provider. Set it: ' : left < 0 ? 'EXPIRED. Expires: ' : `Expires in ${left} day${left === 1 ? '' : 's'}: `, left !== null && left <= 14 ? 'warn' : '');
      const date = document.createElement('input'); date.type = 'date'; date.value = p.expires || '';
      date.onchange = async () => { try { await get('/api/byo/expiry', { id: p.id, expires: date.value }); await loadProviders(); } catch (e) { light('bad', e.message); } };
      expiry.append(date);
      card.append(head, when, expiry, el('small', `Cost: ${p.cost}`));
      return card;
    }) : [el('small', 'No keys saved yet.')]));
    const name = (id) => providers.find((p) => p.id === id)?.label || id;
    $id('kcHistory').replaceChildren(...(log.length ? log.slice(0, 12).map((e) => el('small', `${day(e.at)} · ${name(e.id)} · ${e.event}`)) : [el('small', 'Nothing yet.')]));
  }

  function drawProviders() {
    $id('kcProvList').replaceChildren(...matches().map((p) => {
      const wrap = el('div', '', 'kc-prov-row');
      const head = el('button', '', 'kc-repo'); head.type = 'button';
      head.append(el('b', p.label), el('span', p.connected ? (p.media ? `● ${balance(p, p.credits)}` : `● ${p.count} models`) : 'add key'), el('small', p.hint));
      head.onclick = () => { openId = openId === p.id ? null : p.id; drawProviders(); };
      wrap.append(head);
      if (openId === p.id) {
        const keyBox = document.createElement('input');
        keyBox.type = 'password'; keyBox.placeholder = `Paste your ${p.label} key and press Enter`; keyBox.autocomplete = 'off'; keyBox.className = 'kc-key';
        let baseBox = null;
        if (p.editable) { baseBox = document.createElement('input'); baseBox.type = 'url'; baseBox.className = 'kc-key'; baseBox.placeholder = 'Custom endpoint (leave empty for NVIDIA’s standard one)'; }
        keyBox.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); connectProvider(p, keyBox, baseBox); } };
        wrap.append(keyBox);
        if (baseBox) wrap.append(baseBox);
        const save = el('button', 'Save key', 'kc-save'); save.type = 'button';
        save.onclick = () => connectProvider(p, keyBox, baseBox);
        wrap.append(save);
        pending = { p, keyBox, baseBox };
        if (p.connected) {
          const off = el('button', 'Remove this key', 'kc-remove'); off.type = 'button';
          off.onclick = async () => { if (!window.confirm(`Remove your ${p.label} key and its models?`)) return; await get('/api/byo/disconnect', { id: p.id }); await loadModelCatalog(); await loadProviders(); provSay(`${p.label} removed.`); };
          wrap.append(off);
        }
        setTimeout(() => keyBox.focus(), 0);
      }
      return wrap;
    }));
  }
  async function loadProviders() {
    try { const d = await get('/api/byo'); providers = d.providers; drawProviders(); drawLedger(d.log || []); } catch (e) { provSay(e.message); }
  }
  $id('kcProviders').addEventListener('toggle', () => { if ($id('kcProviders').open) { openId = null; pending = null; $id('kcProvSearch').value = ''; provSay(''); light('', ''); loadProviders(); setTimeout(() => $id('kcProvSearch').focus(), 0); } });
  $id('kcProvSearch').addEventListener('input', () => { openId = null; drawProviders(); });
  $id('kcProvSearch').addEventListener('keydown', (e) => { if (e.key !== 'Enter') return; e.preventDefault(); const first = matches()[0]; if (first) { openId = first.id; drawProviders(); } });

  /* Save & Close saves a pasted key first, and stays open if that key fails. */
  $id('kcProvDone').addEventListener('click', async () => {
    if (pending?.keyBox.isConnected && pending.keyBox.value.trim() && !(await connectProvider(pending.p, pending.keyBox, pending.baseBox))) return;
    if (busy) return;
    $id('kcProviders').open = false;
  });
  $id('kcProvCheckAll').addEventListener('click', async () => {
    const saved = providers.filter((p) => p.connected);
    if (!saved.length) return light('bad', 'No keys saved yet.');
    let good = 0;
    for (const p of saved) good += (await checkKey(p)) ? 1 : 0;
    await loadProviders();
    light(good === saved.length ? 'good' : 'bad', `${good} of ${saved.length} keys healthy`);
  });

  /* ── Task / TJ: one switch that changes who she is being, the colour, and the voice panel with it ── */
  const modeButtons = [...root.querySelectorAll('[data-persona]')];
  function showPersona(mode) {
    root.dataset.persona = mode || '';
    modeButtons.forEach((b) => b.classList.toggle('on', b.dataset.persona === mode));
    if (root.dataset.kind === 'chat') input.placeholder = mode === 'tj' ? 'Talk to me, TJ…' : mode === 'task' ? 'What are we building?' : input.placeholder;
  }
  /* One mode for the whole app: whichever control you use, chat, colour and live voice all follow. */
  let switching = false;
  async function changeMode(mode) {
    if (switching) return;
    if (S.expert === mode && root.dataset.persona === mode) return window.KizzyLive?.switchMode(mode);
    switching = true;
    try {
      root.querySelector('.ckind[data-create="chat"]').click();
      await saveExpert(mode);
      /* Tell the clock too: otherwise the next page load puts the old mode back. */
      await fetch('/api/rhythm/mode', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode }) }).catch(() => {});
      setVoiceMode(mode);
      goTo('chat');
      /* Her private modes always run on this laptop. */
      await setSelectedModel('local/phi-4-mini-heretic');
      S.expert = mode;
      showPersona(mode);
      const menu = document.getElementById('composerExpertSelect');
      if ([...menu.options].some((o) => o.value === mode)) menu.value = mode;
      saveSession();
      S.messages.push({ role: 'assistant', content: mode === 'tj' ? '♥ TJ mode. Work is put away.' : '▪ Task mode. Let’s build.' });
      renderMessages();
      window.KizzyLive?.switchMode(mode);
    } finally { switching = false; }
  }
  modeButtons.forEach((b) => b.addEventListener('click', () => changeMode(b.dataset.persona)));
  /* The voice panel's TASK / TJ buttons, its menu, and the expert menu drive the same switch. */
  $id('modeTask')?.addEventListener('click', () => changeMode('task'));
  $id('modeTJ')?.addEventListener('click', () => changeMode('tj'));
  ['vcExpert', 'composerExpertSelect'].forEach((id) => $id(id)?.addEventListener('change', (e) => { if (['task', 'tj'].includes(e.target.value)) changeMode(e.target.value); }));
  [1600, 4200].forEach((ms) => setTimeout(() => showPersona(['task', 'tj'].includes(S.expert) ? S.expert : ''), ms));

  /* ── Teach her a book, from Show Me ── */
  let libraryTimer = null;
  async function drawLibrary() {
    clearTimeout(libraryTimer);
    const r = await (await fetch('/api/neocortex/sources')).json();
    const items = (r.sources || []).filter((x) => x.indexed !== null && x.indexed !== undefined);
    $id('kcLibrary').replaceChildren(...items.map((x) => {
      const row = el('div', '', 'kc-row');
      const off = el('button', '✕', 'kc-plain'); off.type = 'button'; off.title = 'Remove from her memory';
      off.onclick = async () => { if (!window.confirm(`Remove "${x.name}" from her memory?`)) return; await fetch('/api/neocortex/sources/delete', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: x.id }) }); drawLibrary(); };
      row.append(el('small', `${x.indexed === 100 ? '✔' : '…'} ${x.name} · ${x.indexed === 100 ? 'learned' : `reading ${x.indexed}%`}`), off);
      return row;
    }));
    if ($id('showMeBar').open && items.some((x) => x.indexed < 100)) libraryTimer = setTimeout(drawLibrary, 4000);
  }
  $id('showMeBar').addEventListener('toggle', () => { if ($id('showMeBar').open) drawLibrary(); });
  $id('kcBook').addEventListener('change', async (e) => {
    for (const f of Array.from(e.target.files || [])) {
      $id('kcBookMsg').textContent = `Opening ${f.name}…`;
      try {
        const r = await (await fetch(`/api/neocortex/ingest?node=consciousness&name=${encodeURIComponent(f.name)}`, { method: 'POST', body: f })).json();
        $id('kcBookMsg').textContent = !r.ok ? `Could not read it: ${r.error}` : r.source.chars ? `✔ ${f.name} opened (${Math.round(r.source.chars / 1000)}k characters). Reading it now.` : `${f.name}: ${r.source.note}`;
      } catch (err) { $id('kcBookMsg').textContent = err.message; }
      await drawLibrary();
    }
    e.target.value = '';
  });

  $id('kcClaude').addEventListener('click', async () => {
    try { const o = await get('/api/connect/claude', {}); toast(`Claude Code is opening in ${o.dir.split('/').pop()}`, 'ok'); }
    catch (e) { toast(e.message, 'err'); }
  });

  root.querySelector('.kc-suggest').addEventListener('click', (e) => {
    const b = e.target.closest('[data-fill]');
    if (!b) return;
    (b.dataset.kind === 'code' ? code : root.querySelector(`.ckind[data-create="${b.dataset.kind}"]`)).click();
    input.value = b.dataset.fill;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.focus();
  });
})();
