// Staff and operations memory in a temporary folder; no network.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { staff } from '../../server/staff.mjs';
import { manual, seedOperations, LAYERS } from '../../server/opsbrain.mjs';
import { ensureTrees, cleanLeaf } from '../../server/neocortex.mjs';

const root = path.resolve(import.meta.dirname, '../..');
const check = (n, ok) => { console.log(ok ? 'PASS' : 'FAIL', n); if (!ok) process.exitCode = 1; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'st-'));
check('finds the manual for a factory question', /Factory/.test(manual(root, 'how do I deploy the relay with the factory?')));
check('small talk gets no manual', manual(root, 'how was your day baby') === '');
const nc = path.join(dir, 'n.json'); fs.writeFileSync(nc, '{"sections":{}}');
check('operations node is filled once', seedOperations(nc, { ensureTrees, cleanLeaf }) === LAYERS.length && seedOperations(nc, { ensureTrees, cleanLeaf }) === 0);
let seen = '';
const s = staff({ dataDir: dir, root, complete: async (m) => { seen = m[0].content; return 'Destroy it.\nLESSON: destroy, never stop'; } });
s.create('Vera', 'manages Vultr costs');
const r = await s.ask('vera', 'the vultr server is idle, what now?');
check('answers and proposes a lesson', r.answer === 'Destroy it.' && r.proposed === 'destroy, never stop');
await s.ask('Vera', 'again');
check('an unapproved lesson changes nothing', !seen.includes('Lessons TJ approved'));
check('approval counts the lessons', s.approve() === 2);
await s.ask('Vera', 'and now?');
check('approved lessons are used', seen.includes('destroy, never stop'));
check('training example saved', fs.readFileSync(path.join(dir, 'training', 'staff.jsonl'), 'utf8').includes('manages Vultr costs'));
