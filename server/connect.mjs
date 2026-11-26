/* GitHub and Hugging Face connections. No keys live in this project: GitHub goes through the
   `gh` login (system keyring) and Hugging Face through the `hf auth login` token file. */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
export const PROJECTS = path.join(os.homedir(), 'Projects');
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
const FULL = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/;

async function gh(args, opts = {}) {
  const env = { ...process.env, GH_PROMPT_DISABLED: '1' };
  delete env.GH_TOKEN; delete env.GITHUB_TOKEN; // a stale variable must not override the real login
  try { return (await run('gh', args, { env, timeout: 120000, maxBuffer: 8 * 1024 * 1024, ...opts })).stdout; }
  catch (e) {
    const msg = String(e.stderr || e.message).trim();
    if (/auth login|Bad credentials|401|invalid/i.test(msg)) throw new Error('GitHub is not signed in. In a terminal run:  gh auth login');
    throw new Error(msg.split('\n').slice(-2).join(' ').slice(0, 300));
  }
}

async function hf(url) {
  let token = '';
  try { token = fs.readFileSync(path.join(os.homedir(), '.cache/huggingface/token'), 'utf8').trim(); } catch {}
  if (!token) throw new Error('Hugging Face is not signed in. In a terminal run:  hf auth login');
  const r = await fetch(`https://huggingface.co${url}`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000) });
  if (r.status === 401) throw new Error('Hugging Face login expired. In a terminal run:  hf auth login');
  if (!r.ok) throw new Error(`Hugging Face answered ${r.status}`);
  return r.json();
}

export async function status() {
  const github = await gh(['api', 'user', '--jq', '.login']).then((u) => ({ ok: true, user: u.trim() }), (e) => ({ ok: false, error: e.message }));
  let hugging;
  try {
    const who = await hf('/api/whoami-v2');
    const spaces = await hf(`/api/spaces?author=${encodeURIComponent(who.name)}&limit=100&full=true`);
    const states = await Promise.all(spaces.map(async (s) => {
      const rt = await hf(`/api/spaces/${s.id}/runtime`).catch(() => ({}));
      return { id: s.id, private: !!s.private, stage: rt.stage || 'unknown', hardware: rt.hardware?.current || rt.hardware?.requested || '' };
    }));
    hugging = { ok: true, user: who.name, pro: !!who.isPro, spaces: states };
  } catch (e) { hugging = { ok: false, error: e.message }; }
  return { github, hf: hugging };
}

export async function repos() {
  const out = await gh(['repo', 'list', '--limit', '100', '--json', 'nameWithOwner,description,isPrivate,updatedAt']);
  return JSON.parse(out).map((r) => ({ ...r, local: fs.existsSync(path.join(PROJECTS, r.nameWithOwner.split('/')[1], '.git')) }));
}

/* Clone (or reuse) a repository under ~/Projects and return its folder. */
export async function open(full) {
  if (!FULL.test(String(full)) || full.includes('..')) throw new Error('not a repository name');
  const name = full.split('/')[1];
  if (!NAME.test(name)) throw new Error('not a repository name');
  const dir = path.join(PROJECTS, name);
  await fsp.mkdir(PROJECTS, { recursive: true });
  if (fs.existsSync(dir)) {
    const url = await run('git', ['-C', dir, 'remote', 'get-url', 'origin']).then((r) => r.stdout.trim(), () => '');
    if (!url.replace(/\.git$/, '').toLowerCase().endsWith(full.toLowerCase())) throw new Error(`${dir} already holds something else`);
    return { dir, cloned: false };
  }
  await gh(['repo', 'clone', full, dir]);
  return { dir, cloned: true };
}

/* New project: a folder with a README, committed, and pushed to a new repository (private unless asked). */
export async function create({ name, description = '', isPublic = false }) {
  if (!NAME.test(String(name))) throw new Error('use letters, numbers, dots, dashes or underscores');
  const dir = path.join(PROJECTS, name);
  if (fs.existsSync(dir)) throw new Error(`${dir} already exists`);
  const user = (await gh(['api', 'user', '--jq', '.login'])).trim();
  await fsp.mkdir(dir, { recursive: true });
  await fsp.writeFile(path.join(dir, 'README.md'), `# ${name}\n\n${String(description).slice(0, 500)}\n`);
  await fsp.writeFile(path.join(dir, '.gitignore'), '.env\n.env.*\nnode_modules/\n__pycache__/\n');
  const git = (...a) => run('git', ['-C', dir, ...a]);
  await git('init', '-q', '-b', 'main');
  await git('add', '-A');
  await git('commit', '-q', '-m', 'Start project');
  await gh(['auth', 'setup-git']);
  await gh(['repo', 'create', `${user}/${name}`, isPublic ? '--public' : '--private', '--source', dir, '--remote', 'origin', '--push', ...(description ? ['--description', String(description).slice(0, 300)] : [])]);
  return { dir, repo: `${user}/${name}` };
}

/* Open Anthropic's own Claude Code in a terminal, inside the selected project. Kizzy passes it nothing:
   no prompt, no memory, no persona, no chat history. Sign-in happens on Anthropic's page. */
export async function openClaude(workspace) {
  const bin = path.join(os.homedir(), '.local/bin/claude');
  if (!fs.existsSync(bin)) throw new Error('Claude Code is not installed');
  let dir = '';
  try { dir = fs.realpathSync(String(workspace)); } catch {}
  if (!dir.startsWith(fs.existsSync(PROJECTS) ? fs.realpathSync(PROJECTS) + path.sep : PROJECTS + path.sep)) {
    throw new Error('Pick or create a project with the GitHub button first. Claude only opens inside ~/Projects.');
  }
  /* A copy of Kizzy herself holds her private memory; never open Claude there. */
  if (fs.existsSync(path.join(dir, 'data', 'neocortex.json')) || fs.existsSync(path.join(dir, 'kizzy_voice'))) {
    throw new Error('That project contains Kizzy’s private memory, so Claude stays out of it. Pick another project.');
  }
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(ANTHROPIC|CLAUDE)/.test(k)));
  await new Promise((resolve, reject) => {
    const child = spawn('gnome-terminal', ['--working-directory', dir, '--title', 'Claude Code', '--', 'bash', '-lc', '"$HOME/.local/bin/claude"; exec bash'], { env, detached: true, stdio: 'ignore' });
    child.once('error', reject);
    child.once('spawn', () => { child.unref(); resolve(); });
  });
  return { dir };
}
