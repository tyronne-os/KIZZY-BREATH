#!/usr/bin/env node
/* Kizzy Lead from a terminal:  node tools/lead.mjs "carry on"   (needs Kizzy running on 8099) */
const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  console.log('Usage: node tools/lead.mjs [task]\n  --help, -h    Show this help and exit\n  (no task)     Default task is "carry on"\n\nNeeds Kizzy running on http://127.0.0.1:8099 (start with ./start.sh)');
  process.exit(0);
}
const task = args.join(' ').trim() || 'carry on';
const r = await fetch('http://127.0.0.1:8099/api/lead', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ task }) })
  .catch(() => { console.error('Kizzy is not running. Start her with ./start.sh'); process.exit(1); });
if (!r.ok) { console.error((await r.json().catch(() => ({}))).error || `Kizzy answered ${r.status}`); process.exit(1); }
let buf = '';
for await (const chunk of r.body.pipeThrough(new TextDecoderStream())) {
  buf += chunk;
  const lines = buf.split('\n');
  buf = lines.pop();
  for (const line of lines.filter(Boolean)) {
    const e = JSON.parse(line);
    if (e.type === 'brain') console.log(`brain: ${e.model}`);
    if (e.type === 'step') console.log(`${e.step}. ${e.tool}  ${e.detail}`);
    if (e.type === 'result' && !e.ok) console.log(`   ${e.text.split('\n')[0]}`);
    if (e.type === 'answer') console.log(`\n${e.text}\nChanged: ${e.changed.join(', ') || 'nothing'}`);
    if (e.type === 'error') console.log(`\nStopped: ${e.text}`);
  }
}
