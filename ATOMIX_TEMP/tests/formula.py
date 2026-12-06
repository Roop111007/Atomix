"""POST /api/formula  - chemistry-aware correction of handwritten / OCR formulas.

Body : {"candidates":[{"text":"H3PN8","source":"mlkit","rank":0}, ...]}
Reply: {"ok":true,"online":true,"results":[{"formula":"H3PO4","name":"Phosphoric acid",
         "confidence":0.62,"verified":true,"reason":"..."}], "readings":[...]}

Runs as a Vercel Python serverless function. Free: no AI key, only public PubChem look-ups.
"""
import json
import os
import sys
import time
from http.server import BaseHTTPRequestHandler

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _chemcore import correct  # noqa: E402

_recent = {}
MAX_BODY = 16 * 1024


def _allowed_origin(origin):
    allowed = {"https://appassets.androidplatform.net", os.environ.get("APP_ORIGIN", "")}
    allowed.discard("")
    if origin and origin in allowed:
        return origin
    if origin == "null" and os.environ.get("ALLOW_NULL_ORIGIN") == "true":
        return "*"
    return None


class handler(BaseHTTPRequestHandler):
    def _send(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        origin = _allowed_origin(self.headers.get("Origin", ""))
        if origin:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self._send(204, {})

    def do_GET(self):
        self._send(200, {"ok": True, "service": "ATOMIX chemistry-aware handwriting corrector",
                         "engine": "confusion-model + oxidation-state check + PubChem"})

    def do_POST(self):
        ip = (self.headers.get("x-forwarded-for") or self.client_address[0] or "unknown").split(",")[0].strip()
        now = time.time()
        hits = [t for t in _recent.get(ip, []) if now - t < 60]
        if len(hits) >= 60:
            return self._send(429, {"ok": False, "error": "Too many requests. Wait a minute."})
        hits.append(now)
        _recent[ip] = hits
        if len(_recent) > 5000:
            _recent.clear()
        try:
            length = int(self.headers.get("Content-Length") or 0)
            if length <= 0 or length > MAX_BODY:
                return self._send(400, {"ok": False, "error": "Send a small JSON body."})
            data = json.loads(self.rfile.read(length).decode("utf-8", "replace"))
            raw = data.get("candidates")
            if not isinstance(raw, list) or not raw:
                return self._send(400, {"ok": False, "error": "candidates must be a non-empty list."})
            cands = []
            for i, c in enumerate(raw[:14]):
                if isinstance(c, str):
                    c = {"text": c, "rank": i}
                if isinstance(c, dict) and isinstance(c.get("text"), str):
                    cands.append({"text": c["text"][:60], "source": str(c.get("source", "ocr"))[:20],
                                  "rank": c.get("rank", i)})
            if not cands:
                return self._send(400, {"ok": False, "error": "No readable candidates."})
            out = correct(cands, online=data.get("verify", True) is not False)
            out["ok"] = True
            return self._send(200, out)
        except Exception as exc:  # never leak a stack trace to the browser
            return self._send(500, {"ok": False, "error": "Could not process the handwriting: " + type(exc).__name__})
