/* Local relay to PersonaPlex: http://127.0.0.1:8098 -> this run's Kaggle voice tunnel.
   The browser talks to localhost (mic allowed, no key in any URL); the relay adds X-Storyville-Key
   on the way out and pipes WebSocket audio both ways with Nagle off. Loopback only. */
import http from 'node:http';
import https from 'node:https';
import * as gate from './storyville-key.mjs';

export function throatRelay({ voiceUrl, port = 8098 }) {
  const target = () => { try { const u = new URL(voiceUrl()); return u.protocol === 'https:' && gate.originOf(u.href) ? u : null; } catch { return null; } };
  const okHost = (h) => /^(127\.0\.0\.1|localhost)(:\d+)?$/i.test(String(h || ''));

  const outHeaders = (req, u) => {
    const h = { ...req.headers, host: u.host, [gate.HEADER.toLowerCase()]: gate.currentKey() };
    delete h.cookie; delete h.origin; delete h.referer;
    return h;
  };

  const server = http.createServer((req, res) => {
    const u = target();
    if (!okHost(req.headers.host)) { res.writeHead(403); return res.end('host not allowed'); }
    if (!u) { res.writeHead(503, { 'content-type': 'text/plain' }); return res.end('PersonaPlex is not running. Start Storyville with voice on, then reload.'); }
    const up = https.request({ host: u.hostname, port: 443, method: req.method, path: req.url, headers: outHeaders(req, u), timeout: 120000 }, (r) => {
      const h = { ...r.headers }; delete h['set-cookie'];
      res.writeHead(r.statusCode || 502, h);
      r.pipe(res);
    });
    up.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end('voice tunnel not answering'); });
    req.pipe(up);
  });

  server.on('upgrade', (req, sock, head) => {
    const u = target();
    if (!u || !okHost(req.headers.host)) return sock.destroy();
    sock.setNoDelay(true);
    const up = https.request({ host: u.hostname, port: 443, method: 'GET', path: req.url, headers: outHeaders(req, u) });
    up.on('upgrade', (r, upSock, upHead) => {
      upSock.setNoDelay(true);
      const lines = [`HTTP/1.1 ${r.statusCode} ${r.statusMessage}`];
      for (let i = 0; i < r.rawHeaders.length; i += 2) lines.push(`${r.rawHeaders[i]}: ${r.rawHeaders[i + 1]}`);
      sock.write(lines.join('\r\n') + '\r\n\r\n');
      if (upHead?.length) sock.write(upHead);
      if (head?.length) upSock.write(head);
      upSock.pipe(sock); sock.pipe(upSock);
      const end = () => { sock.destroy(); upSock.destroy(); };
      upSock.on('error', end); sock.on('error', end); upSock.on('close', end); sock.on('close', end);
    });
    up.on('response', (r) => { sock.end(`HTTP/1.1 ${r.statusCode} ${r.statusMessage}\r\n\r\n`); });
    up.on('error', () => sock.destroy());
    up.end();
  });

  server.on('error', () => {});
  server.listen(port, '127.0.0.1');
  return server;
}
