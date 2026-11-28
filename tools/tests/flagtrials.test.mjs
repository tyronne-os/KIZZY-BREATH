// Flagship trial log: live price lookup faked, no jobs started.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { flagTrials } from '../../server/flagtrials.mjs';
const check = (n, ok) => { console.log(ok ? 'PASS' : 'FAIL', n); if (!ok) process.exitCode = 1; };
const T = flagTrials({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'ft-')), fetchImpl: async () => ({ ok: true, json: async () => [{ name: 'l4x1', unitCostUSD: 0.013333, unitLabel: 'minute' }] }) });
check('price comes from the list', (await T.prices()).l4x1 === 0.8);
check('empty report says so', /No Flagship trial/.test(T.report().say));
T.add({ flavor: 'l4x1', hourly: 0.8, ok: false, minutes: 3, cost: 0, error: 'out of memory' });
check('a failure is shown, not hidden', /out of memory/.test(T.report().say));
T.add({ flavor: 'l4x1', hourly: 0.8, ok: true, minutes: 12, cost: 0.16 });
T.rate(8);
const r = T.report();
check('cost per clip and best card', r.best?.flavor === 'l4x1' && r.best.costPerClip === 0.16 && r.best.look === 8);
