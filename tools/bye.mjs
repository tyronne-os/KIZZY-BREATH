// Destroy every rented GPU of ours straight from the terminal, even if Kizzy is not running: node tools/bye.mjs
import { byeAll } from '../server/bye.mjs';

const r = await byeAll();
console.log(r.say);
for (const p of r.problems) console.log(p);
process.exit(r.ok ? 0 : 1);
