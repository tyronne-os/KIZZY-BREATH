/* The Krewe's only way out of the lab: GitHub, Hugging Face and NVIDIA over HTTPS, nothing else.
   It also carries Kizzy's orders in (127.0.0.1:18789 on the computer -> the Krewe). */
const http = require('node:http');
const net = require('node:net');
const ALLOW = ['github.com', 'githubusercontent.com', 'huggingface.co', 'hf.co', 'nvidia.com'];
const allowed = (host) => ALLOW.some((d) => host === d || host.endsWith('.' + d));
const join = (a, b) => { a.pipe(b); b.pipe(a); const end = () => { a.destroy(); b.destroy(); }; a.on('error', end); b.on('error', end); a.on('close', end); b.on('close', end); };

const proxy = http.createServer((req, res) => { res.writeHead(403); res.end('only HTTPS to GitHub, Hugging Face and NVIDIA\n'); });
proxy.on('connect', (req, sock, head) => {
  const [host, port] = String(req.url).toLowerCase().split(':');
  sock.on('error', () => {});
  if (port !== '443' || !allowed(host)) { console.log('blocked', req.url); return sock.end('HTTP/1.1 403 Forbidden\r\n\r\n'); }
  const up = net.connect(443, host, () => { sock.write('HTTP/1.1 200 Connection Established\r\n\r\n'); if (head.length) up.write(head); join(sock, up); });
  up.on('error', () => sock.destroy());
});
proxy.listen(3128, '0.0.0.0');
net.createServer((c) => { c.on('error', () => {}); const up = net.connect(18789, 'kizzy-claw', () => join(c, up)); up.on('error', () => c.destroy()); }).listen(18789, '0.0.0.0');
