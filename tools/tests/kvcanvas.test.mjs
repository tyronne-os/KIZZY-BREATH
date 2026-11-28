// Renders the canvas to HTML with React's server renderer: catches script errors and missing pieces without a browser.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const root = path.resolve(import.meta.dirname, '../..');
const check = (n, ok) => { console.log(ok ? 'PASS' : 'FAIL', n); if (!ok) process.exitCode = 1; };
let html = '';
vm.runInNewContext(fs.readFileSync(path.join(root, 'web', 'vanity-backend.js'), 'utf8'), {
  React, ReactDOM: { createRoot: () => ({ render: (el) => { html = renderToStaticMarkup(el); } }) },
  document: { getElementById: () => ({}) }, console,
});
for (const n of ['KIZZY VANITY', 'Text Encoder', 'Orchestrator', 'Kizzy Loft', 'JEV Inspector', 'Kizzy Château', 'Safety Gate', 'Post-Process', 'Kizzy Highclere', 'Render', 'START DIFFUSION PIPELINE', 'SESSION GALLERY']) check(`shows ${n}`, html.includes(n));
check('twelve links between nodes', (html.match(/stroke-width="1.5"/g) || []).length === 12);
for (const f of ['canvas.jpg', 'face.jpg', 'close.jpg', 'woman.png']) check(`asset ${f}`, fs.existsSync(path.join(root, 'web', 'assets', 'kv', f)));
