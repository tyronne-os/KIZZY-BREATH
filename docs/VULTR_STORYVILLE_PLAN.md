# Storyville on Vultr: wiring, preflight and plan

Written 2026-11-27. No keys or card details belong in this file.

## 1. Facts (read from console.vultr.com, 2026-11-27)

Account: Beryl Labs. Credit $250.00, charges $0.00, no instances. A card is on file.

| GPU | VRAM | $/hr | Hours in $250 | Use |
|---|---|---|---|---|
| A16 (`vcg-a16-6c-60g-16vram`) | 16 GB | 0.471 | about 530 | Prove the wiring |
| L40S (`vcg-l40s-16c-180g-48vram`) | 48 GB | 1.671 | about 149 | Main render card |
| A40 (`vcg-a40-24c-120g-48vram`) | 48 GB | 1.712 | about 146 | L40S fallback |
| A100 (`vcg-a100-12c-120g-80vram`) | 80 GB | 2.397 | about 104 | Flagship trial |
| GH200 bare metal | 96 GB | 1.990 | about 125 | ARM CPU; skip for now |

- A stopped instance is still billed. Only destroying it stops charges
  ([Vultr docs](https://docs.vultr.com/support/platform/billing/are-stopped-instances-still-billed-on-vultr)).
- An L40S left running costs about $40 a day: the whole credit in about 6 days.
- API: `https://api.vultr.com/v2`, `Authorization: Bearer <key>`. Instances accept `user_data` (cloud-init),
  `sshkey_id` and `firewall_group_id`.

**Not verified:** whether the credit expires or covers GPUs; whether this account needs approval for GPU plans;
live stock in a region; Vultr's rules on adult content (their policy page refused an automated read).

## 2. Wiring

```
Kizzy Builder (this laptop)
  |-- Vultr API (key in ~/.config/kizzy/providers.json, never sent to the browser)
  |      create / status / DESTROY
  |-- SSH tunnel:  127.0.0.1:18434 -> server 127.0.0.1:11434 (chat)
  |                127.0.0.1:18188 -> server 127.0.0.1:8188  (ComfyUI)
Vultr GPU server
  |-- firewall: port 22 from this laptop's IP only
  |-- Ollama and ComfyUI listen on 127.0.0.1 only
  |-- cloud-init installs pinned versions, then writes /var/lib/storyville/ready.json
```

- No ngrok or Cloudflare: nothing is exposed to the public internet.
- The Vultr API key never goes onto the server.
- Kaggle stays as the free second backend: `storyville.backend = vultr | kaggle`.
- Outputs are copied back over SSH to `diffusion/outputs/`, so the existing vault backup picks them up.
- Models download on each new server at first. Measure the time before paying for storage.

## 3. Preflight lamps

Each lamp is a real check, never a timer. Lamps 1-6 are free and run before Start is enabled.

| # | Lamp | Green when |
|---|---|---|
| 1 | Key | `GET /v2/account` answers |
| 2 | Credit | credit covers the chosen session length |
| 3 | No stray server | no `storyville`-tagged instance already exists |
| 4 | SSH key | this laptop's public key is registered |
| 5 | Firewall | group allows only port 22 from the current IP |
| 6 | Capacity | the chosen GPU is available in the chosen region |
| -- | **Start** | owner confirms GPU, $/hr and auto-destroy time |
| 7 | Server | instance reports active and running |
| 8 | SSH | login works and the tunnel is open |
| 9 | Setup | `ready.json` exists; on failure show the last log lines |
| 10 | GPU | `nvidia-smi` lists the card |
| 11 | Chat | Ollama answers through the tunnel |
| 12 | Render | ComfyUI answers through the tunnel |

States stay `off | starting | partial | ready | fault`. A separate **BILLING** lamp is lit whenever a server
exists, with running cost and a Destroy button. A fault names the failed lamp.

## 4. Cost guards

1. Nothing starts on its own. Every Start is a click that shows the price.
2. Default auto-destroy after 1 hour; extending is a click.
3. IDE startup lists existing servers and warns.
4. The timer lives on this laptop: if it sleeps or loses internet, billing continues.
   Keep it awake during a session and check the console afterwards.
5. Kizzy must not be able to create servers on her own (her `computer` permission can drive a logged-in console).

## 5. Phases

| Phase | Work | Cost | When |
|---|---|---|---|
| P0 (owner) | Create API key, allow this IP, save it in Providers; set a billing alert; read the use policy; check credit expiry | free | Nov 27 |
| P1 | `server/vultr.mjs` (read-only) and lamps 1-6 | free | Nov 27 |
| P2 | SSH key, firewall group, cloud-init script, Destroy button and timer, tested against a fake API | free | Nov 27 |
| P3 | First boot on A16, lamps 7-12, destroy, confirm it is gone | under $1 | Nov 28 |
| P4 | L40S: Kandinsky Lite, Wan 2.2, a text-to-image model; measure time and cost per clip | about $5-10 | Nov 28 |
| P5 | Render the Lulu clip library | set a budget first | Nov 29-30 |
| P6 | Flagship trial on A100 80 GB (fit and speed unmeasured) | set a budget first | after Dec 1 |

## 6. Status

2026-11-27: **P1 built** (`server/vultr.mjs`, `web/vultr.js`, VULTR button, `GET /api/vultr/preflight`), read-only.
Live result: lamps 1, 2, 3 and 6 green; 4 (no SSH key on this laptop) and 5 (no firewall group) await P2.
Plan list (use `type=all`; `type=vcg` returns only L40S sizes): A16 in ewr, ord, atl, lhr, fra, sjc, nrt, sgp, blr;
L40S in atl; A100 in ewr; A40 in lax, lhr, fra.

## 7. Open items found along the way

- `/api/kaggle/status` returns the Kaggle and ngrok keys to the browser unmasked.
- Dates for P3-P5 assume GPU capacity is open to this account.
