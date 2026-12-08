/* ATOMIX Lab realism + online verification (v2).  Replaces the earlier lab-realism.js.
   Load AFTER chemistry-fixes.js.  No API keys, no paid services.

   What it does
   1. Fixes the Mix button bug that printed "Products form." with one chemical.
   2. Lab shows NO sample molecules at all (real-life view only).
   3. Every chemical is researched online BEFORE it is shown / mixed:
        PubChem (formula/name search, autocomplete, "Physical Description"),
        Wikipedia (search extract + page summary), Wikidata, ChEMBL,
        NCI CACTUS, EBI OLS (ChEBI)  = 9 lookups from 5 organisations.
      Their text is read for colour, state (gas/liquid/solid) and fumes; the
      beaker then shows that colour/state/fumes.
   4. Every formula added as a chip is checked against the same sources.
      Impossible formulas (C2O19, KBVONa, KVB, ROOP ...) are removed.
      If the internet is unreachable, the offline valence rules are used.
*/
(function () {
  'use strict';

  /* =====================================================================
     A. OFFLINE FORMULA RULES (fallback when the internet is unreachable)
     ===================================================================== */
  const NONMETAL = new Set('H He C N O F Ne P S Cl Ar Se Br Kr I Xe At Rn'.split(' '));
  const MAXOX = {
    C: [-4, 4], N: [-3, 5], O: [-2, 2], S: [-2, 6], P: [-3, 5], H: [-1, 1],
    F: [-1, -1], Cl: [-1, 7], Br: [-1, 7], I: [-1, 7], Se: [-2, 6], B: [-3, 3], Si: [-4, 4]
  };
  const FORMULA_CHARS = /^[A-Za-z0-9()\[\]·.+\-−^₀-₉⁰-⁹⁺⁻]+$/;

  function parseIfFormula(s) {
    const C = window.ATOMIXChemistry;
    if (!C || !FORMULA_CHARS.test(s)) return null;
    let p; try { p = C.parseFormula(s); } catch (e) { return null; }
    return p;
  }

  /* null = fine (or it is a name); otherwise a short reason */
  function offlineCheck(q) {
    if (typeof q !== 'string') return null;
    const s = q.trim();
    if (!s) return null;
    const known = (typeof DB !== 'undefined') ? DB[s] : null;
    if (known && !known.generic) return null;
    if (known && known.__res && known.__res.verdict === 'valid') return null;
    const p = parseIfFormula(s);
    if (!p) return null;
    const C = window.ATOMIXChemistry;
    for (const e in p.atoms) {
      if (typeof EL === 'undefined' || !EL[e]) return '“' + e + '” is not a chemical element, so “' + s + '” is not a valid formula.';
    }
    const v = C.validateFormula(s);
    if (!v.valid) return v.message;
    try {
      const r = C.oxidationStates(s);
      for (const e in r.ox) {
        const val = r.ox[e], lim = MAXOX[e];
        if ((lim && (val < lim[0] - 1e-9 || val > lim[1] + 1e-9)) || Math.abs(val) > 8) {
          return '“' + s + '” would need ' + e + ' to have an oxidation state of ' + (Number.isInteger(val) ? val : val.toFixed(2)) + ', which is not possible.';
        }
      }
    } catch (err) {
      const msg = String(err.message || ''), m = /\(([^)]*)\)/.exec(msg);
      if (/unknown state/.test(msg) && m) {
        const unk = m[1].split(/,\s*/);
        if (unk.filter(e => !NONMETAL.has(e)).length > 1) return 'Cannot tell how ' + unk.join(' and ') + ' combine in “' + s + '”. It does not look like a real compound.';
      } else if (/integer oxidation/.test(msg)) return msg;
    }
    return null;
  }

  /* =====================================================================
     B. APPEARANCE READER  (text -> colour / state / fumes)
     ===================================================================== */
  const COLOURS = [
    ['reddish-brown', 'reddish[- ]?brown|red[- ]?brown|brownish[- ]red', '#a0522d'],
    ['brown', 'dark[- ]?brown|brownish|brown|tan|rust', '#8b5a2b'],
    ['colourless', 'colou?rless|transparent|clear liquid|clear gas', '#e6f0f5'],
    ['white', 'white|off-white|milky', '#f4f4f0'],
    ['black', 'black|blackish', '#1d1d22'],
    ['grey', 'gr[ae]y|silver(?:y)?|lustrous|metallic', '#9aa3ab'],
    ['yellow-green', 'yellow[- ]?green|greenish[- ]?yellow', '#b6c83a'],
    ['yellow', 'yellow(?:ish)?|straw', '#e6c829'],
    ['orange', 'orange', '#e8892b'],
    ['red', 'crimson|scarlet|red(?:dish)?', '#c62828'],
    ['green', 'green(?:ish)?', '#3f9d4f'],
    ['blue', 'blue(?:ish)?|azure', '#3a6fd0'],
    ['violet', 'violet|purple|lilac', '#7a3fb0'],
    ['pink', 'pink|rose', '#e58bb0'],
    ['gold', 'gold(?:en)?', '#d4af37']
  ];
  const COL_RE = new RegExp('\\b(' + COLOURS.map(function (c, i) { return '(?<c' + i + '>' + c[1] + ')'; }).join('|') + ')\\b', 'gi');
  const STATE_RE = [
    ['g', /\b(gas|gaseous)\b/i],
    ['l', /\b(liquid|oil|oily|fuming)\b/i],
    ['s', /\b(solid|crystals?|crystalline|powder|powdery|flakes?|pellets?|granules?|salt)\b/i]
  ];
  const FUME_RE = /\b(fum(?:e|es|ing)|vapou?rs?|smok(?:e|y)|mist)\b/i;

  function colourKey(text) {
    COL_RE.lastIndex = 0;
    const m = COL_RE.exec(text);
    if (!m || !m.groups) return null;
    for (let i = 0; i < COLOURS.length; i++) if (m.groups['c' + i]) return COLOURS[i][0];
    return null;
  }
  function hexOf(key) { for (let i = 0; i < COLOURS.length; i++) if (COLOURS[i][0] === key) return COLOURS[i][2]; return null; }
  function stateOf(text) {
    let best = null, at = 1e9;
    STATE_RE.forEach(function (p) { const m = p[1].exec(text); if (m && m.index < at) { at = m.index; best = p[0]; } });
    return best;
  }
  /* read one block of text (looks at the opening sentences only) */
  function readAppearance(text) {
    const t = String(text || '').replace(/\s+/g, ' ').slice(0, 450);
    if (!t) return null;
    return { col: colourKey(t), st: stateOf(t), fumes: FUME_RE.test(t) };
  }
  function nearestKey(hex) {
    if (!hex || !/^#?[0-9a-f]{6}$/i.test(hex)) return null;
    hex = hex.replace('#', '');
    const r = parseInt(hex.slice(0, 2), 16), g = parseInt(hex.slice(2, 4), 16), b = parseInt(hex.slice(4, 6), 16);
    let best = null, bd = 1e12;
    COLOURS.forEach(function (c) {
      const h = c[2].replace('#', ''), d = Math.pow(r - parseInt(h.slice(0, 2), 16), 2) + Math.pow(g - parseInt(h.slice(2, 4), 16), 2) + Math.pow(b - parseInt(h.slice(4, 6), 16), 2);
      if (d < bd) { bd = d; best = c[0]; }
    });
    return best;
  }

  /* =====================================================================
     C. ONLINE SOURCES
     ===================================================================== */
  const enc = encodeURIComponent;
  function fetchWithTimeout(url, ms, asText) {
    const ac = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    const timer = setTimeout(function () { if (ac) ac.abort(); }, ms || 7000);
    return fetch(url, ac ? { signal: ac.signal } : {}).then(function (r) {
      clearTimeout(timer);
      if (r.status === 404) return { __404: true };
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return asText ? r.text() : r.json();
    }, function (e) { clearTimeout(timer); throw e; });
  }
  function collectStrings(node, out) {
    if (!node || out.length > 40) return out;
    if (Array.isArray(node)) { node.forEach(function (n) { collectStrings(n, out); }); return out; }
    if (typeof node === 'object') {
      if (typeof node.String === 'string') out.push(node.String);
      Object.keys(node).forEach(function (k) { if (k !== 'String') collectStrings(node[k], out); });
    }
    return out;
  }
  function normText(s) {
    const SUBS = { '₀': 0, '₁': 1, '₂': 2, '₃': 3, '₄': 4, '₅': 5, '₆': 6, '₇': 7, '₈': 8, '₉': 9 };
    return String(s || '').replace(/[₀-₉]/g, function (c) { return SUBS[c]; })
      .replace(/<\/?sub>/g, '').replace(/_\{([^}]*)\}/g, '$1').replace(/_(\d)/g, '$1').replace(/\^\{[^}]*\}/g, '').replace(/\s+/g, '');
  }
  function sameFormula(a, b) {
    a = normText(a); b = normText(b);
    if (!a || !b) return false;
    if (a === b) return true;
    const C = window.ATOMIXChemistry;
    if (!C) return false;
    try {
      const x = C.parseFormula(a).atoms, y = C.parseFormula(b).atoms, kx = Object.keys(x), ky = Object.keys(y);
      return kx.length === ky.length && kx.every(function (k) { return x[k] === y[k]; });
    } catch (e) { return false; }
  }
  function textHasFormula(text, f) {
    const t = normText(text), n = normText(f);
    return !!n && t.indexOf(n) >= 0;
  }

  /* every source returns { org, name, reached, confirms, texts[], title? } or throws */
  function makeSources(c, progress) {
    const P = 'https://pubchem.ncbi.nlm.nih.gov/rest/pug';
    let pcPromise = null;
    function pubchem() {
      if (pcPromise) return pcPromise;
      pcPromise = (async function () {
        let j;
        if (c.isFormula) j = await fetchWithTimeout(P + '/compound/fastformula/' + enc(c.q) + '/cids/JSON?MaxRecords=3');
        else j = await fetchWithTimeout(P + '/compound/name/' + enc(c.q) + '/cids/JSON');
        if (j.__404) return { reached: true, found: false };
        if (j.Waiting) return { reached: true, found: null };
        const cids = j.IdentifierList && j.IdentifierList.CID;
        if (!cids || !cids.length) return { reached: true, found: false };
        const pj = await fetchWithTimeout(P + '/compound/cid/' + cids[0] + '/property/MolecularFormula,Title/JSON');
        const row = pj && pj.PropertyTable && pj.PropertyTable.Properties && pj.PropertyTable.Properties[0];
        return { reached: true, found: true, cid: cids[0], title: row && row.Title, formula: row && row.MolecularFormula };
      })();
      return pcPromise;
    }
    const S9 = [];
    S9.push({ org: 'NCBI', name: 'PubChem compound search', run: async function () {
      const r = await pubchem();
      if (r.found === null) return { reached: false };
      const confirms = r.found && (c.isFormula ? true : !!r.formula);
      return { reached: true, confirms: confirms, formula: c.isFormula ? c.q : r.formula, title: r.title, cid: r.cid, absent: r.found === false };
    } });
    S9.push({ org: 'NCBI', name: 'PubChem autocomplete', run: async function () {
      const key = c.isFormula ? null : c.q;
      if (!key) return { reached: false };
      const j = await fetchWithTimeout('https://pubchem.ncbi.nlm.nih.gov/rest/autocomplete/compound/' + enc(key) + '/json?limit=5');
      const list = j && j.dictionary_terms && j.dictionary_terms.compound;
      return { reached: true, confirms: !!(list && list.length) };
    } });
    S9.push({ org: 'NCBI', name: 'PubChem physical description', run: async function () {
      const r = await pubchem();
      if (!r.found || !r.cid) return { reached: !!r.reached };
      const texts = [];
      for (const h of ['Physical+Description', 'Color%2FForm']) {
        try {
          const j = await fetchWithTimeout('https://pubchem.ncbi.nlm.nih.gov/rest/pug_view/data/compound/' + r.cid + '/JSON?heading=' + h);
          if (!j.__404) collectStrings(j, texts);
        } catch (e) { /* heading missing is normal */ }
      }
      return { reached: true, texts: texts.slice(0, 8) };
    } });
    S9.push({ org: 'Wikimedia', name: 'Wikipedia search', run: async function () {
      const term = c.isFormula ? c.q + ' chemical compound' : c.q;
      const j = await fetchWithTimeout('https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrlimit=1&gsrsearch=' + enc(term) + '&prop=extracts&exintro=1&explaintext=1&exchars=1200');
      const pages = j && j.query && j.query.pages;
      const pg = pages && pages[Object.keys(pages)[0]];
      if (!pg) return { reached: true, confirms: false };
      const text = pg.extract || '';
      return { reached: true, confirms: c.isFormula ? textHasFormula(text, c.q) : true, texts: [text], title: pg.title };
    } });
    S9.push({ org: 'Wikimedia', name: 'Wikipedia page summary', run: async function () {
      const r = await pubchem();
      if (!r.title) return { reached: false };
      const j = await fetchWithTimeout('https://en.wikipedia.org/api/rest_v1/page/summary/' + enc(r.title));
      if (j.__404) return { reached: true, confirms: false };
      const text = (j.extract || '');
      return { reached: true, confirms: c.isFormula ? textHasFormula(text, c.q) : true, texts: [text] };
    } });
    S9.push({ org: 'Wikidata', name: 'Wikidata', run: async function () {
      const s = await fetchWithTimeout('https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&origin=*&language=en&limit=4&search=' + enc(c.q));
      const ids = (s.search || []).map(function (x) { return x.id; });
      if (!ids.length) return { reached: true, confirms: false };
      const e = await fetchWithTimeout('https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&origin=*&props=claims&ids=' + ids.join('|'));
      let confirms = false;
      Object.keys(e.entities || {}).forEach(function (id) {
        const cl = e.entities[id].claims && e.entities[id].claims.P274;
        (cl || []).forEach(function (x) {
          const v = x.mainsnak && x.mainsnak.datavalue && x.mainsnak.datavalue.value;
          if (typeof v === 'string' && (c.isFormula ? sameFormula(v, c.q) : true)) confirms = true;
        });
      });
      return { reached: true, confirms: confirms };
    } });
    S9.push({ org: 'EBI', name: 'ChEMBL', run: async function () {
      const j = await fetchWithTimeout('https://www.ebi.ac.uk/chembl/api/data/molecule/search.json?limit=3&q=' + enc(c.q));
      const ms = (j && j.molecules) || [];
      let confirms = false;
      ms.forEach(function (m) {
        const f = m.molecule_properties && m.molecule_properties.full_molformula;
        if (f && (c.isFormula ? sameFormula(f, c.q) : true)) confirms = true;
      });
      return { reached: true, confirms: confirms };
    } });
    S9.push({ org: 'NCI', name: 'NCI CACTUS resolver', run: async function () {
      const t = await fetchWithTimeout('https://cactus.nci.nih.gov/chemical/structure/' + enc(c.q) + '/formula', 7000, true);
      if (t && t.__404) return { reached: true, confirms: false };
      const f = String(t || '').trim().split(/\n/)[0].replace(/\s+/g, '');
      return { reached: true, confirms: !!f && (c.isFormula ? sameFormula(f, c.q) : true) };
    } });
    S9.push({ org: 'EBI', name: 'EBI OLS / ChEBI', run: async function () {
      const j = await fetchWithTimeout('https://www.ebi.ac.uk/ols4/api/search?ontology=chebi&rows=3&q=' + enc(c.q));
      const docs = (j && j.response && j.response.docs) || [];
      let confirms = false;
      docs.forEach(function (d) {
        const f = d.annotation && (d.annotation.formula || d.annotation.molecularformula);
        const fs = Array.isArray(f) ? f : (f ? [f] : []);
        if (c.isFormula) { if (fs.some(function (x) { return sameFormula(x, c.q); })) confirms = true; }
        else confirms = true;
      });
      return { reached: true, confirms: confirms, texts: docs.map(function (d) { return [d.label, (d.description || [])[0]].join(' is a '); }) };
    } });
    return S9;
  }

  /* run all sources in parallel, then decide */
  async function research(q, progress) {
    const p = parseIfFormula(q);
    const isFormula = !!(p && Object.keys(p.atoms).every(function (e) { return typeof EL !== 'undefined' && EL[e]; })) ||
                      (!!p && /^[A-Z][A-Za-z0-9()\[\]·.]*\d/.test(q));
    const c = { q: q.trim().replace(/\s+/g, ''), isFormula: isFormula && !/\s/.test(q.trim()) };
    if (!c.isFormula) c.q = q.trim();
    const sources = makeSources(c);
    let done = 0;
    const results = await Promise.all(sources.map(function (s) {
      return s.run().then(function (r) { r.org = s.org; r.name = s.name; return r; },
                          function (e) { if (window.__dbg) console.log("SRC FAIL", s.name, e && e.message); return { org: s.org, name: s.name, reached: false }; })
        .then(function (r) { done++; if (progress) progress(done, sources.length, r); return r; });
    }));

    const reached = results.filter(function (r) { return r.reached; });
    const confirming = results.filter(function (r) { return r.confirms; });
    const confirmOrgs = Array.from(new Set(confirming.map(function (r) { return r.org; })));
    const reachedOrgs = Array.from(new Set(reached.map(function (r) { return r.org; })));
    const pubchemAbsent = results.some(function (r) { return r.name === 'PubChem compound search' && r.absent; });
    const plain = /^[A-Za-z0-9()\[\]]+$/.test(c.q);   // hydrates, ions and charged species are never auto-rejected

    let verdict = 'unverified', reason = '';
    if (confirmOrgs.length >= 2) verdict = 'valid';
    else if (confirmOrgs.length === 1) verdict = 'valid';          // one database knows it
    else if (c.isFormula && plain && pubchemAbsent && reachedOrgs.length >= 2) {
      verdict = 'invalid';
      reason = '“' + c.q + '” was not found in ' + reachedOrgs.length + ' independent chemistry databases (' + reached.map(function (r) { return r.name; }).join(', ') + '), so it is not a real compound.';
    }

    /* appearance: each text votes once */
    const votes = { col: {}, st: {}, fume: 0 };
    results.forEach(function (r) {
      (r.texts || []).forEach(function (t) {
        const a = readAppearance(t);
        if (!a) return;
        if (a.col) votes.col[a.col] = (votes.col[a.col] || 0) + 1;
        if (a.st) votes.st[a.st] = (votes.st[a.st] || 0) + 1;
        if (a.fumes) votes.fume++;
      });
    });
    function top(o) { let k = null, n = 0; Object.keys(o).forEach(function (x) { if (o[x] > n) { n = o[x]; k = x; } }); return { k: k, n: n }; }
    const tc = top(votes.col), ts = top(votes.st);
    return {
      q: c.q, verdict: verdict, reason: reason,
      confirmedBy: confirming.map(function (r) { return r.name; }),
      reachedN: reached.length, total: sources.length,
      title: (results.filter(function (r) { return r.title; })[0] || {}).title || '',
      appearance: { colKey: tc.k, hex: hexOf(tc.k), colVotes: tc.n, st: ts.k, stVotes: ts.n, fumes: votes.fume >= 1 },
      at: Date.now()
    };
  }

  /* cache (7 days) */
  const CKEY = 'atomix.research.v2.';
  function cacheGet(q) { try { const j = JSON.parse(localStorage.getItem(CKEY + q) || 'null'); if (j && Date.now() - j.at < 7 * 864e5 && j.reachedN > 0) return j; } catch (e) {} return null; }
  function cachePut(q, r) { try { if (r.reachedN > 0) localStorage.setItem(CKEY + q, JSON.stringify(r)); } catch (e) {} }

  window.ATOMIXResearch = { research: research, readAppearance: readAppearance, offlineCheck: offlineCheck, sameFormula: sameFormula };
  window.__atomixCheckFormula = offlineCheck;

  /* =====================================================================
     D. WIRING INTO THE APP
     ===================================================================== */
  let tries = 0;
  function ready(fn) {
    if (typeof S === 'undefined' || typeof DB === 'undefined' || typeof mixNow !== 'function' ||
        typeof renderLab !== 'function' || typeof addChem !== 'function' || typeof renderTray !== 'function') {
      if (++tries < 80) setTimeout(function () { ready(fn); }, 150);
      return;
    }
    fn();
  }

  ready(function () {
    // Bromine is a curated substance, not a formula-only colour guess.
    // Br2 is a dark reddish-brown liquid at room temperature and gives off
    // reddish-brown vapour. Keep its phase/colour stable if online text is noisy.
    if (!DB.Br2) {
      const brAtoms = parseIfFormula('Br2');
      DB.Br2 = {
        f: 'Br2', n: 'Bromine', al: ['bromine', 'dibromine'],
        st: 'l', col: '#70271f', tags: ['element', 'halogen', 'toxic'],
        geo: (typeof autoGeo === 'function' && brAtoms) ? autoGeo(brAtoms) : null,
        look: 'Dark reddish-brown liquid; reddish-brown vapour above the liquid',
        bond: 'Non-polar covalent (Br–Br)', odor: 'Sharp, choking, irritating',
        haz: 'toxic corrosive', use: 'Chemical synthesis and laboratory reagent',
        fact: 'Liquid at room temperature; volatile reddish-brown vapour',
        ph: '—', mass: 159.808, generic: false, fumes: true,
        __appearanceLocked: true
      };
    } else {
      Object.assign(DB.Br2, {
        n: 'Bromine', st: 'l', col: '#70271f',
        look: 'Dark reddish-brown liquid; reddish-brown vapour above the liquid',
        bond: 'Non-polar covalent (Br–Br)', haz: 'toxic corrosive',
        fumes: true, generic: false, __appearanceLocked: true
      });
    }
    const inflight = {};
    function stClass(x) { return x === 'aq' ? 'l' : x; }

    /* apply what the internet said to the chemical's visuals */
    function applyResearch(f, res) {
      const c = DB[f];
      if (!c || !res) return;
      c.__res = res;
      const ap = res.appearance || {};
      const trustCol = !c.__appearanceLocked && ap.hex && (ap.colVotes >= 2 || (c.generic && ap.colVotes >= 1));
      if (trustCol && nearestKey(c.col) !== ap.colKey) c.col = ap.hex;           // keep curated colour if it is the same hue
      const trustSt = !c.__appearanceLocked && ap.st && (ap.stVotes >= 2 || (c.generic && ap.stVotes >= 1));
      if (trustSt && stClass(c.st) !== ap.st) {
        c.st = ap.st;
        if (S.amt && S.bench.indexOf(f) >= 0 && typeof defAmt === 'function') S.amt[f] = defAmt(c);
      }
      c.fumes = c.__appearanceLocked ? true : !!ap.fumes;
      try { renderTray(); } catch (e) {}
    }

    function removeChip(f, why) {
      S.bench = S.bench.filter(function (x) { return x !== f; });
      S.sel.delete(f);
      if (S.cur === f) S.cur = null;
      try { renderTray(); } catch (e) {}
      if (S.tab === 'lab') { try { window.renderLab(); } catch (e) {} }
      toast(why);
    }

    function verify(f, progress) {
      if (!f) return Promise.resolve(null);
      if (DB[f] && DB[f].__res && DB[f].__res.reachedN > 0) return Promise.resolve(DB[f].__res);
      const cached = cacheGet(f);
      if (cached) { applyResearch(f, cached); return Promise.resolve(cached); }
      if (inflight[f]) return inflight[f];
      inflight[f] = research(f, progress).then(function (res) {
        delete inflight[f];
        if (res.reachedN === 0) {                       // offline: fall back to local rules, do not cache
          const msg = offlineCheck(f);
          if (msg) { res.verdict = 'invalid'; res.reason = msg + ' (checked offline)'; }
          return res;
        }
        cachePut(f, res);
        if (res.verdict === 'invalid') { removeChip(f, res.reason); return res; }
        applyResearch(f, res);
        return res;
      }, function () { delete inflight[f]; return null; });
      return inflight[f];
    }

    /* 1) Mix button: never treat the click event as a reaction + research first */
    const origMix = window.mixNow;
    let mixing = false;
    window.mixNow = function (override) {
      const ov = (override && typeof override === 'object' && override.eq) ? override : null;
      try { audio(); } catch (e) {}
      if (mixing) return;
      const need = Array.from(S.sel).filter(function (f) { return !(DB[f] && DB[f].__res); });
      if (!need.length) return origMix.call(this, ov);
      mixing = true;
      const self = this, total = need.length;
      let finished = 0;
      setBanner('🔎 Researching ' + need.map(function (f) { return f; }).join(', ') + ' on PubChem, Wikipedia, Wikidata, ChEMBL, NCI, ChEBI…', true);
      const timeout = new Promise(function (r) { setTimeout(r, 11000); });
      Promise.race([Promise.all(need.map(function (f) {
        return verify(f, function (n, m) { setBanner('🔎 Researching… ' + n + '/' + m + ' sources answered', true); });
      })), timeout]).then(function () {
        mixing = false; setBanner('');
        const left = Array.from(S.sel);
        if (!left.length) { toast('Chemical removed: not a real compound'); return; }
        origMix.call(self, ov);
      });
    };
    const bMix = document.getElementById('bMix');
    if (bMix) bMix.onclick = function () { window.mixNow(); };

    /* 2) zero representative molecules */
    window.representativeMoleculeCount = function () { return 0; };
    if (typeof clearAIParticles === 'function') window.makeAIParticles = function () { clearAIParticles(); };

    /* tray clean-up + wording */
    let cleaning = false;
    function cleanTray() {
      if (cleaning || !Array.isArray(S.bench)) return;
      const bad = S.bench.filter(function (f) { return offlineCheck(f); });
      if (!bad.length) return;
      cleaning = true;
      S.bench = S.bench.filter(function (f) { return bad.indexOf(f) < 0; });
      bad.forEach(function (f) { S.sel.delete(f); if (S.cur === f) S.cur = null; });
      try { renderTray(); } catch (e) {}
      toast('Removed invalid formula chip(s): ' + bad.join(', '));
      cleaning = false;
    }
    const origRender = window.renderLab;
    window.renderLab = function () {
      cleanTray();
      origRender.apply(this, arguments);
      document.querySelectorAll('#amt .mini').forEach(function (el) {
        const t = el.textContent;
        if (/representative/.test(t)) {
          if (/^Approx\./.test(t)) el.textContent = t.replace(/ · showing \d+ representative 3D molecules, not to scale/, '');
          else el.style.display = 'none';
        }
      });
    };

    /* sources line under the result */
    const origFinish = window.finishMsg;
    if (typeof origFinish === 'function') {
      window.finishMsg = function () {
        origFinish.apply(this, arguments);
        try {
          const box = document.getElementById('res');
          const lines = (S.items || []).map(function (i) {
            const r = DB[i.id] && DB[i.id].__res;
            if (!r || !r.reachedN) return '';
            return esc(DB[i.id].f) + ': ' + (r.confirmedBy.length ? 'confirmed by ' + r.confirmedBy.length + ' source(s) (' + esc(r.confirmedBy.join(', ')) + ')' : 'no online source confirmed it');
          }).filter(Boolean);
          if (box && lines.length) box.insertAdjacentHTML('beforeend', '<div class="mini" style="margin-top:6px">🔎 ' + lines.join(' · ') + '</div>');
        } catch (e) {}
      };
    }

    /* single chemical: say what is really happening */
    const origPlan = window.requestAIReactionPlan;
    if (typeof origPlan === 'function') {
      window.requestAIReactionPlan = function (r, items) {
        origPlan.apply(this, arguments);
        if (!r && items && items.length === 1 && Array.isArray(S.aiSteps) && S.aiSteps.length) {
          const c = DB[items[0].id], gas = c && c.st === 'g';
          S.aiSteps = [Object.assign({}, S.aiSteps[0], {
            caption: 'One substance only',
            explanation: (c ? c.f : 'This chemical') + ' is alone, so nothing can react. ' +
              (gas ? 'It simply fills the container as a gas. Press Stove to heat it, or add a second chemical.'
                   : 'Heat it with the stove, or add a second chemical to see a reaction.'),
            duration: 6
          })];
          try { renderAIStory(); } catch (e) {}
        }
      };
    }

    /* 3) real-life gas / fumes from the researched colour */
    function visibleColour(c) {
      if (!c || !c.col) return null;
      let k; try { k = new THREE.Color(c.col); } catch (e) { return null; }
      return (0.299 * k.r + 0.587 * k.g + 0.114 * k.b) > 0.85 ? null : c.col;   // colourless stays invisible
    }
    function gasCloud(dt) {
      if (S.tab !== 'lab' || S.phase === 'idle' || !S.items || !S.items.length) return;
      if (S.res && S.res.gas && S.res.gas.col) return;
      let src = null, amt = 1, mode = 'gas';
      for (let i = 0; i < S.items.length && !src; i++) {
        const c = DB[S.items[i].id];
        if (!c || !visibleColour(c)) continue;
        if (c.st === 'g') { src = c; amt = Number(S.items[i].amt) || 1; mode = 'gas'; }
        else if (c.f === 'Br2') { src = c; mode = 'bromine'; }
        else if (c.fumes && (c.st === 'l' || c.st === 'aq' || (Number(S.temp) || 27) > 60)) { src = c; mode = 'fume'; }
      }
      if (!src || typeof fume === 'undefined' || typeof spawn !== 'function') return;
      const bromine = mode === 'bromine';
      fume.m.material.color.set(bromine ? '#70271f' : visibleColour(src));
      // Bromine vapour is a fine, slow reddish-brown plume, not large yellow blobs.
      fume.m.material.size = bromine ? 0.72 : 1.3;
      fume.m.material.opacity = bromine ? 0.24 : 0.32;
      const H = (typeof BH === 'number' ? BH : 3) * 0.85, heat = Math.max(0, ((Number(S.temp) || 27) - 27) / 120);
      let n = (mode === 'gas' ? (14 + amt * 6 + heat * 40) : bromine ? (18 + heat * 16) : (5 + heat * 25)) * dt;
      n = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);
      const top = (typeof liqTop === 'function') ? liqTop() : 0.3;
      spawn(fume, function (i, p) {
        const a = Math.random() * 6.28, rr = Math.sqrt(Math.random()) * (bromine ? 0.18 : 0.78);
        p.pos[i * 3] = Math.cos(a) * rr;
        p.pos[i * 3 + 1] = mode === 'gas' ? 0.2 + Math.random() * H : top + (bromine ? 0.015 : 0.1);
        p.pos[i * 3 + 2] = Math.sin(a) * rr;
        p.vel[i * 3 + 1] = mode === 'gas' ? 0.04 + Math.random() * (0.12 + heat * 0.5) : bromine ? 0.10 + Math.random() * (0.09 + heat * 0.12) : 0.35 + Math.random() * (0.12 + heat * 0.5);
        const drift = bromine ? 0.035 : 0.12;
        p.vel[i * 3] = (Math.random() - 0.5) * drift;
        p.vel[i * 3 + 2] = (Math.random() - 0.5) * drift;
      }, n);
    }
    let last = performance.now();
    (function loop(now) {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      try { gasCloud(dt); } catch (e) {}
      requestAnimationFrame(loop);
    })(last);

    /* 4) every new chip is verified online; invalid ones are removed */
    const origAdd = window.addChem;
    window.addChem = function (q, silent) {
      const msg = offlineCheck(q);
      if (msg) { toast(msg); return null; }
      const c = origAdd.apply(this, arguments);
      if (c && c.f) {
        toast('🔎 Verifying ' + c.f + ' online…');
        verify(c.f).then(function (r) {
          if (r && r.verdict === 'valid') toast('✔ ' + c.f + ' confirmed by ' + r.confirmedBy.length + ' source(s)');
        });
      }
      return c;
    };
    cleanTray();
  });
})();
