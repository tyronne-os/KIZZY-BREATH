"""The throat: the only door to PersonaPlex (full-duplex voice) inside the Kaggle session.

One tunnel points here; every request needs this run's key in X-Storyville-Key (Kizzy's local relay adds it).
PersonaPlex's moshi server listens on 127.0.0.1:8998 only. HTTP is proxied; WebSocket upgrades are piped raw.
A /api/chat connection with an empty text_prompt gets Kizzy's voice card; empty voice_prompt gets VOICE.
Standard library only. The notebook builder pastes this file into the notebook.
"""
import hmac
import http.client
import json
import socket
import threading
import time
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HEADER = "X-Storyville-Key"
UP = ("127.0.0.1", 8998)


def new_throat(key, gw=None, card="", voice="NATF2.pt"):
    return {"key": key, "gw": gw, "card": card, "voice": voice, "live": 0, "since": time.time()}


def _touch(t):
    if t["gw"] is not None:
        t["gw"]["last_work"] = time.time()


def _rewrite(t, target):
    """Fill Kizzy's card and voice into the chat request when the page left them empty."""
    path, _, q = target.partition("?")
    if path != "/api/chat":
        return target
    qs = dict(urllib.parse.parse_qsl(q, keep_blank_values=True))
    if not qs.get("text_prompt", "").strip() and t["card"]:
        qs["text_prompt"] = t["card"]
    if not qs.get("voice_prompt", "").strip():
        qs["voice_prompt"] = t["voice"]
    return path + "?" + urllib.parse.urlencode(qs)


def make_handler(t):
    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, *args):  # nothing said in a call is ever logged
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
            if not t["key"] or not hmac.compare_digest(given.encode(), t["key"].encode()):
                return self.reply(401, {"error": "key required"})
            if ".." in self.path:
                return self.reply(400, {"error": "bad path"})
            if self.path == "/throat/health":
                up = True
                try:
                    socket.create_connection(UP, timeout=2).close()
                except OSError:
                    up = False
                return self.reply(200, {"ok": True, "personaplex": up, "live_calls": t["live"]})
            target = _rewrite(t, self.path)
            if self.headers.get("Upgrade", "").lower() == "websocket":
                return self.pipe(target)
            return self.proxy(target)

        def proxy(self, target):
            length = int(self.headers.get("Content-Length") or 0)
            body = self.rfile.read(length) if length else None
            try:
                c = http.client.HTTPConnection(*UP, timeout=120)
                c.request(self.command, target, body=body, headers={"Host": "%s:%d" % UP, "Accept": self.headers.get("Accept", "*/*")})
                r = c.getresponse()
                data = r.read()
            except Exception:
                return self.reply(502, {"error": "PersonaPlex is still loading"})
            self.send_response(r.status)
            for name in ("Content-Type", "Cache-Control"):
                if r.getheader(name):
                    self.send_header(name, r.getheader(name))
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def pipe(self, target):
            try:
                up = socket.create_connection(UP, timeout=10)
            except OSError:
                return self.reply(502, {"error": "PersonaPlex is still loading"})
            up.settimeout(None)
            up.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
            lines = [f"GET {target} HTTP/1.1", "Host: %s:%d" % UP]
            for k, v in self.headers.items():
                if k.lower() in ("host", HEADER.lower(), "cookie", "x-forwarded-for", "cf-connecting-ip"):
                    continue
                lines.append(f"{k}: {v}")
            up.sendall(("\r\n".join(lines) + "\r\n\r\n").encode())
            down = self.connection
            down.settimeout(None)
            down.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
            t["live"] += 1
            _touch(t)

            def flow(a, b):
                try:
                    while True:
                        chunk = a.recv(65536)
                        if not chunk:
                            break
                        b.sendall(chunk)
                        _touch(t)
                except OSError:
                    pass
                for s in (a, b):
                    try:
                        s.shutdown(socket.SHUT_RDWR)
                    except OSError:
                        pass

            back = threading.Thread(target=flow, args=(up, down), daemon=True)
            back.start()
            flow(down, up)
            back.join(5)
            t["live"] -= 1
            up.close()
            self.close_connection = True

        do_GET = do_POST = handle_any

    return Handler


def serve(t, port=8001):
    server = ThreadingHTTPServer(("127.0.0.1", port), make_handler(t))
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server
