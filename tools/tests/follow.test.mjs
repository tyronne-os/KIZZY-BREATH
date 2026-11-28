// Kizzy follows: every page carries her panel; Task mode never takes page contents or TJ talk with it.
import fs from 'node:fs';

let failed = 0;
const check = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) failed++; };
const web = new URL('../../web/', import.meta.url);
const pages = fs.readdirSync(web).filter((f) => f.endsWith('.html') && f !== 'index.html');
const missing = pages.filter((f) => !fs.readFileSync(new URL(f, web), 'utf8').includes('/kizzy-follow.js'));
check(`every other page has her panel (${pages.length})${missing.length ? ': missing ' + missing : ''}`, !missing.length);
const s = fs.readFileSync(new URL('kizzy-follow.js', web), 'utf8');
check('never doubled: not inside frames or on the main page', s.includes("window !== window.top || document.getElementById('kzCpu')"));
check('Task requests carry only task talk and the page name', s.includes("(lane === 'task' ? m.lane === 'task' : true)") && s.includes("${lane === 'tj' ? `\\nWhat the page shows:"));
check('TJ never loads the big model on the laptop', s.includes("if (lane === 'tj' && !S.server?.ready)"));
process.exit(failed ? 1 : 0);
