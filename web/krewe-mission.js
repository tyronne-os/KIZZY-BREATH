/* The mission box on the Krewe page: give Kizzy a goal, watch her order the Krewe, confirm or refuse, stop. */
(() => {
  const $ = (s) => document.querySelector(s);
  let run = null;
  const line = (text, cls = '') => { const d = Object.assign(document.createElement('div'), { className: `mline ${cls}`, textContent: text }); $('#mlog').append(d); $('#mlog').scrollTop = 1e6; return d; };
  const post = (url, body, signal) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal });
  const idle = () => { run = null; $('#mgo').disabled = false; $('#mstop').disabled = true; };
  function show(e) {
    if (e.type === 'order') line(`${e.n}. Kizzy → ${e.member}: ${e.order}`, 'order');
    if (e.type === 'report') line(`${e.member} ${e.ok ? 'reports' : 'could not'}: ${e.text}`, e.ok ? '' : 'bad');
    if (e.type === 'note') line(e.text, 'quiet');
    if (e.type === 'step') line(`screen: ${e.say || `${e.action} ${e.target}`}`, 'quiet');
    if (e.type === 'answer') line(`${e.ok ? 'Done' : 'Stopped'}: ${e.text}`, e.ok ? 'good' : 'bad');
    if (e.type === 'error') line(e.message || e.text, 'bad');
    if (e.type === 'approve') {
      const row = line(`Needs your OK to ${e.what}`, 'ask');
      for (const [label, ok] of [['Confirm', true], ['No', false]]) {
        const b = Object.assign(document.createElement('button'), { textContent: label });
        b.onclick = () => { post('/api/computer/approve', { id: e.id, ok }); row.querySelectorAll('button').forEach((x) => { x.disabled = true; }); };
        row.append(' ', b);
      }
      row.scrollIntoView({ block: 'nearest' });
    }
  }
  $('#mgo').onclick = async () => {
    const goal = $('#mgoal').value.trim();
    if (!goal || run) return;
    run = new AbortController(); $('#mgo').disabled = true; $('#mstop').disabled = false; $('#mlog').replaceChildren();
    try {
      const r = await post('/api/mission', { goal }, run.signal);
      const reader = r.body.getReader(), dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { value, done } = await reader.read();
        buf += dec.decode(value || new Uint8Array(), { stream: !done });
        const lines = buf.split('\n'); buf = lines.pop();
        for (const l of lines.filter(Boolean)) show(JSON.parse(l));
        if (done) break;
      }
    } catch (e) { line(e.name === 'AbortError' ? 'You stopped it.' : e.message, 'bad'); }
    idle();
  };
  $('#mstop').onclick = () => run?.abort();
  idle();
})();
