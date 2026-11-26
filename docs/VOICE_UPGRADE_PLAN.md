# Kizzy Live: upgrade plan toward Grok-level voice

Written 2026-11-26. Grok details come from third-party write-ups, not xAI documentation, and they disagree with each other.

## What Grok voice offers

| Area | Reported |
|---|---|
| Speed | Figures range from under 0.2 s to about 1 s to first sound |
| Interruptions | Talk over it; live captions |
| Personalities | A set of switchable modes (8 or 13 depending on the source), including Romantic and Unhinged |
| Adult options | Adult voice personas for paid, age-verified users. Watchdogs report the age check is weak |
| Companions | Characters with their own voices; one source says the animated avatars are being retired |
| Live information | Can look things up while talking |

Sources: [felloai](https://felloai.com/grok-voice-mode/), [jingrey](https://jingrey.com/tools/grok-ai-voice-mode-limits-on-supergrok/), [layer3labs](https://www.layer3labs.io/guides/grok-companions-explained), [Common Sense Media](https://www.commonsensemedia.org/sites/default/files/ai-ratings/csm-ai-risk-assessment-grok-01222026.pdf).

## Where Kizzy is today (measured)

| | Today |
|---|---|
| End of your speech to her first words | 2.4-3.1 s |
| Wait before she decides you finished | 0.65 s of silence |
| Voice | Cloned, but each phrase is generated whole before it plays |
| Brain | Phi-4 mini, 3.8B |
| GPU | T4 (2018 hardware), 16 GB |
| Memory in a call | Neocortex, skills, examples. **Passages from your ingested books and links are not looked up in voice yet** |
| After a call | Only "Remember..." lines are kept |

**You can beat Grok on:** her own cloned voice, your Neocortex, and your vernacular.
**You are unlikely to match:** its infrastructure, instant start from off, or a single speech-to-speech model.

## The upgrades

Time savings and targets are estimates until measured.

### Phase 1: speed (target about 1 s to first sound)

| # | Upgrade | Why | Estimated gain |
|---|---|---|---|
| 1 | Move to a 24 GB A10G | Much faster than the T4 at every step | Faster reply and memory loading |
| 2 | Turn detection (Pipecat Smart Turn v3) with 0.3 s silence | Answers sooner without cutting your pauses | about 0.3 s |
| 3 | Transcribe while you are still talking | Text is ready when you stop | about 0.3 s |
| 4 | Streaming voice: trial [Qwen3-TTS](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-Base) (Apache 2.0, cloning) against Chatterbox | Sound starts before the phrase is finished | about 0.5-1 s |
| 5 | Trim the voice-call prompt; keep it cached | Faster connect and replies | seconds on connect |

Qwen3-TTS's advertised 97 ms is a lab figure. Keep whichever sounds better to you.

### Phase 2: sounding human

| # | Upgrade |
|---|---|
| 6 | Emotion and delivery per mode: tone, pace, laughs, sighs |
| 7 | A larger conversation model (24 GB holds roughly 12B beside voice and transcription). You choose it |
| 8 | Smarter interruption: a cough or "mm-hm" does not stop her; a real interruption does |
| 9 | Your real examples, at least 30 pairs, from your own writing |

### Phase 3: memory that Grok does not have for you

| # | Upgrade |
|---|---|
| 10 | Look up your ingested sources during a call |
| 11 | After each call, summarize it into It Happened To Me for you to review |
| 12 | Know how long since you last talked |
| 13 | Save call transcripts into your chat history |
| 14 | Transcribe your audio and video uploads on the GPU so nodes learn from them |

### Phase 4: optional

Live web lookup (your words would leave your private setup), and a trial of a true full-duplex model, which would not use your cloned voices.

## Cost

| GPU | Memory | Per hour | 4 h a day, 30 days | Always on, 30 days |
|---|---|---|---|---|
| T4 (now) | 16 GB | $0.40 | $48 | $288 |
| L4 | 24 GB | $0.80 | $96 | $576 |
| A10G small (recommended) | 24 GB | $1.00 | $120 | $720 |
| L40S | 48 GB | $1.80 | $216 | $1,296 |

## Before subscribers use it

Adult content for paying users needs real age verification and AI disclosure. Several US states, Louisiana among them, require age checks for adult sites. Get this confirmed by a lawyer before launch.

## Order of work

1. Phase 1, measuring each change.
2. You compare the two voices by ear.
3. Phase 3 items 10 and 11.
4. Phase 2.
