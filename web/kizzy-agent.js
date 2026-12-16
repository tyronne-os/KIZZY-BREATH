/* Floating Kizzy: her face, hands-free ears, and the chat composer under her control.
   Ears: local faster-whisper (/api/stt). Voice: speak(), the Kokoro voice from Voice Studio. No browser speech, ever.
   Mode: Kizzy Rhythm on the server decides Task or TJ by the clock and by the home time TJ tells her. */
(() => {
  const FACE = { task: '/assets/kizzy-task-face-tight.jpg', tj: '/assets/kizzy-tj.jpg' };
  const K = { on: false, ctx: null, stream: null, node: null, floor: 0.01, speech: [], pre: [], talking: false,
    silentMs: 0, speechMs: 0, busy: false, dictating: false, lastAdded: '', rh: null, mode: null, prepping: false, rate: 48000 };
  const $q = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const clock = (ms) => (ms ? new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '—');
  const post = async (url, body) => {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.ok === false) throw new Error(d.error || `HTTP ${r.status}`);
    return d;
  };

  /* ── DOM ── */
  const el = document.createElement('div');
  el.id = 'kzAgent';
  el.innerHTML = `
    <div class="kzCaption" id="kzCaption"></div>
    <div class="kzFaceWrap" id="kzFaceWrap" title="Click: talk to Kizzy (Alt+K) · drag to move">
      <canvas class="kzWave" id="kzWave" aria-hidden="true"></canvas>
      <div class="kzRing" id="kzRing"></div>
      <img class="kzFace" id="kzFace" alt="Kizzy" src="${FACE.task}" />
      <span class="kzMic" id="kzMic">●</span>
      <div class="kzHoverControls" id="kzHoverControls" role="toolbar" aria-label="Kizzy voice controls">
        <button class="kzHover kzVolBtn" id="kzVol" title="Volume">🔊</button>
        <input type="range" class="kzVolSlider" id="kzVolSlider" min="0" max="150" value="100" title="Her voice volume" />
        <button class="kzHover kzSetBtn" id="kzSet" title="Voice Studio">⚙</button>
      </div>
      <button class="kzHover kzMuteBtn" id="kzMute" title="Mute her voice (she keeps listening)">🔊</button>
      <button class="kzHover kzBrbBtn" id="kzBrb" title="BRB: she rests until you say 'Kizzy, I'm back' or click her">BRB</button>
      <span class="kzZzz">BRB</span>
    </div>
    <div class="kzBar">
      <span class="kzMode" id="kzMode">…</span>
      <span class="kzHome" id="kzHome"></span>
      <button class="kzIcon kzCall" id="kzCall" title="Live call: PersonaPlex full-duplex voice (talk over each other, like a phone call)">☎</button>
      <button class="kzIcon" id="kzGear" title="Schedule, home time, Lulu render queue">⚙</button>
      <button class="kzIcon" id="kzFlatBtn" title="Clear the board: drop the chat to a flatline (Alt+C)">▁</button>
      <button class="kzIcon" id="kzSide" title="Move Kizzy to the other side">⇄</button>
      <button class="kzIcon" id="kzPanel" title="Show or hide the buttons (or say 'show everything')">▤</button>
    </div>
    <div class="kzPop" id="kzPop" hidden></div>
    <div class="kzStudio" id="kzStudio" hidden aria-label="Voice Studio"></div>`;
  document.body.append(el);
  $q('#kzPop').innerHTML = `
    <button class="kzClose" id="kzClose" title="Close (Esc)">×</button>
    <div class="kzType">
      <textarea id="kzText" rows="2" placeholder="Type to Kizzy: anything you'd rather not say out loud (Enter sends, Shift+Enter new line)"></textarea>
      <div class="kzRow"><label class="kzChk"><input type="checkbox" id="kzSilent" /> Reply silently (text only)</label><button id="kzTextSend">Send</button></div>
    </div>
    <div id="kzPopBody"></div>`;
  document.body.classList.add('kz-float');

  /* ── Voice wave (circular, surrounds her photo) + hover controls + Voice Studio overlay ── */
  const GROWN_VOICES = [
    { id: 'af_heart', label: 'Heart — warm, intimate' },
    { id: 'af_nicole', label: 'Nicole — mature, smoky' },
    { id: 'af_sarah', label: 'Sarah — confident, deep' },
    { id: 'af_sky', label: 'Sky — steady, grown' },
    { id: 'af_bella', label: 'Bella — soft, warm' },
    { id: 'af_jessica', label: 'Jessica — smooth, assured' },
    { id: 'af_nova', label: 'Nova — rich, full' },
    { id: 'af_kore', label: 'Kore — poised' },
    { id: 'af_river', label: 'River — smooth' },
    { id: 'af_alloy', label: 'Alloy — polished' },
    { id: 'af_aoede', label: 'Aoede — clear, bright' },
    { id: 'bf_emma', label: 'Emma — elegant British' },
    { id: 'bf_isabella', label: 'Isabella — refined' },
    { id: 'bf_lily', label: 'Lily — mature, calm' },
    { id: 'bf_alice', label: 'Alice — clear, adult' },
  ];
  const MASTERING = ['max_realism', 'natural', 'warmth', 'clarity', 'none'];

  (() => {
    const canvas = $q('#kzWave'), g = canvas.getContext('2d');
    const BARS = 56, lvl = new Float32Array(BARS);
    let W = 0, H = 0, dpr = 1;
    let vizCtx = null, analyser = null, hooked = null, freq = new Uint8Array(128);

    const vol = () => (Number(localStorage.getItem('kzVol') || 100) / 100);
    const hueFor = () => {
      const s = el.dataset.state;
      if (s === 'speaking') return 330;                     // pink
      if (s === 'thinking') return 45;                      // gold
      if (s === 'hearing' || s === 'listening') return 150; // green
      return 40;                                            // amber idle
    };

    function size() {
      dpr = window.devicePixelRatio || 1;
      W = canvas.clientWidth || 155;   // the canvas stretches past the face (inset:-20px)
      H = canvas.clientHeight || 155;
      canvas.width = W * dpr; canvas.height = H * dpr;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function amplitude() {
      const st = el.dataset.state;
      if (st === 'speaking') {
        if (analyser) {
          try {
            analyser.getByteFrequencyData(freq);
            let s = 0; for (let i = 0; i < 80; i++) s += freq[i];
            return Math.min(1, s / (80 * 170));
          } catch {}
        }
        return 0.45 + 0.28 * Math.abs(Math.sin(Date.now() / 90));
      }
      if (st === 'hearing' || st === 'listening') return Math.min(1, (K.rms || 0) * 9);
      if (st === 'thinking') return 0.22;
      return 0.05 + 0.03 * Math.sin(Date.now() / 1400);
    }

    function hookAudio() {
      try {
        if (audioEl && audioEl !== hooked) {
          vizCtx = vizCtx || new (window.AudioContext || window.webkitAudioContext)();
          analyser = vizCtx.createAnalyser();
          analyser.fftSize = 256; analyser.smoothingTimeConstant = 0.78;
          const src = vizCtx.createMediaElementSource(audioEl);
          src.connect(analyser); analyser.connect(vizCtx.destination);
          hooked = audioEl;
        }
        if (vizCtx && vizCtx.state === 'suspended') vizCtx.resume().catch(() => {});
      } catch { analyser = null; }
    }

    function draw() {
      if (!document.body.contains(canvas)) return;
      const a = amplitude();
      for (let i = 0; i < BARS; i++) {
        const t = 0.55 + 0.45 * Math.sin(i * 1.7 + Date.now() * 0.002);
        lvl[i] += ((a * t) - lvl[i]) * 0.32;
      }
      g.clearRect(0, 0, W, H);
      const cx = W / 2, cy = H / 2, faceR = 57.5, r0 = faceR + 2, r1 = faceR + 19;
      const hue = hueFor();
      for (let i = 0; i < BARS; i++) {
        const ang = (i / BARS) * Math.PI * 2 - Math.PI / 2;
        const len = (r1 - r0) * (0.18 + lvl[i]);
        const x0 = cx + Math.cos(ang) * r0, y0 = cy + Math.sin(ang) * r0;
        const x1 = cx + Math.cos(ang) * (r0 + len), y1 = cy + Math.sin(ang) * (r0 + len);
        g.strokeStyle = `hsla(${hue}, 88%, ${58 + lvl[i] * 22}%, ${0.3 + lvl[i] * 0.6})`;
        g.lineWidth = 2.4; g.lineCap = 'round';
        g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
      }
    }

    function loop() {
      size();
      if (el.dataset.state === 'speaking') hookAudio();
      draw();
      requestAnimationFrame(loop);
    }
    size();
    requestAnimationFrame(loop);

    /* keep her live volume in sync while she speaks */
    setInterval(() => { try { if (audioEl) audioEl.volume = vol(); } catch {} }, 300);

    /* ── hover controls: volume + settings ── */
    const slider = $q('#kzVolSlider');
    slider.value = localStorage.getItem('kzVol') || 100;
    slider.addEventListener('input', () => { localStorage.setItem('kzVol', slider.value); try { if (audioEl) audioEl.volume = vol(); } catch {} });
    $q('#kzVol').addEventListener('click', () => slider.classList.toggle('show'));
    for (const id of ['#kzVol', '#kzSet']) for (const ev of ['pointerdown', 'pointerup']) $q(id).addEventListener(ev, (e) => e.stopPropagation());

    /* ── Voice Studio overlay ── */
    const studio = $q('#kzStudio');
    studio.innerHTML = `
      <div class="kzStudioHead"><span>🎙 Voice Studio</span><button class="kzStudioClose" id="kzStudioClose" title="Close">×</button></div>
      <div class="kzStudioBody">
        <label class="kzField">Engine
          <select id="kzEngine">
            <option value="kokoro">Kokoro — 29 voices, instant</option>
            <option value="qwen3">Qwen3-TTS — voice cloning (Voice 3)</option>
          </select>
        </label>
        <div id="kzKokoroFields">
          <label class="kzField">Her voice
            <select id="kzBaseVoice"></select>
          </label>
          <label class="kzField">Blend with
            <select id="kzBlendVoice"><option value="">— none —</option></select>
          </label>
          <label class="kzField">Blend amount <b id="kzRatioVal">0.35</b>
            <input type="range" id="kzBlendRatio" min="0" max="1" step="0.05" value="0.35" />
          </label>
          <label class="kzField">Mastering
            <select id="kzMastering">
              <option value="max_realism">Max realism</option>
              <option value="natural">Natural</option>
              <option value="warmth">Warmth</option>
              <option value="clarity">Clarity</option>
              <option value="none">None</option>
            </select>
          </label>
          <label class="kzField">Speed <b id="kzSpeedVal">1.00</b>
            <input type="range" id="kzSpeed" min="0.7" max="1.4" step="0.05" value="1" />
          </label>
        </div>
        <div id="kzQwenFields" style="display:none">
          <label class="kzField">Voice to clone (a wav/mp3 of the woman)
            <input type="file" id="kzSpeakerFile" accept="audio/*" />
            <span class="kzStudioHint" id="kzSpeakerName">No reference loaded — she will use a default voice.</span>
          </label>
          <label class="kzField">What she says in that clip (optional, for a closer clone)
            <input type="text" id="kzSpeakerText" placeholder="e.g. Hey baby, I missed you today." />
          </label>
          <label class="kzField">Language
            <select id="kzLang">
              <option value="en">English</option>
              <option value="zh">Chinese</option>
              <option value="de">German</option>
              <option value="it">Italian</option>
              <option value="pt">Portuguese</option>
              <option value="es">Spanish</option>
              <option value="ja">Japanese</option>
              <option value="ko">Korean</option>
              <option value="fr">French</option>
              <option value="ru">Russian</option>
            </select>
          </label>
        </div>
        <div class="kzStudioRow">
          <button class="kzStudioBtn go" id="kzPreview">▶ Hear her</button>
          <span class="kzStudioStatus" id="kzStudioStatus"></span>
        </div>
      </div>`;
    const opts = (list, pick) => list.map((v) => `<option value="${v.id}" ${v.id === pick ? 'selected' : ''}>${esc(v.label)}</option>`).join('');
    const status = (t) => { $q('#kzStudioStatus').textContent = t || ''; };
    let studioVals = null, voiceList = GROWN_VOICES;
    const setEngine = (eng) => {
      const kokoro = eng !== 'qwen3';
      $q('#kzKokoroFields').style.display = kokoro ? '' : 'none';
      $q('#kzQwenFields').style.display = kokoro ? 'none' : '';
    };
    async function loadStudio() {
      try {
        const [vd, sd] = await Promise.all([(await fetch('/api/voice/voices')).json(), (await fetch('/api/voice/studio')).json()]);
        if (Array.isArray(vd.voices) && vd.voices.length) voiceList = vd.voices.map((v) => ({ id: v.id, label: v.label }));
        studioVals = sd && sd.baseVoice ? sd : (sd && sd.studio) || null;
      } catch { studioVals = null; }
      const s = studioVals || { baseVoice: 'af_heart', blendVoice: '', blendRatio: 0.35, mastering: 'max_realism', speed: 1, engine: 'kokoro' };
      $q('#kzBaseVoice').innerHTML = opts(voiceList, s.baseVoice);
      $q('#kzBlendVoice').innerHTML = '<option value="">— none —</option>' + opts(voiceList, s.blendVoice);
      $q('#kzBlendRatio').value = s.blendRatio; $q('#kzRatioVal').textContent = Number(s.blendRatio).toFixed(2);
      $q('#kzMastering').value = s.mastering || 'max_realism';
      $q('#kzSpeed').value = s.speed; $q('#kzSpeedVal').textContent = Number(s.speed).toFixed(2);
      $q('#kzEngine').value = s.engine || 'kokoro';
      setEngine($q('#kzEngine').value);
    }
    const saveStudio = async () => {
      const body = {
        baseVoice: $q('#kzBaseVoice').value,
        blendVoice: $q('#kzBlendVoice').value,
        blendRatio: Number($q('#kzBlendRatio').value),
        mastering: $q('#kzMastering').value,
        speed: Number($q('#kzSpeed').value),
        engine: $q('#kzEngine').value,
      };
      try { await (await fetch('/api/voice/studio', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json(); status('Saved'); }
      catch (e) { status('Could not save: ' + e.message); }
    };
    $q('#kzBlendRatio').addEventListener('input', () => $q('#kzRatioVal').textContent = Number($q('#kzBlendRatio').value).toFixed(2));
    $q('#kzSpeed').addEventListener('input', () => $q('#kzSpeedVal').textContent = Number($q('#kzSpeed').value).toFixed(2));
    for (const id of ['#kzBaseVoice', '#kzBlendVoice', '#kzMastering', '#kzEngine', '#kzLang']) $q(id).addEventListener('change', saveStudio);
    for (const id of ['#kzBlendRatio', '#kzSpeed']) $q(id).addEventListener('change', saveStudio);
    $q('#kzEngine').addEventListener('change', () => { setEngine($q('#kzEngine').value); });
    /* Voice-cloning reference upload (Voice 3 / Qwen3-TTS). */
    $q('#kzSpeakerFile').addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      status('Uploading voice reference…');
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const data = String(reader.result).split(',')[1];
          const r = await (await fetch('/api/voice/speaker', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ data, name: f.name }) })).json();
          if (r.ok) { $q('#kzSpeakerName').textContent = `✓ ${f.name} (${(r.bytes / 1024).toFixed(0)} KB) — cloned`; status('Voice reference saved.'); }
          else throw new Error(r.error || 'failed');
        } catch (err) { status('Could not save the reference: ' + err.message); }
      };
      reader.readAsDataURL(f);
    });
    $q('#kzPreview').addEventListener('click', async () => {
      const eng = $q('#kzEngine').value;
      status(eng === 'qwen3' ? 'Cloning her voice… this can take a couple of minutes on CPU.' : 'Speaking…');
      try {
        const body = { text: 'Hey baby. This is how I sound now.' };
        if (eng === 'qwen3') {
          body.engine = 'qwen3';
          body.lang = $q('#kzLang').value;
          if ($q('#kzSpeakerText').value.trim()) body.speakerText = $q('#kzSpeakerText').value.trim();
        } else {
          body.voice = $q('#kzBaseVoice').value;
          body.blend = $q('#kzBlendVoice').value;
          body.ratio = Number($q('#kzBlendRatio').value);
          body.mastering = $q('#kzMastering').value;
          body.speed = Number($q('#kzSpeed').value);
        }
        const r = await fetch('/api/voice/tts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
        if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(d.error || 'tts ' + r.status); }
        const blob = await r.blob();
        const a = new Audio(URL.createObjectURL(blob));
        a.volume = vol(); a.play(); status('That is her.');
      } catch (e) { status('Voice is offline: ' + e.message); }
    });
    $q('#kzSet').addEventListener('click', () => { studio.hidden = !studio.hidden; if (!studio.hidden) loadStudio(); });
    $q('#kzStudioClose').addEventListener('click', () => { studio.hidden = true; });
  })();

  const pos = JSON.parse(localStorage.getItem('kzPos') || 'null');
  if (pos) { el.style.left = pos.x + 'px'; el.style.top = pos.y + 'px'; el.style.right = 'auto'; el.style.bottom = 'auto'; }
  const side = (left) => {
    el.classList.toggle('left', left);
    localStorage.setItem('kzSide', left ? 'left' : 'right');
    localStorage.removeItem('kzPos');
    for (const k of ['left', 'top', 'right', 'bottom']) el.style[k] = '';
  };
  if (localStorage.getItem('kzSide') === 'left' && !pos) el.classList.add('left');

  const ui = (state, text) => {
    el.dataset.state = state;
    if (text !== undefined) caption(text);
  };
  let capTimer = null;
  function caption(text, ms = 6000) {
    const c = $q('#kzCaption');
    c.textContent = text || '';
    c.classList.toggle('on', !!text);
    clearTimeout(capTimer);
    if (text && ms) capTimer = setTimeout(() => c.classList.remove('on'), ms);
  }

  /* drag */
  (() => {
    const h = $q('#kzFaceWrap');
    let start = null, moved = false;
    h.addEventListener('pointerdown', (e) => {
      const r = el.getBoundingClientRect();
      start = { x: e.clientX, y: e.clientY, l: r.left, t: r.top }; moved = false;
      h.setPointerCapture(e.pointerId);
    });
    h.addEventListener('pointermove', (e) => {
      if (!start) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (!moved && Math.hypot(dx, dy) < 6) return;
      moved = true;
      const x = Math.min(Math.max(start.l + dx, 4), innerWidth - el.offsetWidth - 4);
      const y = Math.min(Math.max(start.t + dy, 4), innerHeight - el.offsetHeight - 4);
      Object.assign(el.style, { left: x + 'px', top: y + 'px', right: 'auto', bottom: 'auto' });
    });
    h.addEventListener('pointerup', () => {
      if (moved) { const r = el.getBoundingClientRect(); localStorage.setItem('kzPos', JSON.stringify({ x: r.left, y: r.top })); }
      else if (K.rest) setRest(false);
      else toggle();
      start = null;
    });
  })();

  /* ── mute and BRB ── */
  const plainSpeak = window.speak;
  window.speak = (text, voice) => (K.muted || K.rest ? Promise.resolve() : plainSpeak(text, voice));
  function setMuted(on) {
    K.muted = on; localStorage.setItem('kzMuted', on ? '1' : '');
    el.classList.toggle('muted', on);
    $q('#kzMute').textContent = on ? '🔇' : '🔊';
    $q('#kzMute').title = on ? 'Unmute her voice' : 'Mute her voice (she keeps listening)';
    if (on) hush();
  }
  function setRest(on) {
    K.rest = on; el.classList.toggle('rest', on);
    $q('#kzBrb').textContent = on ? 'BACK' : 'BRB';
    if (on) { hush(); K.dictating = false; el.classList.remove('dictating'); caption("Resting. Say \"Kizzy, I'm back\" or click me.", 6000); }
    else { ui(K.on ? 'listening' : 'idle'); caption("I'm here.", 3000); }
  }
  for (const id of ['#kzMute', '#kzBrb']) for (const ev of ['pointerdown', 'pointerup']) $q(id).addEventListener(ev, (e) => e.stopPropagation());
  $q('#kzMute').addEventListener('click', () => setMuted(!K.muted));
  $q('#kzBrb').addEventListener('click', () => setRest(!K.rest));
  setTimeout(() => setMuted(!!localStorage.getItem('kzMuted')), 0);

  /* ── her voice: speak() from app.js (Kokoro). Nothing else. ── */
  const isSpeaking = () => { try { return !!(audioEl && !audioEl.paused && !audioEl.ended); } catch { return false; } };
  const hush = () => { try { if (audioEl) audioEl.pause(); } catch {} };
  async function say(text) {
    caption(text, 9000);
    ui('speaking');
    try { await speak(stripForSpeech(text)); } catch {}
    const done = () => { if (!isSpeaking()) { ui(K.on ? 'listening' : 'idle'); return; } setTimeout(done, 250); };
    setTimeout(done, 400);
  }

  /* ── ears ── */
  async function start() {
    if (K.on) return;
    try {
      K.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    } catch (e) { toast('Microphone blocked: ' + e.message, 'err'); return; }
    K.ctx = new AudioContext();
    K.rate = K.ctx.sampleRate;
    const src = K.ctx.createMediaStreamSource(K.stream);
    K.node = K.ctx.createScriptProcessor(2048, 1, 1);
    src.connect(K.node); K.node.connect(K.ctx.destination);
    K.node.onaudioprocess = (e) => frame(e.inputBuffer.getChannelData(0));
    K.on = true;
    const auto = document.getElementById('autoSpeak');
    if (auto && !auto.checked) { auto.checked = true; auto.dispatchEvent(new Event('change')); }
    ui('listening', 'Listening…');
    fetch('/api/stt', { method: 'POST', body: new Uint8Array(0) }).catch(() => {}); // wakes the ears service if it is down
  }
  function stop() {
    K.on = false;
    try { K.node?.disconnect(); } catch {}
    K.stream?.getTracks().forEach((t) => t.stop());
    try { K.ctx?.close(); } catch {}
    K.ctx = K.stream = K.node = null; K.speech = []; K.talking = false;
    ui('idle', 'Ears off');
  }
  const toggle = () => (K.on ? stop() : start());

  function frame(buf) {
    if (!K.on) return;
    const x = new Float32Array(buf);
    let sum = 0; for (let i = 0; i < x.length; i++) sum += x[i] * x[i];
    const rms = Math.sqrt(sum / x.length);
    K.rms = rms; // for the voice wave
    const ms = (x.length / K.rate) * 1000;
    const speaking = isSpeaking();
    if (!K.talking) K.floor = K.floor * 0.97 + Math.min(rms, 0.05) * 0.03;
    const thresh = Math.max(0.012, K.floor * 3);
    if (speaking) {                       // her own voice: only a clear, loud voice interrupts her
      if (rms > Math.max(0.06, K.floor * 8)) { hush(); ui('listening'); }
      else return;
    }
    $q('#kzMic').style.opacity = String(Math.min(1, 0.3 + rms * 25));
    if (rms > thresh) {
      if (!K.talking) { K.talking = true; K.speech = K.pre.slice(); K.speechMs = 0; ui('hearing'); }
      K.silentMs = 0;
    } else if (K.talking) K.silentMs += ms;
    if (K.talking) {
      K.speech.push(x); K.speechMs += ms;
      if (K.silentMs > 750 || K.speechMs > 20000) {
        const chunks = K.speech; K.talking = false; K.speech = [];
        if (K.speechMs - K.silentMs > 350) transcribe(chunks);
        else ui('listening');
      }
    } else { K.pre.push(x); if (K.pre.length > 6) K.pre.shift(); }
  }

  function wav(chunks) {
    const n = chunks.reduce((a, c) => a + c.length, 0), ratio = K.rate / 16000, out = Math.floor(n / ratio);
    const all = new Float32Array(n); let o = 0; for (const c of chunks) { all.set(c, o); o += c.length; }
    const b = new ArrayBuffer(44 + out * 2), v = new DataView(b);
    const w = (p, s) => { for (let i = 0; i < s.length; i++) v.setUint8(p + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + out * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
    v.setUint16(22, 1, true); v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true);
    v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, out * 2, true);
    for (let i = 0; i < out; i++) {
      const a = Math.floor(i * ratio), z = Math.min(Math.floor((i + 1) * ratio), n); let s = 0;
      for (let j = a; j < z; j++) s += all[j];
      const val = Math.max(-1, Math.min(1, s / Math.max(1, z - a)));
      v.setInt16(44 + i * 2, val * 32767, true);
    }
    return new Blob([b], { type: 'audio/wav' });
  }

  async function transcribe(chunks) {
    ui('thinking');
    try {
      const r = await fetch('/api/stt', { method: 'POST', body: wav(chunks) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'ears are off');
      const text = (d.text || '').trim();
      if (!text || /^\W*$/.test(text) || /^(thank you|thanks for watching|you)\.?$/i.test(text)) { ui('listening'); return; }
      if (K.rest) {
        if (/\bkizzy\b.*\b(back|wake|here)\b|\b(i'?m back|wake up)\b|\b(hi|hey),? (bebe|baby|babe|bibi)\b/i.test(text)) { setRest(false); await say('Hey you. Welcome back.'); }
        else ui('listening');
        return;
      }
      caption('“' + text + '”', 5000);
      await handle(text);
    } catch (e) { caption(e.message, 5000); }
    if (!isSpeaking()) ui(K.on ? 'listening' : 'idle');
  }

  /* ── the composer, by voice ── */
  const box = () => document.getElementById('input');
  function put(text, append) {
    const i = box(); if (!i) return;
    i.value = append && i.value.trim() ? i.value.replace(/\s*$/, ' ') + text : text;
    K.lastAdded = text;
    try { autosize(); } catch {}
    i.dispatchEvent(new Event('input'));
  }
  async function handle(raw, opts = {}) {
    const text = raw.replace(/^(hey |okay |ok )?kizzy[,.]?\s*/i, '').trim();
    const t = text.toLowerCase().replace(/[.!?,]+$/g, '').trim();
    if (!t) return;
    if (/^(stop|hush|quiet|shh+|stop talking|be quiet|hold on|wait)$/.test(t)) {
      hush(); try { S.abortCtrl?.abort(); } catch {}
      V.run?.abort(); // "stop" always takes her hands off the screen
      C.run?.abort(); T.stop = true; T.plan = null; T.claw?.abort(); // …and stops the crew, the team and the claw's task
      return ui('listening');
    }
    /* "bye bebe" destroys her GPU server if one is up, otherwise rests her; "hi bebe" makes one, or greets. */
    if (window.kizzyBebe?.(t)) return true;
    if (/^(bye,? )?bye,? (bebe|baby|babe|bibi)$/.test(t)) { await say('Bye bebe.'); setTimeout(() => setRest(true), 2200); return true; }
    if (/^(hi|hey|hello),? (bebe|baby|babe|bibi)$/.test(t)) { await say("Hey bebe. I'm here."); return true; }
    if (/^(brb|be right back|i'?ll be right back|take a break|rest|go rest)$/.test(t)) return setRest(true);
    if (/^(mute|mute yourself|volume off)$/.test(t)) return setMuted(true);
    if (/^(unmute|volume on)$/.test(t)) return setMuted(false);
    if (/^(stop listening|go to sleep|ears off)$/.test(t)) return stop();
    if (/\b(take dictation|dictation mode|start dictating|dictate)\b/.test(t) && t.split(' ').length <= 4) {
      K.dictating = true; el.classList.add('dictating'); return say('Dictation on. Say "send it" when you\'re done.');
    }
    if (/^(stop dictating|stop dictation|end dictation|dictation off)$/.test(t)) {
      K.dictating = false; el.classList.remove('dictating'); return say("Dictation off. It's in the box.");
    }
    if (/^(send it|send that|send|go ahead and send( it)?|ship it)$/.test(t)) {
      K.dictating = false; el.classList.remove('dictating');
      if (!box()?.value.trim()) return say('The box is empty, baby.');
      return send();
    }
    if (/^(scratch that|undo that|delete that|take that out)$/.test(t)) {
      const i = box(); if (i && K.lastAdded && i.value.endsWith(K.lastAdded)) put(i.value.slice(0, -K.lastAdded.length).trimEnd()); return;
    }
    if (/^(clear it|clear the box|clear that|start over)$/.test(t)) { put(''); return; }
    if (/^(read it back|read that back|what does it say)$/.test(t)) return say(box()?.value.trim() || 'Nothing in the box yet.');
    if (K.dictating) return put(text, true); // dictated words are never commands
    if (await teamVoice(t, text, opts)) return;
    if (await vanityVoice(t, text, opts)) return;
    if (await screenVoice(t, text, opts)) return;
    if (await crewVoice(t, text, opts)) return;
    if (await command(t, text, opts)) return;
    if (/^(new chat|start a new chat|fresh chat|clear (the |this )?chat|start (fresh|over)|wipe (the |this )?chat)$/.test(t)) { await newChat(S.projectId || 'default'); return say('New chat. Go.'); }
    if (/^(read (that|it|the last one)|what did you say)$/.test(t)) { try { return readLastMessage(); } catch { return; } }
    if (K.dictating) return put(text, true);

    const h = await post('/api/rhythm/hear', { text }).catch(() => ({ handled: false }));
    if (h.handled) {
      if (h.status) apply(h.status, true);
      return opts.silent ? caption(h.say || 'Done.', 9000) : say(h.say || 'Done.');
    }
    if (S.streaming) { put(text, true); return caption('Queued in the box: she is still answering', 4000); }
    put(text);
    if (!opts.silent) { const speakBox = document.getElementById('autoSpeak'); if (speakBox) speakBox.checked = true; return send(); } // typed, answered aloud
    const auto = document.getElementById('autoSpeak'), was = auto?.checked;
    if (auto) auto.checked = false;
    try { await send(); } finally { if (auto) auto.checked = was; }
  }

  /* ── the team: "team, …" gets a plan from the manager model; "go" runs it through Kizzy's own workers ── */
  const T = { plan: null, running: false, stop: false, claw: null };
  async function askClaw(task, opts) {
    T.claw = new AbortController();
    caption('The claw is working…', 0);
    try {
      const r = await fetch('/api/claw', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'ask', task }), signal: T.claw.signal });
      const d = await r.json();
      if (!d.ok) throw new Error(d.error);
      caption(d.text || 'The claw had nothing to say.', 60000);
      if (!opts.silent) say(d.text.slice(0, 400));
    } catch (e) { if (e.name !== 'AbortError') say('The claw could not do it: ' + e.message); else caption('Stopped.', 3000); }
    T.claw = null;
  }
  /* "deploy the relay" quotes, "confirm" rents; "factory status"; "take down the relay". */
  const F = { name: null, price: 0, until: 0 };
  const VG = { until: 0 };
  const LG = { until: 0 };
  const HG = { until: 0 };
  const strategistQuote = () => post('/api/strategist', { action: 'plan', text: 'beryl vanity render', hours: 2 });
  async function teamVoice(t, text, opts) {
    const done = (line) => { if (opts.silent) caption(line, 15000); else say(line); return true; };
    if (F.name && Date.now() < F.until && !V.ask && !C.ask) {
      if (/^(confirm|confirmed)$/.test(t)) {
        const { name, price } = F; F.name = null;
        try { await post('/api/factory', { action: 'up', name, confirm: price }); return done(`The ${name} is being built. Ask for factory status in a few minutes.`); }
        catch (e) { return done('I could not deploy it: ' + e.message); }
      }
      if (/^(no|nope|cancel)$/.test(t)) { F.name = null; return done('Nothing rented.'); }
    }
    let f = t.match(/^(?:deploy|spin up|build) (?:the |our )?(relay|claw server)$/);
    if (f) {
      const name = f[1] === 'relay' ? 'relay' : 'claw';
      try {
        const q = await post('/api/factory', { action: 'plan', name });
        F.name = name; F.price = q.monthly; F.until = Date.now() + 60000;
        return done(`The ${name} is about $${q.monthly} a month while it exists. Say confirm, or no.`);
      } catch (e) { return done('The factory: ' + e.message); }
    }
    /* Staff: "create staff Vera to manage costs", "ask Vera …", "teach Vera: …", "approve lessons". */
    const staffApi = (b) => post('/api/staff', b);
    let w = text.match(/^(?:create|hire|add) (?:a )?(?:new )?staff(?: member)? (?:called |named )?([A-Za-z][\w-]{1,29})[,:]? (?:to|for|who) (.{4,})$/i);
    if (w) { try { await staffApi({ action: 'create', name: w[1], duty: w[2] }); return done(`${w[1]} is on staff.`); } catch (e) { return done(e.message); } }
    w = text.match(/^teach ([A-Za-z][\w-]{1,29})[,:] (.{4,})$/i);
    if (w) { try { await staffApi({ action: 'teach', name: w[1], text: w[2] }); return done(`${w[1]} has it.`); } catch (e) { return done(e.message); } }
    if (/^(list|show)( me)?( my| the)? staff$/.test(t) || /^(show|read)( me)? (the )?lessons$/.test(t) || /^(approve|reject) (the )?lessons$/.test(t)) {
      try {
        if (/^(approve|reject)/.test(t)) {
          const d = await staffApi({ action: t.split(' ')[0] });
          return done(t.startsWith('approve') ? `${d.count} lesson${d.count === 1 ? '' : 's'} approved.` : 'Pending lessons dropped.');
        }
        const d = await (await fetch('/api/staff')).json();
        if (/lessons/.test(t)) return done(d.pending.length ? d.pending.map((p) => `${p.name}: ${p.text}`).join('. ') : 'No lessons are waiting.');
        return done(d.staff.length ? d.staff.map((m) => `${m.name}: ${m.duty}`).join('. ') : 'No staff yet. Say create staff, a name, to, and the job.');
      } catch (e) { return done('Staff: ' + e.message); }
    }
    w = text.match(/^ask ([A-Za-z][\w-]{1,29})(?: to|,|:)? (.{4,})$/i);
    if (w && !/^(the )?claw$/i.test(w[1])) {
      const d = await (await fetch('/api/staff')).json().catch(() => ({ staff: [] }));
      if ((d.staff || []).some((m) => m.name.toLowerCase() === w[1].toLowerCase())) {
        ui('thinking'); caption(`${w[1]} is on it…`, 0);
        try {
          const r = await staffApi({ action: 'ask', name: w[1], task: w[2] });
          caption(r.answer + (r.proposed ? `\nNew lesson waiting: ${r.proposed}` : ''), 60000);
          if (!opts.silent) say(r.answer.slice(0, 400));
        } catch (e) { say('Staff: ' + e.message); }
        return true;
      }
    }
    /* GPU Strategist: "gpu plan for voice for 3 hours", "gpu audit", "set gpu budget 50", "set gpu limit 1.5". */
    const strategist = (b) => post('/api/strategist', b);
    let g = t.match(/^(?:gpu|server) (?:plan|advice)(?: for)? (.+?)(?: for (\d+) hours?)?$/) || t.match(/^what (?:gpu|server) (?:do i need|should i (?:rent|use)) for (.+?)(?: for (\d+) hours?)?$/);
    if (g) { try { return done((await strategist({ action: 'plan', text: g[1], hours: g[2] })).say); } catch (e) { return done('Strategist: ' + e.message); } }
    if (/^(gpu|vultr|server|waste) audit$|^(am i|are we) wasting (money|anything)$/.test(t)) {
      try { const d = await (await fetch('/api/strategist')).json(); if (!d.ok) throw new Error(d.error); return done(d.say); } catch (e) { return done('Strategist: ' + e.message); }
    }
    g = t.match(/^set (?:the )?(?:gpu|server|vultr) (budget|limit)(?: to)? \$?(\d+(?:\.\d+)?)(?: dollars)?(?: a month| an hour)?$/);
    if (g) {
      try { const r = await strategist({ action: 'policy', [g[1] === 'budget' ? 'monthly' : 'maxHourly']: g[2] });
        return done(`Set. Monthly budget ${r.policy.monthly == null ? 'none' : '$' + r.policy.monthly}, hourly limit $${r.policy.maxHourly}.`); }
      catch (e) { return done('Strategist: ' + e.message); }
    }
    if (/^factory status$/.test(t)) {
      try {
        const d = await (await fetch('/api/factory')).json();
        if (!d.ok) throw new Error(d.error);
        return done(d.servers.length ? d.servers.map((s) => `${s.name}: ${s.phase}${s.ip ? ' at ' + s.ip : ''}`).join('. ') : 'The factory has nothing running.');
      } catch (e) { return done('The factory: ' + e.message); }
    }
    f = t.match(/^(?:take down|destroy|tear down) (?:the |our )?(relay|claw server)$/);
    if (f) {
      const name = f[1] === 'relay' ? 'relay' : 'claw';
      try { await post('/api/factory', { action: 'down', name }); return done(`The ${name} is destroyed.`); }
      catch (e) { return done('The factory: ' + e.message); }
    }
    if (/^(start|stop|wake|shut down) (the |kizzy )?(claw|krewe|crew)$/.test(t)) {
      const action = /^(start|wake)/.test(t) ? 'start' : 'stop';
      try { return done((await post('/api/claw', { action })).say); } catch (e) { return done('The claw: ' + e.message); }
    }
    const c = text.match(/^(?:ask (?:the )?(?:claw|kizzy krewe|kizzy crew|krewe)(?: to)?|claw|kizzy krewe|kizzy crew|krewe)[,:]?\s+(.{4,})$/is);
    if (c) { askClaw(c[1], opts); return true; }
    if (T.plan && !V.ask && !C.ask) {
      if (/^(go|go ahead|do it|run it|run the plan|confirm|yes)$/.test(t)) { const plan = T.plan; T.plan = null; runTeam(plan, opts); return done('On it.'); }
      if (/^(no|nope|cancel|scrap (it|that))$/.test(t)) { T.plan = null; return done('Plan dropped.'); }
    }
    const m = text.match(/^(?:(?:hey )?team|have the team|design)[,:]?\s+(.{8,})$/is);
    if (!m) return false;
    if (T.running) return done('The team is still working. Say stop to end it.');
    ui('thinking'); caption('The manager is planning…', 0);
    let r;
    try { r = await post('/api/team/plan', { design: m[1] }); } catch (e) { return done('The manager could not plan it: ' + e.message); }
    T.plan = r;
    const list = r.steps.map((s, i) => `${i + 1}. ${s.worker}: ${s.task}`).join('\n');
    caption(`${list}\nSay "go", or "no".`, 60000);
    if (!opts.silent) say(`${r.steps.length} step${r.steps.length === 1 ? '' : 's'}: ${r.steps.map((s) => s.worker).join(', then ')}. Say go, or no.`);
    return true;
  }
  async function runTeam(plan, opts) {
    T.running = true; T.stop = false;
    try {
      for (const [i, step] of plan.steps.entries()) {
        if (T.stop) break;
        caption(`Step ${i + 1} of ${plan.steps.length} · ${step.worker}: ${step.task}`, 12000);
        if (step.worker === 'app') { const n = sectionIn(step.task); if (n) { goSection(n); await new Promise((ok) => setTimeout(ok, 1500)); } else caption('I do not have a section by that name.', 6000); }
        else if (step.worker === 'claw') await askClaw(step.task, opts);
        else if (step.worker === 'builder') await runCrew(step.task, opts);
        else if (step.worker === 'screen') await runScreen(step.task, opts);
        else if (step.worker === 'studio') {
          press('#openBeryl');
          const r = await post('/api/vanity/say', { text: step.task });
          caption(r.say || 'The studio did not take that one.', 10000);
          if (r.waiting) { D.on = true; say(r.say); break; } // a paid render waits for TJ
        } else if (step.worker === 'server') {
          say(await liveAsk('voice', step.task)); // quote only; renting needs TJ's confirm
          if (i < plan.steps.length - 1) caption('Waiting on your answer about the server before anything else.', 10000);
          break;
        }
      }
    } catch (e) { say('The team hit a problem: ' + String(e.message).slice(0, 120)); }
    T.running = false;
    if (T.stop) caption('Team stopped.', 4000);
  }

  /* ── Kizzy Vanity: "open vanity" starts a directing session; "vanity, …" works any time ── */
  const D = { on: false };
  async function vanityVoice(t, text, opts) {
    const done = (line) => { if (opts.silent) caption(line, 9000); else say(line); return true; };
    const openStudio = () => { if (!document.getElementById('dvFrame1')?.src.includes('studio.html')) press('#openBeryl'); else if (document.body.classList.contains('stage-idle')) press('#stageToggle'); };
    if (/^(open|start|go to|show me|pull up)( the)?( beryl)? (vanity|vanity studio|beryl studio)$/.test(t) || /^open beryl( vanity)?$/.test(t)) {
      D.on = true; openStudio(); return done('Backend is open. Tell me the shot.');
    }
    if (D.on && /^(done|i'?m done|we'?re done|leave|close|exit|stop)( with)?( the)? (vanity|studio|directing)$/.test(t)) { D.on = false; return done('Out of Backend.'); }
    const m = text.match(/^(?:in |tell )?(?:beryl )?(?:vanity|studio)[,:]\s*(.+)$/is) || text.match(/^(?:in )?(?:beryl )?vanity\s+(.+)$/is);
    if (!m) {
      /* In a session, studio talk goes to Vanity; app controls, the screen and pending confirms stay where they were. */
      if (!D.on || V.ask || C.ask || Date.now() < L.askUntil) return false;
      if (/\b(server|vultr|gpu|kizzy live|private (computer|screen))\b/.test(t)) return false;
      if (/^(computer|on (my|the) screen|click|scroll|build me|hide|show (the )?(chat|everything|memory|neo)|new chat|start (kizzy|live)|stop (kizzy|live|the)|private computer)/.test(t)) return false;
    } else openStudio();
    ui('thinking');
    const r = await post('/api/vanity/say', { text: m ? m[1] : text }).catch((e) => ({ handled: true, say: 'Backend problem: ' + e.message }));
    if (!r.handled) { if (!isSpeaking()) ui(K.on ? 'listening' : 'idle'); return false; }
    D.on = true;
    return done(r.say);
  }

  /* ── computer use: "computer, …" or "on my screen, …" or "click …" ── */
  const V = { run: null, ask: null };
  async function screenVoice(t, text, opts) {
    const done = (line) => { if (opts.silent) caption(line, 6000); else say(line); return true; };
    if (V.ask) {
      if (/^(confirm|confirmed|do it|go ahead)$/.test(t)) { const id = V.ask; V.ask = null; await post('/api/computer/approve', { id, ok: true }).catch(() => {}); return done('Confirmed.'); }
      if (/^(no|nope|cancel|don'?t|stop|skip)\b/.test(t)) { const id = V.ask; V.ask = null; await post('/api/computer/approve', { id, ok: false }).catch(() => {}); return done("Okay, I won't."); }
    }
    if (V.run && /^(stop|cancel|abort|let go)( (the )?(computer|screen|task|mission))?$/.test(t)) { V.run.abort(); return done('Hands off.'); }
    /* "mission: …" puts Kizzy in charge of the Krewe for one goal. */
    const goal = text.match(/^(?:kizzy[,:]? )?(?:krewe )?mission[,:]\s*(.{4,})$/is);
    if (goal) { if (V.run) return done('I am still on the last screen task. Say stop to end it.'); runScreen(goal[1], opts, '/api/mission', { goal: goal[1] }); return true; }
    const m = text.match(/^(?:computer|on (?:my|the) screen|use (?:my|the) (?:computer|screen)(?: to)?)[,:]?\s+(.+)$/i)
      || text.match(/^((?:double[- ]?click|right[- ]?click|click|scroll)\b.*)$/i);
    if (!m) return false;
    if (V.run) return done('I am still on the last screen task. Say stop to end it.');
    runScreen(m[1], opts);
    return true;
  }
  async function runScreen(task, opts = {}, url = '/api/computer', body = { task }) {
    V.run = new AbortController();
    const speakIt = (line) => (opts.silent ? caption(line, 8000) : say(line));
    caption('Looking at your screen…', 0); ui('thinking');
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: V.run.signal });
      const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const parts = buf.split('\n'); buf = parts.pop();
        for (const part of parts) {
          if (!part) continue;
          const ev = JSON.parse(part);
          if (ev.type === 'note') caption(ev.text, 0);
          if (ev.type === 'step') caption(`${ev.step}. ${ev.say || ev.action + ' ' + ev.target}`, 0);
          if (ev.type === 'order') caption(`${ev.n}. ${ev.member}: ${ev.say || ev.order.slice(0, 120)}`, 0);
          if (ev.type === 'approve') { V.ask = ev.id; caption(`Say "confirm" to ${ev.what}, or "no".`, 0); speakIt(`I need your okay to ${ev.what}. Say confirm, or no.`); }
          if (ev.type === 'answer') speakIt(ev.text);
          if (ev.type === 'error') speakIt(`Screen control problem: ${String(ev.text || ev.message).slice(0, 120)}`);
        }
      }
    } catch (e) { if (e.name !== 'AbortError') speakIt(`Screen control problem: ${e.message}`); else caption('Stopped.', 3000); }
    V.run = null; V.ask = null;
    if (!isSpeaking()) ui(K.on ? 'listening' : 'idle');
  }

  /* ── the crew: "build me…" runs a real build, test and review; risky steps wait for "confirm" ── */
  const C = { run: null, ask: null, last: null };
  const ROLE = { architect: '📐', builder: '🔨', tester: '🧪', security: '🛡' };
  async function crewVoice(t, text, opts) {
    const done = (line) => { if (opts.silent) caption(line, 6000); else say(line); return true; };
    if (C.ask) {
      if (/^(confirm|yes|yeah|yep|do it|go ahead|approved?|ok(ay)?)\b/.test(t)) { const id = C.ask; C.ask = null; await post('/api/crew/approve', { id, ok: true }).catch(() => {}); return done('Confirmed.'); }
      if (/^(no|nope|cancel|don'?t|stop|skip)\b/.test(t)) { const id = C.ask; C.ask = null; await post('/api/crew/approve', { id, ok: false }).catch(() => {}); return done("Okay, I won't."); }
    }
    if (C.run && /^(stop|cancel|kill|abort) (the )?(build|crew|job|task)$/.test(t)) { C.run.abort(); return done('Stopping the crew.'); }
    /* Kizzy Lead: "lead, …" or "carry on" works in this IDE, from the handoff. */
    const ld = text.match(/^(?:kizzy[,:]? )?lead[,:]\s*(.{4,})$/is) || (/^(kizzy[,]? )?(carry on|pick up)( (the )?(work|handoff))?[.!]?$/.test(t) && !C.last && ['carry on']);
    if (ld) { runLead(ld[1] || 'carry on', opts); return true; }
    if (/^(keep going|continue|carry on)( (the )?build)?$/.test(t) && C.last && !C.run) { runCrew(`Continue the work in this project: ${C.last.task}`, opts, C.last.path); return true; }
    const m = text.match(/^(?:can you |please |kizzy,? )?((?:build|code|program|develop|write|make|create)(?: me| us)? (?:a |an |the |some )?(?:app|tool|script|program|website|site|page|game|bot|api|server|cli|function|class|module|dashboard|calculator|tracker|parser|scraper|landing page|web ?app|.*\b(?:in python|in javascript|in html)\b).*)$/i)
      || text.match(/^(?:kizzy,? )?(build (?:me |us )?.+)$/i);
    if (m) {
      if (C.run) return done('The crew is still on the last job. Say "stop the build" first.');
      runCrew(m[1], opts);
      return true;
    }
    return false;
  }
  async function runLead(task, opts = {}) {
    const speakIt = (line) => (opts.silent ? caption(line, 12000) : say(line));
    caption('Kizzy is working in the IDE…', 0);
    ui('thinking');
    try {
      const r = await fetch('/api/lead', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ task }) });
      if (!r.ok) throw new Error((await r.json()).error || r.status);
      const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split('\n'); buf = lines.pop();
        for (const line of lines.filter(Boolean)) {
          const e = JSON.parse(line);
          if (e.type === 'step') caption(`${e.step}. ${e.tool} ${e.detail}`, 0);
          if (e.type === 'answer') { caption(e.text, 60000); speakIt(e.text.slice(0, 400)); }
          if (e.type === 'error') speakIt(e.text);
        }
      }
    } catch (e) { speakIt('I could not do it: ' + e.message); }
  }

  async function runCrew(task, opts = {}, continueIn) {
    C.run = new AbortController();
    if (!S.activeChatId) await newChat(S.projectId || 'default');
    setFlat(false);
    S.messages.push({ role: 'user', content: `🛠 ${task}` }, { role: 'assistant', content: 'The crew is starting…', streaming: true, tools: [] });
    const msg = S.messages[S.messages.length - 1];
    const lines = [];
    const paint = (tail) => { msg.content = [...lines, tail].filter(Boolean).join('\n'); renderMessages(); };
    const speakIt = (line) => (opts.silent ? caption(line, 8000) : say(line));
    S.streaming = true; renderMessages();
    ui('thinking');
    try {
      const r = await fetch('/api/crew', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ task, continueIn }), signal: C.run.signal });
      const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const parts = buf.split('\n'); buf = parts.pop();
        for (const part of parts) {
          if (!part) continue;
          const ev = JSON.parse(part);
          if (ev.type === 'start') { C.last = { task, path: ev.path }; lines.push(`Project: ~/Projects/${ev.project}${ev.fresh ? ' (new)' : ''}`); paint(); speakIt(`On it. The crew is building in ${ev.project.replace(/-/g, ' ')}.`); }
          if (ev.type === 'thinking') { paint(`… step ${ev.step}`); el.dataset.state = 'thinking'; }
          if (ev.type === 'note') { lines.push(`(${ev.text})`); paint(); }
          if (ev.type === 'step') { lines.push(`${ROLE[ev.role] || '•'} ${ev.role} · ${ev.tool} ${ev.detail.slice(0, 120)}${ev.thought ? ` — ${ev.thought.slice(0, 100)}` : ''}`); paint(); caption(`${ev.role}: ${ev.tool} ${ev.detail.slice(0, 50)}`, 0); }
          if (ev.type === 'result') { lines.push(`   → ${ev.text.replace(/\s+/g, ' ').slice(0, 200)}`); paint(); }
          if (ev.type === 'approve') { C.ask = ev.id; lines.push(`⏸ Waiting for you: ${ev.what}. Say "confirm" or "no".`); paint(); speakIt(`I need your okay to ${ev.what}. Say confirm, or no.`); }
          if (ev.type === 'answer') {
            lines.push('', ev.text, '', ...(ev.facts || []).map((f) => `✔ ${f}`));
            paint();
            const verdict = ev.ok === true ? 'The check passed.' : ev.ok === false ? 'Heads up: the last check failed.' : '';
            speakIt(`${ev.text} ${verdict}`.trim());
          }
          if (ev.type === 'error') { lines.push(`⚠ ${ev.text}`); paint(); speakIt(`The crew hit a problem: ${ev.text.slice(0, 120)}`); }
        }
      }
    } catch (e) { lines.push(e.name === 'AbortError' ? 'Stopped.' : `⚠ ${e.message}`); paint(); }
    msg.streaming = false; S.streaming = false; C.run = null; C.ask = null;
    caption('', 1);
    renderMessages(); saveSession(); persistActiveChat();
    if (!isSpeaking()) ui(K.on ? 'listening' : 'idle');
  }

  /* ── everything that used to be a button ── */
  const press = (sel) => { const b = document.querySelector(sel); if (b) b.click(); return !!b; };
  const OPEN = {
    settings: '#settingsBtn', utilities: '#openUtilities', vultr: '#openVultr', 'vulture': '#openVultr',
    beryl: '#openBeryl', studio: '#openKizzyStudio', preview: '#stageToggle',
    projects: '[data-chat-tab="projects"]', brain: '[data-chat-tab="brain"]', staff: '[data-chat-tab="staff"]',
    chat: '[data-chat-tab="chat"]', chats: '#chatsBtn',
  };
  const CHIPS = { 'welcome video': 0, 'portfolio portrait': 1, 'plan my day': 3 };
  /* Every section has a name Kizzy (and her team) can open. Add new pages here. */
  const SECTIONS = {
    holla: 'page:/holla.html', 'voice studio': 'page:/holla.html', 'mixing room': 'page:/holla-mix.html', 'studio team': 'page:/tj-team.html', 'studio krewe': 'page:/tj-team.html',
    home: 'home', 'kizzy builder': 'home',
    chat: '[data-chat-tab="chat"]', projects: '[data-chat-tab="projects"]', brain: '[data-chat-tab="brain"]', staff: '[data-chat-tab="staff"]', chats: '#chatsBtn',
    live: '[data-tab="dv"]', 'directors view': '[data-tab="dv"]', browser: '[data-tab="browser"]', files: '[data-tab="files"]', builder: '[data-tab="builder"]',
    'voice studio': '[data-tab="studio"]', diffusion: '[data-tab="outputs"]', outputs: '[data-tab="outputs"]', voice: '[data-tab="voicechat"]',
    utilities: '#openUtilities', 'utilities dashboard': '#openUtilities', vultr: '#openVultr', vulture: '#openVultr', beryl: '#openBeryl', vanity: '#openBeryl',
    'beryl vanity': '#openBeryl', studio: '#openKizzyStudio', 'kizzy studio': '#openKizzyStudio', preview: '#stageToggle',
    settings: '#settingsBtn', admin: '#settingsBtn', 'chat admin': 'admin:chat', 'workplace admin': 'admin:workplace', 'voice suite': 'admin:voice', 'tj mode': 'admin:companion',
    github: '#composerGit', git: '#composerGit', neocortex: 'neocortex', memory: 'neocortex',
    'script studio': 'vanity:[data-view="script"]', 'image edit': 'vanity:[data-view="image"]', generate: 'vanity:[data-view="create"]', code: 'vanity:[data-view="code"]',
    gallery: 'vanity:[data-dock="gallery"]', engines: 'vanity:[data-dock="engines"]', invoices: 'vanity:#invBtn',
    'vanity backend': 'vanity:[data-view="backend"]', backend: 'vanity:[data-view="backend"]', 'kizzy vanity': '#openBeryl',
    krewe: 'page:/krewe.html', 'krewe dashboard': 'page:/krewe.html', 'kizzy krewe': 'page:/krewe.html',
    'job hunt': 'page:/job-hunt-live.html', report: 'page:/report.html',
  };
  function goSection(name) {
    const target = SECTIONS[name];
    if (!target) return false;
    const click = (sel) => document.querySelector(sel)?.click();
    if (target === 'home') { document.querySelectorAll('.modal.show').forEach((m) => m.classList.remove('show')); window.stage?.idle(); setFlat(false); return true; }
    if (target === 'neocortex') { window.openNeocortex?.(); return true; }
    if (target.startsWith('page:')) { window.stage?.work(); const f = document.getElementById('dvFrame1'); if (f) { f.src = target.slice(5); click('[data-tab="dv"]'); } return true; }
    if (target.startsWith('admin:')) { click('#settingsBtn'); setTimeout(() => click(`[data-admin-tab="${target.slice(6)}"]`), 500); return true; }
    if (target.startsWith('vanity:')) {
      const sel = target.slice(7), frame = document.getElementById('dvFrame1');
      if (!frame?.src.includes('studio.html')) click('#openBeryl'); else window.stage?.work();
      let tries = 0;
      const wait = setInterval(() => {
        const node = frame?.contentDocument?.querySelector(sel);
        if (node && frame.contentDocument.readyState === 'complete') { node.click(); clearInterval(wait); } else if (++tries > 40) clearInterval(wait);
      }, 250);
      return true;
    }
    if (/chat-tab|chatsBtn/.test(target)) setFlat(false);
    if (target === '#stageToggle') { if (document.body.classList.contains('stage-idle')) click(target); return true; }
    if (/data-tab=/.test(target)) window.stage?.work();
    click(target);
    return true;
  }
  window.kizzyGo = goSection;
  const sectionIn = (text) => Object.keys(SECTIONS).sort((a, b) => b.length - a.length).find((n) => new RegExp(`\\b${n}\\b`, 'i').test(text));

  async function command(t, text, opts) {
    const done = (line) => { if (opts.silent) caption(line, 4000); else say(line); return true; };
    const where = t.match(/^(?:go (?:to )?|open |show (?:me )?|take me to |pull up |back to )(?:the |my )?(.+?)(?: page| section| tab| panel)?$/);
    if (where && goSection(where[1])) return done(where[1] === 'home' ? 'Home.' : 'Here you go.');
    if (/^(go home|home)$/.test(t)) { goSection('home'); return done('Home.'); }
    if (/^((hide|close|collapse|drop|minimi[sz]e) (the )?chat|clear (the )?(board|screen)|chalk ?board( mode)?|flat ?line)$/.test(t)) { setFlat(true); return done('The board is yours.'); }
    if (/^((show|open|bring back|expand|restore) (the )?chat|bring (the )?chat back|(let'?s )?text( mode)?|let me read)$/.test(t)) { setFlat(false); press('[data-chat-tab="chat"]'); return done('Here is the chat.'); }
    if (/^(show (everything|all|the buttons|the controls|me the buttons))$/.test(t)) { setHands(false); return done('Everything is out.'); }
    if (/^(hide (everything|all|the buttons|the controls)|clean (it )?up|hands free)$/.test(t)) { setHands(true); return done('Clean screen.'); }
    if (/^(show|open) (the )?(neo ?cortex|memory|node cluster|memory cluster)( node cluster)?$/.test(t) && window.openNeocortex) { window.openNeocortex(); return done('Here is my memory.'); }
    let m = t.match(/^(?:open|show|go to|pull up)(?: me)?(?: the| my)? (settings|utilities|vultr|vulture|beryl|studio|preview|projects|brain|staff|chats|chat)$/);
    if (m) { if (/^(projects|brain|staff|chats|chat)$/.test(m[1])) setFlat(false); if (m[1] === 'preview' && !document.body.classList.contains('stage-idle')) return done('Preview is already open.'); press(OPEN[m[1]]); return done('Here you go.'); }
    if (/^(hide|close) (the )?preview$/.test(t)) { if (!document.body.classList.contains('stage-idle')) press('#stageToggle'); return done('Closed.'); }
    if (/^destroy it anyway$/.test(t)) {
      try { await post('/api/gpu/stop', { force: true }); await liveRefresh(); return done('Destroyed.'); } catch (e) { return done('I could not destroy it: ' + e.message); }
    }
    if (/^(stop|shut down|turn off|destroy|kill) (kizzy live|live voice|the live server|the server|vultr|storyville|private computer( use)?)$/.test(t)) {
      try { await liveStop(); return done('Stopped. The server is destroyed.'); } catch (e) { return done('I could not stop it: ' + e.message); }
    }
    if (/^(what('?s| is)|how much is) (the |my )?(server|vultr)( costing| cost| doing| status)?( me| now| today)?$|^(server|vultr) status$/.test(t)) return done(await liveReport());
    /* The server agent picks the cheapest fit for what he asks for, and quotes before anything is rented. */
    if (!/\b(vanity|beryl|loft|highclere)\b/.test(t) && /^(start|turn on|wake up|launch|rent|spin up|i need|get me)\b.*\b(kizzy live|live voice|live server|server|vultr|storyville|gpu)\b/.test(t)) return done(await liveAsk('voice', t));
    /* Vanity GPU: "start the vanity server" quotes, "confirm" rents; "vanity server status"; "stop the vanity server". */
    const vgpu = (b) => post('/api/render-gpu', b);
    if (/^(start|rent|spin up) (the )?(vanity|beryl)( vanity)? (server|gpu)$/.test(t)) {
      try {
        const q = await strategistQuote();
        if (!q.rent) return done(q.say);
        VG.until = Date.now() + 60000;
        return done(q.say + ' Say confirm, or no.');
      } catch (e) { return done('Strategist: ' + e.message); }
    }
    if (VG.until > Date.now() && /^(confirm|confirmed)$/.test(t)) { VG.until = 0; try { await vgpu({ action: 'start', confirm: true, hours: 2 }); return done('The Backend server is starting. First setup takes a while.'); } catch (e) { return done('It would not start: ' + e.message); } }
    if (VG.until > Date.now() && /^(no|nope|cancel)$/.test(t)) { VG.until = 0; return done('Nothing rented.'); }
    if (/^(vanity|beryl)( vanity)? (server|gpu) status$/.test(t)) {
      try { const st = await (await fetch('/api/render-gpu')).json(); return done(st.up ? `Backend server ${st.ready ? 'ready' : st.phase}, about $${st.spentUsd.toFixed(2)} so far.` : 'The Backend server is off.'); } catch (e) { return done(e.message); }
    }
    if (/^(stop|destroy|shut down) (the )?(vanity|beryl)( vanity)? (server|gpu)$/.test(t)) {
      try { await vgpu({ action: 'stop', force: true }); return done('The Backend server is destroyed.'); } catch (e) { return done(e.message); }
    }
    let fr = t.match(/^rate (?:the )?(?:last )?flagship(?: clip)?(?: at)? (\d+)(?: out of 10)?$/);
    if (fr) { try { await post('/api/flagship-trials', { score: Number(fr[1]) }); return done('Rated.'); } catch (e) { return done(e.message); } }
    if (/^flagship (report|trials|results|price)$/.test(t)) {
      try { const d = await (await fetch('/api/flagship-trials')).json(); return done(d.say || d.error); } catch (e) { return done(e.message); }
    }
    if (/^(start|rent|spin up) (the )?(kizzy )?highclere (server|gpu)$/.test(t)) { HG.until = Date.now() + 60000; return done('The Highclere server is the A100 at $2.40 an hour, 2 hours at most, so up to $4.80. Say confirm, or no.'); }
    if (HG.until > Date.now() && /^(confirm|confirmed)$/.test(t)) { HG.until = 0; try { await post('/api/highclere-gpu', { action: 'start', confirm: true, hours: 2 }); return done('The Highclere server is starting. First setup is long.'); } catch (e) { return done('It would not start: ' + e.message); } }
    if (HG.until > Date.now() && /^(no|nope|cancel)$/.test(t)) { HG.until = 0; return done('Nothing rented.'); }
    if (/^(kizzy )?highclere (server|gpu) status$/.test(t)) { try { const st = await (await fetch('/api/highclere-gpu')).json(); return done(st.up ? `Highclere server ${st.ready ? 'ready' : st.phase}, about $${st.spentUsd.toFixed(2)} so far.` : 'The Highclere server is off.'); } catch (e) { return done(e.message); } }
    if (/^(stop|destroy|shut down) (the )?(kizzy )?highclere (server|gpu)$/.test(t)) { try { await post('/api/highclere-gpu', { action: 'stop', force: true }); return done('The Highclere server is destroyed.'); } catch (e) { return done(e.message); } }
    /* Kizzy Loft on Vultr: "start the loft server" quotes, "confirm" rents. */
    if (/^(start|rent|spin up) (the )?(kizzy )?loft (server|gpu)$/.test(t)) { LG.until = Date.now() + 60000; return done('The Loft server is the A16 at 47 cents an hour, 2 hours at most. Say confirm, or no.'); }
    if (LG.until > Date.now() && /^(confirm|confirmed)$/.test(t)) { LG.until = 0; try { await post('/api/loft-gpu', { action: 'start', confirm: true, hours: 2 }); return done('The Loft server is starting. First setup takes a while.'); } catch (e) { return done('It would not start: ' + e.message); } }
    if (LG.until > Date.now() && /^(no|nope|cancel)$/.test(t)) { LG.until = 0; return done('Nothing rented.'); }
    if (/^(kizzy )?loft (server|gpu) status$/.test(t)) { try { const st = await (await fetch('/api/loft-gpu')).json(); return done(st.up ? `Loft server ${st.ready ? 'ready' : st.phase}, about $${st.spentUsd.toFixed(2)} so far.` : 'The Loft server is off.'); } catch (e) { return done(e.message); } }
    if (/^(stop|destroy|shut down) (the )?(kizzy )?loft (server|gpu)$/.test(t)) { try { await post('/api/loft-gpu', { action: 'stop', force: true }); return done('The Loft server is destroyed.'); } catch (e) { return done(e.message); } }
    if (/^(cpu|cpu server) (report|research|options|plans)$|^research (the )?(vultr )?cpu.*$/.test(t)) {
      try { return done((await post('/api/strategist', { action: 'cpu' })).say); } catch (e) { return done('Strategist: ' + e.message); }
    }
    if (/^(confirm|yes|do it|go ahead)$/.test(t) && Date.now() < L.askUntil) {
      try { await liveStart(); return done('Starting. The first time takes a while.'); } catch (e) { return done('It would not start: ' + e.message); }
    }
    if (/^(no|nope|cancel|never ?mind)$/.test(t) && Date.now() < L.askUntil) { L.askUntil = 0; liveRefresh(); return done('Nothing rented.'); }
    m = t.match(/^(chat|image|video|code) mode$/);
    if (m) { press(m[1] === 'code' ? '#kcCode' : `.ckind[data-create="${m[1]}"]`); return done(m[1] + ' mode.'); }
    if (t in CHIPS) { document.querySelectorAll('.kc-suggest button')[CHIPS[t]]?.click(); if (t === 'plan my day') await send(); else return done('It is in the box. Say "send it".'); return true; }
    /* "animate her: she turns and smiles" = Wan 2.2 (free) on a picture you added, else Kizzy's portrait. */
    m = text.match(/^(?:animate (?:her|it|this|the picture)|(?:make |create )?(?:a )?wan (?:video|clip)(?: of)?)[,:]? (.+)$/i);
    if (m) { animate(m[1], opts); return true; }
    m = text.match(/^(?:make|create|generate|draw|render)(?: me)? (?:a |an )?(image|picture|photo|video|clip)(?: of| showing| with|:)? (.+)$/i);
    if (m) {
      const kind = /video|clip/i.test(m[1]) ? 'video' : 'image';
      const engine = document.getElementById('cEngine');
      if (kind === 'video' && engine?.value === 'flagship') engine.value = 'lite'; // a spoken request never starts a paid render
      press(`.ckind[data-create="${kind}"]`); put(m[2]);
      await send();
      press('.ckind[data-create="chat"]');
      return true;
    }
    return false;
  }

  async function animate(motion, opts = {}) {
    const speakIt = (line) => (opts.silent ? caption(line, 6000) : say(line));
    speakIt('Rendering it on Wan now. Give me a minute.');
    if (!S.activeChatId) await newChat(S.projectId || 'default');
    setFlat(false);
    S.messages.push({ role: 'user', content: `🎬 ${motion}` }, { role: 'assistant', content: 'Rendering on Wan 2.2…', streaming: true, tools: [] });
    const msg = S.messages[S.messages.length - 1];
    renderMessages();
    try {
      let image = window.REF_IMAGES?.[0]?.dataUrl;
      if (!image) {
        const blob = await (await fetch(FACE.task)).blob();
        image = await new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(f.result); f.readAsDataURL(blob); });
      }
      const r = await post('/api/diffusion/video', { prompt: motion, firstImage: image, engine: 'standard', flagship: false, width: 1, height: 1, frames: 120, fps: 24 });
      msg.content = `Wan clip ready: ${location.origin}${r.url}`;
      speakIt('Your clip is ready.');
      window.open(r.url, '_blank');
    } catch (e) { msg.content = `⚠ Wan render failed: ${e.message}`; speakIt('The render failed.'); }
    msg.streaming = false;
    renderMessages(); saveSession(); persistActiveChat();
  }

  /* ── Rhythm: mode, home time, prep ── */
  function apply(st, quiet) {
    K.rh = st;
    const mode = st.mode;
    $q('#kzFace').src = FACE[mode] || FACE.task;
    el.dataset.mode = mode;
    $q('#kzMode').textContent = mode === 'tj' ? 'TJ MODE' : 'TASK MODE';
    $q('#kzMode').title = st.why;
    $q('#kzHome').textContent = st.arrival && mode !== 'tj' ? `home ${clock(st.arrival)}` : st.prepping ? 'getting ready' : '';
    if (K.mode !== mode) {
      const first = K.mode === null;
      K.mode = mode;
      if (S.mode !== mode) {
        S.mode = mode;
        try { saveExpert(mode); applyModeModel(mode); } catch {}
        try { setVoiceMode(mode); } catch {}
        try { $$('.brainModeBtn').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode)); } catch {}
      }
      if (!first && !quiet && K.on && !K.rest) say(mode === 'tj' ? "You're home. Come here, baby. TJ Mode." : 'Task Mode. Let\'s work.');
    }
    if (st.prepping && !K.prepping && !quiet && K.on && !K.rest) say(`I'm getting everything ready for ${clock(st.arrival)}.`);
    K.prepping = st.prepping;
    if (!$q('#kzPop').hidden) renderPop();
  }
  async function refresh() {
    try { apply(await (await fetch('/api/rhythm')).json()); } catch {}
  }
  setInterval(refresh, 30000);
  setTimeout(refresh, 800);

  /* ── schedule popover ── */
  const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
  function renderPop() {
    const st = K.rh; if (!st) return;
    const c = st.settings;
    const q = st.queue.slice().reverse();
    $q('#kzPopBody').innerHTML = `
      <div class="kzRow kzHead"><b>${st.mode === 'tj' ? 'TJ Mode' : 'Task Mode'}</b><span>${esc(st.why)}${st.next ? ` · changes ${clock(st.next)}` : ''}</span></div>
      <div class="kzRow"><button data-mode="task">Task</button><button data-mode="tj">TJ</button><button data-mode="schedule">Follow schedule</button></div>
      <div class="kzRow"><label>Home at</label><input id="kzEta" placeholder="8:30 or in 45 min" value="${st.homeEta && st.homeEta > Date.now() ? clock(st.homeEta) : ''}" /><button id="kzEtaSet">Set</button></div>
      <div class="kzRow"><label>Work</label><input type="time" id="kzWs" value="${c.work.start}" /><span>to</span><input type="time" id="kzWe" value="${c.work.end}" /></div>
      <div class="kzRow kzDays">${DAYS.map((d, i) => `<button class="${c.work.days.includes(i) ? 'on' : ''}" data-day="${i}">${d}</button>`).join('')}</div>
      <div class="kzRow"><label>Usually home</label><input type="time" id="kzHd" value="${c.homeDefault}" /><label>Prep</label><input type="number" id="kzLead" min="5" max="180" value="${c.prepLeadMin}" /><span>min</span></div>
      <div class="kzRow"><label class="kzChk"><input type="checkbox" id="kzOff" ${c.offlineWan ? 'checked' : ''}/> Offline mode: keep rendering on Wan while I'm away</label></div>
      <div class="kzRow kzHead"><b>Lulu White queue</b><span>${st.rendering ? 'rendering…' : 'runs in prep and TJ Mode · free engines only'}</span></div>
      <div class="kzRow"><select id="kzKind"><option value="image">Image</option><option value="clip">Clip (image → Wan)</option></select><input id="kzPrompt" placeholder="Describe the shot" /><button id="kzAdd">Add</button></div>
      <div class="kzQueue">${q.length ? q.map((x) => `<div class="kzQ ${x.status}"><span>${x.kind === 'clip' ? '🎬' : '🖼'} ${esc(x.prompt.slice(0, 70))}</span><span>${x.url ? `<a href="${esc(x.url)}" target="_blank">open</a>` : esc(x.status)}${x.status === 'queued' || x.status === 'failed' ? ` <button data-del="${x.id}" title="${esc(x.error || 'remove')}">×</button>` : ''}</span></div>`).join('') : '<div class="kzMuted">Nothing queued. Say "queue a clip for Lulu of…"</div>'}</div>
      <div class="kzRow">${q.some((x) => x.status === 'queued') ? '<button id="kzRun">Render now</button>' : ''}</div>
      <div class="kzLog">${st.log.slice().reverse().slice(0, 5).map((l) => `<div>${clock(l.at)} · ${esc(l.text)}</div>`).join('')}</div>
      <div class="kzMuted">Say: "I'll be home at 8:30" · "dictation mode" · "send it" · "scratch that" · "switch to TJ mode" · "stop"</div>`;
  }
  const cfg = (patch) => post('/api/rhythm/config', patch).then((st) => apply(st, true)).catch((e) => toast(e.message, 'err'));
  const typed = async () => {
    const t = $q('#kzText'), v = t.value.trim(); if (!v) return;
    t.value = '';
    await handle(v, { silent: $q('#kzSilent').checked });
  };
  $q('#kzText').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); typed(); } });
  $q('#kzPop').addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'kzTextSend') return typed();
    try {
      if (b.dataset.mode) apply(await post('/api/rhythm/mode', { mode: b.dataset.mode }), true);
      else if (b.dataset.day) {
        const d = Number(b.dataset.day), days = new Set(K.rh.settings.work.days);
        days.has(d) ? days.delete(d) : days.add(d);
        cfg({ work: { days: [...days].sort() } });
      } else if (b.id === 'kzEtaSet') apply(await post('/api/rhythm/home', { text: $q('#kzEta').value }), true);
      else if (b.id === 'kzAdd') {
        const prompt = $q('#kzPrompt').value.trim(); if (!prompt) return;
        const r = await post('/api/rhythm/queue', { kind: $q('#kzKind').value, prompt }); apply(r.status, true);
      } else if (b.dataset.del) apply(await post('/api/rhythm/unqueue', { id: b.dataset.del }), true);
      else if (b.id === 'kzRun') apply(await post('/api/rhythm/render-now', {}), true);
    } catch (err) { toast(err.message, 'err'); }
  });
  $q('#kzPop').addEventListener('change', (e) => {
    const id = e.target.id;
    if (id === 'kzWs' || id === 'kzWe') cfg({ work: { start: $q('#kzWs').value, end: $q('#kzWe').value } });
    if (id === 'kzHd') cfg({ homeDefault: e.target.value });
    if (id === 'kzLead') cfg({ prepLeadMin: Number(e.target.value) });
    if (id === 'kzOff') cfg({ offlineWan: e.target.checked });
  });
  /* ── Kizzy Live on Vultr: paid by the hour, so starting always asks first ── */
  var L = { st: null, askUntil: 0, need: 'voice', quote: null };
  const liveBar = document.createElement('div');
  liveBar.id = 'kzLive';
  liveBar.innerHTML = '<span class="kzDot"></span><span id="kzLiveText">KIZZY LIVE</span>'
    + '<button type="button" class="btn ghost" id="kzLiveBtn">Start</button>';
  // liveBar removed from UI per user request
  // document.querySelector('.center-actions')?.append(liveBar);
  /* One siren, following the mode on screen, with that mode's meter. Green = connected, amber = starting, red = off.
     TJ: her rented CPU server (time up, cost, time left). Task: NVIDIA, nothing rented (time in Task mode today);
     if her server is still billing while in Task, that stays visible. */
  const sirenHtml = (id) => `<span class="storyville-siren siren-off" id="${id}" role="img"><span class="siren-glow"></span><span class="siren-dome"><span class="siren-bulb"></span></span><span class="siren-ring"></span><span class="siren-base"></span><span class="siren-reflection"></span></span>`;
  const cpuBar = document.createElement('div');
  cpuBar.id = 'kzCpu';
  cpuBar.style.cssText = 'display:flex;align-items:center;gap:14px;font:600 11px/1.25 system-ui;letter-spacing:.03em;white-space:nowrap';
  cpuBar.innerHTML = `<span style="display:flex;align-items:center;gap:6px">${sirenHtml('kzCpuSiren')}<span><b id="kzModeName">TASK MODE</b><br><span id="kzCpuText">off</span></span><button type="button" class="btn ghost" id="kzCpuBtn">Hi Bebe</button></span>`;
  liveBar.before(cpuBar);
  const CPU = { st: null };
  const clockText = (ms) => { const t = Math.max(0, Math.floor(ms / 1000)); const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, sec = t % 60; return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(sec).padStart(2, '0')}`; };
  const light = (el2, state) => { el2.classList.remove('siren-on', 'siren-off', 'siren-warm', 'siren-fault'); el2.classList.add(state); };
  /* Task mode time today, counted while this page shows Task mode. */
  const taskKey = () => `kzTaskSeconds-${new Date().toDateString()}`;
  function meters() {
    const st = CPU.st, siren = cpuBar.querySelector('#kzCpuSiren'), text = cpuBar.querySelector('#kzCpuText'), name = cpuBar.querySelector('#kzModeName');
    const tj = S.expert === 'tj';
    const up = st?.up && st.startedAt ? Date.now() - st.startedAt : 0;
    const left = st?.up ? Math.min(st.destroyAt || Infinity, st.idleAt || Infinity) - Date.now() : 0;
    /* Vultr bills each started hour. */
    const cost = st?.up ? `$${(Math.ceil(Math.max(up, 1) / 3600000) * st.hourly).toFixed(2)}` : '';
    name.textContent = tj ? 'TJ MODE' : 'TASK MODE';
    if (tj) {
      light(siren, st?.ready && !st.warming ? 'siren-on' : st?.up ? 'siren-warm' : st?.error ? 'siren-fault' : 'siren-off');
      text.textContent = st?.ready ? `${st.mind ? (st.mind.layer ? `mind ${st.mind.layer}/${st.mind.of} · ` : 'injecting Who Am I · ') : ''}up ${clockText(up)} · ${cost} · off in ${clockText(left)}`
        : st?.up ? `${st.phase} · ${clockText(up)}` : st?.error ? st.error.slice(0, 40) : 'off (laptop)';
      siren.title = text.title = st?.up ? `${st.plan} at $${st.hourly} an hour. Setup took ${st.setupSeconds ? clockText(st.setupSeconds * 1000) : 'still running'}. Destroyed after ${st.idleLimitMin} quiet minutes or at the 2 hour limit.` : 'TJ mode answers from this laptop';
    } else {
      light(siren, 'siren-on');
      const spent = Number(localStorage.getItem(taskKey()) || 0);
      text.textContent = `on · ${clockText(spent * 1000)} today${st?.up ? ` · her server still billing ${cost}` : ''}`;
      siren.title = text.title = 'Task mode runs on NVIDIA: nothing rented for it';
    }
    siren.setAttribute('aria-label', `${name.textContent} ${text.textContent}`);
    const btn = cpuBar.querySelector('#kzCpuBtn');
    btn.textContent = st?.up ? 'Bye Bebe' : 'Hi Bebe';
    btn.title = st?.up ? 'Destroy her GPU server and go back to Task mode' : 'TJ mode on her GPU server: $0.47 an hour, 2 hours at most';
  }
  setInterval(() => { if (S.expert === 'task' && !document.hidden) localStorage.setItem(taskKey(), String(Number(localStorage.getItem(taskKey()) || 0) + 1)); meters(); }, 1000);
  /* A red Bye Bebe shows whenever ANY rented server is up, not only her brain. */
  async function cpuRefresh() {
    try { CPU.st = await (await fetch('/api/tj-cpu')).json(); } catch { return; }
    meters();
    try {
      const others = (await (await fetch('/api/bye')).json()).up.filter((n) => n !== 'TJ brain');
      let extra = cpuBar.querySelector('#kzByeAll');
      if (!extra) {
        extra = Object.assign(document.createElement('button'), { type: 'button', id: 'kzByeAll', className: 'btn' });
        extra.style.cssText = 'background:#e0453a;color:#fff;border:0';
        extra.onclick = () => cpuStop().catch((e) => toast(`STILL BILLING? ${e.message}`, 'err'));
        cpuBar.querySelector('#kzCpuBtn').after(extra);
      }
      extra.hidden = !others.length || !!CPU.st?.up;
      extra.textContent = `Bye Bebe · ${others.join(', ')}`;
    } catch {}
  }
  async function cpuStart() { await holdMode('tj'); toast('Renting her GPU server: $0.47 an hour, 2 hours at most. Wait for the green light.', 'ok'); await post('/api/tj-cpu', { action: 'start', confirm: true, hours: 2 }); await cpuRefresh(); }
  /* Bye Bebe: destroy her server (force: stopping the money beats keeping files on it) and go back to Task mode. */
  /* Bye Bebe destroys every rented server and says what Vultr shows afterwards (/api/bye). */
  async function cpuStop() {
    toast('Bye Bebe: destroying every rented server…', 'ok');
    const d = await (await fetch('/api/bye', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).json();
    await holdMode('task'); await cpuRefresh();
    if (!d.ok) throw new Error(d.say || d.error || 'not confirmed');
    toast(d.say, 'ok');
  }
  /* "hi bebe" / "bye bebe" (or baby), as the whole message, typed or spoken. A new server is made from the same
     setup every time; "bye" destroys it. Returns true when it handled the words. */
  window.kizzyBebe = (words) => {
    const t = String(words || '').toLowerCase().replace(/[.!?,]+/g, ' ').replace(/\s+/g, ' ').trim();
    const bye = /^(bye )?bye (bebe|baby|babe|bibi)$/.test(t), hi = /^(hi|hey|hello) (bebe|baby)$/.test(t);
    if (!bye && !hi) return false;
    if (bye) { cpuStop().catch((e) => toast(`STILL BILLING? ${e.message}`, 'err')); return true; } // always, even if this screen thinks nothing is up
    if (hi && !CPU.st?.up) { cpuStart().catch((e) => { toast(e.message, 'err'); cpuRefresh(); }); return true; }
    return false;
  };
  cpuBar.querySelector('#kzCpuBtn').addEventListener('click', async () => {
    try { if (CPU.st?.up) await cpuStop(); else await cpuStart(); } catch (e) { toast(e.message, 'err'); cpuRefresh(); }
  });
  setInterval(cpuRefresh, 5000);
  setTimeout(cpuRefresh, 1200);
  const price = () => `$${((Date.now() < L.askUntil && L.quote?.hourly) || L.st?.hourly || 0.471).toFixed(2)} an hour`;
  async function liveRefresh() {
    try { L.st = await (await fetch('/api/gpu')).json(); } catch { return; }
    const st = L.st, asking = Date.now() < L.askUntil;
    liveBar.dataset.state = st.ready ? 'ready' : st.up ? 'starting' : 'off';
    liveBar.title = st.error || `${st.plan} on Vultr, ${price()}. Destroyed after ${st.idleLimitMin} quiet minutes.`;
    const text = st.up ? `KIZZY LIVE · ${st.ready ? 'ready' : st.phase} · ~$${st.spentUsd.toFixed(2)}`
      : st.error ? `KIZZY LIVE · ${st.error.slice(0, 70)}` : 'KIZZY LIVE · off';
    liveBar.querySelector('#kzLiveText').textContent = text;
    liveBar.querySelector('#kzLiveBtn').textContent = st.up ? 'Stop' : asking ? `Confirm ${price()}` : 'Start';
  }
  async function liveReport() {
    await liveRefresh();
    const st = L.st;
    if (!st?.up) return 'No server is running, so Vultr is costing you nothing.';
    return `The ${st.plan} is ${st.ready ? 'ready' : st.phase}, about $${st.spentUsd.toFixed(2)} so far at $${st.hourly.toFixed(2)} an hour. It destroys itself after ${st.idleLimitMin} quiet minutes.`;
  }
  async function liveStart() {
    L.askUntil = 0;
    await post('/api/gpu/start', { confirm: true, need: L.need, hours: 2 });
    await liveRefresh();
  }
  async function liveStop() { L.askUntil = 0; await post('/api/gpu/stop', {}); await liveRefresh(); }
  async function liveAsk(need = 'voice', text = '') {
    await liveRefresh();
    if (L.st?.up) return `A ${L.st.plan} is already up for ${L.st.need}. Say stop the server first to change it.`;
    let q;
    try { q = await post('/api/gpu/quote', { need, text }); } catch (e) { return 'I could not check Vultr: ' + e.message; }
    if (!q.need || !q.canStart) return q.say;
    L.need = q.need; L.quote = q; L.askUntil = Date.now() + 45000;
    await liveRefresh();
    return q.say;
  }

  liveBar.querySelector('#kzLiveBtn').addEventListener('click', async () => {
    try {
      if (L.st?.up) await liveStop();
      else if (Date.now() < L.askUntil) await liveStart();
      else caption(await liveAsk('voice'), 12000);
    } catch (e) { toast(e.message, 'err'); liveRefresh(); }
  });
  $q('#kzCall').addEventListener('click', async () => {
    try {
      await liveRefresh();
      if (L.st.ready && L.st.voice) { if (K.on) stop(); window.open('http://127.0.0.1:8098/', 'kizzy-live-call', 'width=560,height=820'); return; }
      if (L.st.up) return say(`Kizzy Live is still getting ready: ${L.st.phase}.`);
      say(await liveAsk());
    } catch (e) { toast(e.message, 'err'); }
  });
  setInterval(liveRefresh, 15000);
  setTimeout(liveRefresh, 1200);
  const closePop = () => { $q('#kzPop').hidden = true; };
  $q('#kzGear').addEventListener('click', () => { const p = $q('#kzPop'); p.hidden = !p.hidden; if (!p.hidden) renderPop(); });
  $q('#kzClose').addEventListener('click', closePop);
  $q('#kzSide').addEventListener('click', () => side(!el.classList.contains('left')));
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$q('#kzPop').hidden) closePop(); });
  document.addEventListener('pointerdown', (e) => { if (!$q('#kzPop').hidden && !el.contains(e.target)) closePop(); });
  $q('#kzPanel').addEventListener('click', () => setHands(!document.body.classList.contains('kz-hands')));
  addEventListener('keydown', (e) => { if (e.altKey && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); toggle(); } });
  /* Opened by Hi Bebe: ears on by themselves. A browser may hold audio until one click, so ask for it. */
  const hello = new URLSearchParams(location.search).get('hello');
  /* The clock (Rhythm) would pull her back to TJ mode after hours: say Task out loud to it, then pick Task here. */
  async function holdMode(mode) {
    try { apply(await post('/api/rhythm/mode', { mode }), true); } catch {}
    document.querySelector(`[data-persona="${mode}"]`)?.click();
    const speakBox = document.getElementById('autoSpeak'); if (speakBox) speakBox.checked = true;
    setFlat(false);
  }
  /* The TASK / TJ badge under her face switches both, with typed words answered aloud. */
  const badge = $q('#kzMode');
  badge.style.cursor = 'pointer';
  for (const ev of ['pointerdown', 'pointerup']) badge.addEventListener(ev, (e) => e.stopPropagation());
  badge.addEventListener('click', async () => { await holdMode(S.expert === 'tj' ? 'task' : 'tj'); document.getElementById('input')?.focus(); });
  /* "quiet": no microphone for now (headphones coming). Task mode, typed words, spoken answers. */
  if (hello === 'quiet') {
    history.replaceState(null, '', location.pathname);
    setTimeout(async () => {
      await holdMode('tj'); // Hi Bebe is TJ mode
      document.getElementById('input')?.focus();
    }, 1500);
  }
  if (hello === '1') {
    history.replaceState(null, '', location.pathname);
    setTimeout(async () => {
      await holdMode('tj'); // Hi Bebe is TJ mode, her own voice
      await start();
      if (K.ctx?.state === 'suspended') {
        caption('Click anywhere once and talk to me.', 30000);
        addEventListener('pointerdown', () => K.ctx?.resume(), { once: true, capture: true });
      }
    }, 1500);
  }

  /* ── Claude-style composer: one tidy box; the extra tools sit behind one button ── */
  (() => {
    const comp = document.querySelector('.composer.kc'), bar = comp?.querySelector('.kc-bar');
    document.body.classList.add('kz-claude');
    if (!bar) return;
    const b = document.createElement('button');
    b.type = 'button'; b.id = 'kzTools'; b.textContent = '⚒ Tools'; b.title = 'Image, video, code, providers, keywords, refs';
    b.addEventListener('click', () => { b.classList.toggle('on', comp.classList.toggle('kz-tools')); });
    bar.prepend(b);
    const i = document.getElementById('input');
    if (i) { i.rows = 1; i.placeholder = 'Message Kizzy…'; try { autosize(); } catch {} }
  })();

  /* ── hands-free screen: buttons stay hidden because they can be asked for ── */
  function setHands(on) {
    document.body.classList.toggle('kz-hands', on);
    localStorage.setItem('kzShowAll', on ? '' : '1');
  }
  setHands(!localStorage.getItem('kzShowAll'));

  /* ── chalk board: the chat drops to a flatline and the screen is yours ── */
  const line = document.createElement('div');
  line.id = 'kzLine';
  line.title = 'Bring the chat back (click, Enter, or Alt+C)';
  line.innerHTML = '<i></i><span id="kzLineText"></span>';
  document.body.append(line);
  function setFlat(on) {
    document.body.classList.toggle('kz-flat', on);
    localStorage.setItem('kzFlat', on ? '1' : '');
    if (!on) setTimeout(() => { const m = document.getElementById('messages'); if (m) m.scrollTop = m.scrollHeight; box()?.focus(); }, 60);
  }
  const flat = () => document.body.classList.contains('kz-flat');
  line.addEventListener('click', () => setFlat(false));
  $q('#kzFlatBtn').addEventListener('click', () => setFlat(!flat()));
  addEventListener('keydown', (e) => {
    if (e.altKey && (e.key === 'c' || e.key === 'C')) { e.preventDefault(); return setFlat(!flat()); }
    if (flat() && e.key === 'Enter' && (e.target === document.body || e.target === document.documentElement)) { e.preventDefault(); setFlat(false); }
  });
  setInterval(() => {   // the flatline stays alive: her state and her latest words
    if (!flat()) return;
    line.dataset.state = el.dataset.state || 'idle';
    const last = [...(S.messages || [])].reverse().find((m) => m.role === 'assistant' && m.content);
    $q('#kzLineText').textContent = last ? stripForSpeech(last.content).replace(/\s+/g, ' ').slice(-140) : '';
  }, 400);
  /* her name is the handle: top left drops the chat, bottom corner brings it back */
  const corner = document.createElement('button');
  corner.type = 'button'; corner.id = 'kzName'; corner.textContent = 'Kizzy'; corner.title = 'Bring the chat back';
  document.body.append(corner);
  corner.addEventListener('click', () => setFlat(false));
  for (const h of document.querySelectorAll('#chatpane .pane-title, #topbar .brand')) {
    h.classList.add('kzHandle'); h.title = 'Drop the chat';
    h.addEventListener('click', () => setFlat(true));
  }
  setFlat(!!localStorage.getItem('kzFlat'));

  window.KizzyAgent = { start, stop, toggle, handle, refresh };
  ui('idle');
})();
