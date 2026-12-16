/* The behaviour of TJ's HOLLA KIZZY design: the same wave, logo pulse, lips, console lights and chips as the design,
   with the real tools behind them (Qwen speech on our server, the mixing board's processing, the voice library). */
(() => {
  const $ = (s) => document.querySelector(s);
  const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
  const MODELS = [['VoiceDesign', 'design'], ['Base', 'clone'], ['CustomVoice', 'ready']];
  /* The design's five lips and where each sits in the picture. The description is what VoiceDesign is asked for. */
  const LIPS = [
    { name: 'Kizzy', c: 12, ready: 'Serena', voice: 'A woman in her forties, warm, low and unhurried, playful and direct' },
    { name: 'Amara', c: 32, ready: 'Serena', voice: 'A woman in her thirties, rich, confident and smooth' },
    { name: 'Nia', c: 52, ready: 'Vivian', voice: 'A young adult woman, bright, quick and friendly' },
    { name: 'Mei', c: 72.7, ready: 'Sohee', voice: 'A woman, soft, calm and precise' },
    { name: 'Claire', c: 90.5, ready: 'Serena', voice: 'A woman in her fifties, elegant, measured and clear' },
  ];
  const DIALECTS = ['Brooklyn', 'Atlanta', 'Lagos', 'London', 'Kingston', 'Houston', 'Toronto', 'Bay Area'];
  const HZ16 = [31, 63, 100, 160, 250, 400, 630, 1000, 1600, 2500, 4000, 6300, 8000, 10000, 12000, 16000];
  const FADERS = [70, 62, 58, 66, 72, 60, 55, 64, 68, 74, 61, 57, 63, 69, 65, 60]; // the design's resting positions = no change
  const EQ = [2, 3, 1, 0, -1, -2, 0, 2, 3, 3];
  const KNOBS = [['WARMTH', 60], ['BREATH', 40], ['GRIT', 25], ['CLARITY', 70], ['PITCH', 35], ['PACE', 50]];
  const TEAM = [['Front Desk', 'Inbound calls, booking', 'KIZZY · ATL'], ['Closer', 'Sales follow-ups', 'MARLON · BK'], ['Care', 'Support & returns', 'AUNTY RAE · KGN'], ['Hype', 'Promos & socials', 'DEX · HOU']];
  const S = { model: 0, agent: 0, dialect: 0, faders: [...FADERS], eq: [...EQ], knobs: KNOBS.map((k) => k[1]), server: null, voices: [], speaking: false, busy: false };

  /* ── sound ── */
  let ctx = null, analyser = null, mic = null, source = null, data = null;
  const audioCtx = () => { ctx ||= new AudioContext(); ctx.resume(); return ctx; };
  const watch = () => { const a = audioCtx().createAnalyser(); a.fftSize = 512; data = new Uint8Array(a.frequencyBinCount); return a; };
  const mix = () => {
    const [warm, breath, grit, clarity, pitch, pace] = S.knobs, d = KNOBS.map((k) => k[1]);
    const flat = window.HollaDesk.flat();
    return { ...flat, eq: S.eq.map((v, i) => v - EQ[i]),
      fx: { ...flat.fx, warmth: Math.max(0, (warm - d[0]) / 4), air: Math.max(0, (breath - d[1]) / 5), drive: Math.max(0, grit - d[2]), tone: Math.max(-10, Math.min(10, (clarity - d[3]) / 5)),
        pitch: Math.round((pitch - d[4]) / 8), speed: 100 + (pace - d[5]) } };
  };
  function stopSound() { try { source?.stop(); } catch {} source = null; S.speaking = false; if (!mic) analyser = null; draw(); }
  /* Play a made clip through the knobs, the 10-band EQ and the 16 console faders. */
  async function play(buffer) {
    stopSound();
    const ac = audioCtx(), m = mix();
    let shaped = buffer;
    if (m.fx.pitch || m.fx.speed !== 100) {
      const d = window.HollaDesk.pitchSpeed(buffer.getChannelData(0), buffer.sampleRate, m.fx.pitch, m.fx.speed / 100);
      shaped = ac.createBuffer(1, d.length, buffer.sampleRate); shaped.copyToChannel(d, 0);
    }
    source = ac.createBufferSource(); source.buffer = shaped;
    let head = window.HollaDesk.chain(ac, source, m).out;
    S.faders.forEach((v, i) => { if (v === FADERS[i]) return; const f = ac.createBiquadFilter(); f.type = 'peaking'; f.frequency.value = HZ16[i]; f.Q.value = 2; f.gain.value = (v - FADERS[i]) * 0.24; head.connect(f); head = f; });
    analyser = watch(); head.connect(analyser).connect(ac.destination);
    const mine = source;
    mine.onended = () => { if (source === mine) stopSound(); };
    mine.start(); S.speaking = true; draw();
  }

  /* ── the wave, the logo, the lips and the console lights (as in the design) ── */
  const bands = [];
  function loop() {
    const c = $('#wave'), t = performance.now() / 1000;
    let energy = 0;
    const w = (c.width = c.offsetWidth * 2), h = (c.height = c.offsetHeight * 2), x = c.getContext('2d');
    const n = 120, bw = w / n;
    if (analyser) analyser.getByteFrequencyData(data);
    for (let i = 0; i < n; i++) {
      const v = analyser ? data[Math.floor((i * data.length) / n / 2)] / 255
        : (0.25 + 0.75 * Math.abs(Math.sin(i * 0.33 + t * 3) * Math.sin(i * 0.07 - t * 1.3) + 0.3 * Math.sin(i * 1.7 + t * 9))) * 0.55 * (0.5 + 0.5 * Math.sin((Math.PI * i) / n));
      energy += v / n; bands[i] = v;
      const bh = Math.max(4, v * h * 0.9);
      x.fillStyle = `hsl(${300 - i * 2.3},100%,58%)`;
      x.fillRect(i * bw + bw * 0.2, (h - bh) / 2, bw * 0.6, bh);
    }
    const live = !!analyser, e = live ? energy * 2 : energy * 0.25, lg = $('#logo');
    lg.style.transform = `scale(${1 + e * 0.06},${1 + e * 0.14})`;
    lg.style.textShadow = `0 6px 0 #3b1d0b,0 0 ${10 + e * 60}px hsl(${(t * 60) % 360},100%,60%),0 20px 40px #000a`;
    document.querySelectorAll('.strip').forEach((strip, i) => {
      const lit = Math.round((bands[Math.floor(i * 7.5)] || 0) * (0.4 + S.faders[i] / 120) * 14);
      strip.querySelectorAll('.led').forEach((d, k) => { const on = k < lit; d.style.opacity = on ? 1 : 0.14; d.style.boxShadow = on ? `0 0 6px ${k > 10 ? '#ff2a1a' : '#ffc23a'}` : 'none'; });
    });
    document.querySelectorAll('.lip .pic').forEach((p, i) => { const s = S.speaking && i === S.agent ? Math.min(1, energy * 3) : 0; p.style.transform = `scale(${1.05 + s * 0.08},${1.05 + s * 0.18})`; p.style.filter = `brightness(${0.85 + s * 0.45})`; });
    requestAnimationFrame(loop);
  }

  /* ── drawing the changing parts ── */
  function draw() {
    const voiceName = MODELS[S.model][0].toUpperCase();
    document.querySelectorAll('[data-voice]').forEach((n) => { n.textContent = voiceName; });
    document.querySelectorAll('#models .chip').forEach((b, i) => b.classList.toggle('on', i === S.model));
    document.querySelectorAll('#dialects .chip').forEach((b, i) => b.classList.toggle('on', i === S.dialect));
    document.querySelectorAll('.lip').forEach((l, i) => {
      l.classList.toggle('sel', i === S.agent);
      l.querySelector('.status').textContent = S.speaking && i === S.agent ? '● SPEAKING' : i === S.agent ? 'SELECTED' : 'IDLE';
      l.querySelector('.model').textContent = `QWEN3-TTS · ${MODELS[S.model][0].toUpperCase()}`;
    });
    const st = S.server;
    const liveDot = $('#live .dot');
    if (liveDot) liveDot.className = `dot${st?.ready ? ' on' : st?.up ? ' warm' : ''}`;
    const liveTxt = $('#live span:last-child');
    if (liveTxt) liveTxt.textContent = st?.ready ? `Live · $${st.spentUsd.toFixed(2)}` : st?.up ? 'Warming up' : 'Voice server off';
    $('#serverBtn').textContent = st?.up ? 'Stop voice server' : 'Start voice server ($0.47/h)';
    $('#serverNote').textContent = S.model === 1 ? `Base copies: ${S.voices.find((v) => v.id === $('#msgs').dataset.voice)?.name || S.voices[0]?.name || 'no kept voice yet'}` : `Voice: ${LIPS[S.agent].name} · ${DIALECTS[S.dialect]}`;
  }
  function strip(v, i) {
    const cap = el('div', { className: 'cap' }), pointer = el('i');
    const set = (val) => { cap.style.top = `${(100 - val) * 1.6}px`; pointer.style.transform = `rotate(${(val - 50) * 2.4}deg)`; };
    const input = el('input', { type: 'range', min: 0, max: 100, value: v, ariaLabel: `${HZ16[i]} hertz` });
    input.oninput = () => { S.faders[i] = Number(input.value); set(S.faders[i]); };
    set(v);
    return el('div', { className: 'strip' }, el('div', { className: 'knob' }, pointer),
      el('div', { style: 'display:flex;gap:8px;height:190px' },
        el('div', { className: 'ledcol' }, ...Array.from({ length: 14 }, (_, k) => el('div', { className: `led${k > 10 ? ' hot' : ''}` }))),
        el('div', { className: 'track' }, el('div', { className: 'slot' }), cap, input)),
      el('span', { className: 'hz mono', textContent: HZ16[i] >= 1000 ? `${HZ16[i] / 1000}k` : `${HZ16[i]}` }));
  }
  function drawEq() {
    const names = ['32', '64', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'];
    $('#eq').replaceChildren(...S.eq.map((v, i) => {
      const db = el('b', { textContent: `${v > 0 ? '+' : ''}${v}` });
      const input = el('input', { className: 'v', type: 'range', min: -12, max: 12, step: 0.5, value: v, ariaLabel: `${names[i]} hertz` });
      input.oninput = () => { S.eq[i] = Number(input.value); db.textContent = `${S.eq[i] > 0 ? '+' : ''}${S.eq[i]}`; };
      return el('div', {}, db, input, el('span', { textContent: names[i] }));
    }));
  }

  /* ── talking to Kizzy's server ── */
  const api = async (url, body) => { const r = await fetch(url, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : undefined); const d = await r.json(); if (!d.ok) throw new Error(d.error); return d; };
  const bubble = (text, me = false) => { const m = el('div', { className: `msg${me ? ' me' : ''}`, textContent: text }); $('#msgs').append(m); $('#msgs').scrollTop = 1e6; return m; };
  async function speak(text) {
    if (S.busy || !text) return;
    const lip = LIPS[S.agent], [label, kind] = MODELS[S.model], dialect = DIALECTS[S.dialect];
    bubble(text, true);
    if (!S.server?.ready) { bubble('The voice server is off. Press Start voice server below, then send again.'); return; }
    S.busy = true;
    const out = bubble(`Making it: ${kind === 'clone' ? 'your kept voice' : lip.name} · Qwen3-TTS ${label}${kind === 'design' ? ` · ${dialect}` : ''}…`);
    try {
      const instruct = kind === 'design' ? `${lip.voice}. Speaks with a natural ${dialect} way of talking: its cadence and rhythm.` : kind === 'ready' ? `Speak naturally, with a ${dialect} feel.` : '';
      const r = await fetch('/api/holla/say', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind, text, instruct, speaker: lip.ready, voiceId: $('#msgs').dataset.voice || S.voices[0]?.id }) });
      if (!r.ok) throw new Error((await r.json()).error);
      const bytes = await r.arrayBuffer(), url = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
      const buffer = await audioCtx().decodeAudioData(bytes.slice(0));
      out.textContent = `▶ ${kind === 'clone' ? 'Your voice' : lip.name} · Qwen3-TTS ${label} · ${dialect}`;
      const again = el('button', { className: 'chip', type: 'button', textContent: 'Play with studio settings' });
      again.onclick = () => play(buffer);
      out.append(el('audio', { controls: true, src: url }), again);
      if (kind !== 'clone') { const k = el('button', { className: 'chip', type: 'button', textContent: 'Keep in the library' }); k.onclick = () => keep(k, bytes, `A designed voice: ${instruct || lip.ready}`); out.append(k); }
      await play(buffer);
    } catch (e) { out.textContent = e.message; }
    S.busy = false;
  }

  async function takeSample(file) {
    if (!file) return;
    const state = (text, pct) => { $('#cloneState').textContent = text; $('#bar').style.width = `${pct}%`; $('#clonePct').textContent = pct ? `${pct}%` : ''; };
    if (!$('#consent').checked) return state('TICK THE PERMISSION BOX FIRST', 0);
    try {
      state('READING THE SAMPLE', 25);
      const dataUrl = await new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(file); });
      state('CLEANING AND KEEPING', 60);
      const d = await api('/api/holla/add', { name: file.name.replace(/\.\w+$/, ''), consent: true, data: dataUrl, seconds: 60 });
      S.voices = d.voices; $('#msgs').dataset.voice = d.id; S.model = 1; draw(); drawLibrary();
      state('VOICE KEPT · CHOOSE BASE TO SPEAK WITH IT', 100);
    } catch (e) { state(String(e.message).slice(0, 60).toUpperCase(), 0); }
    $('#sample').value = '';
  }

  /* ── the library of voices: a grid, like Vanity's gallery ── */
  let sounding = '';
  const current = () => $('#msgs').dataset.voice || S.voices[0]?.id;
  async function hear(v) {
    if (sounding === v.id && S.speaking) { sounding = ''; stopSound(); return; }
    try {
      const r = await fetch(`/api/live/voices/audio?id=${encodeURIComponent(v.id)}`);
      if (!r.ok) throw new Error('no sound for this voice');
      const buffer = await audioCtx().decodeAudioData(await r.arrayBuffer());
      sounding = v.id; await play(buffer);
    } catch (e) { $('#count').textContent = e.message; }
  }
  async function change(body) {
    try { S.voices = (await api('/api/holla/update', body)).voices; } catch (e) { alert(e.message); }
    drawLibrary(); draw();
  }
  function voiceCard(v, i) {
    const art = LIPS[i % LIPS.length];
    const top = el('button', { className: 'vart', type: 'button', ariaLabel: `Play ${v.name}`, onclick: () => hear(v) },
      el('img', { src: '/assets/holla/lips-agents.webp', alt: '', style: `transform:translateY(-${art.c}%);filter:hue-rotate(${(Math.floor(i / LIPS.length) * 47) % 360}deg)` }),
      el('span', { textContent: '▶ Play' }));
    const adult = el('input', { type: 'checkbox', checked: !!v.adult });
    adult.onchange = () => {
      if (adult.checked && !confirm('The person whose voice this is agreed to adult (erotic) use, or it is a synthetic voice or your own?')) { adult.checked = false; return; }
      change({ id: v.id, adult: adult.checked });
    };
    return el('div', { className: `vcard${v.id === current() ? ' sel' : ''}` }, top, el('div', { className: 'vbody' },
      el('b', { textContent: v.name }),
      el('small', { className: 'mono', textContent: String(v.source || 'kept voice').toUpperCase() }),
      el('label', {}, adult, 'Cleared for erotic novels'),
      el('div', { className: 'vrow' },
        el('button', { className: 'chip', type: 'button', textContent: 'Use', onclick: () => { $('#msgs').dataset.voice = v.id; S.model = 1; draw(); drawLibrary(); $('#play').scrollIntoView(); } }),
        el('a', { className: 'chip', textContent: 'Mix', href: `/holla-mix.html?voice=${encodeURIComponent(v.id)}` }),
        el('button', { className: 'chip', type: 'button', textContent: 'Delete', onclick: () => { if (confirm(`Delete the voice “${v.name}” for good?`)) change({ id: v.id, remove: true }); } }))));
  }
  function drawLibrary() {
    const q = $('#search').value.trim().toLowerCase();
    const shown = S.voices.map((v, i) => [v, i]).filter(([v]) => `${v.name} ${v.source || ''} ${v.vernacular || ''} ${v.mind || ''}`.toLowerCase().includes(q));
    $('#count').textContent = `${S.voices.length} VOICES`;
    $('#vgrid').replaceChildren(...(shown.length ? shown.map(([v, i]) => voiceCard(v, i)) : [el('div', { className: 'empty', textContent: q ? 'No voice matches.' : 'No voices kept yet. Make one in the playground and press Keep, or drop a sample in the studio.' })]));
  }
  /* A made voice (VoiceDesign or CustomVoice) goes into the library under a name of your own. */
  async function keep(button, bytes, mind) {
    const name = prompt('Name this voice');
    if (!name) return;
    try {
      button.disabled = true; button.textContent = 'Keeping…';
      const data = await new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(new Blob([bytes], { type: 'audio/wav' })); });
      S.voices = (await api('/api/holla/add', { name, consent: true, data, seconds: 60, mind })).voices;
      button.textContent = 'In the library'; drawLibrary(); draw();
    } catch (e) { button.disabled = false; button.textContent = e.message.slice(0, 50); }
  }

  /* ── wiring ── */
  $('#models').append(...MODELS.map(([name], i) => el('button', { className: 'chip', type: 'button', textContent: name, onclick: () => { S.model = i; draw(); } })));
  $('#dialects').append(...DIALECTS.map((name, i) => el('button', { className: 'chip', type: 'button', textContent: name, onclick: () => { S.dialect = i; draw(); } })));
  $('#lips').append(...LIPS.map((a, i) => el('button', { className: 'lip', type: 'button', onclick: () => { S.agent = i; draw(); } },
    el('div', { className: 'pic' }, el('img', { src: '/assets/holla/lips-agents.webp', alt: '', style: `transform:translateY(-${a.c}%)` })),
    el('div', { className: 'veil' }),
    el('div', { className: 'who' }, el('b', { textContent: a.name }), el('small', { className: 'mono model', style: 'color:#f4d9b0' }), el('small', { className: 'mono status' })))));
  $('#strips').append(...S.faders.map(strip));
  drawEq();
  $('#knobs').append(...KNOBS.map(([name], i) => {
    const b = el('b', { textContent: S.knobs[i] }), input = el('input', { type: 'range', min: 0, max: 100, value: S.knobs[i], ariaLabel: name });
    input.oninput = () => { S.knobs[i] = Number(input.value); b.textContent = S.knobs[i]; };
    return el('label', {}, el('span', {}, name, b), input);
  }));
  $('#team').append(...TEAM.map(([name, role, voice]) => el('div', { className: 'agent' }, el('b', { textContent: name }), el('p', { textContent: role }), el('small', { className: 'mono', textContent: voice }))));
  [['Kizzy', 'It’s more than cloning. Qwen3-TTS ships three versions, Apache 2.0.'], ['', 'VoiceDesign: invents a new voice from a written description. Use for novel characters.'], ['', 'Base: copies a voice from a short sample. Use for your own voice, or someone who said yes.'], ['', 'CustomVoice: ready-made voices you direct for emotion and style. Use for quick narration.']].forEach(([, t]) => bubble(t));
  $('#flat').onclick = () => { S.eq = S.eq.map(() => 0); drawEq(); };
  $('#say').onsubmit = (e) => { e.preventDefault(); const t = $('#draft').value.trim(); if (!t) return; $('#draft').value = ''; audioCtx(); speak(t); };
  $('#deploy').onclick = () => { $('#teamNote').textContent = 'Deploying a phone team is not built yet. These four are the plan.'; };
  $('#serverBtn').onclick = async () => {
    try {
      if (S.server?.up) S.server = await api('/api/holla/server', { action: 'stop' });
      else if (confirm('Rent the A16 voice server at $0.47 an hour, 2 hours at most?')) S.server = await api('/api/holla/server', { action: 'start', confirm: true });
    } catch (e) { bubble(e.message); }
    draw();
  };
  $('#sample').onchange = (e) => takeSample(e.target.files[0]);
  const drop = $('#drop');
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); takeSample(e.dataTransfer.files[0]); };
  $('#mic').onclick = async () => {
    if (mic) { mic.getTracks().forEach((t) => t.stop()); mic = null; analyser = null; $('#mic').textContent = 'USE MIC'; return; }
    try {
      mic = await navigator.mediaDevices.getUserMedia({ audio: true });
      analyser = watch(); audioCtx().createMediaStreamSource(mic).connect(analyser); $('#mic').textContent = '● MIC LIVE';
    } catch { $('#mic').textContent = 'MIC BLOCKED'; }
  };
  const poll = async () => { try { S.server = await api('/api/holla/server'); draw(); } catch {} setTimeout(poll, 8000); };
  $('#search').oninput = drawLibrary;
  api('/api/holla').then((d) => { S.voices = d.voices; draw(); drawLibrary(); }).catch((e) => { $('#count').textContent = e.message; });
  draw(); loop(); poll();
})();
