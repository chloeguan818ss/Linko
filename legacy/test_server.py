"""
Test endpoint for the iOS Shortcut.
Run:   python3 test_server.py
       LINKO_CODE=<your code> python3 test_server.py     # also check the private code

Two addresses:
  POST /api/capture   Albert's contract: JSON body {"link": ..., "code": ..., "note": ...}  (Albert's sample request, 11/09)
  POST /capture       the old free-form version (JSON, form or plain text), still works

For every share it prints what arrived and what capture() extracted, and sends
the same JSON back to the phone so "Show Result" can display it.
When Albert's real endpoint is online, only the URL in the Shortcut changes.
"""

import json
import os
import socket
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, urlparse

from capture import capture

PORT = 8000
# The private code the Shortcut must send. Read from the environment so it never sits in this file.
SECRET_CODE = os.environ.get("LINKO_CODE")


def text_from_body(raw, content_type):
    """Old /capture route: turn a JSON, form or plain-text body into just the shared text."""
    body = raw.decode("utf-8", errors="replace")
    if "application/json" in content_type:
        data = json.loads(body)
        if isinstance(data, dict):
            # prefer a field called text/url; otherwise join all the values
            return str(data.get("text") or data.get("url") or " ".join(map(str, data.values())))
        return str(data)
    if "application/x-www-form-urlencoded" in content_type:
        form = parse_qs(body)
        return " ".join(v[0] for v in form.values())
    return body                    # plain text or "File" body


def read_contract(raw):
    """New /api/capture route: read Albert's {"link", "code", "note"} body; raise ValueError if the shape is wrong."""
    data = json.loads(raw.decode("utf-8", errors="replace"))   # bad JSON raises JSONDecodeError, which is a kind of ValueError
    if not isinstance(data, dict):
        raise ValueError('body must be a JSON object like {"link": ..., "code": ..., "note": ...}')
    link = str(data.get("link") or "").strip()
    if not link:
        raise ValueError('missing "link"')
    # .get(key) or "" turns a missing field or a JSON null into an empty string
    # "note" is Albert's field name; "notes" is also accepted so an old Shortcut doesn't silently lose its note
    return link, str(data.get("code") or ""), str(data.get("note") or data.get("notes") or "")


def field_summary(raw):
    """For debugging a bad body: list each field name with its value, hiding the code's value."""
    try:
        data = json.loads(raw.decode("utf-8", errors="replace"))
    except ValueError:
        return f"(not JSON) {raw[:80]!r}"
    if not isinstance(data, dict):
        return f"(not an object) {data!r}"
    # dict comprehension: same keys, but swap the code's value for the masked version
    return {k: (mask(str(v)) if k == "code" else v) for k, v in data.items()}


def mask(code):
    """Show only whether a code arrived, never the code itself, so it can't leak into the terminal or screenshots."""
    return f"✓ present ({len(code)} chars)" if code else "✗ missing"


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        """Route each POST by its path: /api/capture (Albert's contract) or /capture (old)."""
        path = urlparse(self.path).path
        if path not in ("/api/capture", "/capture"):
            return self.reply(404, {"ok": False, "error": "use POST /api/capture"})
        raw = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        content_type = self.headers.get("Content-Type", "")

        print("\n" + "=" * 70 + "\n")
        print(f"📥 RECEIVED {path} from {self.client_address[0]}\n")
        print(f"   Content-Type: {content_type or '(none)'}")
        print(f"   User-Agent:   {self.headers.get('User-Agent')}")

        if path == "/api/capture":
            return self.handle_contract(raw)

        print(f"   Raw body:     {raw.decode('utf-8', errors='replace')!r}")   # !r prints quotes and \n, so hidden characters show
        try:
            text = text_from_body(raw, content_type)
        except ValueError as e:     # bad JSON
            return self.reply(400, {"ok": False, "error": f"couldn't read body: {e}"})
        self.run_capture(text)

    def handle_contract(self, raw):
        """Albert's contract: check the shape, then the code, then run capture on the link."""
        try:
            link, code, note = read_contract(raw)
        except ValueError as e:
            print(f"   ❌ bad body:  {e}")
            print(f"   fields seen:  {field_summary(raw)}")
            return self.reply(400, {"ok": False, "error": f"couldn't read body: {e}"})

        print(f"   link:         {link!r}")
        print(f"   code:         {mask(code)}")
        print(f"   note:         {note!r}")

        if SECRET_CODE is None:
            print("   ⚠️  LINKO_CODE not set, so the code isn't being checked")
        elif code != SECRET_CODE:
            return self.reply(401, {"ok": False, "error": "wrong or missing code"})   # 401 = "who are you?"

        self.run_capture(link, note=note)

    def do_GET(self):
        """Browser test: /api/capture?text=<link> (or the old /capture?text=<link>)."""
        q = parse_qs(urlparse(self.path).query)   # ?text=abc becomes {"text": ["abc"]}, a list per key
        if urlparse(self.path).path not in ("/api/capture", "/capture") or "text" not in q:
            return self.reply(200, {"ok": True, "hint": "POST to /api/capture, or GET /api/capture?text=<link>"})
        print("\n" + "=" * 70)
        print(f"📥 RECEIVED (GET) from {self.client_address[0]}: {q['text'][0]!r}")
        self.run_capture(q["text"][0])

    def run_capture(self, text, note=None):
        """Run capture() on the text and reply: 200 with the entry, or 422 if the link can't be used."""
        print(f"   Text used:    {text!r}")
        try:
            result = {"ok": True, "received_text": text, "entry": capture(text)}
            status = 200
        except ValueError as e:
            result = {"ok": False, "received_text": text, "error": str(e)}
            status = 422            # 422 = "I understood the request, but this link can't be captured"
        if note is not None:
            result["note"] = note
        print("\n📤 CAPTURED:")
        print(json.dumps(result, indent=2, ensure_ascii=False))
        self.reply(status, result)

    def reply(self, status, data):
        """Send data back to the phone as JSON with the given status code."""
        body = json.dumps(data, indent=2, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_args):
        """Silence the default one-line access log; we print our own."""
        pass


def local_ip():
    """The Mac's address on the Wi-Fi network (what the phone should call)."""
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))   # no packet is sent; just picks the right interface
        return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        s.close()


if __name__ == "__main__":
    print(f"Test server running. In the Shortcut use:  http://{local_ip()}:{PORT}/api/capture")
    print(f"Private code check: {'ON' if SECRET_CODE else 'OFF (set LINKO_CODE to turn it on)'}")
    print("Press Ctrl+C to stop.")
    HTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
