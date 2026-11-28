// Hi Bebe and Bye Bebe must both exist, and every Bye must be the full one (2026-11-28: the header button once
// called a function that was never written, and the others each stopped only one server).
import fs from 'node:fs';
const web = (f) => fs.readFileSync(new URL(`../../web/${f}`, import.meta.url), 'utf8');
const check = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) process.exitCode = 1; };
const src = web('kizzy-agent.js');
for (const fn of ['cpuStart', 'cpuStop', 'cpuRefresh', 'holdMode']) check(`${fn} is written, not only called`, new RegExp(`function ${fn}\\(`).test(src));
for (const f of ['kizzy-agent.js', 'kizzy-follow.js', 'estate-bar.js', 'livevoice.js']) check(`${f}: Bye Bebe uses the one full stop`, web(f).includes("fetch('/api/bye', { method: 'POST'"));
check('the terminal Bye Bebe does too, with the app on or off', /\$APP\/api\/bye/.test(fs.readFileSync(new URL('../../bye-bebe.sh', import.meta.url), 'utf8')) && fs.readFileSync(new URL('../../bye-bebe.sh', import.meta.url), 'utf8').includes('tools/bye.mjs'));
for (const f of ['kizzy-agent.js', 'kizzy-follow.js']) check(`${f}: the words "bye bebe" work even when the screen thinks nothing is up`, !/bye && CPU\.st\?\.up|S\.server\?\.up\) return bebe\(false\)/.test(web(f)));
