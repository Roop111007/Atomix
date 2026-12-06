// Vercel serverless function: GET /api/compound?q=<name or formula>
// Queries 8 keyless sources (+1 optional keyed) in parallel and only reports
// "verified" when at least 2 sources agree. Never invents a structure.
//   Sources: PubChem, NCI CACTUS, ChEMBL, ChEBI, Wikidata, COD, OPSIN, KEGG, (CAS Common Chemistry if CAS_API_KEY set)

const TIMEOUT = 6000;

async function get(url, { text = false, headers = {} } = {}) {
  const r = await fetch(url, {
    signal: AbortSignal.timeout(TIMEOUT),
    headers: { 'User-Agent': 'Atomix/1.0', ...headers },
  });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return text ? r.text() : r.json();
}

// Canonical formula string, e.g. "H2O" / "O H2" / "H₂O" -> "H2O"
function canon(f) {
  const c = {};
  String(f || '')
    .replace(/[₀-₉]/g, (d) => d.charCodeAt(0) - 0x2080)
    .replace(/([A-Z][a-z]?)(\d*)/g, (_, e, n) => {
      c[e] = (c[e] || 0) + (+n || 1);
    });
  return Object.keys(c).sort().map((e) => e + c[e]).join('');
}

const looksLikeFormula = (q) => /^([A-Z][a-z]?\d*)+$/.test(q);

const SOURCES = [
  {
    name: 'PubChem',
    async fn(q, isF) {
      const base = 'https://pubchem.ncbi.nlm.nih.gov/rest/pug';
      const url = isF
        ? `${base}/compound/fastformula/${encodeURIComponent(q)}/cids/JSON?MaxRecords=1`
        : `${base}/compound/name/${encodeURIComponent(q)}/cids/JSON`;
      const cid = (await get(url)).IdentifierList?.CID?.[0];
      if (!cid) throw new Error('not found');
      const p = (await get(`${base}/compound/cid/${cid}/property/MolecularFormula,ConnectivitySMILES,CanonicalSMILES/JSON`)).PropertyTable.Properties[0];
      let sdf;
      try { sdf = await get(`${base}/compound/cid/${cid}/SDF?record_type=3d`, { text: true }); } catch (_) {}
      return { formula: p.MolecularFormula, smiles: p.ConnectivitySMILES || p.CanonicalSMILES, sdf };
    },
  },
  {
    name: 'NCI CACTUS',
    async fn(q) {
      const b = 'https://cactus.nci.nih.gov/chemical/structure/' + encodeURIComponent(q);
      const formula = (await get(b + '/formula', { text: true })).trim();
      const smiles = (await get(b + '/smiles', { text: true })).trim();
      let sdf;
      try { sdf = await get(b + '/file?format=sdf&get3d=true', { text: true }); } catch (_) {}
      return { formula, smiles, sdf };
    },
  },
  {
    name: 'ChEMBL',
    async fn(q) {
      const j = await get(`https://www.ebi.ac.uk/chembl/api/data/molecule/search.json?q=${encodeURIComponent(q)}&limit=1`);
      const m = j.molecules?.[0];
      if (!m) throw new Error('not found');
      return { formula: m.molecule_properties?.full_molformula, smiles: m.molecule_structures?.canonical_smiles };
    },
  },
  {
    name: 'ChEBI',
    async fn(q) {
      const j = await get(`https://www.ebi.ac.uk/chebi/backend/api/public/es_search/?term=${encodeURIComponent(q)}&page=1&size=1`);
      const s = j.results?.[0]?._source;
      if (!s) throw new Error('not found');
      return { formula: s.formula, smiles: s.smiles };
    },
  },
  {
    name: 'Wikidata',
    async fn(q) {
      const w = 'https://www.wikidata.org/w/api.php?format=json&';
      const id = (await get(`${w}action=wbsearchentities&language=en&limit=1&search=${encodeURIComponent(q)}`)).search?.[0]?.id;
      if (!id) throw new Error('not found');
      const c = (await get(`${w}action=wbgetentities&props=claims&ids=${id}`)).entities?.[id]?.claims || {};
      const val = (p) => c[p]?.[0]?.mainsnak?.datavalue?.value;
      const formula = val('P274');
      if (!formula) throw new Error('no formula');
      return { formula, smiles: val('P233') || val('P2017') };
    },
  },
  {
    name: 'COD',
    async fn(q, isF) {
      if (!isF) throw new Error('formula queries only');
      const parts = canon(q).match(/[A-Z][a-z]?\d+/g) || [];
      const hill = '- ' + parts.join(' ') + ' -';
      const j = await get(`https://www.crystallography.net/cod/result?format=json&formula=${encodeURIComponent(hill)}`);
      if (!Array.isArray(j) || !j.length) throw new Error('not found');
      return { formula: String(j[0].formula).replace(/-/g, '') };
    },
  },
  {
    name: 'OPSIN',
    async fn(q, isF) {
      if (isF) throw new Error('name queries only');
      const j = await get(`https://opsin.ch.cam.ac.uk/opsin/${encodeURIComponent(q)}.json`);
      if (!j.smiles) throw new Error('not found');
      return { smiles: j.smiles }; // structure only, no formula
    },
  },
  {
    name: 'KEGG',
    async fn(q, isF) {
      if (isF) {
        const t = await get(`https://rest.kegg.jp/find/compound/${encodeURIComponent(q)}/formula`, { text: true });
        const line = t.trim().split('\n')[0];
        if (!line) throw new Error('not found');
        return { formula: line.split('\t')[1] };
      }
      const t = await get(`https://rest.kegg.jp/find/compound/${encodeURIComponent(q)}`, { text: true });
      const id = t.trim().split('\t')[0];
      if (!id) throw new Error('not found');
      const e = await get(`https://rest.kegg.jp/get/${id}`, { text: true });
      const m = e.match(/^FORMULA\s+(.+)$/m);
      if (!m) throw new Error('no formula');
      return { formula: m[1].trim() };
    },
  },
];

if (process.env.CAS_API_KEY) {
  SOURCES.push({
    name: 'CAS Common Chemistry',
    async fn(q) {
      const h = { 'X-API-KEY': process.env.CAS_API_KEY };
      const s = await get(`https://commonchemistry.cas.org/api/search?q=${encodeURIComponent(q)}`, { headers: h });
      const rn = s.results?.[0]?.rn;
      if (!rn) throw new Error('not found');
      const d = await get(`https://commonchemistry.cas.org/api/detail?cas_rn=${rn}`, { headers: h });
      return { formula: String(d.molecularFormula || '').replace(/<\/?sub>/g, ''), smiles: d.smile };
    },
  });
}

const top = (arr) => {
  const n = {};
  arr.forEach((x) => (n[x] = (n[x] || 0) + 1));
  return Object.keys(n).sort((a, b) => n[b] - n[a])[0];
};

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  const q = String(req.query.q || '').trim();
  if (req.query.ping) return res.status(200).json({ ok: true });
  if (!q || q.length > 120) return res.status(400).json({ verified: false, error: 'bad query' });

  const isF = looksLikeFormula(q);
  const settled = await Promise.allSettled(SOURCES.map((s) => s.fn(q, isF)));
  const results = settled.map((r, i) => ({
    source: SOURCES[i].name,
    ok: r.status === 'fulfilled',
    ...(r.status === 'fulfilled' ? r.value : { error: String(r.reason?.message || r.reason) }),
  }));

  const responded = results.filter((r) => r.ok);
  const withFormula = responded.filter((r) => r.formula).map((r) => ({ ...r, c: canon(r.formula) }));

  // If every source errored it is almost certainly a network problem, not "invalid".
  if (!responded.length && results.every((r) => /fetch failed|timeout|abort|network/i.test(r.error || ''))) {
    return res.status(503).json({ verified: false, error: 'no sources reachable' });
  }

  const target = isF ? canon(q) : top(withFormula.map((r) => r.c));
  const agreeing = withFormula.filter((r) => r.c === target);
  const conflicts = withFormula.filter((r) => r.c !== target).map((r) => ({ source: r.source, formula: r.formula }));
  const verified = !!target && agreeing.length >= 2;

  const pick = (k) => {
    const pool = agreeing.length ? agreeing : [];
    return pool.find((r) => r[k])?.[k];
  };
  const smiles = top(agreeing.map((r) => r.smiles).filter(Boolean));

  res.setHeader('Cache-Control', 's-maxage=3600');
  res.status(200).json({
    query: q,
    formula: verified ? agreeing[0].formula : null,
    verified,
    agreeing: agreeing.map((r) => r.source),
    conflicts,
    checked: SOURCES.length,
    responded: responded.length,
    smiles: verified ? smiles || null : null,
    sdf3d: verified ? pick('sdf') || null : null,
    sources: results.map((r) => ({ source: r.source, ok: r.ok, formula: r.formula || null, error: r.error })),
  });
};
