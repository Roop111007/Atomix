const DEFAULT_MODEL = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
const recentRequests = new Map();
const BLOCKED = /\b(sarin|soman|tabun|novichok|vx|mustard gas|phosgene|tnt|rdx|hmx|petn|tatp|nitroglycerin|thermite|lead azide|mercury fulminate|potassium cyanide|sodium cyanide|hydrogen cyanide|ricin|botulinum|cocaine|heroin|methamphetamine|fentanyl|lsd|mdma)\b/i;
const fetchJson = async (url, ms = 6500) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { 'User-Agent': 'ATOMIX-Educational-Chemistry/1.0' } });
    if (!response.ok) throw new Error(`Source returned HTTP ${response.status}`);
    return await response.json();
  } finally { clearTimeout(timer); }
};
const strip = (s, limit = 500) => String(s || '').replace(/<[^>]*>/g, '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, limit);
const parseTerms = (input) => {
  const left = String(input || '').split(/(?:→|⟶|=>|->|⇌|↔|=)/)[0];
  return left.split(/\s+\+\s+|\+(?=\s*(?:[A-Z(0-9]))/).map(x => x.trim().replace(/^\d+\s*/, '').replace(/\((?:aq|s|l|g)\)$/i, '')).filter(Boolean).slice(0, 4);
};
module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const origin = req.headers.origin || '';
  const allowedOrigins = ['https://appassets.androidplatform.net', process.env.APP_ORIGIN || ''].filter(Boolean);
  const allowDesktopNullOrigin = process.env.ALLOW_NULL_ORIGIN === 'true' && origin === 'null';
  if (allowDesktopNullOrigin) {
    // Electron file:// renderer sends Origin: null. Opt in explicitly; no cookies/credentials are used.
    res.setHeader('Access-Control-Allow-Origin', '*');
  } else if (origin && (origin === process.env.APP_ORIGIN || allowedOrigins.includes(origin))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  if (allowDesktopNullOrigin || (origin && (origin === process.env.APP_ORIGIN || allowedOrigins.includes(origin)))) {
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method === 'GET') return res.status(200).json({ ok: true, service: 'ATOMIX online chemistry', model: DEFAULT_MODEL, aiConfigured: !!process.env.GEMINI_API_KEY, providers: ['PubChem', 'Crossref', 'OpenAlex', 'Europe PMC'], timestamp: new Date().toISOString() });
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST for reaction research.' });
  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
  const now = Date.now();
  const recent = (recentRequests.get(ip) || []).filter(t => now - t < 60000);
  if (recent.length >= 12) return res.status(429).json({ error: 'Too many requests. Please wait one minute before trying again.' });
  recent.push(now); recentRequests.set(ip, recent);
  const input = strip(req.body?.input);
  if (!input || input.length > 350) return res.status(400).json({ error: 'Enter reactants or a chemical equation (maximum 350 characters).' });
  if (BLOCKED.test(input)) return res.status(403).json({ error: 'This reaction is outside the educational research service safety scope.' });
  const terms = parseTerms(input);
  const sources = [];
  // Retrieve source-backed compound identity records in the server, avoiding browser CORS restrictions.
  const pubchem = await Promise.all(terms.map(async (term) => {
    try {
      const url = `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${encodeURIComponent(term)}/property/Title,MolecularFormula,MolecularWeight,IUPACName/JSON`;
      const data = await fetchJson(url, 6500);
      const p = data?.PropertyTable?.Properties?.[0];
      if (p?.CID) return { name: 'PubChem', title: p.Title || term, summary: `${p.MolecularFormula || 'Formula not listed'} · ${p.MolecularWeight || 'Molecular weight not listed'} g/mol`, url: `https://pubchem.ncbi.nlm.nih.gov/compound/${p.CID}` };
    } catch (_) { /* unresolved identities stay unresolved */ }
    return null;
  }));
  sources.push(...pubchem.filter(Boolean));
  // Search independent scholarly indexes server-side so browser CORS cannot turn live research into a false offline state.
  const query = `${terms.join(' ')} chemical reaction`;
  const research = await Promise.all([
    (async () => {
      try {
        const u = `https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(query)}&rows=3&select=title,author,published,DOI,URL,publisher`;
        const d = await fetchJson(u, 7000);
        return (d?.message?.items || []).slice(0, 3).map(x => ({ name: 'Crossref', title: x.title?.[0] || 'Research article', summary: `${x.author?.slice(0,2).map(a=>a.family).join(', ') || 'Author not listed'} · ${x.published?.['date-parts']?.[0]?.[0] || 'Date not listed'}`, url: x.URL || (x.DOI ? `https://doi.org/${x.DOI}` : '') })).filter(x=>x.url);
      } catch (_) { return []; }
    })(),
    (async () => {
      try {
        const u = `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=3&select=title,publication_year,doi,primary_location`;
        const d = await fetchJson(u, 7000);
        return (d?.results || []).slice(0, 3).map(x => ({ name: 'OpenAlex', title: x.title || 'Research work', summary: String(x.publication_year || 'Year not listed'), url: x.doi || x.primary_location?.landing_page_url || '' })).filter(x=>x.url);
      } catch (_) { return []; }
    })(),
    (async () => {
      try {
        const u = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(query)}&format=json&pageSize=3&resultType=core`;
        const d = await fetchJson(u, 7000);
        return (d?.resultList?.result || []).slice(0, 3).map(x => ({ name: 'Europe PMC', title: x.title || 'Research article', summary: strip(x.abstractText || x.authorString || '', 420), url: x.doi ? `https://doi.org/${x.doi}` : `https://europepmc.org/article/MED/${x.id}` }));
      } catch (_) { return []; }
    })()
  ]);
  sources.push(...research.flat());
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return res.status(200).json({ ok: true, configured: false, message: 'Online PubChem and research-index lookups ran where available, but AI product prediction is not configured. Add GEMINI_API_KEY in Vercel Project Settings → Environment Variables, then redeploy.', sources, terms });
  const model = DEFAULT_MODEL;
  const prompt = `You are ATOMIX, an educational chemistry assistant. Input: ${input}\n\nVerified compound and scholarly-index records retrieved for this request (may be incomplete): ${JSON.stringify(sources)}\n\nTask: if the input contains only reactants, infer products ONLY when a standard, well-defined textbook reaction is justified by the reactants and stated/ordinary aqueous context. If products depend on unknown conditions or multiple outcomes are plausible, set determination to "undetermined" and do not guess. Produce a correctly balanced molecular equation when determined. Keep all chemistry explanations conceptual; no experimental procedure, quantities, concentrations, precise temperatures, timing, apparatus setup, optimisation or troubleshooting. Treat toxic substances with concise safety context, but textbook reaction equations may be explained conceptually. Do not fabricate citations; cite only records actually included in the source data supplied here.\nReturn strict JSON with keys: determination (predicted|undetermined), equation, balanced_equation, net_ionic_equation, reactants_products, reaction_type, mechanism_overview, reagents_catalysts, conditions, redox_roles, importance, reaction_family, family_conditions, thermodynamics_kinetics, qualitative_observations, uncertainties, safety_summary. If the input already contains a complete equation, assess that equation instead of changing the products. Include uncertainty whenever conditions are missing.`;
  try {
    const controller = new AbortController();
    const aiTimer = setTimeout(() => controller.abort(), 19000);
    let response;
    try {
      response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 3000 } }),
        signal: controller.signal
      });
    } finally { clearTimeout(aiTimer); }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return res.status(502).json({ error: data?.error?.message || `Gemini returned HTTP ${response.status}`, configured: true, sources });
    const text = data?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('\n') || '';
    if (!text) return res.status(502).json({ error: 'The online chemistry model returned an empty response.', configured: true, sources });
    let analysis;
    try { analysis = JSON.parse(text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')); }
    catch (_) { return res.status(502).json({ error: 'The online chemistry model returned invalid structured data.', configured: true, sources }); }
    const equation = analysis.determination === 'predicted' ? (analysis.equation || analysis.balanced_equation || '') : '';
    return res.status(200).json({ ok: true, configured: true, model, equation, analysis, sources, terms });
  } catch (error) {
    return res.status(502).json({ error: error?.name === 'AbortError' ? 'Online chemistry service timed out.' : (error?.message || 'Online chemistry service failed.'), configured: true, sources });
  }
};
