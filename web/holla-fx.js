/* HOLLA effects synthesiser: sounds are generated here from noise and tones, not downloaded, so they are yours to use.
   Make one, listen, export it, or lay it under a voice (it then plays and exports with the voice). */
(() => {
  const rand = (a, b) => a + Math.random() * (b - a);
  function noise(ctx, seconds, colour = 'white') {
    const n = Math.max(1, Math.floor(ctx.sampleRate * seconds)), buf = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c); let last = 0;
      for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; if (colour === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; }
    }
    return buf;
  }
  /* kit: the small set of parts every sound is built from. */
  function kit(ctx, out, seconds) {
    const gain = (v, to = out) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
    const filter = (type, f, q, to) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(to); return n; };
    const bed = (colour, to, start = 0, length = seconds) => { const s = ctx.createBufferSource(); s.buffer = noise(ctx, Math.min(length, 12), colour); s.loop = length > 12; s.connect(to); s.start(start); s.stop(start + length); return s; };
    const wave = (param, rate, depth) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = rate; g.gain.value = depth; o.connect(g).connect(param); o.start(0); o.stop(seconds); };
    const hit = (at, level, attack, decay, to) => { const g = gain(0, to); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(level, at + attack); g.gain.exponentialRampToValueAtTime(0.001, at + attack + decay); return g; };
    const tone = (at, f, length, level, type = 'sine', slideTo = 0, to = out) => { const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, at); if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, at + length); o.connect(hit(at, level, 0.008, length, to)); o.start(at); o.stop(at + length + 0.05); };
    const burst = (at, length, level, type, f, q = 1) => { const s = ctx.createBufferSource(); s.buffer = noise(ctx, length + 0.05); s.connect(filter(type, f, q, hit(at, level, 0.003, length, out))); s.start(at); };
    return { gain, filter, bed, wave, hit, tone, burst };
  }

  /* name -> (kit, seconds, amount 0..1, pitch multiplier) */
  const SOUNDS = {
    'Rain': (k, s, a, p) => { k.bed('white', k.filter('highpass', 900 * p, 0.5, k.filter('lowpass', 7000 * p, 0.5, k.gain(0.12 + 0.25 * a)))); for (let t = 0; t < s; t += rand(0.02, 0.12) / (0.3 + a)) k.burst(t, 0.03, rand(0.05, 0.2), 'bandpass', rand(1500, 5000) * p, 6); },
    'Thunder': (k, s, a, p) => { for (let t = 0.4; t < s; t += rand(5, 9) / (0.5 + a)) { const g = k.hit(t, 0.9, rand(0.05, 0.4), rand(2.5, 4.5)); k.bed('brown', k.filter('lowpass', 180 * p, 0.7, g), t, Math.min(5, s - t)); k.burst(t, 0.25, 0.25 * a, 'lowpass', 900 * p); } },
    'Wind': (k, s, a, p) => { const g = k.gain(0.35 + 0.35 * a); const f = k.filter('bandpass', 420 * p, 1.4, g); k.bed('brown', f); k.wave(f.frequency, 0.11, 220 * p); k.wave(g.gain, 0.17, 0.18); },
    'Ocean': (k, s, a, p) => { const g = k.gain(0.28); k.bed('brown', k.filter('lowpass', 800 * p, 0.6, g)); k.wave(g.gain, 0.09 + 0.05 * a, 0.26); const foam = k.gain(0.05); k.bed('white', k.filter('highpass', 2500, 0.5, foam)); k.wave(foam.gain, 0.09 + 0.05 * a, 0.05); },
    'Fireplace': (k, s, a, p) => { k.bed('brown', k.filter('lowpass', 500 * p, 0.7, k.gain(0.25))); for (let t = 0; t < s; t += rand(0.03, 0.4) / (0.4 + a)) k.burst(t, rand(0.004, 0.03), rand(0.1, 0.55), 'highpass', rand(1200, 3500) * p); },
    'Night crickets': (k, s, a, p) => { k.bed('brown', k.filter('lowpass', 300, 0.7, k.gain(0.1))); for (let t = 0.2; t < s; t += rand(0.5, 1.1) / (0.5 + a)) for (let i = 0; i < 3; i++) k.tone(t + i * 0.07, rand(4300, 4700) * p, 0.04, 0.12); },
    'Heartbeat': (k, s, a, p) => { const gap = 60 / (55 + 65 * a); for (let t = 0.2; t < s; t += gap) { k.tone(t, 70 * p, 0.14, 0.9, 'sine', 40 * p); k.tone(t + 0.24, 60 * p, 0.11, 0.6, 'sine', 35 * p); } },
    'Footsteps': (k, s, a, p) => { for (let t = 0.2; t < s; t += 0.75 - 0.35 * a) { k.burst(t, 0.08, 0.5, 'lowpass', rand(500, 800) * p); k.tone(t, 110 * p, 0.07, 0.35, 'sine', 60 * p); } },
    'Door knock': (k, s, a, p) => { for (let t = 0.2; t < s; t += 3) for (let i = 0; i < 3; i++) { k.tone(t + i * 0.28, 160 * p, 0.12, 0.8, 'triangle', 90 * p); k.burst(t + i * 0.28, 0.03, 0.3, 'bandpass', 900 * p, 2); } },
    'Clock': (k, s, a, p) => { for (let t = 0.1, i = 0; t < s; t += 1 - 0.5 * a, i++) k.burst(t, 0.012, 0.6, 'bandpass', (i % 2 ? 2200 : 2900) * p, 8); },
    'Phone buzz': (k, s, a, p) => { for (let t = 0.2; t < s; t += 2) for (let i = 0; i < 2; i++) for (let j = 0; j < 16; j++) k.tone(t + i * 0.55 + j * 0.022, 150 * p, 0.018, 0.25 + 0.3 * a, 'square'); },
    'Vinyl crackle': (k, s, a, p) => { k.bed('white', k.filter('highpass', 5000, 0.5, k.gain(0.012))); for (let t = 0; t < s; t += rand(0.02, 0.2) / (0.3 + a)) k.burst(t, 0.003, rand(0.05, 0.3), 'highpass', rand(1500, 4000) * p); },
    'Warm pad': (k, s, a, p) => { const g = k.gain(0, k.filter('lowpass', 1200 + 2000 * a, 0.5, k.gain(1))); g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(0.5, Math.min(3, s / 3)); g.gain.linearRampToValueAtTime(0, s); for (const f of [110, 164.81, 220, 277.18]) for (const d of [-0.6, 0.6]) k.tone(0, f * p + d, s, 0.12, 'triangle', 0, g); },
  };

  async function render(name, { seconds = 15, amount = 0.5, pitch = 1 } = {}) {
    const off = new OfflineAudioContext(2, Math.floor(44100 * seconds), 44100);
    const master = off.createGain(); master.gain.value = 0.9; master.connect(off.destination);
    SOUNDS[name](kit(off, master, seconds), seconds, amount, pitch);
    return off.startRendering();
  }

  window.HollaFX = {
    SOUNDS: Object.keys(SOUNDS), render, under: null,
    mount(box) {
      const t = document.createElement('template');
      t.innerHTML = `<div class="desk"><h3><span class="lamp" data-lamp="fx"></span>EFFECTS SYNTHESISER</h3>
<div class="bar" data-pads>${Object.keys(SOUNDS).map((n) => `<button data-pad="${n}">${n}</button>`).join('')}</div>
<div class="fx"><div>Length <b data-v="seconds">15</b> s<input type="range" data-k="seconds" min="3" max="120" value="15"></div>
<div>Intensity <b data-v="amount">50</b>%<input type="range" data-k="amount" min="0" max="100" value="50"></div>
<div>Pitch <b data-v="pitch">100</b>%<input type="range" data-k="pitch" min="50" max="160" value="100"></div>
<div>Under the voice <b data-v="under">35</b>%<input type="range" data-k="under" min="0" max="100" value="35"></div></div>
<div class="bar" style="margin:10px 0 0"><button data-a="stop">■ Stop</button><button data-a="under">Lay under the voice</button><button data-a="clear">Remove from voice</button><button data-a="export">Export sound</button><span class="tag" data-note>Pick a sound.</span></div></div>`;
      const el = t.content.firstElementChild;
      box.append(el);
      let ctx = null, source = null, buffer = null, name = '';
      const q = (s) => el.querySelector(s), val = (k) => Number(q(`[data-k="${k}"]`).value), note = (x) => { q('[data-note]').textContent = x; };
      const stop = () => { try { source?.stop(); } catch {} source = null; q('[data-lamp="fx"]').classList.remove('on'); };
      const make = async (pick) => {
        stop(); name = pick;
        el.querySelectorAll('[data-pad]').forEach((b) => b.classList.toggle('go', b.dataset.pad === name));
        note(`Making ${name.toLowerCase()}…`);
        buffer = await render(name, { seconds: val('seconds'), amount: val('amount') / 100, pitch: val('pitch') / 100 });
        ctx ||= new AudioContext(); await ctx.resume();
        source = ctx.createBufferSource(); source.buffer = buffer; source.connect(ctx.destination);
        const mine = source; mine.onended = () => { if (source === mine) stop(); };
        mine.start(); q('[data-lamp="fx"]').classList.add('on'); note(`${name}, ${val('seconds')} seconds`);
      };
      el.addEventListener('input', (e) => { const k = e.target.dataset.k; if (!k) return; q(`[data-v="${k}"]`).textContent = e.target.value; if (k === 'under' && window.HollaFX.under) window.HollaFX.under.gain = val('under') / 100; });
      el.addEventListener('change', (e) => { if (e.target.dataset.k && e.target.dataset.k !== 'under' && name) make(name).catch((x) => note(x.message)); });
      el.addEventListener('click', async (e) => {
        const b = e.target.closest('button'); if (!b) return;
        try {
          if (b.dataset.pad) await make(b.dataset.pad);
          else if (b.dataset.a === 'stop') stop();
          else if (b.dataset.a === 'under') { if (!buffer) return note('Make a sound first.'); window.HollaFX.under = { buffer, name, gain: val('under') / 100 }; note(`${name} now plays and exports under the voice.`); }
          else if (b.dataset.a === 'clear') { window.HollaFX.under = null; note('Nothing under the voice.'); }
          else if (b.dataset.a === 'export') {
            if (!buffer) return note('Make a sound first.');
            const a = document.createElement('a'); a.href = URL.createObjectURL(window.HollaDesk.wav(buffer)); a.download = `${name.replace(/\s+/g, '-')}.wav`; a.textContent = `Download ${a.download}`; a.style.color = '#f0cf7a'; q('[data-note]').replaceChildren(a);
          }
        } catch (x) { note(x.message); }
      });
    },
  };
})();
