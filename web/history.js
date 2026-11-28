/* Right panel: every picture and video made this session (this run of Kizzy).
   Tick items (or just show one) and then Save, Move, Share, Group or Trash. Loads after studio.js. */
'use strict';
(() => {
  const picked = new Set();
  let items = [], viewing = '', key = '', mode = 'group';
  const note = (t, err) => say('#note', t, err);

  /* What the buttons act on: the ticked items, otherwise the one in the viewer. */
  const targets = () => {
    const list = items.map((i) => i.name).filter((n) => picked.has(n));
    if (list.length) return list;
    return viewing && $('#stage video, #stage img') ? [viewing] : [];
  };
  const need = () => { const t = targets(); if (!t.length) throw new Error('Tick an item on the right, or open one in the viewer.'); return t; };

  function render() {
    $('#strip').replaceChildren(...items.map((f) => {
      const media = f.video ? el('video', { src: `${viewUrl(f.name)}#t=0.5`, muted: true, preload: 'metadata' }) : el('img', { src: viewUrl(f.name), alt: f.title || f.name, loading: 'lazy' });
      const thumb = el('button', { type: 'button', title: f.name, className: f.name === viewing ? 'on' : '' }, media);
      thumb.onclick = () => { viewing = f.name; if (S.view !== 'create') show('create'); stageShow('#stage', f.name); };
      const tick = el('input', { type: 'checkbox', checked: picked.has(f.name), ariaLabel: `Select ${f.title || f.name}` });
      const box = el('div', { className: `hitem${picked.has(f.name) ? ' picked' : ''}` }, tick, thumb);
      tick.onchange = () => { tick.checked ? picked.add(f.name) : picked.delete(f.name); box.classList.toggle('picked', tick.checked); count(); };
      const label = [f.title, ...(f.tags || []).map((t) => `#${t}`)].filter(Boolean).join(' ');
      if (label) box.append(el('div', { className: 'hlabel', textContent: label, title: f.note || label }));
      return box;
    }));
    count();
  }
  function count() {
    $('#histCount').textContent = picked.size ? `${picked.size} of ${items.length}` : items.length ? String(items.length) : '';
    $('#histEmpty').hidden = items.length > 0;
    $('#hAll').checked = items.length > 0 && picked.size === items.length;
  }
  /* Closed until this project gets its first item; after that it stays as TJ leaves it. */
  const stateKey = () => `beryl.hist.${S.projectId}`;
  const read = () => { try { return localStorage.getItem(stateKey()); } catch { return null; } };
  const write = (v) => { try { localStorage.setItem(stateKey(), v); } catch {} };
  const paint = (open) => { document.body.classList.toggle('noHist', !open); $('#showHist').hidden = open; };
  function applyPanel() {
    let state = read();
    if (!state) {
      const mine = new Set(pdata().assets || []);
      if (items.some((i) => mine.has(i.name) || (i.project || 'default') === S.projectId)) { state = 'open'; write(state); }
    }
    paint(state === 'open');
  }
  $('#hideHist').onclick = () => { write('closed'); paint(false); };
  $('#showHist').onclick = () => { write('open'); paint(true); };
  paint(false);

  async function load(force = false) {
    const d = await api('/api/beryl/gallery?since=session').catch(() => null);
    if (!d) return;
    const next = d.items.map((i) => `${i.name}|${i.title}|${(i.tags || []).join()}`).join('\n');
    if (!force && next === key) return applyPanel();
    key = next; items = d.items;
    for (const n of [...picked]) if (!items.some((i) => i.name === n)) picked.delete(n);
    render();
    applyPanel();
  }
  // eslint-disable-next-line no-global-assign
  drawStrip = () => { load(); };

  const baseShow = stageShow;
  // eslint-disable-next-line no-global-assign
  stageShow = function (sel, name) {
    baseShow(sel, name);
    if (sel !== '#stage') return;
    viewing = name;
    document.querySelectorAll('#strip button').forEach((b) => b.classList.toggle('on', b.title === name));
  };

  const after = async () => { await load(true); await drawGallery().catch(() => {}); S.studio = (await api('/api/studio')).projects || {}; };

  $('#hAll').onchange = (e) => { picked.clear(); if (e.target.checked) items.forEach((i) => picked.add(i.name)); render(); };

  $('#hSave').onclick = guard('#note', async () => {
    const list = need();
    for (const n of list) { const a = el('a', { href: viewUrl(n), download: n }); document.body.append(a); a.click(); a.remove(); await new Promise((r) => setTimeout(r, 350)); }
    note(`Saving ${list.length} file${list.length === 1 ? '' : 's'} to your Downloads.`);
  });
  $('#hShare').onclick = guard('#note', async () => {
    const d = await api('/api/beryl/gallery/share', 'POST', { names: need() });
    note(`${d.count} file${d.count === 1 ? '' : 's'} copied to ${d.folder}${d.opened ? ', and the folder is open' : ''}. Attach them from there.`);
  });
  $('#hTrash').onclick = guard('#note', async () => {
    const list = need();
    for (const n of list) await api('/api/beryl/gallery/delete', 'POST', { name: n });
    if (list.includes(viewing)) { viewing = ''; $('#stage').replaceChildren(el('div', { className: 'empty', textContent: 'Your render appears here' })); }
    list.forEach((n) => picked.delete(n));
    await after();
    note(`Moved ${list.length} file${list.length === 1 ? '' : 's'} to your Trash.`);
  });

  /* Move is the project choice alone; Group adds title, tags and description. */
  let acting = [];
  function openPanel(which) {
    acting = need(); mode = which;
    const one = acting.length === 1 ? items.find((i) => i.name === acting[0]) : null;
    $('#grpTitle').textContent = which === 'move' ? 'Move to project' : 'Group';
    $('#grpCount').textContent = `${acting.length} item${acting.length === 1 ? '' : 's'}`;
    $('#grpProject').replaceChildren(el('option', { value: '', textContent: which === 'move' ? 'Choose a project…' : 'Keep current project' }),
      ...S.projects.map((p) => el('option', { value: p.id, textContent: p.name, selected: one?.project === p.id })));
    $('#grpMore').hidden = which === 'move';
    $('#grpName').value = one?.title || '';
    $('#grpTags').value = (one?.tags || []).join(', ');
    $('#grpNote').value = one?.note || '';
    $('#grpMsg').textContent = '';
    $('#grp').hidden = false;
    $('#grpProject').focus();
  }
  const closePanel = () => { $('#grp').hidden = true; };
  $('#hMove').onclick = guard('#note', async () => openPanel('move'));
  $('#hGroup').onclick = guard('#note', async () => openPanel('group'));
  $('#grpClose').onclick = $('#grpCancel').onclick = closePanel;
  $('#grp').addEventListener('click', (e) => { if (e.target.id === 'grp') closePanel(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#grp').hidden) closePanel(); });
  $('#grpForm').onsubmit = guard('#grpMsg', async (e) => {
    e.preventDefault();
    const bodyOut = { names: acting, project: $('#grpProject').value };
    if (mode === 'move' && !bodyOut.project) throw new Error('Choose a project.');
    if (mode === 'group') {
      /* With several items, an empty box leaves each one's own value alone. */
      const many = acting.length > 1;
      for (const [field, id] of [['title', '#grpName'], ['tags', '#grpTags'], ['note', '#grpNote']]) {
        const v = $(id).value;
        if (!many || v.trim()) bodyOut[field] = v;
      }
    }
    const d = await api('/api/beryl/gallery/group', 'POST', bodyOut);
    closePanel();
    await after();
    note(mode === 'move' ? `Moved ${d.count} to ${S.projects.find((p) => p.id === bodyOut.project)?.name}.` : `Saved for ${d.count} item${d.count === 1 ? '' : 's'}.`);
  });

  load(true);
  setInterval(() => { if (!document.hidden) load(); }, 5000);
})();
