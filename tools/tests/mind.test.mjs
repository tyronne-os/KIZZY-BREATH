// Instant Injection: Who Am I first, layers only ever added, quiet gaps only, private things never injected.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { layers, compose, waker, publicSelf } from '../../server/mind.mjs';

let failed = 0;
const check = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) failed++; };
const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mind-')), 'n.json');
const leaf = (text, privacy) => ({ text, privacy });
const brain = { sections: { whoAmI: { professional: 'PRO-SELF', romantic: 'PRIVATE-ROMANCE', selfImage: 'IMAGE' }, e7: { masterBio: 'STORY' } },
  trees: { feelings: { leaves: [leaf('OPEN-FEELING', 'open'), leaf('HIDDEN-SECRET', 'secret'), leaf('SWITCHED-OFF', 'off'), leaf('ONLY-WHEN-ASKED', 'asked')] }, mission: { leaves: [leaf('THE-MISSION', 'open')] } } };
fs.writeFileSync(f, JSON.stringify(brain));
const all = layers(f, { own: 'CONSCIOUS' });
const whole = compose(all, all.length);
check('Who Am I is the first layer, on its own', all[0].name === 'Who Am I' && compose(all, 1).includes('IMAGE') && !compose(all, 1).includes('STORY'));
check('all of her arrives by the last layer', ['CONSCIOUS', 'STORY', 'OPEN-FEELING', 'THE-MISSION'].every((x) => whole.includes(x)));
check('secret, off and asked-only leaves are never injected', !/HIDDEN-SECRET|SWITCHED-OFF|ONLY-WHEN-ASKED/.test(whole));
check('each layer is added at the end, nothing moves', all.every((_, i) => i === 0 || compose(all, i + 1).startsWith(compose(all, i).split('\n\nAnswer as Kizzy')[0])));
check('Task mode gets only her professional self', publicSelf(f).includes('PRO-SELF') && !publicSelf(f).includes('PRIVATE-ROMANCE'));

let clock = 0, quiet = true; const read = [];
const w = waker({ build: () => layers(f, { own: 'CONSCIOUS' }), prime: async (s) => read.push(s), quiet: () => quiet, minutes: 15, now: () => clock });
await w.tick('server-1');
check('on connect she gets Who Am I at once', read.length === 1 && w.state().layer === 1);
await w.tick('server-1');
check('the next layer waits its turn', read.length === 1);
clock += 15 * 60000; quiet = false; await w.tick('server-1');
check('nothing is injected while TJ is talking', read.length === 1);
quiet = true;
for (let i = 0; i < 20; i++) { clock += 5 * 60000; await w.tick('server-1'); }
check('she ends up whole', w.state().layer === w.state().of && w.system() === whole);
brain.sections.e7.masterBio = 'STORY EDITED'; fs.writeFileSync(f, JSON.stringify(brain));
const before = read.length; await w.tick('server-1');
check('an edit to her brain is read again', read.length === before + 1 && read.at(-1).includes('STORY EDITED'));
await w.tick('server-2');
check('a new model starts again from Who Am I', w.state().layer === 1);
process.exit(failed ? 1 : 0);
