"""Print the Storyville tunnel addresses for the running Kaggle backend, as JSON.

Primary:  reads runtime/tunnel_info.json from the private HF Hub vault (AIBRUH/beryl-vanity-vault).
          The notebook publishes this on start when HF_TOKEN is set.
Fallback: returns {"ok": false} with an explanation.

Usage: KAGGLE_KEY=... python3 tools/kaggle_tunnels.py <owner>/<slug>
  KAGGLE_KEY is also used as the HF token (same account / org secret).
  Pass HF_TOKEN separately if they differ.
"""
import json
import os
import re
import sys
import time
import urllib.request

VAULT_REPO = "AIBRUH/beryl-vanity-vault"
VAULT_PATH = "runtime/tunnel_info.json"


def hf_download(hf_token: str) -> dict | None:
    url = f"https://huggingface.co/datasets/{VAULT_REPO}/resolve/main/{VAULT_PATH}"
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {hf_token}"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.load(r)
    except Exception:
        return None


def main():
    owner, slug = sys.argv[1].split("/", 1)
    hf_token = os.environ.get("HF_TOKEN") or os.environ.get("KAGGLE_KEY", "")

    if not hf_token:
        print(json.dumps({"ok": False, "error": "HF_TOKEN or KAGGLE_KEY not set"}))
        return

    info = hf_download(hf_token)
    if not info:
        print(json.dumps({
            "ok": False,
            "error": (
                "tunnel_info.json not in vault. "
                "Ensure HF_TOKEN is set as a Kaggle secret and restart the kernel."
            )
        }))
        return

    ollama = info.get("ollama_base_url", "")
    comfy = info.get("comfyui_url", "")
    if not ollama:
        print(json.dumps({"ok": False, "error": "no ollama_base_url in vault tunnel_info"}))
        return

    # Sanity-check the URL is still reachable
    try:
        req = urllib.request.Request(
            ollama.replace("/v1", "") + "/health",
            headers={"X-Storyville-Key": os.environ.get("STORYVILLE_KEY", "")}
        )
        with urllib.request.urlopen(req, timeout=10) as r:
            alive = r.status == 200
    except Exception:
        alive = False

    print(json.dumps({
        "ok": True,
        "ollama_base_url": ollama,
        "comfyui_url": comfy or ollama.replace("/v1", "") + "/comfy",
        "tunnel_method": info.get("tunnel_method", "cloudflared-gateway"),
        "alive": alive,
        "ts": info.get("started_at", time.time()),
    }))


if __name__ == "__main__":
    main()
