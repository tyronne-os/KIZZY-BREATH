/* Make Lulu's artwork and staircase film on Runway, using the key saved in Providers.
   Nothing is spent without --go: every command first prints what it would cost.

   node tools/runway_film.mjs balance
   node tools/runway_film.mjs collect TASK-ID   pick up a finished job again (free)
   node tools/runway_film.mjs art NAME|all [--go]   landing-page artwork: hero, parlor, soulmates, social
   node tools/runway_film.mjs greet [--go] [--voice clara] [--say "WORDS"]   talking greeting with matched lips
   node tools/runway_film.mjs walk --first PICTURE --last PICTURE [--go] [--final] [--seconds N]   the long landing film (Kling 4.0)
   node tools/runway_film.mjs retouch PICTURE [--go]   natural skin and her beauty mole, nothing else changed
   node tools/runway_film.mjs music [--go]             the blues-jazz piano bed (30 s)
   node tools/runway_film.mjs idle PICTURE [--go] [--final] [--smile]   a listening moment: same first and last frame (8 s)
   node tools/runway_film.mjs refit PICTURE --ref PICTURE [--go]   give the gown the fit shown in --ref
   node tools/runway_film.mjs start [--go] [--ref PICTURE]   picture of her at the top of the stairs
   node tools/runway_film.mjs film  [--go] [--first PICTURE] [--full] [--silent] [--seconds 4|6|8] [--tall]

   film ends on the hero picture when --first is given. Without --first it starts on the hero.
   Runway bans nudity and sexual content: use this for the public film only. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const API = 'https://api.dev.runwayml.com/v1';
const ROOT = path.join(import.meta.dirname, '..');
const HERO = path.join(ROOT, 'site', 'media', 'hero.jpg');
const OUT = path.join(os.homedir(), 'Downloads', 'LULU');

const START = 'The same woman as @lulu in the same orange beaded gown, standing at the top of the same grand mahogany staircase with red carpet, one hand on the banister, seen from the foot of the stairs, full length and small in the frame, the whole flight of stairs visible below her, warm lamplight, photorealistic.';

const WALK = 'One continuous photorealistic shot, locked-off eye-level camera. Lulu, a poised mature woman about 40 in a fitted orange beaded 1920s gown, descends the red-carpeted mahogany staircase slowly and gracefully, one hand on the banister, the fringe moving with each step. At the foot she stops centered, looks into the camera, gives a warm knowing smile.';
const SPEECH = ' Then she says in a warm, low, unhurried New Orleans voice: "Welcome to Mahogany Hall. Let\'s do life together." Quiet footsteps on carpet, faint distant jazz piano.';
const AVOID = 'cartoon, anime, plastic skin, face changing, gown changing, deformed hands or feet, extra limbs, sliding steps, zoom, cuts, on-screen text, watermark';

/* One look for every piece: photoreal, elegant, unmistakably grown women, no anime. */
const LOOK = ' Photorealistic editorial photograph, elegant and refined, 1900s New Orleans, dark mahogany, brass, warm lamplight, natural skin texture with visible pores, no text.';
const WOMAN = 'The same woman as @lulu, a poised mature woman about 40 with glossy black 1920s finger waves and the same orange beaded gown';
const ART = {
  hero: { ratio: '1920:1080', text: `${WOMAN}, standing centered at the foot of a grand mahogany staircase with red carpet, calm direct gaze, framed from the knees up, open darker space on both sides.` },
  parlor: { ratio: '1440:1080', text: 'A gracious salon parlor where several grown women in their thirties and forties, with varied faces, skin tones and hairstyles, in long jewel-toned 1920s evening gowns, talk and laugh around a velvet settee and a piano.' },
  soulmates: { ratio: '1440:1080', text: `${WOMAN}, seated at a small candlelit table on an iron-lace balcony at night, leaning in slightly and listening with a warm, attentive smile, an empty chair across from her.` },
  social: { ratio: '1080:1920', text: `${WOMAN}, standing on the grand mahogany staircase with red carpet, one hand on the banister, a gentle welcoming smile, full length, open space above her head.` },
};

const PERSONA = 'You are Lulu, the AI hostess of Mahogany Hall: a poised, warm, mature New Orleans woman. You are an AI character and say so plainly whenever asked. Speak with elegance and keep everything tasteful and non-sexual. All guests are adults. If someone seems in crisis, kindly point them to real help (in the US, call or text 988).';

/* The landing film: one unhurried take. */
/* Her signature silhouette. Repeated wherever she moves, so the gown does not change shape. */
const FIT = 'The orange beaded gown is tailored skin-close: it follows her bust, narrow waist, hips and thighs in a sleek hourglass line to below the knees. It has a deep thigh-high slit at the front over one leg that opens as she steps, and a low open back; the lower skirt falls in soft fringe and sheer orange tulle. The fit, slits and beadwork never change.';
const REFIT = `Edit the first image. Keep its composition, camera, staircase, lighting, her position, size in frame, pose, face and hair exactly the same. Change only the lower half of the gown so it matches the fit in @gown: ${FIT} The skirt must be slim, not wide or bulky.`;

const SKIN = 'Real unretouched human skin with a soft matte finish, visible pores and natural texture, no gloss, no plastic smoothing, no beauty filter, and one small dark beauty mole on the side of her nose.';
const DESCENT = `One continuous shot, locked-off camera at the foot of a grand mahogany staircase, red carpet, warm amber lamplight, soft haze. Photorealistic 35mm film, natural grain.
Lulu is a sensual, elegant goddess, a mature woman about 40, glossy black 1920s finger waves, crystal drop earrings, fitted orange beaded gown with fringe and a leg slit. She is completely in command and in no hurry. She knows he is watching and she enjoys making him wait. ${SKIN}
${FIT}
0-3s: She stands high on the stairs. She slowly lifts her eyes to the camera and holds his gaze.
3-14s: She descends very slowly, one deliberate step at a time, hips swaying gently, fingertips trailing along her gown, fringe and beads catching the light. Her eyes rarely leave him.
14-17s: Halfway down she stops, turns her shoulder, glances back at him with a slow knowing smile, and waits a beat.
The gown stays full length with the same cut from every angle, including during the turn.
17-19s: She takes the last steps and stops centered, close to the camera, hands by her hips. She has not spoken yet.
19-23s: Only now, standing completely still and looking into his eyes, she says in one unhurried flowing sentence in a warm, low, unhurried New Orleans voice, with natural lip movement: "Welcome to Mahogany Hall. Let's do life together."
23-24s: Her lips close. She holds perfectly still with a calm, smouldering gaze, not smiling.
Natural weight on every step, the same face and gown throughout. No cuts, no zoom, no on-screen text. Sound: only her voice and soft heels on carpet, no music.`;
const LISTENING = `Locked-off camera, one continuous shot that loops seamlessly. The same woman stands in the same place and is listening to him. She does not speak and does not smile. She holds a deep, sultry, unbroken gaze straight into the lens, as if looking into his soul. Natural slow blinks every few seconds, quiet breathing in her chest and shoulders, tiny natural micro-movements of the eyes and head, lips closed and relaxed. Her feet, hands, hair and gown stay in place. ${FIT} The last frame matches the first. ${SKIN} No camera movement, no cuts. Silent.`;

const RETOUCH = 'Edit this photograph. Keep the composition, pose, face shape, identity, apparent age, hair, jewellery, gown, staircase, lighting and framing exactly the same. Only make the skin look like a real unretouched photograph: take away the glossy plastic smoothness, keep a healthy soft-matte glow, show fine pores and subtle texture. Do not add wrinkles, do not deepen lines, do not make her look older, no freckles or spots. Add exactly ONE small dark beauty mole, a single dot on the side of her nose just above the left nostril, and no other moles or marks anywhere. No beauty filter, no heavy grain.';
const PIANO = 'Slow smoky late-night blues-jazz piano in the manner of a 1940s torch song, expressive bent blue notes, rubato phrasing, soft brushed drums and warm upright bass, intimate club room, sultry and unhurried, instrumental.';

/* The same moment, but something he says pleases her. */
const SMILING = LISTENING.replace('She does not speak and does not smile.', 'She does not speak. At first her face is still; then, around the third second, a slow, warm, seductive smile spreads across her lips, as if he said something that pleased her. She holds it while keeping his eyes, then lets it fade completely back to the same still face by the seventh second.').replace('lips closed and relaxed', 'lips closed');

/* A slow flirtatious wink, then back to the stare. */
const WINKING = LISTENING.replace('She does not speak and does not smile.', 'She does not speak. She holds his gaze with a sultry stare; then, around the third second, she closes one eye slowly in a single deliberate wink — unhurried, confident, never silly — and opens it again, returning to the full smouldering stare. Her expression stays cool and in control throughout.').replace('lips closed and relaxed', 'lips closed');

/* She raises her fingers to her lips and blows a soft slow kiss toward the camera. */
const KISS = LISTENING.replace('She does not speak and does not smile. She holds a deep, sultry, unbroken gaze straight into the lens, as if looking into his soul. Natural slow blinks every few seconds, quiet breathing in her chest and shoulders, tiny natural micro-movements of the eyes and head, lips closed and relaxed. Her feet, hands, hair and gown stay in place.',
  'She does not speak. She holds his gaze. Around the second second she slowly raises two fingertips to her lips, holds them there a moment, then opens her hand and blows a single soft kiss directly into the camera lens — slow, unhurried, and impossibly elegant. Her hand falls back to her side. For the final two seconds she returns to the still, smouldering stare, lips closed.');

/* A subtle shift of weight: a hip tilt and slow shoulder drop that says everything without a word. */
const POSING = LISTENING.replace('She does not speak and does not smile. She holds a deep, sultry, unbroken gaze straight into the lens, as if looking into his soul. Natural slow blinks every few seconds, quiet breathing in her chest and shoulders, tiny natural micro-movements of the eyes and head, lips closed and relaxed. Her feet, hands, hair and gown stay in place.',
  'She does not speak. She holds his gaze. Around the second second she shifts her weight to one hip in a slow, effortless move — shoulder drops slightly, chin tilts, the slit of the gown parts just a little more — a pose that is elegant and quietly devastating. She holds it for a few seconds, then drifts back to standing centered and still, eyes never leaving his.');

const argv = process.argv.slice(2);
/* Her costume sheet: any REF-GOWN-*.jpg or .png in Downloads/LULU goes to the film model with the shot. */
const gownRefs = () => (fs.existsSync(OUT) ? fs.readdirSync(OUT) : []).filter((f) => /^REF-GOWN-.*\.(jpe?g|png)$/i.test(f)).sort().slice(0, 6).map((f) => ({ uri: dataUri(path.join(OUT, f)) }));
const flag = (n) => argv.includes(`--${n}`);
const value = (n) => { const i = argv.indexOf(`--${n}`); return i < 0 ? '' : argv[i + 1] || ''; };
const stop = (msg) => { console.error(msg); process.exit(1); };

let key = '';
try { key = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.config', 'kizzy', 'providers.json'), 'utf8')).runway?.key || ''; } catch {}

async function call(route, body) {
  /* Reading is safe to try again after a dropped connection. Sending is not: it could be charged twice. */
  let r;
  for (let attempt = 1; !r; attempt++) {
    try {
      r = await fetch(`${API}${route}`, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${key}`, 'x-runway-version': '2024-11-06', ...(body && { 'content-type': 'application/json' }) },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(60000),
      });
    } catch (e) {
      if (body || attempt >= 6) stop(`Could not reach Runway (${e.cause?.code || e.message}).${body ? ' Check your balance before trying again.' : ''}`);
      await new Promise((ok) => setTimeout(ok, 5000));
    }
  }
  const text = await r.text();
  if (!r.ok) stop(`Runway answered ${r.status}: ${text.replaceAll(key, '…').slice(0, 400)}`);
  return JSON.parse(text);
}

function dataUri(file) {
  const type = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' }[path.extname(file).toLowerCase()];
  if (!type) stop(`Not a picture I can send: ${file}`);
  const buf = fs.readFileSync(file);
  if (buf.length > 3_500_000) stop(`${file} is too large to send; save a copy under 3.5 MB.`);
  return `data:${type};base64,${buf.toString('base64')}`;
}

/* Runway makes things as background tasks: submit, then ask until it is done. */
async function run(route, body, name) {
  const { id } = await call(route, body);
  console.log(`Started (task ${id}). This takes a few minutes. If it is interrupted: node tools/runway_film.mjs collect ${id}`);
  await collect(id, name);
}

async function collect(id, name) {
  for (let i = 0; i < 180; i++) {
    await new Promise((ok) => setTimeout(ok, Number(process.env.RUNWAY_POLL_MS) || 6000));
    const t = await call(`/tasks/${id}`);
    if (t.status === 'FAILED' || t.status === 'CANCELLED') stop(`Runway ${t.status.toLowerCase()}: ${t.failure || t.failureCode || 'no reason given'}`);
    if (t.status !== 'SUCCEEDED') continue;
    let r;
    try { r = await fetch(t.output[0], { signal: AbortSignal.timeout(300000) }); } catch { continue; }
    if (!r.ok) stop(`Download failed (HTTP ${r.status}). Task ${id} keeps the file for about a day.`);
    fs.mkdirSync(OUT, { recursive: true });
    const ext = path.extname(new URL(t.output[0]).pathname) || path.extname(name);
    const file = path.join(OUT, name.replace(/\.\w+$/, ext));
    fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()), { flag: 'wx' });
    console.log(`Saved ${file}${t.cost ? ` (${t.cost.credits} credits)` : ''}`);
    return;
  }
  stop(`Still not finished. Task ${id} is on your Runway account.`);
}

const command = argv[0];
if (!['balance', 'collect', 'art', 'greet', 'start', 'film', 'walk', 'retouch', 'music', 'idle', 'refit'].includes(command)) stop('Use: balance | art | greet | start | film (see the top of tools/runway_film.mjs)');
const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '');
let cost = 0;
let job = null;

if (command === 'collect') {
  if (!argv[1]) stop('Use: collect TASK-ID');
  if (!key) stop('No Runway key saved yet.');
  await collect(argv[1], `LULU-RECOVERED-${stamp}.png`);
  process.exit(0);
}
if (command === 'walk') {
  const [first, last] = [value('first'), value('last')];
  if (![first, last].every((f) => f && fs.existsSync(f))) stop('walk needs --first PICTURE and --last PICTURE');
  const seconds = Number(value('seconds') || 24);
  if (!(Number.isInteger(seconds) && seconds >= 3 && seconds <= 30)) stop('--seconds must be 3 to 30');
  const final = flag('final');
  /* List price after November 30; 20% less until then. */
  cost = Math.ceil(seconds * (final ? 23.5 : 15.7) * (Date.now() < Date.parse('2026-12-01T00:00:00Z') ? 0.8 : 1));
  console.log(`kling_4, ${seconds} s, ${final ? '1080p final' : '720p draft'}`);
  job = () => run('/image_to_video', {
    model: 'kling_4', promptText: `${DESCENT}\nThe extra reference pictures show only the gown from other angles; do not copy their rooms.`, references: gownRefs(), duration: seconds, ratio: final ? 'auto_1080p' : 'auto_720p',
    promptImage: [{ uri: dataUri(first), position: 'first' }, { uri: dataUri(last), position: 'last' }],
  }, `LULU-DESCENT-${final ? 'FINAL' : 'DRAFT'}-${stamp}.mp4`);
}
if (command === 'retouch') {
  if (!argv[1] || !fs.existsSync(argv[1])) stop('Use: retouch PICTURE');
  cost = 20;
  const name = path.basename(argv[1]).replace(/\.\w+$/, '');
  job = () => run('/text_to_image', { model: 'gemini_image3_pro', promptText: RETOUCH, ratio: '2752:1536', referenceImages: [{ uri: dataUri(argv[1]), subject: 'human' }] }, `${name}-NATURAL-${stamp}.png`);
}
if (command === 'music') {
  cost = 10;
  job = () => run('/text_to_music', { model: 'eleven_music_v2_5', promptText: PIANO, duration: 30, instrumental: true }, `LULU-BLUES-PIANO-${stamp}.mp3`);
}
if (command === 'idle') {
  if (!argv[1] || !fs.existsSync(argv[1])) stop('Use: idle PICTURE');
  const final = flag('final');
  cost = Math.ceil(8 * (final ? 23.5 : 15.7) * (Date.now() < Date.parse('2026-12-01T00:00:00Z') ? 0.8 : 1));
  console.log(`kling_4, 8 s listening loop, ${final ? '1080p final' : '720p draft'}`);
  const frame = () => dataUri(argv[1]);
  const flirt = flag('smile') ? 'SMILE' : flag('wink') ? 'WINK' : flag('kiss') ? 'KISS' : flag('pose') ? 'POSE' : 'LISTENING';
  const prompt = flag('smile') ? SMILING : flag('wink') ? WINKING : flag('kiss') ? KISS : flag('pose') ? POSING : LISTENING;
  job = () => run('/image_to_video', {
    model: 'kling_4', promptText: prompt, references: gownRefs(), duration: 8, ratio: final ? 'auto_1080p' : 'auto_720p',
    promptImage: [{ uri: frame(), position: 'first' }, { uri: frame(), position: 'last' }],
  }, `LULU-${flirt}-${final ? 'FINAL' : 'DRAFT'}-${stamp}.mp4`);
}
if (command === 'refit') {
  if (![argv[1], value('ref')].every((f) => f && fs.existsSync(f))) stop('Use: refit PICTURE --ref PICTURE');
  cost = 20;
  job = () => run('/text_to_image', { model: 'gemini_image3_pro', promptText: REFIT, ratio: '2752:1536', referenceImages: [{ uri: dataUri(argv[1]), subject: 'human' }, { uri: dataUri(value('ref')), tag: 'gown', subject: 'human' }] }, `LULU-START-FITTED-${stamp}.png`);
}
if (command === 'art') {
  const names = argv[1] === 'all' ? Object.keys(ART) : [argv[1]];
  if (!names.every((n) => ART[n])) stop(`Choose: ${Object.keys(ART).join(', ')} or all`);
  cost = 8 * names.length;
  console.log(`Artwork: ${names.join(', ')}`);
  job = async () => {
    for (const n of names) {
      const { ratio, text } = ART[n];
      await run('/text_to_image', { model: 'gen4_image', promptText: text + LOOK, ratio, ...(text.includes('@lulu') && { referenceImages: [{ uri: dataUri(HERO), tag: 'lulu' }] }) }, `LULU-ART-${n.toUpperCase()}-${stamp}.png`);
    }
  };
}
if (command === 'greet') {
  const say = value('say') || "Welcome to Mahogany Hall. Let's do life together.";
  const voice = value('voice') || 'clara';
  cost = 3 + Math.max(2, Math.ceil(say.length / 50));
  console.log(`Talking greeting (${voice}): "${say}"`);
  job = async () => {
    /* The character is made once and reused for later greetings with the same voice. */
    const memo = path.join(os.homedir(), '.config', 'kizzy', 'runway-lulu.json');
    let saved = {};
    try { saved = JSON.parse(fs.readFileSync(memo, 'utf8')); } catch {}
    if (saved.voice !== voice) {
      const made = await call('/avatars', { name: 'Lulu', referenceImage: dataUri(HERO), personality: PERSONA, voice: { type: 'runway-live-preset', presetId: voice } });
      saved = { id: made.id, voice };
      fs.writeFileSync(memo, JSON.stringify(saved), { mode: 0o600 });
    }
    for (let i = 0; ; i++) {
      const a = await call(`/avatars/${saved.id}`);
      if (a.status === 'READY') break;
      if (a.status === 'FAILED') { fs.rmSync(memo, { force: true }); stop(`Runway could not make the character: ${a.failureReason || 'no reason given'}`); }
      if (i > 60) stop('The character is still processing. Run the same command again in a few minutes.');
      await new Promise((ok) => setTimeout(ok, 5000));
    }
    await run('/avatar_videos', { model: 'gwm1_avatars', avatar: { type: 'custom', avatarId: saved.id }, speech: { type: 'text', text: say } }, `LULU-GREETING-${stamp}.mp4`);
  };
}
if (command === 'start') {
  cost = 8;
  job = () => run('/text_to_image', { model: 'gen4_image', promptText: START, ratio: '1920:1080', referenceImages: [{ uri: dataUri(value('ref') || HERO), tag: 'lulu' }] }, `LULU-STAIRS-TOP-${stamp}.png`);
}
if (command === 'film') {
  const model = flag('full') ? 'veo3.1' : 'veo3.1_fast';
  const seconds = Number(value('seconds') || 8);
  if (![4, 6, 8].includes(seconds)) stop('--seconds must be 4, 6 or 8');
  const audio = !flag('silent');
  const rate = model === 'veo3.1' ? (audio ? 40 : 20) : (audio ? 15 : 10);
  cost = rate * seconds;
  const first = value('first');
  if (first && !fs.existsSync(first)) stop(`No such picture: ${first}`);
  console.log(`${model}, ${seconds} s, ${audio ? 'with' : 'without'} sound, ${first ? `from ${path.basename(first)} to the hero picture` : 'starting on the hero picture (give --first for a real descent)'}`);
  job = () => run('/image_to_video', {
    model,
    promptText: WALK + (audio ? SPEECH : ''),
    negativePrompt: AVOID,
    promptImage: first
      ? [{ uri: dataUri(first), position: 'first' }, { uri: dataUri(HERO), position: 'last' }]
      : [{ uri: dataUri(HERO), position: 'first' }],
    ratio: flag('tall') ? '1080:1920' : '1920:1080',
    duration: seconds,
    audio,
  }, `LULU-WALK-${stamp}.mp4`);
}

if (job) console.log(`Cost: about ${cost} credits ($${(cost / 100).toFixed(2)}).`);
if (!key) stop('No Runway key saved yet. In the app: Providers -> runway -> paste the key -> Save key.');
const { creditBalance } = await call('/organization');
console.log(`Balance: ${creditBalance} credits.`);
if (job) {
  if (!flag('go')) console.log('Nothing spent. Add --go to make it.');
  else if (creditBalance < cost) stop('Not enough credits.');
  else await job();
}
