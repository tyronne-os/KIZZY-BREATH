/* Kizzy Vanity Studio: runs inside Kizzy's preview pane and talks to the same local server. */
'use strict';
const $ = (s) => document.querySelector(s);
const S = { engine: 'lite', view: 'create', projectId: 'default', projects: [], studio: {}, ref: null, files: [], dir: '.', jobs: {} };
const isVideo = (n) => /\.(mp4|webm)$/i.test(n);
const isImage = (n) => /\.(png|jpe?g|webp)$/i.test(n);
const viewUrl = (n) => `/api/diffusion/view/${encodeURIComponent(n)}`;
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};

async function api(path, method = 'GET', body) {
  const r = await fetch(path, { method, headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.ok === false) throw new Error(d.error || `HTTP ${r.status}`);
  return d;
}
function el(tag, props = {}, ...kids) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}
function say(id, text, err = false) { const n = $(id); n.textContent = text; n.classList.toggle('err', err); }
const guard = (id, fn) => async (...a) => { try { await fn(...a); } catch (e) { say(id, e.message || String(e), true); } };

/* ───────── projects ───────── */
const pdata = () => (S.studio[S.projectId] ||= {});
const savePdata = async (patch) => {
  Object.assign(pdata(), patch);
  await api(`/api/studio/project/${S.projectId}`, 'PUT', patch);
};
async function loadProjects() {
  const [c, st] = await Promise.all([api('/api/chats'), api('/api/studio')]);
  S.projects = c.projects || [];
  S.studio = st.projects || {};
  const wanted = store.get('beryl.project');
  S.projectId = S.projects.some((p) => p.id === wanted) ? wanted : (S.projects.find((p) => p.id === 'default') || S.projects[0] || { id: 'default' }).id;
  $('#project').replaceChildren(...S.projects.map((p) => el('option', { value: p.id, textContent: p.name, selected: p.id === S.projectId })));
  openProject();
}
function openProject() {
  store.set('beryl.project', S.projectId);
  $('#script').value = pdata().script || '';
  $('#shots').replaceChildren();
  S.dir = pdata().folder || '.';
  $('#pDelete').disabled = S.projectId === 'default';
  $('#project').value = S.projectId;
  const latest = (pdata().assets || [])[0];
  if (latest) stageShow('#stage', latest);
  else $('#stage').replaceChildren(el('div', { className: 'empty', textContent: 'Your render appears here' }));
  drawStrip();
  say('#note', '');
  if (S.view === 'assets') renderAssets();
  if (S.view === 'code') loadTree();
}
function drawStrip() {
  $('#strip').replaceChildren(...(pdata().assets || []).slice(0, 40).map((n) => {
    const b = el('button', { title: n, type: 'button' }, isVideo(n) ? el('video', { src: `${viewUrl(n)}#t=0.5`, muted: true, preload: 'metadata' }) : el('img', { src: viewUrl(n), alt: n }));
    b.onclick = () => stageShow('#stage', n);
    return b;
  }));
}
async function switchProject(id) {
  S.projectId = id;
  openProject();
  applyState(await api('/api/vanity/select', 'POST', { projectId: id }), true);
}
$('#project').onchange = guard('#note', async (e) => switchProject(e.target.value));

/* Names and confirmations stay inside the page: browser pop-ups are blocked in some panes. */
function ask(label, value, ok, needsName = true) {
  $('#pForm').hidden = false;
  $('#pAsk').textContent = label;
  $('#pName').hidden = !needsName;
  $('#pName').value = value;
  (needsName ? $('#pName') : $('#pOk')).focus();
  $('#pForm').onsubmit = guard('#note', async (e) => {
    e.preventDefault();
    const name = $('#pName').value.trim();
    if (needsName && !name) return;
    $('#pForm').hidden = true;
    await ok(name);
  });
}
$('#pCancel').onclick = () => { $('#pForm').hidden = true; };
$('#pNew').onclick = () => ask('New project name', '', async (name) => {
  const d = await api('/api/projects', 'POST', { name });
  await loadProjects();
  await switchProject(d.project.id);
  say('#note', `New project: ${d.project.name}`);
});
$('#pRename').onclick = () => ask('Rename project', S.projects.find((p) => p.id === S.projectId)?.name || '', async (name) => {
  await api(`/api/projects/${S.projectId}`, 'PATCH', { name });
  await loadProjects();
});
$('#pClear').onclick = () => ask('Empty this shot? Renders are kept.', '', async () => {
  applyState(await api('/api/vanity/clear', 'POST', {}), true);
  S.studio = (await api('/api/studio')).projects || {};
  $('#script').value = ''; $('#shots').replaceChildren(); refreshLabels();
  say('#note', 'Cleared. Your renders are still here.');
}, false);
$('#pDelete').onclick = () => ask('Delete this project? Renders stay on disk.', '', async () => {
  await api(`/api/projects/${S.projectId}`, 'DELETE');
  store.set('beryl.project', 'default');
  await loadProjects();
  await switchProject(S.projectId);
}, false);

/* ───────── the shot is shared with Kizzy: what either of you changes shows up for both ───────── */
const FIELDS = { prompt: 'value', ratio: 'value', seconds: 'value', filmMode: 'value', seed: 'value', audio: 'checked', upscale: 'checked', negative: 'value' };
let rev = 0, refName = '', saving = null;
function readShot() {
  const shot = { engine: S.engine, ref: refName };
  for (const [id, prop] of Object.entries(FIELDS)) shot[id] = $(`#${id}`)[prop];
  shot.seconds = Number(shot.seconds); shot.seed = Number(shot.seed);
  return shot;
}
function shareShot(extra = {}) {
  clearTimeout(saving);
  const send = async () => {
    saving = null;
    const st = await api('/api/vanity/shot', 'POST', { ...readShot(), ...extra }).catch((e) => say('#note', e.message, true));
    if (!st) return;
    rev = st.rev; refName = st.shot.ref;
    (S.studio[st.projectId] ||= {}).shot = st.shot;
  };
  if ('refData' in extra) return send();
  saving = setTimeout(send, 600);
}
async function applyState(st, force = false) {
  if (!st || (!force && (saving || st.rev === rev))) { if (st) drawTerm(st.log); return; }
  rev = st.rev;
  if (!S.projects.some((p) => p.id === st.projectId)) await loadProjects();
  S.studio = (await api('/api/studio')).projects || {};
  if (st.projectId !== S.projectId) { S.projectId = st.projectId; openProject(); }
  else drawStrip();
  for (const [id, prop] of Object.entries(FIELDS)) {
    const node = $(`#${id}`);
    if (document.activeElement !== node) node[prop] = st.shot[id];
  }
  S.engine = st.shot.engine;
  if (st.shot.ref !== refName) { refName = st.shot.ref; showRef(refName ? `/api/vanity/ref/${refName}` : null); }
  refreshLabels();
  drawTerm(st.log);
  for (const [id, j] of Object.entries(st.jobs || {})) {
    if (j.status !== 'rendering' || S.jobs[id]) continue;
    S.jobs[id] = { project: j.project, label: j.label, done: j.done, total: j.total, saved: [...j.saved] };
    saveJobs(); drawJobs(); watch(id);
  }
}
/* No terminal: when Kizzy works the studio by voice, her changes land in the controls, and her
   latest line shows once in the quiet status line under the prompt. */
let termSeen = null;
function drawTerm(log = []) {
  const last = log.length ? log[log.length - 1] : null;
  const key = last ? `${log.length}:${last.at}` : '';
  if (key === termSeen) return;
  const first = termSeen === null;
  termSeen = key;
  if (!first && last?.who === 'kizzy' && Date.now() - last.at < 60000) say('#note', `Kizzy: ${last.text}`);
}
$('#continueLast').onclick = guard('#note', async () => {
  const r = await api('/api/vanity/say', 'POST', { text: 'continue from the last frame' });
  say('#note', r.say);
  applyState(await api('/api/vanity'), true);
});
for (const id of Object.keys(FIELDS)) $(`#${id}`).addEventListener('input', () => shareShot());

/* ───────── views and mode ───────── */
const TITLES = { create: 'What are we shooting today?', script: 'Script Studio', image: 'Image Edit', assets: 'Assets', code: 'Code', backend: 'The Lab' };
function show(view) {
  S.view = view;
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('on', v.id === `v-${view}`));
  document.querySelectorAll('#nav button').forEach((b) => b.classList.toggle('on', b.dataset.view === view));
  $('#title').textContent = TITLES[view];
  if (view === 'assets') renderAssets();
  if (view === 'code') loadTree();
  if (view === 'backend' && !$('#backendFrame').src) $('#backendFrame').src = $('#backendFrame').dataset.src;
}
$('#nav').onclick = (e) => { const v = e.target.dataset.view; if (v) show(v); };
const ENGINE_BUTTONS = [['#mLite', 'lite'], ['#mStandard', 'standard'], ['#mFlagship', 'flagship']];
function shotCount() { return Math.ceil(Number($('#seconds').value) / 5); }
function refreshLabels() {
  document.body.classList.toggle('standard', S.engine !== 'flagship');
  document.body.classList.toggle('lite', S.engine === 'lite');
  for (const [id, e] of ENGINE_BUTTONS) $(id).setAttribute('aria-pressed', String(S.engine === e));
  $('#render').textContent = 'Render';
  const n = $('#shots').children.length;
  $('#renderScript').textContent = n ? `Render film · ${n} shot${n > 1 ? 's' : ''}` : 'Render film';
}
for (const [id, e] of ENGINE_BUTTONS) $(id).onclick = () => { S.engine = e; refreshLabels(); shareShot(); };
$('#seconds').onchange = refreshLabels;

/* ───────── reference image ───────── */
function toDataUrl(source, w, h, max = 1536) {
  const k = Math.min(1, max / Math.max(w, h));
  const c = el('canvas', { width: Math.round(w * k), height: Math.round(h * k) });
  c.getContext('2d').drawImage(source, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.94);
}
const loadImage = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('could not read that image')); i.src = src; });
function setRef(dataUrl) {
  showRef(dataUrl);
  shareShot({ refData: dataUrl || '' });
}
function showRef(dataUrl) {
  S.ref = dataUrl;
  $('#refThumb').hidden = !dataUrl;
  if (dataUrl) $('#refThumb').src = dataUrl;
  $('#refText').hidden = !!dataUrl;
  $('#clearRef').hidden = !dataUrl;
}
$('#refFile').onchange = guard('#note', async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  const i = await loadImage(URL.createObjectURL(f));
  setRef(toDataUrl(i, i.naturalWidth, i.naturalHeight));
  e.target.value = '';
});
$('#clearRef').onclick = () => setRef(null);
function lastFrame(name) {
  return new Promise((ok, no) => {
    const v = el('video', { muted: true, preload: 'auto', src: viewUrl(name) });
    v.onloadedmetadata = () => { v.currentTime = Math.max(v.duration - 0.05, 0); };
    v.onseeked = () => ok(toDataUrl(v, v.videoWidth, v.videoHeight));
    v.onerror = () => no(new Error('could not read that clip'));
  });
}

/* ───────── rendering (always a background job, so long Flagship renders never time out) ───────── */
 const urlToDataUrl = async (url) => { const i = await loadImage(url); return toDataUrl(i, i.naturalWidth, i.naturalHeight); };
const RATIO_WH = { '16:9': [1024, 576], '9:16': [576, 1024], '1:1': [1024, 1024] };
function saveJobs() { store.set('beryl.jobs', S.jobs); }
function drawJobs() {
  $('#jobs').replaceChildren(...Object.values(S.jobs).map((j) => el('div', { textContent: `${j.label} · ${j.done}/${j.total} shot${j.total > 1 ? 's' : ''}` })));
}
async function startRender(shots, noteId, extra = {}) {
  const ref = S.ref && !S.ref.startsWith('data:') ? await urlToDataUrl(S.ref) : S.ref;
  if (S.engine === 'standard' && !ref) throw new Error('Standard animates a reference image: add one, or switch to Lite.');
  const [width, height] = RATIO_WH[$('#ratio').value];
  const d = await api('/api/diffusion/long', 'POST', {
    prompt: shots[0], shots, seconds: shots.length * 5, project: S.projectId, engine: S.engine, mode: $('#filmMode').value,
    seed: Number($('#seed').value), width, height, audio: $('#audio').checked, upscale: $('#upscale').checked,
    negative: $('#negative').value, refImages: ref ? [ref] : [], ...window.estateOwn?.(), ...extra,
  });
  S.jobs[d.job] = { project: S.projectId, label: { flagship: 'Kizzy Highclere', lite: 'Kizzy Loft', standard: 'Kizzy Château' }[S.engine], done: 0, total: d.segments, saved: [] };
  saveJobs(); drawJobs(); watch(d.job);
  say(noteId, `Rendering ${d.where || ''}. You can keep working; it lands in this project's assets.`);
}
async function watch(id) {
  const meta = S.jobs[id];
  let misses = 0;
  while (meta && S.jobs[id]) {
    await new Promise((r) => setTimeout(r, 6000));
    let j;
    try { j = await api(`/api/diffusion/long/${id}`); misses = 0; }
    catch { if (++misses < 5) continue; say('#note', 'Lost track of a render (server restarted?). Check Assets → All renders.', true); break; }
    const names = (j.segments || []).map((s) => s.name);
    if (j.stitched && !names.includes(j.stitched.name)) names.push(j.stitched.name);
    const fresh = names.filter((n) => !meta.saved.includes(n));
    meta.done = (j.segments || []).length;
    drawJobs();
    if (fresh.length) {
      meta.saved.push(...fresh);
      const proj = (S.studio[meta.project] ||= {});
      proj.assets = [...new Set([...fresh, ...(proj.assets || [])])];
      await api(`/api/studio/project/${meta.project}`, 'PUT', { assets: proj.assets }).catch(() => {});
      if (meta.project === S.projectId) { stageShow('#stage', fresh[fresh.length - 1]); drawStrip(); }
    }
    saveJobs();
    if (j.status === 'done') { say('#note', j.stitchError ? `Shots saved; stitching failed: ${j.stitchError}` : 'Done. Saved to this project.', !!j.stitchError); break; }
    if (j.status === 'error') { say('#note', j.error || 'render failed', true); break; }
  }
  delete S.jobs[id];
  saveJobs(); drawJobs();
}
function stageShow(sel, name) {
  const node = isVideo(name) ? el('video', { src: viewUrl(name), controls: true, autoplay: true, loop: true, muted: sel === '#stage' })
    : el('img', { src: viewUrl(name), alt: name });
  $(sel).replaceChildren(node);
}
$('#render').onclick = guard('#note', async () => {
  const p = $('#prompt').value.trim();
  if (!p) throw new Error('Describe your shot first.');
  $('#render').disabled = true;
  try { await startRender(Array(shotCount()).fill(p), '#note'); } finally { $('#render').disabled = false; }
});

/* ───────── script studio ───────── */
function split() {
  const parts = $('#script').value.split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean).slice(0, 24);
  $('#shots').replaceChildren(...parts.map((t, i) => el('li', {}, el('textarea', { value: t, ariaLabel: `Shot ${i + 1}` }))));
  refreshLabels();
}
$('#splitScript').onclick = split;
$('#saveScript').onclick = guard('#scriptNote', async () => { await savePdata({ script: $('#script').value }); say('#scriptNote', 'Script saved to this project.'); });
$('#renderScript').onclick = guard('#scriptNote', async () => {
  if (!$('#shots').children.length) split();
  const shots = [...$('#shots').querySelectorAll('textarea')].map((t) => t.value.trim()).filter(Boolean);
  if (!shots.length) throw new Error('Write a script first.');
  await savePdata({ script: $('#script').value });
  await startRender(shots, '#scriptNote');
});

/* ───────── image editor ───────── */
const E = { img: null, turn: 0, flip: false };
const SLIDERS = { brightness: 100, contrast: 100, saturation: 100, warmth: 0, grain: 0, vignette: 0 };
function paint() {
  if (!E.img) return;
  const c = $('#canvas');
  const g = c.getContext('2d');
  const sideways = E.turn % 2 === 1;
  const rw = sideways ? E.img.naturalHeight : E.img.naturalWidth;
  const rh = sideways ? E.img.naturalWidth : E.img.naturalHeight;
  const want = Number($('#crop').value) || rw / rh;
  let w = rw, h = rh;
  if (rw / rh > want) w = Math.round(rh * want); else h = Math.round(rw / want);
  const k = Math.min(1, 1920 / Math.max(w, h));
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  g.save();
  g.filter = `brightness(${$('#brightness').value}%) contrast(${$('#contrast').value}%) saturate(${$('#saturation').value}%)`;
  g.translate(c.width / 2, c.height / 2);
  g.scale(E.flip ? -k : k, k);
  g.rotate((E.turn * Math.PI) / 2);
  g.drawImage(E.img, -E.img.naturalWidth / 2, -E.img.naturalHeight / 2);
  g.restore();
  const warm = Number($('#warmth').value);
  if (warm) {
    g.save(); g.globalCompositeOperation = 'soft-light'; g.globalAlpha = Math.abs(warm) / 60;
    g.fillStyle = warm > 0 ? '#ff9a2e' : '#2e8cff'; g.fillRect(0, 0, c.width, c.height); g.restore();
  }
  const vg = Number($('#vignette').value);
  if (vg) {
    const r = g.createRadialGradient(c.width / 2, c.height / 2, Math.min(c.width, c.height) * 0.35, c.width / 2, c.height / 2, Math.hypot(c.width, c.height) / 2);
    r.addColorStop(0, 'rgba(0,0,0,0)'); r.addColorStop(1, `rgba(0,0,0,${vg / 100})`);
    g.fillStyle = r; g.fillRect(0, 0, c.width, c.height);
  }
  const grain = Number($('#grain').value);
  if (grain) {
    const d = g.getImageData(0, 0, c.width, c.height);
    let seed = 1;
    for (let i = 0; i < d.data.length; i += 4) {
      seed = (seed * 16807) % 2147483647;
      const n = (seed / 2147483647 - 0.5) * grain * 2;
      d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n;
    }
    g.putImageData(d, 0, 0);
  }
}
function resetEdit() {
  E.turn = 0; E.flip = false; $('#crop').value = '';
  for (const [k, v] of Object.entries(SLIDERS)) $(`#${k}`).value = v;
  paint();
}
async function openInEditor(src) { E.img = await loadImage(src); resetEdit(); show('image'); say('#imageNote', 'Your original is never changed; saving makes a new copy.'); }
const need = () => { if (!E.img) throw new Error('Open or generate a picture first.'); };
for (const k of [...Object.keys(SLIDERS), 'crop']) $(`#${k}`).addEventListener(k === 'grain' || k === 'crop' ? 'change' : 'input', paint);
$('#rotate').onclick = () => { E.turn = (E.turn + 1) % 4; paint(); };
$('#flip').onclick = () => { E.flip = !E.flip; paint(); };
$('#resetEdit').onclick = resetEdit;
$('#editFile').onchange = guard('#imageNote', async (e) => { const f = e.target.files[0]; if (f) await openInEditor(URL.createObjectURL(f)); e.target.value = ''; });
$('#saveEdit').onclick = guard('#imageNote', async () => {
  need();
  const d = await api('/api/studio/image', 'POST', { project: S.projectId, dataUrl: $('#canvas').toDataURL('image/png') });
  await savePdata({ assets: [d.name, ...(pdata().assets || [])] });
  say('#imageNote', `Saved ${d.name} to this project.`);
});
$('#animateEdit').onclick = guard('#imageNote', async () => {
  need();
  const c = $('#canvas');
  setRef(toDataUrl(c, c.width, c.height));
  show('create'); say('#note', 'Picture set as the reference. Describe what happens next.');
});
$('#genImage').onclick = guard('#imageNote', async () => {
  const p = $('#genPrompt').value.trim();
  if (!p) throw new Error('Describe the picture first.');
  const [width, height] = RATIO_WH[$('#ratio').value];
  say('#imageNote', 'Generating on your image Space…');
  $('#genImage').disabled = true;
  try {
    const d = await api('/api/diffusion/generate', 'POST', { project: S.projectId, prompt: p, width, height });
    await savePdata({ assets: [d.image, ...(pdata().assets || [])] });
    await openInEditor(viewUrl(d.image));
  } finally { $('#genImage').disabled = false; }
});

/* ───────── assets ───────── */
async function renderAssets() {
  const d = await api('/api/diffusion/outputs').catch(() => ({ files: [] }));
  const mine = new Set(pdata().assets || []);
  const type = $('#assetType').value;
  S.files = d.files.filter((f) => ($('#assetScope').value === 'all' || mine.has(f.name))
    && (!type || (type === 'video' ? isVideo(f.name) : isImage(f.name)))).slice(0, 60);
  $('#grid').replaceChildren(...S.files.map((f) => {
    const media = isVideo(f.name) ? el('video', { src: `${viewUrl(f.name)}#t=0.5`, muted: true, preload: 'metadata' }) : el('img', { src: viewUrl(f.name), alt: '', loading: 'lazy' });
    const card = el('button', { className: 'card', title: f.name }, media, el('span', { textContent: f.name }));
    card.onclick = () => pick(f.name, card);
    return card;
  }));
  if (!S.files.length) $('#grid').replaceChildren(el('div', { className: 'empty', textContent: 'Nothing here yet. Render something, or switch Show to All renders.' }));
}
function pick(name, card) {
  document.querySelectorAll('.card').forEach((c) => c.classList.toggle('on', c === card));
  stageShow('#assetStage', name);
  const inProject = (pdata().assets || []).includes(name);
  const act = (text, fn) => { const b = el('button', { textContent: text }); b.onclick = guard('#note', fn); return b; };
  $('#assetActions').replaceChildren(
    act(isVideo(name) ? 'Continue from last frame' : 'Use as reference', async () => {
      if (isVideo(name)) setRef(await lastFrame(name));
      else { const i = await loadImage(viewUrl(name)); setRef(toDataUrl(i, i.naturalWidth, i.naturalHeight)); }
      show('create');
    }),
    ...(isImage(name) ? [act('Edit', () => openInEditor(viewUrl(name)))] : []),
    act(inProject ? 'Remove from project' : 'Add to project', async () => {
      const list = pdata().assets || [];
      await savePdata({ assets: inProject ? list.filter((n) => n !== name) : [name, ...list] });
      await renderAssets();
      $('#assetActions').replaceChildren();
    }),
    el('a', { className: 'btn', href: viewUrl(name), download: name, textContent: 'Download' }),
  );
}
$('#assetScope').onchange = renderAssets;
$('#assetType').onchange = renderAssets;
$('#assetRefresh').onclick = renderAssets;

/* ───────── code projects (read-only view of the Kizzy workspace) ───────── */
const join = (a, b) => (a === '.' ? b : `${a}/${b}`);
async function loadTree() {
  try {
    const d = await api(`/api/fs/tree?path=${encodeURIComponent(S.dir)}`);
    $('#codePath').textContent = S.dir === '.' ? 'workspace' : S.dir;
    $('#tree').replaceChildren(...d.entries.filter((e) => e.name !== '.env').map((e) => {
      const b = el('button', { className: e.dir ? 'dir' : '', textContent: e.dir ? `▸ ${e.name}` : e.name });
      b.onclick = guard('#codeNote', async () => { if (e.dir) { S.dir = join(S.dir, e.name); await loadTree(); } else await openFile(join(S.dir, e.name)); });
      return el('li', {}, b);
    }));
  } catch (e) {
    if (S.dir !== '.') { S.dir = '.'; return loadTree(); }
    say('#codeNote', e.message, true);
  }
}
async function openFile(path) {
  const live = $('#live');
  live.hidden = true;
  if (isImage(path) || isVideo(path)) {
    $('#source').textContent = path;
    window.open(`/api/fs/raw?path=${encodeURIComponent(path)}`, '_blank', 'noopener');
    return;
  }
  const d = await api(`/api/fs/read?path=${encodeURIComponent(path)}`);
  $('#source').textContent = d.content;
  if (/\.(html?|svg)$/i.test(path)) {
    // Sandboxed with no same-origin access: project code can never call Kizzy's API as you.
    live.setAttribute('sandbox', $('#codeScripts').checked ? 'allow-scripts' : '');
    live.srcdoc = d.content;
    live.hidden = false;
  }
  say('#codeNote', path);
}
$('#codeUp').onclick = () => { S.dir = S.dir.includes('/') ? S.dir.slice(0, S.dir.lastIndexOf('/')) : '.'; loadTree(); };
$('#codeLink').onclick = guard('#codeNote', async () => { await savePdata({ folder: S.dir }); say('#codeNote', `This project now opens in ${S.dir === '.' ? 'the workspace root' : S.dir}.`); });

/* ───────── start ───────── */
(async () => {
  refreshLabels();
  try { await loadProjects(); } catch (e) { say('#note', e.message, true); }
  S.jobs = store.get('beryl.jobs') || {};
  drawJobs();
  Object.keys(S.jobs).forEach(watch);
  try { await api('/api/vanity/select', 'POST', { projectId: S.projectId }); applyState(await api('/api/vanity'), true); } catch (e) { say('#note', e.message, true); }
  setInterval(async () => { if (!document.hidden) applyState(await api('/api/vanity').catch(() => null)); }, 2500);
  if (location.hash.length > 1 && TITLES[location.hash.slice(1)]) show(location.hash.slice(1));
})();
