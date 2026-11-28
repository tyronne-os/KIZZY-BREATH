"""Launch a Beryl Vanity FLAGSHIP render from this machine with your `hf auth login` (one login covers all).

Reads a JSON request on stdin:
  {"prompt": str, "image": optional path, "ratio": "16:9|9:16|1:1", "seed": int, "audio": bool,
   "upscale": bool, "enhance": bool, "grain": int, "out_dir": path, "flavor": "h200"}
Prints progress lines to stderr and one JSON result on stdout:
  {"ok": true, "video": path, "last_frame": path, "meta": {...}}  or  {"ok": false, "error": str}
"""
import json
import os
import random
import sys
import time
import uuid

os.environ.setdefault("HF_HUB_DISABLE_EXPERIMENTAL_WARNING", "1")
os.environ.setdefault("HF_HUB_DISABLE_PROGRESS_BARS", "1")

from huggingface_hub import HfApi, get_token, hf_hub_download

HERE = os.path.dirname(os.path.abspath(__file__))
VAULT = os.environ.get("BERYL_VAULT", "AIBRUH/beryl-vanity-vault")
PRICE_PER_HOUR = {"l4x1": 0.80, "h200": 5.00, "rtx-pro-6000": 2.75, "a100-large": 2.50}
SMALL_CARDS = {"l4x1"}  # 24 GB or less: the job offloads to system memory
DONE = {"COMPLETED"}
FAILED = {"ERROR", "CANCELED", "CANCELLED", "DELETED"}


def log(msg):
    print(msg, file=sys.stderr, flush=True)


def main():
    req = json.load(sys.stdin)
    import re
    prompt = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", str(req.get("prompt") or "")).strip()[:4000]
    if not prompt:
        raise ValueError("prompt required")
    if req.get("ratio") not in (None, "16:9", "9:16", "1:1"):
        raise ValueError("ratio must be 16:9, 9:16 or 1:1")
    if req.get("flavor") not in (None, "l4x1", "h200", "rtx-pro-6000", "a100-large"):
        raise ValueError("unsupported flavor")
    if req.get("image") and not os.path.isfile(req["image"]):
        raise ValueError("reference image not found")
    token = get_token()
    if not token:
        raise RuntimeError("not logged in: run `hf auth login` once on this machine")
    api = HfApi(token=token)
    flavor = req.get("flavor") or os.environ.get("BERYL_FLAGSHIP_FLAVOR", "rtx-pro-6000")
    seed = int(req.get("seed", -1))
    seed = seed if seed >= 0 else random.randrange(2**31 - 1)
    clip_id = time.strftime("%Y%m%d-%H%M%S") + "-" + uuid.uuid4().hex[:6]
    args = ["--id", clip_id, "--vault", VAULT, "--ratio", req.get("ratio") or "16:9", "--seed", str(seed),
            "--audio", str(int(req.get("audio", True))), "--upscale", str(int(req.get("upscale", True))),
            "--enhance", str(int(req.get("enhance", False))), "--grain", str(int(req.get("grain", 4)))]
    if flavor in SMALL_CARDS:
        args += ["--offload", "1"]
    if req.get("image"):
        api.upload_file(path_or_fileobj=req["image"], path_in_repo=f"inputs/{clip_id}.png", repo_id=VAULT,
                        repo_type="dataset", commit_message=f"beryl input {clip_id}")
        args += ["--image", f"inputs/{clip_id}.png"]
    job = api.run_uv_job(os.path.join(HERE, "flagship_job.py"), script_args=args, env={"BERYL_PROMPT": prompt},
                         flavor=flavor, timeout="45m", secrets={"HF_TOKEN": token},
                         labels={"app": "beryl-vanity", "clip": clip_id})
    log(f"job {job.id} on {flavor}")
    started, stage = time.time(), ""
    while True:
        stage = str(api.inspect_job(job_id=job.id).status.stage).split(".")[-1].upper()
        log(f"{stage.lower()} {(time.time() - started) / 60:.1f} min")
        if stage in DONE or stage in FAILED:
            break
        # No GPU after 10 minutes: cancel (queued time is not billed) so the caller can try another card.
        if stage in ("SCHEDULING", "PENDING", "QUEUED") and time.time() - started > 600:
            api.cancel_job(job_id=job.id)
            raise RuntimeError(f"flagship job {job.id} never started on {flavor}")
        time.sleep(10)
    if stage in FAILED:
        raise RuntimeError(f"flagship job {job.id} ended {stage}; logs: hf jobs logs {job.id}")
    out_dir = req.get("out_dir") or os.getcwd()
    files = {ext: hf_hub_download(VAULT, f"outputs/{clip_id}.{ext}", repo_type="dataset", token=token, local_dir=out_dir)
             for ext in ("mp4", "png", "json")}
    meta = json.load(open(files["json"]))
    meta["job"] = job.id
    meta["cost_usd_est"] = round((time.time() - started) / 3600 * PRICE_PER_HOUR.get(flavor, 5.0), 3)
    print(json.dumps({"ok": True, "video": files["mp4"], "last_frame": files["png"], "meta": meta}))


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # report to the caller as JSON, never a bare traceback
        print(json.dumps({"ok": False, "error": f"{type(e).__name__}: {e}"}))
        sys.exit(1)
