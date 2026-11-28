// Magpie voice: sentence pieces, joined audio, falls through on errors.
import { magpie, pieces, joinWav } from '../../server/magpie.mjs';

let failed = 0;
const check = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) failed++; };
const wav = (n) => { const b = Buffer.alloc(44 + n); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.write('data', 36); b.writeUInt32LE(n, 40); return b; };
const long = 'This is a sentence that runs on. '.repeat(30);
check('long replies go in short pieces', pieces(long).length > 1 && pieces(long).every((p) => p.length <= 350));
const j = joinWav([wav(10), wav(20)]);
check('pieces join into one WAV', j.length === 74 && j.readUInt32LE(40) === 30 && j.readUInt32LE(4) === 66);
const sent = [];
await magpie('Hi there.', { key: 'k', voice: 'bad voice', fetchImpl: async (u, o) => { sent.push(o.body.get('voice')); return { ok: true, arrayBuffer: async () => wav(4) }; } });
check('an unknown voice falls back to the default', sent[0] === 'Magpie-Multilingual.EN-US.Mia');
let threw = false;
try { await magpie('Hi.', { key: 'k', fetchImpl: async () => ({ ok: false, status: 503 }) }); } catch { threw = true; }
check('an error is raised so her own voice can take over', threw);
process.exit(failed ? 1 : 0);
