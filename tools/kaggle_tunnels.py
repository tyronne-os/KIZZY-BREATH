"""Print the Storyville tunnel addresses from the running Kaggle notebook's live log, as JSON.

Usage: KAGGLE_API_TOKEN=... python3 tools/kaggle_tunnels.py <owner>/<slug>
Needs nothing on Kaggle's side: no GitHub or Hugging Face token has to be stored in the notebook.
"""
import json
import re
import sys
import time

from kaggle.api.kaggle_api_extended import KaggleApi
from kagglesdk.kernels.types.kernels_api_service import ApiGetKernelSessionLogsStreamRequest

URL = r"https://[a-z0-9][a-z0-9-]*\.(?:trycloudflare\.com|ngrok-free\.dev|ngrok\.app)"


def main():
    owner, slug = sys.argv[1].split("/", 1)
    api = KaggleApi()
    api.authenticate()
    got, started = b"", time.time()
    with api.build_kaggle_client() as client:
        request = ApiGetKernelSessionLogsStreamRequest()
        request.user_name, request.kernel_slug, request.wait_for_logs_url_seconds = owner, slug, 15
        try:
            response = client.kernels.kernels_api_client.get_kernel_session_logs_stream(request)
            for chunk in response.iter_content(4096):
                got += chunk
                if time.time() - started > 20 or len(got) > 3_000_000:
                    break
        except Exception:  # a quiet stream times out; keep what arrived
            pass
    text = ""
    for line in got.decode("utf8", "replace").splitlines():
        line = line.strip().lstrip("[,").rstrip("],")
        if line.startswith("{"):
            try:
                text += str(json.loads(line).get("data", ""))
            except ValueError:
                pass

    def last(*patterns):
        for pattern in patterns:
            found = re.findall(pattern, text)
            if found:
                return found[-1]
        return ""

    ollama = last(rf'"ollama_base_url":\s*"({URL})', rf"Ollama:\s*({URL})")
    comfy = last(rf'"comfyui_url":\s*"({URL})', rf"ComfyUI:\s*({URL})")
    if not ollama:
        print(json.dumps({"ok": False}))
        return
    print(json.dumps({"ok": True, "ollama_base_url": ollama + "/v1", "comfyui_url": comfy,
                      "tunnel_method": "log", "ts": time.time()}))


if __name__ == "__main__":
    main()
