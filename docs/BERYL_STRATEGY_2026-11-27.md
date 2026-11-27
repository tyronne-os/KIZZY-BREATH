# Beryl Labs strategy, 27 November 2026: what Vultr changes

Covers Kizzy IDE, Beryl Grid, Beryl Live Humans, Kizzy Neocortex and Beryl Vanity.
Based on a walk through the Vultr console, its Marketplace and use policy, and the repo, all on 2026-11-27.
Not legal advice. No keys in this file.

## 1. Yesterday versus today

| | Yesterday | Today, with Vultr |
|---|---|---|
| GPU time | 40 free ZeroGPU minutes a day; Kaggle T4s never reached green | About 149 hours of a 48 GB L40S, or 104 of an 80 GB A100, on $250 credit |
| Control | Shared slices; sessions cut off; no root | A whole GPU with root, for as long as we pay |
| Big models | Wan 14B only through ZeroGPU; Kandinsky Pro only on paid HF Jobs (blocked by 402) | Both fit one card we control (Pro on A100 80 GB: fit and speed still to measure) |
| Kizzy's brain | 3B to 3.8B models on the laptop | 24-32B models fit a 48 GB card for heavy work |
| Text to image | `storyville-images` Space broken | Vultr Marketplace has a one-click **ComfyUI** image (app 1243, Ubuntu 24.04) |
| Running cost control | None needed (free) or HF per job | API create and destroy; preflight lamps already built |
| Credibility | Laptop and free tiers | Data centers with SOC 2, ISO 27001 and NIST 800-53 artifacts listed in the console |

What did **not** change: $250 is a test budget, not a product budget. A server bills while it exists.
Nothing here serves paying customers yet.

## 2. The finding that shapes everything: Vultr's use policy

Vultr's AUP (vultr.com/legal/use-policy, read 2026-11-27) bans content that is "obscene … or otherwise
objectionable", and bans reselling access without written permission.

So:
- **Vultr is for Beryl Labs work:** Kizzy IDE, Neocortex, Beryl Grid, Live Humans engineering, and
  non-explicit Beryl Vanity renders (portraits, Storyville atmosphere, dressed Lulu scenes).
- **Explicit 2nd-Nut generation does not go on Vultr.** Moving it there risks losing the account and the
  credit. Hugging Face's content policy also applies to private Spaces. Before any explicit rendering at
  scale, choose a host whose terms allow adult content, in writing.
- This split matches the company structure already in Kizzy's mission tree: Beryl Labs and 2nd-Nut are
  separate companies. Keep their infrastructure separate too.

## 3. What each product gains

### Kizzy Neocortex
1. **Nightly consolidation on a big model.** Rent an L40S for about an hour, run a 24-32B model over the day's
   chats and journal: fill the empty trees (taste, innerVoice, secrets), check leaves for duplicates and
   contradictions, and build the `graph` (it has 0 nodes and 0 edges today). About $2 a run.
2. **Real embeddings for recall.** Today relevance is shared words. Embed every leaf once on the GPU and
   keep the vectors locally; recall then runs on the laptop for free.
3. **Fact-check her expertise tree** against `beryl-vanity/HANDOFF.md` (it teaches CFG and negative
   prompts that do nothing on our distilled engines).
4. **Evaluation set.** 50 fixed prompts, scored before and after each change, so we know she improved.
5. The memory file itself stays on the laptop. Only the job's text goes to the server, and the server is
   destroyed after.

### Beryl Vanity
1. **Fix text to image today** with the Marketplace ComfyUI image instead of repairing the Space.
2. **Standard without quotas:** Wan 2.2 14B on an L40S, no daily cap, no `xlarge` double counting.
3. **Flagship at half the price:** Kandinsky 6 Pro on an A100 80 GB at $2.40/h versus the H200 at $5/h,
   if it fits. One measured test decides.
4. **Character LoRAs:** train one LoRA per colleague (Lulu first) for a consistent face across clips.
   This was impossible on free tiers.
5. **Batch the clip library** in one sitting instead of 8 clips a day.

### Beryl Live Humans (the 4D tier)
- First real prototype: speech in, Kizzy's voice out, a talking face rendered on one L40S, with latency
  measured end to end. Single viewer, private.
- Live voice moves off the paused HF Space onto the same server, with an 8-12B conversational brain
  (the handoff names the 3.8B brain as the weak link).
- Serving many users is a later, separately budgeted step.

### Beryl Grid
- A **reference deployment** for demos: Kubernetes on Vultr, Neocortex as a service, audit logging,
  private networking (VPC), keys locked to known IPs.
- Use the data center attestations in the console to show we build on audited infrastructure.
- **Limit:** defense work usually needs FedRAMP or DoD impact-level hosting. I have not checked whether
  Vultr has either. Do not claim it.

### Kizzy IDE
- A **Compute** panel: preflight lamps (done), then Start with a price, a running-cost meter, auto-destroy
  and a Destroy button.
- Jobs, not servers: "consolidate memory", "render these 6 shots", "benchmark Flagship". Each job starts a
  server, does one thing, saves the results and destroys the server.

## 4. Budget for the $250

| Item | GPU | Hours | Cost |
|---|---|---|---|
| Wiring test | A16 | 1 | $0.50 |
| ComfyUI text to image, Vanity benchmarks | L40S | 6 | $10 |
| Neocortex consolidation and embeddings | L40S | 4 | $7 |
| Live voice and face prototype | L40S | 6 | $10 |
| Flagship fit test | A100 | 3 | $7 |
| Lulu LoRA (non-explicit training set) | L40S | 6 | $10 |
| Clip library | L40S | 50 | $84 |
| Reserve, including forgotten-server risk | | | $121 |

## 5. Order of work

| When | Step |
|---|---|
| Today | P2: SSH key, firewall, setup script, auto-destroy (free). Turn on Vultr 2FA. |
| Nov 28 | A16 wiring test, then ComfyUI image on L40S: text to image works again. Vanity benchmarks. |
| Nov 29 | Clip library renders (non-explicit). First Neocortex consolidation run. |
| Nov 30 | Live voice on L40S with a bigger brain; site walkthrough with pre-rendered media. |
| Dec 1 | Private prototype shown. |
| After | Flagship on A100, Lulu LoRA, Live Humans face prototype, Grid reference deployment. |

## 6. Account facts (console, 2026-11-27)

- Limits: 30 instances, **$1,000 a month** maximum instance cost. An 8-GPU H100 box would need an increase.
- API: one key, "KIZZY STORYVILLE", expires 2027-01-01. Access list has one IPv4 /32; "any IPv4" and
  "any IPv6" are not enabled.
- **Two-factor authentication is off.** Turn it on: the account has a card and $250 attached, and Kizzy's
  desktop control can reach a logged-in browser. 2FA is also required for Vultr's Free Tier program.
- Products available: Cloud GPU, Bare Metal, Kubernetes (v1.35-1.37), Serverless Inference
  (OpenAI-compatible; $0.55 in / $2.75 out per million tokens per Vultr's docs, model list not checked),
  Object Storage (from $6 a month archival, $18 standard), Block Storage, File System (beta),
  Container Registry, Databases, Load Balancers, CDN, VPC, Firewall, Snapshots, Startup Scripts.
- Marketplace ML images: ComfyUI, InvokeAI, MLDev, Miniconda, Video2x, Vultr Broadcaster (headless OBS),
  Owncast (self-hosted streaming).
- Tools: vultr-cli v3.11.0 (Aug 2026), govultr v3.34.0, @vultr/vultr-node 2.8.0. None installed;
  Kizzy calls the REST API directly, which needs no SDK.
