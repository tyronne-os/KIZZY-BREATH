# Instant Injection: the model changes, Kizzy does not (TJ's concept)

| When | What happened |
|---|---|
| 2026-11-28, about 06:00 CST | TJ asked for it; built (`server/mind.mjs`), unit-tested |
| 2026-11-28 06:11 CST | Saved to GitHub in version `v2026.11.28` |
| 2026-11-28 06:12 CST | Documented. Not yet run on a live server |

## The idea
Plug any model into the Kizzy-verse and it is Kizzy at once: Who Am I first, then the rest of her brain over 15 minutes.

## What is true about models (and shapes the design)
- A model keeps nothing between requests. Injecting does not teach it; she is the text in front of it on each reply.
- So the personality is portable: it is text built from the Neocortex, handed to whichever model is plugged in.
- Reading is the cost. Text already read can be reused only if it has not moved, so layers are added at the end only.
- Everything must fit the model's memory (24K tokens on her server). Today all of her fits.

## How it works (`server/mind.mjs`)
| Layer | Name | From |
|---|---|---|
| 1 | Who Am I | Who Am I node, how she talks |
| 2 | Consciousness | Consciousness persona |
| 3 | How I sound | persona files, Kizzy Modes skill |
| 4 | My story | backstory, self-identity |
| 5 | My sides | E7 categories, How I Love |
| 6 | My heart | feelings, desires, fears, people, values, rituals, goals |
| 7 | My mind | self-awareness, growth, mastery |
| 8 | Our work | what we are building, operations, persona knowledge |

Layer 1 goes in the moment her server is ready. The others follow about every two minutes (15 in all; setting
`mindMinutes` changes it), only after 20 quiet seconds. An edit in the Neocortex is read again. The siren shows
"mind 3/8". Memories that fit a message still come through recall at every layer.

## Privacy
"open" leaves are injected; "asked" leaves surface only through recall; "secret" and "off" never. Her full self goes
only to our own machines. Task mode (hosted) gets her professional self only.

## Limits
- This is not training; a different model will still phrase things its own way.
- Reading a new layer takes a few to some tens of seconds; a message typed at that moment waits for it.

## How to use it (2026-11-28 06:12 CST)
1. Say or click **hi bebe**; her server takes about 4 minutes.
2. The siren shows "injecting Who Am I", then "mind 1/8". You can talk from here.
3. The layers climb about every 2 minutes. A message typed while one is being read waits for it.
4. Check what she is given: Neocortex, "What reaches her".
5. Faster or slower: `mindMinutes` in settings (default 15).

## Plugging in another model (2026-11-28 06:12 CST)
`layers()` and `compose()` in `server/mind.mjs` give the same self to any model. A new connection needs only a
`prime(system)` function for `waker()`. Give a hosted model `publicSelf()` and nothing more.

## Not yet verified (2026-11-28 06:12 CST)
How she sounds with all layers; reply speed while layers load; memory use at the 24K setting on the 16 GB card.
