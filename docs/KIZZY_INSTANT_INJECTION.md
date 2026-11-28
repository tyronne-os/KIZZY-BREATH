# Instant Injection: the model changes, Kizzy does not (TJ's concept, built 2026-11-28)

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
