/* HOLLA's mixing room: the same board as the landing page, given a whole page and split into tabs. The picture, the
   Play buttons and the level meter stay put; each tab shows one section of controls. */
(() => {
  const $ = (s) => document.querySelector(s);
  const TABS = ['Voice', 'Equaliser', 'Modulators', 'Effects', 'In / Out', 'Synthesizers'];
  const NAMES = { 'VOICE: PITCH AND TONE': 'Voice', 'EQUALISER': 'Equaliser', 'MODULATORS': 'Modulators', 'EFFECTS': 'Effects', 'INPUT AND OUTPUT': 'In / Out' };
  let tab = localStorage.getItem('hollaTab') || 'Equaliser', voices = [];
  const msg = (t) => { $('#msg').textContent = t; };
  function show(name) {
    tab = TABS.includes(name) ? name : 'Equaliser';
    localStorage.setItem('hollaTab', tab);
    $('#tabs').querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    document.querySelectorAll('#room [data-pane]').forEach((p) => p.classList.toggle('on', p.dataset.pane === tab));
  }
  /* Put each heading of the cloned board, with its controls, in a pane of its own. */
  function split() {
    const desk = $('#deskbox .desk');
    if (!desk) return;
    const bar = desk.querySelector('.bar:last-of-type');
    for (const h of [...desk.querySelectorAll('h4')]) {
      const pane = document.createElement('div');
      pane.dataset.pane = NAMES[h.textContent.trim()] || 'Equaliser';
      const controls = h.nextElementSibling;
      desk.insertBefore(pane, h);
      pane.append(h, controls);
    }
    if (bar) desk.append(bar);
    show(tab);
  }
  function mount(src, name, mix, onSave) {
    $('#deskbox').replaceChildren();
    window.HollaDesk.mount($('#deskbox'), { src, name, mix, onSave });
    split();
  }
  function useVoice(id) {
    const v = voices.find((x) => x.id === id);
    if (!v) return;
    mount(`/api/live/voices/audio?id=${encodeURIComponent(v.id)}`, v.name, v.mix, async (mix) => {
      const r = await (await fetch('/api/holla/update', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: v.id, mix }) })).json();
      if (!r.ok) throw new Error(r.error);
      voices = r.voices;
    });
    msg(`${v.name} is on the desk.`);
  }
  $('#tabs').append(...TABS.map((t) => Object.assign(document.createElement('button'), { textContent: t, role: 'tab', onclick: () => show(t) })));
  [...$('#tabs').children].forEach((b, i) => { b.dataset.tab = TABS[i]; });
  window.HollaFX.mount($('#fxbox'));
  $('#pick').onchange = (e) => useVoice(e.target.value);
  $('#open').onchange = (e) => {
    const f = e.target.files[0];
    if (!f) return;
    mount(URL.createObjectURL(f), f.name.replace(/\.\w+$/, ''), null, async () => { throw new Error('keep it as a voice on the HOLLA page to save a mix'); });
    msg(`${f.name} is on the desk. It stays on this computer.`);
  };
  fetch('/api/holla').then((r) => r.json()).then((d) => {
    voices = d.voices || [];
    $('#pick').replaceChildren(...voices.map((v) => new Option(v.name, v.id, false, v.id === (new URLSearchParams(location.search).get('voice') || d.active))));
    useVoice($('#pick').value);
    show(tab);
  }).catch((e) => msg(e.message));
})();
