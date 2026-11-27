/* Stage layout: the preview stays out of the way until there is work.
   idle  = chat and voice share the window; preview hidden.
   work  = preview takes the centre; chat and voice shrink to their narrowest. */
'use strict';
(() => {
  const body = document.body;
  const q = (s) => document.querySelector(s);
  const actions = q('.center-actions');
  const head = q('.panehead.center-head');
  const workspace = q('#workspace');
  const chat = q('#chatpane');
  if (!actions || !head || !workspace || !chat) return;

  // While the preview is hidden, its controls (Storyville lights, BERYL button) live in a slim strip.
  const strip = document.createElement('div');
  strip.id = 'stageStrip';
  workspace.before(strip);

  const toggle = document.createElement('button');
  toggle.id = 'stageToggle';
  toggle.className = 'btn ghost';
  actions.prepend(toggle);

  let savedBasis = chat.style.flexBasis;
  let mode = null;

  function set(next) {
    if (next === mode) return;
    if (next === 'work') savedBasis = mode === null ? chat.style.flexBasis : savedBasis;
    mode = next;
    body.classList.toggle('stage-work', next === 'work');
    body.classList.toggle('stage-idle', next === 'idle');
    if (next === 'work') {
      head.append(actions);
      chat.style.flexBasis = '18%'; // narrowest; the divider can still be dragged
    } else {
      strip.append(actions);
      chat.style.flexBasis = '';
    }
    toggle.textContent = next === 'work' ? '⟩⟨ Hide preview' : '⟨⟩ Show preview';
    toggle.title = next === 'work' ? 'Give the space back to chat and voice' : 'Open the preview in the centre';
    try { sessionStorage.setItem('kizzy.stage', next); } catch {}
  }

  window.stage = { work: () => set('work'), idle: () => set('idle'), get mode() { return mode; } };
  toggle.addEventListener('click', (e) => { e.stopPropagation(); set(mode === 'work' ? 'idle' : 'work'); });

  // Anything that puts something in the preview opens it.
  for (const sel of ['#openBeryl', '#dvGo1', '#dvGo2', '#dvGo3', '#dvGo4']) q(sel)?.addEventListener('click', () => set('work'));
  document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => set('work')));
  const showMe = window.showMeAutoLoad;
  if (typeof showMe === 'function') window.showMeAutoLoad = (url) => { set('work'); return showMe(url); };

  // Reopen if you left it open, or a render is still running.
  let start = 'idle';
  try {
    const jobs = JSON.parse(localStorage.getItem('beryl.jobs') || '{}');
    if (sessionStorage.getItem('kizzy.stage') === 'work' || Object.keys(jobs).length) start = 'work';
  } catch {}
  set(start);
})();
