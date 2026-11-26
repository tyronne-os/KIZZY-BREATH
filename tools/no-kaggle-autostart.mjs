// Used by hi-baby.sh: skip only the boot-time Kaggle auto-launch. Everything else runs as normal.
for (const k of ['setTimeout', 'setInterval']) {
  const real = globalThis[k];
  globalThis[k] = (fn, ...a) => (fn?.name === 'powerRelayTick' ? real(() => {}, 0) : real(fn, ...a));
}
