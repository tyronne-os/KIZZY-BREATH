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
    const bin = el('button', { className: 'bin', type: 'button', title: 'Move to Trash', ariaLabel: `Move ${f.name} to Trash`, textContent: '🗑' });
    bin.onclick = guard('#gNote', () => trashItem(f));
    return el('div', { className: 'slot' }, card, bin);
  }));
  if (!d.items.length) $('#gGrid').replaceChildren(el('div', { className: 'empty', textContent: 'Nothing matches.' }));
  $('#gPage').textContent = `Page ${d.page} of ${d.pages} · ${d.total} item${d.total === 1 ? '' : 's'}`;
  $('#gPrev').disabled = d.page <= 1;
  $('#gNext').disabled = d.page >= d.pages;
  $('#gNote').textContent = d.backup.at ? `Hugging Face backup ${d.backup.ok ? 'last ran' : 'FAILED'} ${new Date(d.backup.at).toLocaleTimeString()}`
    : 'Backs up to your private Hugging Face vault while Kizzy runs.';
}

async function trashItem(f) {
  await api('/api/beryl/gallery/delete', 'POST', { name: f.name });
  for (const pr of Object.values(S.studio)) if (pr.assets) pr.assets = pr.assets.filter((n) => n !== f.name);
  if ($('#stage').innerHTML.includes(encodeURIComponent(f.name))) $('#stage').replaceChildren(el('div', { className: 'empty', textContent: 'Your render appears here' }));
  drawStrip();
  await drawGallery();
  $('#gNote').textContent = `Moved ${f.name} to your Trash. Restore it from the Files app if you need it.`;
}

/* A click plays it in the big viewer, with its actions and details under it. */
function openItem(f, card) {
  document.querySelectorAll('#gGrid .card').forEach((c) => c.classList.toggle('on', c === card));
  if (S.view !== 'create') show('create');
  stageShow('#stage', f.name);
}

const refresh = guard('#gNote', drawGallery);
let typing = null;
$('#gSearch').oninput = () => { clearTimeout(typing); typing = setTimeout(() => { G.page = 1; refresh(); }, 250); };
for (const id of ['#gType', '#gProject']) $(id).onchange = () => { G.page = 1; refresh(); };
$('#gPrev').onclick = () => { G.page -= 1; refresh(); };
$('#gNext').onclick = () => { G.page += 1; refresh(); };
$('#nav').addEventListener('click', (e) => { if (e.target.dataset.gallery) refresh(); });

(async () => {
  const c = await api('/api/chats').catch(() => ({ projects: [] }));
  for (const p of c.projects || []) $('#gProject').append(el('option', { value: p.id, textContent: p.name }));
  await refresh();
  setInterval(() => { if (!document.hidden && !$('#gSearch').value) refresh(); }, 30000);
})();
