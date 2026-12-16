/* Kizzy Vanity backend canvas, built from the owner's design handoff (2000×1250 artboard).
   Same layout, colours and motion; the stage, timings, frames and scores come from the real pipeline. */
'use strict';
(() => {
  const h = React.createElement;
  const { useState, useEffect, useRef } = React;
  const A = '/assets/kv/';
  const N = 260, G = 50, BX = 50, BY = 290, RX = 1060, RS = 3 * N + 2 * G;
  const GOLD = 'linear-gradient(100deg,#7a5a12 0%,#f6d77a 18%,#fffbe6 32%,#d4a017 48%,#8a6410 62%,#f9e08f 78%,#fff6cf 88%,#b8860b 100%)';
  const CHROME = 'linear-gradient(100deg,#9a9aa3 0%,#f4f4f7 18%,#c3c3ca 38%,#fafafc 55%,#a8a8b0 78%,#e6e6ea 100%)';
  /* name, description, column, row, stage, frame, position, transform */
  const DEFS = [
    ['Text Encoder', 'Embedding & retrieval', 0, 0, 1, 'F', '50% 30%', 'scale(1.25) rotate(-3deg)'],
    ['Orchestrator', 'Handoff to the named model', 1, 0, 2, 'F', '50% 55%', 'scale(1.15) rotate(-1deg)'],
    ['Kizzy Loft', 'Lite distill 3B · free today', 2, 0, 4, 'F', '50% 45%', 'scale(1.05)'],
    ['JEV Inspector', 'Realness & quality check', 0, 1, 3, 'F', '60% 40%', 'scale(1.6) rotate(4deg)'],
    ['Ingestion', 'Text / image intake', 1, 1, 0],
    ['Kizzy Château', 'INT8 Pro next · Wan today', 2, 1, 4, 'C', '50% 22%', 'scale(1.8) rotate(-2deg)'],
    ['Safety Gate', 'Prompt screen', 0, 2, 1, 'F', '35% 45%', 'scale(1.4) rotate(2deg) scaleX(-1)'],
    ['Post-Process', 'Last frame & realness score', 1, 2, 5, 'C', '48% 30%', 'scale(1.15) rotate(-1deg) scaleX(-1)'],
    ['Kizzy Highclere', 'Pro distill · $2.75/h', 2, 2, 4, 'C', '50% 28%', 'scale(1.35) rotate(1.5deg)'],
  ];
  const RENDER = ['Render', 'Final generation', 0, 0, 6, 'C', '50% 30%', 'none'];
  const PAIRS = [['Ingestion', 'Text Encoder'], ['Safety Gate', 'Ingestion'], ['Text Encoder', 'Orchestrator'], ['Orchestrator', 'JEV Inspector'], ['JEV Inspector', 'Kizzy Loft'], ['JEV Inspector', 'Kizzy Château'], ['JEV Inspector', 'Kizzy Highclere'], ['Kizzy Loft', 'Render'], ['Kizzy Château', 'Render'], ['Kizzy Highclere', 'Render'], ['Kizzy Highclere', 'Post-Process'], ['Post-Process', 'Render']];
  const pos = Object.fromEntries([...DEFS.map((d) => [d[0], { x: BX + d[2] * (N + G), y: BY + d[3] * (N + G), w: N }]), ['Render', { x: RX, y: BY, w: RS }]]);
  const centre = (k) => [pos[k].x + pos[k].w / 2, pos[k].y + pos[k].w / 2];
  const time = (ms) => (ms == null ? '—' : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);

  function Edges({ status }) {
    const colors = ['#c9a5ff', '#a78bfa', '#e879f9', '#7dd3fc'];
    return h('svg', { width: 2000, height: 1250, style: { position: 'absolute', inset: 0, pointerEvents: 'none' } }, PAIRS.map(([a, b], i) => {
      const [x1, y1] = centre(a), [x2, y2] = centre(b);
      const k = a === 'Post-Process' && b === 'Render' ? 0.15 : a === 'Kizzy Highclere' && b === 'Post-Process' ? 0.15 : 0.08;
      const d = `M${x1} ${y1} Q${(x1 + x2) / 2 - (y2 - y1) * k} ${(y1 + y2) / 2 + (x2 - x1) * k} ${x2} ${y2}`;
      const c = a === 'Ingestion' || b === 'Ingestion' ? '#f6d77a' : colors[i % 4];
      const dur = `${2.4 + (i % 4) * 0.5}s`;
      return h('g', { key: i }, h('title', null, status),
        h('path', { d, fill: 'none', stroke: c, strokeOpacity: 0.25, strokeWidth: 7, style: { filter: 'blur(4px)' } }),
        h('path', { d, fill: 'none', stroke: c, strokeOpacity: 0.8, strokeWidth: 1.5 }),
        h('circle', { r: 3.5, fill: '#fff' }, h('animateMotion', { dur, repeatCount: 'indefinite', path: d })),
        h('circle', { r: 2.5, fill: c }, h('animateMotion', { dur, begin: '-1.3s', repeatCount: 'indefinite', path: d })));
    }));
  }

  function Node({ d, stage, info, big, onOpen, running, intake }) {
    const [name, desc, , , st, face, bgpos, tf] = d;
    const p = pos[name], isIn = name === 'Ingestion';
    const reached = stage >= st && !(info && info.running);
    const blur = stage < st ? 16 : info?.running ? 5 : 0;
    const video = info?.frameUrl;
    const stat = isIn ? (running ? 'LIVE' : 'CLICK') : info?.score ? `${info.score}/10 · ${time(info.ms)}` : time(info?.ms);
    const shadow = isIn ? 'inset 0 0 0 1px #fff3b0,0 0 50px rgba(255,200,70,.55),0 12px 28px rgba(0,0,0,.55)' : big ? 'inset 0 0 0 1px #fff,0 0 70px rgba(170,110,255,.5),0 20px 50px rgba(0,0,0,.6)' : 'inset 0 0 0 1px #fff,0 0 26px rgba(150,100,255,.3),0 12px 28px rgba(0,0,0,.55)';
    const media = { position: 'absolute', transition: 'filter 1s', filter: `blur(${blur}px) saturate(${stage < st ? 0.2 : 1}) brightness(${stage < st ? 0.55 : 1})` };
    return h('div', { style: { position: 'absolute', left: p.x, top: p.y, width: p.w, height: p.w, cursor: isIn ? 'pointer' : 'default' }, onClick: isIn ? onOpen : undefined, role: isIn ? 'button' : undefined, tabIndex: isIn ? 0 : undefined, onKeyDown: isIn ? (e) => { if (e.key === 'Enter') onOpen(); } : undefined, title: info?.say || desc },
      h('div', { className: isIn ? 'kvGoldAnim' : '', style: { boxSizing: 'border-box', width: '100%', height: '100%', padding: big ? 14 : 10, borderRadius: big ? 26 : 14, display: 'flex', flexDirection: 'column', background: isIn ? GOLD : CHROME, backgroundSize: isIn ? '220% 100%' : 'auto', border: `1px solid ${isIn ? '#fff3b0' : '#fff'}`, boxShadow: shadow } },
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 4px 6px', color: '#2a2a30' } },
          h('div', { style: { fontSize: big ? 26 : 16, fontWeight: 700, letterSpacing: '.02em', whiteSpace: 'nowrap' } }, name),
          h('div', { className: 'kvMono', style: { fontSize: 11, whiteSpace: 'nowrap' } }, stat)),
        h('div', { style: { position: 'relative', flex: 1, borderRadius: big ? 16 : 8, overflow: 'hidden', background: '#12061f', boxShadow: 'inset 0 0 0 1px rgba(0,0,0,.6)' } },
          isIn
            ? h('div', { style: { position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, background: 'radial-gradient(circle at 50% 40%,#3a2208,#0d0618 75%)' } },
              h('div', { style: { position: 'relative', width: 74, height: 74, display: 'flex', alignItems: 'center', justifyContent: 'center' } },
                h('div', { className: 'kvRing' }), h('div', { style: { fontSize: 54, fontWeight: 300, color: '#f6d77a', lineHeight: 1 } }, '+')),
              h('div', { className: 'kvMono', style: { fontSize: 12, letterSpacing: '.16em', color: '#f6d77a' } }, running ? 'RUNNING' : 'TEXT / IMAGE'))
            : [
              video
                ? h('video', { key: 'v', src: video, muted: true, loop: true, autoPlay: true, playsInline: true, controls: big, style: { ...media, inset: 0, width: '100%', height: '100%', objectFit: big ? 'contain' : 'cover' } })
                : intake
                  ? h('img', { key: 'i', src: intake, alt: '', style: { ...media, inset: 0, width: '100%', height: '100%', objectFit: big ? 'contain' : 'cover' } })
                  : h('div', { key: 'i', style: { position: 'absolute', inset: 0, background: 'transparent' } }), // clear until there is something real to show
              video || intake ? h('div', { key: 's', className: 'kvScan' }) : null,
              h('div', { key: 'b', className: 'kvMono', style: { position: 'absolute', left: 8, bottom: 18, fontSize: 11, color: '#eafff3', background: 'rgba(0,0,0,.6)', padding: '3px 8px', borderRadius: 99 } },
                info?.running ? 'RUNNING' : info ? '✓ DONE' : stage >= st ? 'IDLE' : 'QUEUED'),
              h('div', { key: 'p', style: { position: 'absolute', left: 8, right: 8, bottom: 8, height: 4, background: 'rgba(255,255,255,.25)', borderRadius: 9 } },
                h('div', { style: { height: '100%', width: info?.running ? '55%' : info && reached ? '100%' : 0, transition: 'width 1s', background: info && !info.running ? '#34d399' : '#c9a5ff', borderRadius: 9 } })),
            ]),
        h('div', { style: { fontSize: 12, color: '#3b3b44', padding: '6px 4px 0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, info?.say || desc)));
  }

  const SEQUENCE = ['Ingestion', 'Safety Gate', 'Text Encoder', 'Orchestrator', 'JEV Inspector', 'Render', 'Post-Process'];
  const secs = (ms) => (ms == null ? '' : `${(ms / 1000).toFixed(1)} s`);
  /* The estate picked in the studio (same page origin). */
  const estate = () => { try { return localStorage.getItem('kv.estate'); } catch { return null; } };

  /* The launch sequence: where the run is, how long each step took, what it is doing and what to learn from it. */
  function Progress({ info, running, elapsed, percent, log, learn, tab, setTab, focus }) {
    const rendering = ['Kizzy Loft', 'Kizzy Château', 'Kizzy Highclere'].map((n) => info[n]).find(Boolean);
    const stepInfo = (n) => (n === 'Render' ? rendering || info.Render : info[n]);
    const done = SEQUENCE.filter((n) => { const i = stepInfo(n); return i && !i.running; }).length;
    const pct = !Object.keys(info).length ? 0 : Math.round(((done + (rendering?.running ? (rendering.percent || 30) / 100 : 0)) / SEQUENCE.length) * 100);
    const current = focus || SEQUENCE.map((n) => (n === 'Render' ? ['Kizzy Loft', 'Kizzy Château', 'Kizzy Highclere'].find((m) => info[m]) || 'Render' : n)).filter((n) => info[n]).pop() || 'Ingestion';
    const stage = learn?.stages?.[current];
    const tabs = [['now', 'Launch sequence'], ['log', 'Live log'], ['learned', 'What we have learned']];
    return h('div', { className: 'kvPanel', style: { position: 'absolute', left: 840, top: 96, width: 1120, height: 180, zIndex: 7 } },
      h('div', { style: { display: 'flex', gap: 8, alignItems: 'center' } },
        tabs.map(([k, label]) => h('button', { key: k, className: `kvTab${tab === k ? ' on' : ''}`, onClick: () => setTab(k) }, label)),
        h('span', { className: 'kvMono', style: { marginLeft: 'auto', color: '#f6d77a', fontSize: 14 } }, running ? `${secs(elapsed)} · ${pct}%` : pct === 100 ? `complete in ${secs(elapsed)}` : 'ready')),
      h('div', { className: 'kvBar', role: 'progressbar', 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('i', { style: { width: `${pct}%` } })),
      tab === 'now' ? h(React.Fragment, null,
        h('div', { style: { display: 'flex', gap: 6 } }, SEQUENCE.map((n) => {
          const i = stepInfo(n), state = !i ? 'wait' : i.running ? 'run' : 'ok';
          return h('div', { key: n, className: `kvStep ${state}` }, h('b', null, `${state === 'ok' ? '✓' : state === 'run' ? '▶' : '○'} ${n}`), h('span', null, i ? (i.running ? (i.say || 'working').replace('Rendering · ', '') : secs(i.ms)) : 'waiting'));
        })),
        h('div', { className: 'kvExplain' },
          h('div', null, h('b', null, `${current}: `), stage?.what || ''),
          h('div', { style: { color: '#f6d77a' } }, stage?.learn ? `Learn: ${stage.learn}` : ''),
          info[current]?.say ? h('div', { className: 'kvMono', style: { color: '#a7f3d0' } }, info[current].say) : null))
        : tab === 'log' ? h('div', { className: 'kvScroll kvMono' }, log.length ? log.map((l, i) => h('div', { key: i }, `${secs(l.elapsed).padStart(8)}  ${l.node.padEnd(13)} ${l.say || ''}`)) : 'Start a run to see each step here.')
          : h('div', { className: 'kvScroll' }, !learn?.total ? 'No finished runs yet. Every run you make teaches this panel: timing per tier, realness, your best shots and the reviewer’s notes.' : [
            h('div', { key: 't', className: 'kvMono' }, Object.entries(learn.tiers).map(([t, s]) => `${t.toUpperCase()}: ${s.runs} runs, about ${s.renderSeconds} s, realness ${s.realness ?? '—'}`).join('   |   ')),
            ...learn.best.map((b, i) => h('div', { key: `b${i}` }, h('b', { style: { color: '#34d399' } }, `${b.score}/10 `), b.prompt)),
            ...learn.notes.filter((n) => n.note).map((n, i) => h('div', { key: `n${i}`, style: { color: '#b9a8dd' } }, `Reviewer (${n.score}/10): ${n.note}`)),
          ]));
  }

  function App() {
    const [scale, setScale] = useState(0.5);
    const [left, setLeft] = useState(0);
    const [open, setOpen] = useState(false);
    const [stage, setStage] = useState(6);
    const [info, setInfo] = useState({});
    const [running, setRunning] = useState(false);
    const [line, setLine] = useState('BACKEND · AWAITING INPUT');
    const [prompt, setPrompt] = useState('');
    const [image, setImage] = useState(null);
    const [file, setFile] = useState('');
    const [tier, setTier] = useState('');
    const [gallery, setGallery] = useState([]);
    const [picked, setPicked] = useState(null);
    const abort = useRef(null);
    const [log, setLog] = useState([]);
    const [elapsed, setElapsed] = useState(0);
    const [learn, setLearn] = useState(null);
    const [tab, setTab] = useState('now');
    const [focus, setFocus] = useState(null);
    const [outside, setOutside] = useState(null);
    const [consent, setConsent] = useState(false);
    const box = useRef(null);
    /* The front screen of the studio shows what the cluster is given and what it makes. */
    const front = (what) => { if (window.parent !== window) window.parent.postMessage({ ...{ kv: 'stage' }, ...what }, location.origin); };
    /* The front studio and this lab mirror each other: what is there appears here, and the other way round. */
    useEffect(() => {
      if (window.parent === window) return undefined;
      const hear = (ev) => {
        if (ev.origin !== location.origin || ev.source !== window.parent || ev.data?.kv !== 'mirror') return;
        const d = ev.data;
        setImage(/^data:image\//.test(d.image || '') ? d.image : null);
        setFile(d.image ? 'from the studio' : '');
        setPrompt(String(d.prompt || ''));
        setConsent(!!d.ok);
        if (/^\/api\/diffusion\/view\//.test(d.clip || '')) setInfo((o) => ({ ...o, Render: { say: 'From the studio', frameUrl: d.clip } }));
      };
      addEventListener('message', hear);
      front({ kv: 'ready' });
      return () => removeEventListener('message', hear);
    }, []);
    const take = (f) => {
      if (!f || !f.type.startsWith('image/')) return;
      const fr = new FileReader();
      fr.onload = () => { setImage(fr.result); setFile(f.name || 'pasted picture'); setInfo({}); setConsent(false); front({ image: fr.result }); };
      fr.readAsDataURL(f);
    };
    useEffect(() => {
      if (!open) return undefined;
      box.current?.focus();
      const paste = (e) => { const f = [...(e.clipboardData?.files || [])][0]; if (f) { e.preventDefault(); take(f); } };
      addEventListener('paste', paste);
      return () => removeEventListener('paste', paste);
    }, [open]);
    const embed = typeof location !== 'undefined' && /embed=1/.test(location.search);
    const teach = () => fetch('/api/kv/learn').then((r) => r.json()).then(setLearn).catch(() => {});
    useEffect(() => { teach(); }, []);
    /* Follow renders started in the studio or by voice, so the cluster never sits silent while work happens. */
    useEffect(() => {
      if (running) return undefined;
      const look = () => fetch('/api/kv/live').then((r) => r.json()).then((d) => {
        const job = (d.jobs || []).filter((j) => j.status === 'rendering').pop();
        setOutside((was) => {
          if (job) { setStage(4); setLine(`RENDERING FROM THE STUDIO · ${job.engine.toUpperCase()} · SHOT ${job.done} OF ${job.total}`); return job.id; }
          if (was) {
            const ended = (d.jobs || []).find((j) => j.id === was);
            setStage(6); setLine(ended?.status === 'done' ? 'BACKEND · STUDIO RENDER COMPLETE' : 'BACKEND · STUDIO RENDER STOPPED');
            if (ended?.file) setInfo((o) => ({ ...o, Render: { say: 'Rendered in the studio', frameUrl: `/api/diffusion/view/${ended.file}` } }));
          }
          return null;
        });
      }).catch(() => {});
      const t = setInterval(look, 5000);
      return () => clearInterval(t);
    }, [running]);
    useEffect(() => {
      if (!running) return undefined;
      const began = Date.now() - elapsed;
      const t = setInterval(() => setElapsed(Date.now() - began), 500);
      return () => clearInterval(t);
    }, [running]);
    /* Drag a finished clip onto the gold node: its last frame becomes the next starting picture. */
    function reseed(item) {
      const v = document.createElement('video');
      v.muted = true; v.preload = 'auto'; v.src = `/api/diffusion/view/${item.file}`;
      v.onloadedmetadata = () => { v.currentTime = Math.max(0, v.duration - 0.05); };
      v.onseeked = () => {
        const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
        c.getContext('2d').drawImage(v, 0, 0);
        setImage(c.toDataURL('image/jpeg', 0.94)); setFile(`last frame of ${item.file}`); setPrompt(item.prompt); setOpen(true);
      };
    }

    useEffect(() => {
      let raf;
      const fit = () => { const w = innerWidth, ht = innerHeight; if (!w || !ht) { raf = requestAnimationFrame(fit); return; } const k = Math.max(0.1, Math.min(w / 2000, ht / 1250)); setScale(k); setLeft(Math.max(0, (w - 2000 * k) / 2)); };
      fit(); addEventListener('resize', fit);
      const ro = new ResizeObserver(fit); ro.observe(document.documentElement);
      return () => { removeEventListener('resize', fit); ro.disconnect(); cancelAnimationFrame(raf); };
    }, []);
    const load = () => fetch('/api/kv/session').then((r) => r.json()).then((d) => setGallery(d.items || [])).catch(() => {});
    useEffect(() => { load(); }, []);
    useEffect(() => { const esc = (e) => { if (e.key === 'Escape') { setOpen(false); setPicked(null); } }; addEventListener('keydown', esc); return () => removeEventListener('keydown', esc); }, []);

    async function start() {
      if (running) return;
      if (!prompt.trim()) { setOpen(true); return; }
      if (image && !consent) { setOpen(true); setLine('BACKEND · TICK THE BOX UNDER THE PICTURE'); return; }
      const wantsTop = tier === 'top' || /(\[\s*((kizzy )?(highclere|blenheim)|top|flagship|kandinsky pro)\s*\]|(^|\n)\s*(use|model|engine|tier)\s*[:=]?\s+(the\s+)?((kizzy )?(highclere|blenheim)|top|flagship|kandinsky pro)\b)/i.test(prompt);
      const confirm = wantsTop; // it can only run on the server Hi Bebe already rented
      setOpen(false); setInfo({}); setLog([]); setElapsed(0); setFocus(null); setTab('now'); setStage(0); setRunning(true); setLine('BACKEND · PIPELINE RUNNING');
      abort.current = new AbortController();
      try {
        const r = await fetch('/api/kv/run', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt, image, tier: tier || { loft: 'floor', chateau: 'mid', highclere: 'top' }[estate()] || '', confirm, own: true, consent }), signal: abort.current.signal });
        if (!r.ok) throw new Error((await r.json()).error);
        const reader = r.body.getReader(), dec = new TextDecoder();
        let buf = '';
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          const parts = buf.split('\n'); buf = parts.pop();
          for (const part of parts.filter(Boolean)) {
            const ev = JSON.parse(part);
            if (ev.error) throw new Error(ev.error);
            setStage(ev.stage);
            setInfo((old) => ({ ...old, [ev.node]: ev }));
            if (ev.elapsed != null) setElapsed(ev.elapsed);
            if (!ev.heartbeat && ev.say) setLog((old) => [...old, { node: ev.node, say: ev.say, elapsed: ev.elapsed }]);
            if (ev.say) setLine(ev.say.toUpperCase().slice(0, 90));
            if (ev.stage === 6) { load(); teach(); if (ev.record?.file) front({ file: ev.record.file }); }
          }
        }
        setLine('BACKEND · RENDER COMPLETE');
      } catch (e) { setLine(`BACKEND · ${String(e.message).toUpperCase().slice(0, 100)}`); }
      setRunning(false);
    }
    const pick = (e) => { take(e.target.files[0]); e.target.value = ''; };
    const [ix, iy] = centre('Ingestion');

    return h('div', { style: { width: '100vw', height: '100vh', overflow: 'hidden', background: `#07030f url(${A}canvas.jpg) center/cover`, color: '#eee' } },
      h('div', { style: { position: 'relative', width: 2000, height: 1250, transformOrigin: '0 0', transform: `scale(${scale})`, marginLeft: left } },
        h('div', { style: { position: 'absolute', inset: 0, backgroundImage: 'radial-gradient(rgba(190,150,255,.18) 1px,transparent 1px)', backgroundSize: '32px 32px' } }),
        h('div', { style: { position: 'absolute', left: 32, top: 14, display: 'flex', alignItems: 'center', gap: 12, zIndex: 5 } },
          h('div', { className: 'kvK' }, 'K'),
          h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6 } },
            h('div', { className: 'kvName' }, 'KIZZY BACKEND'),
            h('div', { style: { height: 2, background: 'linear-gradient(90deg,#f6d77a,rgba(246,215,122,0))' } }),
            h('div', { className: 'kvMono', role: 'status', style: { display: 'flex', gap: 10, alignItems: 'center', fontSize: 13, color: '#d9c8ff', whiteSpace: 'nowrap' } }, line, h('div', { className: 'kvDot' }))),
          h('img', { src: `${A}woman.png`, alt: '', style: { height: 150, width: 'auto', marginLeft: -6, filter: 'drop-shadow(0 0 14px rgba(255,200,70,.35)) drop-shadow(0 8px 12px rgba(0,0,0,.6))' } })),
        h('div', { style: { position: 'absolute', right: 40, top: 30, display: 'flex', gap: 12, zIndex: 6 } },
          running ? h('button', { className: 'kvBtn', onClick: () => abort.current?.abort() }, 'Stop') : null,
          embed ? null : h('a', { className: 'kvBtn', href: '/studio.html' }, 'Studio'),
          embed ? null : h('a', { className: 'kvBtn', href: '/' }, '⌂ Home')),
        h(Progress, { info, running, elapsed, log, learn, tab, setTab, focus }),
        h(Edges, { status: line }),
        DEFS.map((d) => h('div', { key: d[0], onClick: d[0] === 'Ingestion' ? undefined : () => { setFocus(d[0]); setTab('now'); },
          onDragOver: d[0] === 'Ingestion' ? (e) => e.preventDefault() : undefined,
          onDrop: d[0] === 'Ingestion' ? (e) => { e.preventDefault(); const item = gallery.find((g) => g.file === e.dataTransfer.getData('text/plain')); if (item) reseed(item); } : undefined },
          h(Node, { d, stage, info: info[d[0]], running, intake: image, onOpen: () => setOpen(true) }))),
        h('div', { onClick: () => { setFocus('Render'); setTab('now'); } }, h(Node, { d: RENDER, stage, info: info.Render, big: true, running, intake: image })),
        h('div', { style: { position: 'absolute', left: 50, right: 60, bottom: 8, height: 66, display: 'flex', gap: 10, alignItems: 'center', overflowX: 'auto' } },
          h('div', { className: 'kvMono', style: { fontSize: 13, color: '#d9c8ff', whiteSpace: 'nowrap' } }, `SESSION GALLERY · ${gallery.length}`),
          gallery.map((g) => h('button', { key: g.file, className: 'kvThumb', title: `${g.prompt} (drag onto the gold node to continue it)`, onClick: () => setPicked(g), draggable: true, onDragStart: (e) => e.dataTransfer.setData('text/plain', g.file) },
            h('video', { src: `/api/diffusion/view/${g.file}#t=0.5`, muted: true, preload: 'metadata' }), g.score ? h('span', { className: 'kvMono' }, `${g.score}/10`) : null))),
        picked ? h('div', { className: 'kvVeil', onClick: () => setPicked(null) },
          h('div', { className: 'kvCard', onClick: (e) => e.stopPropagation() },
            h('video', { src: `/api/diffusion/view/${picked.file}`, controls: true, autoPlay: true, loop: true, style: { width: '100%', borderRadius: 12 } }),
            h('div', { className: 'kvMono', style: { fontSize: 15, color: '#d9c8ff' } }, `${picked.tier.toUpperCase()} · ${picked.engine} · ${picked.score ? `realness ${picked.score}/10` : 'not scored'} · ${picked.seconds} s`),
            h('div', null, picked.prompt),
            picked.note ? h('div', { style: { color: '#b9a8dd', fontSize: 14 } }, picked.note) : null)) : null,
        h('div', { style: { position: 'absolute', inset: 0, zIndex: 20, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(5,2,12,.78)', backdropFilter: 'blur(6px)', transition: 'clip-path .7s cubic-bezier(.2,.8,.2,1), visibility .7s', clipPath: `circle(${open ? 2200 : 0}px at ${ix}px ${iy}px)`, pointerEvents: open ? 'auto' : 'none', visibility: open ? 'visible' : 'hidden' } },
          h('div', { style: { width: 760, borderRadius: 26, padding: 14, background: 'linear-gradient(100deg,#8a6410,#f6d77a 20%,#fff6cf 38%,#d4a017 56%,#8a6410 74%,#f9e08f)', boxShadow: '0 0 90px rgba(255,200,70,.4),0 30px 80px rgba(0,0,0,.7)' } },
            h('div', { style: { borderRadius: 16, background: '#0d0618', padding: 28, display: 'flex', flexDirection: 'column', gap: 18 } },
              h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
                h('div', { style: { fontSize: 22, fontWeight: 700, color: '#f6d77a', letterSpacing: '.06em' } }, 'INGESTION · TEXT OR IMAGE'),
                h('button', { onClick: () => setOpen(false), 'aria-label': 'Close', style: { cursor: 'pointer', fontSize: 26, color: '#d9c8ff', background: 'none', border: 0 } }, '×')),
              h('textarea', { ref: box, placeholder: 'Paste your prompt (and a picture if you like), then press Enter. Shift+Enter for a new line.', value: prompt, onChange: (e) => { setPrompt(e.target.value); front({ prompt: e.target.value }); }, onKeyDown: (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); start(); } }, style: { height: 130, resize: 'none', borderRadius: 12, border: '1px solid rgba(246,215,122,.4)', background: '#160b2a', color: '#fff', padding: 14, font: "16px 'Geist',system-ui,sans-serif" } }),
              h('label', { style: { display: 'flex', alignItems: 'center', justifyContent: 'center', height: 110, borderRadius: 12, border: '1px dashed rgba(246,215,122,.6)', color: '#d9c8ff', cursor: 'pointer', fontSize: 15 } }, file ? `Image: ${file}` : 'Drop or choose an image (optional)', h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', onChange: pick, style: { display: 'none' } })),
              image ? h('label', { style: { color: '#d9c8ff', fontSize: 14, display: 'flex', gap: 10, alignItems: 'center' } },
                h('input', { type: 'checkbox', checked: consent, onChange: (e) => { setConsent(e.target.checked); front({ ok: e.target.checked }); } }), 'This picture is a synthetic character I made, or an adult who agreed to explicit use.') : null,
              h('div', { style: { color: '#b9a8dd', fontSize: 13 } }, 'Renders only on your own estate server: press Hi Bebe in the studio first.'),
              h('label', { style: { color: '#d9c8ff', fontSize: 14, display: 'flex', gap: 10, alignItems: 'center' } }, 'Tier',
                h('select', { value: tier, onChange: (e) => setTier(e.target.value), style: { background: '#160b2a', color: '#fff', borderRadius: 8, padding: '6px 10px' } },
                  h('option', { value: '' }, `My estate · ${{ chateau: 'Kizzy Château', highclere: 'Kizzy Highclere' }[estate()] || 'Kizzy Loft'}`), h('option', { value: 'floor' }, 'Kizzy Loft'), h('option', { value: 'mid' }, 'Kizzy Château'), h('option', { value: 'top' }, 'Kizzy Highclere'))),
              h('button', { onClick: start, style: { cursor: 'pointer', border: 0, padding: 16, borderRadius: 12, fontWeight: 700, fontSize: 17, letterSpacing: '.14em', color: '#2a1a02', background: 'linear-gradient(100deg,#b8860b,#f6d77a 30%,#fff6cf 50%,#d4a017 75%,#b8860b)' } }, 'START DIFFUSION PIPELINE'))))));
  }
  ReactDOM.createRoot(document.getElementById('root')).render(h(App));
})();
