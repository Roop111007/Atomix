/* ATOMIX pen reader v1
   Adds, on top of the existing readers (Google ML Kit on Android + the built-in glyph matcher):
     1. Tesseract.js (free, open-source OCR) - runs in the browser, desktop app and Android WebView.
     2. An ONLINE chemistry-aware corrector (POST /api/formula) that takes every reading,
        repairs look-alike mistakes (H3PN8 -> H3PO4) and checks the result against PubChem.
   Nothing is added silently: corrected formulas appear as tappable suggestions.        */
(function () {
  'use strict';
  const TESS_SRC = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
  const WHITELIST = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789()[]+-';
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const withTimeout = (p, ms, label) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(label + ' timed out')), ms))]);
  let job = 0, noticeShown = false, aiNoticeShown = false;

  /* ---------- where is the online service? ---------- */
  function apiUrl() {
    const base = String(window.ATOMIX_API_BASE || '').trim().replace(/\/+$/, '');
    if (base) return base + '/api/formula';
    // The Android app serves files from appassets.androidplatform.net - there is no /api there.
    if (/^https?:$/.test(location.protocol) && location.hostname !== 'appassets.androidplatform.net') return '/api/formula';
    return null;
  }

  /* ---------- Tesseract.js ---------- */
  let tessPromise = null, tessChain = Promise.resolve();
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      if (document.querySelector('script[data-atomix-src="' + src + '"]')) return resolve();
      const s = document.createElement('script');
      s.src = src; s.async = true; s.dataset.atomixSrc = src;
      s.onload = resolve; s.onerror = () => reject(new Error('Could not load the Tesseract OCR engine (offline?)'));
      document.head.appendChild(s);
    });
  }
  function getWorker() {
    if (!tessPromise) {
      tessPromise = (async () => {
        if (!window.Tesseract) await loadScript(TESS_SRC);
        const worker = await window.Tesseract.createWorker('eng');
        await worker.setParameters({ tessedit_char_whitelist: WHITELIST, tessedit_pageseg_mode: '7', preserve_interword_spaces: '0' });
        return worker;
      })().catch(e => { tessPromise = null; throw e; });
    }
    return tessPromise;
  }
  // Black pen on white paper, one line of text ~90px tall: what Tesseract reads best.
  function renderForOcr(strokes, thickness) {
    let a = 1e9, b = 1e9, c = -1e9, d = -1e9;
    for (const s of strokes) for (const p of s) { a = Math.min(a, p.x); b = Math.min(b, p.y); c = Math.max(c, p.x); d = Math.max(d, p.y); }
    if (!isFinite(a)) return null;
    const w = Math.max(c - a, 1), h = Math.max(d - b, 1);
    const k = Math.min(90 / Math.max(h, 24), 3000 / w, 6), pad = 44;
    const cv = document.createElement('canvas');
    cv.width = Math.ceil(w * k + pad * 2); cv.height = Math.ceil(h * k + pad * 2);
    const x = cv.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height);
    x.strokeStyle = '#000'; x.lineCap = x.lineJoin = 'round'; x.lineWidth = Math.max(3, 90 * thickness);
    for (const s of strokes) {
      x.beginPath();
      s.forEach((p, i) => { const X = (p.x - a) * k + pad, Y = (p.y - b) * k + pad; i ? x.lineTo(X, Y) : x.moveTo(X, Y); });
      if (s.length === 1) x.lineTo((s[0].x - a) * k + pad + .1, (s[0].y - b) * k + pad);
      x.stroke();
    }
    return cv;
  }
  function tesseractReads(strokes) {
    // one OCR job at a time; later jobs wait their turn
    const run = async () => {
      const worker = await withTimeout(getWorker(), 45000, 'Tesseract start-up');
      const reads = [];
      for (const [i, thick] of [0.07, 0.11].entries()) {
        const cv = renderForOcr(strokes, thick);
        if (!cv) break;
        const { data } = await withTimeout(worker.recognize(cv), 20000, 'Tesseract');
        const text = String(data?.text || '').replace(/\s+/g, '').trim();
        if (text && !reads.some(r => r.text === text)) reads.push({ text, source: 'tesseract', rank: i });
      }
      return reads;
    };
    const p = tessChain.then(run, run);
    tessChain = p.catch(() => {});
    return p;
  }

  /* ---------- online chemistry-aware corrector ---------- */
  async function askServer(url, reads) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 12000);
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ candidates: reads.slice(0, 14) }), signal: ctl.signal });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      return data && data.ok && Array.isArray(data.results) ? data : null;
    } finally { clearTimeout(timer); }
  }

  /* ---------- show suggestions in the existing candidate list ---------- */
  function show(items, note) {
    const box = document.getElementById('cands'); if (!box || !items.length) return;
    box.querySelectorAll('[data-ai]').forEach(n => n.remove());
    const make = it => {
      const f = it.formula;
      box.querySelectorAll('.cand:not([data-ai])').forEach(n => { if (typeof fmt === 'function' && n.innerHTML.startsWith(fmt(f))) n.remove(); });
      const b = document.createElement('button');
      b.className = 'cand'; b.dataset.ai = '1';
      if (it.verified) b.style.borderColor = '#34d399';
      b.innerHTML = (it.verified ? '✓ ' : '') + (typeof fmt === 'function' ? fmt(f) : f);
      const sm = document.createElement('small');
      const pct = it.confidence != null ? Math.round(it.confidence * 100) + '% · ' : '';
      sm.textContent = (it.name ? it.name + ' · ' : '') + pct + it.reason;
      b.appendChild(sm);
      b.onclick = () => { if (typeof mainRecognizeSeq !== 'undefined') mainRecognizeSeq++; job++; addChem(f); };
      return b;
    };
    items.slice().reverse().forEach(it => box.prepend(make(it)));
    const fi = document.getElementById('fi'), best = items[0];
    if (fi && (best.verified || (best.confidence || 0) >= 0.35)) fi.value = best.formula;
    if (note && typeof toast === 'function') toast(note);
  }

  /* ---------- main entry, called from recognize() in index.html ---------- */
  async function refine({ strokes, base, isCurrent }) {
    const id = ++job, live = () => id === job && isCurrent();
    await sleep(450);                                   // let the student keep writing
    if (!live()) return;
    const url = apiUrl();
    const reads = [];
    (base?.list || []).slice(0, 6).forEach((x, i) => reads.push({ text: x.f, source: x.native ? 'mlkit' : 'glyph', rank: i }));
    if (!url && !noticeShown) {
      noticeShown = true;
      if (typeof toast === 'function') toast('Online chemistry check is off: set ATOMIX_API_BASE in api-config.js to your deployed site.');
    }
    let served = null;
    if (url && reads.length) {
      try {
        served = await askServer(url, reads);
        if (live() && served && served.results.length) show(served.results, null);
        if (live() && served && !aiNoticeShown && served.aiStatus !== "ready") {
          aiNoticeShown = true;
          if (typeof toast === 'function') toast(served.aiStatus === "disabled"
            ? "Server chemistry AI is not configured; local chemistry checks are active."
            : "Server chemistry AI is unavailable; local chemistry checks are active.");
        }
      } catch (e) { console.warn('ATOMIX online corrector:', e.message || e); }
    }
    // Second opinion from Tesseract OCR
    let ocr = [];
    const nativeProducedFormula = (base?.list || []).some(item =>
      item && item.native === true && String(item.f || '').trim()
    );
    // Prefer a successful native ML Kit formula. If the native bridge exists
    // but returned no usable formula (or only the local glyph fallback did),
    // let Tesseract try once as a secondary reader instead of treating the
    // mere presence of the Android bridge as proof that OCR succeeded.
    // Tesseract remains lazy and serialized to limit WebView memory pressure.
    if (!nativeProducedFormula) {
      try { ocr = await tesseractReads(strokes); } catch (e) { console.warn('ATOMIX Tesseract:', e.message || e); }
    }
    if (!live()) return;
    if (ocr.length) {
      const all = reads.concat(ocr.map((r, i) => ({ ...r, rank: i })));
      if (url) {
        try {
          const second = await askServer(url, all);
          if (live() && second && second.results.length) {
            const top = second.results[0];
            const said = [...base?.list || [], ...ocr.map(o => ({ f: o.text }))].map(x => x.f).filter(Boolean);
            const note = top.changed && said.length
              ? 'Online chemistry check: ' + (ocr[0].text || said[0]) + ' → ' + top.formula + (top.verified ? ' ✓ verified' : '') + ' · tap to confirm'
              : (top.verified ? top.formula + ' ✓ verified online · tap to confirm' : null);
            show(second.results, note);
            return;
          }
        } catch (e) { console.warn('ATOMIX online corrector:', e.message || e); }
      }
      // Offline fallback: keep Tesseract's reading, repaired with the on-device rules.
      if (typeof chemistryAwareFormulaCandidates === 'function') {
        const seen = new Set(), items = [];
        for (const o of ocr) for (const f of chemistryAwareFormulaCandidates(o.text).slice(0, 3)) {
          if (!seen.has(f)) { seen.add(f); items.push({ formula: f, name: '', reason: 'Tesseract reading (not checked online)', verified: false }); }
        }
        if (items.length && !(served && served.results.length)) show(items, null);
      }
    } else if (!served && url && typeof toast === 'function' && live()) {
      toast('Online chemistry check unavailable right now - showing on-device reading.');
    }
  }

  window.ATOMIXInk = { refine, tesseractReads, renderForOcr, apiUrl };
})();
