/* Invoices overlay: real usage per project and session, priced only by rates TJ confirms. */
'use strict';
(() => {
  const money = (n) => `$${n.toFixed(2)}`;
  const fmt = (u = {}) => {
    const out = [];
    if (u.shots) out.push(`${u.shots} shot${u.shots === 1 ? '' : 's'}`);
    if (u.images) out.push(`${u.images} picture${u.images === 1 ? '' : 's'}`);
    if (u.minutes) out.push(u.minutes >= 90 ? `${(u.minutes / 60).toFixed(2)} h` : `${u.minutes.toFixed(1)} min`);
    if (u.calls) out.push(`${u.calls} call${u.calls === 1 ? '' : 's'}`);
    if (u.tokens) out.push(`${Math.round(u.tokens).toLocaleString()} tokens`);
    if (u.gpuSeconds) out.push(`${Math.round(u.gpuSeconds)} GPU s`);
    return out.join(' · ') || '—';
  };

  function rateEditor(g, units) {
    const r = g.rate || { status: 'unset' };
    const status = el('select', { ariaLabel: `Rate for ${g.service}` },
      ...[['unset', 'Not set'], ['trial', 'Free trial'], ['confirmed', 'Confirmed rate']].map(([v, t]) => el('option', { value: v, textContent: t, selected: r.status === v })));
    const price = el('input', { type: 'number', min: '0', step: 'any', placeholder: 'price', value: r.price ?? '', ariaLabel: 'Price in dollars' });
    const unit = el('select', { ariaLabel: 'Per' }, ...units.map((u) => el('option', { value: u, textContent: `per ${u}`, selected: r.unit === u })));
    const save = el('button', { textContent: 'Save', type: 'button' });
    const sync = () => { const c = status.value === 'confirmed'; price.hidden = unit.hidden = !c; };
    status.onchange = () => { sync(); if (status.value !== 'confirmed') save.click(); };
    save.onclick = guard('#note', async () => {
      await api('/api/usage/rate', 'POST', { service: g.service, status: status.value, price: price.value, unit: unit.value });
      await draw();
    });
    sync();
    return el('div', { className: 'rate' }, status, price, unit, save);
  }

  async function draw() {
    const q = new URLSearchParams({ project: $('#invProject').value, period: $('#invPeriod').value });
    const d = await api(`/api/usage?${q}`);
    const tot = (big, small) => el('div', { className: 'tot' }, el('b', { textContent: big }), el('span', { textContent: small }));
    $('#invTotals').replaceChildren(
      tot(money(d.total), 'from your confirmed rates'),
      tot(String(d.unpriced), d.unpriced === 1 ? 'entry with no confirmed rate' : 'entries with no confirmed rate'),
      tot(String(d.items.length), d.period === 'session' ? 'entries this session' : 'entries in this period'),
    );
    $('#invRows').replaceChildren(...(d.services.length ? d.services.map((g) => el('tr', {},
      el('td', { textContent: g.service }), el('td', { textContent: g.provider }),
      el('td', { className: 'num', textContent: `${fmt(g.units)} · ${g.count}×` }),
      el('td', {}, rateEditor(g, d.units)),
      el('td', { className: 'num' }, g.rate?.status === 'trial' ? 'free trial'
        : g.rate?.status === 'confirmed' ? `${money(g.cost)}${g.unpriced ? ` (+${g.unpriced} not in that unit)` : ''}`
        : el('span', { className: 'unrated', textContent: 'no confirmed rate' })),
    )) : [el('tr', {}, el('td', { colSpan: 5, className: 'unrated', textContent: 'No usage recorded for this choice yet.' }))]));
    $('#invItems').replaceChildren(...d.items.map((x) => el('tr', {},
      el('td', { className: 'num', textContent: new Date(x.at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) }),
      el('td', { textContent: x.service }), el('td', { textContent: x.what }), el('td', { className: 'num', textContent: fmt(x.units) }))));
  }

  async function open() {
    const sel = $('#invProject');
    if (sel.options.length <= 1) for (const p of S.projects) sel.append(el('option', { value: p.id, textContent: p.name }));
    sel.value = S.projectId === 'default' ? '' : S.projectId;
    $('#inv').hidden = false;
    $('#invClose').focus();
    await draw().catch((e) => { $('#invRows').replaceChildren(el('tr', {}, el('td', { colSpan: 5, textContent: e.message }))); });
  }
  const close = () => { $('#inv').hidden = true; $('#invBtn').focus(); };
  $('#invBtn').onclick = open;
  $('#invClose').onclick = close;
  $('#inv').addEventListener('click', (e) => { if (e.target.id === 'inv') close(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#inv').hidden) close(); });
  for (const id of ['#invProject', '#invPeriod']) $(id).onchange = guard('#note', draw);
  window.openInvoices = open;
})();
