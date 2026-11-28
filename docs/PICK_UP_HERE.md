# Pick up here (updated 2026-11-28 12:50 CST)

Everything built on 2026-11-28 is in `docs/KIZZY_OWNERS_MANUAL.md` (pages, estates, models, open items).
Safety first: `node tools/bye.mjs` destroys every rented GPU and reports what Vultr shows.

---

## Older note (2026-11-27, superseded)

Branch: `feat/beryl-studio-preview`. The current state, open items and test commands are at the top of
[`beryl-vanity/HANDOFF.md`](../beryl-vanity/HANDOFF.md).

Next, when ready:
1. Try Kizzy by voice: "open vanity", then "start private computer use" (quotes first, rents nothing without "confirm").
2. Save the read-only Hugging Face token, then first Vultr start for live voice.
3. Finish the Flagship backend and prove one 5-second shot.
4. Bring `main` up to date.

---

## Older note (2026-11-26, superseded)

# Pick up here (paused 2026-11-26, about 1:30 AM)

Branch: `feat/hf-wan-video`. **Nothing is committed.**

## Working
- Video: private Space `AIBRUH/kizzy-video-wan` (Wan 2.2, ZeroGPU, silent clips).
- Live voice: private Space `AIBRUH/kizzy-live-voice` (T4 small, $0.40/h). Confirmed by TJ with Bluetooth headset. Paused for the night.
- Typed chat: local Phi-4 mini, shortened memory. 20 s first reply, then 1-4 s.
- Neocortex: every node has uploads and Your Context Ref.
- Start: Hi Baby desktop button, or `./hi-baby.sh` (`stop` to turn off).

## Next
1. Clone her own voice (admin -> Voice suite -> Clone a voice). Presets until then.
2. Voice upgrade Phase 1: see `docs/VOICE_UPGRADE_PLAN.md` (A10G at $1/h not yet approved).
3. Typed chat on the GPU with full memory (offered, not yet decided).
4. Replace the keys written into project files, then commit. `data/` files also changed.

## Known gaps
- Voice calls do not search ingested books and links.
- Typed chat does not search them either since it was shortened.
- Audio, video and YouTube uploads are saved but not transcribed.
- Built-in laptop mic is not recognized by Linux; use a headset in headset mode.
- Opening the app page wakes the GPU (live on load).
- `Documents/kizzy` is an older copy; the old "Kizzy" desktop icon starts that one.
