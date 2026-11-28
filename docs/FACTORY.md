# Kizzy factory: self-hosting in minutes (2026-11-27)

Foundation: **Podman + Caddy + WireGuard on Ubuntu 24.04**, driven by `tools/factory.mjs`. No web dashboard and no
third-party control panel, so there is no admin login for anyone to attack.

## Quick start
```bash
cd ~/KIZZY-BUILDER-LOCKED
node tools/factory.mjs plan
node tools/factory.mjs up relay --confirm 5
node tools/factory.mjs status
node tools/factory.mjs push relay ~/path/to/website
node tools/factory.mjs down relay
```

| Recipe | Server | About | What you get |
|---|---|---|---|
| `relay` | vc2-1c-1gb | $5/month | HTTPS website from a folder you push, WireGuard to reach it privately |
| `claw` | vc2-2c-4gb | $20/month | Your own OpenClaw, no public ports; `key claw`, then `tunnel claw` |
| GPU | A16 | $0.47/hour | Kizzy Live (voice only): ask Kizzy, she quotes first |

A domain: `up relay --confirm 5 --domain example.com`, after pointing its DNS at the server (Vultr DNS is free).
Private tunnel after `status` shows ready: `sudo wg-quick up ~/.config/kizzy/factory/wg-relay.conf`.

## Rules built in
- Nothing is rented unless you type the price. `down` destroys and checks.
- SSH is open only to this computer's address. If your home address changes, destroy and create again.
- No private key or token goes into the server's start-up data.

## Why this foundation
| Option | Verdict |
|---|---|
| Podman + Caddy (chosen) | Rootless-capable, no Docker, no panel, few moving parts |
| Coolify / Dokploy | Friendly dashboards on Docker; both had serious security flaws disclosed in 2026 |
| Kamal | Clean record, but built on Docker |
| k3s | Right for many servers; too much for one or two |

Vultr's marketplace also offers WireGuard, NetBird Server, OpenClaw, Coolify, ComfyUI, k3s, Forgejo and MinIO.

## Not yet proven
No factory server has been created for real. The first `up` is the test.

## Sources
- https://docs.vultr.com/vultr-firewall
- https://cloudzy.com/blog/coolify-vs-dokploy/
- https://pethost.dev/blog/coolify-vs-dokploy-vs-caprover-vs-dokku/

**Color rule (owner):** every page uses the Vanity dark purple scheme. New pages link `/style.css` and use its variables.
**Reach rule (owner):** every new section is added to `SECTIONS` in `web/kizzy-agent.js` so Kizzy and her team can open it.
