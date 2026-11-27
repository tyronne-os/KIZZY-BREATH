"""Render a test clip on the private Beryl Lite Space with your `hf auth login` token.
Usage: python3 test_lite.py "<prompt>" <out.mp4> [reference.png]
"""
import json, sys, time, urllib.request, uuid
from huggingface_hub import get_token

BASE = "https://aibruh-beryl-lite.hf.space"
AUTH = {"Authorization": f"Bearer {get_token()}"}

def call(url, data=None, headers=None, timeout=120):
    return urllib.request.urlopen(urllib.request.Request(url, data=data, headers={**AUTH, **(headers or {})}), timeout=timeout)

prompt, out = sys.argv[1], sys.argv[2]
ref = None
if len(sys.argv) > 3:
    boundary = uuid.uuid4().hex
    body = (f'--{boundary}\r\nContent-Disposition: form-data; name="files"; filename="ref.png"\r\nContent-Type: image/png\r\n\r\n'.encode()
            + open(sys.argv[3], "rb").read() + f"\r\n--{boundary}--\r\n".encode())
    path = json.load(call(f"{BASE}/gradio_api/upload", body, {"content-type": f"multipart/form-data; boundary={boundary}"}))[0]
    ref = {"path": path, "meta": {"_type": "gradio.FileData"}}
start = time.time()
event = json.load(call(f"{BASE}/gradio_api/call/generate", json.dumps({"data": [prompt, ref, "16:9", 11]}).encode(), {"content-type": "application/json"}))["event_id"]
stream = call(f"{BASE}/gradio_api/call/generate/{event}", timeout=900).read().decode()
if "event: complete" not in stream:
    sys.exit("render failed:\n" + stream[-600:])
data = json.loads(stream.split("event: complete")[1].split("data: ", 1)[1].split("\n")[0])
video = data[0].get("video", data[0])
open(out, "wb").write(call(f"{BASE}/gradio_api/file={video['path']}", timeout=300).read())
print(f"saved {out} | seed {data[1]} | GPU {data[2]} s | total {time.time() - start:.0f} s")
