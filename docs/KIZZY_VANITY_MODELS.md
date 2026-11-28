# Kizzy Vanity: the models (updated 2026-11-28)

| Name | Engine today | Cost | Sound | Largest frame | Use it for |
|---|---|---|---|---|---|
| **Kizzy Loft** (Floor) | Kandinsky 6 Lite | free, Hugging Face ZeroGPU | yes | 864×480, 480×864, 640×640 | finding the shot, drafts with dialogue |
| **Kizzy Château** (Mid) | Wan 2.2 image-to-video | free, Hugging Face ZeroGPU | no | about 480p; 640×640 square | moving a picture you love while keeping her face sharp |
| **Kizzy Highclere** (Top) | Kandinsky 6 Pro + upscaler | paid job, RTX PRO 6000 $2.75/h, cap $3.50/h | yes | 1920×1080, 1080×1920, 1440×1440 | hero shots and close-ups |

Name a model in the prompt: `[loft]`, `[chateau]`, `use highclere`. Nothing named means Loft.
Every shot is 5 seconds at 24 frames a second. Free renders stop at 30 seconds each; Highclere at 2 minutes.

## Round one, 2026-11-28 (one master portrait, one prompt, one seed)
- Loft: 56 seconds. Softer; kept the gentle smile and gave sound; eyes slightly darker.
- Château: 104 seconds. Noticeably sharper and very close to her face; changed the small smile into a broad one; silent.
- One shot each: a first look, not a verdict. Highclere not yet run on this portrait.

## Master picture
Keep one clean, sharp portrait per character and start every shot from it. A render from words alone invents a new face.

## GPU rules
- Loft: keep the free Hugging Face GPU option first. A rented GPU is only the fallback (not built for Loft).
- Highclere: paid, waits for confirm, capped at $3.50 an hour.
- Other rented GPUs: capped at $0.80 an hour. Computer use and chat models stay on NVIDIA.
