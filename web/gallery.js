/* Beryl gallery: every image and video the IDE made, 10 to a page, searchable. Uses helpers from studio.js. */
'use strict';
const G = { page: 1, pages: 1 };

async function drawGallery() {
  const query = new URLSearchParams({ q: $('#gSearch').value, type: $('#gType').value, project: $('#gProject').value, page: G.page });
  const d = await api(`/api/beryl/gallery?${query}`);
  G.page = d.page; G.pages = d.pages;
  $('#gGrid').replaceChildren(...d.items.map((f) => {
    const media = f.video ? el('video', { src: `${viewUrl(f.name)}#t=0.5`, muted: true, preload: 'metadata' })
      : el('img', { src: viewUrl(f.name), alt: f.prompt || f.name, loading: 'lazy' });
    const card = el('button', { className: 'card', title: f.prompt || f.name }, media,
      el('span', { textContent: f.prompt || f.name }),
      el('span', { textContent: `${f.engine || (f.video ? 'video' : 'image')} · ${new Date(f.mtime).toLocaleDateString()}` }));
    card.onclick = () => openItem(f, card);
    return card;
  }));
  if (!d.items.length) $('#gGrid').replaceChildren(el('div', { className: 'empty', textContent: 'Nothing matches.' }));
  $('#gPage').textContent = `Page ${d.page} of ${d.pages} · ${d.total} item${d.total === 1 ? '' : 's'}`;
  $('#gPrev').disabled = d.page <= 1;
  $('#gNext').disabled = d.page >= d.pages;
  $('#gNote').textContent = d.backup.at ? `Hugging Face backup ${d.backup.ok ? 'last ran' : 'FAILED'} ${new Date(d.backup.at).toLocaleTimeString()}`
    : 'Backs up to your private Hugging Face vault while Kizzy runs.';
}

function openItem(f, card) {
  document.querySelectorAll('#gGrid .card').forEach((c) => c.classList.toggle('on', c === card));
  $('#gStage').hidden = false;
  stageShow('#gStage', f.name);
  const act = (text, fn) => { const b = el('button', { textContent: text }); b.onclick = guard('#gNote', fn); return b; };
  const target = S.projects.find((p) => p.id === S.projectId)?.name || 'project';
  $('#gActions').replaceChildren(
    act(`Add to ${target}`, async () => { await savePdata({ assets: [f.name, ...(pdata().assets || []).filter((n) => n !== f.name)] }); $('#gNote').textContent = `Added to ${target}.`; }),
    act(f.video ? 'Continue from last frame' : 'Use as reference', async () => {
      if (f.video) setRef(await lastFrame(f.name));
      else { const i = await loadImage(viewUrl(f.name)); setRef(toDataUrl(i, i.naturalWidth, i.naturalHeight)); }
      show('create'); window.scrollTo({ top: 0, behavior: 'smooth' });
    }),
    ...(f.video ? [] : [act('Edit', async () => { await openInEditor(viewUrl(f.name)); window.scrollTo({ top: 0, behavior: 'smooth' }); })]),
    ...(f.prompt ? [act('Reuse prompt', async () => { $('#prompt').value = f.prompt; show('create'); window.scrollTo({ top: 0, behavior: 'smooth' }); })] : []),
    el('a', { className: 'btn', href: viewUrl(f.name), download: f.name, textContent: 'Download' }),
  );
}

const refresh = guard('#gNote', drawGallery);
let typing = null;
$('#gSearch').oninput = () => { clearTimeout(typing); typing = setTimeout(() => { G.page = 1; refresh(); }, 250); };
for (const id of ['#gType', '#gProject']) $(id).onchange = () => { G.page = 1; refresh(); };
$('#gPrev').onclick = () => { G.page -= 1; refresh(); };
$('#gNext').onclick = () => { G.page += 1; refresh(); };
$('#nav').addEventListener('click', (e) => { if (e.target.dataset.gallery) { refresh(); $('#gallery').scrollIntoView({ behavior: 'smooth' }); } });

(async () => {
  const c = await api('/api/chats').catch(() => ({ projects: [] }));
  for (const p of c.projects || []) $('#gProject').append(el('option', { value: p.id, textContent: p.name }));
  await refresh();
  setInterval(() => { if (!document.hidden && $('#gStage').hidden && !$('#gSearch').value) refresh(); }, 30000);
})();
