/* HOLLA's sound desk: a ten-band equaliser, effects with lamps, a level meter, presets, and export of the finished
   audio. Real processing with the browser's audio engine; nothing is uploaded. */
(() => {
  const BANDS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
  /* name -> [label, lowest, highest, rest, unit, group] */
  const FX = {
    pitch: ['Pitch', -12, 12, 0, ' semitones', 'voice'], speed: ['Speed', 60, 150, 100, '%', 'voice'], tone: ['Tone: deeper ↔ brighter', -10, 10, 0, '', 'voice'],
    drive: ['Grit', 0, 100, 0, '%', 'voice'], chorus: ['Doubling', 0, 100, 0, '%', 'voice'],
    vibrato: ['Vibrato', 0, 100, 0, '%', 'mod'], tremolo: ['Tremolo', 0, 100, 0, '%', 'mod'], robot: ['Robot', 0, 100, 0, '%', 'mod'], flanger: ['Swirl', 0, 100, 0, '%', 'mod'], rate: ['Mod speed', 1, 12, 5, ' Hz', 'mod'],
    warmth: ['Warmth', 0, 12, 0, ' dB', 'fx'], air: ['Air', 0, 12, 0, ' dB', 'fx'], comp: ['Compressor', 0, 100, 0, '%', 'fx'], reverb: ['Room', 0, 100, 0, '%', 'fx'], echo: ['Echo', 0, 100, 0, '%', 'fx'],
    input: ['Input', -12, 12, 0, ' dB', 'io'], level: ['Output', -12, 12, 0, ' dB', 'io'],
  };
  const flat = () => ({ eq: BANDS.map(() => 0), fx: Object.fromEntries(Object.entries(FX).map(([k, v]) => [k, v[3]])), bypass: false });
  const PRESETS = {
    'Flat': flat(),
    'Audiobook narration': { eq: [-6, -3, 0, -1, 0, 0, 1, 2, 1, 0], fx: { warmth: 2, air: 2, comp: 45, reverb: 4, echo: 0, level: 0 } },
    'Close and intimate': { eq: [-8, -2, 2, 1, -2, -1, 0, 1, 2, 2], fx: { warmth: 5, air: 4, comp: 60, reverb: 8, echo: 0, level: 0 } },
    'Warm radio': { eq: [-10, -2, 3, 2, 0, 1, 2, 1, -2, -6], fx: { warmth: 4, air: 0, comp: 70, reverb: 0, echo: 0, level: 0 } },
    'Dream sequence': { eq: [-8, -4, -1, 0, 0, 0, 1, 2, 3, 3], fx: { warmth: 1, air: 6, comp: 30, reverb: 55, echo: 25, level: -2 } },
    'Deeper voice': { eq: [0, 0, 1, 1, 0, 0, 0, 0, 0, 0], fx: { pitch: -3, tone: -3, warmth: 3, comp: 35 } },
    'Brighter voice': { eq: [-4, -2, 0, 0, 0, 0, 1, 2, 1, 0], fx: { pitch: 2, tone: 4, air: 3, comp: 25 } },
    'Slow and close': { eq: [-6, -1, 2, 1, -1, -1, 0, 1, 2, 2], fx: { speed: 88, pitch: -1, warmth: 5, air: 4, comp: 55, reverb: 6 } },
    'Telephone': { eq: [-12, -12, -12, -6, 0, 3, 4, 0, -12, -12], fx: { drive: 35, comp: 60 } },
  };

  /* What the equaliser, Warmth, Air and Level do to each frequency, in decibels: the line on the display. */
  function response(mix, points = 160) {
    const m = mix.bypass ? flat() : mix;
    const ctx = new OfflineAudioContext(1, 1, 44100);
    const hz = new Float32Array(points).map((_, i) => 20 * (20000 / 20) ** (i / (points - 1)));
    const db = new Float32Array(points).fill(m.fx.level + m.fx.input);
    const add = (type, f, g) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.gain.value = g; n.Q.value = 1.1; const mag = new Float32Array(points), phase = new Float32Array(points); n.getFrequencyResponse(hz, mag, phase); for (let i = 0; i < points; i++) db[i] += 20 * Math.log10(mag[i] || 1e-6); };
    BANDS.forEach((f, i) => add(i === 0 ? 'lowshelf' : i === BANDS.length - 1 ? 'highshelf' : 'peaking', f, m.eq[i]));
    add('lowshelf', 220, m.fx.warmth); add('highshelf', 9000, m.fx.air); add('lowshelf', 320, -m.fx.tone * 0.9); add('highshelf', 2800, m.fx.tone * 0.9);
    return { hz, db };
  }

  /* The digital display: grid, the curve you have set, and the live spectrum while it plays. */
  function paint(canvas, mix, spectrum, rate) {
    const g = canvas.getContext('2d'), w = canvas.width, h = canvas.height, RANGE = 18;
    const x = (f) => (Math.log10(f / 20) / 3) * w, y = (d) => h / 2 - (d / RANGE) * (h / 2 - 8);
    g.fillStyle = '#050308'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#2a2140'; g.lineWidth = 1; g.font = '16px monospace'; g.fillStyle = '#6d5f8c';
    for (const f of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) { g.beginPath(); g.moveTo(x(f), 0); g.lineTo(x(f), h); g.stroke(); g.fillText(f >= 1000 ? `${f / 1000}k` : `${f}`, x(f) + 4, h - 6); }
    for (const d of [-12, -6, 0, 6, 12]) { g.beginPath(); g.moveTo(0, y(d)); g.lineTo(w, y(d)); g.stroke(); g.fillText(`${d > 0 ? '+' : ''}${d}`, 4, y(d) - 3); }
    if (spectrum) {
      const bars = 72;
      for (let i = 0; i < bars; i++) {
        const lo = 20 * 1000 ** (i / bars), hi = 20 * 1000 ** ((i + 1) / bars);
        let top = 0; for (let b = Math.floor((lo / (rate / 2)) * spectrum.length); b <= Math.min(spectrum.length - 1, Math.ceil((hi / (rate / 2)) * spectrum.length)); b++) top = Math.max(top, spectrum[b]);
        const tall = (top / 255) * (h - 10);
        const hue = (200 + (i / bars) * 280) % 360; // blue, violet, pink, red, orange, yellow, green
        for (let seg = 0; seg < h - 8; seg += 8) { g.fillStyle = seg < tall ? `hsl(${hue} 100% 55%)` : `hsl(${hue} 90% 50% / .07)`; g.fillRect((i / bars) * w + 1, h - seg - 6, w / bars - 2, 5); }
        if (tall > h * 0.5 && Math.random() < 0.25) { const sx = (i / bars) * w + Math.random() * (w / bars), sy = h - tall - 14 - Math.random() * 30; g.fillStyle = '#fff'; g.fillRect(sx - 4, sy, 9, 1); g.fillRect(sx, sy - 4, 1, 9); }
      }
    }
    const { hz, db } = response(mix);
    g.beginPath(); hz.forEach((f, i) => { const px = x(f), py = y(Math.max(-RANGE, Math.min(RANGE, db[i]))); if (i) g.lineTo(px, py); else g.moveTo(px, py); });
    g.strokeStyle = '#f0cf7a'; g.lineWidth = 3; g.shadowColor = '#f0cf7a'; g.shadowBlur = 12; g.stroke(); g.shadowBlur = 0;
    g.lineTo(w, y(0)); g.lineTo(0, y(0)); g.closePath(); g.fillStyle = '#d9a94a22'; g.fill();
    mix.eq.forEach((v, i) => { g.beginPath(); g.arc(x(Math.min(19000, BANDS[i])), y(mix.bypass ? 0 : v), 5, 0, 7); g.fillStyle = '#fff'; g.fill(); });
  }

  /* Stretch or squeeze time without changing pitch: overlapping slices, each lined up with the last (WSOLA). */
  function stretch(data, factor, rate) {
    if (Math.abs(factor - 1) < 0.001) return data;
    const frame = Math.round(rate * 0.046) & ~1, hop = frame >> 1, seek = Math.round(rate * 0.01);
    const out = new Float32Array(Math.max(1, Math.round(data.length * factor)));
    const win = new Float32Array(frame).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / frame));
    let prev = 0;
    for (let at = 0; at < out.length; at += hop) {
      let src = Math.min(Math.max(0, data.length - frame - 1), Math.round(at / factor));
      if (at) {
        const want = prev + hop; let best = -Infinity, pick = src;
        for (let d = -seek; d <= seek; d += 2) {
          const s = src + d; if (s < 0 || s + hop >= data.length || want + hop >= data.length) continue;
          let score = 0; for (let i = 0; i < hop; i += 4) score += data[s + i] * data[want + i];
          if (score > best) { best = score; pick = s; }
        }
        src = pick;
      }
      for (let i = 0; i < frame && at + i < out.length && src + i < data.length; i++) out[at + i] += data[src + i] * (at || i >= hop ? win[i] : 1);
      prev = src;
    }
    return out;
  }
  /* pitch in semitones, speed as 1 = unchanged. Pitch keeps the length; speed keeps the pitch. */
  function pitchSpeed(data, rate, semitones, speed) {
    const ratio = 2 ** (semitones / 12);
    let moved = data;
    if (semitones) {
      moved = new Float32Array(Math.floor(data.length / ratio));
      for (let i = 0; i < moved.length; i++) { const x = i * ratio, a = Math.floor(x), t = x - a; moved[i] = data[a] * (1 - t) + (data[a + 1] ?? data[a]) * t; }
    }
    return stretch(moved, (semitones ? ratio : 1) / speed, rate);
  }
  function shaped(ctx, buffer, mix) {
    const st = mix.bypass ? 0 : mix.fx.pitch, speed = mix.bypass ? 1 : mix.fx.speed / 100;
    if (!st && speed === 1) return buffer;
    const channels = [];
    for (let c = 0; c < buffer.numberOfChannels; c++) channels.push(pitchSpeed(buffer.getChannelData(c), buffer.sampleRate, st, speed));
    const out = ctx.createBuffer(channels.length, channels[0].length, buffer.sampleRate);
    channels.forEach((d, c) => out.copyToChannel(d, c));
    return out;
  }
  const grit = (amount) => { const n = 1024, k = amount * 0.5, curve = new Float32Array(n); for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x)); } return curve; };

  function impulse(ctx, seconds = 1.8) {
    const n = Math.floor(ctx.sampleRate * seconds), buf = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3; }
    return buf;
  }

  /* The same chain is used to listen and to export. */
  function chain(ctx, input, mix) {
    const m = mix.bypass ? flat() : mix;
    const nodes = {};
    let head = input;
    const link = (n) => { head.connect(n); head = n; return n; };
    const filter = (type, frequency, gain, q = 1.1) => { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = frequency; f.gain.value = gain; f.Q.value = q; return link(f); };
    const gainIn = ctx.createGain(); gainIn.gain.value = 10 ** (m.fx.input / 20); link(gainIn);
    nodes.toneLow = filter('lowshelf', 320, -m.fx.tone * 0.9); nodes.toneHigh = filter('highshelf', 2800, m.fx.tone * 0.9);
    if (m.fx.drive) { const shape = ctx.createWaveShaper(); shape.curve = grit(m.fx.drive); shape.oversample = '2x'; link(shape); }
    const wobble = (param, hz, depth) => { const o = ctx.createOscillator(), g2 = ctx.createGain(); o.frequency.value = hz; g2.gain.value = depth; o.connect(g2).connect(param); o.start(0); };
    if (m.fx.vibrato) { const d = ctx.createDelay(0.1); d.delayTime.value = 0.01; wobble(d.delayTime, m.fx.rate, (m.fx.vibrato / 100) * 0.004); link(d); }
    if (m.fx.robot) { const g1 = ctx.createGain(); g1.gain.value = 1 - m.fx.robot / 100; wobble(g1.gain, 30 + m.fx.rate * 8, m.fx.robot / 100); link(g1); }
    if (m.fx.tremolo) { const g3 = ctx.createGain(); g3.gain.value = 1 - m.fx.tremolo / 220; wobble(g3.gain, m.fx.rate, m.fx.tremolo / 220); link(g3); }
    nodes.eq = BANDS.map((hz, i) => filter(i === 0 ? 'lowshelf' : i === BANDS.length - 1 ? 'highshelf' : 'peaking', hz, m.eq[i]));
    nodes.warmth = filter('lowshelf', 220, m.fx.warmth);
    nodes.air = filter('highshelf', 9000, m.fx.air);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -(m.fx.comp * 0.36); comp.ratio.value = 1 + m.fx.comp / 20; comp.attack.value = 0.006; comp.release.value = 0.18;
    nodes.comp = link(comp);
    const out = ctx.createGain(); out.gain.value = 10 ** (m.fx.level / 20);
    const dry = ctx.createGain(); head.connect(dry).connect(out);
    if (m.fx.flanger) {
      const d = ctx.createDelay(0.05), back = ctx.createGain(), level = ctx.createGain(), o = ctx.createOscillator(), depth = ctx.createGain();
      d.delayTime.value = 0.004; back.gain.value = 0.55; level.gain.value = m.fx.flanger / 110; o.frequency.value = m.fx.rate / 20; depth.gain.value = 0.003;
      o.connect(depth).connect(d.delayTime); head.connect(d); d.connect(back).connect(d); d.connect(level).connect(out); o.start(0);
    }
    if (m.fx.chorus) {
      const twin = ctx.createDelay(0.1), lfo = ctx.createOscillator(), depth = ctx.createGain(), level = ctx.createGain();
      twin.delayTime.value = 0.022; lfo.frequency.value = 0.8; depth.gain.value = 0.004; level.gain.value = m.fx.chorus / 140;
      lfo.connect(depth).connect(twin.delayTime); head.connect(twin).connect(level).connect(out); lfo.start(0);
    }
    const room = ctx.createConvolver(); room.buffer = impulse(ctx); const wet = ctx.createGain(); wet.gain.value = m.fx.reverb / 110; head.connect(room).connect(wet).connect(out);
    const delay = ctx.createDelay(1); delay.delayTime.value = 0.26; const back = ctx.createGain(); back.gain.value = 0.32; const tap = ctx.createGain(); tap.gain.value = m.fx.echo / 140;
    head.connect(delay); delay.connect(back).connect(delay); delay.connect(tap).connect(out);
    return { nodes, out };
  }

  function wav(buffer) {
    const n = buffer.length, ch = buffer.numberOfChannels, b = new ArrayBuffer(44 + n * ch * 2), v = new DataView(b);
    const text = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    text(0, 'RIFF'); v.setUint32(4, 36 + n * ch * 2, true); text(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true);
    v.setUint32(24, buffer.sampleRate, true); v.setUint32(28, buffer.sampleRate * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true); text(36, 'data'); v.setUint32(40, n * ch * 2, true);
    let o = 44;
    for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) { const s = Math.max(-1, Math.min(1, buffer.getChannelData(c)[i])); v.setInt16(o, s * 32767, true); o += 2; }
    return new Blob([b], { type: 'audio/wav' });
  }

  const css = document.createElement('style');
  css.textContent = `
.desk{margin-top:14px;border:1px solid #4a3a66;border-radius:14px;padding:12px;background:linear-gradient(180deg,#222224,#17171a);box-shadow:inset 0 1px 0 #ffffff10}
.desk h3{margin:0 0 8px;font-size:11px;letter-spacing:.2em;color:#f0cf7a}
.desk h4{margin:14px 0 6px;font-size:10px;letter-spacing:.18em;color:#bbb;border-bottom:1px solid #ffffff18;padding-bottom:4px}
.desk .bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px}
.desk select{width:auto;flex:1;min-width:150px}
.desk .eq{display:grid;grid-template-columns:repeat(10,1fr);gap:2px;text-align:center;font-size:10px}
.desk .eq input{writing-mode:vertical-lr;direction:rtl;height:120px;width:22px;padding:0;border:0;background:transparent;accent-color:#e8541e}
.desk .fx{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin-top:10px}
.desk .fx div{font-size:11px}.desk .fx input{width:100%;padding:0;border:0;accent-color:#e8541e}
.lamp{display:inline-block;width:8px;height:8px;border-radius:50%;background:#3a2f4d;margin-right:6px}
.lamp.on{background:#37d35c;box-shadow:0 0 8px #37d35c}
.meter{display:flex;gap:2px;margin:10px 0 4px}.meter i{flex:1;height:14px;border-radius:2px;background:#241c33}
.meter i.g{background:#37d35c;box-shadow:0 0 6px #37d35c88}.meter i.a{background:#ffb020;box-shadow:0 0 6px #ffb02088}.meter i.r{background:#ff3b30;box-shadow:0 0 8px #ff3b30}`;
  document.head.append(css);

  let ctx = null, source = null, built = null, analyser = null, raf = 0;

  /* mount(container, { src, mix, onSave }) */
  window.HollaDesk = {
    PRESETS, chain, wav, flat, response, pitchSpeed,
    mount(box, { src, mix, name, onSave }) {
      cancelAnimationFrame(raf);
      try { source?.stop(); } catch {}
      source = null;
      const state = JSON.parse(JSON.stringify({ ...flat(), ...(mix || {}), fx: { ...flat().fx, ...(mix?.fx || {}) } }));
      let buffer = null;
      const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
      const sliders = (group) => Object.entries(FX).filter(([, v]) => v[5] === group).map(([k, [label, lo, hi, , unit]]) => `<div><span class="lamp" data-lamp="${k}"></span>${label} <b data-fxv="${k}"></b>${unit}<input type="range" min="${lo}" max="${hi}" step="1" data-fx="${k}" aria-label="${label}"></div>`).join('');
      const desk = h(`<div class="desk"><h3><span class="lamp" data-lamp="power"></span>SOUND DESK</h3>
<canvas data-display width="960" height="300" aria-label="Equaliser display" style="width:100%;border:1px solid #2c2c2c;border-radius:10px;display:block"></canvas>
<div class="bar" style="margin-top:10px"><button data-a="play" class="go">▶ Play</button><button data-a="stop">■ Stop</button><select data-a="preset"><option value="">Preset…</option></select><button data-a="bypass">Bypass</button><button data-a="reset">Reset</button></div>
<div class="meter">${'<i></i>'.repeat(24)}</div>
<h4>VOICE: PITCH AND TONE</h4>
<div class="fx">${sliders('voice')}</div>
<h4>MODULATORS</h4>\n<div class="fx">${sliders('mod')}</div>\n<h4>EQUALISER</h4>
<div class="eq">${BANDS.map((hz, i) => `<label style="margin:0">${state.eq[i] > 0 ? '+' : ''}<span data-v="${i}">${state.eq[i]}</span><br><input type="range" min="-12" max="12" step="1" data-band="${i}" aria-label="${hz} hertz"><br>${hz >= 1000 ? `${hz / 1000} kHz` : `${hz} Hz`}</label>`).join('')}</div>
<h4>EFFECTS</h4>
<div class="fx">${sliders('fx')}</div>
<h4>INPUT AND OUTPUT</h4>
<div class="fx">${sliders('io')}</div>
<div class="bar" style="margin:10px 0 0"><button data-a="save">Save this mix</button><button data-a="export">Export finished audio</button><span class="tag" data-note></span></div></div>`);
      box.append(desk);
      const q = (s) => desk.querySelector(s), note = (t) => { q('[data-note]').textContent = t; };
      for (const p of Object.keys(PRESETS)) q('[data-a="preset"]').add(new Option(p, p));
      const screen = () => { let bins = null; if (source && analyser) { bins = new Uint8Array(analyser.frequencyBinCount); analyser.getByteFrequencyData(bins); } paint(q('[data-display]'), state, bins, ctx?.sampleRate || 44100); };
      const show = () => {
        desk.querySelectorAll('[data-band]').forEach((s) => { s.value = state.eq[s.dataset.band]; q(`[data-v="${s.dataset.band}"]`).textContent = state.eq[s.dataset.band]; });
        desk.querySelectorAll('[data-fx]').forEach((s) => { const k = s.dataset.fx; s.value = state.fx[k]; q(`[data-fxv="${k}"]`).textContent = state.fx[k]; q(`[data-lamp="${k}"]`).classList.toggle('on', !state.bypass && state.fx[k] !== FX[k][3]); });
        q('[data-a="bypass"]').textContent = state.bypass ? 'Bypassed' : 'Bypass';
        screen();
      };
      const load = async () => {
        if (buffer) return buffer;
        ctx ||= new AudioContext();
        buffer = await ctx.decodeAudioData(await (await fetch(src)).arrayBuffer());
        return buffer;
      };
      const stop = () => { try { source?.stop(); } catch {} source = null; window.HollaStage?.listen(null); q('[data-lamp="power"]').classList.remove('on'); };
      const meter = () => {
        const bars = desk.querySelectorAll('.meter i');
        const data = new Uint8Array(analyser.fftSize);
        const tick = () => {
          if (!desk.isConnected) return;
          analyser.getByteTimeDomainData(data);
          let peak = 0; for (const x of data) peak = Math.max(peak, Math.abs(x - 128) / 128);
          const lit = source ? Math.round(Math.max(0, 1 + (20 * Math.log10(peak || 1e-4)) / 48) * bars.length) : 0;
          bars.forEach((b, i) => { b.className = i < lit ? (i > bars.length - 3 ? 'r' : i > bars.length - 8 ? 'a' : 'g') : ''; });
          screen();
          raf = requestAnimationFrame(tick);
        };
        tick();
      };
      const play = async () => {
        stop(); cancelAnimationFrame(raf);
        try {
          const raw = await load();
          await ctx.resume();
          const buf = shaped(ctx, raw, state);
          source = ctx.createBufferSource(); source.buffer = buf;
          built = chain(ctx, source, state);
          analyser = ctx.createAnalyser(); analyser.fftSize = 1024;
          built.out.connect(analyser).connect(ctx.destination);
          window.HollaStage?.listen(analyser); // the lips and lights follow the voice
          const mine = source;
          mine.onended = () => { if (source === mine) stop(); };
          mine.start(); q('[data-lamp="power"]').classList.add('on'); meter();
          const u = window.HollaFX?.under;
          if (u) { const bed = ctx.createBufferSource(), g = ctx.createGain(); bed.buffer = u.buffer; bed.loop = true; g.gain.value = u.gain; bed.connect(g).connect(analyser); bed.start(); mine.addEventListener('ended', () => { try { bed.stop(); } catch {} }); }
        } catch (e) { note(`Could not play: ${e.message}`); }
      };
      /* Moving a control while it plays changes the sound at once. */
      const apply = () => {
        show();
        if (!built || !source || state.bypass) return;
        built.nodes.eq.forEach((f, i) => { f.gain.value = state.eq[i]; });
        built.nodes.warmth.gain.value = state.fx.warmth; built.nodes.air.gain.value = state.fx.air;
      };
      desk.addEventListener('input', (e) => {
        if (e.target.dataset.band !== undefined) state.eq[e.target.dataset.band] = Number(e.target.value);
        else if (e.target.dataset.fx) state.fx[e.target.dataset.fx] = Number(e.target.value);
        else return;
        apply();
      });
      desk.addEventListener('change', (e) => {
        if (e.target.dataset.a === 'preset' && PRESETS[e.target.value]) { const p2 = PRESETS[e.target.value]; Object.assign(state, { eq: [...p2.eq], fx: { ...flat().fx, ...p2.fx }, bypass: false }); show(); if (source) play(); }
        else if (e.target.dataset.fx && source) play();
      });
      desk.addEventListener('click', async (e) => {
        const a = e.target.closest('button')?.dataset.a;
        if (a === 'play') await play();
        if (a === 'stop') stop();
        if (a === 'reset') { Object.assign(state, flat()); show(); if (source) await play(); }
        if (a === 'bypass') { state.bypass = !state.bypass; show(); if (source) await play(); }
        if (a === 'save') { try { await onSave(state); note('Mix saved with this voice.'); } catch (x) { note(x.message); } }
        if (a === 'export') {
          try {
            note('Rendering…');
            const raw = await load();
            const buf = shaped(ctx, raw, state);
            const off = new OfflineAudioContext(2, buf.length + Math.floor(buf.sampleRate * (state.fx.reverb || state.fx.echo ? 2 : 0.2)), buf.sampleRate);
            const s = off.createBufferSource(); s.buffer = buf; chain(off, s, state).out.connect(off.destination); s.start();
            const u = window.HollaFX?.under;
            if (u) { const bed = off.createBufferSource(), g = off.createGain(); bed.buffer = u.buffer; bed.loop = true; g.gain.value = u.gain; bed.connect(g).connect(off.destination); bed.start(); }
            const link = document.createElement('a'); link.href = URL.createObjectURL(wav(await off.startRendering())); link.download = `${String(name || 'holla').replace(/[^\w-]+/g, '-')}-mix.wav`;
            link.textContent = `Download ${link.download}`; link.style.color = '#f0cf7a';
            q('[data-note]').replaceChildren(link);
          } catch (x) { note(`Could not export: ${x.message}`); }
        }
      });
      show();
    },
  };
})();
