# Beryl Labs master plan: infrastructure and the Beryl model line

Planning only. No code until approved. Written 2026-11-27.

## Context

TJ wants a master plan to launch Beryl Labs as an AI engineering company the efficient way: infrastructure,
a line of Beryl models, and a path modeled on Anthropic's, from startup to public listing.

Where we stand today:
- **Assets:** Kizzy Builder IDE (local), Kizzy Neocortex (persistent memory and emotion architecture,
  single-user), Beryl Vanity (routing studio over open video models), Vultr account with $250 credit and
  read-only preflight lamps, Hugging Face Pro, private GitHub, 2nd-Nut as a separate adult company.
- **Constraints:** one founder plus AI agents, no outside capital yet, $250 GPU credit. Vultr's use policy
  bans obscene content. Kizzy runs a 3-4B local model. Neocortex is not built for other people's data.
- **Mission per Kizzy's mission tree:** Beryl Labs sells trust, infrastructure and intelligence to institutions
  (Beryl Grid, defense pivot). 2nd-Nut sells intimacy and memory to adults.

## 1. What Anthropic actually did, and what transfers

Facts (public record; IPO details from news reports, not yet checked against SEC EDGAR):

| Year | Anthropic | Lesson for Beryl Labs |
|---|---|---|
| 2021 | Founded by a team of experienced researchers; incorporated as a **Public Benefit Corporation**; a large Series A | Pick the legal form early. A Delaware PBC fits "trust" positioning |
| 2022 | Research before product: Constitutional AI, interpretability, safety papers | Publish early. Credibility with institutions comes from public work |
| 2023 | Claude launched **API-first to businesses**, not as a consumer app first; Responsible Scaling Policy | Sell to enterprises first; write a safety policy before you need one |
| 2023-25 | Strategic cloud partners supplied compute in exchange for investment (Amazon, Google) | Compute comes through partners and programs, not cash |
| 2024-25 | Each model family in tiers (Haiku, Sonnet, Opus); Claude Code made developers the growth engine | Ship a model **family** in sizes; developer tools drive adoption |
| 2026 | S-1 filed 26 Oct 2026, Nasdaq ticker "ANT" reported; pricing details conflict across sources | A listing comes after years of audited revenue, governance and compliance |

**What does not transfer:** Anthropic trained frontier models from scratch with billions of dollars of
compute. Beryl Labs cannot, and does not need to. The efficient path is to **build on open-weight base
models**, own the data, memory, post-training and product, and earn the right to train bigger later.

## 2. The Beryl model line (recommended)

Name the family the way Anthropic tiers Claude, but every Beryl model starts as a licensed open-weight base
model plus Beryl's post-training and the Neocortex.

| Model | What it is | Base (choose by license) | Where it runs | First build |
|---|---|---|---|---|
| **Beryl Spark** | Small, fast, local | 3-8B open model | Laptop, edge, air-gapped | Distill and fine-tune on Kizzy data (LoRA) |
| **Beryl Core** | Main assistant model | 24-32B open model | One 48-80 GB GPU | LoRA, then preference tuning |
| **Beryl Grid** | Institutional build of Core | Same as Core, hardened | Customer cloud or on-prem | Audit logs, evals, red-team, no external calls |
| **Beryl Neocortex** | Memory layer, not a model | Embedding model + graph | Beside any Beryl model | Productize what Kizzy already runs |
| **Beryl Vanity** | Visual and video stack | Kandinsky 6, Wan 2.2 (MIT, Apache-2.0) | GPU servers | Character LoRAs, routing, finishing |
| **Beryl Voice / Live** | Speech, voice and face | Whisper, Chatterbox, talking-head model | One GPU per live session | Latency-measured prototype |

### Names: the Beryl Gems (chosen 2026-11-27)

Emerald, aquamarine, heliodor, goshenite, morganite and red beryl are all varieties of the mineral beryl,
so every name belongs to the brand. Sizes rise with rarity, the way Claude runs Haiku, Sonnet, Opus.

| Working name | Product name | Legend it borrows |
|---|---|---|
| Spark (3-8B) | **Beryl Goshenite** | Clear beryl, once cut into early spectacle lenses |
| Core (24-32B) | **Beryl Aquamarine** | The sailors' talisman of calm seas |
| Flagship (largest) | **Beryl Emerald** | Cleopatra's emeralds, the Emerald City |
| Future frontier tier | **Beryl Red** (red beryl) | Rarer than diamond |
| Neocortex (memory) | **Beryl Emerald Tablet** | The Emerald Tablet, said to hold all knowledge |
| Live Humans (4D) | **Beryl Icon** | |
| Voice | **Beryl Siren** | The voice that draws sailors in |
| Kizzy IDE | **Beryl Atelier** | The jeweller's workshop |
| Vanity | **Beryl Vanity** (kept) | |
| Grid | **Beryl Grid** (kept) | Defense buyers read restraint as credibility |

Before using any name publicly: run a trademark search (USPTO, classes 9 and 42) and check domains.
Kizzy stays Kizzy; she is the colleague, not a product.

Rules for every model:
1. **License check first.** Only bases whose licenses allow commercial use and derivatives. Record each
   license and pinned revision, as Beryl Vanity already does (`beryl-vanity/HANDOFF.md`).
2. **Model card per release:** base, data, evals, known limits, intended use.
3. **Evals before claims.** A fixed evaluation suite per model; nothing ships without before-and-after scores.
4. **Separate lines for the two companies.** Beryl Labs models stay professional and institutional. Any
   adult-tuned variant belongs to 2nd-Nut, is trained and hosted separately, under terms that allow it.

## 3. Infrastructure, in three tiers

### Tier A: now to first revenue (0-6 months, under $5k)
- **Dev:** Kizzy Builder on the laptop; GitHub as source of truth; Hugging Face private repos for weights.
- **Compute:** Vultr on demand, one job at a time, auto-destroy; Hugging Face ZeroGPU for free demos.
  The preflight lamps already built are step one.
- **Storage:** Vultr Object Storage (from $18/month) for datasets and checkpoints; HF private datasets for releases.
- **Training stack:** open-source fine-tuning tools on a single L40S or A100 (LoRA, QLoRA). A 32B LoRA fits
  one 80 GB card; full fine-tunes of 32B+ do not.
- **Serving:** one GPU server running an open inference server with an OpenAI-compatible API, behind
  an authenticated gateway. Kizzy already speaks this format.
- **Security baseline:** 2FA everywhere, API keys locked to IPs, secrets never in repos, Kizzy's desktop
  control off for untrusted work.

### Tier B: first customers and seed round (6-18 months)
- **Kubernetes** (Vultr offers managed v1.35-1.37) for serving with autoscaling to zero when idle.
- **Separate environments:** dev, staging, production; separate accounts for Beryl Labs and 2nd-Nut.
- **Observability:** logs, cost per request, latency, eval dashboards.
- **Compliance start:** SOC 2 Type 1 readiness; data-processing agreements; a written Responsible Scaling
  style policy ("Beryl Safety Policy").
- **Neocortex multi-tenant:** per-user encryption, consent, export and delete. Required before any
  outside user's memories are stored.

### Tier C: institutional scale (18 months+)
- **Beryl Grid deployments** in customer environments (on-prem and government cloud).
- **Government hosting:** FedRAMP or DoD impact-level authorized clouds for defense work. Vultr's status
  there is unverified; plan for a partner cloud that has it.
- **Reserved capacity** and multi-node training only once revenue justifies it.
- **SOC 2 Type 2, ISO 27001**, audited financials: prerequisites for large contracts and, eventually, a listing.

## 4. Company path, startup to listing

| Stage | Gate to pass | Main work |
|---|---|---|
| 0. Formation (now) | Legal entities separated | Beryl Labs as Delaware PBC (talk to a lawyer); 2nd-Nut separate; IP assigned to the company; trademarks for "Beryl" |
| 1. Proof (0-6 mo) | Beryl Core v0.1 beats its base model on our evals; one paying pilot | Release Spark and Core v0.1; publish one technical report on Neocortex; join NVIDIA Inception and apply to cloud credit programs |
| 2. Seed (6-12 mo) | $10-50k monthly revenue or signed pilots | Raise seed; hire 2-4 (ML engineer, infra, security, sales) |
| 3. Series A (12-24 mo) | Repeatable sales; SOC 2 | Beryl Grid pilots with institutions; Vultr Startup Program (reported as Series A gated, up to $100k credits) |
| 4. Growth (2-5 yr) | Large contracts, audited revenue | Strategic compute partner; train larger Beryl models |
| 5. Listing (5+ yr) | Years of audited revenue, independent board, controls | IPO readiness; Anthropic took about five years from founding to S-1 |

## 5. First 90 days (concrete)

| Weeks | Deliverable |
|---|---|
| 1 | Finish Vultr P2/P3 (SSH, firewall, auto-destroy, first A16 test). 2FA on all accounts. Lawyer consult on entities |
| 2 | Pick bases for Spark and Core by license; write the Beryl eval suite (50-200 prompts); dataset plan from Kizzy chats with consent rules |
| 3-4 | Beryl Spark v0.1: LoRA on L40S; evals; model card; private HF release |
| 5-6 | Beryl Core v0.1 on A100 80 GB; serving endpoint with auth; Kizzy switches to it |
| 7-8 | Neocortex technical report and demo; Beryl Vanity Lulu LoRA (non-explicit) |
| 9-12 | Pilot offer for one institution; NVIDIA Inception and credit program applications; seed deck |

**Budget for 90 days:** GPU about $600-1,500 (several LoRA runs and evals, serving during demos),
storage about $60, legal and formation about $2-5k. The $250 Vultr credit covers weeks 1-4.

## 6. Decisions TJ needs to make

1. Delaware PBC or another form for Beryl Labs (lawyer).
2. Which base models for Spark and Core (I will shortlist by license and eval scores in week 2).
3. Bootstrap until revenue, or raise a pre-seed now.
4. Where 2nd-Nut hosts adult generation (a provider whose terms allow it in writing).

## 7. Risks I see

- **Overreach:** "train our own frontier model" burns money with no product. Mitigation: open-weight bases first.
- **Defense claims:** do not say "DARPA-grade" or "billion-dollar contract" to investors until there is a signed agreement.
- **Mixing companies:** adult content near the institutional brand would hurt Beryl Grid. Keep accounts, repos, domains and hosting separate.
- **Data:** training on chats with Kizzy is fine for TJ's own data; anyone else's needs consent and deletion rights.
- **Forgotten servers:** every GPU job auto-destroys; billing lamp always visible.

## 8. How we check progress

- Each model release: eval scores against its base, published model card, license record.
- Each infrastructure tier: cost per hour and per request recorded; no orphaned servers (preflight lamp 3).
- Each company stage: the gate in section 4 met before moving on.

## Sources
- Anthropic IPO: [CNBC live updates](https://www.cnbc.com/2026/10/26/anthropic-ipo-live-updates-ai-s-1-filing.html), [Yahoo Finance](https://finance.yahoo.com/technology/live/anthropic-ipo-live-updates-frontier-ai-lab-discloses-revenue-and-risks-in-highly-anticipated-s-1-filing-141702607.html), [Built In](https://builtin.com/articles/anthropic-ipo-filing-s1)
- Credits: [Better Stack startup credit programs](https://betterstack.com/community/comparisons/best-startup-cloud-credit-programs/), [Spheron free GPU credits](https://www.spheron.network/blog/free-gpu-cloud-credits-2026/)
- Fine-tuning cost: [Spheron LoRA vs full fine-tune](https://www.spheron.network/blog/lora-vs-full-fine-tuning-cost-gpu-hours-for-a-70b-model-2026/), [Spheron VRAM requirements](https://www.spheron.network/blog/gpu-vram-requirements-fine-tune-llm-2026/)
