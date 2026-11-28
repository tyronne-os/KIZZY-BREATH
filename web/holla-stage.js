/* HOLLA's stage and mic booth. The stage shows lips only (no face) that move with whoever is speaking, over dancing
   EQ lights; it listens to the sound desk and to the microphone. The booth records at the end of the line. */
(() => {
  /* Female lips for a range of complexions: [name, lip, deeper lip, shine]. Men's can be added later. */
  const LIPS = [
    ['Porcelain', '#d9788a', '#a94a5f', '#ffd5dc'], ['Fair rose', '#c95f72', '#933b50', '#f7c0c8'], ['Peach', '#d46a55', '#9c4336', '#ffc9b8'],
    ['Olive', '#b4584f', '#7f342f', '#e9ada1'], ['Honey', '#a9523f', '#74301f', '#e2a186'], ['Caramel', '#97433a', '#632522', '#d58f7d'],
    ['Brown', '#7d342f', '#4f1c1b', '#c07a6e'], ['Mahogany', '#682a2c', '#401518', '#aa6263'], ['Deep plum', '#552232', '#33101c', '#9b5870'], ['Classic red', '#c0142c', '#7d0a1b', '#ff8a98'],
  ];

  const css = document.createElement('style');
  css.textContent = `
.stage{position:relative;border:1px solid #4a3a66;border-radius:14px;background:radial-gradient(ellipse at 50% 40%,#2a1830,#07050b 70%);overflow:hidden;margin-bottom:12px}
.stage canvas{display:block;width:100%;height:240px}
.stage svg{position:absolute;left:50%;top:44%;width:min(62%,340px);transform:translate(-50%,-50%);filter:drop-shadow(0 10px 22px #000a)}
.tones{display:flex;gap:6px;justify-content:center;padding:8px;flex-wrap:wrap}
.tones button{width:24px;height:24px;border-radius:50%;padding:0;border:2px solid #0000}
.tones button.on{border-color:#f0cf7a}
.booth .big{width:96px;height:96px;border-radius:50%;margin:8px auto;display:block;font-size:38px;background:radial-gradient(circle at 35% 30%,#6d3fb0,#231a33)}
.booth .big.on{background:radial-gradient(circle at 35% 30%,#ff5a4f,#7a1210);box-shadow:0 0 24px #ff3b30aa}
.take{border:1px solid #342a47;border-radius:10px;padding:8px;margin-top:8px}`;
  document.head.append(css);

  let stage = null, source = null, tone = Number(localStorage.getItem('hollaLips') ?? 5);

  /* open 0..1 (how loud), round 0..1 (low sounds make an "o", high ones a wide mouth) */
  function mouth(open, round) {
    const w = 150 - round * 34, h = 6 + open * 62, cx = 200, cy = 120, l = cx - w, r = cx + w;
    const top = cy - h * 0.42, low = cy + h * 0.58;
    return {
      inner: `M${l + 14},${cy} Q${cx},${top - 8} ${r - 14},${cy} Q${cx},${low + 6} ${l + 14},${cy}Z`,
      upper: `M${l},${cy} C${l + 50},${top - 34} ${cx - 42},${top - 52} ${cx},${top - 30} C${cx + 42},${top - 52} ${r - 50},${top - 34} ${r},${cy} Q${cx},${top + 10} ${l},${cy}Z`,
      lower: `M${l},${cy} Q${cx},${low - 8} ${r},${cy} C${r - 48},${low + 56} ${l + 48},${low + 56} ${l},${cy}Z`,
      shine: `M${cx - 46},${low + 20} Q${cx},${low + 36} ${cx + 46},${low + 20}`,
      teeth: `M${cx - w * 0.55},${top + 9} Q${cx},${top + 2} ${cx + w * 0.55},${top + 9} L${cx + w * 0.5},${top + 9 + open * 13} Q${cx},${top + 6 + open * 16} ${cx - w * 0.5},${top + 9 + open * 13}Z`,
    };
  }

  function paint() {
    const [, lip, deep, shine] = LIPS[tone] || LIPS[5];
    stage.querySelectorAll('[data-lip]').forEach((n) => { n.setAttribute('fill', n.dataset.lip === 'upper' ? deep : lip); });
    stage.querySelector('[data-shine]').setAttribute('stroke', shine);
    stage.querySelectorAll('.tones button').forEach((b, i) => b.classList.toggle('on', i === tone));
  }
  const shape = (open, round) => { const m = mouth(open, round); for (const k of Object.keys(m)) stage.querySelector(`[data-p="${k}"]`).setAttribute('d', m[k]); stage.querySelector('[data-p="teeth"]').style.opacity = open > 0.18 ? 0.9 : 0; };

  const Stage = {
    LIPS, mouth,
    mount(box) {
      const t = document.createElement('template');
      t.innerHTML = `<div class="stage"><canvas width="900" height="360" aria-label="Voice lights"></canvas>
<svg viewBox="0 0 400 240" role="img" aria-label="Speaking lips"><path data-p="inner" fill="#26050c"/><path data-p="teeth" fill="#f4ece8"/><path data-p="upper" data-lip="upper"/><path data-p="lower" data-lip="lower"/><path data-p="shine" data-shine fill="none" stroke-width="7" stroke-linecap="round" opacity=".55"/></svg>
<div class="tones">${LIPS.map(([n, c], i) => `<button title="${n}" aria-label="${n} lips" data-tone="${i}" style="background:${c}"></button>`).join('')}</div></div>`;
      stage = t.content.firstElementChild;
      box.replaceChildren(stage);
      stage.addEventListener('click', (e) => { const i = e.target.dataset.tone; if (i === undefined) return; tone = Number(i); localStorage.setItem('hollaLips', tone); paint(); });
      paint(); shape(0, 0.2);
      const g = stage.querySelector('canvas').getContext('2d');
      let open = 0, round = 0.2, peaks = [];
      const tick = () => {
        if (!stage.isConnected) return;
        const w = 900, h = 360, bars = 48;
        g.clearRect(0, 0, w, h);
        let level = 0, low = 0, high = 0, data = null;
        if (source) {
          data = new Uint8Array(source.frequencyBinCount); source.getByteFrequencyData(data);
          const wave = new Uint8Array(source.fftSize); source.getByteTimeDomainData(wave);
          for (const x of wave) level += ((x - 128) / 128) ** 2;
          level = Math.sqrt(level / wave.length);
          const rate = source.context.sampleRate, bin = (hz) => Math.min(data.length - 1, Math.floor((hz / (rate / 2)) * data.length));
          for (let i = bin(150); i < bin(900); i++) low += data[i];
          for (let i = bin(1800); i < bin(6000); i++) high += data[i];
          low /= Math.max(1, bin(900) - bin(150)); high /= Math.max(1, bin(6000) - bin(1800));
        }
        for (let i = 0; i < bars; i++) {
          const half = Math.abs(i - (bars - 1) / 2) / (bars / 2);
          let v = 0;
          if (data) { const rate = source.context.sampleRate, hz = 80 * (9000 / 80) ** half; v = data[Math.min(data.length - 1, Math.floor((hz / (rate / 2)) * data.length))] / 255; }
          peaks[i] = Math.max(v, (peaks[i] || 0) - 0.02);
          const x = (i / bars) * w + 3, bw = w / bars - 6, tall = v * (h - 30);
          const hue = (200 + (i / bars) * 280) % 360;
          for (let y = 0; y < h - 40; y += 11) { g.fillStyle = y < tall ? `hsl(${hue} 100% 55%)` : `hsl(${hue} 90% 50% / .06)`; g.fillRect(x, h - 10 - y, bw, 8); }
          if (v > 0.6 && Math.random() < 0.2) { const sy = h - tall - 20 - Math.random() * 40; g.fillStyle = '#fff'; g.fillRect(x + bw / 2 - 4, sy, 9, 1); g.fillRect(x + bw / 2, sy - 4, 1, 9); }
          g.fillStyle = '#f0cf7a'; if (peaks[i] > 0.02) g.fillRect(x, h - 14 - peaks[i] * (h - 30), bw, 3);
        }
        /* a ring of light around the lips */
        for (let i = 0; i < 120; i++) {
          const a = (i / 120) * Math.PI * 2, v = data ? data[2 + ((i < 60 ? i : 119 - i) * 3)] / 255 : 0.05;
          const r0 = 150, r1 = r0 + 6 + v * 62, cx = w / 2, cy = h * 0.44;
          g.strokeStyle = `hsl(${(i * 3 + 180) % 360} 100% 58% / ${data ? 0.9 : 0.18})`; g.lineWidth = 3;
          g.beginPath(); g.moveTo(cx + Math.cos(a) * r0 * 1.25, cy + Math.sin(a) * r0 * 0.78); g.lineTo(cx + Math.cos(a) * r1 * 1.25, cy + Math.sin(a) * r1 * 0.78); g.stroke();
        }
        const wantOpen = Math.min(1, Math.max(0, (level - 0.012) * 6.5));
        const wantRound = low + high ? Math.min(1, Math.max(0, (low - high) / (low + high) * 1.4)) : 0.2;
        open += (wantOpen - open) * (wantOpen > open ? 0.55 : 0.3);
        round += (wantRound - round) * 0.2;
        shape(open, round);
        requestAnimationFrame(tick);
      };
      tick();
    },
    /* The wide canvas across the top: it breathes when idle and follows whoever is speaking. */
    hero(box) {
      const cv = document.createElement('canvas'); cv.width = 1600; cv.height = 340; cv.setAttribute('aria-label', 'Voice wave'); box.replaceChildren(cv);
      const g = cv.getContext('2d'), N = 120, held = new Array(N).fill(0), sparks = Array.from({ length: 90 }, () => [Math.random() * 1600, Math.random() * 340, Math.random() * 6.28]);
      let t = 0;
      const draw = () => {
        if (!cv.isConnected) return;
        t += 0.03;
        const w = cv.width, h = cv.height, mid = h / 2;
        const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#0a0826'); sky.addColorStop(0.5, '#1c0710'); sky.addColorStop(1, '#0a0826');
        g.fillStyle = sky; g.fillRect(0, 0, w, h);
        for (const [x, y, p] of sparks) { g.fillStyle = `rgba(200,80,255,${0.25 + 0.25 * Math.sin(t * 2 + p)})`; g.fillRect(x, y, 3, 3); }
        let data = null;
        if (source) { data = new Uint8Array(source.frequencyBinCount); source.getByteFrequencyData(data); }
        for (let i = 0; i < N; i++) {
          const half = Math.abs(i - (N - 1) / 2) / (N / 2);
          const v = data ? data[Math.min(data.length - 1, 2 + Math.floor(half * half * data.length * 0.35 + (i % 5)))] / 255 : 0.07 + 0.05 * Math.sin(t + i * 0.35) * Math.sin(t * 0.7 + i * 0.11);
          held[i] = Math.max(v, held[i] - 0.012);
          const x = (i / N) * w + 2, bw = w / N - 5, tall = Math.max(3, v * (mid - 26));
          const core = g.createLinearGradient(0, mid - tall, 0, mid + tall);
          core.addColorStop(0, 'rgba(255,40,120,0)'); core.addColorStop(0.25, '#ff4a1c'); core.addColorStop(0.5, '#fff27a'); core.addColorStop(0.75, '#ff4a1c'); core.addColorStop(1, 'rgba(255,40,120,0)');
          g.fillStyle = core; g.shadowColor = '#ff8a1c'; g.shadowBlur = data ? 14 : 4; g.fillRect(x, mid - tall, bw, tall * 2); g.shadowBlur = 0;
          const tip = Math.max(8, held[i] * (mid - 18));
          g.fillStyle = '#d13cff'; g.fillRect(x, mid - tip - 12, bw, 9); g.fillStyle = 'rgba(209,60,255,.5)'; g.fillRect(x, mid + tip + 3, bw, 9);
        }
        requestAnimationFrame(draw);
      };
      draw();
    },
    /* Give it an analyser to follow, or nothing to rest. */
    listen(analyser) { source = analyser || null; },

    booth(box, { keep, toDesk }) {
      const t = document.createElement('template');
      t.innerHTML = `<div class="booth"><h2>MIC BOOTH</h2><button class="big" data-a="rec" aria-label="Record">🎙</button>
<div class="tag" data-note style="text-align:center">Tap the mic and speak.</div>
<label class="consent"><input type="checkbox" data-consent> <span>This is my voice, or I have this person’s permission to copy it and will only use it in ways they agreed to.</span></label>
<div data-takes></div></div>`;
      const el = t.content.firstElementChild;
      box.prepend(el);
      const q = (s) => el.querySelector(s), note = (x) => { q('[data-note]').textContent = x; };
      let rec = null, stream = null, ctx = null, started = 0, timer = 0, n = 0;
      const stop = () => { clearInterval(timer); if (rec?.state === 'recording') rec.stop(); stream?.getTracks().forEach((x) => x.stop()); Stage.listen(null); ctx?.close(); ctx = null; q('[data-a="rec"]').classList.remove('on'); };
      const start = async () => {
        try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); }
        catch (e) { return note(`Microphone not available: ${e.message}`); }
        ctx = new AudioContext(); const an = ctx.createAnalyser(); an.fftSize = 1024; ctx.createMediaStreamSource(stream).connect(an); Stage.listen(an);
        const chunks = [];
        rec = new MediaRecorder(stream);
        rec.ondataavailable = (e) => chunks.push(e.data);
        rec.onstop = () => {
          const blob = new Blob(chunks, { type: rec.mimeType }), seconds = Math.round((Date.now() - started) / 1000), url = URL.createObjectURL(blob);
          const take = document.createElement('div'); take.className = 'take';
          take.innerHTML = `<b>Take ${++n}</b> <span class="tag">${seconds} s</span><audio controls src="${url}"></audio><div class="row"><button data-t="desk">On the desk</button><button data-t="keep" class="go">Keep as voice</button></div>`;
          take.onclick = async (e) => {
            const a = e.target.dataset?.t; if (!a) return;
            if (a === 'desk') return toDesk(url);
            if (!q('[data-consent]').checked) return note('Tick the permission box first.');
            if (seconds < 6) return note('Record at least 6 seconds to make a voice.');
            const name = prompt('Name this voice'); if (!name) return;
            const data = await new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(f.result); f.readAsDataURL(blob); });
            try { note('Keeping…'); await keep({ name, data, seconds: Math.min(60, seconds) }); note(`${name} is in your voices.`); } catch (x) { note(x.message); }
          };
          q('[data-takes]').prepend(take); note('Listen, then keep it or put it on the desk.');
        };
        started = Date.now(); rec.start(); q('[data-a="rec"]').classList.add('on');
        timer = setInterval(() => { const s = Math.round((Date.now() - started) / 1000); note(`Recording ${s} s. Tap to stop.`); if (s >= 120) stop(); }, 500);
      };
      q('[data-a="rec"]').onclick = () => (rec?.state === 'recording' ? stop() : start());
    },
  };
  window.HollaStage = Stage;
})();
