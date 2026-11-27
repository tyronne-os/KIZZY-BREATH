"""Storyville gateway: the only door into the Kaggle session.

One tunnel points here. Every request needs this run's key. Ollama and ComfyUI listen on 127.0.0.1 only.
  GET  /health        role, GPUs, loaded models, idle and session time
  POST /stop          end the session now (frees GPU quota)
  /v1/*, /api/*       Ollama      (model management is refused)
  /comfy/*            ComfyUI     (the plugin manager is refused)
Standard library only. The notebook builder pastes this file into the notebook.
"""
import hmac
import http.client
import json
import subprocess
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HEADER = "X-Storyville-Key"
MAX_BODY = 60 * 1024 * 1024
OLLAMA_DENY = ("/api/push", "/api/create", "/api/delete", "/api/copy", "/api/blobs")
OLLAMA_ADMIN = ("/api/pull",)  # allowed when authenticated
COMFY_DENY = ("manager", "customnode", "snapshot", "externalmodel")
WORK = ("/v1/chat", "/v1/completions", "/v1/embeddings", "/api/chat", "/api/generate", "/api/embed", "/comfy/prompt", "/comfy/upload")


def new_state(key, role="voice+video", idle_limit_min=20, ollama=11434, comfy=8188):
    now = time.time()
    return {"key": key, "role": role, "idle_limit_min": idle_limit_min, "ports": {"ollama": ollama, "comfy": comfy},
            "started": now, "last_work": now, "stop": threading.Event()}


def _gpus():
    try:
        out = subprocess.run(["nvidia-smi", "--query-gpu=name,memory.used,memory.total,utilization.gpu",
                              "--format=csv,noheader,nounits"], capture_output=True, text=True, timeout=10).stdout
        rows = [[x.strip() for x in line.split(",")] for line in out.strip().splitlines()]
        return [{"name": n, "used_mb": int(u), "total_mb": int(t), "util": int(p)} for n, u, t, p in rows]
    except Exception:
        return []


def _get_json(port, path):
    try:
        c = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
        c.request("GET", path)
        r = c.getresponse()
        return json.loads(r.read()) if r.status == 200 else None
    except Exception:
        return None


def health(state):
    now = time.time()
    loaded = _get_json(state["ports"]["ollama"], "/api/ps")
    return {"ok": True, "role": state["role"], "gpus": _gpus(),
            "ollama": loaded is not None, "models": [m.get("name") for m in (loaded or {}).get("models", [])],
            "comfyui": _get_json(state["ports"]["comfy"], "/system_stats") is not None,
            "idle_s": int(now - state["last_work"]), "session_s": int(now - state["started"]),
            "idle_limit_s": int(state["idle_limit_min"] * 60), "stopping": state["stop"].is_set()}


def make_handler(state):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):  # requests are never printed: the notebook log must not hold prompts
            pass

        def reply(self, status, body):
            data = json.dumps(body).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def handle_any(self):
            given = self.headers.get(HEADER, "")
            if not state["key"] or not hmac.compare_digest(given.encode(), state["key"].encode()):
                return self.reply(401, {"error": "key required"})
            path = self.path.split("?", 1)[0]
            if ".." in path or "%" in path.lower().replace("%20", ""):
                return self.reply(400, {"error": "bad path"})
            if path == "/health" and self.command == "GET":
                return self.reply(200, health(state))
            if path == "/stop" and self.command == "POST":
                state["stop"].set()
                return self.reply(200, {"ok": True, "stopping": True})
            if path.startswith("/comfy/"):
                if any(word in path.lower() for word in COMFY_DENY):
                    return self.reply(403, {"error": "not allowed through the tunnel"})
                port, target = state["ports"]["comfy"], self.path[len("/comfy"):]
            elif path.startswith("/v1/") or path.startswith("/api/"):
                if path.startswith(OLLAMA_DENY):
                    return self.reply(403, {"error": "not allowed through the tunnel"})
                port, target = state["ports"]["ollama"], self.path
            else:
                return self.reply(404, {"error": "not found"})
            length = int(self.headers.get("Content-Length") or 0)
            if length > MAX_BODY:
                return self.reply(413, {"error": "too large"})
            body = self.rfile.read(length) if length else None
            if self.command == "POST" and path.startswith(WORK):
                state["last_work"] = time.time()
            headers = {"Host": "127.0.0.1:%d" % port}
            for name in ("Content-Type", "Accept"):
                if self.headers.get(name):
                    headers[name] = self.headers[name]
            try:
                up = http.client.HTTPConnection("127.0.0.1", port, timeout=1200)
                up.request(self.command, target, body=body, headers=headers)
                res = up.getresponse()
            except Exception:
                return self.reply(502, {"error": "the service behind the tunnel is not answering"})
            self.send_response(res.status)
            for name in ("Content-Type", "Content-Length", "Content-Disposition"):
                if res.getheader(name):
                    self.send_header(name, res.getheader(name))
            self.end_headers()
            while True:  # pass replies on as they arrive, so chat still streams
                chunk = res.read1(65536)
                if not chunk:
                    break
                self.wfile.write(chunk)
                self.wfile.flush()
                if self.command == "POST" and path.startswith(WORK):
                    state["last_work"] = time.time()
            up.close()

        do_GET = do_POST = do_DELETE = handle_any

    return Handler


def serve(state, port=8000):
    server = ThreadingHTTPServer(("127.0.0.1", port), make_handler(state))
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server
