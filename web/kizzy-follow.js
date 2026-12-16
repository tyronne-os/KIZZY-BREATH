/* Kizzy follows TJ to every page: one small panel with the same conversation as the main page, so a refresh or a page
   change loses nothing. She is told which page TJ is on, and in TJ mode can look at the picture or video on screen.
   TJ mode talks to her own server; Task mode talks to Kizzy Lead, and only the page's name goes with it. */
(() => {
  if (window !== window.top || document.getElementById('kzCpu') || window.kizzyFollow) return;
  window.kizzyFollow = true;
  const $ = (s) => box.querySelector(s);
  const json = { 'content-type': 'application/json' };
  const api = async (url, method = 'GET', data) => (await fetch(url, { method, headers: json, body: data ? JSON.stringify(data) : undefined })).json();
  const S = { mode: 'task', chat: null, messages: [], server: null, busy: false, speak: localStorage.getItem('kzfSpeak') !== '0', open: (localStorage.getItem(`kzfOpen:${location.pathname}`) ?? (document.body.dataset.kzFolded ? '0' : '1')) !== '0' };

  const css = document.createElement('style');
  css.textContent = `
#kzf{position:fixed;right:16px;bottom:16px;z-index:99999;font:13px/1.4 system-ui;color:#eee}
#kzf .face{width:64px;height:64px;border-radius:50%;object-fit:cover;border:2px solid #d9a94a;cursor:pointer;display:block;margin-left:auto;box-shadow:0 6px 20px #0008}
#kzf .panel{width:min(360px,calc(100vw - 32px));background:#17121f;border:1px solid #4a3a66;border-radius:14px;box-shadow:0 12px 40px #000a;margin-bottom:8px;display:flex;flex-direction:column;overflow:hidden}
#kzf .head{display:flex;align-items:center;gap:8px;padding:8px 10px;border-bottom:1px solid #342a47}
#kzf .dot{width:11px;height:11px;border-radius:50%;background:#e0453a;box-shadow:0 0 8px currentColor;flex:none}
#kzf .state{flex:1;font-size:11px;opacity:.9}
#kzf button{background:#2a2138;color:#eee;border:1px solid #4a3a66;border-radius:8px;padding:5px 9px;cursor:pointer;font-size:12px}
#kzf .log{height:260px;overflow:auto;padding:10px;display:flex;flex-direction:column;gap:8px}
#kzf .m{padding:7px 10px;border-radius:10px;white-space:pre-wrap;word-wrap:break-word;max-width:90%}
#kzf .user{align-self:flex-end;background:#3a2d52}
#kzf .assistant{align-self:flex-start;background:#221b2f}
#kzf .foot{display:flex;gap:6px;padding:8px;border-top:1px solid #342a47}
#kzf textarea{flex:1;resize:none;background:#100c17;color:#eee;border:1px solid #4a3a66;border-radius:8px;padding:6px 8px;font:inherit}
#kzf .panel{position:relative}
#kzf .rz{position:absolute;z-index:6;touch-action:none}
#kzf .rz-l{left:0;top:0;bottom:0;width:8px;cursor:ew-resize}
#kzf .rz-t{left:0;right:0;top:0;height:8px;cursor:ns-resize}
#kzf .rz-c{left:0;top:0;width:16px;height:16px;cursor:nwse-resize}
#kzf .rz:hover{background:rgba(217,169,74,.18)}
html.kz-shot #kzf .log{visibility:hidden}`;
  document.head.append(css);
  const box = document.createElement('div');
  box.id = 'kzf';
  box.innerHTML = `<div class="panel"><div class="head"><span class="dot"></span><span class="state"></span><button data-a="mode"></button><button data-a="bebe"></button></div>
<div class="log"></div><div class="foot"><textarea rows="2" placeholder="Talk to Kizzy about this page (Enter sends)"></textarea>
<div style="display:flex;flex-direction:column;gap:4px"><button data-a="look" title="TJ mode: she looks at the picture or video on screen">Show her</button><button data-a="voice"></button></div></div></div>
<img class="face" alt="Kizzy">`;
  document.body.append(box);

  /* Resizable panel: drag the left edge for width, top edge for height, corner for both. Size persists. */
  (() => {
    const panel = box.querySelector('.panel');
    const log = box.querySelector('.log');
    if (!panel || !log) return;
    const mk = (cls, title) => { const d = document.createElement('div'); d.className = 'rz ' + cls; d.title = title; panel.append(d); return d; };
    const rzL = mk('rz-l', 'Drag to resize width');
    const rzT = mk('rz-t', 'Drag to resize height');
    const rzC = mk('rz-c', 'Drag to resize');
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const SW = Number(localStorage.getItem('kzfW')) || 0;
    const SH = Number(localStorage.getItem('kzfH')) || 0;
    if (SW > 220) panel.style.width = Math.min(SW, Math.max(240, window.innerWidth - 32)) + 'px';
    if (SH > 120) log.style.height = SH + 'px';
    const start = (e, kind) => {
      e.preventDefault();
      e.stopPropagation();
      const sw = panel.getBoundingClientRect().width, sh = log.getBoundingClientRect().height;
      const sx = e.clientX, sy = e.clientY;
      try { e.target.setPointerCapture(e.pointerId); } catch {}
      const move = (ev) => {
        if (kind !== 'h') panel.style.width = clamp(sw + (sx - ev.clientX), 240, Math.min(760, window.innerWidth - 32)) + 'px';
        if (kind !== 'w') log.style.height = clamp(sh + (sy - ev.clientY), 120, Math.max(160, window.innerHeight - 160)) + 'px';
      };
      const up = () => {
        localStorage.setItem('kzfW', String(Math.round(panel.getBoundingClientRect().width)));
        localStorage.setItem('kzfH', String(Math.round(log.getBoundingClientRect().height)));
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    };
    rzL.addEventListener('pointerdown', (e) => start(e, 'w'));
    rzT.addEventListener('pointerdown', (e) => start(e, 'h'));
    rzC.addEventListener('pointerdown', (e) => start(e, 'b'));
  })();

  function draw() {
    $('.panel').style.display = S.open ? '' : 'none';
    $('.face').src = S.mode === 'tj' ? '/assets/kizzy-tj.jpg' : '/assets/kizzy-task-face-tight.jpg';
    const st = S.server, tj = S.mode === 'tj';
    const colour = !tj ? '#37d35c' : st?.ready && !st.warming ? '#37d35c' : st?.up ? '#ffb020' : '#e0453a';
    $('.dot').style.background = colour; $('.dot').style.color = colour;
    const cost = st?.up ? ` · $${(Math.ceil(Math.max(Date.now() - st.startedAt, 1) / 3600000) * st.hourly).toFixed(2)}` : '';
    $('.state').textContent = tj ? `TJ MODE · ${st?.ready ? (st.warming ? 'injecting Who Am I' : `mind ${st.mind?.layer}/${st.mind?.of}`) : st?.up ? st.phase : 'off'}${cost}` : `TASK MODE · on${st?.up ? ` · her server still billing${cost}` : ''}`;
    $('[data-a="mode"]').textContent = tj ? 'Task' : 'TJ';
    $('[data-a="bebe"]').textContent = st?.up ? 'Bye Bebe' : 'Hi Bebe';
    $('[data-a="voice"]').textContent = S.speak ? '🔊' : '🔇';
    $('[data-a="look"]').disabled = !tj;
  }
  function drawLog() {
    const log = $('.log');
    log.replaceChildren(...S.messages.slice(-30).filter((m) => (S.mode === 'tj' ? true : m.lane === 'task')).map((m) => {
      const d = document.createElement('div'); d.className = `m ${m.role}`; d.textContent = m.content; return d;
    }));
    log.scrollTop = log.scrollHeight;
  }

  async function refresh() {
    try {
      const [r, t] = await Promise.all([api('/api/rhythm'), api('/api/tj-cpu')]);
      const changed = r.mode !== S.mode;
      S.mode = r.mode === 'tj' ? 'tj' : 'task'; S.server = t;
      draw(); if (changed) drawLog();
    } catch {}
  }
  async function load() {
    try {
      let list = (await api('/api/chats')).chats || [];
      if (!list.length) list = [(await api('/api/chats', 'POST', { title: 'With Kizzy' })).chat];
      S.chat = list[0].id;
      S.messages = (await api(`/api/chats/${S.chat}`)).chat.messages || [];
    } catch {}
    drawLog();
  }
  const save = () => api(`/api/chats/${S.chat}`, 'PUT', { messages: S.messages.filter((m) => m.content) }).catch(() => {});

  async function setMode(mode) {
    await api('/api/rhythm/mode', 'POST', { mode });
    await api('/api/experts', 'POST', { expert: mode });
    await refresh(); drawLog();
  }
  async function bebe(start) {
    if (start) { await setMode('tj'); await api('/api/tj-cpu', 'POST', { action: 'start', confirm: true, hours: 2 }); }
    else {
      const d = await (await fetch('/api/bye', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).json(); // every rented server
      await setMode('task');
      if (!d.ok) throw new Error(d.say || 'not confirmed: check console.vultr.com');
    }
    await refresh();
  }

  let chain = Promise.resolve();
  function say(text) {
    const piece = String(text || '').replace(/[*_`#>]/g, ' ').trim();
    if (!S.speak || !piece) return;
    const audio = fetch('/api/voice/tts', { method: 'POST', headers: json, body: JSON.stringify({ text: piece.slice(0, 600), lane: S.mode === 'task' ? 'task' : '' }) }).then((r) => (r.ok ? r.blob() : null)).catch(() => null);
    chain = chain.then(async () => {
      const blob = await audio; if (!blob) return;
      const a = new Audio(URL.createObjectURL(blob));
      await new Promise((ok) => { a.onended = ok; a.onerror = ok; a.play().catch(ok); });
      URL.revokeObjectURL(a.src);
    });
  }

  const pageText = () => [...document.body.children].filter((n) => n !== box && n.tagName !== 'SCRIPT').map((n) => n.innerText || '').join('\n').replace(/\n{2,}/g, '\n').slice(0, 1500);
  function frame() {
    const shown = (n) => n.getBoundingClientRect().width * n.getBoundingClientRect().height;
    const best = [...document.querySelectorAll('video, img')].filter((n) => !box.contains(n) && shown(n) > 20000).sort((a, b) => shown(b) - shown(a))[0];
    if (!best) return null;
    const w = best.videoWidth || best.naturalWidth, h = best.videoHeight || best.naturalHeight;
    if (!w || !h) return null;
    const c = document.createElement('canvas'); const k = Math.min(1, 896 / Math.max(w, h));
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext('2d').drawImage(best, 0, 0, c.width, c.height);
    try { return c.toDataURL('image/jpeg', 0.85); } catch { return null; }
  }

  async function send(words, picture) {
    if (S.busy || !words) return;
    const t = words.toLowerCase().replace(/[.!?,]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (/^(hi|hey|hello) (bebe|baby)$/.test(t) && !S.server?.up) return bebe(true);
    if (/^(bye )?bye (bebe|baby|babe|bibi)$/.test(t)) return bebe(false);
    await load();
    const lane = S.mode;
    S.messages.push({ role: 'user', content: words, lane });
    const reply = { role: 'assistant', content: '', lane };
    S.messages.push(reply); drawLog();
    if (lane === 'tj' && !S.server?.ready) {
      reply.content = S.server?.up ? `I'm still getting ready (${S.server.phase}). Wait for the green light.` : 'My server is off. Press Hi Bebe first.';
      drawLog(); return save();
    }
    S.busy = true;
    const history = S.messages.slice(0, -1).filter((m) => (lane === 'task' ? m.lane === 'task' : true) && m.content).slice(-12).map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));
    const about = `TJ is on the page "${document.title}" (${location.pathname}).${lane === 'tj' ? `\nWhat the page shows:\n${pageText()}` : ''}`;
    const files = [{ name: 'where-tj-is.txt', type: 'text/plain', isText: true, data: about, size: about.length }];
    if (picture) files.push({ name: 'on-screen.jpg', type: 'image/jpeg', isText: false, data: picture, size: picture.length });
    let spoken = 0;
    try {
      const sse = lane === 'tj';
      const payload = sse ? { expert: 'tj', messages: history, files }
        : { expert: 'task', messages: history.map((m, i) => (i === history.length - 1 ? { ...m, content: `${m.content}\n(${about})` } : m)) };
      const r = await fetch(sse ? '/api/chat' : '/api/agent', { method: 'POST', headers: json, body: JSON.stringify(payload) });
      const reader = r.body.getReader(), dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const parts = buf.split(sse ? '\n\n' : '\n'); buf = parts.pop();
        for (const p of parts) {
          let o; try { o = JSON.parse(p.replace(/^data:\s*/, '')); } catch { continue; }
          if (o.type === 'delta' && o.text) {
            reply.content += o.text; drawLog();
            const done2 = reply.content.slice(spoken).match(/^[\s\S]*[.!?…]["')\]]*(?=\s)/)?.[0];
            if (done2 && done2.trim().length > 12) { spoken += done2.length; say(done2); }
          }
          if (o.type === 'error') reply.content += `\n⚠ ${o.message}`;
        }
      }
    } catch (e) { reply.content += `\n⚠ ${e.message}`; }
    say(reply.content.slice(spoken));
    S.busy = false; drawLog(); save();
  }

  const input = () => box.querySelector('textarea');
  const take = () => { const v = input().value.trim(); input().value = ''; return v; };
  box.addEventListener('click', async (e) => {
    if (e.target.classList.contains('face')) { S.open = !S.open; localStorage.setItem(`kzfOpen:${location.pathname}`, S.open ? '1' : '0'); draw(); drawLog(); return; }
    const a = e.target.closest('button')?.dataset.a;
    if (a === 'mode') await setMode(S.mode === 'tj' ? 'task' : 'tj');
    if (a === 'bebe') await bebe(!S.server?.up).catch((x) => { $('.state').textContent = x.message; });
    if (a === 'voice') { S.speak = !S.speak; localStorage.setItem('kzfSpeak', S.speak ? '1' : '0'); draw(); }
    if (a === 'look') { const p = frame(); if (!p) { $('.state').textContent = 'No picture or video on screen'; return; } send(take() || 'Look at this with me. What do you see?', p); }
  });
  box.addEventListener('keydown', (e) => { if (e.target.tagName === 'TEXTAREA' && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(take()); } e.stopPropagation(); });

  draw(); load().then(refresh);
  setInterval(refresh, 5000);
})();
