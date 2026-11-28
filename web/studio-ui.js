/* Kizzy Vanity layout behaviour: preview actions and info chips, parameter filter, panels, dock, drag-and-drop.
   Loads after studio.js and gallery.js and builds on their functions (stageShow, setRef, trashItem…). */
'use strict';
(() => {
  const keep = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
  const chip = (label, value, title) => el('span', { className: 'chip', title: title || `${label}: ${value}` }, el('b', { textContent: `${label}: ` }), String(value));
  let shown = '';

  /* ── the preview: actions and info under whatever is on the stage ── */
  async function describe(name) {
    shown = name;
    document.querySelectorAll('#strip button').forEach((b) => b.classList.toggle('on', b.title === name));
    const act = (text, fn, cls = '') => { const b = el('button', { textContent: text, className: cls }); b.onclick = guard('#note', fn); return b; };
    const video = isVideo(name);
    let info = {};
    try { info = (await api(`/api/beryl/gallery?q=${encodeURIComponent(name)}`)).items.find((i) => i.name === name) || {}; } catch {}
    if (shown !== name) return;
    $('#stageActions').replaceChildren(
      act(video ? '⤳ Continue from last frame' : 'Use As Reference', async () => {
        if (video) setRef(await lastFrame(name));
        else { const i = await loadImage(viewUrl(name)); setRef(toDataUrl(i, i.naturalWidth, i.naturalHeight)); }
        say('#note', video ? 'Last frame set as the reference. Describe what happens next.' : 'Set as the reference.');
      }),
      ...((pdata().assets || []).includes(name) ? [] : [act('Add to Project', async () => {
        await savePdata({ assets: [name, ...(pdata().assets || []).filter((n) => n !== name)] });
        drawStrip(); describe(name);
        say('#note', `Added to ${S.projects.find((p) => p.id === S.projectId)?.name || 'this project'}.`);
      })]),
      ...(info.prompt ? [act('Reuse Prompt', () => { $('#prompt').value = info.prompt; $('#prompt').dispatchEvent(new Event('input')); $('#prompt').focus(); })] : []),
      ...(video ? [] : [act('Edit Image', () => openInEditor(viewUrl(name)))]),
      el('a', { className: 'btn', href: viewUrl(name), download: name, textContent: 'Download' }),
      act('🗑 Trash', async () => { await trashItem({ name }); clear(); say('#note', `Moved ${name} to your Trash.`); }, 'trash'),
    );
    const chips = [];
    if (info.prompt) chips.push(chip('prompt', info.prompt.length > 90 ? info.prompt.slice(0, 90) + '…' : info.prompt, info.prompt));
    if (info.engine) chips.push(chip('engine', info.engine));
    chips.push(chip('file', name));
    $('#selSec').open = true;
    $('.params').scrollTo({ top: 0, behavior: 'smooth' });
    if (info.mtime) chips.push(chip('date', new Date(info.mtime).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })));
    $('#stageChips').replaceChildren(...chips);
    const media = $('#stage video, #stage img');
    const size = () => {
      const w = media.videoWidth || media.naturalWidth, h = media.videoHeight || media.naturalHeight;
      if (shown !== name || !w) return;
      $('#stageChips').append(chip('size', `${w}×${h}`));
      if (video && Number.isFinite(media.duration)) $('#stageChips').append(chip('length', `${media.duration.toFixed(1)} s`));
    };
    if (media) { if (media.videoWidth || media.naturalWidth) size(); else media.addEventListener(video ? 'loadedmetadata' : 'load', size, { once: true }); }
  }
  function clear() { shown = ''; $('#stageActions').replaceChildren(); $('#stageChips').replaceChildren(); }
  const baseShow = stageShow;
  // eslint-disable-next-line no-global-assign
  stageShow = function (sel, name) { baseShow(sel, name); if (sel === '#stage') describe(name); };
  new MutationObserver(() => { if (!$('#stage video, #stage img')) clear(); }).observe($('#stage'), { childList: true });

  /* ── engine shown everywhere it matters ── */
  const baseLabels = refreshLabels;
  // eslint-disable-next-line no-global-assign
  refreshLabels = function () {
    baseLabels();
    $('#engineTag').textContent = { lite: '◆ Kizzy Loft · free · sound', standard: 'Kizzy Château · free · silent', flagship: '💎 Kizzy Highclere · 1080p · sound' }[S.engine];
    document.querySelectorAll('.ecard').forEach((c) => c.classList.toggle('on', c.dataset.engine === S.engine));
  };
  refreshLabels();
  document.querySelectorAll('.ecard').forEach((c) => { c.onclick = () => $(`#m${c.dataset.engine[0].toUpperCase()}${c.dataset.engine.slice(1)}`).click(); });

  /* ── composer ── */
  const count = () => { $('#pCount').textContent = $('#prompt').value.length; };
  $('#prompt').addEventListener('input', count);
  setInterval(count, 1500); // Kizzy can change the prompt from the server
  $('#prompt').addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $('#render').click(); } });
  $('#prompt').title = 'Ctrl+Enter renders';
  $('#seedRand').onclick = () => { $('#seed').value = -1; $('#seed').dispatchEvent(new Event('input')); };

  /* ── parameter filter and the collapsible left panel ── */
  $('#pFilter').addEventListener('input', () => {
    const q = $('#pFilter').value.trim().toLowerCase();
    document.querySelectorAll('.params .sec').forEach((s) => {
      const hit = !q || `${s.querySelector('summary').textContent} ${s.dataset.keys || ''}`.toLowerCase().includes(q);
      s.classList.toggle('hideBySearch', !hit);
      if (q && hit) s.open = true;
    });
  });
  document.querySelectorAll('.params .sec').forEach((s, i) => {
    const k = `beryl.sec.${i}`, saved = keep.get(k, null);
    if (saved !== null) s.open = saved;
    s.addEventListener('toggle', () => keep.set(k, s.open));
  });
  const params = (on) => { document.body.classList.toggle('noParams', !on); $('#showParams').hidden = on; keep.set('beryl.params', on); };
  $('#hideParams').onclick = () => params(false);
  $('#showParams').onclick = () => params(true);
  params(keep.get('beryl.params', true));

  /* ── bottom dock ── */
  const dockTab = (name) => {
    document.querySelectorAll('.dtabs [role=tab]').forEach((t) => { const on = t.dataset.dock === name; t.classList.toggle('on', on); t.setAttribute('aria-selected', on); });
    document.querySelectorAll('.dpane').forEach((p) => p.classList.toggle('on', p.id === name));
    keep.set('beryl.dock', name);
  };
  const dockOpen = (on) => { document.body.classList.toggle('dockClosed', !on); $('#dockToggle').textContent = on ? '⇓' : '⇑'; $('#dockToggle').title = on ? 'Collapse the dock' : 'Open the dock'; keep.set('beryl.dockOpen', on); };
  document.querySelectorAll('.dtabs [role=tab]').forEach((t) => { t.onclick = () => { dockTab(t.dataset.dock); dockOpen(true); }; });
  $('#dockToggle').onclick = () => dockOpen(document.body.classList.contains('dockClosed'));
  dockTab(document.getElementById(keep.get('beryl.dock', 'gallery')) ? keep.get('beryl.dock', 'gallery') : 'gallery');
  dockOpen(keep.get('beryl.dockOpen', false)); // closed by default: the preview gets the room
  $('#nav').addEventListener('click', (e) => { if (e.target.dataset.gallery) { dockTab('gallery'); dockOpen(true); } });

  /* ── big preview: focus mode, full screen, and which view is on (for layout) ── */
  const focus = (on) => { document.body.classList.toggle('focus', on); keep.set('beryl.focus', on); };
  $('#focusBtn').onclick = () => focus(!document.body.classList.contains('focus'));
  focus(keep.get('beryl.focus', false));
  $('#fullBtn').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => window.open('/studio.html', '_blank', 'noopener'));
  document.addEventListener('fullscreenchange', () => document.body.classList.toggle('isFull', !!document.fullscreenElement));
  addEventListener('keydown', (e) => {
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) return;
    if (e.key === 'f' || e.key === 'F') $('#focusBtn').click();
  });
  const markView = () => { document.body.dataset.view = S.view; };
  $('#nav').addEventListener('click', () => setTimeout(markView));
  markView();
  const baseView = show;
  // eslint-disable-next-line no-global-assign
  show = function (v) { baseView(v); markView(); };


  /* ── drop a picture on the reference box or the preview ── */
  for (const zone of [$('.ref'), $('#stage')]) {
    zone.addEventListener('dragover', (e) => { if ([...e.dataTransfer.items].some((i) => i.type.startsWith('image/'))) { e.preventDefault(); zone.style.outline = '2px dashed var(--gold)'; } });
    zone.addEventListener('dragleave', () => { zone.style.outline = ''; });
    zone.addEventListener('drop', guard('#note', async (e) => {
      zone.style.outline = '';
      const f = [...e.dataTransfer.files].find((x) => x.type.startsWith('image/'));
      if (!f) return;
      e.preventDefault();
      const i = await loadImage(URL.createObjectURL(f));
      setRef(toDataUrl(i, i.naturalWidth, i.naturalHeight));
      say('#note', `${f.name} is your reference.`);
    }));
  }
})();

/* THE LAB is the way into the backend (the node cluster), and the way back out. */
{
  const button = document.getElementById('labBtn'), plain = show;
  // eslint-disable-next-line no-global-assign
  show = function (v) { plain(v); const inside = v === 'backend'; button.textContent = inside ? '◀ STUDIO' : 'THE LAB'; button.setAttribute('aria-pressed', String(inside)); };
  button.onclick = () => show(S.view === 'backend' ? 'create' : 'backend');
  if (location.hash === '#lab') show('backend');
}

/* Home: back to Kizzy. Inside her preview pane it closes the preview; in its own window it opens Kizzy. */
document.getElementById('homeBtn')?.addEventListener('click', () => {
  try {
    if (window.parent !== window && window.parent.stage) { window.parent.stage.idle(); return; }
  } catch {}
  location.href = '/';
});
