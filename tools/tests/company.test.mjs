// The company node: recalled whole by name or role, only on our own machines; open leaves join her own-server mind.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { inner, ensureTrees, TREES } from '../../server/neocortex.mjs';
import { layers, publicSelf } from '../../server/mind.mjs';

const check = (n, ok) => { console.log(ok ? 'PASS' : 'FAIL', n); if (!ok) process.exitCode = 1; };
const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'co-')), 'n.json');
const d = ensureTrees({ sections: {} });
d.trees.company.leaves = [
  { id: 'a', text: 'I am the CEO of Example Media.', privacy: 'open', weight: 5 },
  { id: 'b', text: '[Pat Rivers · Compliance Director]\nRole: checks the releases before anything is published.', privacy: 'asked' },
  { id: 'c', text: '[Pat Rivers · Compliance Director]\nSecond page about the same person.', privacy: 'asked' },
  { id: 'e', text: '[Lee Stone · Adult Director]\nRole: plans the shoot.', privacy: 'asked' },
];
fs.writeFileSync(file, JSON.stringify(d));
check('the node exists', TREES.some((t) => t.key === 'company'));
check('a name brings the whole leaf on our own machine', inner(file, 'what would Pat say?', { record: false, own: true }).includes('checks the releases'));
check('a role does too', inner(file, 'ask compliance about this', { record: false, own: true }).includes('checks the releases'));
const both = inner(file, 'Lee and compliance, plan it', { record: false, own: true });
check('two people named, both answer', both.includes('plans the shoot') && both.includes('checks the releases'));
check('never for a hosted model', !inner(file, 'what would Pat say about compliance?', { record: false }).includes('checks the releases'));
check('unrelated talk brings nothing', !inner(file, 'how was your day', { record: false, own: true }).includes('releases'));
check('who she is at the company is in her own-server mind', layers(file).some((l) => l.text.includes('CEO of Example Media')));
check('and not in what a hosted model is told', !publicSelf(file).includes('Example Media'));
