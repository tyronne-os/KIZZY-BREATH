/* HOLLA page: bring voices in, keep them, give them a way of talking and a mind, transplant one into her. */
(() => {
  const $ = (s) => document.querySelector(s);
  let data = { voices: [] }, picked = '';
  const msg = (t) => { $('#msg').textContent = t; };
  const call = async (path, body) => {
    const r = await fetch(path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : undefined);
    const d = await r.json();
    if (!d.ok) throw new Error(d.error || r.status);
    return d;
  };
  const dataUrl = (file) => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(file); });
  const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

  function draw() {
    $('#pick').replaceChildren(...data.voices.map((v) => el('option', { value: v.id, textContent: v.name, selected: v.id === picked })));
    $('#list').replaceChildren(...data.voices.map((v) => {
      const box = el('div', { className: `voice${v.id === picked ? ' on' : ''}` },
        el('b', { textContent: v.name }),
        el('div', { className: 'tag', textContent: [v.source, data.active === v.id && 'her voice', data.transplanted === v.id && 'transplanted', v.adult && 'cleared for erotic'].filter(Boolean).join(' · ') }));
      box.onclick = () => { picked = v.id; draw(); };
      return box;
    }));
    const v = data.voices.find((x) => x.id === picked);
    if (!v) { $('#sel').textContent = 'Pick a voice on the right.'; return; }
    const vern = el('textarea', { rows: 5, value: v.vernacular || '' });
    const mind = el('textarea', { rows: 9, value: v.mind || '' });
    const act = (label, patch, go) => { const b = el('button', { textContent: label, className: go ? 'go' : '' }); b.onclick = async () => { try { data = await call('/api/holla/update', { id: v.id, ...patch() }); draw(); msg(`${label}: done`); } catch (e) { msg(e.message); } }; return b; };
    $('#sel').replaceChildren(
      el('div', {}, el('b', { textContent: v.name })),
      el('div', { className: 'tag', textContent: 'The desk works on the recording you brought in. Hearing the voice say new words needs a voice server.' }),
      el('div', { id: 'deskbox' }),
      (() => { const tick = el('input', { type: 'checkbox', checked: !!v.adult }); tick.onchange = async () => { try { data = await call('/api/holla/update', { id: v.id, adult: tick.checked }); draw(); msg(tick.checked ? 'Marked as cleared for erotic novels' : 'Not cleared for erotic novels'); } catch (e) { msg(e.message); } };
        return el('label', { className: 'consent' }, tick, el('span', { textContent: 'Cleared for erotic novels: the person whose voice this is has agreed to that, or it is a synthetic voice or my own.' })); })(),
      el('label', { textContent: 'Vernacular' }), vern,
      el('label', { textContent: 'Mind' }), mind,
      el('div', { className: 'row', style: 'margin-top:10px' },
        act('Save', () => ({ vernacular: vern.value, mind: mind.value })),
        act('Make it her voice', () => ({ use: true })),
        data.transplanted === v.id ? act('Remove transplant', () => ({ transplant: false })) : act('Transplant into her', () => ({ vernacular: vern.value, mind: mind.value, transplant: true }), true),
        (() => { const b = el('button', { textContent: 'Delete' }); b.onclick = async () => { if (!confirm(`Delete the voice "${v.name}" and its recording?`)) return; try { data = await call('/api/holla/update', { id: v.id, remove: true }); picked = ''; draw(); } catch (e) { msg(e.message); } }; return b; })()),
      el('div', { className: 'tag', textContent: 'Transplant puts this way of talking and mind into whichever model she runs on, from her next server layer.' }));
    window.HollaDesk.mount($('#deskbox'), { src: `/api/live/voices/audio?id=${encodeURIComponent(v.id)}`, mix: v.mix, name: v.name, onSave: async (mix) => { data = await call('/api/holla/update', { id: v.id, mix }); } });
  }
  async function load() { try { data = await call('/api/holla'); draw(); } catch (e) { msg(e.message); } }

  $('#book').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    msg('Reading the book…');
    try { $('#mind').value = (await call('/api/holla/words', { name: f.name, data: await dataUrl(f) })).text; msg('Took the first part of it into Mind. Edit as you like.'); } catch (x) { msg(x.message); }
  };
  $('#add').onclick = async () => {
    const f = $('#file').files[0];
    if (!$('#consent').checked) return msg('Tick the permission box first.');
    if (!f && !$('#url').value.trim()) return msg('Add a recording or a link.');
    msg(f ? 'Cleaning the recording…' : 'Fetching that part of the link…'); $('#add').disabled = true;
    try {
      data = await call('/api/holla/add', { name: $('#name').value, consent: true, start: $('#start').value, seconds: Number($('#seconds').value), vernacular: $('#vern').value, mind: $('#mind').value,
        ...($('#url').value.trim() && !f ? { url: $('#url').value.trim() } : { data: await dataUrl(f) }) });
      picked = data.id; draw(); msg('Kept. It is in the list on the right.');
      for (const id of ['#name', '#file', '#url', '#vern', '#mind', '#book']) $(id).value = ''; $('#consent').checked = false;
    } catch (e) { msg(e.message); }
    $('#add').disabled = false;
  };
  window.HollaFX.mount($('#fxbox'));
  window.HollaStage.mount($('#stagebox'));
  window.HollaStage.hero($('#hero'));
  const onDesk = (src) => { const box = $('#deskbox'); if (!box) return; box.replaceChildren(); window.HollaDesk.mount(box, { src, name: 'take', onSave: async () => { throw new Error('keep the voice first, then save a mix with it'); } }); box.scrollIntoView({ block: 'center' }); };
  window.HollaStage.booth($('#booth'), { toDesk: onDesk, keep: async (v) => { data = await call('/api/holla/add', { ...v, consent: true }); picked = data.id; draw(); } });
  window.HollaSpeak.mount($('#speakbox'), {
    selected: () => data.voices.find((x) => x.id === picked),
    onResult: (src) => { const box = $('#deskbox'); if (!box) return; box.replaceChildren(); window.HollaDesk.mount(box, { src, name: 'speech', onSave: async () => { throw new Error('keep the voice first, then save a mix with it'); } }); box.scrollIntoView({ block: 'start' }); },
    keep: async (v) => { data = await call('/api/holla/add', { ...v, consent: true, seconds: 30 }); picked = data.id; draw(); },
  });
  $('#pick').onchange = (e) => { picked = e.target.value; draw(); };
  $('#keptbtn').onclick = () => { const closed = document.body.classList.toggle('no-right'); $('#keptbtn').textContent = closed ? 'Kept voices ▸' : 'Close voices ✕'; };
  load().then(() => { if (!picked && data.voices.length) { picked = data.active || data.voices[0].id; draw(); } });
})();
