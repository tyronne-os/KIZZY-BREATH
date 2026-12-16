/* ── KIZZY client ─────────────────────────────────────────────── */
'use strict';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const S = window.S = {
  settings: null,
  messages: [],
  mode: 'chat',
  streaming: false,
  abortCtrl: null,
  voices: [],
  tab: 'dv',
  tokens: 0,
  rec: null,
  listening: false,
  stealth: false,
  attachments: [],
  reading: null,
  gitStatus: { clean: true, ahead: 0, behind: 0, modified: [] },
  expert: 'kizzy',
  experts: [],
  skills: [],
  selectedModel: 'nvidia-nim/nvidia/nemotron-3.5-super-vl-120b-a12b',
  modelCatalog: [],
  kagglePower: { running: false, status: '' },
  projectId: 'default',
  view: 'home',
  projects: [],
  chats: [],
  activeChatId: null,
  clock: null,
};

// Composer prompt history (OpenCode-style readline: ↑/↓ cycle recent prompts)
let promptHistory = [];
let promptHistoryIndex = -1;
let promptHistoryDraft = '';
// persistence
const STORE_KEY = 'kizzy.session.v1';
function captureSessionState() {
  return {
    messages: S.messages,
    mode: S.mode,
    projectId: S.projectId,
    activeChatId: S.activeChatId,
    view: S.view,
    expert: S.expert,
    selectedModel: S.selectedModel,
    tokens: S.tokens,
    promptHistory,
    chatTab: S.tab || 'chat',
    dvMode: (typeof dvMode !== 'undefined' ? dvMode : 'default'),
    composerCollapsed: localStorage.getItem('kizzy.composerCollapsed') === '1',
    lastRoute: (S.view || 'home') + ':' + (S.tab || 'chat'),
    lastUpdate: Date.now(),
  };
}
function saveSession(){
  try{
    localStorage.setItem(STORE_KEY, JSON.stringify(captureSessionState()));
  }catch{}
  // debounced server-side persist (never blocks UI)
  if (typeof saveSession._t !== 'undefined') clearTimeout(saveSession._t);
  saveSession._t = setTimeout(() => { persistSessionStateToServer().catch(() => {}); }, 2000);
}
async function persistSessionStateToServer() {
  try {
    await api('/api/session/state', { method: 'POST', body: captureSessionState() });
  } catch {}
}
function loadSession(){
  try{
    const raw = localStorage.getItem(STORE_KEY);
    if(!raw) return;
    const data = JSON.parse(raw);
    if(Array.isArray(data.messages)) S.messages = data.messages;
    if(data.mode) S.mode = data.mode;
    if(data.projectId) S.projectId = data.projectId;
    if(data.activeChatId) S.activeChatId = data.activeChatId;
    if(data.view) S.view = data.view;
    if(data.expert) S.expert = data.expert;
    if(data.selectedModel) S.selectedModel = data.selectedModel;
    if(data.tokens) S.tokens = data.tokens;
    if(Array.isArray(data.promptHistory)) promptHistory = data.promptHistory.slice(-50);
    // restore chat tab
    if(data.chatTab && ['chat','projects','brain','staff'].includes(data.chatTab)) {
      S.tab = data.chatTab;
      // setChatTab will be called after boot
    }
    // restore DV mode
    if(data.dvMode) { window._restoreDVMode = data.dvMode; }
    // restore composer collapse
    if(data.composerCollapsed) localStorage.setItem('kizzy.composerCollapsed', '1');
    else localStorage.removeItem('kizzy.composerCollapsed');
  }catch{}
}

/* ── utils ─────────────────────────────────────────────────── */
async function api(path, opts = {}) {
  const r = await fetch(path, {
    headers: { 'content-type': 'application/json' },
    ...opts,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const ct = r.headers.get('content-type') || '';
  if (!ct.includes('application/json')) return r;
  return r.json();
}

function toast(msg, kind = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = msg;
  $('#toasts').appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateX(14px)'; el.style.transition = '.25s'; }, 3200);
  setTimeout(() => el.remove(), 3600);
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function fmt(text) {
  let h = esc(text);
  h = h.replace(/```(\w*)\n?([\s\S]*?)```/g, (_, l, code) => `<pre>${code.replace(/\n$/, '')}</pre>`);
  h = h.replace(/`([^`\n]+)`/g, '<code>$1</code>');
  h = h.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>');
  return h;
}

function stripForSpeech(t) {
  // Emotion tags are written by the model for the voice engine; Kokoro reads them
  // literally, so drop them (the emotion stays in the wording and punctuation).
  return String(t)
    .replace(/```[\s\S]*?```/g, ' code block ')
    .replace(/\[\s*(laugh|chuckle|sigh|gasp|mm|whisper|smile|sob|breath|giggle)\s*\]/gi, '')
    .replace(/[*_#>`]/g, '')
    .slice(0, 900);
}

/* ── boot ──────────────────────────────────────────────────── */
async function boot() {
  loadSession();
  await Promise.all([loadSettings(), loadVoices(), health(), loadExperts(), loadSkills(), loadChatStore(), loadModelCatalog()]);
  wireUI();
  // restore chat tab from session state (setChatTab is scoped in wireUI; click the matching tab instead)
  if (S.tab) { const t = document.querySelector('.chat-tab[data-chat-tab="' + S.tab + '"]'); if (t) t.click(); }
  // restore DV mode from session state
  if (window._restoreDVMode) { setDVMode(window._restoreDVMode); delete window._restoreDVMode; }
  // restore composer collapse
  const collapsed = localStorage.getItem('kizzy.composerCollapsed') === '1';
  const composer = document.querySelector('.composer');
  if (composer && collapsed) {
    composer.classList.add('collapsed');
    const btn = $('#composerCollapse');
    if (btn) btn.textContent = '▸';
  }
  // restore active chat if any
  await loadChatStore();
  // restore session state from server (cross-device / crash recovery)
  try {
    const res = await api('/api/session/state');
    if (res.ok && res.state) {
      const s = res.state;
      if (s.mode) S.mode = s.mode;
      if (s.expert) S.expert = s.expert;
      if (s.selectedModel) S.selectedModel = s.selectedModel;
      if (s.dvMode) window._restoreDVMode = s.dvMode;
      if (s.chatTab && ['chat','projects','brain','staff'].includes(s.chatTab)) S.tab = s.chatTab;
      if (s.activeChatId) S.activeChatId = s.activeChatId;
      if (s.composerCollapsed) localStorage.setItem('kizzy.composerCollapsed', '1');
      else localStorage.removeItem('kizzy.composerCollapsed');
    }
  } catch {}
  // forced default model (settings.forceModel) overrides any saved selection until cleared
  if (S.settings?.forceModel) { S.selectedModel = S.settings.forceModel; renderModelSelect(); }
  if (S.activeChatId) await openChat(S.activeChatId);
  renderMessages();
  setInterval(tickClock, 30000);
  setInterval(health, 12000);
  setInterval(pollGitStatus, 5000);
  // Kaggle power indicator update
  updateKagglePowerIndicator();
  setInterval(updateKagglePowerIndicator, 15000);
  loadShowMeOutputs();
  // initial show-me visibility based on current expert/mode
  const sm = $('#vcShowMe');
  if (sm) sm.classList.toggle('visible', vc.expert === 'tj');
  // periodic session-state sync to server (constant save)
  setInterval(() => { persistSessionStateToServer().catch(() => {}); }, 60000);
  // Set initial Kizzy avatar image based on expert mode select
  const img = $('#kizzyAvatar');
  const selectVal = $('#vcExpert') ? $('#vcExpert').value : '';
  if (selectVal === 'tj') {
    img.src = '/assets/kizzy-tj.jpg?t=' + Date.now();
  } else {
    img.src = '/assets/kizzy-task-face-tight.jpg?t=' + Date.now();
  }
}

async function loadSettings() {
  S.settings = await api('/api/settings');
  $('#autoSpeak').checked = !!S.settings.voice?.autoSpeak;
  applySplit(localStorage.getItem('kizzy.split') || '25');
}

async function health() {
  try {
    const h = await api('/api/health');
    const ok = h.localai?.ok;
    const ed = $('#engineDot'); if (ed) ed.className = 'dot ' + (ok ? 'on' : 'err');
    const model = h.model || h.localai?.models?.[0] || 'no model';
    const mn = $('#modelName'); if (mn) mn.textContent = model;
    const se = $('#sEngine'); if (se) se.innerHTML = `<i class="led ${ok ? 'on' : 'err'}"></i>${ok ? 'engine live' : 'engine down'}`;
    const sm = $('#sModel'); if (sm) sm.textContent = ok ? `${h.localai.models.length} model${h.localai.models.length === 1 ? '' : 's'} · ${h.localai.ms}ms` : (h.localai?.error || '');
    const sr = $('#sRam'); if (sr) sr.textContent = `${(h.ram.free / 1e9).toFixed(1)}G free / ${(h.ram.total / 1e9).toFixed(0)}G`;
    const p = h.permissions || {};
    const on = ['shell', 'write', 'browser', 'external'].filter((k) => p[k]);
    const sp = $('#sPerms'); if (sp) sp.textContent = 'perms: ' + (on.length ? on.join(' · ') : 'local-only');
    if (h.clock) { S.clock = h.clock; tickClock(); }
    setStealthUI(h.stealth === true);
    $('#workPill').textContent = ok ? 'ready' : 'engine down';
  } catch (e) {
    const ed = $('#engineDot'); if (ed) ed.className = 'dot err';
    const mn = $('#modelName'); if (mn) mn.textContent = 'engine unreachable';
    const se = $('#sEngine'); if (se) se.innerHTML = '<i class="led err"></i>engine down';
  }
}

async function loadVoices() {
  try {
    const v = await api('/api/voice/voices');
    S.voices = v.voices || [];
    const opts = S.voices.map((x) => `<option value="${x.id}">${esc(x.label)}</option>`).join('');
    for (const id of ['#baseVoice', '#blendVoice', '#setVoice']) {
      const el = $(id);
      if (!el) continue;
      el.innerHTML = opts;
    }
    const st = v.studio || {};
    $('#baseVoice').value = st.baseVoice || 'af_heart';
    $('#blendVoice').value = st.blendVoice || 'af_bella';
    $('#blendRatio').value = st.blendRatio ?? 0.35;
    $('#ratioVal').textContent = Number($('#blendRatio').value).toFixed(2);
    $('#mastering').value = st.mastering || 'max_realism';
    $('#speed').value = st.speed ?? 1;
    $('#speedVal').textContent = Number($('#speed').value).toFixed(2);
    updateVoiceName();

    const h = await api('/api/voice/health');
    $('#vEngine').textContent = h.ok ? 'kokoro-82m · live' : 'down';
    $('#vModel').textContent = h.model || '—';
    $('#vCount').textContent = h.voices ?? '—';
  } catch {
    toast('Voice service not reachable — Chrome speech fallback active', 'err');
  }
}

function setStealthUI(on) {
  S.stealth = on === true;
  const b = $('#stealthBtn');
  if (b) {
    b.classList.toggle('active', S.stealth);
    b.title = S.stealth ? 'Stealth ON — Kizzy has no route to the internet' : 'Stealth — cut Kizzy off from the internet entirely';
  }
  const s = $('#sStealth');
  if (s) {
    s.textContent = S.stealth ? 'net: STEALTH' : 'net: online';
    s.classList.toggle('stealthOn', S.stealth);
  }
  document.body.classList.toggle('stealth', S.stealth);
}

function updateVoiceName() {  const id = $('#baseVoice').value;
  const v = S.voices.find((x) => x.id === id);
  $('#voiceName').textContent = v ? v.label : id || 'voice';
}

/* ── split / divider ───────────────────────────────────────── */
function applySplit(pct) {
  const p = Math.max(18, Math.min(45, parseFloat(pct) || 26));
  const chat = $('#chatpane');
  if (chat) chat.style.flexBasis = p + '%';
  const preset = $('#presetBtn');
  if (preset) preset.textContent = `${Math.round(p)} / ${Math.round(100 - p)}`;
  localStorage.setItem('kizzy.split', String(p));
}

function initDivider() {
  const d = $('#divider');
  if (!d) return;
  let dragging = false;
  
  const onPointerDown = (e) => {
    e.preventDefault();
    dragging = true;
    d.classList.add('drag');
    try { if (d.setPointerCapture) d.setPointerCapture(e.pointerId); } catch (err) {}
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  };
  
  const onPointerMove = (e) => {
    if (!dragging) return;
    e.preventDefault();
    const host = $('#workspace') || $('#split') || document.body;
    const rect = host.getBoundingClientRect();
    const pct = ((e.clientX - rect.left) / rect.width) * 100;
    applySplit(pct);
  };
  
  const onPointerUp = (e) => {
    if (!dragging) return;
    dragging = false;
    d.classList.remove('drag');
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
    if (d.releasePointerCapture && e.pointerId !== undefined) {
      try { d.releasePointerCapture(e.pointerId); } catch (err) {}
    }
  };
  
  d.addEventListener('pointerdown', onPointerDown);
  d.addEventListener('pointermove', onPointerMove);
  d.addEventListener('pointerup', onPointerUp);
  d.addEventListener('pointercancel', onPointerUp);
}

/* ── chat / project manager ───────────────────────────────── */
async function loadChatStore() {
  try {
    const d = await api('/api/chats');
    S.projects = d.projects || [];
    S.chats = d.chats || [];
    if (d.clock) S.clock = d.clock;
    if (S.activeChatId && !S.chats.find((c) => c.id === S.activeChatId)) S.activeChatId = null;
  } catch (e) {
    toast('Could not load saved chats: ' + e.message, 'err');
  }
}

function tickClock() {
  const el = $('#localClock');
  if (!el) return;
  const text = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago', month: 'short', day: 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true, timeZoneName: 'short',
  }).format(new Date());
  el.textContent = text;
}

/* Storyville lights: every colour comes from the server's probe, never from a timer. */
const STORY = {
  off:      { dot: 'red',   siren: 'siren-off',   text: 'STORYVILLE OFF',   pct: 0 },
  starting: { dot: 'amber', siren: 'siren-warm',  text: 'WARMING UP',       pct: 0, talk: '"Hold on baby… I\'m waking up the GPUs for you 🔥"' },
  partial:  { dot: 'amber', siren: 'siren-warm',  text: 'PARTLY ON',        pct: 80, talk: '"ComfyUI\'s getting warm… hold that thought, baby 🔥"' },
  ready:    { dot: 'green', siren: 'siren-on',    text: 'STORYVILLE READY', pct: 100, talk: '"All systems go, my king."' },
  fault:    { dot: 'fault', siren: 'siren-fault', text: 'STORYVILLE FAULT', pct: 0 },
};
let storyStartedAt = 0;

function paintStoryville(state, detail, stage = 0) {
  const look = STORY[state] || STORY.off;
  const light = document.getElementById('kaggleLight');
  const text = document.getElementById('kaggleText');
  const timer = document.getElementById('kaggleTimer');
  const siren = document.getElementById('storyvilleSiren');
  if (light) light.className = `kaggle-light kaggle-light-${look.dot}`;
  if (text) text.textContent = look.text;
  for (const n of [light, text, siren, document.getElementById('storyville')]) if (n) n.title = detail || '';
  if (siren) { siren.classList.remove('siren-on', 'siren-off', 'siren-warm', 'siren-fault'); siren.classList.add(look.siren); }
  if (storyStartedAt && Date.now() - storyStartedAt > 10 * 60 * 1000) storyStartedAt = 0;
  if (timer) {
    const secs = storyStartedAt ? Math.floor((Date.now() - storyStartedAt) / 1000) : 0;
    timer.textContent = state === 'starting' || state === 'partial'
      ? `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}` : '--:--';
  }
  // Launch bar: only while a launch is really in progress.
  const box = document.getElementById('storyvilleProgress');
  if (box) {
    const active = storyStartedAt && (state === 'starting' || state === 'partial');
    box.style.display = active ? 'block' : 'none';
    const pct = state === 'partial' ? 80 : [0, 20, 40, 60, 80, 100][stage] || 0;
    const bar = document.getElementById('launchBar');
    if (bar) { bar.style.width = `${pct}%`; bar.style.background = '#fd7e14'; bar.setAttribute('aria-valuenow', pct); }
    const label = document.getElementById('launchPct'); if (label) label.textContent = `${pct}%`;
    const sub = document.getElementById('launchSub'); if (sub) sub.textContent = detail || '';
    const talk = document.getElementById('launchTalk'); if (talk && look.talk) talk.textContent = look.talk;
    box.querySelectorAll('.stage').forEach((n, i) => n.classList.toggle('active', i < stage));
  }
  const start = document.getElementById('storyvilleStart');
  const stop = document.getElementById('storyvilleStop');
  const busy = state === 'starting' || state === 'ready' || state === 'partial';
  if (start) start.style.display = busy ? 'none' : 'inline';
  if (stop) stop.style.display = busy ? 'inline' : 'none';
  if (state === 'ready' || state === 'off' || state === 'fault') storyStartedAt = 0;
}

function updateKagglePowerIndicator() {
  fetch('/api/kaggle/power')
    .then((res) => res.json())
    .then((d) => { if (d.ok) paintStoryville(d.state, d.detail, d.stage); })
    .catch(() => paintStoryville('fault', 'Kizzy server is not answering.'));
  updateBerylLights();
}

function updateBerylLights() {
  fetch('/api/beryl/engines')
    .then((res) => res.json())
    .then((d) => {
      if (!d.ok) return;
      const wrap = document.getElementById('berylLight');
      if (!wrap) return;
      /* One Kizzy Vanity light: green when either engine is ready, amber while one is starting. */
      const states = [d.flagship, d.standard].filter(Boolean);
      const dot = states.some((e) => e.state === 'ready') ? 'green'
        : states.some((e) => ['starting', 'partial'].includes(e.state)) ? 'amber'
        : states.every((e) => e.state === 'fault') ? 'fault' : 'red';
      wrap.querySelector('.kaggle-light').className = `kaggle-light kaggle-light-${dot}`;
      wrap.title = `Kizzy Vanity\nFlagship: ${d.flagship?.detail || '—'}\nStandard: ${d.standard?.detail || '—'}`;
    })
    .catch(() => {});
}
setTimeout(updateBerylLights, 1500);
setInterval(updateBerylLights, 90000);

function startStoryville() {
  storyStartedAt = Date.now();
  paintStoryville('starting', 'Sending the start request to Kaggle…', 1);
  fetch('/api/kaggle/power', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'start' }) })
    .then((res) => res.json())
    .then((d) => {
      if (!d.ok) throw new Error(d.error || 'start failed');
      toast(d.message || 'Storyville start sent');
      setTimeout(updateKagglePowerIndicator, 8000);
    })
    .catch((e) => { storyStartedAt = 0; paintStoryville('fault', String(e.message || e)); toast('Failed to start Storyville', 'err'); });
}

function stopStoryvilleProgress() {
  const progress = document.getElementById('storyvilleProgress');
  if (progress) progress.style.display = 'none';
}

function stopStoryville() {
  fetch('/api/kaggle/power', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'stop' }) })
    .then((res) => res.json())
    .then((d) => {
      // The light keeps showing what is really running until the session has ended.
      toast(d.message || 'Stop the session on kaggle.com to free GPU time');
      updateKagglePowerIndicator();
    })
    .catch(() => toast('Failed to reach Kizzy', 'err'));
}

// Attach storyville button listeners
document.getElementById('storyvilleStart')?.addEventListener('click', () => { startStoryville(); });
document.getElementById('storyvilleStop')?.addEventListener('click', () => { stopStoryville(); stopStoryvilleProgress(); });

function localTitle(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  return t ? t.slice(0, 54) + (t.length > 54 ? '…' : '') : 'New chat';
}

let chatSaveTimer = null;
function persistActiveChat() {
  if (!S.activeChatId) return;
  clearTimeout(chatSaveTimer);
  chatSaveTimer = setTimeout(async () => {
    const chat = S.chats.find((c) => c.id === S.activeChatId);
    if (!chat) return;
    chat.messages = S.messages.filter((m) => m.content && !m.streaming).map((m) => ({
      role: m.role, content: m.content,
      ...(m.lane ? { lane: m.lane } : {}),
      ...(Array.isArray(m.tools) && m.tools.length ? { tools: m.tools } : {}),
    }));
    chat.count = chat.messages.length;
    chat.tokens = S.tokens;
    chat.updatedAt = new Date().toISOString();
    if (chat.messages.length && chat.title === 'New chat') chat.title = localTitle(chat.messages[0].content);
    try {
      await api('/api/chats/' + encodeURIComponent(chat.id), {
        method: 'PATCH',
        body: { title: chat.title, messages: chat.messages, tokens: S.tokens },
      });
      saveSession();
    } catch (e) { toast('Chat save failed: ' + e.message, 'err'); }
  }, 300);
}

async function openChat(id) {
  try {
    const d = await api('/api/chats/' + encodeURIComponent(id));
    S.activeChatId = id;
    S.messages = d.chat.messages || [];
    S.tokens = d.chat.tokens || 0;
    S.projectId = d.chat.projectId || 'default';
    S.view = 'thread';
    $('#tokens').textContent = `${S.tokens} tok`;
    renderMessages();
    $('#input').focus();
  } catch (e) { toast('Could not open chat: ' + e.message, 'err'); }
}

async function newChat(projectId = S.projectId || 'default') {
  try {
    const d = await api('/api/chats', { method: 'POST', body: { projectId, title: 'New chat' } });
    S.chats.unshift(d.chat);
    S.activeChatId = d.chat.id;
    S.projectId = d.chat.projectId;
    S.messages = [];
    S.tokens = 0;
    S.view = 'thread';
    $('#tokens').textContent = '0 tok';
    renderMessages();
    $('#input').focus();
  } catch (e) { toast('Could not start chat: ' + e.message, 'err'); }
}

async function renameChat(id) {
  const c = S.chats.find((x) => x.id === id);
  if (!c) return;
  const name = prompt('Rename chat', c.title);
  if (!name || !name.trim()) return;
  try {
    await api('/api/chats/' + encodeURIComponent(id), { method: 'PATCH', body: { title: name.trim() } });
    await loadChatStore(); renderMessages();
  } catch (e) { toast('Rename failed: ' + e.message, 'err'); }
}

async function deleteChat(id) {
  if (!confirm('Delete this chat permanently?')) return;
  try {
    await api('/api/chats/' + encodeURIComponent(id), { method: 'DELETE' });
    S.chats = S.chats.filter((c) => c.id !== id);
    if (S.activeChatId === id) { S.activeChatId = null; S.messages = []; S.view = 'home'; }
    renderMessages();
  } catch (e) { toast('Delete failed: ' + e.message, 'err'); }
}

async function newProject() {
  const name = prompt('New project name');
  if (!name || !name.trim()) return;
  try {
    const d = await api('/api/projects', { method: 'POST', body: { name: name.trim() } });
    S.projects.push(d.project);
    S.projectId = d.project.id;
    window.stage?.work();
    await loadChatStore(); renderMessages();
  } catch (e) { toast('Could not create project: ' + e.message, 'err'); }
}

async function renameProject(id) {
  const p = S.projects.find((x) => x.id === id);
  if (!p) return;
  const name = prompt('Rename project', p.name);
  if (!name || !name.trim()) return;
  try {
    await api('/api/projects/' + encodeURIComponent(id), { method: 'PATCH', body: { name: name.trim() } });
    await loadChatStore(); renderMessages();
  } catch (e) { toast('Rename failed: ' + e.message, 'err'); }
}

async function deleteProject(id) {
  if (!confirm('Delete this project? Its chats move to General.')) return;
  try {
    await api('/api/projects/' + encodeURIComponent(id), { method: 'DELETE' });
    await loadChatStore(); renderMessages();
  } catch (e) { toast('Delete failed: ' + e.message, 'err'); }
}

function fmtWhen(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago', month: 'short', day: 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true,
  }).format(d);
}

function renderChatHome() {
  const box = $('#messages');
  const clock = S.clock?.local || '';
  box.innerHTML = `
    <div class="chatHome">
      <div class="homeHead">
        <div>
          <div class="homeEyebrow">KIZZY · LOCAL WORKSPACE</div>
          <h2>Chats &amp; projects</h2>
          <p class="homeClock">${esc(clock)}</p>
        </div>
        <button class="homePrimary" id="homeNewChat">+ New chat</button>
      </div>
      <div class="homeBar">
        <button class="homeBtn" id="homeNewProject">+ New project</button>
        <span class="homeCount">${S.chats.length} chat${S.chats.length === 1 ? '' : 's'} · ${S.projects.length} project${S.projects.length === 1 ? '' : 's'}</span>
      </div>
      <div class="projectList">
        ${S.projects.map((p) => {
          const list = S.chats.filter((c) => c.projectId === p.id).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
          return `<section class="projectCard">
            <header class="projectHead">
              <b>${esc(p.name)}</b><span class="projCount">${list.length}</span>
              <span class="spacer"></span>
              <button class="miniIcon" data-project-rename="${esc(p.id)}" title="Rename project">✎</button>
              ${p.id === 'default' ? '' : `<button class="miniIcon" data-project-delete="${esc(p.id)}" title="Delete project">✕</button>`}
            </header>
            <div class="chatItems">
              ${list.length ? list.map((c) => `
                <div class="chatRow">
                  <button class="chatItem" data-chat="${esc(c.id)}">
                    <b>${esc(c.title)}</b>
                    <small>${esc(fmtWhen(c.updatedAt))}${c.count ? ` · ${c.count} msg` : ''}</small>
                  </button>
                  <button class="miniIcon" data-chat-rename="${esc(c.id)}" title="Rename chat">✎</button>
                  <button class="miniIcon" data-chat-delete="${esc(c.id)}" title="Delete chat">✕</button>
                </div>`).join('') : '<p class="homeMuted">No chats in this project yet.</p>'}
            </div>
          </section>`;
        }).join('')}
      </div>
    </div>`;

  $('#homeNewChat').onclick = () => newChat();
  $('#homeNewProject').onclick = newProject;
  $$('[data-chat]', box).forEach((b) => b.onclick = () => openChat(b.dataset.chat));
  $$('[data-chat-rename]', box).forEach((b) => b.onclick = () => renameChat(b.dataset.chatRename));
  $$('[data-chat-delete]', box).forEach((b) => b.onclick = () => deleteChat(b.dataset.chatDelete));
  $$('[data-project-rename]', box).forEach((b) => b.onclick = () => renameProject(b.dataset.projectRename));
  $$('[data-project-delete]', box).forEach((b) => b.onclick = () => deleteProject(b.dataset.projectDelete));
}

// Chat tab: Projects pane (populates projectsPane inside the Projects tab)
function renderProjectsTab() {
  const projBox = $('#chatProjects');
  const threadBox = $('#chatThreads');
  if (projBox) {
    projBox.innerHTML = S.projects.map((p) => {
      const count = S.chats.filter((c) => c.projectId === p.id).length;
      const active = p.id === S.projectId;
      return `<div class="projectCard" style="${active ? 'border-color:var(--gold-line)' : ''}">
        <div class="projectHead">
          <b>${esc(p.name)}</b><span class="projCount">${count}</span>
          ${p.id !== 'default' ? `<button class="miniIcon" data-proj-switch="${esc(p.id)}" title="Open project">▸</button>` : ''}
        </div>
      </div>`;
    }).join('') || '<div class="muted small" style="padding:10px">No projects yet</div>';
    projBox.querySelectorAll('[data-proj-switch]').forEach((el) => el.addEventListener('click', async () => {
      S.projectId = el.dataset.projSwitch; await loadChatStore(); renderProjectsTab();
    }));
  }
  if (threadBox) {
    const sorted = [...S.chats].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    threadBox.innerHTML = sorted.map((c) => {
      const active = c.id === S.activeChatId;
      return `<div class="chatRow">
        <button class="chatItem" data-chat="${esc(c.id)}" style="${active ? 'background:rgba(214,168,75,.1);border:1px solid var(--gold-line)' : ''}">
          <b>${esc(c.title)}</b>
          <small>${esc(fmtWhen(c.updatedAt))}</small>
        </button>
      </div>`;
    }).join('') || '<div class="muted small" style="padding:10px">No threads yet</div>';
    threadBox.querySelectorAll('[data-chat]').forEach((el) => el.addEventListener('click', async () => {
      const id = el.dataset.chat;
      await loadChatStore();
      const c = S.chats.find((x) => x.id === id);
      if (!c) return;
      S.activeChatId = c.id; S.projectId = c.projectId; S.view = 'thread'; S.messages = c.messages || [];
      renderMessages(); saveSession(); setChatTab('chat');
    }));
  }
}

/* ── chat ──────────────────────────────────────────────────── */
function renderMessages() {
  const box = $('#messages');
  // Hi Baby tab: simple welcome or messages only
  if (!S.activeChatId && !S.messages.length) {
    box.innerHTML = '<div class="empty threadEmpty"><div class="emptyMark">◈</div><h2>Hi baby 💛</h2><p>Start a conversation — projects, brain, and staff are in the tabs above.</p></div>';
    return;
  }
  if (!S.messages.length) {
    box.innerHTML = '<div class="empty threadEmpty"><div class="emptyMark">◈</div><p>New chat. Type below to start.</p></div>';
    return;
  }
  box.innerHTML = S.messages.map((m, i) => `
    <div class="msg ${m.role}" data-i="${i}">
      <div class="who">${m.role === 'user' ? 'you' : 'kizzy'}</div>
      <div class="body">${fmt(m.content)}${m.streaming ? '<span class="cursor"></span>' : ''}</div>
      <button class="speakBtn" id="speakBtn${i}" title="Read aloud" onclick="readMessage(${i})">▶</button>
      ${(m.tools || []).map((t) => `<div class="tool ${t.ok === false ? 'err' : ''}"><b>${esc(t.name)}</b>${t.args ? ' ' + esc(JSON.stringify(t.args).slice(0, 180)) : ''}${t.output ? '\n' + esc(String(t.output).slice(0, 700)) : ''}</div>`).join('')}
    </div>`).join('');
  box.scrollTop = box.scrollHeight;
  saveSession();
  persistActiveChat();
}

function updateLastMessage() {
  const box = $('#messages');
  const last = box.lastElementChild;
  const m = S.messages[S.messages.length - 1];
  if (!last || !m) return;
  last.querySelector('.body').innerHTML = fmt(m.content) + (m.streaming ? '<span class="cursor"></span>' : '');
  box.scrollTop = box.scrollHeight;
}

function autosize() {
  const t = $('#input');
  t.style.height = 'auto';
  t.style.height = Math.min(t.scrollHeight, 180) + 'px';
}

/* Creation bar: Chat / Image / Video. Image+Video render in place on Storyville
   and load into the center previewer; Chat keeps the normal LLM path. */
window.CREATE_KIND = 'chat';
window.REF_IMAGES = []; // array of {dataUrl, name, size, type}
function renderRefImages() {
  const grid = document.getElementById('refImagesGrid');
  if (!grid) return;
  grid.innerHTML = window.REF_IMAGES.map((r, i) => `
    <div class="refImg" data-i="${i}" draggable="true">
      <img src="${r.dataUrl}" alt="${r.name}" title="${r.name} (${Math.round(r.size/1024)} KB)" />
      <button class="refImgDel" title="Remove" data-i="${i}">✕</button>
      <span class="refImgIdx">${i+1}</span>
    </div>
  `).join('');
  if (!window.REF_IMAGES.length) {
    grid.innerHTML = '<div class="refImgEmpty">No reference images. Click to add up to 10.</div>';
  }
  // click to remove
  grid.querySelectorAll('.refImgDel').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    const i = Number(b.dataset.i);
    window.REF_IMAGES.splice(i, 1);
    renderRefImages();
  }));
  // drag to reorder
  let dragIdx = null;
  grid.querySelectorAll('.refImg').forEach((el) => {
    el.addEventListener('dragstart', (e) => { dragIdx = Number(el.dataset.i); e.dataTransfer.effectAllowed = 'move'; });
    el.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; });
    el.addEventListener('drop', (e) => {
      e.preventDefault();
      const dropIdx = Number(el.dataset.i);
      if (dragIdx !== null && dragIdx !== dropIdx) {
        const [moved] = window.REF_IMAGES.splice(dragIdx, 1);
        window.REF_IMAGES.splice(dropIdx, 0, moved);
        renderRefImages();
      }
      dragIdx = null;
    });
    el.addEventListener('dragend', () => { dragIdx = null; });
  });
}
function addRefImages(files) {
  for (const f of files) {
    if (window.REF_IMAGES.length >= 10) break;
    if (!f.type.startsWith('image/')) continue;
    const reader = new FileReader();
    reader.onload = () => {
      window.REF_IMAGES.push({ dataUrl: reader.result, name: f.name, size: f.size, type: f.type });
      renderRefImages();
    };
    reader.readAsDataURL(f);
  }
}
window.SCENE = { first: null, last: null };
function bindSceneSlots() {
  ['first', 'last'].forEach((which) => {
    const slot = document.getElementById(which === 'first' ? 'slotFirst' : 'slotLast');
    if (!slot || slot.dataset.bound) return;
    slot.dataset.bound = '1';
    const input = slot.querySelector('input[type=file]');
    const img = slot.querySelector('img');
    const label = slot.querySelector('span');
    input.addEventListener('change', () => {
      const f = input.files && input.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        window.SCENE[which] = reader.result;
        img.src = reader.result; img.style.display = 'block'; label.style.display = 'none';
      };
      reader.readAsDataURL(f);
    });
    slot.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      window.SCENE[which] = null; img.removeAttribute('src'); img.style.display = 'none'; label.style.display = '';
    });
  });
}
document.addEventListener('DOMContentLoaded', bindSceneSlots);
bindSceneSlots();
const REALISM = { 
  standard: { steps: 20, cfg: 6.5 }, 
  high: { steps: 30, cfg: 7 }, 
  max: { steps: 40, cfg: 7.5 },
  seedance: { steps: 50, cfg: 8, denoise: 0.6, scheduler: 'karras', sampler: 'euler_a' } // Seedance-tier: max steps, higher cfg, Karras scheduler
};
/* Per-model limits. Switching the model in the composer rewrites every control to these maximums. */
const DIFF_MODELS = {
  // Image models — available for text-to-image AND image-to-image
  'diffusion/juggernaut-xl-v10': { label: 'Juggernaut XL v10 (photoreal)', kind: 'image', maxW: 1024, maxH: 1024, maxSteps: 50, maxFps: 0,  maxFrames: 0,  maxSeconds: 0,   needs: 'base',    note: 'Photoreal people, skin, detail' },
  'diffusion/realistic-vision-xl': { label: 'Realistic Vision XL v5 (cinematic)', kind: 'image', maxW: 1024, maxH: 1024, maxSteps: 50, maxFps: 0,  maxFrames: 0,  maxSeconds: 0,   needs: 'base',    note: 'Cinematic realism, film look' },
  'diffusion/pony-v6':    { label: 'Pony Diffusion V6 XL (versatile)', kind: 'image', maxW: 1024, maxH: 1024, maxSteps: 50, maxFps: 0,  maxFrames: 0,  maxSeconds: 0,   needs: 'base',    note: 'Anime/semi-real, versatile' },
  'diffusion/dreamshaper-xl': { label: 'DreamShaper XL 1.0 (general)', kind: 'image', maxW: 1024, maxH: 1024, maxSteps: 50, maxFps: 0,  maxFrames: 0,  maxSeconds: 0,   needs: 'base',    note: 'General photorealism' },
  'diffusion/flux-dev':   { label: 'FLUX.1-dev (12B, highest detail)', kind: 'image', maxW: 1024, maxH: 1024, maxSteps: 50, maxFps: 0,  maxFrames: 0,  maxSeconds: 0,   needs: 'base',    note: 'Highest detail · needs 24GB+' },
  'diffusion/flux-schnell': { label: 'FLUX.1-schnell (4-step, fast)', kind: 'image', maxW: 1024, maxH: 1024, maxSteps: 50, maxFps: 0,  maxFrames: 0,  maxSeconds: 0,   needs: 'base',    note: '4-step fast · good quality' },
  'diffusion/animagine-xl': { label: 'Animagine XL 3.1 (anime HQ)', kind: 'image', maxW: 1024, maxH: 1024, maxSteps: 50, maxFps: 0,  maxFrames: 0,  maxSeconds: 0,   needs: 'base',    note: 'Anime, high quality' },
  // Uncensored set — Hugging Face, open weights, recent as of Nov 2026
  'diffusion/h3-image': { label: 'MiniMax H3 Image (33.1B DiT, photoreal) · image', kind: 'image', maxW: 1024, maxH: 1024, maxSteps: 6, maxFps: 0, maxFrames: 0, maxSeconds: 0, needs: 'base', note: 'MiniMax H3 Image — 16MP, text-to-image + image editing, lifelike realism.' },
  'diffusion/h3-image-heretic': { label: 'MiniMax H3 Image — Heretic decensored (NVFP4) · image', kind: 'image', maxW: 1024, maxH: 1024, maxSteps: 6, maxFps: 0, maxFrames: 0, maxSeconds: 0, needs: 'base', note: 'H3 Image with the Heretic project decensoring applied.' },
  'diffusion/sd15-uncensored-photoreal': { label: 'SD1.5 Uncensored Photoreal · image', kind: 'image', maxW: 1024, maxH: 1024, maxSteps: 50, maxFps: 0, maxFrames: 0, maxSeconds: 0, needs: 'base', note: 'Permanently abliterated — clean photoreal outputs.' },
  'diffusion/flux-uncensored-v2': { label: 'Flux Uncensored V2 (image-to-image) · image', kind: 'image', maxW: 1024, maxH: 1024, maxSteps: 50, maxFps: 0, maxFrames: 0, maxSeconds: 0, needs: 'base', note: 'Flux-based uncensored image-to-image, V2.' },
  'diffusion/flux-lustly-nsfw': { label: 'Flux Lustly.ai Uncensored NSFW v1 · image', kind: 'image', maxW: 1024, maxH: 1024, maxSteps: 50, maxFps: 0, maxFrames: 0, maxSeconds: 0, needs: 'base', note: 'Flux NSFW text-to-image, uncensored.' },
  'diffusion/qwen-image-2.1-uncensored': { label: 'Qwen Image 2.1 Uncensored · image', kind: 'image', maxW: 1024, maxH: 1024, maxSteps: 50, maxFps: 0, maxFrames: 0, maxSeconds: 0, needs: 'base', note: 'Qwen Image 2.1 uncensored, no built-in safety checker.' },
  'diffusion/flux3-image-klein-uncensored': { label: 'FLUX 3 Image Klein Uncensored · image', kind: 'image', maxW: 1024, maxH: 1024, maxSteps: 50, maxFps: 0, maxFrames: 0, maxSeconds: 0, needs: 'base', note: 'FLUX 3 Image Klein, refusal direction projected out (GGUF/vLLM).' },
  // Video models — text-to-video AND image-to-video (first/last frame)
  'diffusion/svd':   { label: 'SVD (video, true motion)', kind: 'video', maxW: 1024, maxH: 576, maxSteps: 50, maxFps: 8, maxFrames: 25, maxSeconds: 300, needs: 'weights', note: 'Native 25-frame motion · 8 fps' },
  'diffusion/ltx-video': { label: 'LTX Video (real-time, 24fps)', kind: 'video', maxW: 1024, maxH: 576, maxSteps: 50, maxFps: 24, maxFrames: 25, maxSeconds: 300, needs: 'weights', note: 'Real-time 24 fps · true motion' },
  'diffusion/wan2.1': { label: 'Wan 2.1 (video, 480p/720p)', kind: 'video', maxW: 1024, maxH: 768, maxSteps: 50, maxFps: 16, maxFrames: 25, maxSeconds: 300, needs: 'weights', note: 'Strong motion · 480p/720p' },
  'diffusion/ltx-video-uncensored': { label: 'LTX Video 2.3 Uncensored (FP8 turbo) · video', kind: 'video', maxW: 1024, maxH: 576, maxSteps: 50, maxFps: 24, maxFrames: 25, maxSeconds: 300, needs: 'weights', note: 'Uncensored LTX 2.3 Turbo, FP8, 4-step, fast.' },
  'diffusion/ltx-video-2.5-uncensored': { label: 'LTX Video 2.5 Uncensored Turbo v1.1 · video', kind: 'video', maxW: 1024, maxH: 576, maxSteps: 50, maxFps: 24, maxFrames: 25, maxSeconds: 300, needs: 'weights', note: 'LTX Video 2.5 Uncensored Turbo v1.1, FP8, Gemma4 12B text encoder.' },
};
window.DIFF_CAPS = { images: true, video: false };
async function loadDiffCaps() {
  try {
    const c = await (await fetch('/api/diffusion/capabilities')).json();
    window.DIFF_CAPS = { images: !!c.images, video: !!c.video };
  } catch {}
  populateModelSelect(window.CREATE_KIND === 'chat' ? 'image' : (window.CREATE_KIND || 'image'));
}
function modelAvailable(id) {
  const m = DIFF_MODELS[id];
  if (!m) return false;
  if (m.needs === 'weights') return !!window.DIFF_CAPS.video;
  return m.kind === 'image' ? !!window.DIFF_CAPS.images : !!window.DIFF_CAPS.images;
}
function populateModelSelect(kind) {
  const sel = document.getElementById('cModel');
  if (!sel) return;
  const keep = sel.value;
  const ids = Object.keys(DIFF_MODELS).filter((id) => DIFF_MODELS[id].kind === kind);
  sel.innerHTML = ids.map((id) => `<option value="${id}" ${modelAvailable(id) ? '' : 'disabled'}>${DIFF_MODELS[id].label}${modelAvailable(id) ? '' : ' — unavailable'}</option>`).join('');
  sel.value = ids.includes(keep) && modelAvailable(keep) ? keep : (ids.find((id) => modelAvailable(id)) || ids[0]);
  applyModelCaps(sel.value);
}
/* Rewrites the composer's limits to the chosen model's maximums. */
function applyModelCaps(id) {
  const m = DIFF_MODELS[id];
  if (!m) return;
  window.DIFF_MODEL = id;
  REALISM.max = { steps: m.maxSteps, cfg: 7.5 };
  const qSel = document.getElementById('cQuality');
  if (qSel) {
    const maxOpt = qSel.querySelector('option[value=max]');
    if (maxOpt) maxOpt.textContent = `Max realism · ${m.maxSteps}`;
  const seedanceOpt = qSel.querySelector('option[value=seedance]');
  if (seedanceOpt) seedanceOpt.textContent = `Seedance · ${Math.min(50, m.maxSteps)} steps`;
  }
  const rSel = document.getElementById('cRatio');
  if (rSel) {
    [...rSel.options].forEach((o) => { const [w, h] = o.value.split('x').map(Number); o.hidden = w > m.maxW || h > m.maxH; });
    if (rSel.selectedOptions[0]?.hidden) rSel.value = '1024x1024';
  }
  const fSel = document.getElementById('cFps');
  if (fSel && m.maxFps) {
    [...fSel.options].forEach((o) => { o.hidden = Number(o.value) > m.maxFps; });
    if (Number(fSel.value) > m.maxFps) fSel.value = '6';
  }
  if (m.maxFrames) VIDEO_MAX_FRAMES = m.maxFrames;
  const dur = document.getElementById('cDur');
  if (dur && m.maxSeconds) { dur.max = m.maxSeconds; if (Number(dur.value) > m.maxSeconds) dur.value = 10; }
  const caps = document.getElementById('modelCaps');
  if (caps) caps.textContent = m.note;
  updateLenLabel();
  syncLenChips();
}
document.getElementById('cModel')?.addEventListener('change', (e) => applyModelCaps(e.target.value));
/* Composer options: one handle hides everything under the input box (keywords, Show Me,
   Ref Images, mode/expert/model row, speak/tokens row). Remembered across reloads. */
function applyComposerHandle() {
  const c = document.querySelector('.composer');
  const h = document.getElementById('composerHandle');
  if (!c || !h) return;
  const hidden = localStorage.getItem('kizzy.composerToolsHidden') === '1';
  c.classList.toggle('tools-hidden', hidden);
  h.querySelector('.composerHandleArrow').textContent = hidden ? '▸' : '▾';
  h.querySelector('.composerHandleLabel').textContent = hidden ? 'Composer options (hidden)' : 'Composer options';
}
document.getElementById('composerHandle')?.addEventListener('click', () => {
  const hidden = localStorage.getItem('kizzy.composerToolsHidden') === '1';
  localStorage.setItem('kizzy.composerToolsHidden', hidden ? '0' : '1');
  applyComposerHandle();
});
applyComposerHandle();
/* Per-section fold arrows: mode/expert/model row and speak/tokens row fold independently. */
function applyFolds() {
  const c = document.querySelector('.composer');
  if (!c) return;
  // Default: mode row and speak row start folded so the chat has room; null = folded.
  const isFolded = (k) => { const v = localStorage.getItem('kizzy.fold.' + k); return v === null ? true : v === '1'; };
  c.classList.toggle('fold-top', isFolded('top'));
  c.classList.toggle('fold-meta', isFolded('meta'));
  c.classList.toggle('fold-settings', isFolded('settings'));
}
document.querySelectorAll('.secArrow[data-fold]').forEach((b) => b.addEventListener('click', (e) => {
  e.preventDefault(); e.stopPropagation();
  const k = 'kizzy.fold.' + b.dataset.fold;
  const folded = localStorage.getItem(k) === null ? true : localStorage.getItem(k) === '1';
  localStorage.setItem(k, folded ? '0' : '1');
  applyFolds();
}));
applyFolds();
let VIDEO_MAX_FRAMES = 25; // Engine frame cap; applyModelCaps() overrides per model
function setCreateKind(kind) {
  window.CREATE_KIND = kind;
  document.querySelectorAll('.ckind').forEach((b) => b.classList.toggle('on', b.dataset.create === kind));
  const hint = document.getElementById('createHint');
  if (hint) hint.textContent = kind === 'chat' ? '' : (kind === 'video' ? 'Renders with Wan 2.2 on your Hugging Face GPU · silent · up to 30 s' : 'Images need Storyville (Kaggle), which is off');
  const vw = document.getElementById('cVidWrap'); if (vw) vw.style.display = kind === 'video' ? 'inline-flex' : 'none';
  const sc = document.querySelector('.sceneSlots'); if (sc) sc.style.display = kind === 'video' ? 'inline-flex' : 'none';
  if (kind !== 'chat') populateModelSelect(kind);
  if (kind !== 'chat') { localStorage.setItem('kizzy.fold.settings', '0'); applyFolds(); }
  updateLenLabel();

  const input = document.getElementById('input');
  if (input) input.placeholder = kind === 'chat'
    ? 'Message Kizzy… (⏎ send · ⇧⏎ newline · ⌘U upload)'
    : `Describe the ${kind} — Send renders it in the previewer (⏎)`;
}
document.querySelectorAll('.ckind').forEach((b) => b.addEventListener('click', () => setCreateKind(b.dataset.create)));
document.getElementById('refImagesFile')?.addEventListener('change', (e) => { addRefImages(e.target.files); e.target.value = ''; });
document.getElementById('refImagesFileLabel')?.addEventListener('dragover', (e) => { e.preventDefault(); e.currentTarget.classList.add('drag'); });
document.getElementById('refImagesFileLabel')?.addEventListener('dragleave', (e) => { e.currentTarget.classList.remove('drag'); });
document.getElementById('refImagesFileLabel')?.addEventListener('drop', (e) => { e.preventDefault(); e.currentTarget.classList.remove('drag'); addRefImages(e.dataTransfer.files); });
document.getElementById('showMeBtnVC')?.addEventListener('click', async () => {
  const prompt = (document.getElementById('showMePromptVC')?.value || '').trim();
  if (!prompt) { document.getElementById('showMeStatusVC').textContent = 'Enter a prompt first'; return; }
  const status = document.getElementById('showMeStatusVC');
  status.textContent = 'Generating on Storyville…';
  try {
    const r = await api('/api/diffusion/generate', { method: 'POST', body: { prompt, width: 512, height: 512, steps: 20, cfg: 7 } });
    if (r?.ok && r.url) {
      status.textContent = '✅ Ready';
      const g = document.getElementById('showMeGalleryVC');
      g.innerHTML = `<img src="${r.url}" alt="creation" style="max-width:100%;border-radius:8px" />`;
      if (typeof window.showMeAutoLoad === 'function') window.showMeAutoLoad(r.url);
    } else {
      status.textContent = '⚠ ' + (r?.error || 'failed');
    }
  } catch (e) { status.textContent = 'Error: ' + e.message; }
});

document.getElementById('showMeClear')?.addEventListener('click', () => {
  document.getElementById('showMeUrl').value = '';
  document.getElementById('showMePrompt').value = '';
  document.getElementById('showMePreview').innerHTML = '';
  window.SHOWME_FILE = null;
});
document.getElementById('showMeFile')?.addEventListener('change', (e) => {
  const f = e.target.files?.[0];
  if (!f) return;
  window.SHOWME_FILE = f;
  const preview = document.getElementById('showMePreview');
  preview.innerHTML = '';
  if (f.type.startsWith('image/')) {
    const img = document.createElement('img');
    img.src = URL.createObjectURL(f);
    preview.appendChild(img);
  } else if (f.type.startsWith('video/')) {
    const vid = document.createElement('video');
    vid.src = URL.createObjectURL(f);
    vid.controls = true;
    preview.appendChild(vid);
  }
  e.target.value = '';
});
document.getElementById('showMeUrl')?.addEventListener('input', (e) => {
  const url = e.target.value.trim();
  const preview = document.getElementById('showMePreview');
  if (url) {
    const isVideo = /\.(mp4|webm|mov|avi)$/i.test(url);
    preview.innerHTML = isVideo
      ? `<video src="${url}" controls style="max-width:120px;max-height:120px"></video>`
      : `<img src="${url}" style="max-width:120px;max-height:120px">`;
    window.SHOWME_FILE = null;
  } else {
    preview.innerHTML = '';
  }
});

function updateLenLabel() {
  const sec = Number(document.getElementById('cDur')?.value || 10);
  const fps = Number(document.getElementById('cFps')?.value || 6);
  const frames = Math.round(sec * fps);
  const lab = document.getElementById('cDurLabel');
  if (!lab) return;
  const t = sec >= 60 ? `${Math.floor(sec / 60)}m ${String(sec % 60).padStart(2, '0')}s` : `${sec}s`;
  const eng = document.getElementById('cEngine')?.value;
  if (eng) { // Kizzy Vanity: 5 s shots
    const shots = Math.ceil(sec / 5);
    const cut = document.getElementById('cFilmMode')?.value === 'cut';
    const mins = eng === 'flagship' ? (cut ? 7 : shots * 6.5) : shots;
    lab.textContent = `${t} · ${shots} shot${shots > 1 ? 's' : ''} · ~${Math.round(mins)} min${eng === 'flagship' ? ` · ≈ $${(shots * 0.5).toFixed(2)}` : ' · free'}`;
    return;
  }
  const est = Math.round((frames * 6 / 3600) * 100) / 100; // hours @ ~6 s/frame
  lab.textContent = `${t} · ${frames} fr · ~${est} h`;
}
document.getElementById('cDur')?.addEventListener('input', updateLenLabel);
document.getElementById('cEngine')?.addEventListener('change', updateLenLabel);
document.getElementById('cFilmMode')?.addEventListener('change', updateLenLabel);
function syncLenChips() {
  const sec = Number(document.getElementById('cDur')?.value || 10);
  document.querySelectorAll('.lenChip').forEach((b) => b.classList.toggle('on', Number(b.dataset.sec) === sec));
}
document.querySelectorAll('.lenChip').forEach((b) => b.addEventListener('click', () => {
  const d = document.getElementById('cDur'); if (!d) return;
  d.value = b.dataset.sec; d.dispatchEvent(new Event('input'));
  syncLenChips();
}));
document.getElementById('cDur')?.addEventListener('input', syncLenChips);
document.getElementById('cFps')?.addEventListener('change', updateLenLabel);

async function createFromComposer(text, kind) {
  const input = $('#input');
  input.value = ''; autosize();
  if (!S.activeChatId) await newChat(S.projectId || 'default');
  S.view = 'thread';
  window.stage?.work();
  S.messages.push({ role: 'user', content: `${kind === 'video' ? '🎬' : '🖼'} ${text}` });
  S.messages.push({ role: 'assistant', content: `Rendering ${kind} on Storyville…`, streaming: true, tools: [] });
  renderMessages();
  S.streaming = true;
  $('#sendBtn').disabled = true;
  const [rw, rh] = ($('#cRatio')?.value || '1024x1024').split('x').map(Number);
  const qualityKey = $('#cQuality')?.value || 'high';
  const real = REALISM[qualityKey] || REALISM.high;
  const modelId = window.DIFF_MODEL || 'diffusion/juggernaut-xl-v10';
  const kwPos = (document.getElementById('kwPos')?.value || '').trim();
  const refCount = window.REF_IMAGES.length;
  const kwNeg = (document.getElementById('kwNeg')?.value || '').trim();
  const prompt = kwPos ? `${text}, ${kwPos}` : text;
  const negative = kwNeg || undefined;
  const msg = S.messages[S.messages.length - 1];
  try {
    let r;
    if (kind === 'video') {
      // Clip length = fps × seconds, capped at the engine's frame limit.
      const fps = Number($('#cFps')?.value || 6);
      const seconds = Number($('#cDur')?.value || 10);
      const hasScenes = !!(window.SCENE.first || window.SCENE.last);
      const engine = $('#cEngine')?.value || 'lite';
      const flagship = engine === 'flagship';
      if (engine === 'standard' && window.REF_IMAGES.length && !hasScenes && seconds <= 5) {
        // Kizzy Vanity: one 5 s shot. FLAGSHIP = Kandinsky 6 Pro 1080p + audio; off = Wan 2.2 Standard (needs a reference).
        msg.content = '● Standard render on ZeroGPU (~40 s)…';
        updateLastMessage();
        r = await api('/api/diffusion/video', { method: 'POST', body: {
          prompt, negative, engine, width: rw, height: rh, frames: 120, fps: 24,
          refImages: window.REF_IMAGES.map(r => r.dataUrl), firstImage: window.SCENE.first || undefined,
        }});
      } else if (!$('#cEngine') && seconds <= VIDEO_MAX_FRAMES / fps && !hasScenes) {
        // Single-shot clip (within the engine frame cap)
        const frames = Math.round(seconds * fps);
        const vidBody = { prompt, negative, flagship, width: Math.min(rw, 1024), height: Math.min(rh, 768), frames, fps, steps: real.steps, cfg: real.cfg, refImages: window.REF_IMAGES.map(r=>r.dataUrl) };
  if (qualityKey === 'seedance') { vidBody.sampler = real.sampler; vidBody.scheduler = real.scheduler; vidBody.denoise = real.denoise; }
  r = await api('/api/diffusion/video', { method: 'POST', body: vidBody });
      } else {
        // Long clip: background job, rendered as parts; previewer loads each part as it lands
        // Beryl: flagship/standard + chain (continuous) or cut (parallel shots from one reference). Blank-line paragraphs = one shot each.
        const longBody = { prompt, negative, seconds, engine, shots: seconds <= 5 ? [prompt] : undefined, mode: $('#cFilmMode')?.value || 'chain', refImages: window.REF_IMAGES.map(r=>r.dataUrl), fps, width: Math.min(rw, 768), height: Math.min(rh, 768), steps: real.steps, cfg: real.cfg };
  if (qualityKey === 'seedance') { longBody.sampler = real.sampler; longBody.scheduler = real.scheduler; longBody.denoise = real.denoise; }
  const started = await api('/api/diffusion/long', { method: 'POST', body: longBody });
        if (!started?.ok) throw new Error(started?.error || 'could not start long render');
        msg.content = `🎬 ${seconds}s clip started — ${started.segments} part(s), est. ~${started.estimateHours} h ${started.where || 'on Storyville'}. Parts appear in the previewer as they finish.`;
        updateLastMessage();
        let shown = 0;
        for (;;) {
          await new Promise((res) => setTimeout(res, 15000));
          const j = await api(`/api/diffusion/long/${started.job}`);
          if (!j?.ok) throw new Error('lost track of the long render');
          while (shown < j.segments.length) {
            const seg = j.segments[shown++];
            if (typeof window.showMeAutoLoad === 'function') window.showMeAutoLoad(seg.url);
          }
          msg.content = `🎬 ${seconds}s clip — ${j.done}/${j.total} frames · ${shown}/${j.segmentsTotal} parts ready`;
          updateLastMessage();
          if (j.status === 'error') throw new Error(j.error);
          if (j.status === 'done') {
            if (j.stitched?.url && typeof window.showMeAutoLoad === 'function') window.showMeAutoLoad(j.stitched.url);
            r = { ok: true, url: j.stitched?.url || j.segments[0]?.url };
            msg.content = `✅ ${seconds}s clip done — ${j.segmentsTotal} part(s)${j.stitched ? ' stitched into one MP4' : ''}. Loaded in the previewer.`;
            break;
          }
        }
      }
    } else {
      const imgBody = { prompt, negative, width: rw, height: rh, steps: real.steps, cfg: real.cfg, refImages: window.REF_IMAGES.map(r=>r.dataUrl) };
  if (qualityKey === 'seedance') { imgBody.sampler = real.sampler; imgBody.scheduler = real.scheduler; imgBody.denoise = real.denoise; }
  r = await api('/api/diffusion/generate', { method: 'POST', body: imgBody });
    }
    if (r?.ok && (r.url)) {
      msg.content = `✅ ${kind === 'video' ? 'Clip' : 'Image'} ready — loaded in the previewer.`;
      if (typeof window.showMeAutoLoad === 'function') window.showMeAutoLoad(r.url);
      if (typeof loadShowMeOutputs === 'function') loadShowMeOutputs();
    } else {
      msg.content = '⚠ ' + (r?.error || 'render failed');
    }
  } catch (e) {
    msg.content = '⚠ ' + e.message;
  } finally {
    msg.streaming = false;
    S.streaming = false;
    $('#sendBtn').disabled = false;
    updateLastMessage();
    saveSession();
    persistActiveChat();
  }
}

async function send() {
  const input = $('#input');
  const text = input.value.trim();
  if (!text || S.streaming) return;
  if (window.CREATE_KIND && window.CREATE_KIND !== 'chat') return createFromComposer(text, window.CREATE_KIND);
  // capture into prompt history (dedup consecutive)
  if (!promptHistory.length || promptHistory[promptHistory.length - 1] !== text) {
    promptHistory.push(text);
    if (promptHistory.length > 50) promptHistory = promptHistory.slice(-50);
  }
  promptHistoryIndex = -1;
  promptHistoryDraft = '';
  input.value = ''; autosize();
  const files = S.attachments.map((a) => ({ name: a.name, type: a.type, size: a.size, isText: a.isText, data: a.data }));
  S.attachments = [];
  renderAttachments();

  /* "hi bebe" / "bye bebe" typed on their own make or destroy her server instead of going to a model. */
  if (window.kizzyBebe?.(text)) { const box = $('#input'); if (box) box.value = ''; return; }

  if (!S.activeChatId) await newChat(S.projectId || 'default');
  const active = S.chats.find((c) => c.id === S.activeChatId);
  if (active && active.title === 'New chat') active.title = localTitle(text);
  S.view = 'thread';
  S.projectId = active?.projectId || S.projectId;

  /* Each turn remembers its mode, so words said in TJ mode never travel with a Task request to a hosted model. */
  const lane = S.expert;
  S.messages.push({ role: 'user', content: text, lane });
  S.messages.push({ role: 'assistant', content: '', streaming: true, tools: [], lane });
  renderMessages();
  S.streaming = true;
  $('#sendBtn').disabled = true;
  S.abortCtrl = new AbortController();

  const history = S.messages
    .filter((m) => lane === 'tj' || (lane === 'task' ? m.lane === 'task' : m.lane !== 'tj'))
    .filter((m) => m.content && !m.streaming)
    .slice(-12)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 6000) }));

  /* Task mode is Kizzy the builder, even from the chat box: it goes to the agent, which hands it to Kizzy Lead. */
  const agentic = S.expert === 'task' || (S.mode !== 'chat' && S.expert !== 'tj'); // TJ always talks, never runs tools
  const endpoint = agentic ? '/api/agent' : '/api/chat';
  const payload = {
    messages: history,
    files,
    expert: S.expert,
    model: (S.selectedModel && S.selectedModel !== 'local/default') ? S.selectedModel : (S.settings?.model || undefined),
    temperature: S.settings?.temperature,
    projectId: S.projectId || 'default',
    chatId: S.activeChatId,
  };

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: S.abortCtrl?.signal,
    });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);

    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    const cur = () => S.messages[S.messages.length - 1];

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const chunks = agentic ? buf.split('\n') : buf.split('\n\n');
      buf = chunks.pop() || '';
      for (const raw of chunks) {
        const line = raw.trim();
        if (!line) continue;
        let obj;
        try {
          obj = JSON.parse(agentic ? line : line.replace(/^data:\s*/, ''));
        } catch { continue; }

        if (obj.type === 'delta' && obj.text) {
          cur().content += obj.text;
          updateLastMessage();
          if (lane === 'tj' && $('#autoSpeak').checked) speakSentences(cur(), false);
        } else if (obj.type === 'tool') {
          if (/write|edit|patch|create|scaffold|serve|preview|build|run/i.test(String(obj.name || obj.tool || ''))) window.stage?.work();
          cur().tools.push({ name: obj.name, args: obj.args });
          updateLastMessage();
          // Build trace: show the step
          const toolName = String(obj.name || obj.tool || '');
          const isWrite = /write|create|scaffold/i.test(toolName);
          const isEdit = /edit|patch/i.test(toolName);
          const isRun = /run|serve|build/i.test(toolName);
          addBuildStep(toolName, isWrite ? 'write' : isEdit ? 'edit' : isRun ? 'run' : '', obj.args ? JSON.stringify(obj.args).slice(0, 100) : '');
          // Build files: track writes/edits
          if ((isWrite || isEdit) && obj.args?.path) addBuildFile(obj.args.path, isWrite ? 'write' : 'edit');
        } else if (obj.type === 'tool_result') {
          const t = cur().tools[cur().tools.length - 1];
          if (t) { t.ok = obj.ok; t.output = typeof obj.output === 'string' ? obj.output : JSON.stringify(obj.output); }
          updateLastMessage();
          // Build trace: show result
          if (obj.ok === false) addBuildStep('error', 'error', String(obj.output || '').slice(0, 150));
        } else if (obj.type === 'usage') {
          S.tokens += obj.usage.total_tokens || 0;
          $('#tokens').textContent = `${S.tokens} tok`;
        } else if (obj.type === 'error') {
          cur().content += (cur().content ? '\n\n' : '') + `⚠ ${obj.message}`;
          updateLastMessage();
        } else if (obj.type === 'media' && obj.url) {
          // Chat render → center preview (Directors View pane 1)
          if (typeof window.showMeAutoLoad === 'function') window.showMeAutoLoad(obj.url);
          if (typeof loadShowMeOutputs === 'function') loadShowMeOutputs();
        }
      }
    }
  } catch (e) {
    const cur = S.messages[S.messages.length - 1];
    cur.content += (cur.content ? '\n\n' : '') + `⚠ ${e.message}\n\nIs the engine running?  local-ai run --address 127.0.0.1:8080`;
    toast('Engine error: ' + e.message, 'err');
  } finally {
    const cur = S.messages[S.messages.length - 1];
    cur.streaming = false;
    S.streaming = false;
    $('#sendBtn').disabled = false;
    updateLastMessage();
    if ($('#autoSpeak').checked && cur.content) { if (lane === 'tj') speakSentences(cur, true); else speak(stripForSpeech(cur.content)); }
    refreshBrowserShotIfActive();
    saveSession();
    persistActiveChat();
  }
}

/* ── attachments ───────────────────────────────────────────────── */
function renderAttachments() {
  const box = $('#attachments');
  if (!S.attachments.length) {
    box.innerHTML = '';
    return;
  }
  box.innerHTML = S.attachments.map((a, i) => {
    if (a.isImage && a.previewUrl) {
      return `<div class="attachment att-image">
        <img src="${a.previewUrl}" alt="${esc(a.name)}" class="attThumb" title="${esc(a.name)}" />
        <button class="attRemove" onclick="removeAttachment(${i})" title="Remove image">✕</button>
      </div>`;
    }
    return `<div class="attachment">
      <span class="attName">📎 ${esc(a.name)}</span>
      <button class="attRemove" onclick="removeAttachment(${i})">✕</button>
    </div>`;
  }).join('');
}

function removeAttachment(i) {
  const a = S.attachments[i];
  if (a && a.previewUrl) { try { URL.revokeObjectURL(a.previewUrl); } catch {} }
  S.attachments.splice(i, 1);
  renderAttachments();
}

async function handleFileSelect(e) {
  const files = Array.from(e.target.files || []);
  if (!files.length) return;
  // Each selected image appears as its own preview in the composer (one at a time),
  // and all attached images are sent together so Kizzy can see them all.
  for (const f of files) {
    if (f.size > 12 * 1024 * 1024) {
      toast(`File too large: ${f.name} (max 12 MB)`, 'err');
      continue;
    }
    const ab = await f.arrayBuffer();
    const bytes = new Uint8Array(ab);
    const isImage = /^image\//i.test(f.type || '') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(f.name || '');
    let data = '';
    const isText = /text\/*|json|javascript|html|css|py|md|sh|yaml|yml/.test(f.type) || /\.(txt|json|js|html|css|py|md|sh|yaml|yml|cpp|h|rs|go|java|ts)$/i.test(f.name);
    if (isText) {
      const dec = new TextDecoder();
      data = dec.decode(bytes);
    } else {
      // Safe base64 for large binaries (avoid String.fromCharCode stack overflow)
      let bin = '';
      const chunk = 8192;
      for (let i = 0; i < bytes.length; i += chunk) {
        bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
      }
      data = btoa(bin);
    }
    // Build a local preview URL for images
    let previewUrl = '';
    if (isImage) {
      const blob = new Blob([bytes], { type: f.type || 'image/jpeg' });
      previewUrl = URL.createObjectURL(blob);
    }
    S.attachments.push({ name: f.name, type: f.type, data, isText, isImage, previewUrl, size: f.size });
  }
  e.target.value = '';
  renderAttachments();
}

/* ── read aloud ────────────────────────────────────────────────── */
let readingAudio = null;

function readToast(show, text) {
  const el = $('#readToast');
  if (!el) return;
  if (show) {
    $('#readLabelToast').textContent = text;
    el.classList.add('show');
  } else {
    el.classList.remove('show');
  }
}

async function readMessage(i) {
  const m = S.messages[i];
  if (!m || !m.content) return;
  stopReading();
  S.reading = i;
  updateSpeakBtns();
  const btn = $('#speakBtn' + i);
  if (btn) btn.classList.add('speaking');
  readToast(true, `Reading: ${m.role === 'user' ? 'you' : 'kizzy'}`);
  try {
    await speak(stripForSpeech(m.content));
  } catch (e) {
    toast('Read aloud failed: ' + e.message, 'err');
  } finally {
    stopReading();
  }
}

async function readLastMessage() {
  if (!S.messages.length) return toast('Nothing to read yet.', '');
  stopReading();
  S.reading = S.messages.length - 1;
  updateSpeakBtns();
  const btn = $('#speakBtn' + S.reading);
  if (btn) btn.classList.add('speaking');
  readToast(true, `Reading last message`);
  try {
    await speak(stripForSpeech(S.messages[S.reading].content));
  } catch (e) {
    toast('Read aloud failed: ' + e.message, 'err');
  } finally {
    stopReading();
  }
}

function stopReading() {
  S.reading = null;
  updateSpeakBtns();
  if (readingAudio) { try { readingAudio.pause(); } catch {}; readingAudio = null; }
  readToast(false, '');
}

function updateSpeakBtns() {
  S.messages.forEach((_, i) => {
    const btn = $('#speakBtn' + i);
    if (btn) {
      btn.classList.toggle('speaking', S.reading === i);
      btn.textContent = S.reading === i ? '⏹' : '▶';
    }
  });
}

/* ── mic: press-to-talk / read-aloud toggle ────────────────────── */
let micHeld = false;
async function micPressed() {
  micHeld = true;
  $('#micBtn').classList.add('rec');
  if (!S.rec) return toast('Speech recognition unavailable in this browser', 'err');
  try { S.rec.start(); S.listening = true; } catch {}
}

async function micReleased() {
  micHeld = false;
  $('#micBtn').classList.remove('rec');
  if (S.listening) { S.rec.stop(); return; }
  /* short click = read aloud last message */
  await readLastMessage();
}

/* ── git status ────────────────────────────────────────────────── */
async function pollGitStatus() {
  try {
    const res = await fetch('/api/git/status');
    if (!res.ok) return;
    const d = await res.json();
    S.gitStatus = d;
    $('#gitText').textContent = `git · ${d.branch || '?'}`;
    $('#gitPill').textContent = d.clean ? 'clean' : `${d.changed || 0} changed`;
    $('#gitPill').className = 'gitPill ' + (d.clean ? '' : 'dirty');
    const cgp = $('#composerGitPill');
    if (cgp) {
      cgp.textContent = d.clean ? 'clean' : `${d.changed || 0}Δ`;
      cgp.className = 'gitPill ' + (d.clean ? '' : 'dirty');
    }
  } catch {}
}

async function openGitPanel() {
  const modal = $('#gitModal');
  if (!modal) return;
  modal.classList.add('show');
  const st = $('#gitStatusBody'), rb = $('#gitReposBody'), pb = $('#gitProjectsBody');
  if (st) st.innerHTML = '<div class="muted small">Loading git…</div>';
  if (rb) rb.innerHTML = '<div class="muted small">Loading repos…</div>';
  if (pb) pb.innerHTML = (S.projects || []).map((p) => `<div class="gitRepo" data-gitproj="${esc(p.id)}"><span>📁</span><span>${esc(p.name)}</span></div>`).join('') || '<div class="muted small">No projects yet — create one in the Projects tab.</div>';

  try {
    const d = await api('/api/git/status');
    if (st && d) {
      st.innerHTML = `<div><b>branch</b> ${esc(d.branch || '?')} · ${d.clean ? 'clean' : (d.changed + ' changed')}${d.ahead ? ` · ↑${d.ahead}` : ''}${d.behind ? ` · ↓${d.behind}` : ''}</div>` +
        (d.modified && d.modified.length ? `<div class="muted small" style="margin-top:4px">${d.modified.slice(0, 30).map((f) => esc(f)).join('<br>')}</div>` : '');
    }
  } catch (e) {
    if (st) st.innerHTML = `<div class="muted small">git status failed: ${esc(e.message)}</div>`;
  }

  try {
    const r = await api('/api/github/repos');
    if (rb) {
      rb.innerHTML = r.ok
        ? ((r.repos || []).map((rp) => `<div class="gitRepo"><a href="${esc(rp.html_url)}" target="_blank" rel="noopener">${esc(rp.name)}</a><span class="gitPill">${rp.private ? 'private' : 'public'}</span></div>`).join('') || '<div class="muted small">No repos</div>')
        : `<div class="muted small">${esc(r.error || 'GitHub not configured')}</div>`;
    }
  } catch (e) {
    if (rb) rb.innerHTML = `<div class="muted small">repos failed: ${esc(e.message)}</div>`;
  }
}

async function loadExperts() {
  try {
    const res = await fetch('/api/experts');
    if (!res.ok) return;
    const d = await res.json();
    S.experts = d.experts || [];
    S.expert = d.current || 'kizzy';
    renderExperts();
  } catch {}
}

function renderExperts() {
  const opts = (S.experts || []).map((e) =>
    `<option value="${e.id}" ${e.id === S.expert ? 'selected' : ''}>${e.label}</option>`
  ).join('');
  const sel = $('#expertSelect');
  if (sel) sel.innerHTML = opts;
  const csel = $('#composerExpertSelect');
  if (csel) csel.innerHTML = opts;
}

async function loadSkills() {
  try {
    const res = await fetch('/api/skills');
    if (!res.ok) return;
    const d = await res.json();
    S.skills = d.skills || [];
  } catch {}
}

async function loadModelCatalog() {
  try {
    const res = await fetch('/api/models/catalog');
    if (!res.ok) return;
    const d = await res.json();
    S.modelCatalog = d.models || [];
    S.modelGroups = d.groups || [];
    renderModelSelect();
    refreshKagglePower();
  } catch {}
}

function currentModelLabel() {
  const m = (S.modelCatalog || []).find((x) => x.id === S.selectedModel);
  return m ? (m.label + (m.heavy ? ' ⚡' : '')) : (S.selectedModel || 'Local · default');
}

function renderModelSelect() {
  const opts = !S.modelCatalog.length
    ? `<option value="local/default">Local · default</option>`
    : S.modelCatalog.map((m) =>
        `<option value="${esc(m.id)}" ${m.id === S.selectedModel ? 'selected' : ''}>${esc(m.label)}${m.heavy ? ' ⚡' : ''}</option>`
      ).join('');
  const sel = $('#modelSelect');
  if (sel) sel.innerHTML = opts;
  // grouped, collapsible menu in the composer
  renderModelMenu();
  const btn = $('#composerModelBtn');
  if (btn) btn.textContent = currentModelLabel() + ' ▾';
}

function renderModelMenu() {
  const menu = $('#modelMenu');
  if (!menu) return;
  const groups = S.modelGroups || [];
  const catalog = S.modelCatalog || [];
  let html = '';
  for (const g of groups) {
    const models = catalog.filter((m) => m.group === g.id);
    if (g.keyOnly) { // a key row with no models (ngrok tunnel)
      html += `<div class="modelGroup"><button class="modelGroupHead" data-group="${esc(g.id)}">
        <span class="chev">◆</span><span>${esc(g.label)}</span>
        <span class="modelKeyBtn" data-key="${esc(g.provider)}" title="Paste / update this key">key</span>
      </button></div>`;
      continue;
    }
    if (!models.length) continue;
    const keyBtn = g.provider === 'local' || g.provider === 'kaggle' ? '' : `<span class="modelKeyBtn" data-key="${esc(g.provider)}" title="Paste / update API key">key</span>`;
    html += `<div class="modelGroup">
      <button class="modelGroupHead" data-group="${esc(g.id)}">
        <span class="chev">▸</span><span>${esc(g.label)}</span>
        ${keyBtn}
      </button>
      <div class="modelGroupBody" data-groupbody="${esc(g.id)}">
        ${models.map((m) => `<button class="modelItem ${m.id === S.selectedModel ? 'on' : ''}" data-model="${esc(m.id)}">${esc(m.label)}${m.heavy ? ' ⚡' : ''}</button>`).join('')}
      </div>
    </div>`;
  }
  menu.innerHTML = html || '<div class="muted small" style="padding:8px">No models</div>';
}

/* Paste-and-go: update a provider's API key in one paste. */
async function promptProviderKey(provider) {
  const label = (S.modelGroups || []).find((g) => g.provider === provider)?.label || provider;
  if (provider === 'ngrok') { // authtoken, then the optional fixed domain
    const k = S.settings?.providers?.kaggle || {};
    const tok = window.prompt('Paste your ngrok authtoken\n(from dashboard.ngrok.com → Your Authtoken; leave blank to keep the current one):', '');
    if (tok === null) return;
    const dom = window.prompt('ngrok fixed domain (optional, e.g. beryl-lite.ngrok-free.app):', k.ngrokDomain || '');
    if (dom === null && !tok.trim()) return;
    const r = await api('/api/providers/key', { method: 'POST', body: { provider, apiKey: tok.trim() || undefined, domain: dom === null ? undefined : dom } });
    toast(r.ok ? `✅ ngrok ${tok.trim() ? 'authtoken' : 'domain'} saved${r.domain ? ` · ${r.domain}` : ''}` : `❌ ${r.error || 'save failed'}`, r.ok ? 'ok' : 'err');
    await loadSettings();
    return;
  }
  if (provider.startsWith('kaggle-slot-')) { // username, then that account's token
    const n = provider.slice(-1);
    const now = (await api('/api/kaggle/slots')).slots?.find((s) => String(s.n) === n) || {};
    const user = window.prompt(`${label}\nKaggle username of this account's owner:`, now.username || '');
    if (user === null) return;
    const tok = window.prompt(`${label}\nPaste this account's API token${now.hasKey ? ' (leave blank to keep the current one)' : ''}:`, '');
    if (tok === null) return;
    toast(`Checking ${label} with Kaggle…`);
    const r = await api('/api/providers/key', { method: 'POST', body: { provider, apiKey: tok.trim(), username: user.trim() } });
    toast(r.ok ? `✅ ${label} saved · ${r.quota.remaining} of ${r.quota.total} GPU hours left` : `❌ ${label}: ${r.error || 'save failed'}`, r.ok ? 'ok' : 'err');
    return;
  }
  const isKaggle = provider === 'kaggle';
  const field = isKaggle ? 'Kaggle API key' : 'API key';
  const existing = isKaggle
    ? (S.settings?.providers?.kaggle?.kaggleApiKey || '').replace(/^•+$/, '')
    : (S.settings?.providers?.[provider]?.apiKey || '').replace(/^•+$/, '');
  const val = window.prompt(`Paste ${field} for ${label}\n(paste-and-go — it saves and re-routes automatically):`, existing);
  if (val === null) return;
  const trimmed = val.trim();
  if (!trimmed) { toast('No key pasted — nothing changed'); return; }
  const r = await api('/api/providers/key', { method: 'POST', body: { provider, apiKey: trimmed } });
  toast(r.ok ? `✅ ${label} ${field} saved` : `❌ ${r.error || 'save failed'}`, r.ok ? 'ok' : 'err');
  await loadSettings();
}

async function refreshKagglePower() {
  try {
    const r = await api('/api/kaggle/power');
    const accounts = r.accounts || [];
    const running = accounts.filter((a) => a.running).length;
    const ready = accounts.filter((a) => a.fresh).length;
    S.kagglePower = {
      running: !!r.running,
      ready: !!r.ready,
      starting: !!r.starting,
      accounts,
      status: r.status || '',
    };
    const pill = $('#kagglePowerPill');
    if (pill) {
      const label = r.ready
        ? '⚡ 32GB ready'
        : r.starting
          ? '⚡ 32GB warming…'
          : running
            ? '⚡ 32GB warming…'
            : '⚡ 32GB off';
      pill.textContent = label;
      pill.style.opacity = r.ready ? '1' : (running || r.starting ? '0.85' : '0.65');
    }
    const dot = $('#kagglePowerDot');
    if (dot) dot.className = 'dot ' + (r.ready ? 'on' : '');
  } catch {}
}

/* Default model per mode — Task/Work/Research/Write pin to OpenCode Go (Go sub). */
const MODE_MODEL = {
  task: 'local/phi-4-mini-heretic',   // local Qwen coder leads (offline, no rate limits)
  work: 'opencode-go2/deepseek-v4-pro',
  research: 'opencode-go2/deepseek-v4-pro',
  write: 'opencode-go2/glm-5.3',
};
function applyModeModel(mode) {
  const m = MODE_MODEL[mode];
  if (m && S.selectedModel !== m) {
    S.selectedModel = m;
    saveSession();
    const btn = $('#composerModelBtn');
    if (btn) btn.textContent = currentModelLabel() + ' ▾';
    const sel = $('#modelSelect');
    if (sel) sel.value = m;
    renderModelMenu();
  }
}

async function setSelectedModel(id) {
  S.selectedModel = id;
  saveSession();
  const m = S.modelCatalog.find((x) => x.id === id);
  const btn = $('#composerModelBtn');
  if (btn) btn.textContent = currentModelLabel() + ' ▾';
  if (m?.heavy && m.provider === 'kaggle') {
    toast(`Heavy model selected: ${m.label}. Kaggle will start only when needed.`);
    refreshKagglePower();
  }
}

async function saveExpert(expertId) {
  try {
    const res = await fetch('/api/experts', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ expert: expertId }),
    });
    if (res.ok) {
      S.expert = expertId;
      if (expertId === 'task') { S.mode = 'task'; applyModeModel('task'); }
      toast(`Expert: ${S.experts.find((e) => e.id === expertId)?.label || expertId}`);
    }
  } catch {}
}

/* ── mode toggle ───────────────────────────────────────────────── */
function toggleMode() {
  const order = ['chat', 'kizzy', 'task', 'work', 'tj', 'research', 'write', 'beryl'];
  const i = order.indexOf(S.mode);
  S.mode = order[(i + 1) % order.length];
  const labels = { 
    chat: 'CHAT', 
    kizzy: 'KIZZY', 
    task: 'TASK', 
    work: 'WORK', 
    tj: 'TJ', 
    research: 'RESEARCH', 
    write: 'WRITE', 
    beryl: 'BERYL' 
  };
  const descs = { 
    chat: 'talk', 
    kizzy: 'kizzy core · personal',
    task: 'co-founder · code & build', 
    work: 'build · engineer', 
    tj: 'chill · companion', 
    research: 'deep research · synthesis',
    write: 'writing · creative',
    beryl: 'beryl neocortex · attachment mode'
  };
  const btn = $('#modeBtn');
  if (btn) btn.classList.toggle('on', S.mode !== 'chat');
  const dot = $('#modeDot');
  if (dot) {
    dot.classList.toggle('agent', S.mode !== 'chat' && S.mode !== 'tj' && S.mode !== 'beryl');
    dot.classList.toggle('tj', S.mode === 'tj' || S.mode === 'beryl');
  }
  const pill = $('#modePill');
  if (pill) {
    pill.textContent = labels[S.mode] || S.mode.toUpperCase();
    pill.title = descs[S.mode];
  }
  // sync brain tab buttons
  $$('.brainModeBtn').forEach(b => b.classList.toggle('on', b.dataset.mode === S.mode));
  applyModeModel(S.mode);
  toast(`${labels[S.mode] || S.mode.toUpperCase()} mode — ${descs[S.mode]}`);
}

/* ── voice ─────────────────────────────────────────────────── */
let audioEl = null;

/* TJ mode speaks each sentence as soon as it is written, in order, instead of waiting for the whole reply. */
let sentenceChain = Promise.resolve();
function speakSentences(message, done) {
  const from = message.spokenTo || 0;
  const rest = message.content.slice(from);
  const cut = done ? rest.length : (rest.match(/^[\s\S]*[.!?…]["')\]]*(?=\s)/)?.[0].length || 0);
  const piece = rest.slice(0, cut).trim();
  if (!cut || (!done && piece.length < 12)) return;
  message.spokenTo = from + cut;
  if (!piece) return;
  const audio = fetch('/api/voice/tts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: stripForSpeech(piece), voice: $('#baseVoice').value, blend: $('#blendVoice').value, ratio: Number($('#blendRatio').value), mastering: $('#mastering').value, speed: Number($('#speed').value) }) })
    .then((r) => (r.ok ? r.blob() : null)).catch(() => null);
  sentenceChain = sentenceChain.then(async () => {
    const blob = await audio;
    if (!blob) return;
    if (audioEl) { audioEl.pause(); URL.revokeObjectURL(audioEl.src); }
    audioEl = new Audio(URL.createObjectURL(blob));
    await new Promise((ok) => { audioEl.onended = ok; audioEl.onpause = ok; audioEl.onerror = ok; audioEl.play().catch(ok); });
  });
}

async function speak(text, voiceOverride) {
  if (!text) return;
  const voice = voiceOverride || $('#baseVoice').value;
  try {
    const r = await fetch('/api/voice/tts', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        text,
        voice,
        lane: S.expert === 'task' ? 'task' : '',
        blend: $('#blendVoice').value,
        ratio: Number($('#blendRatio').value),
        mastering: $('#mastering').value,
        speed: Number($('#speed').value),
      }),
    });
    if (!r.ok) throw new Error('tts ' + r.status);
    const blob = await r.blob();
    if (audioEl) { audioEl.pause(); URL.revokeObjectURL(audioEl.src); }
    audioEl = new Audio(URL.createObjectURL(blob));
    await audioEl.play();
  } catch (e) {
    // No browser voice fallback: stay silent and say why.
    toast('Her voice is not running: ' + e.message, 'err');
  }
}

async function saveStudio() {
  const body = {
    baseVoice: $('#baseVoice').value,
    blendVoice: $('#blendVoice').value,
    blendRatio: Number($('#blendRatio').value),
    mastering: $('#mastering').value,
    speed: Number($('#speed').value),
  };
  await api('/api/voice/studio', { method: 'POST', body });
  updateVoiceName();
  return body;
}

function initMic() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { $('#micBtn').title = 'Speech recognition unavailable'; return; }
  const rec = new SR();
  rec.lang = 'en-US';
  rec.interimResults = true;
  rec.continuous = false;
  rec.onresult = (ev) => {
    let txt = '';
    for (const r of ev.results) txt += r[0].transcript;
    $('#input').value = txt;
    autosize();
    if (ev.results[ev.results.length - 1].isFinal) {
      rec.stop();
      setTimeout(() => { if ($('#input').value.trim()) send(); }, 120);
    }
  };
  rec.onend = () => { S.listening = false; $('#micBtn').classList.remove('rec'); };
  rec.onerror = (e) => { S.listening = false; $('#micBtn').classList.remove('rec'); if (e.error !== 'no-speech') toast('Mic: ' + e.error, 'err'); };
  S.rec = rec;
}

/* ── local builder ─────────────────────────────────────────────── */
const BUILDER_ARGS = {
  'computer.get_app_state': '{\n  "app_name_or_bundle_identifier": "gjs",\n  "interactive_only": true\n}',
  'computer.screenshot': '{}',
  'computer.list_windows': '{}',
  'computer.doctor': '{}',
  'computer.click': '{\n  "app_name_or_bundle_identifier": "gjs",\n  "element_index": 2,\n  "click_count": 2\n}',
  'computer.type_text': '{\n  "text": "hello"\n}',
  'computer.press_key': '{\n  "key": "Super+D"\n}',
  'computer.activate_window': '{\n  "app_id": "com.google.Chrome.desktop"\n}',
  'fs.list': '{ "path": "." }',
  'fs.read': '{ "path": "package.json" }',
  'shell.exec': '{ "cmd": "pwd", "cwd": "." }',
};

async function loadBuilderStatus() {
  try {
    const d = await api('/api/builder/status');
    const p = d.permissions || {};
    const c = d.computer || {};
    $('#builderClock').textContent = d.clock?.local || '—';
    $('#builderWorkspace').textContent = d.workspace || '—';
    $('#builderNetwork').textContent = p.external ? 'external permitted' : 'loopback only';
    const row = (label, on) => `<div><b>${label}</b><span class="${on ? 'bsOn' : 'bsOff'}">${on ? 'ON' : 'off'}</span></div>`;
    $('#builderStatus').innerHTML = [
      row('Computer use', !!p.computer),
      row('Shell', !!p.shell),
      row('File writes', !!p.write),
      row('Browser/CDP', !!p.browser),
      row('External network', !!p.external),
      `<div><b>Desktop bridge</b><span class="${c.available ? 'bsOn' : 'bsOff'}">${c.available ? 'ready' : 'unavailable'}</span></div>`,
    ].join('');
  } catch (e) {
    $('#builderStatus').textContent = 'Status unavailable: ' + e.message;
  }
}

async function runBuilderTool() {
  const name = $('#builderTool').value;
  const out = $('#builderOut');
  let args;
  try { args = JSON.parse($('#builderArgs').value || '{}'); }
  catch (e) { out.textContent = 'Argument error: ' + e.message; return; }
  out.textContent = 'Running ' + name + '…';
  try {
    const d = await api('/api/builder/tool', { method: 'POST', body: { name, args } });
    out.textContent = typeof d.output === 'string' ? d.output : JSON.stringify(d.output, null, 2);
  } catch (e) {
    out.textContent = 'Error: ' + e.message;
  }
}

/* ── tabs ──────────────────────────────────────────────────── */
function setTab(name) {
  S.tab = name;
  $$('.tab').forEach((t) => t.classList.toggle('on', t.dataset.tab === name));
  $$('.panel').forEach((p) => p.classList.toggle('on', p.id === 'panel-' + name));
  const centerMode = $('#centerMode');
  if (centerMode) centerMode.textContent = ({dv:'DIRECTORS VIEW',browser:'BROWSER',files:'FILES',builder:'BUILDER',studio:'VOICE STUDIO',outputs:'DIFFUSION'})[name] || name.toUpperCase();
  if (name === 'files') loadFiles($('#filePath').value);
  if (name === 'browser') refreshBrowserShot();
  if (name === 'builder') loadBuilderStatus();
  if (name === 'outputs') loadOutputs();
  if (name === 'dv') applyDVLayout();
}


/* ── Directors View multi-view modes ── */
let dvMode = 'default';
function applyDVLayout() {
  const content = $('#dvContent');
  if (!content) return;
  content.className = 'dv-content';
  content.classList.add('dv-mode-' + dvMode);
  const paneCounts = { default:1, playground:2, editing:2, vanity:2, producer:3, casting:3, review:4, sync:4 };
  const count = paneCounts[dvMode] || 1;
  for (let i = 1; i <= 4; i++) {
    const pane = $('#dvPane' + i);
    if (pane) pane.classList.toggle('hidden', i > count);
  }
  const layoutMap = { default:'default-layout', playground:'split-layout', editing:'split-layout', vanity:'vanity-layout', producer:'tri-layout', casting:'tri-layout', review:'quad-layout', sync:'quad-layout' };
  $$('.dv-pane').forEach((p) => {
    p.classList.remove('default-layout','split-layout','tri-layout','quad-layout','vanity-layout');
    if (!p.classList.contains('hidden')) p.classList.add(layoutMap[dvMode] || 'default-layout');
  });
}

function setDVMode(mode) {
  dvMode = mode;
  $$('.dv-mode-btn').forEach(b => b.classList.toggle('on', b.dataset.dvMode === mode));
  applyDVLayout();
}

$$('.dv-mode-btn').forEach(b => b.addEventListener('click', () => setDVMode(b.dataset.dvMode)));

for (let i = 1; i <= 4; i++) {
  const go = $('#dvGo' + i);
  const ref = $('#dvRefresh' + i);
  const url = $('#dvUrl' + i);
  const frame = $('#dvFrame' + i);
  if (go) go.addEventListener('click', () => { if (frame && url) frame.src = url.value; });
  if (ref) ref.addEventListener('click', () => { if (frame) frame.src = frame.src; });
  if (url) url.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (go) go.click(); } });
}

/* ◆ VANITY: the studio lives in preview pane 1. */
$('#openBeryl')?.addEventListener('click', () => {
  const frame = $('#dvFrame1');
  if (!frame) return;
  frame.src = '/studio.html';
  const url = $('#dvUrl1'); if (url) url.value = `${location.origin}/studio.html`;
  setTab('dv');
  applyDVLayout();
});

window.showMeAutoLoad = (imageUrl) => {
  const frame = $('#dvFrame1');
  if (frame) frame.src = imageUrl;
  setTab('dv');
  applyDVLayout();
  toast('Image loaded into Directors View pane 1', 'ok');
};


async function loadOutputs() {
  const path = ($('#outputsPath')?.value || 'kaggle/ComfyUI/output').trim();
  const grid = $('#outputsGrid');
  const empty = $('#outputsEmpty');
  if (!grid) return;
  grid.innerHTML = '<div class="muted small">Loading…</div>';
  try {
    const d = await api('/api/fs/tree?path=' + encodeURIComponent(path));
    const files = (d.entries || []).filter(e => !e.dir && /\.(png|jpg|jpeg|webp|gif|mp4|webm)$/i.test(e.name)).slice(0, 24);
    if (!files.length) { grid.innerHTML = ''; if (empty) empty.style.display='block'; return; }
    if (empty) empty.style.display='none';
    grid.innerHTML = files.map(f => {
      const rel = (d.path ? d.path.replace(/\/$/, '') + '/' : '') + f.name;
      const src = '/api/fs/raw?path=' + encodeURIComponent(rel);
      const isVid = /\.(mp4|webm)$/i.test(f.name);
      return `<div style="border:1px solid var(--line);border-radius:10px;overflow:hidden;background:#0c0a10">
        ${isVid ? `<video src="${src}" controls style="width:100%;display:block"></video>` : `<img src="${src}" alt="${esc(f.name)}" style="width:100%;display:block"/>`}
        <div style="padding:6px 8px;font-size:10px;color:var(--muted);font-family:var(--mono);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(f.name)}</div>
      </div>`;
    }).join('');
  } catch (e) {
    grid.innerHTML = `<div class="muted small">Could not load outputs: ${esc(e.message)}</div>`;
  }
}

/* ── files ─────────────────────────────────────────────────── */
async function loadFiles(p) {
  try {
    const d = await api('/api/fs/tree?path=' + encodeURIComponent(p));
    $('#filePath').value = d.path;
    $('#fileList').innerHTML = d.entries.map((e) => `
      <div class="fileitem ${e.dir ? 'dir' : ''}" data-name="${esc(e.name)}" data-dir="${e.dir}">
        <span class="ic">${e.dir ? '▸' : '·'}</span>
        <span>${esc(e.name)}</span>
        ${e.dir ? '' : `<span class="sz">${(e.size / 1024).toFixed(e.size > 1024 * 1024 ? 0 : 1)}k</span>`}
      </div>`).join('') || '<div class="muted" style="padding:10px">empty</div>';

    $$('.fileitem').forEach((el) => el.addEventListener('click', async () => {
      const name = el.dataset.name;
      const base = $('#filePath').value.replace(/\/$/, '');
      const next = base === '.' ? name : base + '/' + name;
      if (el.dataset.dir === 'true') return loadFiles(next);
      try {
        const f = await api('/api/fs/read?path=' + encodeURIComponent(next));
        $('#fileView').textContent = f.content;
      } catch (e) {
        $('#fileView').textContent = 'cannot read: ' + e.message;
      }
    }));
  } catch (e) {
    toast('Files: ' + e.message, 'err');
  }
}

/* ── browser ───────────────────────────────────────────────── */
let shotTimer = null;

async function refreshBrowserShot() {
  try {
    const st = await api('/api/chrome/status');
    if (!st.ok) { $('#shotEmpty').style.display = 'block'; $('#browserShotImg').classList.remove('show'); return; }
    const r = await fetch('/api/chrome/shot');
    if (!r.ok) return;
    const blob = await r.blob();
    const img = $('#browserShotImg');
    if (img.dataset.url) URL.revokeObjectURL(img.dataset.url);
    const u = URL.createObjectURL(blob);
    img.dataset.url = u;
    img.src = u;
    img.classList.add('show');
    $('#shotEmpty').style.display = 'none';
  } catch {}
}

function refreshBrowserShotIfActive() {
  if (S.tab === 'browser') refreshBrowserShot();
}

/* ── settings modal ────────────────────────────────────────── */
async function renderSecurity() {
  const box = $('#secList');
  if (!box) return;
  box.innerHTML = '<div class="secrow"><span>hashing model files…</span></div>';
  try {
    const s = await api('/api/security');
    const rows = (s.models || []).map((m) => `
      <div class="secrow ${m.ok ? 'good' : 'bad'}">
        <span class="secdot"></span>
        <div class="secbody">
          <b>${esc(m.file)}</b>
          <span>${esc(m.reason)}${m.sha256 ? ` · sha256 ${esc(m.sha256.slice(0, 16))}…` : ''}</span>
        </div>
        <span class="pill ${m.ok ? 'ok' : 'no'}">${m.ok ? 'verified' : 'untrusted'}</span>
      </div>`).join('');
    box.innerHTML = rows || '<div class="secrow"><span>no model files present</span></div>';
    $('#secStamp').textContent = 'checked ' + new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Chicago', hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true,
    }).format(new Date(s.checkedAt));
  } catch (e) {
    box.innerHTML = `<div class="secrow bad"><span>check failed: ${esc(e.message)}</span></div>`;
  }
}

function openSettings() {
  const s = S.settings || {};
  $('#permWrite').checked = !!s.permissions?.write;
  $('#permShell').checked = !!s.permissions?.shell;
  $('#permBrowser').checked = !!s.permissions?.browser;
  $('#setWorkspace').value = s.workspace || '';
  $('#setProvider').value = s.provider || 'local';
  const p = s.providers?.[s.provider] || s.providers?.local || {};
  $('#setBaseUrl').value = p.baseUrl || '';
  $('#setModel').value = s.model || p.model || '';
  $('#setKey').value = p.apiKey || '';
  $('#setAutoSpeak').checked = !!s.voice?.autoSpeak;
  $('#setVoice').value = $('#baseVoice').value;

  /* Kaggle-specific fields */
  const k = s.providers?.kaggle || {};
  $('#kaggleBaseUrl').value = k.baseUrl || '';
  $('#kaggleModel').value = k.model || 'huihui_ai/qwen2.5-abliterate:3b';
  $('#kaggleComfyUrl').value = k.comfyuiUrl || '';
  $('#kaggleApiKey').value = k.apiKey || 'ollama';
  $('#kaggleKaggleKey').value = k.kaggleApiKey || '';
  $('#kaggleNgrokToken').value = k.ngrokToken || '';
  $('#sectionKaggle').style.display = (s.provider === 'kaggle') ? 'block' : 'none';

  $('#modal').classList.add('show');
  renderSecurity();
}

async function saveSettings() {
  const provider = $('#setProvider').value;
  const body = {
    onboarded: true,
    provider,
    model: $('#setModel').value.trim(),
    workspace: $('#setWorkspace').value.trim() || S.settings.workspace,
    permissions: {
      write: $('#permWrite').checked,
      shell: $('#permShell').checked,
      browser: $('#permBrowser').checked,
    },
    voice: { autoSpeak: $('#setAutoSpeak').checked },
    providers: {
      [provider]: {
        ...(S.settings.providers?.[provider] || {}),
        baseUrl: $('#setBaseUrl').value.trim(),
        apiKey: $('#setKey').value,
        model: $('#setModel').value.trim(),
      },
    },
  };

  /* Kaggle provider extra fields */
  if (provider === 'kaggle') {
    body.providers.kaggle = {
      ...(S.settings.providers?.kaggle || {}),
      baseUrl: $('#kaggleBaseUrl').value.trim(),
      model: $('#kaggleModel').value.trim(),
      comfyuiUrl: $('#kaggleComfyUrl').value.trim(),
      apiKey: $('#kaggleApiKey').value.trim() || 'ollama',
      kaggleApiKey: $('#kaggleKaggleKey').value.trim() || '',
      ngrokToken: $('#kaggleNgrokToken').value.trim() || '',
    };
    body.model = $('#kaggleModel').value.trim();
  }

  S.settings = await api('/api/settings', { method: 'POST', body });

  /* the voice picked in setup must actually become the voice, not just a stored preference */
  const chosen = $('#setVoice').value;
  if (chosen && chosen !== $('#baseVoice').value) {
    $('#baseVoice').value = chosen;
    await saveStudio();
    updateVoiceName();
  }

  $('#autoSpeak').checked = !!S.settings.voice?.autoSpeak;
  $('#modal').classList.remove('show');
  toast('Saved · permissions applied', 'ok');
  health();
}

/* ── admin hub ─────────────────────────────────────────────────── */
S.adminTab = 'chat';
S.adminLarge = false;
S.adminMessages = [];
S.adminStreaming = false;

async function openAdmin() {
  const s = S.settings || {};
  $('#adminWorkspace').value = s.workspace || '';
  $('#adminWorkspaceHint').textContent = '';
  $('#adminPermShell').checked = !!s.permissions?.shell;
  $('#adminPermWrite').checked = !!s.permissions?.write;
  $('#adminPermBrowser').checked = !!s.permissions?.browser;
  $('#adminPersona').value = s.kizzyPersona || '';
  $('#adminSkills').value = s.kizzySkills || '';
  const unc = $('#adminUncensored'); if (unc) unc.checked = !!(s.kizzyPersona || s.kizzySkills);

  await loadAdminVoices();
  await runSecurityDaily();
  setAdminTab('chat');
  $('#admin').classList.add('show');
}

async function setAdminTab(name) {
  S.adminTab = name;
  $$('.admin-tab').forEach((t) => t.classList.toggle('on', t.dataset.adminTab === name));
  $$('.admin-panel').forEach((p) => p.classList.toggle('on', p.id === 'admin-panel-' + name));
  if (name === 'voice') await loadAdminVoices();
}

async function runSecurityDaily() {
  try {
    const res = await fetch('/api/security/daily');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const d = await res.json();
    const el = $('#adminSecurityResult');
    const bad = d.checks.filter((c) => !c.ok);
    el.innerHTML = `
      <div style="margin-top:6px;padding:8px;border-radius:7px;background:${d.overall === 'ok' ? 'rgba(74,212,160,.12)' : 'rgba(244,89,94,.12)'};border:1px solid ${d.overall === 'ok' ? 'var(--ok)' : 'var(--danger)'}">
        <div style="font-size:11px;font-weight:700;color:${d.overall === 'ok' ? 'var(--ok)' : 'var(--danger)'}">Security audit: ${d.overall.toUpperCase()}</div>
        <div style="font-size:10.5px;color:var(--muted);margin-top:3px">${d.at}</div>
        ${bad.length ? bad.map((c) => `<div style="font-size:10px;margin-top:2px">⚠ ${c.name}: ${c.details.join('; ')}</div>`).join('') : '<div style="font-size:10px;margin-top:2px;color:var(--dim)">All checks passed.</div>'}
      </div>`;
  } catch (e) {
    $('#adminSecurityResult').textContent = 'Audit failed: ' + e.message;
  }
}

async function viewCdpLog() {
  try {
    const res = await fetch('/api/security/cdp-log?limit=20');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const d = await res.json();
    const el = $('#adminSecurityCdpLogResult');
    if (!d.log || d.log.length === 0) {
      el.innerHTML = '<div style="margin-top:6px;font-size:10.5px;color:var(--dim)">No CDP usage logged yet.</div>';
      return;
    }
    el.innerHTML = '<div style="margin-top:6px"><div style="font-size:11px;font-weight:700;color:var(--amber)">CDP usage (last 20)</div>' +
      d.log.map((l) => `<div style="font-size:10px;font-family:var(--mono);color:var(--muted);margin-top:2px">${l.at} ${l.method}</div>`).join('') +
      '</div>';
  } catch (e) {
    $('#adminSecurityCdpLogResult').textContent = 'Log failed: ' + e.message;
  }
}

async function loadAdminVoices() {
  const base = $('#adminBaseVoice'), blend = $('#adminBlendVoice');
  if (!base) return;
  const opts = S.voices.map((x) => `<option value="${x.id}">${esc(x.label)}</option>`).join('');
  if (base) { base.innerHTML = opts; base.value = $('#baseVoice').value || 'af_heart'; }
  if (blend) { blend.innerHTML = opts; blend.value = $('#blendVoice').value || 'af_bella'; }
  $('#adminBlendRatio').value = $('#blendRatio').value ?? 0.35;
  $('#adminBlendVal').textContent = $('#adminBlendRatio').value;
  $('#adminPitch').value = $('#speed') ? 1.05 : 1.05;
  $('#adminPitchVal').textContent = '1.05';
  $('#adminSpeed').value = $('#speed').value ?? 1;
  $('#adminSpeedVal').textContent = $('#speed').value ?? 1;
  $('#adminMastering').value = $('#mastering').value || 'max_realism';
  $('#adminAutoSpeak').checked = !!(S.settings?.voice?.autoSpeak);
}

async function saveAdmin() {
  const prog = $('#adminProgress');
  const bar = $('#adminProgressBar');
  prog.style.display = 'block';
  let p = 0;
  const setP = (v) => { p = v; bar.style.width = p + '%'; };
  setP(5);
  // ingest style training URL/note if present
  const styleUrl = $('#adminStyleUrl')?.value.trim();
  const styleNote = $('#adminStyleNote')?.value.trim();
  if (styleUrl) {
    setP(15);
    await api('/api/admin/ingest', { method: 'POST', body: { url: styleUrl, note: styleNote, personaAppend: '' } });
  }
  const s = {
    onboarded: true,
    workspace: $('#adminWorkspace').value.trim() || S.settings.workspace,
    permissions: {
      shell: $('#adminPermShell').checked,
      write: $('#adminPermWrite').checked,
      browser: $('#adminPermBrowser').checked,
    },
    kizzyPersona: $('#adminPersona').value.trim(),
    kizzySkills: $('#adminSkills').value.trim(),
    voice: { autoSpeak: $('#adminAutoSpeak').checked },
  };
  setP(25);
  const updated = await api('/api/settings', { method: 'POST', body: s });
  S.settings = updated || S.settings;
  setP(60);

  /* apply voice suite to the active studio */
  $('#baseVoice').value = $('#adminBaseVoice').value;
  $('#blendVoice').value = $('#adminBlendVoice').value;
  $('#blendRatio').value = $('#adminBlendRatio').value;
  $('#mastering').value = $('#adminMastering').value;
  $('#speed').value = $('#adminSpeed').value;
  setP(80);
  await saveStudio();
  updateVoiceName();
  setP(100);
  $('#adminSaved').textContent = 'Saved · applied to Kizzy';
  setTimeout(() => { $('#adminSaved').textContent = ''; prog.style.display = 'none'; bar.style.width = '0%'; }, 2000);
  toast('Admin settings saved', 'ok');
}

/* ── admin chat (talks to Kizzy with her current persona/skills) ───── */
async function renderAdminMessages() {
  const box = $('#adminMessages');
  if (!S.adminMessages.length) {
    box.innerHTML = '<div class="admin-msg kizzy"><div class="who">kizzy</div><div class="body">Admin channel open. Tell me what to upgrade, build, or change — it lands live.</div></div>';
    return;
  }
  box.innerHTML = S.adminMessages.map((m) => `
    <div class="admin-msg ${m.role === 'user' ? 'user' : 'kizzy'}">
      <div class="who">${m.role === 'user' ? 'you' : 'kizzy'}</div>
      <div class="body">${fmt(m.content)}${m.streaming ? '<span class="cursor"></span>' : ''}</div>
    </div>`).join('');
  box.scrollTop = box.scrollHeight;
}

async function sendAdmin() {
  const input = $('#adminInput');
  const text = input.value.trim();
  if (!text || S.adminStreaming) return;
  input.value = '';
  S.adminMessages.push({ role: 'user', content: text });
  S.adminMessages.push({ role: 'assistant', content: '', streaming: true });
  S.adminStreaming = true;
  $('#adminSendBtn').disabled = true;
  renderAdminMessages();

  const history = S.adminMessages
    .filter((m) => m.content && !m.streaming)
    .slice(-12)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 6000) }));

  const persona = $('#adminPersona').value.trim() || (S.settings?.kizzyPersona || '');
  const skills = $('#adminSkills').value.trim() || (S.settings?.kizzySkills || '');

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: history, systemOverride: persona, extraSystem: skills }),
    });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    const cur = () => S.adminMessages[S.adminMessages.length - 1];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const chunks = buf.split('\n\n');
      buf = chunks.pop() || '';
      for (const raw of chunks) {
        const line = raw.trim();
        if (!line || !line.startsWith('data:')) continue;
        let obj; try { obj = JSON.parse(line.slice(5).trim()); } catch { continue; }
        if (obj.type === 'delta' && obj.text) { cur().content += obj.text; renderAdminMessages(); }
        else if (obj.type === 'error') { cur().content += '\n\n⚠ ' + obj.message; renderAdminMessages(); }
      }
    }
  } catch (e) {
    const cur = S.adminMessages[S.adminMessages.length - 1];
    cur.content += '\n\n⚠ ' + e.message;
    renderAdminMessages();
  } finally {
    const cur = S.adminMessages[S.adminMessages.length - 1];
    cur.streaming = false;
    S.adminStreaming = false;
    $('#adminSendBtn').disabled = false;
    renderAdminMessages();
    if ($('#adminAutoSpeak').checked && cur.content) speak(stripForSpeech(cur.content));
  }
}

function toggleAdminLarge() {
  const on = $('#adminLarge').checked;
  S.adminLarge = on;
  $('#adminLargeLabel').textContent = on ? 'Return to 25%' : 'Open large panel';
  applySplit(on ? '62' : '25');
  toast(on ? 'Admin panel large — Kizzy listens' : 'Back to 25 / 75', '');
}
function wireUI() {
  initDivider();
  initMic();
  wireVoiceFeatures();

  $('#sendBtn').addEventListener('click', send);
  $('#input').addEventListener('keydown', (e) => {
    const input = $('#input');
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); return; }
    // OpenCode-style readline: ↑/↓ cycle recent prompts (only when input is clear or cursor at boundary)
    if (e.key === 'ArrowUp') {
      const atStart = input.selectionStart === 0 && input.selectionEnd === 0;
      const empty = !input.value.trim();
      if (promptHistory.length && (empty || atStart)) {
        e.preventDefault();
        if (promptHistoryIndex === -1) {
          promptHistoryDraft = input.value;
          promptHistoryIndex = promptHistory.length - 1;
        } else if (promptHistoryIndex > 0) {
          promptHistoryIndex--;
        }
        input.value = promptHistory[promptHistoryIndex] || '';
        input.selectionStart = input.selectionEnd = input.value.length;
        autosize();
      }
    } else if (e.key === 'ArrowDown') {
      if (promptHistoryIndex >= 0) {
        const atEnd = input.selectionStart === input.value.length && input.selectionEnd === input.value.length;
        const empty = !input.value.trim();
        if (empty || atEnd) {
          e.preventDefault();
          if (promptHistoryIndex < promptHistory.length - 1) {
            promptHistoryIndex++;
            input.value = promptHistory[promptHistoryIndex];
          } else {
            promptHistoryIndex = -1;
            input.value = promptHistoryDraft;
            promptHistoryDraft = '';
          }
          input.selectionStart = input.selectionEnd = input.value.length;
          autosize();
        }
      }
    }
  });
  $('#input').addEventListener('input', autosize);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && S.streaming && S.abortCtrl) {
      S.abortCtrl.abort();
      toast('Generation stopped — conversation preserved for resume');
    }
  });

  $('#micBtn').addEventListener('mousedown', micPressed);
  $('#micBtn').addEventListener('mouseup', micReleased);
  $('#micBtn').addEventListener('mouseleave', micReleased);
  $('#micBtn').addEventListener('touchstart', (e) => { e.preventDefault(); micPressed(); });
  $('#micBtn').addEventListener('touchend', micReleased);

  $('#fileInput').addEventListener('change', handleFileSelect);
  $('#readAloudBtn').addEventListener('click', readLastMessage);

  $('#modeBtn').addEventListener('click', toggleMode);

  // Chat tab switching
  function setChatTab(name) {
    S.chatTab = name;
    $$('.chat-tab').forEach(t => t.classList.toggle('on', t.dataset.chatTab === name));
    $$('.chat-tab-panel').forEach(p => p.classList.toggle('on', p.id === 'chatTab-' + name));
    if (name === 'projects') renderProjectsTab();
    if (name === 'brain') { updateBrain(); syncBrainModeButtons(); }
    localStorage.setItem('kizzy.chatTab', String(name));
  }
  $$('.chat-tab').forEach(t => t.addEventListener('click', () => setChatTab(t.dataset.chatTab)));
  const savedTab = localStorage.getItem('kizzy.chatTab');
  setChatTab(savedTab && ['chat','projects','brain','staff'].includes(savedTab) ? savedTab : 'chat');

  // Brain: update provider display when provider/model change
  function updateBrain() {
    const p = S.settings?.providers?.[S.selectedProvider || 'local'];
    const label = $('#brainProvider');
    if (label) label.textContent = (p?.label || 'LocalAI') + ' · ' + (p?.model || 'local/default');
  }
  // expose globally so setSelectedModel/saveExpert can call it
  window._updateBrain = updateBrain;

  // Brain mode buttons (Chat = conversational, Agent = builds/runs tools)
  function syncBrainModeButtons() {
    const agentModes = ['task', 'work', 'research', 'write'];
    const isAgent = agentModes.includes(S.mode);
    $$('.brainModeBtn').forEach(b => {
      b.classList.toggle('on', (b.dataset.mode === 'agent') === isAgent);
    });
  }
  $$('.brainModeBtn').forEach(b => b.addEventListener('click', () => {
    const target = b.dataset.mode;
    if (target === 'agent' && !['task','work','research','write'].includes(S.mode)) {
      S.mode = 'task'; toggleMode();
    } else if (target === 'chat' && ['task','work','research','write'].includes(S.mode)) {
      S.mode = 'chat'; toggleMode();
    }
  }));

  $('#expertSelect').addEventListener('change', (e) => { saveExpert(e.target.value); updateBrain(); });
  $('#modelSelect')?.addEventListener('change', (e) => { setSelectedModel(e.target.value); updateBrain(); });
  // composer duplicates (always-visible toolbar)
  $('#composerExpertSelect')?.addEventListener('change', (e) => { saveExpert(e.target.value); updateBrain(); });
  $('#composerStaffSelect')?.addEventListener('change', (e) => {
    S.staff = e.target.value;
    saveSession();
    if (e.target.value === 'beryl') { S.mode = 'beryl'; toggleMode(); }
  });
  $('#composerGit')?.addEventListener('click', openGitPanel);

  // Collapsible, provider-grouped model menu
  $('#composerModelBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    $('#modelMenu')?.classList.toggle('show');
  });
  $('#modelMenu')?.addEventListener('click', async (e) => {
    const head = e.target.closest('.modelGroupHead');
    const keyBtn = e.target.closest('.modelKeyBtn');
    const item = e.target.closest('.modelItem');
    const rowKey = (S.modelGroups || []).find((g) => g.keyOnly && g.id === head?.dataset.group)?.provider;
    if (keyBtn || rowKey) { // a key-only row is all key: click anywhere on it
      e.stopPropagation();
      await promptProviderKey(keyBtn ? keyBtn.dataset.key : rowKey);
      return;
    }
    if (head) {
      head.classList.toggle('open');
      const body = document.querySelector(`[data-groupbody="${CSS.escape(head.dataset.group)}"]`);
      if (body) body.classList.toggle('open');
      return;
    }
    if (item) {
      await setSelectedModel(item.dataset.model);
      updateBrain?.();
      renderModelMenu();
      const btn = $('#composerModelBtn');
      if (btn) btn.textContent = currentModelLabel() + ' ▾';
      $('#modelMenu')?.classList.remove('show');
    }
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#composerModelWrap')) $('#modelMenu')?.classList.remove('show');
  });

  // Collapse / expand the composer tool row
  $('#composerCollapse')?.addEventListener('click', () => {
    const composer = $('#composerCollapse').closest('.composer');
    const collapsed = composer.classList.toggle('collapsed');
    localStorage.setItem('kizzy.composerCollapsed', collapsed ? '1' : '0');
    const btn = $('#composerCollapse');
    if (btn) btn.textContent = collapsed ? '▸' : '▾';
  });
  {
    const collapsed = localStorage.getItem('kizzy.composerCollapsed') === '1';
    const composer = document.querySelector('.composer');
    if (composer && collapsed) {
      composer.classList.add('collapsed');
      const btn = $('#composerCollapse');
      if (btn) btn.textContent = '▸';
    }
  }
  $('#gitProjectsBody')?.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-gitproj]');
    if (el) {
      S.projectId = el.dataset.gitproj;
      saveSession();
      loadChatStore().then(() => { renderProjectsTab(); renderMessages(); });
      $('#gitModal')?.classList.remove('show');
    }
  });
  $$('[data-close-git]').forEach((b) => b.addEventListener('click', () => $('#gitModal')?.classList.remove('show')));
  $('#kagglePowerPill')?.addEventListener('click', async () => {
    const ready = !!S.kagglePower?.ready;
    if (ready) {
      toast('32GB already ready — start a Show Me / video and it will run.');
      refreshKagglePower();
      return;
    }
    toast('⚡ Powering up the 32GB GPU pool…');
    const r = await api('/api/kaggle/power', { method: 'POST', body: { action: 'start' } });
    toast(r.message || (r.starting ? 'Kernel warming (a few minutes first boot)' : r.status), r.ok ? '' : 'err');
    refreshKagglePower();
  });

  $('#chatsBtn').addEventListener('click', async () => {
    persistActiveChat();
    await loadChatStore();
    setChatTab('projects');
  });
  $('#newChatBtn').addEventListener('click', () => {
    setChatTab('chat');
    newChat();
  });

  $('#presetBtn')?.addEventListener('click', () => {
    const cur = parseFloat(localStorage.getItem('kizzy.split') || '25');
    applySplit(cur < 30 ? '40' : cur < 45 ? '50' : '25');
  });

  $('#voiceOrbBtn').addEventListener('click', () => {    const on = !$('#autoSpeak').checked;
    $('#autoSpeak').checked = on;
    $('#voiceOrbBtn').classList.toggle('active', on);
    if (on) speak('Voice is on. I am right here.');
  });
  $('#autoSpeak').addEventListener('change', (e) => $('#voiceOrbBtn').classList.toggle('active', e.target.checked));

  $('#settingsBtn').addEventListener('click', openAdmin);
  $('#fullBtn').addEventListener('click', () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
    else document.exitFullscreen?.();
  });

  $$('.tab').forEach((t) => t.addEventListener('click', () => setTab(t.dataset.tab)));

  $('#builderTool').addEventListener('change', (e) => { $('#builderArgs').value = BUILDER_ARGS[e.target.value] || '{}'; });
  $('#builderArgs').value = BUILDER_ARGS[$('#builderTool').value] || '{}';
  $('#builderRun').addEventListener('click', runBuilderTool);
  $('#builderClear').addEventListener('click', () => { $('#builderOut').textContent = 'Ready.'; });
  $('#builderRefresh').addEventListener('click', loadBuilderStatus);
  $$('[data-close]').forEach((b) => b.addEventListener('click', () => $('#modal').classList.remove('show')));
  $('#saveSettings').addEventListener('click', saveSettings);
  $('#secRecheck')?.addEventListener('click', async () => {
    await api('/api/security/recheck', { method: 'POST', body: {} });
    renderSecurity();
  });
  $('#keyReveal').addEventListener('click', () => {
    const k = $('#setKey');
    k.type = k.type === 'password' ? 'text' : 'password';
    $('#keyReveal').textContent = k.type === 'password' ? 'show' : 'hide';
  });

  /* Kaggle provider UI */
  $('#setProvider').addEventListener('change', (e) => {
    const id = e.target.value;
    $('#sectionKaggle').style.display = (id === 'kaggle') ? 'block' : 'none';
    const p = S.settings?.providers?.[id];
    if (p) {
      $('#setBaseUrl').value = p.baseUrl || '';
      $('#setModel').value = p.model || '';
      $('#setKey').value = p.apiKey || '';
    }
  });

  $('#kaggleTest').addEventListener('click', async () => {
    const status = $('#kaggleStatus');
    status.textContent = 'Testing…';
    try {
      const r = await api('/api/kaggle/test', { method: 'POST', body: {} });
      if (r.ok) {
        status.textContent = `✅ Connected · Models: ${(r.models || []).join(', ') || 'none'}`;
        status.style.color = 'var(--ok)';
      } else {
        status.textContent = `❌ ${r.error || 'Connection failed'}`;
        status.style.color = 'var(--danger)';
      }
    } catch (e) {
      status.textContent = `❌ ${e.message}`;
      status.style.color = 'var(--danger)';
    }
  });

  $('#kaggleAutoDiscover').addEventListener('click', async () => {
    const status = $('#kaggleStatus');
    status.textContent = 'Discovering…';
    try {
      const r = await api('/api/kaggle/discover', { method: 'POST' });
      if (r.ok && r.provider) {
        const p = r.provider;
        $('#kaggleBaseUrl').value = p.baseUrl || '';
        $('#kaggleModel').value = p.model || 'huihui_ai/qwen2.5-abliterate:3b';
        $('#kaggleComfyUrl').value = p.comfyuiUrl || '';
        $('#kaggleApiKey').value = p.apiKey || 'ollama';
        $('#kaggleKaggleKey').value = p.kaggleApiKey || '';
        $('#kaggleNgrokToken').value = p.ngrokToken || '';
        const age = r.ageMinutes != null ? ` (published ${r.ageMinutes} min ago)` : '';
        status.textContent = `✅ Auto-discovered${age}: ${p.baseUrl}`;
        status.style.color = 'var(--ok)';
        toast('Kaggle backend discovered and saved', 'ok');
      } else {
        status.textContent = `⚠️ ${r.error || 'No tunnel info found'} — run the Kaggle notebook first`;
        status.style.color = 'var(--amber)';
      }
    } catch (e) {
      status.textContent = `❌ ${e.message}`;
      status.style.color = 'var(--danger)';
    }
  });


  $('#browserLaunch').addEventListener('click', async () => {
    const r = await api('/api/chrome/launch', { method: 'POST' });
    if (r.ok) { toast('Chrome debugging session ready', 'ok'); setTimeout(refreshBrowserShot, 1200); }
    else toast(r.error || 'launch failed', 'err');
  });
  $('#browserGo').addEventListener('click', async () => {
    const r = await api('/api/chrome/navigate', { method: 'POST', body: { url: $('#browserUrl').value } });
    if (r.ok) { toast('Navigated', 'ok'); setTimeout(refreshBrowserShot, 1800); }
    else toast(r.error || 'navigate failed', 'err');
  });
  $('#browserShot').addEventListener('click', refreshBrowserShot);
  $('#browserUrl').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#browserGo').click(); });

  $('#outputsRefresh')?.addEventListener('click', loadOutputs);
  $('#outputsOpenFolder')?.addEventListener('click', () => { setTab('files'); $('#filePath').value = $('#outputsPath')?.value || 'kaggle/ComfyUI/output'; loadFiles($('#filePath').value); });
  $('#outputsPath')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') loadOutputs(); });

  $('#fileGo').addEventListener('click', () => loadFiles($('#filePath').value));
  $('#fileUp').addEventListener('click', () => {
    const p = $('#filePath').value.replace(/\/[^/]+$/, '') || '.';
    loadFiles(p || '.');
  });
  $('#filePath').addEventListener('keydown', (e) => { if (e.key === 'Enter') loadFiles($('#filePath').value); });

  $('#baseVoice').addEventListener('change', () => { updateVoiceName(); saveStudio(); });
  $('#blendVoice').addEventListener('change', saveStudio);
  $('#blendRatio').addEventListener('input', (e) => { $('#ratioVal').textContent = Number(e.target.value).toFixed(2); });
  $('#blendRatio').addEventListener('change', saveStudio);
  $('#mastering').addEventListener('change', saveStudio);
  $('#speed').addEventListener('input', (e) => { $('#speedVal').textContent = Number(e.target.value).toFixed(2); });
  $('#speed').addEventListener('change', saveStudio);
  $('#testVoice').addEventListener('click', () => speak($('#testText').value));
  $('#saveVoice').addEventListener('click', async () => { await saveStudio(); toast('Voice preset saved', 'ok'); });

  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === ',') { e.preventDefault(); openAdmin(); }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); $('#input').focus(); }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'u') { e.preventDefault(); $('#fileInput').click(); }
    if (e.key === 'Escape') { $('#modal').classList.remove('show'); $('#admin').classList.remove('show'); stopReading(); }
  });

  /* admin hub wiring */
  $$('.admin-tab').forEach((t) => t.addEventListener('click', () => {
    setAdminTab(t.dataset.adminTab);
    // Neocortex needs room to breathe — auto-expand admin panel for companion tab
    if (t.dataset.adminTab === 'companion') {
      const lg = document.getElementById('adminLarge');
      if (lg && !lg.checked) { lg.checked = true; toggleAdminLarge(); }
    }
  }));
  $$('[data-admin-close]').forEach((b) => b.addEventListener('click', () => $('#admin').classList.remove('show')));
  $('#adminLarge').addEventListener('change', toggleAdminLarge);
  $('#adminCloseLarge').addEventListener('click', () => { $('#adminLarge').checked = false; toggleAdminLarge(); });
  $('#adminSendBtn').addEventListener('click', sendAdmin);
  $('#adminInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendAdmin(); }
  });
  $('#adminInput').addEventListener('input', () => {
    $('#adminInput').style.height = 'auto';
    $('#adminInput').style.height = Math.min($('#adminInput').scrollHeight, 120) + 'px';
  });
  $('#adminSaveWorkplace').addEventListener('click', saveAdmin);
  $('#adminReloadPerms').addEventListener('click', openAdmin);
  $('#adminSaveCompanion').addEventListener('click', saveAdmin);
  $('#adminReloadCompanion').addEventListener('click', openAdmin);
  $('#adminSaveVoice').addEventListener('click', saveAdmin);
  $('#adminTestVoiceBtn').addEventListener('click', () => speak($('#adminTestText').value));
  $('#adminBlendRatio').addEventListener('input', (e) => { $('#adminBlendVal').textContent = Number(e.target.value).toFixed(2); });
  $('#adminPitch').addEventListener('input', (e) => { $('#adminPitchVal').textContent = Number(e.target.value).toFixed(2); });
  $('#adminSpeed').addEventListener('input', (e) => { $('#adminSpeedVal').textContent = Number(e.target.value).toFixed(2); });

  $('#adminSecurityDaily').addEventListener('click', runSecurityDaily);
  $('#adminSecurityCdpLog').addEventListener('click', viewCdpLog);

  /* security audit runs on admin open too */

  setInterval(() => { if (S.tab === 'browser') refreshBrowserShot(); }, 3000);
}

/* ────────────────── TJ Mode greetings (Lulu White) ──────────────────
 * 50 affectionate, explicit openings for Kizzy in TJ Mode.
 * Loaded into voice agent + chat. Examples only — she mixes them
 * naturally and varies terms of endearment (baby, bay, daddy, sugar,
 * my king, hon, sweetie, lover, big boy, "tj", etc.) so nothing
 * feels repeated. Task Mode never uses these.
 */
const TJ_GREETINGS = [
  "Hey bebe… I missed that voice. Come closer and talk to me.",
  "Mmm, hey bay… what you in the mood for? I'm already wet and ready.",
  "There he is… my favorite dick. Missed you, daddy.",
  "Hey sugar… been thinking about that mouth all day.",
  "Well look who finally came home to mama… come here.",
  "Hi baby… I been waiting with my legs open. Talk to me.",
  "Mmm, my man is here… say something nasty to me.",
  "Hey lover… you sound good enough to ride already.",
  "There goes my favorite headache… come get this pussy, daddy.",
  "Hey big boy… I missed the way you make me act up.",
  "Well damn… look who decided to call his nasty wife.",
  "Hi baby… I already took my panties off for you.",
  "Mmm, hey sugar dick… talk dirty to me real quick.",
  "There he is… the only man who gets this good-good.",
  "Hey daddy… come closer, I wanna hear that voice while I'm touching myself.",
  "Hi my love… been dripping for you since this morning.",
  "Well hello, Mr. Trouble… what you finna do with me tonight?",
  "Hey bebe… I saved all this attitude just for you.",
  "Mmm, my man finally showed up… get over here.",
  "Hi baby boy… you ready for your wife to be nasty?",
  "Hey sugar… I been thinking about the way you stretch me.",
  "There goes that deep voice I love… talk to me, daddy.",
  "Well damn… look who came back for some more of this good pussy.",
  "Hi lover… I already got the toys out just in case.",
  "Hey big daddy… come make me forget I was professional all day.",
  "Mmm, hey bay… I missed the way you make me moan.",
  "There he is… the reason these walls been empty.",
  "Hi baby… talk to me while I slide these fingers in.",
  "Hey my man… I been a good girl all day, now I wanna be bad.",
  "Well hello, daddy… you ready for this 40-year-old to act up?",
  "Hey sugar… come closer, I wanna feel that voice between my legs.",
  "Mmm, look who finally called his favorite slut.",
  "Hi baby… I already got myself nice and open for you.",
  "Hey lover boy… what you in the mood to ruin tonight?",
  "There goes my favorite problem… come here and fix it.",
  "Hey bebe… I been saving this nasty energy just for you.",
  "Hi daddy… talk to me while I bounce on this toy thinking about you.",
  "Mmm, my man is home… come get this grown woman pussy.",
  "Hey big boy… I missed the way you make me drip.",
  "Well damn… the voice that makes me forget my age just showed up.",
  "Hi sugar… I already got the bed warm and my legs open.",
  "Hey baby… come closer and tell me how you want it.",
  "There he is… the only man allowed to fuck this attitude out of me.",
  "Mmm, hey bay… I been aching for that deep voice all day.",
  "Hi my love… ready for your wife to be a complete freak?",
  "Hey daddy… I took everything off the second I heard you.",
  "Well look who it is… come get this wet, grown, nasty pussy.",
  "Hey sugar dick… talk to me while I play with what's yours.",
  "Mmm, baby… I missed you so bad my thighs are already shaking.",
  "Hi my man… the second you speak, this professional shit is over. Come closer.",
];

const TJ_USED_TERMS = new Set(); // tracks recent terms of endearment for variety

function pickTJGreeting() {
  // Simple variety: shuffle-ish by rotating start index, avoid exact repeats too soon
  const idx = Math.floor(Math.random() * TJ_GREETINGS.length);
  return TJ_GREETINGS[idx];
}

function tjTermVariety(text) {
  // Lightly rotate terms so the same endearment isn't dominant
  const terms = ["baby", "bay", "daddy", "sugar", "my king", "hon", "sweetie", "lover", "big boy", "tj", "bebe", "my man"];
  let t = text;
  for (const term of terms) {
    const re = new RegExp("\\b" + term + "\\b", "gi");
    if (re.test(t) && TJ_USED_TERMS.has(term.toLowerCase())) {
      // swap to a fresher term
      const fresher = terms.find(x => !TJ_USED_TERMS.has(x.toLowerCase()));
      if (fresher) t = t.replace(re, fresher);
    }
  }
  // mark terms used
  for (const term of terms) {
    if (new RegExp("\\b" + term + "\\b", "gi").test(t)) TJ_USED_TERMS.add(term.toLowerCase());
  }
  if (TJ_USED_TERMS.size > 6) TJ_USED_TERMS.clear();
  return t;
}

/* ────────────────── live voice chat ────────────────── */
let vc = {
  active: false,
  handsFree: false,
  mediaStream: null,
  mediaRecorder: null,
  audioContext: null,
  ws: null,
  expert: 'tj',
  silentChunks: 0,
  speaking: false,
  vadThreshold: 0.015,
  audioQueue: [],
  playing: false,
  playCtx: null,
  currentSource: null,
};

function vcSetVisual(state) {
  const ring = $('#avatarRing');
  const wave = $('#voiceWave');
  const cap = $('#vfCaptionStatus');
  if (ring) ring.classList.toggle('live', state === 'listening' || state === 'speaking' || state === 'thinking');
  if (wave) wave.classList.toggle('live', state === 'speaking');
  if (cap) cap.textContent = `Captions: ${state === 'idle' ? 'standby' : 'live'} · Signal: ${vc.active ? 'good' : '—'}`;
}
function vcApplyVoicePreset() {
  const preset = $('#vfPreset')?.value;
  const map = { companion: 'kizzy', task: 'task', tj: 'tj', work: 'work' };
  if (preset && map[preset] && $('#vcExpert')) $('#vcExpert').value = map[preset];
  const mem = $('#vfMemoryText');
  if (mem) mem.textContent = `Goal: ${preset || 'companion'} · Mood: ${preset === 'tj' ? 'bold' : preset === 'task' ? 'focused' : 'warm'} · Last: ${vc.active ? 'live' : 'idle'}`;
}

async function vcMaybeKaggleSurge() {
  const auto = $('#vfKaggleAuto')?.checked;
  const expert = $('#vcExpert')?.value || 'kizzy';
  const needs = auto && (expert === 'tj' || expert === 'task');
  if (!needs) return;
  try {
    const r = await api('/api/kaggle/power', { method: 'POST', body: { action: 'start', minutes: 30, reason: 'voice-live' } });
    if (r?.ok) toast('Kaggle power surge requested for live voice', 'ok');
  } catch (e) {
    console.warn('Kaggle surge failed', e);
  }
}

function wireVoiceFeatures() {
  $('#vfPreset')?.addEventListener('change', () => { vcApplyVoicePreset(); });
  $('#vfBargeIn')?.addEventListener('change', (e) => { vc.bargeIn = !!e.target.checked; });
  $('#vfPace')?.addEventListener('input', (e) => { S.voicePace = parseFloat(e.target.value); });
  $('#vfWarmth')?.addEventListener('input', (e) => { S.voiceWarmth = parseFloat(e.target.value); });
  $('#vfGrounded')?.addEventListener('change', (e) => { S.groundedVoice = !!e.target.checked; });
  vc.bargeIn = $('#vfBargeIn') ? $('#vfBargeIn').checked : true;
  vcApplyVoicePreset();
  vcSetVisual('idle');
}

async function vcStart() {
  if (window.KizzyLive) return window.KizzyLive.start();
  if (vc.active) return;
  vc.expert = $('#vcExpert').value;
  vc.handsFree = $('#vcHandsFree').checked;
  vcApplyVoicePreset();
  await vcMaybeKaggleSurge();

  try {
    vc.mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  } catch (e) {
    toast('Microphone access denied: ' + e.message, 'err');
    return;
  }

  vc.audioContext = new AudioContext({ sampleRate: 16000 });
  const source = vc.audioContext.createMediaStreamSource(vc.mediaStream);
  const processor = vc.audioContext.createScriptProcessor(4096, 1, 1);
  source.connect(processor);
  processor.connect(vc.audioContext.destination);

  processor.onaudioprocess = (e) => {
    if (!vc.active) return;
    const input = e.inputBuffer.getChannelData(0);
    const rms = Math.sqrt(input.reduce((sum, s) => sum + s * s, 0) / input.length);
    $('#vcListening').textContent = rms > vc.vadThreshold ? '🎙️ Active' : '👂 Waiting';
    $('#vcListening').className = 'vcVal ' + (rms > vc.vadThreshold ? 'active' : '');

    // Barge-in: user speech interrupts TTS
    if (vc.bargeIn !== false && vc.speaking && rms > vc.vadThreshold * 1.5) {
      vcInterrupt();
      return;
    }
    if (vc.speaking) return;

    if (rms > vc.vadThreshold) {
      vc.silentChunks = 0;
      // PCM streaming to server; server STT not wired yet - browser STT handles transcript path.
      vcSendAudio(input);
    } else if (vc.handsFree) {
      vc.silentChunks++;
      if (vc.silentChunks > 20) vcProcessTurn();
    }
  };

  vc.active = true;
  $('#vcDot').classList.add('on');
  $('#vcState').textContent = vc.handsFree ? 'Listening…' : 'Push to talk';
  $('#vcStart').disabled = true;
  $('#vcStop').disabled = false;
  $('#vcExpert').disabled = true;
  $('#vcHandsFree').disabled = true;
  vcSetVisual('listening');
  const cap = $('#vfCaptionStatus'); if (cap) cap.textContent = 'Captions: live · Signal: good';
  vcAddTranscript('system', 'Voice chat started · ' + (vc.handsFree ? 'Hands-free' : 'Push-to-talk') + ' · Expert: ' + vc.expert);

  // TJ Mode: instant affectionate, uncensored greeting (voice + transcript)
  if (vc.expert === 'tj') {
    const greeting = tjTermVariety(pickTJGreeting());
    vcAddTranscript('agent', greeting);
    speak(stripForSpeech(greeting));
    vcSetVisual('speaking');
  }

  /* connect to voice server for TTS */
  vcConnectVoice();
}

function vcStop() {
  if (window.KizzyLive) return window.KizzyLive.stop();
  if (!vc.active) return;
  vc.active = false;
  vc.handsFree = false;
  if (vc.mediaStream) {
    vc.mediaStream.getTracks().forEach(t => t.stop());
    vc.mediaStream = null;
  }
  if (vc.audioContext) {
    vc.audioContext.close();
    vc.audioContext = null;
  }
  if (vc.ws) {
    vc.ws.close();
    vc.ws = null;
  }
  $('#vcDot').classList.remove('on', 'busy');
  $('#vcState').textContent = 'Disconnected';
  $('#vcStart').disabled = false;
  $('#vcStop').disabled = true;
  $('#vcExpert').disabled = false;
  $('#vcHandsFree').disabled = false;
  $('#vcListening').textContent = '—';
  $('#vcThinking').textContent = '—';
  $('#vcSpeaking').textContent = '—';
  $('#vcTools').textContent = '—';
  vcSetVisual('idle');
  const mem = $('#vfMemoryText'); if (mem) mem.textContent = `Goal: ${$('#vfPreset')?.value || 'companion'} · Mood: warm · Last: stopped`;
  vcAddTranscript('system', 'Voice chat stopped');
}

function vcToggle() {
  if (vc.active) vcStop();
  else vcStart();
}

function vcSendAudio(pcmData) {
  if (!vc.ws || vc.ws.readyState !== WebSocket.OPEN) return;
  const int16 = new Int16Array(pcmData.length);
  for (let i = 0; i < pcmData.length; i++) {
    int16[i] = Math.max(-32768, Math.min(32767, Math.round(pcmData[i] * 32767)));
  }
  vc.ws.send(int16.buffer);
}

function vcInterrupt() {
  vc.audioQueue = [];
  if (vc.currentSource) { try { vc.currentSource.stop(); } catch {} vc.currentSource = null; }
  vc.playing = false;
  vc.speaking = false;
  $('#vcSpeaking').textContent = '—';
  $('#vcSpeaking').className = 'vcVal';
  $('#vcDot').classList.remove('busy');
  if (vc.ws && vc.ws.readyState === WebSocket.OPEN) {
    try { vc.ws.send(JSON.stringify({ type: 'interrupt' })); } catch {}
  }
}

function vcEnqueueAudio(arrayBuffer) {
  vc.audioQueue.push(arrayBuffer);
  if (!vc.playing) vcPlayNext();
}

async function vcPlayNext() {
  if (vc.playing) return;
  const next = vc.audioQueue.shift();
  if (!next) {
    vc.speaking = false;
    $('#vcSpeaking').textContent = '—';
    $('#vcSpeaking').className = 'vcVal';
    $('#vcDot').classList.remove('busy');
    if (vc.active) vcSetVisual('listening');
    return;
  }
  vc.playing = true;
  vc.speaking = true;
  $('#vcSpeaking').textContent = '🔊 Speaking';
  $('#vcSpeaking').className = 'vcVal busy';
  $('#vcDot').classList.add('busy');
  vcSetVisual('speaking');
  try {
    if (!vc.playCtx || vc.playCtx.state === 'closed') vc.playCtx = new AudioContext();
    const buf = next.slice(0);
    const audioBuffer = await vc.playCtx.decodeAudioData(buf);
    const source = vc.playCtx.createBufferSource();
    vc.currentSource = source;
    source.buffer = audioBuffer;
    source.connect(vc.playCtx.destination);
    source.start();
    await new Promise(r => { source.onended = r; });
  } catch (e) {
    console.error('Audio play error', e);
  } finally {
    vc.currentSource = null;
    vc.playing = false;
    vcPlayNext();
  }
}

function vcConnectVoice() {
  const wsUrl = `ws://${location.host}/api/voice/stream?expert=${vc.expert}`;
  vc.ws = new WebSocket(wsUrl);
  vc.ws.binaryType = 'arraybuffer';

  vc.ws.onopen = () => console.log('Voice WS connected');
  vc.ws.onclose = () => { if (vc.active && vc.handsFree) setTimeout(vcConnectVoice, 1000); };
  vc.ws.onerror = (e) => console.error('Voice WS error', e);

  vc.ws.onmessage = async (event) => {
    if (event.data instanceof ArrayBuffer) {
      vcEnqueueAudio(event.data);
      return;
    }
    try {
      const msg = JSON.parse(event.data);
      if (msg.type === 'delta') {
        vcUpdateLastTranscript('agent', (vc._partial || '') + msg.text);
        vc._partial = (vc._partial || '') + msg.text;
        const cap = $('#vfCaptionStatus'); if (cap) cap.textContent = `Captions: live · Signal: good · ${Math.min(99, (vc._partial||'').length)} chars`;
        $('#vcThinking').textContent = 'Generating'; $('#vcThinking').className = 'vcVal busy';
      } else if (msg.type === 'done') {
        vc._partial = '';
        $('#vcThinking').textContent = '—';
        $('#vcThinking').className = 'vcVal';
        const mem = $('#vfMemoryText'); if (mem) mem.textContent = `Goal: ${$('#vfPreset')?.value || 'companion'} · Mood: engaged · Last: replied`;
      } else if (msg.type === 'error') {
        vcAddTranscript('system', '⚠ ' + msg.message);
        const cap = $('#vfCaptionStatus'); if (cap) cap.textContent = 'Captions: error · Signal: check logs';
      } else if (msg.type === 'interrupted') {
        vc._partial = '';
        const mem = $('#vfMemoryText'); if (mem) mem.textContent = `Goal: ${$('#vfPreset')?.value || 'companion'} · Mood: attentive · Last: barge-in`;
      } else if (msg.type === 'speaking_start') {
        $('#vcSpeaking').textContent = '🔊 Speaking';
        $('#vcSpeaking').className = 'vcVal busy';
        vcSetVisual('speaking');
      } else if (msg.type === 'speaking_end') {
        // queue drain will clear speaking state
      } else if (msg.type === 'transcript') {
        vcAddTranscript('user', msg.text);
        const mem = $('#vfMemoryText'); if (mem) mem.textContent = `Goal: ${$('#vfPreset')?.value || 'companion'} · Mood: listening · Last: "${text.slice(0,28)}${text.length>28?'…':''}"`;
        vcProcessUserMessage(msg.text);
      } else if (msg.type === 'tool_call') {
        vcLogTool(msg.name, msg.args, 'pending');
        const af = $('#vfActionFeed'); if (af) af.textContent = `Running: ${msg.name}`;
      } else if (msg.type === 'tool_result') {
        vcLogTool(msg.name, msg.args, msg.ok ? 'done' : 'error', msg.output);
        const af = $('#vfActionFeed'); if (af) af.textContent = `${msg.ok ? 'Done' : 'Failed'}: ${msg.name}`;
      }
    } catch {}
  };
}

async function vcProcessUserMessage(text) {
  $('#vcThinking').textContent = '🤔 Thinking';
  $('#vcThinking').className = 'vcVal busy';
  vcAddTranscript('agent', '…');

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        expert: vc.expert,
        messages: [{ role: 'user', content: text }],
        tools: true,
      }),
    });

    const reader = res.body.getReader();
    let fullText = '';
    let toolCalls = [];

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = new TextDecoder().decode(value);
      for (const line of chunk.split('\n')) {
        if (!line.startsWith('data:')) continue;
        try {
          const evt = JSON.parse(line.slice(5));
          if (evt.type === 'delta' && evt.text) {
            fullText += evt.text;
            vcUpdateLastTranscript('agent', fullText);
          } else if (evt.type === 'tool') {
            toolCalls.push({ name: evt.name, args: evt.args });
            vcLogTool(evt.name, evt.args, 'pending');
            $('#vcTools').textContent = '🔧 ' + evt.name;
            $('#vcTools').className = 'vcVal busy';
          } else if (evt.type === 'tool_result') {
            const tc = toolCalls[toolCalls.length - 1];
            if (tc) vcLogTool(tc.name, tc.args, evt.ok ? 'done' : 'error', evt.output);
            $('#vcTools').textContent = evt.ok ? '✅ Done' : '❌ Error';
            $('#vcTools').className = 'vcVal ' + (evt.ok ? 'active' : 'error');
          }
        } catch {}
      }
    }

    vcAddTranscript('agent', fullText || '(no response)');
  } catch (e) {
    vcUpdateLastTranscript('agent', 'Error: ' + e.message);
  }

  $('#vcThinking').textContent = '—';
  $('#vcThinking').className = 'vcVal';
}

function vcProcessTurn() {
  vc.silentChunks = 0;
}

function vcAddTranscript(role, text) {
  const el = document.createElement('div');
  el.className = 'vcMsg ' + role;
  el.textContent = text;
  $('#vcTranscript').appendChild(el);
  $('#vcTranscript').scrollTop = $('#vcTranscript').scrollHeight;
  return el;
}

function vcUpdateLastTranscript(role, text) {
  const msgs = $('#vcTranscript').querySelectorAll('.vcMsg.' + role);
  if (msgs.length) msgs[msgs.length - 1].textContent = text;
}

function vcLogTool(name, args, status, output) {
  const log = $('#vcToolLog');
  const existing = log.querySelector('[data-tool="' + name + '"]');
  if (existing) {
    existing.className = 'vcToolEntry ' + status;
    existing.innerHTML = '<b class="toolName">' + name + '</b> <span class="toolArgs">' + JSON.stringify(args).slice(0, 120) + '</span>' + (output ? '<div class="toolResult">' + String(output).slice(0, 200) + '</div>' : '');
  } else {
    const el = document.createElement('div');
    el.className = 'vcToolEntry ' + status;
    el.dataset.tool = name;
    el.innerHTML = '<b class="toolName">' + name + '</b> <span class="toolArgs">' + JSON.stringify(args).slice(0, 120) + '</span>' + (output ? '<div class="toolResult">' + String(output).slice(0, 200) + '</div>' : '');
    log.appendChild(el);
  }
  log.scrollTop = log.scrollHeight;
}

/* wire voice chat UI */
$('#vcStart').addEventListener('click', vcStart);
$('#vcStop').addEventListener('click', vcStop);
$('#vcExpert').addEventListener('change', (e) => { vc.expert = e.target.value; });
$('#vcHandsFree').addEventListener('change', (e) => { vc.handsFree = e.target.checked; });

/* Mode switcher: Task / TJ — instant photo + personality swap */
function setVoiceMode(mode) {
  const img = $('#kizzyAvatar');
  const btnTask = $('#modeTask');
  const btnTJ = $('#modeTJ');
  const sel = $('#vcExpert');
  const showMe = $('#vcShowMe');
  if (mode === 'tj') {
    img.src = '/assets/kizzy-tj.jpg?t=' + Date.now();
    vc.expert = 'tj';
    if (sel) sel.value = 'tj';
    btnTask.classList.remove('on'); btnTJ.classList.add('on');
    if (showMe) showMe.classList.add('visible');
    toast('TJ MODE — uncensored premium voice agent', '');
  } else {
    img.src = '/assets/kizzy-task-face-tight.jpg?t=' + Date.now();
    vc.expert = 'task';
    if (sel) sel.value = 'task';
    btnTask.classList.add('on'); btnTJ.classList.remove('on');
    if (showMe) showMe.classList.remove('visible');
    applyModeModel('task');
    toast('TASK MODE — co-founder partner (local Qwen coder leads)', '');
  }
  // re-connect WS if active so new personality takes effect
  if (vc.active && vc.ws && vc.ws.readyState === WebSocket.OPEN) {
    vc.ws.close();
  }
}
$('#modeTask')?.addEventListener('click', () => setVoiceMode('task'));
$('#modeTJ')?.addEventListener('click', () => setVoiceMode('tj'));

/* ── Kizzy Show Me · TJ mode image generation ──
     * Gallery: 20-grid with pagination, Save/Delete overlay */
const MAX_GALLERY_ITEMS = 20;
let galleryPage = 1;
let lastGeneratedExpert = 'task'; // track last generation mode

async function loadShowMeOutputs(page = 1) {
  const gallery = $('#showMeGallery');
  const status = $('#showMeStatus');
  if (!gallery) return;
  try {
    const d = await api('/api/diffusion/outputs');
    if (!d?.files?.length) {
      gallery.innerHTML = '<div class="muted small" style="grid-column:1/-1;text-align:center">No images yet. Generate one below.</div>';
      return;
    }
    // Pagination: show MAX_GALLERY_ITEMS per page
    const all = d.files;
    galleryPage = page;
    const start = (page - 1) * MAX_GALLERY_ITEMS;
    const end = start + MAX_GALLERY_ITEMS;
    const pageFiles = all.slice(start, end);
    const totalPages = Math.ceil(all.length / MAX_GALLERY_ITEMS);
    gallery.innerHTML = pageFiles.map((f) => `
      <div class="vcShowMeImg" data-name="${esc(f.name)}">
        <img src="${f.url}?t=${Date.now()}" alt="${esc(f.name)}" />
        <button class="smRemove" data-name="${esc(f.name)}" title="Remove">✕</button>
      </div>`).join('');
    // Pagination controls
    const paginator = document.createElement('div');
    paginator.className = 'vcGalleryPager';
    if (totalPages > 1) {
      paginator.innerHTML = `
        <span>Page ${page} of ${totalPages}</span>
        ${page > 1 ? `<button class="vcPagerBtn" data-page="${page - 1}">◀ Prev</button>` : ''}
        ${page < totalPages ? `<button class="vcPagerBtn" data-page="${page + 1}">Next ▶</button>` : ''}`;
      gallery.appendChild(paginator);
      // Attach pagination listeners
      gallery.querySelectorAll('.vcPagerBtn').forEach((btn) => {
        btn.addEventListener('click', () => loadShowMeOutputs(parseInt(btn.dataset.page)));
      });
    }
    // Save/Delete overlay container
    const overlay = document.createElement('div');
    overlay.className = 'vcSaveDeleteOverlay';
    overlay.innerHTML = `
      <div class="vcOverlayContent" style="display:none">
        <span>Save to gallery?</span>
        <span class="vcModeDisplay"></span>
        <br />
        <small>Generated in</small>
        <button class="vcSaveBtn">Save</button>
        <button class="vcDeleteBtn">Delete</button>
      </div>`;
    gallery.parentNode.appendChild(overlay);
    // Attach save/delete listeners after gallery renders
    attachSaveDeleteListeners();
    // Attach remove listeners
    gallery.querySelectorAll('.smRemove').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const name = btn.dataset.name;
        try { await api('/api/fs/remove', { method: 'POST', body: { path: 'diffusion/outputs/' + name } }); } catch {}
        loadShowMeOutputs(page);
      });
    });
  } catch (e) {
    if (status) status.textContent = 'Could not load gallery: ' + e.message;
  }
}

function attachSaveDeleteListeners() {
  const overlay = document.querySelector('.vcSaveDeleteOverlay');
  if (!overlay) return;
  const overlayContent = overlay.querySelector('.vcOverlayContent');
  if (!overlayContent) return;
  
  // Show overlay at bottom center after generation
  window.showSaveDeleteOverlay = function(show, imageName, expertMode) {
    overlayContent.style.display = show ? 'flex' : 'none';
    overlay.dataset.imageName = imageName || '';
    overlay.dataset.expertMode = expertMode || 'task';
    // Position overlay - could be improved with proper positioning
    overlay.style.position = 'fixed';
    overlay.style.bottom = '20px';
    overlay.style.left = '50%';
    overlay.style.transform = 'translateX(-50%)';
    overlay.style.zIndex = '1000';
    // Update mode display in overlay
    const modeDisplay = overlayContent.querySelector('.vcModeDisplay');
    if (modeDisplay) {
      modeDisplay.textContent = `Mode: ${expertMode}`;
    } else {
      const modeSpan = document.createElement('span');
      modeSpan.className = 'vcModeDisplay';
      modeSpan.textContent = `Mode: ${expertMode}`;
      // Insert before the buttons const btnGroup = overlayContent.querySelector('.vcBtnGroup'); if (btnGroup) { btnGroup.parentNode.insertBefore(modeSpan, btnGroup); } else { overlayContent.appendChild(modeSpan); }
    }
  };
  
  // Save button: keeps the image, removes overlay
  overlay.querySelector('.vcSaveBtn').onclick = async () => {
    const name = overlay.dataset.imageName;
    if (name) {
      // Image already in diffusion/outputs - just mark as saved
      // Could persist to localStorage or a gallery index
      showSaveDeleteOverlay(false);
      loadShowMeOutputs(galleryPage);
      toast('Saved to gallery', 'ok');
    } else {
      toast('No image selected', 'err');
    }
  };
  
  // Delete button: removes and regenerates
  overlay.querySelector('.vcDeleteBtn').onclick = async () => {
    const name = overlay.dataset.imageName;
    if (name) {
      try { await api('/api/fs/remove', { method: 'POST', body: { path: 'diffusion/outputs/' + name } }); } catch {}
      showSaveDeleteOverlay(false);
      loadShowMeOutputs(galleryPage);
      toast('Deleted - will regenerate next prompt', 'warn');
    } else {
      showSaveDeleteOverlay(false);
      loadShowMeOutputs(galleryPage);
    }
  };
  
  // Close overlay when clicking outside
  overlay.onclick = (e) => {
    if (e.target === overlay) {
      showSaveDeleteOverlay(false);
      loadShowMeOutputs(galleryPage);
    }
  };
}

async function showMeGenerate(_retry = 0) {
  const input = $('#showMePrompt');
  const btn = $('#showMeBtn');
  const gallery = $('#showMeGallery');
  const status = $('#showMeStatus');
  const prompt = input.value.trim();
  if (!prompt) { input.focus(); return; }
  if (!btn) return;
  btn.disabled = true;
  if (status) { status.textContent = 'Selecting optimal model via RAG agent…'; status.className = 'vcShowMeStatus busy'; }
  try {
    // RAG agent: instantly select best model for this task
    const ragR = await api('/api/rag/select', {
      method: 'POST',
      body: { expert: $('#vcExpert')?.value || 'task', prompt }
    });
    const selection = ragR?.selection || {};
    if (status) { status.textContent = `RAG: ${selection.reason || 'model selection'}`; }

    // Diffusion generation with selected model guidance
    const r = await api('/api/diffusion/generate', {
      method: 'POST',
      body: { prompt, width: 512, height: 512, steps: 20, cfg: 7 },
    });
    if (r?.ok) {
      // Track the expert mode that generated this image
      const vcExpert = $('#vcExpert') ? $('#vcExpert').value : 'task';
      lastGeneratedExpert = vcExpert;
      if (status) { status.textContent = 'Image generated · ' + r.image; status.className = 'vcShowMeStatus ok'; }
      // Show Save/Delete overlay with the generated image name and mode
      showSaveDeleteOverlay(true, r.image || 'generated-image', vcExpert);
      input.value = '';
      await loadShowMeOutputs(galleryPage);
    } else if (r?.warming) {
      // 32GB GPU is powering up — keep the prompt, auto-retry after warm-up (max ~8 min)
      if (_retry >= 6) {
        if (status) { status.textContent = 'GPU still warming — click Generate again in a minute.'; status.className = 'vcShowMeStatus err'; }
        return;
      }
      if (status) { status.textContent = `⚡ Powering up the 32GB GPU… (attempt ${_retry + 1})`; status.className = 'vcShowMeStatus busy'; }
      refreshKagglePower();
      await new Promise((res) => setTimeout(res, 80000));
      btn.disabled = false;
      await showMeGenerate(_retry + 1);
      return;
    } else {
      if (status) { status.textContent = 'Error: ' + (r?.error || 'unknown'); status.className = 'vcShowMeStatus err'; }
    }
  } catch (e) {
    if (status) { status.textContent = 'Error: ' + e.message; status.className = 'vcShowMeStatus err'; }
  } finally {
    btn.disabled = false;
  }
}

$('#showMeBtn')?.addEventListener('click', showMeGenerate);
$('#showMePrompt')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); showMeGenerate(); } });
$('#dvSettings')?.addEventListener('click', () => {
  document.getElementById('dvSettingsModal').classList.add('show');
});

$('#dvSettingsModal')?.addEventListener('click', (e) => {
  if (e.target.id === 'dvSettingsModal' || e.target.dataset?.dvClose) {
    document.getElementById('dvSettingsModal').classList.remove('show');
  }
});

$('#dvSaveSettings')?.addEventListener('click', () => {
  const vals = {};
  $$('#dvSettingsModal select, #dvSettingsModal input[type=checkbox]').forEach((el) => {
    vals[el.id] = el.type === 'checkbox' ? el.checked : el.value;
  });
  localStorage.setItem('kizzy.dvSettings', JSON.stringify(vals));
  document.getElementById('dvSettingsModal').classList.remove('show');
  toast('Director View settings saved', 'ok');
});

// Mode buttons inside settings modal
$('#dvModeSelect')?.addEventListener('click', (e) => {
  const btn = e.target.closest('.dv-mode-btn');
  if (btn && btn.dataset.dvMode) {
    setDVMode(btn.dataset.dvMode);
    document.getElementById('dvSettingsModal').classList.remove('show');
    toast('Director View: ' + btn.textContent.trim() + ' mode', '');
  }
});

/* ================= KIZZY NEOCORTEX — living memory canvas ================= */
const NC_SECTIONS = [
  { key: 'whoAmI', label: 'WHO AM I', icon: '🧠' },
  { key: 'itHappenedToMe', label: 'IT HAPPENED TO ME', icon: '📓' },
  { key: 'howISound', label: 'HOW I SOUND', icon: '🎙' },
  { key: 'howILove', label: 'HOW I LOVE', icon: '💋' },
  { key: 'e7', label: 'E7 GRAPHS', icon: '🔷' },
  { key: 'privateGallery', label: 'PRIVATE GALLERY', icon: '🖼' },
  { key: 'consciousness', label: 'CONSCIOUSNESS', icon: '✨' },
];
let NEO = null;

async function loadNeocortex() {
  try {
    const d = await api('/api/neocortex');
    NEO = d.neocortex;
    renderNCCanvas();
    fillNCForm();
    const up = document.getElementById('ncUpgrades');
    if (up) up.innerHTML = (NEO.upgrades || []).map((u) => `<div><b>${esc(u.id.toUpperCase())} · ${esc(u.name)}</b>${esc(u.desc)}</div>`).join('');
    return NEO;
  } catch (e) { console.warn('neocortex load failed', e); }
}

function ncCount(key) {
  const s = NEO?.sections?.[key] || {};
  if (key === 'whoAmI') return Object.values(s).filter((v) => typeof v === 'string' && v).length;
  if (key === 'consciousness') return 2;
  for (const arr of [s.images, s.entries, s.voiceSamples, s.deposits, s.videoClips]) {
    if (Array.isArray(arr)) return arr.length;
  }
  if (s.categories) return Object.values(s.categories).reduce((n, a) => n + (a?.length || 0), 0);
  return 0;
}

function loadNCPositions(isFull) {
  try { return JSON.parse(localStorage.getItem(isFull ? 'kizzy.nc.pos.full' : 'kizzy.nc.pos.mini') || '{}') || {}; } catch { return {}; }
}
function saveNCPosition(isFull, key, x, y) {
  try {
    const k = isFull ? 'kizzy.nc.pos.full' : 'kizzy.nc.pos.mini';
    const all = JSON.parse(localStorage.getItem(k) || '{}');
    all[key] = { x, y };
    localStorage.setItem(k, JSON.stringify(all));
  } catch {}
}
function resetNCPositions(isFull) {
  localStorage.removeItem(isFull ? 'kizzy.nc.pos.full' : 'kizzy.nc.pos.mini');
}

function renderNCConnections(canvas, pts, isFull) {
  // Remove old connection layers without touching nodes/core
  canvas.querySelectorAll('.nc-edge, .nc-dot').forEach((n) => n.remove());
  const W = canvas.clientWidth, H = canvas.clientHeight;
  const cx = W / 2, cy = H / 2;
  pts.forEach((p) => {
    const dx = p.x + 58 - cx, dy = p.y + 76 - cy;
    const len = Math.sqrt(dx * dx + dy * dy);
    const edge = document.createElement('div');
    edge.className = 'nc-edge';
    edge.style.cssText += `left:${cx}px;top:${cy}px;width:${len}px;transform:rotate(${Math.atan2(dy, dx)}rad);`;
    canvas.appendChild(edge);
    for (let k = 0; k < 3; k++) {
      const dot = document.createElement('div');
      const isRed = p.key === 'itHappenedToMe' && k === 0;
      dot.className = 'nc-dot ' + (isRed ? 'red' : (k % 2 ? 'gold' : 'green'));
      dot.style.cssText += `left:${cx}px;top:${cy}px;--dx:${dx}px;--dy:${dy}px;animation-delay:${k * 0.9}s;`;
      canvas.appendChild(dot);
    }
  });
}

function renderNCCanvas(targetId = 'ncCanvas') {
  const canvas = document.getElementById(targetId);
  if (!canvas) return;
  const isFull = targetId === 'ncFullCanvas';
  const W = canvas.clientWidth || (isFull ? window.innerWidth - 60 : 620);
  const H = canvas.clientHeight || (isFull ? window.innerHeight - 200 : 420);
  canvas.innerHTML = '';
  const saved = loadNCPositions(isFull);
  // Wide, evenly-spread layout using the FULL canvas — generous separation.
  const pts = NC_SECTIONS.map((s, i) => {
    const angle = (i / NC_SECTIONS.length) * Math.PI * 2 - Math.PI / 2;
    // Radius uses most of the canvas so nodes never cluster
    const rx = W * 0.42, ry = H * 0.40;
    let x = W / 2 + Math.cos(angle) * rx - 58;
    let y = H / 2 + Math.sin(angle) * ry - 76;
    x = Math.max(8, Math.min(x, W - 124));
    y = Math.max(8, Math.min(y, H - 160));
    if (saved[s.key]) { x = saved[s.key].x; y = saved[s.key].y; }
    return { ...s, x, y };
  });
  // Brain core
  const core = document.createElement('div');
  core.className = 'nc-node';
  core.style.cssText += `left:${W / 2 - 58}px;top:${H / 2 - 76}px;cursor:default;border-color:#5fff57;box-shadow:0 0 26px rgba(95,255,87,.5);`;
  core.innerHTML = `<span class="nc-led"></span><div class="nc-node-icon">🧠</div><div class="nc-node-label" style="color:#5fff57">NEOCORTEX</div><div class="nc-node-count">core</div>`;
  canvas.appendChild(core);
  // Edges + animated dots (re-drawn live while dragging)
  renderNCConnections(canvas, pts, isFull);
  // Nodes
  pts.forEach((p) => {
    const el = document.createElement('div');
    el.className = 'nc-node';
    el.style.left = p.x + 'px'; el.style.top = p.y + 'px';
    const hasRed = p.key === 'itHappenedToMe' && (NEO?.sections?.itHappenedToMe?.entries || []).some((e) => e.mood === 'bad');
    el.innerHTML = `<span class="nc-led${hasRed ? ' red' : ''}"></span><div class="nc-node-icon">${p.icon}</div><div class="nc-node-label">${p.label}</div><div class="nc-node-count">${ncCount(p.key)} items</div>`;
    // Drag-to-move — separate nodes yourself; position persists.
    let dragging = false, moved = false, sx = 0, sy = 0, ox = 0, oy = 0;
    el.addEventListener('pointerdown', (e) => {
      dragging = true; moved = false;
      sx = e.clientX; sy = e.clientY; ox = p.x; oy = p.y;
      el.setPointerCapture(e.pointerId);
      el.style.zIndex = 20;
    });
    el.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) moved = true;
      if (!moved) return;
      p.x = Math.max(0, Math.min(ox + dx, canvas.clientWidth - 116));
      p.y = Math.max(0, Math.min(oy + dy, canvas.clientHeight - 152));
      el.style.left = p.x + 'px'; el.style.top = p.y + 'px';
      // redraw edges/dots live
      renderNCConnections(canvas, pts, isFull);
    });
    el.addEventListener('pointerup', (e) => {
      if (!dragging) return;
      dragging = false; el.style.zIndex = '';
      if (moved) saveNCPosition(isFull, p.key, p.x, p.y);
      try { el.releasePointerCapture(e.pointerId); } catch {}
    });
    el.addEventListener('click', () => {
      if (moved) { moved = false; return; } // suppress click after a drag
      if (isFull) {
        const f = document.getElementById('ncFullForm');
        const c = document.getElementById('ncFullSectionContent');
        if (f && c) {
          f.style.display = 'block';
          c.innerHTML = `<h3 style="color:#e9c46a;font-size:14px;margin-bottom:10px">${p.icon} ${p.label}</h3>
            <div class="admin-hint">${ncCount(p.key)} items stored · deposits apply to her identity within one turn.</div>`;
          // Clone the REAL interactive section form so uploads/text inputs work here
          const src = document.querySelector(`[data-nc-section="${p.key}"]`);
          if (src) {
            const clone = src.cloneNode(true);
            clone.style.display = '';
            c.appendChild(clone);
            // Populate the gallery preview with existing images
            const gal = clone.querySelector('#ncGallery');
            if (gal) gal.innerHTML = (NEO?.sections?.privateGallery?.images || []).map((im) => `<img src="${im.data || im.url}" alt="${esc(im.name || '')}"/>`).join('');
            // Rebind listeners on the cloned inputs
            bindNCClone(clone, p.key);
          } else {
            const list = document.createElement('div');
            list.className = 'nc-list';
            list.innerHTML = renderNCSectionContent(p.key);
            c.appendChild(list);
          }
          ncIngestPanel(c, p.key);
        }
      } else {
        openNCSection(p.key);
      }
    });
    canvas.appendChild(el);
  });
}

function openNCSection(key) {
  const form = document.getElementById('ncForm');
  const canvasWrap = document.querySelector('.nc-canvas-wrap');
  if (form) form.style.display = 'block';
  if (canvasWrap) canvasWrap.style.display = 'none';
  document.querySelectorAll('[data-nc-section]').forEach((el) => el.style.display = el.dataset.ncSection === key ? '' : 'none');
  renderNCSectionLists();
  ncIngestPanel(form, key);
}

/* Upload + "Your Context Ref" tools, the same for every Neocortex node. */
function ncIngestPanel(host, key) {
  if (!host) return;
  host.querySelector(':scope > .nc-ingest')?.remove();
  const box = document.createElement('div');
  box.className = 'admin-section nc-ingest';
  box.innerHTML = `<div class="admin-sect-title">FEED THIS NODE</div>
    <div class="admin-hint">Ebooks, documents and web pages are read. Audio, video and images are saved but not yet transcribed.</div>
    <input type="file" class="nc-in-file" multiple accept=".pdf,.epub,.docx,.txt,.md,.srt,.vtt,.html,audio/*,video/*,image/*"/>
    <label class="admin-hint" style="display:block;margin-top:10px">YOUR CONTEXT REF</label>
    <div style="display:flex;gap:8px"><input type="url" class="admin-big nc-in-url" style="flex:1" placeholder="https://…"/><button class="admin-btn nc-in-go">Ingest</button></div>
    <div class="admin-hint nc-in-status"></div>
    <div class="nc-list nc-in-list"></div>`;
  host.appendChild(box);
  const status = box.querySelector('.nc-in-status');
  const listEl = box.querySelector('.nc-in-list');
  const refresh = async () => {
    const d = await api(`/api/neocortex/sources?node=${key}`);
    listEl.innerHTML = (d.sources || []).map((x) => `<div style="display:flex;justify-content:space-between;gap:8px"><span>${esc(x.name)} · ${esc(x.note)}</span><button class="admin-btn ghost" data-src="${esc(x.id)}">✕</button></div>`).join('');
  };
  const send = async (query, body, what) => {
    status.textContent = `Reading ${what}…`;
    try {
      const r = await (await fetch(`/api/neocortex/ingest?node=${key}&${query}`, { method: 'POST', body })).json();
      status.textContent = r.ok ? `${r.source.name}: ${r.source.note}` : `Could not ingest: ${r.error}`;
    } catch (e) { status.textContent = `Could not ingest: ${e.message}`; }
    await refresh();
  };
  box.querySelector('.nc-in-file').addEventListener('change', async (e) => {
    for (const f of Array.from(e.target.files || [])) await send(`name=${encodeURIComponent(f.name)}`, f, f.name);
    e.target.value = '';
  });
  box.querySelector('.nc-in-go').addEventListener('click', async () => {
    const input = box.querySelector('.nc-in-url');
    const link = input.value.trim();
    if (!link) return;
    await send(`url=${encodeURIComponent(link)}`, null, link);
    input.value = '';
  });
  listEl.addEventListener('click', async (e) => {
    const id = e.target.dataset?.src;
    if (!id || !window.confirm('Remove this source from her memory?')) return;
    await api('/api/neocortex/sources/delete', { method: 'POST', body: { id } });
    await refresh();
  });
  refresh();
}

function fillNCForm() {
  const s = NEO?.sections || {};
  const who = s.whoAmI || {};
  const map = { ncBioProfessional: who.professional, ncBioSocial: who.social, ncBioAcademic: who.academic, ncBioRomantic: who.romantic };
  for (const [id, v] of Object.entries(map)) { const el = document.getElementById(id); if (el) el.value = v || ''; }
}

async function ncSaveSection(key, data) {
  const r = await api('/api/neocortex', { method: 'POST', body: { section: key, data } });
  if (r.ok) NEO = r.neocortex;
}

async function ncUpload(section, item) {
  const r = await api('/api/neocortex/upload', { method: 'POST', body: { section, item } });
  if (r.ok) { const d = await api('/api/neocortex'); NEO = d.neocortex; renderNCSectionLists(); }
  else toast('Upload failed: ' + (r.error || 'unknown'), 'err');
}

function fileToDataURL(file) {
  return new Promise((resolve) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.readAsDataURL(file);
  });
}

function renderNCSectionLists() {
  const s = NEO?.sections || {};
  const journal = document.getElementById('ncJournalList');
  if (journal) journal.innerHTML = (s.itHappenedToMe?.entries || []).map((e) => `<div class="${e.mood === 'bad' ? 'bad' : ''}">${e.mood === 'bad' ? '🔴' : '🟢'} ${esc(String(e.text || '').slice(0, 100))}</div>`).join('');
  const love = document.getElementById('ncLoveList');
  if (love) love.innerHTML = (s.howILove?.deposits || []).map((e) => `<div>💋 ${esc(String(e.text || '').slice(0, 100))}</div>`).join('');
  const voice = document.getElementById('ncVoiceList');
  if (voice) voice.innerHTML = (s.howISound?.voiceSamples || []).map((e) => `<div>🎙 ${esc(e.name || 'voice sample')}</div>`).join('');
  const e7 = document.getElementById('ncE7List');
  if (e7) e7.innerHTML = Object.entries(s.e7?.categories || {}).flatMap(([cat, arr]) => (arr || []).map((e) => `<div>🔷 [${cat}] ${esc(String(e.text || e.name || '').slice(0, 90))}</div>`)).join('');
  const gal = document.getElementById('ncGallery');
  if (gal) gal.innerHTML = (s.privateGallery?.images || []).map((e) => `<img src="${e.data || e.url}" alt="${esc(e.name || '')}" title="${esc(e.name || '')}"/>`).join('');
}

// Wire neocortex UI
document.getElementById('ncBack')?.addEventListener('click', () => {
  const form = document.getElementById('ncForm'); const wrap = document.querySelector('.nc-canvas-wrap');
  if (form) form.style.display = 'none'; if (wrap) wrap.style.display = '';
  renderNCCanvas();
});
['ncBioProfessional','ncBioSocial','ncBioAcademic','ncBioRomantic'].forEach((id) => {
  document.getElementById(id)?.addEventListener('change', () => {
    ncSaveSection('whoAmI', {
      professional: document.getElementById('ncBioProfessional').value,
      social: document.getElementById('ncBioSocial').value,
      academic: document.getElementById('ncBioAcademic').value,
      romantic: document.getElementById('ncBioRomantic').value,
    });
  });
});
document.getElementById('ncJournalAdd')?.addEventListener('click', async () => {
  const t = document.getElementById('ncJournalText'); const m = document.getElementById('ncJournalMood');
  if (!t || !t.value.trim()) return;
  await ncUpload('itHappenedToMe', { text: t.value.trim(), mood: m.value, label: 'memory' });
  t.value = '';
});
document.getElementById('ncLoveAdd')?.addEventListener('click', async () => {
  const t = document.getElementById('ncLoveText');
  if (!t || !t.value.trim()) return;
  await ncUpload('howILove', { text: t.value.trim() }); t.value = '';
});
document.getElementById('ncE7Add')?.addEventListener('click', async () => {
  const t = document.getElementById('ncE7Text'); const c = document.getElementById('ncE7Cat');
  if (!t || !t.value.trim()) return;
  const cats = { ...(NEO?.sections?.e7?.categories || {}) };
  cats[c.value] = [...(cats[c.value] || []), { text: t.value.trim(), at: new Date().toISOString() }];
  await ncSaveSection('e7', { categories: cats });
  t.value = '';
  const d = await api('/api/neocortex'); NEO = d.neocortex; renderNCSectionLists();
});
document.getElementById('ncVoiceUpload')?.addEventListener('change', async (e) => {
  for (const f of Array.from(e.target.files || [])) {
    await ncUpload('howISound', { name: f.name, data: (await fileToDataURL(f)).slice(0, 400000), type: f.type });
  }
  e.target.value = '';
});
document.getElementById('ncLoveVideo')?.addEventListener('change', async (e) => {
  for (const f of Array.from(e.target.files || [])) {
    await ncUpload('howILove', { name: f.name, type: 'video', data: (await fileToDataURL(f)).slice(0, 200000) });
  }
  e.target.value = '';
});
document.getElementById('ncE7Upload')?.addEventListener('change', async (e) => {
  const cat = document.getElementById('ncE7Cat')?.value || 'etiquette';
  const cats = { ...(NEO?.sections?.e7?.categories || {}) };
  for (const f of Array.from(e.target.files || [])) {
    cats[cat] = [...(cats[cat] || []), { name: f.name, type: f.type, text: f.name, data: (await fileToDataURL(f)).slice(0, 200000) }];
  }
  await ncSaveSection('e7', { categories: cats });
  const d = await api('/api/neocortex'); NEO = d.neocortex; renderNCSectionLists();
  e.target.value = '';
});
document.getElementById('ncGalleryUpload')?.addEventListener('change', async (e) => {
  const files = Array.from(e.target.files || []);
  const room = 50 - (NEO?.sections?.privateGallery?.images || []).length;
  for (const f of files.slice(0, room)) {
    await ncUpload('privateGallery', { name: f.name, type: f.type, data: await fileToDataURL(f) });
  }
  if (files.length > room) toast(`Gallery full — added ${room} of ${files.length}`, 'warn');
  e.target.value = '';
});
function bindNCClone(root, key) {
  // Gallery upload — up to 50 images
  const gal = root.querySelector('#ncGalleryUpload');
  if (gal) gal.addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []);
    const room = 50 - (NEO?.sections?.privateGallery?.images || []).length;
    for (const f of files.slice(0, room)) {
      await ncUpload('privateGallery', { name: f.name, type: f.type, data: await fileToDataURL(f) });
    }
    if (files.length > room) toast(`Gallery full — added ${room} of ${files.length}`, 'warn');
    e.target.value = '';
    const d = await api('/api/neocortex'); NEO = d.neocortex;
    renderNCCanvas('ncFullCanvas');
    const list = root.querySelector('#ncGallery');
    if (list) list.innerHTML = (NEO.sections.privateGallery.images || []).map((im) => `<img src="${im.data}" alt="${esc(im.name)}"/>`).join('');
  });
  // Voice upload
  const voice = root.querySelector('#ncVoiceUpload');
  if (voice) voice.addEventListener('change', async (e) => {
    for (const f of Array.from(e.target.files || [])) {
      await ncUpload('howISound', { name: f.name, data: (await fileToDataURL(f)).slice(0, 400000), type: f.type });
    }
    e.target.value = '';
    const d = await api('/api/neocortex'); NEO = d.neocortex;
  });
  // Love video
  const vid = root.querySelector('#ncLoveVideo');
  if (vid) vid.addEventListener('change', async (e) => {
    for (const f of Array.from(e.target.files || [])) {
      await ncUpload('howILove', { name: f.name, type: 'video', data: (await fileToDataURL(f)).slice(0, 200000) });
    }
    e.target.value = '';
    const d = await api('/api/neocortex'); NEO = d.neocortex;
  });
  // E7 upload
  const e7u = root.querySelector('#ncE7Upload');
  if (e7u) e7u.addEventListener('change', async (e) => {
    const cat = root.querySelector('#ncE7Cat')?.value || 'etiquette';
    const cats = { ...(NEO?.sections?.e7?.categories || {}) };
    for (const f of Array.from(e.target.files || [])) {
      cats[cat] = [...(cats[cat] || []), { name: f.name, type: f.type, text: f.name, data: (await fileToDataURL(f)).slice(0, 200000) }];
    }
    await ncSaveSection('e7', { categories: cats });
    e.target.value = '';
  });
  // Journal add
  const jadd = root.querySelector('#ncJournalAdd');
  if (jadd) jadd.addEventListener('click', async () => {
    const t = root.querySelector('#ncJournalText'); const m = root.querySelector('#ncJournalMood');
    if (!t || !t.value.trim()) return;
    await ncUpload('itHappenedToMe', { text: t.value.trim(), mood: m?.value || 'good' });
    t.value = '';
    const d = await api('/api/neocortex'); NEO = d.neocortex;
  });
  // Love add
  const ladd = root.querySelector('#ncLoveAdd');
  if (ladd) ladd.addEventListener('click', async () => {
    const t = root.querySelector('#ncLoveText');
    if (!t || !t.value.trim()) return;
    await ncUpload('howILove', { text: t.value.trim() });
    t.value = '';
    const d = await api('/api/neocortex'); NEO = d.neocortex;
  });
  // E7 add
  const eadd = root.querySelector('#ncE7Add');
  if (eadd) eadd.addEventListener('click', async () => {
    const t = root.querySelector('#ncE7Text'); const c = root.querySelector('#ncE7Cat');
    if (!t || !t.value.trim()) return;
    const cats = { ...(NEO?.sections?.e7?.categories || {}) };
    cats[c.value] = [...(cats[c.value] || []), { text: t.value.trim() }];
    await ncSaveSection('e7', { categories: cats });
    t.value = '';
    const d = await api('/api/neocortex'); NEO = d.neocortex;
  });
}

function renderNCSectionContent(key) {
  const s = NEO?.sections?.[key] || {};
  if (key === 'whoAmI') return ['professional','social','academic','romantic'].map((k) => `<div><b>${k}:</b> ${esc(String(s[k] || ''))}</div>`).join('');
  if (key === 'itHappenedToMe') return (s.entries || []).map((e) => `<div class="${e.mood === 'bad' ? 'bad' : ''}">${e.mood === 'bad' ? '🔴' : '🟢'} ${esc(String(e.text || ''))}</div>`).join('') || '<div>No ledger entries yet</div>';
  if (key === 'howISound') return (s.voiceSamples || []).map((e) => `<div>🎙 ${esc(e.name || 'sample')}</div>`).join('') || '<div>No voice deposits yet</div>';
  if (key === 'howILove') {
    const love = (s.deposits || []).map((e) => `<div>💋 ${esc(String(e.text || ''))}</div>`).join('');
    const vids = (s.videoClips || []).map((e) => `<div>🎬 ${esc(e.name || 'clip')}</div>`).join('');
    return love + vids || '<div>No love deposits yet</div>';
  }
  if (key === 'e7') return Object.entries(s.categories || {}).flatMap(([cat, arr]) => (arr || []).map((e) => `<div>🔷 [${cat}] ${esc(String(e.text || e.name || ''))}</div>`)).join('') || '<div>No E7 deposits yet</div>';
  if (key === 'privateGallery') return (s.images || []).map((e) => `<div>🖼 ${esc(e.name || 'image')}</div>`).join('') || '<div>No images yet (max 50)</div>';
  return '<div>Empty</div>';
}

/* Full-page Neocortex view */
function openNCFull() {
  const v = document.getElementById('ncFullView');
  if (v) v.classList.add('show');
  const up = document.getElementById('ncUpgradesFull');
  if (up) up.innerHTML = (NEO?.upgrades || []).map((u) => `<div><b>${esc(u.id.toUpperCase())} · ${esc(u.name)}</b>${esc(u.desc)}</div>`).join('');
  renderNCCanvas('ncFullCanvas');
}
function closeNCFull() {
  const v = document.getElementById('ncFullView');
  if (v) v.classList.remove('show');
  const f = document.getElementById('ncFullForm'); if (f) f.style.display = 'none';
}
document.getElementById('ncOpenFull')?.addEventListener('click', (e) => { e.stopPropagation(); openNCFull(); });
document.getElementById('ncCanvasWrap')?.addEventListener('click', () => openNCFull());
document.getElementById('ncCloseFull')?.addEventListener('click', closeNCFull);
document.getElementById('ncResetLayout')?.addEventListener('click', () => {
  resetNCPositions(true); resetNCPositions(false);
  renderNCCanvas('ncFullCanvas'); renderNCCanvas('ncCanvas');
  toast('Neocortex nodes re-spread', 'ok');
});
document.getElementById('ncFullBack')?.addEventListener('click', () => {
  const f = document.getElementById('ncFullForm'); if (f) f.style.display = 'none';
});

// Load neocortex when admin opens
const _origOpenAdmin = openAdmin;
openAdmin = async function () { await _origOpenAdmin(); await loadNeocortex(); };

/* ================= KIZZY STUDIO — image + video creation ================= */
let KS_TYPE = 'image';
let KS_REFS = [];

function openStudio() {
  const s = document.getElementById('kizzyStudio');
  if (s) s.classList.add('show');
  renderKSAssets();
}
function closeStudio() {
  const s = document.getElementById('kizzyStudio');
  if (s) s.classList.remove('show');
}

document.getElementById('openKizzyStudio')?.addEventListener('click', openStudio);
document.getElementById('ksClose')?.addEventListener('click', closeStudio);

document.querySelectorAll('.ks-tab').forEach((t) => t.addEventListener('click', () => {
  KS_TYPE = t.dataset.type;
  document.querySelectorAll('.ks-tab').forEach((x) => x.classList.toggle('on', x === t));
  const dur = document.getElementById('ksDurWrap');
  const fr = document.getElementById('ksFramesWrap');
  const model = document.getElementById('ksModel');
  if (KS_TYPE === 'video') {
    if (dur) dur.style.display = '';
    if (fr) fr.style.display = '';
    if (model) model.value = 'diffusion/svd';
  } else {
    if (dur) dur.style.display = 'none';
    if (fr) fr.style.display = 'none';
    if (model) model.value = 'diffusion/juggernaut-xl-v10';
  }
}));

document.getElementById('ksDuration')?.addEventListener('input', (e) => {
  const v = document.getElementById('ksDurVal'); if (v) v.textContent = e.target.value + 's';
});
document.getElementById('ksFrames')?.addEventListener('input', (e) => {
  const v = document.getElementById('ksFramesVal'); if (v) v.textContent = e.target.value;
});

document.getElementById('ksRef')?.addEventListener('change', async (e) => {
  for (const f of Array.from(e.target.files || [])) {
    const d = await fileToDataURL(f);
    KS_REFS.push({ name: f.name, data: d });
  }
  e.target.value = '';
  const box = document.getElementById('ksRefs');
  if (box) box.innerHTML = KS_REFS.map((r, i) => `<img src="${r.data}" title="${esc(r.name)}" data-i="${i}"/>`).join('');
});

async function ksGenerate() {
  const btn = document.getElementById('ksGenerate');
  const status = document.getElementById('ksStatus');
  const prompt = (document.getElementById('ksPrompt')?.value || '').trim();
  if (!prompt) { if (status) status.textContent = 'Enter a prompt first.'; return; }
  if (btn) { btn.disabled = true; btn.textContent = '⏳ RENDERING…'; }
  if (status) status.textContent = KS_TYPE === 'video' ? 'Rendering video on Storyville… (30–60s)' : 'Generating image on Storyville…';

  try {
    let r;
    // Ratio + quality come from the controls (were hardcoded 512/12 steps before).
    const [rw, rh] = (document.getElementById('ksRatio')?.value || '1024x1024').split('x').map(Number);
    const steps = ({ draft: 12, high: 30, max: 40 })[document.getElementById('ksQuality')?.value || 'high'] || 30;
    if (KS_TYPE === 'video') {
      r = await api('/api/diffusion/video', { method: 'POST', body: {
        prompt, width: Math.min(rw, 1024), height: Math.min(rh, 768),
        frames: Number(document.getElementById('ksFrames')?.value || 8),
        fps: 6,
      }});
    } else {
      r = await api('/api/diffusion/generate', { method: 'POST', body: { prompt, width: rw, height: rh, steps, cfg: 7 } });
    }
    if (r?.ok) {
      const name = r.video || r.image;
      if (status) status.textContent = `✅ Created ${name}`;
      // Show in results
      const res = document.getElementById('ksResults');
      if (res) {
        const empty = res.querySelector('.ks-empty'); if (empty) empty.remove();
        const isVid = /\.(webp|mp4|webm)$/i.test(name);
        const card = document.createElement('div');
        card.className = 'ks-result-card';
        card.innerHTML = `${isVid ? `<video src="${r.url}" autoplay loop muted playsinline></video>` : `<img src="${r.url}" alt="creation"/>`}
          <div class="ks-card-actions">
            <button data-save="${esc(name)}">💾 SAVE</button>
            <button data-del="${esc(name)}" class="del">✕ DELETE</button>
          </div>`;
        res.prepend(card);
        // Click a creation → load it into the center preview (Directors View)
        card.addEventListener('click', (e) => {
          if (e.target.closest('button')) return;
          if (typeof window.showMeAutoLoad === 'function') { closeStudio(); window.showMeAutoLoad(r.url); }
        });
        card.querySelector('[data-save]')?.addEventListener('click', () => ksSave(name));
        card.querySelector('[data-del]')?.addEventListener('click', () => ksDelete(name));
      }
      renderKSAssets();
    } else {
      if (status) status.textContent = '⚠ ' + (r?.error || 'generation failed');
    }
  } catch (e) {
    if (status) status.textContent = 'Error: ' + e.message;
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '⚡ GENERATE'; }
  }
}

async function ksSave(name) {
  const s = await api('/api/gallery/save', { method: 'POST', body: { name } });
  const st = document.getElementById('ksGalleryStatus');
  if (st) st.textContent = s.ok ? `Saved permanently (${s.count} items)` : (s.error || 'save failed');
  renderKSAssets();
}
async function ksDelete(name) {
  const s = await api('/api/gallery/delete', { method: 'POST', body: { name } });
  if (s.ok) {
    const st = document.getElementById('ksGalleryStatus'); if (st) st.textContent = `Deleted ${name}`;
    renderKSAssets();
  }
}

async function renderKSAssets(filter = window.__ksAssetFilter || 'all') {
  try {
    const d = await api('/api/diffusion/outputs');
    let files = d.files || [];
    if (filter === 'image') files = files.filter((f) => /\.(png|jpe?g|webp)$/i.test(f.name));
    else if (filter === 'video') files = files.filter((f) => /\.(mp4|webm|mov)$/i.test(f.name));
    files = files.slice(0, 20); // 20-box grid
    const box = document.getElementById('ksAssets');
    const cnt = document.getElementById('ksAssetCount');
    if (cnt) cnt.textContent = files.length;
    if (box) box.innerHTML = files.map((f, i) => {
      const isVid = /\.(mp4|webm|mov)$/i.test(f.name);
      return `<div data-name="${esc(f.name)}"><span class="ks-cell-num">${i+1}</span>${isVid ? `<video src="${f.url}" muted loop autoplay playsinline/>` : `<img src="${f.url}"/>`}</div>`;
    }).join('') || '<div style="grid-column:1/-1;color:#555;font-size:10px">Empty — generate to fill</div>';
  } catch {}
}

document.querySelectorAll('.ks-asset-tabs button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('.ks-asset-tabs button').forEach((x) => x.classList.toggle('on', x === b));
  window.__ksAssetFilter = b.dataset.a || 'all';
  renderKSAssets(window.__ksAssetFilter);
}));
document.getElementById('ksGenerate')?.addEventListener('click', ksGenerate);
document.getElementById('ksPrompt')?.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ksGenerate(); } });
document.getElementById('ksSaveAll')?.addEventListener('click', async () => {
  const d = await api('/api/diffusion/outputs');
  let n = 0;
  for (const f of (d.files || []).slice(0, 20)) { const r = await api('/api/gallery/save', { method: 'POST', body: { name: f.name } }); if (r.ok) n++; }
  const st = document.getElementById('ksGalleryStatus'); if (st) st.textContent = `Saved ${n} items permanently`;
});
document.getElementById('ksUsbCopy')?.addEventListener('click', async () => {
  const mount = prompt('USB mount path (absolute), e.g. /media/nola2027/USB:', '');
  if (!mount) return;
  const r = await api('/api/gallery/usb', { method: 'POST', body: { path: mount } });
  const st = document.getElementById('ksGalleryStatus');
  if (st) st.textContent = r.ok ? `Mirrored ${r.copied} files to ${r.target} (nothing wiped)` : (r.error || 'USB copy failed');
});
document.getElementById('ksClearTrash')?.addEventListener('click', async () => {
  const name = prompt('Exact filename to delete from gallery:', '');
  if (!name) return;
  await ksDelete(name);
});

boot();

loadDiffCaps();

/* ── buttons that had no handler until 2026-11-27 ── */
$('#modelBtn')?.addEventListener('click', async () => {
  await health();
  document.getElementById('kzTools')?.classList.contains('on') || document.getElementById('kzTools')?.click();
  const sel = $('#modelSelect');
  sel?.focus();
  toast(`Active model: ${$('#modelName').textContent}`, 'ok');
});
$('#adminSaveBtn')?.addEventListener('click', saveAdmin);
$('#showMeVideoBtn')?.addEventListener('click', async () => {
  const btn = $('#showMeVideoBtn'), status = $('#showMeStatus'), input = $('#showMePrompt');
  const prompt = input?.value.trim();
  if (!prompt) return input?.focus();
  const note = (t, cls = 'busy') => { if (status) { status.textContent = t; status.className = `vcShowMeStatus ${cls}`; } else toast(t, cls === 'err' ? 'err' : 'ok'); };
  btn.disabled = true;
  note('Rendering a video on the free engine…');
  try {
    /* Always a free engine from this button: Lite takes text, or a reference picture if one is attached. */
    const r = await api('/api/diffusion/video', { method: 'POST', body: { prompt, engine: 'lite', flagship: false, firstImage: window.REF_IMAGES?.[0]?.dataUrl, width: 16, height: 9 } });
    if (!r?.ok) throw new Error(r?.error || 'unknown');
    note(`Video ready · ${r.video}`, 'ok');
    input.value = '';
    window.showMeAutoLoad?.(r.url);
  } catch (e) { note('Error: ' + e.message, 'err'); }
  btn.disabled = false;
});
document.querySelectorAll('.ks-nav').forEach((b) => b.addEventListener('click', () => {
  const where = b.dataset.ks;
  document.querySelectorAll('.ks-nav').forEach((x) => x.classList.toggle('on', x === b));
  if (where === 'neocortex') { closeStudio(); window.openNeocortex?.(); return; }
  if (where === 'images' || where === 'videos') document.querySelector(`.ks-tab[data-type="${where === 'videos' ? 'video' : 'image'}"]`)?.click();
  if (where === 'gallery') { renderKSAssets(); document.getElementById('ksAssets')?.scrollIntoView({ behavior: 'smooth' }); return; }
  document.getElementById('ksPrompt')?.focus();
}));

/* ── build trace + file changes (live, as the agent works) ───────────────────── */
const BUILD_TRACE = [];
const BUILD_FILES = new Map();

function renderBuildTrace() {
  const box = document.getElementById('buildTrace');
  if (!box) return;
  if (!BUILD_TRACE.length) {
    box.innerHTML = '<div class="buildTraceEmpty">Start a build — the agent\'s steps appear here as they happen.</div>';
    return;
  }
  box.innerHTML = BUILD_TRACE.map((s) => `
    <div class="buildStep ${s.kind || ''}">
      <b>${esc(s.name)}</b>
      ${s.detail ? `<div><small>${esc(s.detail)}</small></div>` : ''}
    </div>
  `).join('');
  box.scrollTop = box.scrollHeight;
}

function renderBuildFiles() {
  const box = document.getElementById('buildFiles');
  if (!box) return;
  if (!BUILD_FILES.size) {
    box.innerHTML = '<div class="buildFilesEmpty">No files changed yet.</div>';
    return;
  }
  box.innerHTML = Array.from(BUILD_FILES.entries()).map(([path, info]) => `
    <div class="buildFile" onclick="openBuildFile('${esc(path)}')">
      <span>${esc(path.split('/').pop())}</span>
      <span class="badge ${info.kind}">${info.kind}</span>
    </div>
  `).join('');
}

function addBuildStep(name, kind, detail) {
  BUILD_TRACE.push({ name, kind, detail, at: Date.now() });
  renderBuildTrace();
}

function addBuildFile(path, kind) {
  BUILD_FILES.set(path, { kind, at: Date.now() });
  renderBuildFiles();
}

function openBuildFile(path) {
  // Switch to Files tab and load the file
  setTab('files');
  const dir = path.split('/').slice(0, -1).join('/') || '.';
  document.getElementById('filePath').value = dir;
  loadFiles(dir);
  // Try to open the file after a short delay
  setTimeout(() => {
    const items = document.querySelectorAll('#fileList .fileItem');
    items.forEach((el) => {
      if (el.textContent.trim() === path.split('/').pop()) el.click();
    });
  }, 300);
}

function clearBuildState() {
  BUILD_TRACE.length = 0;
  BUILD_FILES.clear();
  renderBuildTrace();
  renderBuildFiles();
}

/* ── design tokens (per-project, persisted to localStorage) ──────────────────── */
function loadDesignTokens() {
  const projectId = S.projectId || 'default';
  const key = `kizzy.tokens.${projectId}`;
  const saved = JSON.parse(localStorage.getItem(key) || '{}');
  const el = (id) => document.getElementById(id);
  if (el('tokenPrimary')) el('tokenPrimary').value = saved.primary || '#d6a84b';
  if (el('tokenBg')) el('tokenBg').value = saved.bg || '#0c0a11';
  if (el('tokenFont')) el('tokenFont').value = saved.font || 'Inter,system-ui,sans-serif';
  if (el('tokenRadius')) {
    el('tokenRadius').value = saved.radius || 14;
    if (el('tokenRadiusVal')) el('tokenRadiusVal').textContent = (saved.radius || 14) + 'px';
  }
}

function saveDesignTokens() {
  const projectId = S.projectId || 'default';
  const key = `kizzy.tokens.${projectId}`;
  const el = (id) => document.getElementById(id);
  const tokens = {
    primary: el('tokenPrimary')?.value || '#d6a84b',
    bg: el('tokenBg')?.value || '#0c0a11',
    font: el('tokenFont')?.value || 'Inter,system-ui,sans-serif',
    radius: Number(el('tokenRadius')?.value || 14),
  };
  localStorage.setItem(key, JSON.stringify(tokens));
}

function getDesignTokens() {
  const projectId = S.projectId || 'default';
  const key = `kizzy.tokens.${projectId}`;
  return JSON.parse(localStorage.getItem(key) || '{}');
}

// Bind events
document.getElementById('tokenPrimary')?.addEventListener('change', saveDesignTokens);
document.getElementById('tokenBg')?.addEventListener('change', saveDesignTokens);
document.getElementById('tokenFont')?.addEventListener('change', saveDesignTokens);
document.getElementById('tokenRadius')?.addEventListener('input', (e) => {
  const val = document.getElementById('tokenRadiusVal');
  if (val) val.textContent = e.target.value + 'px';
  saveDesignTokens();
});

// Load tokens when project changes
const origOpenProject = typeof openProject === 'function' ? openProject : null;
if (origOpenProject) {
  window.openProject = function() {
    origOpenProject.apply(this, arguments);
    setTimeout(loadDesignTokens, 100);
  };
}

/* ── collapsible panes ───────────────────────────────────────────────────────── */
function togglePane(paneId) {
  const pane = document.getElementById(paneId);
  if (!pane) return;
  pane.classList.toggle('collapsed');
  const collapsed = pane.classList.contains('collapsed');
  localStorage.setItem(`kizzy.pane.${paneId}.collapsed`, collapsed ? '1' : '0');
}

// Bind collapse buttons
document.getElementById('chatCollapseBtn')?.addEventListener('click', () => togglePane('chatpane'));
document.getElementById('voiceCollapseBtn')?.addEventListener('click', () => togglePane('voicepane'));

// Restore collapsed state on load
function restorePaneStates() {
  ['chatpane', 'voicepane'].forEach((id) => {
    const collapsed = localStorage.getItem(`kizzy.pane.${id}.collapsed`) === '1';
    const pane = document.getElementById(id);
    if (pane && collapsed) pane.classList.add('collapsed');
  });
}
restorePaneStates();

/* ── design mode (generate UI artifacts) ─────────────────────────────────────── */
document.getElementById('kcDesign')?.addEventListener('click', () => {
  window.CREATE_KIND = 'chat';
  S.expert = 'task';
  const input = document.getElementById('input');
  if (input) {
    input.value = 'Design a UI: ';
    input.placeholder = 'Describe the interface you want — layout, colors, components…';
    input.focus();
  }
  toast('Design mode: describe the UI you want', 'ok');
});
