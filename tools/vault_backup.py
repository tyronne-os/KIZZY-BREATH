"""Copy everything the IDE has rendered or edited into the private Hugging Face vault (ide/...).

Uses this computer's `hf auth login`. Uploads what is missing or changed in size, and removes from the vault only
the files TJ deleted in the studio (data/vault-deletions.jsonl). A file that is merely missing here is left alone,
so a lost disk can never empty the vault. Restoring a file from the Trash uploads it again.
Prints one JSON line: {"ok": true, "uploaded": n, "total": n, "deleted": n}
"""
import json
import os
import time

os.environ.setdefault("HF_HUB_DISABLE_PROGRESS_BARS", "1")

from huggingface_hub import CommitOperationAdd, CommitOperationDelete, HfApi

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VAULT = os.environ.get("BERYL_VAULT", "AIBRUH/beryl-vanity-vault")
OUTPUTS = os.path.join(ROOT, "diffusion", "outputs")
MEDIA = (".mp4", ".webm", ".png", ".jpg", ".jpeg", ".webp")
EXTRA = {"ide/projects/studio.json": os.path.join(ROOT, "data", "studio.json"),
         "ide/projects/media-index.json": os.path.join(ROOT, "data", "media-index.json")}


def local_files():
    for folder, _, names in os.walk(OUTPUTS):
        for name in names:
            path = os.path.join(folder, name)
            if os.path.islink(path) or not name.lower().endswith(MEDIA) or name.startswith("_"):
                continue
            if time.time() - os.path.getmtime(path) < 20:  # still being written
                continue
            yield "ide/renders/" + os.path.relpath(path, OUTPUTS).replace(os.sep, "/"), path
    for remote, path in EXTRA.items():
        if os.path.isfile(path):
            yield remote, path


def deleted_by_owner():
    """Names TJ deleted in the studio that have not come back."""
    try:
        with open(os.path.join(ROOT, "data", "vault-deletions.jsonl")) as f:
            names = {json.loads(line)["name"] for line in f if line.strip()}
    except (OSError, ValueError, KeyError):
        return set()
    return {n for n in names if n == os.path.basename(n) and not os.path.exists(os.path.join(OUTPUTS, n))}


def main():
    api = HfApi()
    if not api.repo_info(VAULT, repo_type="dataset").private:
        raise SystemExit(json.dumps({"ok": False, "error": "vault is not private; refusing to upload"}))
    remote = {f.path: f.size for f in api.list_repo_tree(VAULT, repo_type="dataset", recursive=True) if hasattr(f, "size")}
    files = list(local_files())
    missing = [(r, p) for r, p in files if remote.get(r) != os.path.getsize(p)]
    for start in range(0, len(missing), 20):
        batch = missing[start:start + 20]
        api.create_commit(VAULT, [CommitOperationAdd(r, p) for r, p in batch], repo_type="dataset",
                          commit_message=f"IDE backup: {len(batch)} file(s)")
    gone = [f"ide/renders/{n}" for n in sorted(deleted_by_owner()) if f"ide/renders/{n}" in remote]
    if gone:
        api.create_commit(VAULT, [CommitOperationDelete(p) for p in gone], repo_type="dataset",
                          commit_message=f"IDE sync: owner deleted {len(gone)} file(s)")
    print(json.dumps({"ok": True, "uploaded": len(missing), "total": len(files), "deleted": len(gone)}))


if __name__ == "__main__":
    main()
