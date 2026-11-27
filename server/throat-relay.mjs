/* Local call relay: http://127.0.0.1:8098 -> the live voice server's throat, through the SSH tunnel.
   The browser talks to localhost (mic allowed, no key in any URL); the relay adds this session's key
   and pipes WebSocket audio both ways with Nagle off. Loopback only. */
import http from 'node:http';

export const HEADER = 'x-storyville-key';

export function throatRelay({ target, onActivity = () => {}, port = 8098 }) {
  const okHost = (h) => /^(127\.0\.0\.1|localhost)(:\d+)?$/i.test(String(h || ''));
  const outHeaders = (req, t) => {
    const h = { ...req.headers, host: new URL(t.url).host, [HEADER]: t.key };
    delete h.cookie; delete h.origin; delete h.referer;
    return h;
  };
  /* A page on another site must not be able to open a call through this relay. */
  const okOrigin = (o) => !o || /^http:\/\/(127\.0\.0\.1|localhost):8098$/i.test(o);

  const server = http.createServer((req, res) => {
    const t = target();
    if (!okHost(req.headers.host)) { res.writeHead(403); return res.end('host not allowed'); }
    if (!t) { res.writeHead(503, { 'content-type': 'text/plain' }); return res.end('Kizzy Live is not ready. Start it, wait for ready, then reload.'); }
    const u = new URL(t.url);
    const up = http.request({ host: u.hostname, port: u.port, method: req.method, path: req.url, headers: outHeaders(req, t), timeout: 120000 }, (r) => {
      const h = { ...r.headers }; delete h['set-cookie'];
      res.writeHead(r.statusCode || 502, h);
      r.pipe(res);
    });
    up.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end('the voice server is not answering'); });
    req.pipe(up);
  });

  server.on('upgrade', (req, sock, head) => {
    const t = target();
    if (!t || !okHost(req.headers.host) || !okOrigin(req.headers.origin)) return sock.destroy();
    sock.setNoDelay(true);
    const u = new URL(t.url);
    const up = http.request({ host: u.hostname, port: u.port, method: 'GET', path: req.url, headers: outHeaders(req, t) });
    up.on('upgrade', (r, upSock, upHead) => {
      upSock.setNoDelay(true);
      const lines = [`HTTP/1.1 ${r.statusCode} ${r.statusMessage}`];
      for (let i = 0; i < r.rawHeaders.length; i += 2) lines.push(`${r.rawHeaders[i]}: ${r.rawHeaders[i + 1]}`);
      sock.write(lines.join('\r\n') + '\r\n\r\n');
      if (upHead?.length) sock.write(upHead);
      if (head?.length) upSock.write(head);
      let last = 0;
      const alive = () => { const now = Date.now(); if (now - last > 20000) { last = now; onActivity(); } };
      upSock.on('data', alive);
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
