/* Utilities: the dual power dashboard (docs/KAGGLE_UTILITIES_PLAN.md).
   Read-only: it only issues GETs, so opening it can never start or charge anything.
   Anything that could not be read shows as UNKNOWN, never as green. */
(() => {
  const open = document.getElementById('openUtilities');
  if (!open) return;

  const style = document.createElement('style');
  style.textContent = `
  .utl{position:fixed;inset:0;width:100vw;height:100vh;max-width:none;max-height:none;margin:0;border:0;padding:0;background:#0e0c13;color:#f4ece2;overflow:auto}
  .utl-in{padding:16px 20px;display:flex;flex-direction:column;gap:14px;min-height:100%;box-sizing:border-box}
  .utl header{display:flex;flex-wrap:wrap;gap:14px;align-items:center;justify-content:space-between}
  .utl h2{margin:0;font-size:18px;letter-spacing:.16em;color:#f0cf7a}
  .utl button{background:transparent;color:#f4ece2;border:1px solid rgba(214,168,75,.5);border-radius:8px;padding:7px 14px;cursor:pointer}
  .utl button[aria-pressed=true]{background:#d6a84b;color:#15121b}
  .utl-pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr));gap:14px}
  .utl-card{border:1px solid rgba(244,236,226,.16);border-radius:12px;padding:16px;background:#14111b}
  .utl-card h3{margin:0 0 12px;font-size:14px;letter-spacing:.12em}
  .utl-bar{height:10px;border-radius:5px;background:#282235;overflow:hidden;margin:6px 0}
  .utl-bar i{display:block;height:100%;background:#d6a84b}
  .utl-row{display:flex;gap:10px;margin:9px 0;align-items:flex-start;font-size:13px}
  .utl-row b{min-width:92px}
  .utl-dot{width:10px;height:10px;border-radius:50%;flex:0 0 10px;margin-top:4px}
  .utl-big{font-size:26px;font-weight:700}
  .utl-note{font-size:12px;opacity:.7}`;
  document.head.append(style);

  const COLOR = { good: '#35d07f', warm: '#ffb020', bad: '#ff453a', off: '#8a807a', unknown: '#5d6b8a' };
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const row = (state, label, text) => {
    const r = el('div', 'utl-row'); const d = el('span', 'utl-dot'); d.style.background = COLOR[state];
    r.append(d, el('b', '', label), el('span', '', text)); return r;
  };
  const bar = (part, whole) => { const b = el('div', 'utl-bar'); const i = el('i'); i.style.width = Math.max(0, Math.min(100, (part / whole) * 100)) + '%'; b.append(i); return b; };
  const card = (title) => { const c = el('section', 'utl-card'); c.append(el('h3', '', title)); return c; };
  const until = (iso) => { const m = Math.round((new Date(iso) - Date.now()) / 60000); return m > 0 ? Math.floor(m / 60) + ' h ' + (m % 60) + ' min' : 'now'; };

  const box = el('dialog', 'utl');
  const inner = el('div', 'utl-in');
  const head = el('header');
  const stamp = el('span', 'utl-note');
  const again = el('button', '', 'Refresh'); const close = el('button', '', 'Close');
    const krewe = el('button', '', 'Kizzy Krewe'); krewe.title = 'Observatory and audit trail'; krewe.addEventListener('click', () => { location.href = '/krewe.html'; });
  const tools = el('div'); tools.style.cssText = 'display:flex;gap:10px;align-items:center'; tools.append(stamp, krewe, again, close);
  head.append(el('h2', '', 'UTILITIES · POWER'), tools);
  const pair = el('div', 'utl-pair');
  const kaggle = card('KAGGLE · free'); const vultr = card('VULTR · paid');
  /* The sirens sit above the cards: green active, red inactive, amber when it cannot be read. */
  const sirens = el('div'); sirens.style.cssText = 'display:flex;gap:28px;flex-wrap:wrap;align-items:center';
  pair.append(kaggle, vultr);
  const map = card('WHAT IS POWERING WHAT'); const waste = card('WASTE WATCH');
  const usage = card('USAGE METER · TODAY'); const history = card('LIVE LOG');
  inner.append(head, sirens, pair, usage, history, map, waste); box.append(inner); document.body.append(box);

  let data = {}; let slot = 1; let busy = false; let timer = null;
  const get = async (url) => { try { const r = await fetch(url, { signal: AbortSignal.timeout(100000) }); const d = await r.json(); return d && d.ok !== false ? d : null; } catch { return null; } };

  function drawKaggle() {
    const body = [el('h3', '', 'KAGGLE · free')];
    const slots = data.slots?.slots;
    if (!slots) { body.push(row('unknown', 'Slots', 'Unknown: could not read.')); return kaggle.replaceChildren(...body); }
    const pick = el('div'); pick.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px';
    for (const s of slots) {
      const b = el('button', '', s.label); b.setAttribute('aria-pressed', String(s.n === slot));
      b.onclick = () => { slot = s.n; drawKaggle(); };
      pick.append(b);
    }
    body.push(pick);
    const s = slots.find((x) => x.n === slot);
    if (!s.hasKey) { body.push(row('off', 'Token', 'Empty slot. Add it in the chat composer model menu.')); return kaggle.replaceChildren(...body); }
    if (s.quota) {
      body.push(el('div', 'utl-big', s.quota.remaining.toFixed(1) + ' h left'), el('div', 'utl-note', 'of ' + s.quota.total + ' GPU hours · refreshes in ' + until(s.quota.refreshAt)), bar(s.quota.remaining, s.quota.total));
    } else body.push(row('unknown', 'Hours', s.error || 'Unknown.'));
    body.push(row(s.quota ? 'good' : 'unknown', 'Token', s.username));
    const id = ['primary', 'ross', 'backup'][s.n - 1];
    const acct = data.power?.accounts?.find((a) => a.id === id);
    if (!acct) body.push(row('unknown', 'Notebook', 'Unknown.'));
    else {
      const status = /KernelWorkerStatus\.(\w+)/.exec(acct.status)?.[1] || 'UNKNOWN';
      const state = acct.running ? 'good' : status === 'ERROR' ? 'bad' : status === 'UNKNOWN' ? 'unknown' : 'off';
      body.push(row(state, 'Notebook', acct.running ? status : status === 'ERROR' ? 'Last run ended in an error' : status));
    }
    if (data.power && s.n === 1) {
      body.push(row(data.power.probe?.ollama ? 'good' : 'off', 'Chat', data.power.probe?.ollama ? 'answering' : 'not answering'));
      body.push(row(data.power.probe?.comfyui ? 'good' : 'off', 'Video', data.power.probe?.comfyui ? 'answering' : 'not answering'));
    }
    if (s.n === 1) {
      const h = data.health?.up ? data.health.health : null;
      const mins = (x) => Math.floor(x / 60) + ' min';
      if (!h) body.push(row(data.health ? 'off' : 'unknown', 'Session', data.health ? 'no live session' : 'unknown'));
      else {
        body.push(row('good', 'Session', 'up ' + mins(h.session_s) + ' · ' + h.role), row(h.idle_s > 600 ? 'warm' : 'good', 'Idle', mins(h.idle_s) + ' of ' + mins(h.idle_limit_s) + ' before it stops itself'));
        h.gpus.forEach((g, i) => body.push(row('good', 'GPU ' + i, g.name + ' · ' + (g.used_mb / 1024).toFixed(1) + ' of ' + (g.total_mb / 1024).toFixed(0) + ' GB · ' + g.util + '% busy')));
        body.push(row(h.models.length ? 'good' : 'off', 'Loaded', h.models.join(', ') || 'no chat model in memory'));
      }
    }
    kaggle.replaceChildren(...body);
  }

  function drawVultr() {
    const body = [el('h3', '', 'VULTR · paid')];
    const v = data.vultr;
    if (!v) { body.push(row('unknown', 'Account', 'Unknown: could not read. Check the Vultr console.')); return vultr.replaceChildren(...body); }
    if (v.credit !== null) {
      body.push(el('div', 'utl-big', '$' + v.credit.toFixed(2) + ' credit'),
        el('div', 'utl-note', 'about ' + Math.floor(v.credit / 0.471) + ' h of A16 or ' + Math.floor(v.credit / 1.671) + ' h of L40S'), bar(v.credit, 250));
    } else body.push(row('unknown', 'Credit', 'Unknown.'));
    if (v.billing === null) body.push(row('unknown', 'Server', 'Unknown: check the Vultr console.'));
    else if (!v.billing.length) body.push(row('good', 'Server', 'None. Nothing billing.'));
    else for (const s of v.billing) body.push(row('bad', 'BILLING', s.label + ' · ' + s.plan + ' · ' + s.region));
    const state = { good: 'good', todo: 'warm', bad: 'bad', skip: 'unknown' };
    for (const l of v.lamps) body.push(row(state[l.state], l.label, l.detail));
    vultr.replaceChildren(...body);
  }

  function drawMap() {
    const body = [el('h3', '', 'WHAT IS POWERING WHAT')];
    const k = data.power?.probe;
    body.push(k?.ollama ? row('good', 'Kaggle', 'chat model is answering') : row(data.power ? 'off' : 'unknown', 'Kaggle', data.power ? 'powering nothing' : 'unknown'));
    const eng = data.beryl;
    for (const [key, name] of [['standard', 'Standard video'], ['flagship', 'Flagship video']]) {
      const e = eng?.[key];
      body.push(e ? row({ ready: 'good', starting: 'warm', partial: 'warm', fault: 'bad' }[e.state] || 'off', name, e.detail || e.state) : row('unknown', name, 'unknown'));
    }
    const live = data.live;
    body.push(live ? row(live.ready ? 'good' : 'off', 'Live voice', [live.stage, live.hardware].filter(Boolean).join(' · ') || live.detail || 'off') : row('unknown', 'Live voice', 'unknown'));
    body.push(data.vultr?.billing?.length ? row('warm', 'Vultr', data.vultr.billing.length + ' server(s) up') : row(data.vultr?.billing ? 'off' : 'unknown', 'Vultr', data.vultr?.billing ? 'powering nothing' : 'unknown'));
    map.replaceChildren(...body);
  }

  function drawWaste() {
    const body = [el('h3', '', 'WASTE WATCH')];
    for (const s of data.slots?.slots || []) {
      if (!s.quota) continue;
      const hours = (new Date(s.quota.refreshAt) - Date.now()) / 3600000;
      if (hours > 0 && hours < 24 && s.quota.remaining > 1) body.push(row('warm', s.label, s.quota.remaining.toFixed(1) + ' unused hours expire in ' + until(s.quota.refreshAt)));
    }
    if (data.vultr?.billing?.length) body.push(row('bad', 'Vultr', 'A paid server is billing. Destroy it when the job is done.'));
    if (body.length === 1) {
      const blind = !data.slots || !data.vultr || data.vultr.billing === null;
      body.push(blind ? row('unknown', 'Unknown', 'Some sources could not be read.') : row('good', 'Clear', 'No waste seen in what can be read.'));
    }
    const h = data.health?.up ? data.health.health : null;
    if (h && h.idle_s > 600) body.push(row('warm', 'Kaggle', 'Session idle ' + Math.floor(h.idle_s / 60) + ' min.'));
    waste.replaceChildren(...body);
  }

  const SIREN = { active: ['siren-on', 'ACTIVE'], inactive: ['siren-off', 'INACTIVE'], unknown: ['siren-warm', 'UNKNOWN'] };
  function drawSirens() {
    const sources = data.log?.sources || {};
    const list = [['kaggle', 'Kaggle'], ['vultr', 'Vultr'], ['voice', 'HF live voice']];
    sirens.replaceChildren(...list.map(([id, name]) => {
      const s = sources[id]; const [cls, word] = SIREN[s?.state || 'unknown'];
      const wrap = el('div'); wrap.style.cssText = 'display:flex;gap:10px;align-items:center';
      const siren = el('span', 'storyville-siren ' + cls);
      for (const part of ['siren-glow', 'siren-dome', 'siren-ring', 'siren-base', 'siren-reflection']) siren.append(el('span', part));
      siren.querySelector('.siren-dome').append(el('span', 'siren-bulb'));
      siren.setAttribute('role', 'img'); siren.setAttribute('aria-label', name + ' ' + word);
      const text = el('div'); text.append(el('b', '', name + ' · ' + word), el('div', 'utl-note', s?.state === 'active' ? s.gpu || s.detail : s?.detail || 'not read yet'));
      wrap.append(siren, text); return wrap;
    }));
  }

  function drawUsage() {
    const log = data.log;
    if (!log) return usage.replaceChildren(el('h3', '', 'USAGE METER · TODAY'), row('unknown', 'Meter', 'Unknown: could not read.'));
    const table = el('table'); table.style.cssText = 'width:100%;border-collapse:collapse;font-size:13px';
    const line = (cells, tag) => { const tr = el('tr'); for (const c of cells) { const td = el(tag, '', c); td.style.cssText = 'text-align:left;padding:6px 10px 6px 0;border-bottom:1px solid rgba(244,236,226,.12)'; tr.append(td); } table.append(tr); };
    line(['Source', 'GPU now', 'Rate now', 'Active today', 'Used today', 'Left'], 'th');
    let dollars = 0;
    for (const [id, s] of Object.entries(log.sources)) {
      const t = log.today[id] || { activeMs: 0, used: 0, estimate: 0 };
      const used = id === 'kaggle' ? t.used.toFixed(2) + ' GPU h' : id === 'vultr' ? '$' + t.used.toFixed(2) : id === 'voice' ? '≈ $' + t.estimate.toFixed(2) : t.used + ' credits';
      const left = id === 'kaggle' && s.left !== undefined ? s.left.toFixed(1) + ' of ' + s.total + ' h' : id === 'vultr' && s.credit !== undefined ? '$' + s.credit.toFixed(2) : id === 'runway' && s.credit !== undefined ? s.credit.toLocaleString() + ' credits' : '—';
      if (id === 'vultr') dollars += t.used;
      if (id === 'voice') dollars += t.estimate;
      const rate = s.state === 'unknown' ? 'unknown' : s.hourly ? '$' + s.hourly.toFixed(3) + '/h' : id === 'kaggle' ? 'free' : '$0';
      line([s.label, s.gpu || '—', rate, Math.round(t.activeMs / 60000) + ' min', used, left], 'td');
    }
    usage.replaceChildren(el('h3', '', 'USAGE METER · TODAY'), el('div', 'utl-big', '$' + dollars.toFixed(2) + ' today'), table,
      el('div', 'utl-note', 'Vultr and Runway come from their own balances (Vultr may post charges late). Live voice is an estimate. Counting began when the log did.'));
  }

  function drawHistory() {
    const events = data.log?.events;
    const body = [el('h3', '', 'LIVE LOG')];
    if (!events) body.push(row('unknown', 'Log', 'Unknown: could not read.'));
    else if (!events.length) body.push(row('off', 'Log', 'Nothing recorded yet.'));
    const box_ = el('div'); box_.style.cssText = 'max-height:240px;overflow:auto';
    const tone = { on: 'good', off: 'bad', use: 'warm', unknown: 'unknown', info: 'off' };
    for (const e of events || []) box_.append(row(tone[e.kind] || 'off', new Date(e.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }), e.text));
    body.push(box_, el('div', 'utl-note', 'Read every 2 minutes while Kizzy is running. Shorter sessions can be missed.'));
    history.replaceChildren(...body);
  }

  const draw = () => { drawSirens(); drawKaggle(); drawVultr(); drawUsage(); drawHistory(); drawMap(); drawWaste(); };

  async function load() {
    if (busy) return;
    busy = true; stamp.textContent = 'Reading…';
    try {
      const sources = { log: '/api/power/log', health: '/api/kaggle/health', slots: '/api/kaggle/slots', power: '/api/kaggle/power', vultr: '/api/vultr/preflight', beryl: '/api/beryl/engines', live: '/api/live/status' };
      await Promise.all(Object.entries(sources).map(async ([name, url]) => { data[name] = await get(url); draw(); }));
      stamp.textContent = 'Read only · updated ' + new Date().toLocaleTimeString();
    } finally { busy = false; }
  }

  open.addEventListener('click', () => { data = {}; draw(); box.showModal(); load(); timer = setInterval(load, 30000); });
  box.addEventListener('close', () => clearInterval(timer));
  again.addEventListener('click', load);
  close.addEventListener('click', () => box.close());
  /* The Utilities menu item on other pages lands here as /#utilities. */
  if (location.hash === '#utilities') { window.history.replaceState(null, '', location.pathname + location.search); open.click(); }
})();
