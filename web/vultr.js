/* Vultr preflight panel. Every lamp comes from the server's live check, never from a timer. */
(() => {
  const open = document.getElementById('openVultr');
  if (!open) return;
  const COLOR = { good: '#35d07f', todo: '#ffb020', bad: '#ff453a', skip: '#6b6b6b' };
  const make = (tag, text, css) => { const n = document.createElement(tag); if (text) n.textContent = text; if (css) n.style.cssText = css; return n; };
  const dot = (state) => make('span', '', 'width:10px;height:10px;border-radius:50%;flex:0 0 10px;margin-top:4px;background:' + COLOR[state] + ';box-shadow:0 0 8px ' + COLOR[state]);

  const box = make('dialog', '', 'width:min(520px,92vw);padding:18px 20px;border-radius:14px;border:1px solid rgba(214,168,75,.45);background:#131019;color:#f4ece2');
  const title = make('h3', 'Storyville on Vultr · preflight', 'margin:0 0 10px');
  const gpu = make('select', '', 'padding:5px;margin-right:8px');
  const hours = make('select', '', 'padding:5px;margin-right:8px');
  for (const h of [1, 2, 4, 8]) hours.append(new Option(h + ' h', h));
  const again = make('button', 'Check', 'padding:5px 12px');
  const close = make('button', 'Close', 'padding:5px 12px;float:right');
  const list = make('div', '', 'margin:14px 0');
  const foot = make('p', '', 'font-size:12px;opacity:.75;margin:8px 0 0');
  box.append(title, gpu, hours, again, close, list, foot);
  document.body.append(box);

  function row(state, label, detail) {
    const r = make('div', '', 'display:flex;gap:10px;margin:8px 0');
    const text = make('div');
    text.append(make('b', label), make('div', detail, 'font-size:12px;opacity:.8'));
    r.append(dot(state), text);
    return r;
  }

  let asked = 0;
  async function run() {
    const turn = ++asked;
    list.replaceChildren(row('skip', 'Checking…', 'Reading your Vultr account.'));
    try {
      const q = new URLSearchParams({ plan: gpu.value, hours: hours.value });
      const d = await (await fetch('/api/vultr/preflight?' + q)).json();
      if (turn !== asked) return;
      if (!d.ok) throw new Error(d.error || 'check failed');
      if (!gpu.options.length) for (const [id, g] of Object.entries(d.gpus)) gpu.append(new Option(g.label + ' · $' + g.hourly + '/h', id));
      gpu.value = d.gpu;
      const bill = d.billing === null ? row('skip', 'BILLING', 'Unknown: could not read your servers. Check the Vultr console.')
        : d.billing.length ? row('bad', 'BILLING', d.billing.map((s) => s.label + ' (' + s.plan + ', ' + s.region + ')').join('; ') + '. Destroy it in the Vultr console to stop charges.')
          : row('good', 'BILLING', 'No servers, nothing billing.');
      list.replaceChildren(...d.lamps.map((l, i) => row(l.state, (i + 1) + '. ' + l.label, l.detail)), bill);
      foot.textContent = (d.ready ? 'All six checks pass. ' : 'Not ready yet. ') + 'Read-only: Start is not built, so nothing here can create a server.';
    } catch (e) {
      if (turn === asked) list.replaceChildren(row('bad', 'Preflight failed', String(e.message || e)));
    }
  }

  open.addEventListener('click', () => { box.showModal(); run(); });
  again.addEventListener('click', run);
  gpu.addEventListener('change', run);
  hours.addEventListener('change', run);
  close.addEventListener('click', () => box.close());
})();
