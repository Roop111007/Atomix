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
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _chemcore import align, clean, correct, parse_formula, plausibility  # noqa: E402

_recent = {}
MAX_BODY = 16 * 1024

def _gemini_formula_suggestions(candidates):
    """Ask Gemini for a cautious second opinion; local checks remain authoritative."""
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    model = os.environ.get("GEMINI_MODEL", "gemini-3.8-flash").strip() or "gemini-3.8-flash"
    if not api_key:
        return [], "disabled", model

    readings = []
    for item in candidates[:10]:
        raw = item.get("text", "") if isinstance(item, dict) else str(item)
        raw = clean(raw)
        if raw and raw not in readings:
            readings.append(raw)
    if not readings:
        return [], "empty", model

    prompt = (
        "You are a careful chemistry formula handwriting assistant. These strings "
        "are noisy readings of ONE handwritten chemical formula. Use periodic-table "
        "symbols, chemical notation and ordinary valence/oxidation-state rules to "
        "suggest likely intended formulas. Do not invent a formula merely because it "
        "is common. If the readings are ambiguous, return an empty suggestions array. "
        "Return JSON with a suggestions array; each item has formula and reason. Give "
        "at most four suggestions. Preserve a valid formula exactly. Use proper "
        "element capitalization and ordinary digits for subscripts. Readings: "
        + json.dumps(readings, ensure_ascii=True)
    )
    body = {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {"responseMimeType": "application/json", "maxOutputTokens": 450},
    }
    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        + urllib.parse.quote(model, safe=".-")
        + ":generateContent"
    )
    request = urllib.request.Request(
        url,
        data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json", "x-goog-api-key": api_key},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=7.0) as response:
            data = json.loads(response.read().decode("utf-8", "replace"))
        response_text = "".join(
            part.get("text", "")
            for part in data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
            if isinstance(part, dict)
        )
        if response_text.startswith("```"):
            response_text = response_text.split("\n", 1)[-1].rsplit("```", 1)[0].strip()
        parsed = json.loads(response_text)
        items = parsed.get("suggestions", []) if isinstance(parsed, dict) else []
        return (items if isinstance(items, list) else []), "ready", model
    except Exception:
        # The deterministic corrector stays available when Gemini times out or fails.
        return [], "unavailable", model


def _validated_ai_results(raw_items, candidates):
    """Accept only parseable, chemically plausible suggestions near observed text."""
    readings = []
    for item in candidates[:10]:
        raw = item.get("text", "") if isinstance(item, dict) else str(item)
        raw = clean(raw)
        if raw:
            readings.append(raw)

    results, seen = [], set()
    for item in raw_items[:8]:
        if not isinstance(item, dict):
            continue
        formula = clean(item.get("formula", ""))
        if not formula or formula in seen or not parse_formula(formula):
            continue
        if plausibility(formula) is None:
            continue
        distance = min((align(raw, formula)[0] for raw in readings), default=99.0)
        if distance > 3.0:
            continue
        seen.add(formula)
        results.append({
            "formula": formula,
            "name": "",
            "verified": False,
            "changed": formula not in readings,
            "reason": "Gemini second opinion; syntax and chemical plausibility checked locally; not PubChem-verified",
            "sources": ["gemini", "local-chemistry-check"],
        })
        if len(results) >= 4:
            break
    return results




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
                         "engine": "Gemini second opinion + local formula parser + oxidation-state check + PubChem",
                         "aiConfigured": bool(os.environ.get("GEMINI_API_KEY")),
                         "model": os.environ.get("GEMINI_MODEL", "gemini-3.8-flash")})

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
            ai_raw, ai_status, ai_model = _gemini_formula_suggestions(cands)
            ai_results = _validated_ai_results(ai_raw, cands) if ai_status == "ready" else []
            local_results = out.get("results", [])
            local_formulas = {item.get("formula") for item in local_results}
            merged = [item for item in ai_results if item.get("formula") not in local_formulas]
            merged.extend(local_results)
            out["results"] = merged[:6]
            out["aiConfigured"] = bool(os.environ.get("GEMINI_API_KEY"))
            out["aiStatus"] = ai_status
            out["aiModel"] = ai_model if out["aiConfigured"] else None
            out["ok"] = True
            return self._send(200, out)
        except Exception as exc:  # never leak a stack trace to the browser
            return self._send(500, {"ok": False, "error": "Could not process the handwriting: " + type(exc).__name__})
