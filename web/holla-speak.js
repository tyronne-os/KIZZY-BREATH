/* HOLLA's playground: a chat where every send makes speech with Qwen3-TTS on our own GPU server. Two prompts:
   the voice (or how to say it) and the words. The menu picks VoiceDesign, Base or CustomVoice. */
(() => {
  const MODES = {
    design: ['VoiceDesign · invents a voice from a description', 'Describe the voice', 'A woman in her forties, low and unhurried, a New Orleans lilt', 'novel characters'],
    clone: ['Base · copies the selected kept voice', 'Which voice', 'Uses the voice picked at the top of the page', 'your own voice, or someone who said yes'],
    ready: ['CustomVoice · ready-made voices you direct', 'How to say it (emotion, pace)', 'slow, close, a little amused', 'quick narration'],
  };
  window.HollaSpeak = {
    mount(box, { selected, onResult, keep }) {
      const style = document.createElement('style');
      style.textContent = `.play-log{height:330px;overflow:auto;display:flex;flex-direction:column;gap:8px;padding:8px;border:1px solid #2c2240;border-radius:12px;background:#070510;margin:8px 0}
.bub{max-width:92%;padding:8px 11px;border-radius:12px;white-space:pre-wrap}.bub.me{align-self:flex-end;background:#3a2d52}.bub.made{align-self:flex-start;background:#1b1427;border:1px solid #4a3a66;width:92%}
.composer{border:1px solid #4a3a66;border-radius:14px;padding:8px;background:#120d1b}.composer textarea,.composer input,.composer select{border:0;background:#0b0816;margin-bottom:6px}`;
      document.head.append(style);
      const t = document.createElement('template');
      t.innerHTML = `<div><h2>PLAYGROUND · QWEN VOICE</h2>
<div class="row" style="align-items:center"><span class="tag" data-state style="flex:2"><span class="lamp" data-lamp="server"></span> checking…</span><button data-a="server">Start voice server</button></div>
<div class="play-log" data-log><div class="tag">Pick a way below, describe the voice, write the words, and send.</div></div>
<div class="composer">
<select data-k="way" aria-label="Qwen model">${Object.entries(MODES).map(([k, m]) => `<option value="${k}">${m[0]}</option>`).join('')}</select>
<select data-k="speaker" aria-label="Ready-made speaker"></select>
<input data-k="direct" aria-label="Voice or direction">
<textarea rows="3" data-k="text" aria-label="Words to speak" placeholder="Words to speak (up to 3000 characters). Ctrl+Enter sends."></textarea>
<div class="row" style="align-items:center"><span class="tag" data-use style="flex:3"></span><button data-a="say" class="go">Speak ▶</button></div></div></div>`;
      const el = t.content.firstElementChild;
      box.append(el);
      const q = (s) => el.querySelector(s), val = (k) => q(`[data-k="${k}"]`).value.trim(), log = q('[data-log]');
      const api = async (url, body) => { const r = await fetch(url, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : undefined); const d = await r.json(); if (!d.ok) throw new Error(d.error); return d; };
      let server = null, busy = false;
      const bubble = (cls, text) => { const b = document.createElement('div'); b.className = `bub ${cls}`; b.textContent = text; log.append(b); log.scrollTop = log.scrollHeight; return b; };
      const draw = () => {
        const way = val('way'), m = MODES[way];
        q('[data-k="direct"]').placeholder = m[2]; q('[data-k="direct"]').title = m[1]; q('[data-k="direct"]').disabled = way === 'clone';
        q('[data-k="speaker"]').style.display = way === 'ready' ? '' : 'none';
        q('[data-use]').textContent = `Use for: ${m[3]}`;
        q('[data-state]').innerHTML = `<span class="lamp${server?.ready ? ' on' : ''}"></span> `;
        q('[data-state]').append(server?.ready ? `Voice server on · $${server.spentUsd.toFixed(2)}` : server?.up ? `Starting: ${server.phase}` : server?.error ? server.error.slice(0, 120) : 'Voice server off');
        q('[data-a="server"]').textContent = server?.up ? 'Stop voice server' : 'Start voice server ($0.47/h)';
        q('[data-a="say"]').disabled = !server?.ready || busy;
      };
      const refresh = async () => { if (!el.isConnected) return; try { server = await api('/api/holla/server'); } catch {} draw(); setTimeout(refresh, 8000); };
      api('/api/holla/speakers').then((d) => { for (const s of d.speakers) q('[data-k="speaker"]').add(new Option(s.replace('_', ' '), s)); }).catch(() => {});
      const say = async () => {
        const way = val('way'), text = val('text'), direct = val('direct');
        if (!text || busy || !server?.ready) return;
        busy = true; draw();
        bubble('me', `${way === 'clone' ? `Copy: ${selected()?.name || 'no voice picked'}` : way === 'ready' ? `${val('speaker')}${direct ? `, ${direct}` : ''}` : direct}\n“${text}”`);
        const made = bubble('made', 'Making the speech…');
        try {
          const r = await fetch('/api/holla/say', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: way, text, instruct: way === 'clone' ? '' : direct, speaker: val('speaker'), voiceId: selected()?.id }) });
          if (!r.ok) throw new Error((await r.json()).error);
          const blob = await r.blob(), url = URL.createObjectURL(blob);
          made.textContent = '';
          const audio = Object.assign(document.createElement('audio'), { controls: true, src: url });
          const row = document.createElement('div'); row.className = 'row';
          const desk = Object.assign(document.createElement('button'), { textContent: 'To the mixing board' }); desk.onclick = () => onResult(url);
          row.append(desk);
          if (way !== 'clone') {
            const k = Object.assign(document.createElement('button'), { textContent: 'Keep this voice', className: 'go' });
            k.onclick = async () => { const name = prompt('Name this voice'); if (!name) return; const data = await new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(f.result); f.readAsDataURL(blob); });
              try { await keep({ name, data, vernacular: '', mind: way === 'design' ? `A designed voice: ${direct}` : '' }); k.textContent = 'Kept'; k.disabled = true; } catch (x) { k.textContent = x.message.slice(0, 40); } };
            row.append(k);
          }
          made.append(audio, row);
          /* Play it through the lips and lights. */
          try {
            const ac = new AudioContext(), src = ac.createMediaElementSource(audio), an = ac.createAnalyser(); an.fftSize = 1024; src.connect(an).connect(ac.destination);
            audio.onplay = () => { ac.resume(); window.HollaStage?.listen(an); }; audio.onpause = () => window.HollaStage?.listen(null); audio.onended = () => window.HollaStage?.listen(null);
            await audio.play();
          } catch {}
          q('[data-k="text"]').value = '';
        } catch (x) { made.textContent = x.message; }
        busy = false; draw(); log.scrollTop = log.scrollHeight;
      };
      el.addEventListener('change', draw);
      el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); say(); } });
      el.addEventListener('click', async (e) => {
        const a = e.target.closest('button')?.dataset.a;
        try {
          if (a === 'server') {
            if (server?.up) server = await api('/api/holla/server', { action: 'stop' });
            else if (confirm('Rent the A16 voice server at $0.47 an hour, 2 hours at most?')) server = await api('/api/holla/server', { action: 'start', confirm: true });
            draw();
          }
          if (a === 'say') await say();
        } catch (x) { bubble('made', x.message); }
      });
      draw(); refresh();
    },
  };
})();
