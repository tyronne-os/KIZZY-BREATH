// The manager only plans: unknown workers and junk are dropped. No network.
import { planTeam, parsePlan } from '../../server/team.mjs';
const check = (n, ok) => { console.log(ok ? 'PASS' : 'FAIL', n); if (!ok) process.exitCode = 1; };
const good = '<think>x</think>{"say":"ok","steps":[{"worker":"builder","task":"make a script"},{"worker":"rm","task":"delete"},{"worker":"screen","task":""}]}';
check('keeps only known workers with a task', parsePlan(good).steps.length === 1);
check('junk gives no plan', parsePlan('sure thing!') === null);
let asked = [];
const r = await planTeam('make a script', { complete: async (id) => { asked.push(id); if (id === 'huggingface') throw new Error('Hugging Face is not connected'); return good; } });
check('falls back when the small model is not connected', asked[0] === 'huggingface' && r.manager.includes('minimax'));
