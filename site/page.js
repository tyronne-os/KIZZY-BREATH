const $ = (id) => document.getElementById(id);
const cfg = window.SITE || {};
const hero = cfg.hero || {};
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

const film = $('walk');
const listen = $('listen');
const music = $('music');
let broken = false;
let arrived = false;
let loopIdx = 0;
const loops = (hero.loops && hero.loops.length) ? hero.loops : (hero.loop ? [hero.loop] : []);

function open() {
  $('gate').hidden = true;
  $('page').inert = false;
  document.body.classList.remove('locked');
}

/* While she is on the stairs nothing covers her; the branding arrives when she does. */
const waiting = (yes) => {
  $('hero').classList.toggle('waiting', yes);
  $('skip').hidden = !yes;
};
const soundLabel = () => { $('sound').textContent = film.muted ? 'Sound on' : 'Sound off'; };
/* The piano follows the sound button. It must first be started from inside a click. */
function setSound(on) {
  film.muted = !on;
  if (on && music.src) music.play().catch(() => {});
  else music.pause();
  soundLabel();
}
/* Pick next loop clip; advances through the loops array round-robin. */
function nextLoop() {
  if (!loops.length) return;
  listen.src = loops[loopIdx % loops.length];
  loopIdx++;
  listen.currentTime = 0;
  listen.play().catch(() => { listen.hidden = true; });
}
/* After the film she stays: the loop begins and ends on the film's last frame. */
function stay() {
  arrived = true;
  film.pause();
  waiting(false);
  if (!loops.length) return;
  listen.hidden = false;
  nextLoop();
}

if (hero.video && !still) {
  film.poster = hero.poster || film.poster;
  film.src = hero.video;
  if (hero.loopStill) listen.poster = hero.loopStill;
  if (loops.length) listen.src = loops[0];
  if (hero.music) { music.src = hero.music; music.volume = hero.musicLevel ?? 0.35; }
  film.addEventListener('timeupdate', () => { if (film.currentTime >= (hero.brandAt ?? film.duration)) waiting(false); });
  listen.addEventListener('ended', nextLoop);
  film.addEventListener('ended', stay);
  film.addEventListener('error', () => { broken = true; film.removeAttribute('src'); film.poster = 'media/hero.jpg'; waiting(false); $('controls').hidden = true; });
}

/* Sound only works when this runs inside a click; without one the film plays silently. */
function play(withSound) {
  if (!hero.video || still || broken) return;
  waiting(true);
  $('controls').hidden = false;
  arrived = false;
  listen.pause();
  listen.hidden = true;
  film.currentTime = 0;
  music.currentTime = 0;
  setSound(withSound);
  film.play().catch(() => {
    setSound(false);
    film.play().catch(() => waiting(false));
  });
}

$('sound').addEventListener('click', () => {
  /* Turning sound on after she has arrived replays the invitation, so he hears it. */
  if (film.muted && arrived) play(true);
  else setSound(film.muted);
});
$('skip').addEventListener('click', () => {
  /* The loop opens on her arrival pose, so there is no need to seek through the film. */
  if (listen.src) stay();
  else { if (film.duration) film.currentTime = film.duration - 0.05; waiting(false); }
});
$('enter').addEventListener('click', () => {
  try { sessionStorage.setItem('adult', 'yes'); } catch {}
  open();
  play(true);
});
try { if (sessionStorage.getItem('adult') === 'yes') { open(); play(false); } } catch {}
if (!$('gate').hidden) $('enter').focus();

for (const door of document.querySelectorAll('[data-door]')) {
  door.addEventListener('click', () => {
    const choice = document.querySelector(`input[name=door][value="${door.dataset.door}"]`);
    if (choice) choice.checked = true;
  });
}

const portraits = cfg.portraits || [];
const count = portraits.length || cfg.emptyFrames || 0;
for (let i = 0; i < count; i++) {
  const frame = document.createElement('div');
  frame.className = 'frame';
  if (portraits[i]) frame.append(Object.assign(document.createElement('img'), { src: portraits[i].src, alt: portraits[i].alt || '', loading: 'lazy' }));
  else { frame.classList.add('empty'); frame.textContent = 'Portrait coming'; }
  $('gallery').append(frame);
}

const form = $('form');
const say = (text) => { $('status').textContent = text; };
if (!cfg.waitlistUrl) {
  form.querySelector('button').disabled = true;
  say('The waitlist opens soon.');
}
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!cfg.waitlistUrl) return;
  if (!$('email').checkValidity()) return say('Please enter a valid email address.');
  say('Sending…');
  try {
    const r = await fetch(cfg.waitlistUrl, { method: 'POST', body: new FormData(form), headers: { accept: 'application/json' } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    form.reset();
    say('You are on the list.');
  } catch {
    say('That did not go through. Please try again.');
  }
});
