// The manager only plans: unknown workers and junk are dropped. No network.
import { planTeam, parsePlan } from '../../server/team.mjs';
const check = (n, ok) => { console.log(ok ? 'PASS' : 'FAIL', n); if (!ok) process.exitCode = 1; };
const good = '<think>x</think>{"say":"ok","steps":[{"worker":"builder","task":"make a script"},{"worker":"rm","task":"delete"},{"worker":"screen","task":""}]}';
check('keeps only known workers with a task', parsePlan(good).steps.length === 1);
check('junk gives no plan', parsePlan('sure thing!') === null);
let asked = [];
const r = await planTeam('make a script', { complete: async (id) => { asked.push(id); if (id === 'huggingface') throw new Error('Hugging Face is not connected'); return good; } });
check('falls back when the small model is not connected', asked[0] === 'huggingface' && r.manager.includes('minimax'));

// Krewe publishing: only a plain folder name leaves the box.
{
  const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path');
  const { claw } = await import('../../server/claw.mjs');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'kr-')); fs.writeFileSync(path.join(home, 'claw.sh'), '');
  const calls = [];
  const k = claw({ home, outDir: path.join(home, 'out'), pod: async (a) => { calls.push(a); fs.mkdirSync(a[2]); } });
  const no = async (n) => { try { await k.bring(n); return false; } catch { return true; } };
  const ok = (await k.bring('site')) === path.join(home, 'out', 'site') && await no('../x') && await no('a/b') && calls.length === 1;
  console.log((ok ? 'PASS' : 'FAIL') + ' Krewe publishing takes one plain folder name only');
  if (!ok) process.exitCode = 1;
}
