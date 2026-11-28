/* Typed (later spoken) TJ conversation with our own talker server. The page talks to Kizzy; Kizzy adds who she is
   and her voice sample, and pipes everything through the SSH tunnel. Only 127.0.0.1 is ever dialled. */
import { WebSocket } from 'ws';

export function talkBridge(client, { url, buildStart, voiceRef, heard = () => {}, touch = () => {} }) {
  let upstream = null, ready = false;
  const waiting = [];
  const tell = (o) => { if (client.readyState === 1) client.send(JSON.stringify(o)); };
  const fail = (message) => { tell({ type: 'error', message }); client.close(); };
  client.on('message', async (data, isBinary) => {
    touch();
    if (isBinary) { if (ready) upstream.send(data); return; }
    let msg;
    try { msg = JSON.parse(data.toString()); } catch { return; }
    if (msg.type === 'start' && !upstream) {
      try {
        if (!/^ws:\/\/127\.0\.0\.1:\d+\/live$/.test(url || '')) throw new Error('her server is not connected');
        upstream = new WebSocket(url, { maxPayload: 20 * 1024 * 1024 });
        const voice = await voiceRef().catch(() => null);
        const { system, history } = buildStart(msg);
        upstream.on('open', () => upstream.send(JSON.stringify({ type: 'start', typing: true, system, history, ref: voice?.ref, temperature: voice?.temperature ?? 0.8 })));
        upstream.on('message', (m, bin) => {
          if (!bin) {
            try { const o = JSON.parse(m.toString()); if (o.type === 'ready') { ready = true; for (const w of waiting.splice(0)) upstream.send(w); } if (o.type === 'user') heard(o.text); } catch {}
          }
          touch();
          if (client.readyState === 1) client.send(m, { binary: bin });
        });
        upstream.on('close', () => client.close());
        upstream.on('error', (e) => fail(`her server link: ${e.message}`));
      } catch (e) { fail(String(e.message || e)); }
      return;
    }
    if (msg.type === 'text') {
      const words = String(msg.text || '').slice(0, 4000);
      const out = JSON.stringify({ type: 'text', text: words, images: (Array.isArray(msg.images) ? msg.images : []).slice(0, 2).map(String) });
      if (words) heard(words);
      if (ready) upstream.send(out); else waiting.push(out);
    }
  });
  client.on('close', () => upstream?.close());
  client.on('error', () => {});
}
