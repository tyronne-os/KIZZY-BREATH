/* TJ's Studio Krewe page: send a job, meet each member, talk one to one, edit the team, read saved work. */
(() => {
  const $ = (s) => document.querySelector(s);
  const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
  let roles = [], open = null;
  const api = async (url, body) => { const r = await fetch(url, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : undefined); const d = await r.json(); if (!d.ok) throw new Error(d.error); return d; };
  const title = (r) => r.name.split(' · ');
  const face = (r) => (r.portrait
    ? el('img', { className: 'face', src: `/api/tj-team/portrait?id=${encodeURIComponent(r.id)}&v=${r.portrait}`, alt: `Portrait of ${title(r)[0]}` })
    : el('div', { className: 'face', textContent: title(r)[0].replace(/^Dr\. /, '').split(/\s+/).map((w) => w[0]).slice(0, 2).join('') }));

  function draw() {
    const was = $('#who').value;
    $('#who').replaceChildren(...roles.filter((r) => r.on).map((r) => new Option(r.id === 'producer' ? `${title(r)[0]} (plans and runs the team)` : r.name, r.id)));
    $('#who').value = roles.some((r) => r.on && r.id === was) ? was : 'producer';
    $('#team').replaceChildren(...roles.map((r) => el('button', { type: 'button', className: `person${r.on ? '' : ' off'}`, onclick: () => meet(r.id) },
      face(r), el('b', { textContent: title(r)[0] }), el('small', { textContent: title(r)[1] || 'Team member' }))));
  }
  async function save() { const d = await api('/api/tj-team/save', { roles }); const pictures = new Map(roles.map((r) => [r.id, r.portrait])); roles = d.roles.map((r) => ({ ...r, portrait: pictures.get(r.id) || 0 })); draw(); }

  /* ── one member ── */
  const current = () => roles.find((r) => r.id === open);
  function chat(memory) {
    $('#pChat').replaceChildren(...(memory.length ? memory.map((m) => el('div', { className: `m ${m.role}`, textContent: m.role === 'job' ? `${m.at} · job: ${m.text}` : m.text }))
      : [el('div', { className: 'line', textContent: 'No history yet. Say hello.' })]));
    $('#pChat').scrollTop = 1e6;
  }
  function profile() {
    const r = current();
    $('#pFace').replaceChildren(face(r));
    $('#pName').textContent = r.name;
    $('#pBio').textContent = r.bio || '';
    $('#pEditName').value = r.name; $('#pBrief').value = r.brief; $('#pEditBio').value = r.bio || ''; $('#pOn').checked = r.on;
  }
  async function meet(id) {
    open = id; profile(); $('#pMsg').textContent = ''; $('#pChat').replaceChildren(); $('#sheet').showModal();
    try { chat((await api(`/api/tj-team/member?id=${encodeURIComponent(id)}`)).memory); } catch (e) { $('#pMsg').textContent = e.message; }
  }
  async function send() {
    const message = $('#pSay').value.trim(), id = open;
    if (!message || $('#pSend').disabled) return;
    $('#pSend').disabled = true; $('#pMsg').textContent = 'She is thinking…';
    try {
      await api('/api/tj-team/talk', { id, message });
      $('#pSay').value = ''; $('#pMsg').textContent = '';
      if (open === id) chat((await api(`/api/tj-team/member?id=${encodeURIComponent(id)}`)).memory);
    } catch (e) { $('#pMsg').textContent = e.message; }
    $('#pSend').disabled = false;
  }
  $('#pClose').onclick = () => $('#sheet').close();
  $('#pSend').onclick = send;
  $('#pSay').onkeydown = (e) => { if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); send(); } };
  $('#pForget').onclick = async () => { if (!confirm(`Clear everything ${title(current())[0]} remembers?`)) return; await api('/api/tj-team/forget', { id: open }); chat([]); };
  $('#pSave').onclick = async () => {
    Object.assign(current(), { name: $('#pEditName').value, brief: $('#pBrief').value, bio: $('#pEditBio').value, on: $('#pOn').checked });
    try { await save(); profile(); $('#pMsg').textContent = 'Saved.'; } catch (e) { $('#pMsg').textContent = e.message; }
  };
  $('#pPic').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const data = await new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(file); });
      current().portrait = (await api('/api/tj-team/portrait', { id: open, data })).portrait;
      profile(); draw();
    } catch (x) { $('#pMsg').textContent = x.message; }
    e.target.value = '';
  };
  $('#add').onclick = async () => {
    const name = prompt('Name and title, like: Jordan Lee · Editor');
    if (!name) return;
    roles.push({ id: `${name}`, name, brief: 'Describe the job and the expertise.', bio: '', on: true });
    try { await save(); meet(roles.at(-1).id); } catch (e) { roles.pop(); $('#teamMsg').textContent = e.message; }
  };

  /* ── jobs and saved work ── */
  function drawSaved(list) {
    $('#saved').replaceChildren(...(list.length ? list.map((f) => el('button', { className: 'btn', type: 'button', textContent: f.replace('.md', '').replace('_', ' '),
      onclick: async () => { try { $('#reader').textContent = (await api(`/api/tj-team/work?name=${encodeURIComponent(f)}`)).text; $('#reader').hidden = false; } catch (e) { $('#msg').textContent = e.message; } } })) : [el('span', { className: 'line', textContent: 'Nothing yet.' })]));
  }
  async function refresh(first) {
    try {
      const d = await api('/api/tj-team');
      $('#state').textContent = d.ready ? 'Her server is on. The team works there and nowhere else.' : 'Her server is off. Say Hi Bebe (about $0.47 an hour) and wait for the green light. You can meet and set up the team meanwhile.';
      if (first) { roles = d.roles; draw(); }
      drawSaved(d.work);
    } catch (e) { $('#state').textContent = e.message; }
  }
  $('#run').onclick = async () => {
    const task = $('#task').value.trim();
    if (!task) { $('#msg').textContent = 'Write the job first.'; return; }
    $('#run').disabled = true; $('#results').replaceChildren(); $('#msg').textContent = 'Sending…';
    try {
      const r = await fetch('/api/tj-team/run', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ task, who: $('#who').value }) });
      const reader = r.body.getReader(), dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { value, done } = await reader.read();
        buf += dec.decode(value || new Uint8Array(), { stream: !done });
        const lines = buf.split('\n'); buf = lines.pop();
        for (const line of lines.filter(Boolean)) {
          const e = JSON.parse(line);
          if (e.type === 'working') $('#msg').textContent = `${e.name} is working: ${e.task.slice(0, 90)}`;
          if (e.type === 'result') $('#results').append(el('div', { className: 'card out', textContent: `${e.name}\n\n${e.text}` }));
          if (e.type === 'saved') $('#msg').textContent = 'Done and saved.';
          if (e.type === 'error') $('#msg').textContent = e.message;
        }
        if (done) break;
      }
    } catch (e) { $('#msg').textContent = e.message; }
    $('#run').disabled = false; refresh();
  };
  refresh(true);
  setInterval(refresh, 15000);
})();
