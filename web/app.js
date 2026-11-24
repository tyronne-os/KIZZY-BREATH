/* ── KIZZY client ─────────────────────────────────────────────── */
'use strict';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const S = {
  settings: null,
  messages: [],
  mode: 'chat',
  streaming: false,
  abortCtrl: null,
  voices: [],
  tab: 'preview',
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
  projectId: 'default',
  view: 'home',
  projects: [],
  chats: [],
  activeChatId: null,
  clock: null,
};

// persistence
const STORE_KEY = 'kizzy.session.v1';
function saveSession(){
  try{
    localStorage.setItem(STORE_KEY, JSON.stringify({
      messages: S.messages,
      mode: S.mode,
      projectId: S.projectId,
      activeChatId: S.activeChatId,
      view: S.view,
      expert: S.expert,
      tokens: S.tokens
    }));
  }catch{}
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
    if(data.tokens) S.tokens = data.tokens;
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
  return t.replace(/```[\s\S]*?```/g, ' code block ').replace(/[*_#>`]/g, '').slice(0, 900);
}

/* ── boot ──────────────────────────────────────────────────── */
async function boot() {
  loadSession();
  await Promise.all([loadSettings(), loadVoices(), health(), loadExperts(), loadSkills(), loadChatStore()]);
  wireUI();
  renderMessages();
  setInterval(tickClock, 30000);
  setInterval(health, 12000);
  setInterval(pollGitStatus, 5000);
  pollGitStatus();
  if (!S.settings?.onboarded) openAdmin();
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
    $('#engineDot').className = 'dot ' + (ok ? 'on' : 'err');
    const model = h.model || h.localai?.models?.[0] || 'no model';
    $('#modelName').textContent = model;
    $('#sEngine').innerHTML = `<i class="led ${ok ? 'on' : 'err'}"></i>${ok ? 'engine live' : 'engine down'}`;
    $('#sModel').textContent = ok ? `${h.localai.models.length} model${h.localai.models.length === 1 ? '' : 's'} · ${h.localai.ms}ms` : (h.localai?.error || '');
    $('#sRam').textContent = `${(h.ram.free / 1e9).toFixed(1)}G free / ${(h.ram.total / 1e9).toFixed(0)}G`;
    const p = h.permissions || {};
    const on = ['shell', 'write', 'browser', 'external'].filter((k) => p[k]);
    $('#sPerms').textContent = 'perms: ' + (on.length ? on.join(' · ') : 'local-only');
    if (h.clock) { S.clock = h.clock; tickClock(); }
    setStealthUI(h.stealth === true);
    $('#workPill').textContent = ok ? 'ready' : 'engine down';
  } catch (e) {
    $('#engineDot').className = 'dot err';
    $('#modelName').textContent = 'engine unreachable';
    $('#sEngine').innerHTML = '<i class="led err"></i>engine down';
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
  const p = Math.max(18, Math.min(62, parseFloat(pct) || 25));
  $('#chatpane').style.flexBasis = p + '%';
  $('#presetBtn').textContent = `${Math.round(p)} / ${Math.round(100 - p)}`;
  localStorage.setItem('kizzy.split', String(p));
}

function initDivider() {
  const d = $('#divider');
  let dragging = false;
  d.addEventListener('pointerdown', (e) => {
    dragging = true; d.classList.add('drag'); d.setPointerCapture(e.pointerId);
    document.body.style.cursor = 'col-resize';
  });
  d.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const rect = $('#split').getBoundingClientRect();
    applySplit(((e.clientX - rect.left) / rect.width) * 100);
  });
  d.addEventListener('pointerup', () => {
    dragging = false; d.classList.remove('drag'); document.body.style.cursor = '';
  });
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

/* ── chat ──────────────────────────────────────────────────── */
function renderMessages() {
  const box = $('#messages');
  if (S.view === 'home' || (!S.activeChatId && !S.messages.length)) {
    renderChatHome();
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

async function send() {
  const input = $('#input');
  const text = input.value.trim();
  if (!text || S.streaming) return;
  input.value = ''; autosize();
  const files = S.attachments.map((a) => ({ name: a.name, type: a.type, size: a.size, isText: a.isText, data: a.data }));
  S.attachments = [];
  renderAttachments();

  if (!S.activeChatId) await newChat(S.projectId || 'default');
  const active = S.chats.find((c) => c.id === S.activeChatId);
  if (active && active.title === 'New chat') active.title = localTitle(text);
  S.view = 'thread';
  S.projectId = active?.projectId || S.projectId;

  S.messages.push({ role: 'user', content: text });
  S.messages.push({ role: 'assistant', content: '', streaming: true, tools: [] });
  renderMessages();
  S.streaming = true;
  $('#sendBtn').disabled = true;
  S.abortCtrl = new AbortController();

  const history = S.messages
    .filter((m) => m.content && !m.streaming)
    .slice(-12)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 6000) }));

  const endpoint = S.mode === 'chat' ? '/api/chat' : '/api/agent';
  const payload = {
    messages: history,
    files,
    expert: S.expert,
    model: S.settings?.model || undefined,
    temperature: S.settings?.temperature,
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
      const chunks = S.mode !== 'chat' ? buf.split('\n') : buf.split('\n\n');
      buf = chunks.pop() || '';
      for (const raw of chunks) {
        const line = raw.trim();
        if (!line) continue;
        let obj;
        try {
          obj = JSON.parse(S.mode !== 'chat' ? line : line.replace(/^data:\s*/, ''));
        } catch { continue; }

        if (obj.type === 'delta' && obj.text) {
          cur().content += obj.text;
          updateLastMessage();
        } else if (obj.type === 'tool') {
          cur().tools.push({ name: obj.name, args: obj.args });
          updateLastMessage();
        } else if (obj.type === 'tool_result') {
          const t = cur().tools[cur().tools.length - 1];
          if (t) { t.ok = obj.ok; t.output = typeof obj.output === 'string' ? obj.output : JSON.stringify(obj.output); }
          updateLastMessage();
        } else if (obj.type === 'usage') {
          S.tokens += obj.usage.total_tokens || 0;
          $('#tokens').textContent = `${S.tokens} tok`;
        } else if (obj.type === 'error') {
          cur().content += (cur().content ? '\n\n' : '') + `⚠ ${obj.message}`;
          updateLastMessage();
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
    if ($('#autoSpeak').checked && cur.content) speak(stripForSpeech(cur.content));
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
  box.innerHTML = S.attachments.map((a, i) => `
    <div class="attachment">
      <span class="attName">📎 ${esc(a.name)}</span>
      <button class="attRemove" onclick="removeAttachment(${i})">✕</button>
    </div>`).join('');
}

function removeAttachment(i) {
  S.attachments.splice(i, 1);
  renderAttachments();
}

async function handleFileSelect(e) {
  const files = Array.from(e.target.files || []);
  if (!files.length) return;
  for (const f of files) {
    if (f.size > 5 * 1024 * 1024) {
      toast(`File too large: ${f.name} (max 5 MB)`, 'err');
      continue;
    }
    const ab = await f.arrayBuffer();
    const bytes = new Uint8Array(ab);
    let data = '';
    const isText = /text\/*|json|javascript|html|css|py|md|sh|yaml|yml/.test(f.type) || /\.(txt|json|js|html|css|py|md|sh|yaml|yml|cpp|h|rs|go|java|ts)$/i.test(f.name);
    if (isText) {
      const dec = new TextDecoder();
      data = dec.decode(bytes);
    } else {
      data = btoa(String.fromCharCode(...bytes));
    }
    S.attachments.push({ name: f.name, type: f.type, data, isText, size: f.size });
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
    $('#modePill').textContent = S.mode;
  } catch {}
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
  const sel = $('#expertSelect');
  if (!sel || !S.experts.length) return;
  sel.innerHTML = S.experts.map((e) =>
    `<option value="${e.id}" ${e.id === S.expert ? 'selected' : ''}>${e.label}</option>`
  ).join('');
}

async function loadSkills() {
  try {
    const res = await fetch('/api/skills');
    if (!res.ok) return;
    const d = await res.json();
    S.skills = d.skills || [];
  } catch {}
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
    task: 'admin jobs · agent', 
    work: 'build · engineer', 
    tj: 'chill · companion', 
    research: 'deep research · synthesis',
    write: 'writing · creative',
    beryl: 'beryl neocortex · attachment mode'
  };
  $('#modeBtn').textContent = labels[S.mode];
  $('#modeBtn').classList.toggle('on', S.mode !== 'chat');
  $('#modeDot').classList.toggle('agent', S.mode !== 'chat' && S.mode !== 'tj' && S.mode !== 'beryl');
  $('#modeDot').classList.toggle('tj', S.mode === 'tj' || S.mode === 'beryl');
  $('#modePill').textContent = S.mode;
  $('#modePill').title = descs[S.mode];
  toast(`${S.mode.toUpperCase()} mode — ${descs[S.mode]}`);
}

/* ── voice ─────────────────────────────────────────────────── */
let audioEl = null;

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
    // fallback: browser speech synthesis
    try {
      const u = new SpeechSynthesisUtterance(text);
      const v = speechSynthesis.getVoices().find((x) => /female|samantha|zira|aria|jenny|google uk english female/i.test(x.name));
      if (v) u.voice = v;
      u.rate = 1.0; u.pitch = 1.05;
      speechSynthesis.speak(u);
      toast('Kokoro unavailable — using Chrome voice', '');
    } catch {
      toast('Voice failed: ' + e.message, 'err');
    }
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
  if (name === 'files') loadFiles($('#filePath').value);
  if (name === 'browser') refreshBrowserShot();
  if (name === 'builder') loadBuilderStatus();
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
  $('#kaggleKaggleKey').value = k.kaggleApiKey || 'KGAT_14ac6af48700f59330cbcb6bbdd76a71';
  $('#kaggleNgrokToken').value = k.ngrokToken || '3Kk1BHuu8VM7YG8Ecw93yXKWboK_2WLtKviPseuMkGmSoD1E';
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
      kaggleApiKey: $('#kaggleKaggleKey').value.trim() || 'KGAT_14ac6af48700f59330cbcb6bbdd76a71',
      ngrokToken: $('#kaggleNgrokToken').value.trim() || '3Kk1BHuu8VM7YG8Ecw93yXKWboK_2WLtKviPseuMkGmSoD1E',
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
  $('#adminUncensored').checked = !!(s.kizzyPersona || s.kizzySkills);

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

  $('#sendBtn').addEventListener('click', send);
  $('#input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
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

  $('#expertSelect').addEventListener('change', (e) => saveExpert(e.target.value));

  $('#chatsBtn').addEventListener('click', async () => {
    persistActiveChat();
    await loadChatStore();
    S.view = 'home';
    renderMessages();
  });
  $('#newChatBtn').addEventListener('click', () => newChat());

  $('#presetBtn').addEventListener('click', () => {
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
    $('#sectionKaggle').style.display = (e.target.value === 'kaggle') ? 'block' : 'none';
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
      const r = await api('/api/kaggle/status');
      if (r.baseUrl) {
        $('#kaggleBaseUrl').value = r.baseUrl;
        $('#kaggleModel').value = r.model || 'huihui_ai/qwen2.5-abliterate:3b';
        $('#kaggleComfyUrl').value = r.comfyuiUrl || '';
        $('#kaggleApiKey').value = 'ollama';
        $('#kaggleKaggleKey').value = r.kaggleApiKey || 'KGAT_14ac6af48700f59330cbcb6bbdd76a71';
        $('#kaggleNgrokToken').value = r.ngrokToken || '3Kk1BHuu8VM7YG8Ecw93yXKWboK_2WLtKviPseuMkGmSoD1E';
        status.textContent = `✅ Auto-discovered: ${r.baseUrl}`;
        status.style.color = 'var(--ok)';
      } else {
        status.textContent = '⚠️ No tunnel_info.json found — run the Kaggle notebook first';
        status.style.color = 'var(--amber)';
      }
    } catch (e) {
      status.textContent = `❌ ${e.message}`;
      status.style.color = 'var(--danger)';
    }
  });

  $('#previewGo').addEventListener('click', () => { $('#previewFrame').src = $('#previewUrl').value; });
  $('#previewReload').addEventListener('click', () => { const f = $('#previewFrame'); f.src = f.src; });
  $('#previewUrl').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#previewGo').click(); });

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
  $$('.admin-tab').forEach((t) => t.addEventListener('click', () => setAdminTab(t.dataset.adminTab)));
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
};

async function vcStart() {
  if (vc.active) return;
  vc.expert = $('#vcExpert').value;
  vc.handsFree = $('#vcHandsFree').checked;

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
    if (!vc.active || vc.speaking) return;
    const input = e.inputBuffer.getChannelData(0);
    const rms = Math.sqrt(input.reduce((sum, s) => sum + s * s, 0) / input.length);
    $('#vcListening').textContent = rms > vc.vadThreshold ? '🎙️ Active' : '👂 Waiting';
    $('#vcListening').className = 'vcVal ' + (rms > vc.vadThreshold ? 'active' : '');

    if (rms > vc.vadThreshold) {
      vc.silentChunks = 0;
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
  vcAddTranscript('system', 'Voice chat started · ' + (vc.handsFree ? 'Hands-free' : 'Push-to-talk') + ' · Expert: ' + vc.expert);

  /* connect to voice server for TTS */
  vcConnectVoice();
}

function vcStop() {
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

function vcConnectVoice() {
  const wsUrl = `ws://${location.host}/api/voice/stream?expert=${vc.expert}`;
  vc.ws = new WebSocket(wsUrl);
  vc.ws.binaryType = 'arraybuffer';

  vc.ws.onopen = () => console.log('Voice WS connected');
  vc.ws.onclose = () => { if (vc.active && vc.handsFree) setTimeout(vcConnectVoice, 1000); };
  vc.ws.onerror = (e) => console.error('Voice WS error', e);

  vc.ws.onmessage = async (event) => {
    if (event.data instanceof ArrayBuffer) {
      await vcPlayAudio(event.data);
    } else {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'transcript') {
          vcAddTranscript('user', msg.text);
          vcProcessUserMessage(msg.text);
        } else if (msg.type === 'tool_call') {
          vcLogTool(msg.name, msg.args, 'pending');
        } else if (msg.type === 'tool_result') {
          vcLogTool(msg.name, msg.args, msg.ok ? 'done' : 'error', msg.output);
        }
      } catch {}
    }
  };
}

async function vcPlayAudio(arrayBuffer) {
  vc.speaking = true;
  $('#vcSpeaking').textContent = '🔊 Speaking';
  $('#vcSpeaking').className = 'vcVal busy';
  $('#vcDot').classList.add('busy');

  try {
    const audioCtx = new AudioContext({ sampleRate: 24000 });
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
    const source = audioCtx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(audioCtx.destination);
    source.start();
    await new Promise(r => source.onended = r);
  } catch (e) {
    console.error('Audio play error', e);
  }

  vc.speaking = false;
  $('#vcSpeaking').textContent = '—';
  $('#vcSpeaking').className = 'vcVal';
  $('#vcDot').classList.remove('busy');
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

boot();
