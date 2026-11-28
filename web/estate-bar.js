/* The estate bar under the Vanity screen (2026-11-28 CST): pick an estate, press Hi Bebe, type, Enter. Each estate is
   wired to its own GPU server; renders from this bar go only there and appear on the screen above. */
(() => {
  const bar = document.getElementById('estate');
  if (!bar) return;
  const q = (s) => bar.querySelector(s);
  /* engine = the Vanity engine; gpu = the server route that powers it. Château has no server of its own yet. */
  const ESTATES = {
    loft: { name: 'Kizzy Loft', engine: 'lite', gpu: '/api/loft-gpu', button: '#mLite', card: 'A16', rate: 0.471, note: 'Kandinsky 6 Lite, with sound. A 5 s clip took about 18 minutes on this card.' },
    chateau: { name: 'Kizzy Château', engine: 'standard', gpu: null, button: '#mStandard', note: 'Wan 2.2 has no server of its own yet, so Hi Bebe cannot power it.' },
    highclere: { name: 'Kizzy Highclere', engine: 'flagship', gpu: '/api/highclere-gpu', button: '#mFlagship', card: 'A100', rate: 2.397, note: 'Kandinsky Pro. Vultr has refused this card until your monthly limit is raised.' },
  };
  let pick = localStorage.getItem('kv.estate'), server = null, busy = false, shown = null;
  if (!ESTATES[pick]) pick = 'loft';
  const say = (text, bad) => { q('#eMsg').textContent = text; q('#eMsg').classList.toggle('bad', !!bad); };
  const call = async (url, body) => { const r = await fetch(url, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : undefined); const d = await r.json(); if (!r.ok || d.ok === false) throw new Error(d.error || `HTTP ${r.status}`); return d; };

  /* One picture for the whole studio (S.ref): set or removed anywhere, the bar follows, and the tick starts over. */
  function followPicture() {
    if (S.ref === shown) return;
    shown = S.ref;
    q('#ePic').textContent = S.ref ? '✓ Picture' : '＋ Picture';
    q('#eOkRow').hidden = !S.ref;
    q('#eOk').checked = false;
  }
  function draw() {
    const e = ESTATES[pick], up = !!server?.up, ready = !!server?.ready;
    q('#eEstate').value = pick;
    /* The same siren as Home: green ready, amber starting, red off (flashing if the last try failed). */
    const siren = q('#eSiren'), light = ready ? 'siren-on' : up ? 'siren-warm' : server?.error ? 'siren-fault' : 'siren-off';
    if (!siren.classList.contains(light)) siren.className = `storyville-siren ${light}`;
    const secs = up && server.startedAt ? Math.max(0, Math.round((Date.now() - server.startedAt) / 1000)) : 0;
    q('#eState').textContent = !e.gpu ? 'no server' : ready ? `${e.name} ready · $${(server.spentUsd || 0).toFixed(2)}` : up ? `${server.phase} · ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` : server?.error ? server.error.slice(0, 140) : 'off';
    siren.setAttribute('aria-label', `TJ MODE ${q('#eState').textContent}`);
    const b = q('#eBebe');
    b.disabled = !e.gpu || busy;
    b.textContent = !e.gpu ? 'Hi Bebe' : up ? 'Bye Bebe' : `Hi Bebe · $${e.rate.toFixed(2)}/h`;
    b.classList.toggle('bye', up);
    q('#eSend').disabled = !ready;
    q('#eHint').textContent = e.note;
  }
  async function refresh() {
    const e = ESTATES[pick];
    if (!e.gpu) { server = null; return draw(); }
    try { const s = await call(e.gpu); if (e === ESTATES[pick]) server = s; } catch (x) { say(x.message, true); }
    draw();
  }
  function choose(id) {
    pick = id; server = null; localStorage.setItem('kv.estate', id); say('');
    document.querySelector(ESTATES[id].button)?.click(); // the studio's own engine switch follows
    draw(); refresh();
  }
  q('#eEstate').onchange = (ev) => choose(ev.target.value);
  for (const [id, e] of Object.entries(ESTATES)) document.querySelector(e.button)?.addEventListener('click', () => { if (pick !== id) { pick = id; server = null; localStorage.setItem('kv.estate', id); draw(); refresh(); } });

  /* Bye Bebe destroys every rented server, then reports what Vultr shows. */
  async function byeAll() {
    say('Bye Bebe: destroying every rented server…');
    const d = await (await fetch('/api/bye', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).json();
    say(d.say || d.error, !d.ok);
    await refresh();
  }
  /* If something else is still rented (another estate, her brain, HOLLA), its Bye Bebe stays on screen. */
  async function others() {
    try {
      const mine = ESTATES[pick].name;
      const up = (await call('/api/bye')).up.filter((n) => !(server?.up && n === mine));
      q('#eByeAll').hidden = !up.length;
      q('#eByeAll').textContent = `Bye Bebe · ${up.join(', ')}`;
    } catch {}
  }
  q('#eByeAll').onclick = () => byeAll().then(others).catch((x) => say(x.message, true));
  setInterval(others, 6000); others();

  /* One click on, one click off. The price is on the button. */
  q('#eBebe').onclick = async () => {
    const e = ESTATES[pick];
    busy = true; draw();
    try {
      if (server?.up) await byeAll();
      else { say(`Renting the ${e.card} for ${e.name}, 2 hours at most. Wait for the green light.`); server = await call(e.gpu, { action: 'start', confirm: true, hours: 2 }); }
    } catch (x) { say(x.message, true); }
    busy = false; draw(); refresh();
  };

  async function take(file) {
    if (!file?.type.startsWith('image/')) return;
    const img = await loadImage(URL.createObjectURL(file));
    const picture = toDataUrl(img, img.naturalWidth, img.naturalHeight);
    setRef(picture);
    document.querySelector('#stage').replaceChildren(Object.assign(document.createElement('img'), { src: picture, alt: 'Your starting picture' }));
    followPicture();
    say(`${file.name || 'Pasted picture'} is on the screen. Write what happens, then press Enter.`);
  }
  q('#eFile').onchange = (ev) => { take(ev.target.files[0]); ev.target.value = ''; };
  q('#eText').addEventListener('paste', (ev) => { const f = [...ev.clipboardData.files][0]; if (f) { ev.preventDefault(); take(f); } });
  bar.addEventListener('dragover', (ev) => ev.preventDefault());
  bar.addEventListener('drop', (ev) => { ev.preventDefault(); take(ev.dataTransfer.files[0]); });

  async function send() {
    const text = q('#eText').value.trim();
    if (!text) return say('Write what happens first.', true);
    if (!server?.ready) return say('Press Hi Bebe and wait for the green light.', true);
    followPicture();
    if (S.ref && !q('#eOk').checked) return say('Tick the box under the picture first.', true);
    try {
      S.engine = ESTATES[pick].engine;
      say('Sending to your server…');
      await startRender([text], '#eMsg', { own: true, consent: !S.ref || q('#eOk').checked });
    } catch (x) { say(x.message, true); }
  }
  q('#eSend').onclick = send;
  q('#eText').addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); send(); } });

  /* What the node cluster makes or is given shows on the front screen too. */
  addEventListener('message', (ev) => {
    if (ev.origin !== location.origin || ev.source !== document.getElementById('backendFrame')?.contentWindow) return;
    if (ev.data?.kv === 'ready') { sent = ''; return mirror(); }
    if (ev.data?.kv !== 'stage') return;
    if (typeof ev.data.prompt === 'string') { q('#eText').value = ev.data.prompt; return; }
    if (/^data:image\//.test(ev.data.image || '') && ev.data.image !== S.ref) { setRef(ev.data.image); followPicture(); }
    if (typeof ev.data.ok === 'boolean') { q('#eOk').checked = ev.data.ok; return; }
    if (ev.data.file) stageShow('#stage', ev.data.file);
    else if (/^data:image\//.test(ev.data.image || '')) document.querySelector('#stage').replaceChildren(Object.assign(document.createElement('img'), { src: ev.data.image, alt: 'Picture given to the cluster' }));
  });

  /* The two sides mirror: the picture, words, tick and latest clip here are the same in the lab. */
  let sent = '', converting = false;
  async function mirror() {
    const frame = document.getElementById('backendFrame')?.contentWindow;
    if (!frame || converting) return;
    followPicture();
    let image = S.ref || '';
    if (image && !image.startsWith('data:')) { converting = true; try { image = await urlToDataUrl(image); } catch { image = ''; } converting = false; }
    const clip = document.querySelector('#stage video')?.getAttribute('src') || '';
    const state = { kv: 'mirror', image, prompt: q('#eText').value || document.getElementById('prompt').value, ok: q('#eOk').checked, clip };
    const key = JSON.stringify([image.length, image.slice(-40), state.prompt, state.ok, clip]);
    if (key !== sent) { sent = key; frame.postMessage(state, location.origin); }
  }
  setInterval(mirror, 700);

  document.querySelector(ESTATES[pick].button)?.click();
  draw(); refresh();
  setInterval(refresh, 8000);
  setInterval(followPicture, 500);
  setInterval(draw, 1000); // the boot clock ticks
  /* While this estate's server is on, the Render button on the left uses it too, never the free online engine. */
  window.estateOwn = () => (server?.up && ESTATES[pick].engine === S.engine ? { own: true, consent: !S.ref || q('#eOk').checked } : {});
})();
