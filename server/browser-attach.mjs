import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const PORT = 8099;
const HOST = '127.0.0.1';

const routes = {
  '/api/browser/attach': async (req, res, body) => {
    res.writeHead(200, {'content-type':'application/json'});
    res.end(JSON.stringify({status:'attached', url: body?.url || 'unknown', note:'CDP attachment stub'}));
  },
  '/api/browser/act': async (req, res, body) => {
    res.writeHead(200, {'content-type':'application/json'});
    res.end(JSON.stringify({status:'action_queued', action: body?.action || null}));
  }
};

const server = http.createServer(async (req, res) => {
  if (req.method === 'POST' && routes[req.url]) {
    let data = '';
    req.on('data', chunk => data += chunk);
    req.on('end', async () => {
      let body = {};
      try { body = JSON.parse(data); } catch {}
      await routes[req.url](req, res, body);
    });
    return;
  }
  res.writeHead(404); res.end('not found');
});

server.listen(PORT, HOST, () => console.log('Browser attach stub listening'));
