# Storyville security and file plan (written 2026-11-27)

Lulu White is on hold until 2026-12-15. Nothing here is public yet. Not legal advice: get a lawyer before launch.

## The shape: push out, never let the public in

```
 HOME LAPTOP (private)                         PUBLIC RELAY (rented, holds nothing secret)
 render -> ~/vault/storyville/incoming         Caddy (HTTPS) + age check
           review -> approved                  static copies of published files only
           publish -> published  ----push----> contact and takedown form
 no open ports at home          <-- WireGuard, used only by you to administer the relay
```

If the relay is broken into, the attacker gets files that were already public. Your home address, memory, chats,
keys and unapproved renders are never on it.

## Files (built)

```bash
cd ~/KIZZY-BUILDER-LOCKED
node tools/storyville-vault.mjs add diffusion/outputs/clip.mp4
node tools/storyville-vault.mjs list
node tools/storyville-vault.mjs approve <id> --character "Name" --adult-invented --reviewed-by TJ
node tools/storyville-vault.mjs publish <id>
node tools/storyville-vault.mjs takedown <id> "reason"
node tools/storyville-vault.mjs verify
```

Publishing makes a copy with private metadata removed and the line "Digital character, not a real person."
The approval records who reviewed it and that the character is an invented adult. Keep these records.

## Backups (do this yourself; the passphrase is yours alone)

```bash
tar -czf - -C ~ vault | gpg --symmetric --cipher-algo AES256 -o /media/$USER/USB/vault-$(date +%F).tar.gz.gpg
```

## Tool choices, all free and open source

| Need | Pick | Why | Later, if needed |
|---|---|---|---|
| Admin tunnel | Plain WireGuard (`apt install wireguard`) | Fewest moving parts, nothing extra to patch | NetBird or Pangolin for a team |
| HTTPS in front | Caddy | Automatic certificates | |
| Blocking attackers | CrowdSec (MIT) | Reads logs, bans bad addresses | BunkerWeb (AGPL) as a full web firewall |
| Scraper bots | Anubis (MIT) | Proof-of-work challenge | |
| Public inquiry form | Self-hosted, with a proof-of-work check, rate limit, no file uploads, no tracking | ALTCHA is a candidate; not researched yet | |

Pangolin is worth a look only if you must reach a service that lives at home. This plan avoids that.

## Public inquiries
- One form and one address used only for this, never your personal ones.
- A separate, clearly labelled "report or remove content" path, checked daily. US federal law (TAKE IT DOWN Act)
  requires removing reported non-consensual intimate images, including copies, within 48 hours.
- Collect the least possible: no home address, no phone, delete old messages on a schedule.

## Legal gates before anything public
- Many US states (a Nov 2026 guide counts 27, Louisiana's approach among them) require age verification on adult sites.
- Chat companions face new state rules on disclosure and minors (California SB 243 and others).
- Adults only; no real person's likeness without consent; every character invented.
- Your wording policy avoids a certain term; some laws and bills require a specific disclosure. Have the lawyer check yours.

## Hosting: the open problem
Most budget hosts ban adult content. A few allow lawful adult material on a VPS with conditions (ServerPoint requires
prior written approval). No host was confirmed to allow digitally generated adult content, and no free relay was
confirmed to allow it. Before paying: read the host's policy and get a written yes. Vultr bans obscene content, so
it stays a private development server only. Until there is a relay, nothing goes public.

## Sources
- WireGuard tools compared: https://hashnode.com/posts/self-hosted-vpn-in-2026-wireguard-headscale-netbird-and-more-compared/6a1c3629bbf6e683817a483e
- Pangolin: https://contabo.com/blog/what-is-pangolin/
- Web firewalls: https://dev.to/carrie_luo1/the-best-self-hosted-web-application-firewalls-wafs-in-2026-4gnj
- Host policies: https://serverpoint.com/en/policies/aup , https://v.ps/aup
- Age verification tracker: https://closednetwork.io/us-age-verification-laws-live-tracker/
- Companion rules: https://www.multistate.us/insider/2026/4/30/state-childrens-online-safety-laws-expand-beyond-social-media-in-2026
