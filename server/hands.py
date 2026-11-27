"""Kizzy's eyes and hands on this desktop, through the XDG desktop portal (Wayland-safe, no root).

GNOME shows its own "share screen / allow control" box when a session starts: only TJ can approve it,
and the orange indicator in the top bar ends it at any time. Nothing is remembered between sessions.
Protocol: one JSON request per line on stdin, one JSON reply per line on stdout.
  {"id":1,"op":"start"} | {"op":"shot"} | {"op":"click","x":0-1000,"y":0-1000,"button":"left|right","count":1|2}
  {"op":"scroll","x","y","steps":+down/-up} | {"op":"type","text"} | {"op":"key","keys":["ctrl","s"]} | {"op":"quit"}
Coordinates are 0-1000 across the shared screen. Runs with the system Python (PyGObject).
"""
import base64
import json
import os
import sys
import time

import gi

gi.require_version("Gst", "1.0")
from gi.repository import Gio, GLib, Gst  # noqa: E402

DEST, PATH = "org.freedesktop.portal.Desktop", "/org/freedesktop/portal/desktop"
RD, SC = "org.freedesktop.portal.RemoteDesktop", "org.freedesktop.portal.ScreenCast"
NAMED = {"enter": 0xFF0D, "return": 0xFF0D, "tab": 0xFF09, "esc": 0xFF1B, "escape": 0xFF1B, "backspace": 0xFF08,
         "delete": 0xFFFF, "left": 0xFF51, "up": 0xFF52, "right": 0xFF53, "down": 0xFF54, "home": 0xFF50, "end": 0xFF57,
         "pageup": 0xFF55, "pagedown": 0xFF56, "space": 0x20, "ctrl": 0xFFE3, "control": 0xFFE3, "shift": 0xFFE1,
         "alt": 0xFFE9, "super": 0xFFEB, "meta": 0xFFEB}


def keysym(ch):
    if ch == "\n":
        return 0xFF0D
    if ch == "\t":
        return 0xFF09
    o = ord(ch)
    return o if o < 0x100 else 0x01000000 + o


class Hands:
    def __init__(self):
        Gst.init(None)
        self.bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
        self.sender = self.bus.get_unique_name()[1:].replace(".", "_")
        self.session = None
        self.node = None
        self.size = None
        self.pipeline = None
        self.n = 0

    def _request(self, iface, method, signature, args, options, timeout=120):
        """A portal call that answers later with a Response signal."""
        self.n += 1
        token = "kizzy%d_%d" % (os.getpid(), self.n)
        path = "%s/request/%s/%s" % (PATH, self.sender, token)
        loop, box = GLib.MainLoop(), {}

        def on_response(_c, _s, _p, _i, _sig, params):
            box["code"], box["results"] = params.unpack()
            loop.quit()

        sub = self.bus.signal_subscribe(DEST, "org.freedesktop.portal.Request", "Response", path, None,
                                        Gio.DBusSignalFlags.NONE, on_response)
        options = dict(options, handle_token=GLib.Variant("s", token))
        self.bus.call_sync(DEST, PATH, iface, method, GLib.Variant(signature, (*args, options)), None, 0, 30000, None)
        timer = GLib.timeout_add_seconds(timeout, loop.quit)
        loop.run()
        self.bus.signal_unsubscribe(sub)
        if "code" in box:
            GLib.source_remove(timer)
        if box.get("code") != 0:
            raise RuntimeError("screen control was not approved" if "code" in box else "no answer to the screen control box")
        return box["results"]

    def start(self):
        if self.session:
            return {"size": self.size}
        r = self._request(RD, "CreateSession", "(a{sv})", (), {"session_handle_token": GLib.Variant("s", "kizzy%d" % os.getpid())})
        session = r["session_handle"]
        self._request(RD, "SelectDevices", "(oa{sv})", (session,), {"types": GLib.Variant("u", 3)})
        self._request(SC, "SelectSources", "(oa{sv})", (session,), {"types": GLib.Variant("u", 1), "multiple": GLib.Variant("b", False),
                                                                     "cursor_mode": GLib.Variant("u", 2)})
        r = self._request(RD, "Start", "(osa{sv})", (session, ""), {})
        streams = r.get("streams") or []
        if not streams or (r.get("devices", 0) & 3) != 3:
            raise RuntimeError("approve both screen sharing and remote control in the box")
        self.node, props = streams[0]
        self.size = list(props.get("size") or (1920, 1080))
        reply, fds = self.bus.call_with_unix_fd_list_sync(DEST, PATH, SC, "OpenPipeWireRemote", GLib.Variant("(oa{sv})", (session, {})),
                                                          GLib.VariantType("(h)"), 0, 30000, None, None)
        fd = fds.get(reply.unpack()[0])
        self.pipeline = Gst.parse_launch(
            "pipewiresrc fd=%d path=%d do-timestamp=true keepalive-time=500 ! videoconvert ! videoscale ! "
            "video/x-raw,width=1280,pixel-aspect-ratio=1/1 ! jpegenc quality=82 ! appsink name=s max-buffers=1 drop=true sync=false" % (fd, self.node))
        self.pipeline.set_state(Gst.State.PLAYING)
        self.session = session
        return {"size": self.size}

    def shot(self):
        self.start()
        sink = self.pipeline.get_by_name("s")
        sample = sink.emit("try-pull-sample", 8 * Gst.SECOND)
        if sample is None:
            raise RuntimeError("no picture from the screen")
        buf = sample.get_buffer()
        ok, info = buf.map(Gst.MapFlags.READ)
        data = bytes(info.data)
        buf.unmap(info)
        return {"jpeg": base64.b64encode(data).decode()}

    def _notify(self, method, signature, *args):
        if not self.session:
            raise RuntimeError("screen control is not on")
        self.bus.call_sync(DEST, PATH, RD, method, GLib.Variant(signature, (self.session, {}, *args)), None, 0, 10000, None)

    def move(self, x, y):
        px = max(0.0, min(1000.0, float(x))) / 1000.0 * (self.size[0] - 1)
        py = max(0.0, min(1000.0, float(y))) / 1000.0 * (self.size[1] - 1)
        self._notify("NotifyPointerMotionAbsolute", "(oa{sv}udd)", self.node, px, py)
        time.sleep(0.12)

    def click(self, x, y, button="left", count=1):
        self.move(x, y)
        code = 0x111 if button == "right" else 0x110
        for _ in range(2 if count == 2 else 1):
            self._notify("NotifyPointerButton", "(oa{sv}iu)", code, 1)
            time.sleep(0.04)
            self._notify("NotifyPointerButton", "(oa{sv}iu)", code, 0)
            time.sleep(0.08)

    def scroll(self, x, y, steps):
        self.move(x, y)
        steps = max(-15, min(15, int(steps)))
        for _ in range(abs(steps)):
            self._notify("NotifyPointerAxisDiscrete", "(oa{sv}ui)", 0, 1 if steps > 0 else -1)
            time.sleep(0.03)

    def _key(self, sym, down):
        self._notify("NotifyKeyboardKeysym", "(oa{sv}iu)", sym, 1 if down else 0)

    def type(self, text):
        for ch in str(text)[:2000]:
            self._key(keysym(ch), True)
            self._key(keysym(ch), False)
            time.sleep(0.008)

    def key(self, keys):
        syms = [NAMED.get(str(k).lower()) or keysym(str(k)[0].lower()) for k in keys][:4]
        for s in syms:
            self._key(s, True)
        for s in reversed(syms):
            self._key(s, False)


def main():
    h = Hands()
    for line in sys.stdin:
        try:
            m = json.loads(line)
        except ValueError:
            continue
        op, out = m.get("op"), {"id": m.get("id"), "ok": True}
        try:
            if op == "quit":
                break
            elif op == "start":
                out.update(h.start())
            elif op == "shot":
                out.update(h.shot())
            elif op == "click":
                h.click(m["x"], m["y"], m.get("button", "left"), m.get("count", 1))
            elif op == "scroll":
                h.scroll(m.get("x", 500), m.get("y", 500), m.get("steps", 3))
            elif op == "type":
                h.type(m["text"])
            elif op == "key":
                h.key(m["keys"])
            else:
                raise RuntimeError("unknown op")
        except Exception as e:
            out = {"id": m.get("id"), "ok": False, "error": str(e)[:300]}
        print(json.dumps(out), flush=True)
    if h.pipeline:
        h.pipeline.set_state(Gst.State.NULL)


if __name__ == "__main__":
    main()
