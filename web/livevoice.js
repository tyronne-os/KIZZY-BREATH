/* Kizzy Live in the right-hand panel, plus the voice gallery inside Admin -> Voice suite. */
(() => {
  const L = { ws: null, stream: null, ctx: null, node: null, play: null, at: 0, sources: [], history: [], starting: false };
  const $id = (x) => document.getElementById(x);
  const j = async (url, body) => {
    const r = await fetch(url, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : undefined);
    const d = await r.json();
    if (!r.ok || d.ok === false) throw new Error(d.error || `HTTP ${r.status}`);
    return d;
  };
  const state = (t) => { const el = $id('vcState'); if (el) el.textContent = t; };
  const note = (t) => vcAddTranscript('system', t);

  /* Green means she is on: warming up or live. */
  function lamp(on) {
    const b = $id('vcStart');
    b.style.background = on ? '#22c55e' : '';
    b.style.color = on ? '#04210f' : '';
    b.style.boxShadow = on ? '0 0 14px rgba(34,197,94,.8)' : '';
    b.style.opacity = on ? '1' : '';
  }
  function relabel(id, text) {
    const b = $id(id);
    const span = b.querySelector('span');
    if (span) span.textContent = text; else b.append(` ${text}`);
    b.title = text;
  }

  function stopPlayback() {
    for (const s of L.sources) { try { s.stop(); } catch {} }
    L.sources = []; L.at = 0;
  }

  async function playChunk(buf) {
    const audio = await L.play.decodeAudioData(buf);
    const src = L.play.createBufferSource();
    src.buffer = audio; src.connect(L.play.destination);
    L.at = Math.max(L.at, L.play.currentTime + 0.03);
    src.start(L.at); L.at += audio.duration;
    L.sources.push(src);
    vcSetVisual('speaking'); state('Speaking…');
    src.onended = () => { L.sources = L.sources.filter((x) => x !== src); if (!L.sources.length && L.ws) { vcSetVisual('listening'); state('Listening…'); } };
  }

  /* Browsers keep sound off until the page is clicked once; say so and unlock on that click. */
  function unlockOnClick(ctx) {
    if (ctx.state !== 'suspended') return;
    ctx.resume().catch(() => {});
    setTimeout(() => {
      if (ctx.state !== 'suspended') return;
      toast('Click anywhere once so you can hear her', '');
      document.addEventListener('pointerdown', () => ctx.resume(), { once: true });
    }, 400);
  }

  /* A short tone when she connects: proof that your speakers work. */
  function chime() {
    const o = L.play.createOscillator(), g = L.play.createGain();
    o.frequency.value = 660; g.gain.value = 0.08;
    o.connect(g); g.connect(L.play.destination);
    o.start(); o.stop(L.play.currentTime + 0.18);
  }

  async function waitForGpu() {
    let s = await j('/api/live/wake', {});
    if (s.ready) return true;
    note('Waking her GPU. This can take a few minutes the first time.');
    for (let i = 0; i < 90 && L.starting; i++) {
      await new Promise((r) => setTimeout(r, 5000));
      s = await j('/api/live/status');
      state(`Warming up, stand by (${s.detail || s.stage.toLowerCase().replace(/_/g, ' ')})`);
      if (s.ready) return true;
      if (/ERROR/.test(s.stage) || s.detail?.includes('Error')) throw new Error(`GPU failed: ${s.detail || s.stage}`);
    }
    return false;
  }

  async function start() {
    if (L.starting) return;
    if (L.ws) stop();
    L.starting = true;
    redLamp(false);
    $id('vcStop').disabled = false;
    lamp(true);
    try {
      state('Asking for your microphone…'); toast('Starting her voice… allow the microphone if asked', '');
      try {
        L.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      } catch (e) {
        throw new Error(e.name === 'NotAllowedError' ? 'This browser blocks the microphone. Open http://127.0.0.1:8099 in Google Chrome and allow the microphone.'
          : e.name === 'NotFoundError' ? 'No microphone was found in this browser. Open http://127.0.0.1:8099 in Google Chrome.' : `Microphone: ${e.message}`);
      }
      state('Warming up, stand by…');
      L.play = new AudioContext();
      unlockOnClick(L.play);
      L.play.resume().catch(() => {});
      if (!(await waitForGpu())) return stop();
      const expert = $id('vcExpert').value;
      callMode = expert;
      const ws = new WebSocket(`ws://${location.host}/api/voice/live`);
      ws.binaryType = 'arraybuffer';
      L.ws = ws;
      let chain = Promise.resolve();
      ws.onopen = () => { state('Connecting her voice…'); ws.send(JSON.stringify({ type: 'start', expert, history: L.history.slice(-12) })); };
      ws.onmessage = (ev) => {
        if (ev.data instanceof ArrayBuffer) { chain = chain.then(() => playChunk(ev.data)).catch(() => {}); return; }
        const m = JSON.parse(ev.data);
        if (m.type === 'ready') { L.starting = false; openMic(); chime(); state('Listening…'); vcSetVisual('listening'); note('She is on. Say something.'); }
        else if (m.type === 'listening') state('Hearing you…');
        else if (m.type === 'user') { vcAddTranscript('user', m.text); L.history.push({ role: 'user', content: m.text }); state('Thinking…'); L.line = ''; }
        else if (m.type === 'audio') { if (!L.line) vcAddTranscript('agent', m.text); L.line = `${L.line || ''} ${m.text}`.trim(); vcUpdateLastTranscript('agent', L.line); if (m.first_after) { const t = $id('vcThinking'); if (t) t.textContent = `${m.first_after}s`; } }
        else if (m.type === 'turn_end') { if (m.text) L.history.push({ role: 'assistant', content: m.text }); }
        else if (m.type === 'interrupt') { chain = chain.then(stopPlayback); stopPlayback(); }
        else if (m.type === 'error') note(`⚠ ${m.message}`);
      };
      ws.onclose = () => { if (L.ws === ws) stop(); };
      $id('vcDot')?.classList.add('on');
    } catch (e) { stop(); note(`⚠ ${e.message}`); toast(e.message, 'err'); state(e.message.includes('microphone') ? 'Microphone blocked' : 'Could not start'); }
  }

  function openMic() {
    L.ctx = new AudioContext({ sampleRate: 16000 });
    unlockOnClick(L.ctx);
    const source = L.ctx.createMediaStreamSource(L.stream);
    L.node = L.ctx.createScriptProcessor(1024, 1, 1);
    let frames = 0, loudest = 0, shown = 0;
    const ws = L.ws;
    /* Say so if the mic is not actually delivering sound. */
    setTimeout(() => {
      if (L.ws !== ws) return;
      const problem = !frames ? 'Your mic is not sending. Press Hi Bebe again.'
        : loudest < 0.01 ? 'Your mic is silent. Check the input device and volume in system Sound settings.' : '';
      if (problem) { note(`⚠ ${problem}`); toast(problem, 'err'); state(problem); }
    }, 6000);
    L.node.onaudioprocess = (e) => {
      if (L.ws?.readyState !== WebSocket.OPEN) return;
      const f = e.inputBuffer.getChannelData(0);
      let peak = 0;
      for (let i = 0; i < f.length; i++) peak = Math.max(peak, Math.abs(f[i]));
      frames += 1; loudest = Math.max(loudest, peak);
      const label = $id('vcState');
      if (Date.now() - shown > 200 && label?.textContent.startsWith('Listening')) {
        shown = Date.now();
        label.textContent = `Listening ${'▮'.repeat(Math.min(8, Math.round(peak * 30))) || '·'}`;
      }
      const out = new Int16Array(f.length);
      for (let i = 0; i < f.length; i++) out[i] = Math.max(-32768, Math.min(32767, f[i] * 32767));
      L.ws.send(out.buffer);
    };
    source.connect(L.node); L.node.connect(L.ctx.destination);
  }

  function stop() {
    L.starting = false;
    const ws = L.ws; L.ws = null; ws?.close();
    stopPlayback();
    L.node?.disconnect(); L.node = null;
    L.stream?.getTracks().forEach((t) => t.stop()); L.stream = null;
    L.ctx?.close(); L.ctx = null; L.play?.close(); L.play = null;
    $id('vcStart').disabled = false; $id('vcStop').disabled = false;
    lamp(false);
    $id('vcDot')?.classList.remove('on'); state('Idle'); vcSetVisual('idle');
  }

  /* A call carries its mode's instructions from the moment it connects, so a mode change reconnects it. */
  let callMode = null;
  async function switchMode(mode) {
    if (!(L.ws || L.starting) || callMode === mode) return;
    stop();
    note(mode === 'tj' ? '♥ Switching her to TJ mode…' : '▪ Switching her to Task mode…');
    await new Promise((r) => setTimeout(r, 600));
    start();
  }

  window.KizzyLive = { start, stop, switchMode };

  relabel('vcStart', 'Hi Bebe');
  relabel('vcStop', 'Bye Bebe');
  $id('vcStop').disabled = false;
  /* Bye Bebe turns the whole feature off. It stays red until Hugging Face confirms the GPU is off. */
  let closing = false;
  function redLamp(on) {
    const b = $id('vcStop');
    b.style.transition = on ? '' : 'background 2s ease, box-shadow 2s ease, color 2s ease';
    b.style.background = on ? '#ef4444' : '';
    b.style.color = on ? '#fff' : '';
    b.style.boxShadow = on ? '0 0 14px rgba(239,68,68,.85)' : '';
    b.style.opacity = on ? '1' : '';
  }
  const isOff = (s) => ['PAUSED', 'SLEEPING', 'STOPPED'].includes(s.stage);

  $id('vcStop').addEventListener('click', async () => {
    if (closing) return;
    closing = true;
    redLamp(true);
    $id('vcStart').disabled = true;
    state('Shutting down…');
    try {
      const rented = await (await fetch('/api/bye', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).json(); // Bye Bebe also destroys every rented server
      if (!rented.ok) toast(rented.say || 'Rented servers not confirmed off: check console.vultr.com', 'err');
      let s = await j('/api/live/pause', {});
      for (let i = 0; i < 30 && !isOff(s); i++) {
        await new Promise((r) => setTimeout(r, 3000));
        s = await j('/api/live/status');
      }
      if (!isOff(s)) throw new Error(`it still reports ${s.stage}`);
      redLamp(false);
      state('Off · GPU confirmed off');
      toast(`Bye Bebe. The voice GPU is off. ${rented.say || ''}`, 'ok');
    } catch (e) {
      /* Stay red: she may still be billing. Pressing again retries. */
      state('GPU NOT confirmed off · press again');
      toast(`The GPU may still be billing: ${e.message}`, 'err');
    } finally {
      closing = false;
      $id('vcStart').disabled = false;
    }
  });

  /* Live on load: warm up as soon as the page opens, then connect if the mic is already allowed. */
  let loadCancelled = false;
  $id('vcStop').addEventListener('click', () => { loadCancelled = true; });
  $id('vcStart').addEventListener('click', () => { loadCancelled = true; });
  async function liveOnLoad() {
    if (new URLSearchParams(location.search).has('nowarm')) return; /* open the page without waking the GPU */
    try {
      await new Promise((r) => setTimeout(r, 800));
      let w = await j('/api/live/prewarm', { expert: $id('vcExpert').value });
      while (['waking', 'memory'].includes(w.phase) && !loadCancelled) {
        state(w.phase === 'memory' ? 'Loading her memory…' : 'Warming up, stand by…');
        await new Promise((r) => setTimeout(r, 3000));
        w = await j('/api/live/prewarm');
      }
      if (loadCancelled || L.ws || L.starting) return;
      if (w.phase === 'failed') return state(`Warm-up failed: ${w.error}`);
      const mic = await navigator.permissions.query({ name: 'microphone' }).catch(() => null);
      /* Only connect by itself if this browser will really run audio without a click. */
      const probe = new AudioContext();
      await new Promise((r) => setTimeout(r, 300));
      const audible = probe.state === 'running';
      probe.close();
      if (mic?.state === 'granted' && audible) return start();
      state('Ready · press Hi Bebe');
      lamp(false);
      toast('She is warmed up. Press Hi Bebe.', 'ok');
    } catch (e) { state(`Warm-up failed: ${e.message}`); }
  }
  liveOnLoad();

  /* ── gallery ─────────────────────────────────────────────── */
  async function toWav(blob) {
    const ctx = new AudioContext();
    const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
    ctx.close();
    const off = new OfflineAudioContext(1, Math.ceil(Math.min(decoded.duration, 30) * 24000), 24000);
    const src = off.createBufferSource(); src.buffer = decoded; src.connect(off.destination); src.start();
    const pcm = (await off.startRendering()).getChannelData(0);
    const view = new DataView(new ArrayBuffer(44 + pcm.length * 2));
    const text = (o, s) => [...s].forEach((c, i) => view.setUint8(o + i, c.charCodeAt(0)));
    text(0, 'RIFF'); view.setUint32(4, 36 + pcm.length * 2, true); text(8, 'WAVEfmt ');
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, 24000, true); view.setUint32(28, 48000, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    text(36, 'data'); view.setUint32(40, pcm.length * 2, true);
    pcm.forEach((v, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true));
    return new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(new Blob([view])); });
  }

  function buildAdmin() {
    const host = document.querySelector('#admin-panel-voice .admin-form');
    if (!host || $id('lvBox')) return;
    const box = document.createElement('div');
    box.className = 'admin-section'; box.id = 'lvBox';
    box.innerHTML = `
      <div class="admin-sect-title">LIVE VOICE · GPU ($0.40 per hour while awake)</div>
      <div class="admin-hint" id="lvStatus">Press Check to see the GPU.</div>
      <div class="admin-btnrow"><button class="admin-btn ghost" id="lvCheck">Check</button><button class="admin-btn" id="lvWake">Wake</button><button class="admin-btn ghost" id="lvPause">Pause (stop billing)</button></div>
      <div class="admin-sect-title">VOICE GALLERY</div>
      <div id="lvList"></div>
      <div class="admin-sect-title">CLONE A VOICE</div>
      <div class="admin-hint">6 to 30 seconds, one speaker, clean audio.</div>
      <input type="text" class="admin-big" id="lvName" placeholder="Voice name"/>
      <input type="file" id="lvFile" accept="audio/*,video/mp4"/>
      <button class="admin-btn ghost" id="lvRec">● Record 12 s</button>
      <textarea class="admin-big" id="lvVern" rows="4" placeholder="Vernacular: how she talks in this voice. Dialect, favorite words, pet names, pace…"></textarea>
      <label class="admin-hint" style="display:block"><input type="checkbox" id="lvConsent"/> This is my own voice, or I have the speaker's permission to clone it.</label>
      <button class="admin-btn" id="lvAdd">Save to gallery</button>
      <div class="admin-hint" id="lvMsg"></div>`;
    host.appendChild(box);
    const say = (t) => { $id('lvMsg').textContent = t; };
    const gpu = async (path, body) => {
      $id('lvStatus').textContent = 'Checking…';
      try { const s = await j(path, body); $id('lvStatus').textContent = `${s.stage} · ${s.hardware}${s.detail ? ` · ${s.detail}` : ''}`; }
      catch (e) { $id('lvStatus').textContent = e.message; }
    };
    $id('lvCheck').onclick = () => gpu('/api/live/status');
    $id('lvWake').onclick = () => gpu('/api/live/wake', {});
    $id('lvPause').onclick = () => gpu('/api/live/pause', {});

    const render = (d) => {
      $id('lvList').innerHTML = d.voices.map((v) => `
        <div data-v="${esc(v.id)}" style="margin-bottom:12px">
          <div class="admin-hint">${v.id === d.active ? '✅ ' : ''}${esc(v.name)} · ${esc(v.source)}</div>
          <audio controls preload="none" src="/api/live/voices/audio?id=${esc(v.id)}"></audio>
          <textarea class="admin-big" rows="2" placeholder="Vernacular">${esc(v.vernacular)}</textarea>
          <label class="admin-hint">Expressiveness <input type="range" min="0.5" max="1.2" step="0.05" value="${v.temperature}"/></label>
          <div class="admin-btnrow"><button class="admin-btn" data-a="use">Use this voice</button><button class="admin-btn ghost" data-a="save">Save changes</button><button class="admin-btn ghost" data-a="remove">Delete</button></div>
        </div>`).join('') || '<div class="admin-hint">No voices yet. Start her voice service, then reopen this tab.</div>';
    };
    const load = async () => { try { render(await j('/api/live/voices')); } catch (e) { say(e.message); } };
    $id('lvList').onclick = async (e) => {
      const action = e.target.dataset?.a; if (!action) return;
      const row = e.target.closest('[data-v]');
      if (action === 'remove' && !window.confirm('Delete this voice?')) return;
      try {
        render(await j('/api/live/voices/update', { id: row.dataset.v, vernacular: row.querySelector('textarea').value, temperature: Number(row.querySelector('input[type=range]').value), use: action === 'use', remove: action === 'remove' }));
        say('Saved. It applies on your next call.');
      } catch (err) { say(err.message); }
    };
    let recorded = null;
    $id('lvRec').onclick = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const rec = new MediaRecorder(stream); const parts = [];
        rec.ondataavailable = (e) => parts.push(e.data);
        rec.onstop = () => { recorded = new Blob(parts); stream.getTracks().forEach((t) => t.stop()); say('Recording ready. Press Save to gallery.'); };
        rec.start(); say('Recording for 12 seconds… speak now.'); setTimeout(() => rec.stop(), 12000);
      } catch (e) { say(`Microphone: ${e.message}`); }
    };
    $id('lvFile').onchange = () => { recorded = null; };
    $id('lvAdd').onclick = async () => {
      const blob = recorded || $id('lvFile').files[0];
      if (!blob) return say('Choose a file or record first.');
      if (!$id('lvConsent').checked) return say('Tick the permission box first.');
      say('Preparing the sample…');
      try {
        render(await j('/api/live/voices', { name: $id('lvName').value, vernacular: $id('lvVern').value, consent: true, audio: await toWav(blob) }));
        say('Added to the gallery. Press "Use this voice".');
        $id('lvConsent').checked = false; recorded = null; $id('lvFile').value = '';
      } catch (e) { say(e.message); }
    };
    document.querySelector('[data-admin-tab="voice"]')?.addEventListener('click', load);
    load();
  }
  buildAdmin();
})();
