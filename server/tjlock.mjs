/* TJ mode runs only on our own machines. Every route that answers in TJ mode takes its model from here: Ollama on
   this computer, or on our own CPU server through its SSH tunnel (the TJ CPU test), whatever the page or the
   settings ask for. Both are 127.0.0.1 addresses; no hosted model is ever used. */
export const TJ_MODEL = 'phi-4-mini-heretic';
export const TJ_PORTS = [11434, 18434]; // this computer, our CPU server's tunnel
export const TJ_SERVER_MODEL = 'kizzy-gemma'; // what the CPU server runs (server/vultr-live.mjs)
export function tjCfg(tunnelUrl) {
  const own = tunnelUrl === 'http://127.0.0.1:18434'; // anything else falls back to this computer
  return { baseUrl: `http://127.0.0.1:${own ? 18434 : 11434}/v1`, apiKey: '', model: own ? TJ_SERVER_MODEL : TJ_MODEL, provider: 'local', tj: true };
}

/* Rewrites a chat request in place when it is (or defaults to) TJ mode. Returns true if it locked it. */
export function lockTJ(b, currentExpert) {
  if (!b || (b.expert || currentExpert) !== 'tj') return false;
  b.expert = 'tj';
  b.model = `local/${TJ_MODEL}`;
  delete b.cfg;
  return true;
}
