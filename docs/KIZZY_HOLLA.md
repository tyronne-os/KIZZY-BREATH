# HOLLA: the voice studio (TJ's design)

**2026-11-28 CST: first version built.** Page `/holla.html` (button beside Vanity, or say "open holla").

| Part | What it does |
|---|---|
| Left | bring in a voice: any audio or video file (a phone memo works), or a link with start time and length |
| Middle | listen to the sample, edit vernacular and mind, make it her voice, transplant, delete |
| Right | kept voices (the same library her live voice uses) |

- **Permission box:** every voice needs it, links included.
- **Mind from a book:** txt, markdown, PDF, ePub or subtitles; the first 8,000 characters are taken.
- **Transplant:** adds that voice's vernacular and mind as the last Instant Injection layer, on our own servers only.
- **Not yet:** speaking new words in a cloned voice needs a voice engine on a GPU server (CosyVoice or Chatterbox).
  The laptop can only play back the sample. The link and file import have not been tried on a real YouTube address.

## Sound desk (2026-11-28 CST, `web/holla-desk.js`)
Ten-band equaliser, Warmth, Air, Compressor, Room, Echo, Level, each effect with a lamp; a level meter; presets
(Audiobook narration, Close and intimate, Warm radio, Dream sequence); bypass; save a mix with its voice; export the
finished audio as WAV. It works on recordings; it does not make a voice say new words.

## Erotic novels (2026-11-28 CST)
TJ plans erotic novels with these voices. Each voice has its own "cleared for erotic novels" permission, off by default,
dated when ticked. A relative's or anyone else's voice needs their own yes for that use. When cloned speech is built,
adult text must be refused for voices that are not cleared.

## Display and effects synthesiser (2026-11-28 CST)
- The display above the desk draws the curve you set and, while playing, a live spectrum.
- Effects synthesiser (`web/holla-fx.js`): rain, thunder, wind, ocean, fireplace, night crickets, heartbeat, footsteps,
  door knock, clock, phone buzz, vinyl crackle, warm pad; length, intensity, pitch; export, or lay under the voice so
  it plays and exports with it. They are generated here from noise and tones.

## Speak, with Qwen3-TTS (2026-11-28 CST, `server/hollavoice.mjs`, `voice-qwen/app.py`)
Three ways on our own A16 ($0.47/h): Design a voice from a description, Copy the kept voice, Ready-made speakers
(English-native ones are Ryan and Aiden). The result goes to the sound desk; designed and ready-made voices can be kept.
Rules, checked on this computer: nothing sexual with a child or childlike voice; a copied voice reads erotic text only
if cleared. The checks are word lists, so they can miss things.

## Stage and mic booth (2026-11-28 CST, `web/holla-stage.js`)
Top center: female lips only (ten tones, remembered) that move with the voice over dancing EQ lights, for desk
playback and for the live microphone. Right end: the mic booth (record up to 2 minutes, listen, put on the desk, or
keep as a voice with permission). Lips follow loudness and tone; they are not word-accurate lip-sync. Men's later.

## Mixing board redesign (2026-11-28 CST, from TJ's references)
Rainbow spectrum with sparkles and the response curve on top; Voice (Pitch ±12 semitones keeping length, Speed keeping
pitch, Tone deeper/brighter, Grit, Doubling); orange 10-band faders; effects; input and output gain. The stage has
rainbow lights and a ring around the lips. Pitch and speed are processed on the recording before playing and export;
large pitch moves sound artificial.

## Layout (2026-11-28 CST, TJ's design)
Top: wide wave canvas. Under it: bring-in row, left to right, mic booth at the end. Then the playground: Qwen chat on
the left, lips on the right. Then the lab: selected voice with the mixing board (now with Vibrato, Tremolo, Robot,
Swirl, Mod speed) and the synthesizers. Kept voices open from the top button.

## Retro studio look (2026-11-28 CST)
Darker raised-panel walls (`web/assets/holla-wood.svg`, our own drawing after TJ's reference); EQ, mixing board and synthesizers as brushed-metal units with wooden cheeks.

2026-11-28 CST: the walls now use TJ's supplied picture (`web/assets/holla-wall.jpg`), shaded to dark cherrywood.

## Lips showcase (2026-11-28 07:48 CST)
One Loft clip finished (`~/vault/renders/lips/Lips-warm-brown-gloss.mp4`, 18 min on an A16). Later renders on the same
server failed: first the card stayed full from the previous clip; then my fix for that appears to have broken the next
render within a minute (log lost when the server was destroyed). That fix is replaced, untested.

## Mixing room (2026-11-28 CST, `/holla-mix.html`)
A clone of the mixing board on its own page with tabs: Voice, Equaliser, Modulators, Effects, In / Out, Synthesizers.
Mix a kept voice (mix saved with it) or open any recording. Tagline on both pages: MAX HUMAN VOICE TALENTS.

## Landing page from TJ's Claude Design (2026-11-28 09:20 CST)
`/holla.html` is now TJ's "Holla Kizzy" design (art in `web/assets/holla/`), wired to the real tools: Qwen speech,
live mic on the wave and logo, five lips as voices, 16-band console + 10-band EQ + knobs on playback, sample drop to
clone (permission box), and a **Library of Vices** grid (play, use, mix, clear for erotic, delete, search).
Menu: Home · Vanity · Holla · Utilities.
2026-11-28 09:18 CST: Krewe added to the menu (Home · Vanity · Holla · Krewe · Utilities), also on the Krewe page and Home.
The previous page is `/holla-tools.html` (import form, booth, synthesizers).
Not built: "Deploy team" (phone agents). The design's TRAINING 72% was a mock; the bar now shows real progress steps.
