// TJ talker bridge: adds who she is and her voice, queues typed words until ready, dials only the tunnel.
import { WebSocketServer, WebSocket } from 'ws';
import { talkBridge } from '../../server/tjtalk.mjs';

let failed = 0;
const check = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) failed++; };
const seen = [];
const gpu = new WebSocketServer({ port: 0, path: '/live' });
gpu.on('connection', (ws) => ws.on('message', (m) => {
  const o = JSON.parse(m.toString()); seen.push(o);
  if (o.type === 'start') setTimeout(() => ws.send(JSON.stringify({ type: 'ready' })), 100);
  if (o.type === 'text') { ws.send(JSON.stringify({ type: 'audio', text: 'hello there' })); ws.send(Buffer.from('RIFFwav'), { binary: true }); ws.send(JSON.stringify({ type: 'turn_end' })); }
}));
await new Promise((ok) => gpu.on('listening', ok));
const heard = [];
const app = new WebSocketServer({ port: 0 });
app.on('connection', (c) => talkBridge(c, { url: `ws://127.0.0.1:${gpu.address().port}/live`, buildStart: () => ({ system: 'SHE-IS', history: [] }), voiceRef: async () => ({ ref: 'QUJD' }), heard: (t) => heard.push(t) }));
await new Promise((ok) => app.on('listening', ok));
const run = (port, msgs) => new Promise((ok) => {
  const ws = new WebSocket(`ws://127.0.0.1:${port}`); const got = [];
  ws.on('open', () => msgs.forEach((m) => ws.send(JSON.stringify(m))));
  ws.on('message', (m, bin) => { got.push(bin ? 'audio-bytes' : JSON.parse(m.toString())); if (!bin && ['turn_end', 'error'].includes(got.at(-1).type)) { ws.close(); ok(got); } });
  setTimeout(() => ok(got), 4000);
});
const got = await run(app.address().port, [{ type: 'start' }, { type: 'text', text: 'hi you', images: ['aW1n'] }]);
check('she is told who she is and given her voice first', seen[0]?.type === 'start' && seen[0].system === 'SHE-IS' && seen[0].ref === 'QUJD' && seen[0].typing === true);
check('typed words and the picture follow once she is ready', seen[1]?.type === 'text' && seen[1].text === 'hi you' && seen[1].images[0] === 'aW1n' && heard[0] === 'hi you');
check('words and audio come back to the page', got.some((x) => x.type === 'audio') && got.includes('audio-bytes') && got.at(-1).type === 'turn_end');
const bad = new WebSocketServer({ port: 0 });
bad.on('connection', (c) => talkBridge(c, { url: 'wss://example.com/live', buildStart: () => ({}), voiceRef: async () => null }));
await new Promise((ok) => bad.on('listening', ok));
const r = await run(bad.address().port, [{ type: 'start' }]);
check('any address but the tunnel is refused', r[0]?.type === 'error');
for (const s of [gpu, app, bad]) s.close();
process.exit(failed ? 1 : 0);
