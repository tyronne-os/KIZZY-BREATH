# Kizzy Vanity (Kizzy Diffusion): the estates and their models (updated 2026-11-28 12:50 CST)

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
- Loft: its own A16 is built (estate bar, Hi Bebe, $0.47/h). The free Hugging Face Space remains for the left Render when
  no server is up.
- Highclere: paid, waits for confirm, capped at $3.50 an hour.
- Other rented GPUs: capped at $0.80 an hour. Computer use and chat models stay on NVIDIA.

## Own-server wiring (2026-11-28 12:50 CST)
| Estate | Model id | Server |
|---|---|---|
| Loft | `kandinskylab/Kandinsky-6.0-Lite-distill-5s-Diffusers` @ `4c487e8` | A16, `/api/loft-gpu` |
| Château | `Wan-AI/Wan2.2-I2V-A14B-Diffusers` | none yet |
| Highclere | `kandinskylab/Kandinsky-6.0-Pro-distill-5s-Diffusers` + `Kandinsky-6.0-VSR-2.0-distilled2steps-Diffusers` | A100, `/api/highclere-gpu` |

The table above describes the hosted routes; the estate bar and gold node use only the own servers.
