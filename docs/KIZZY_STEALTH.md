# KIZZY STEALTH

Two rules: leave no data or billing on a rented server, and never expose the home network.

| Rule | How it is enforced | State |
|---|---|---|
| Copy files home first | `server/vultr-live.mjs` copies `/root/kizzy-out` and `/root/SwarmUI/Output` to `~/vault/renders/` and checks each file before destroying | built, tested with a fake server only |
| Destroy, never stop | every stop path destroys; idle and session limits | built |
| Storage left behind | snapshots and block volumes are listed after a destroy | built |
| A failed copy | the server is kept and Kizzy says so; "destroy it anyway" overrides; the session limit (max 4 h) still destroys, because it is the money cap | built |
| Home network | `ufw` on, services on 127.0.0.1, containers published on loopback | check with the command below |
| Public relay over WireGuard | needed only when a site goes public | not built; nothing of yours is public today |

```bash
cd ~/KIZZY-BUILDER-LOCKED && node tools/stealth-check.mjs
```

Notes for this laptop: Kizzy's IDE is on port 8099 (8080 is the local model engine). The watchdog runs on the laptop, so if
it sleeps, a server keeps billing: check the Vultr console.
