/* Kizzy Krewe observatory: what is running, what was deployed, and an audit trail of every action. Read only. */
'use strict';
(() => {
  const h = React.createElement;
  const { useState, useEffect } = React;
  const when = (t) => new Date(t).toLocaleString([], { dateStyle: 'short', timeStyle: 'medium' });
  const card = (title, state, tone, lines) => h('div', { className: 'card', key: title },
    h('div', { className: 'top' }, h('b', null, title), h('span', { className: `pill ${tone}` }, state)),
    lines.filter(Boolean).map((l, i) => h('div', { key: i, className: 'line' }, l)));

  function App() {
    const [d, setD] = useState(null);
    const [error, setError] = useState('');
    const [area, setArea] = useState('');
    useEffect(() => {
      const load = () => fetch('/api/krewe').then((r) => r.json()).then((x) => { setD(x); setError(''); }).catch((e) => setError(e.message));
      load();
      const t = setInterval(load, 5000);
      return () => clearInterval(t);
    }, []);
    const events = (d?.events || []).filter((e) => !area || e.area === area);
    const areas = [...new Set((d?.events || []).map((e) => e.area))];
    const gpu = (title, s) => card(title, s?.up ? (s.ready ? 'ready' : s.phase) : 'off', s?.up ? 'warm' : 'off',
      [s ? `${s.plan} · $${s.hourly} an hour` : '', s?.up ? `about $${Number(s.spentUsd).toFixed(2)} so far` : 'nothing billing', s?.error]);
    const failed = (d?.events || []).filter((e) => !e.ok).length;
    return h('main', null,
      h('header', null, h('h1', null, 'Kizzy ', h('em', null, 'Krewe'), ' · Observatory'), h('a', { href: '/tj-team.html' }, 'TJ’s Studio Krewe →'), h('a', { href: '/', target: '_top' }, '⌂ Home')),
      error ? h('div', { className: 'warn', role: 'alert' }, `Cannot reach Kizzy: ${error}`) : null,
      !d ? h('p', null, 'Loading…') : h(React.Fragment, null,
        h('div', { className: 'grid' },
          card('Krewe (sealed container)', d.krewe.up ? 'running' : 'stopped', d.krewe.up ? 'ok' : 'off', [d.krewe.keySaved ? 'model key saved' : 'no model key', 'REA and CLI-Anything installed; commands inside are still off', d.krewe.error]),
          card('Deployments (factory)', Array.isArray(d.servers) && d.servers.length ? `${d.servers.length} live` : 'none', Array.isArray(d.servers) && d.servers.length ? 'warm' : 'off',
            Array.isArray(d.servers) ? (d.servers.length ? d.servers.map((s) => `${s.name}: ${s.phase} ${s.ip} · $${s.monthly}/month`) : ['no servers deployed']) : [d.servers.error]),
          gpu('Voice GPU (Kizzy Live)', d.voice), gpu('Vanity GPU (SwarmUI)', d.vanity),
          card('Activity', `${d.events.length} recorded`, failed ? 'warm' : 'ok', [`${failed} did not succeed`, ...areas.slice(0, 5).map((a) => `${a}: ${d.events.filter((e) => e.area === a).length}`)])),
        h('section', null,
          h('div', { className: 'top' }, h('h2', null, 'Audit trail'),
            h('select', { value: area, onChange: (e) => setArea(e.target.value), 'aria-label': 'Filter by area' }, h('option', { value: '' }, 'Everything'), areas.map((a) => h('option', { key: a, value: a }, a))),
            h('button', { onClick: () => { const blob = new Blob([events.map((e) => JSON.stringify(e)).join('\n')], { type: 'application/x-ndjson' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `krewe-audit-${new Date().toISOString().slice(0, 10)}.jsonl`; a.click(); } }, 'Download')),
          h('table', null, h('thead', null, h('tr', null, ['When', 'Area', 'Action', 'Subject', 'Result'].map((x) => h('th', { key: x }, x)))),
            h('tbody', null, events.length ? events.map((e, i) => h('tr', { key: i }, h('td', null, when(e.at)), h('td', null, e.area), h('td', null, e.action), h('td', { className: 'subject' }, e.subject), h('td', { className: e.ok ? 'good' : 'bad' }, e.ok ? 'ok' : 'failed')))
              : h('tr', null, h('td', { colSpan: 5 }, 'Nothing recorded yet. Actions appear here from now on.')))))));
  }
  ReactDOM.createRoot(document.getElementById('root')).render(h(App));
})();
