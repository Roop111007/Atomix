// atomix-guard.js — load BEFORE your 3D/lab code:  <script src="atomix-guard.js"></script>
// Exposes window.AtomixGuard.verify(input) -> {status:'ok'|'invalid'|'offline', ...}
// RULE: draw a structure ONLY when status === 'ok'. Never draw on 'invalid' or 'offline'.
(function (root) {
  const ELEMENTS = new Set(('H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr ' +
    'Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg ' +
    'Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og').split(' '));

  // Highest common positive oxidation state, used only for the oxygen sanity check.
  const MAX_OX = { H: 1, Li: 1, Na: 1, K: 1, Rb: 1, Cs: 1, Ag: 1, Be: 2, Mg: 2, Ca: 2, Sr: 2, Ba: 2, Zn: 2, Hg: 2, Cd: 2,
    B: 3, Al: 3, Ga: 3, Fe: 6, Co: 3, Ni: 3, Cu: 3, Au: 3, C: 4, Si: 4, Ge: 4, Sn: 4, Pb: 4, Ti: 4, Zr: 4,
    N: 5, P: 5, As: 5, Sb: 5, V: 5, S: 6, Se: 6, Cr: 6, Mo: 6, W: 6, U: 6, Cl: 7, Br: 7, I: 7, Mn: 7, Re: 7, Os: 8, Ru: 8, Xe: 8 };

  const config = { apiBase: '' }; // e.g. '' for same origin, or 'https://your-app.vercel.app'

  function add(into, from, mult) { for (const k in from) into[k] = (into[k] || 0) + from[k] * mult; }

  function parseGroup(s) {
    const stack = [{}];
    let i = 0;
    const num = () => { let n = ''; while (/\d/.test(s[i] || '')) n += s[i++]; return n ? +n : 1; };
    while (i < s.length) {
      const c = s[i];
      if ('([{'.includes(c)) { stack.push({}); i++; }
      else if (')]}'.includes(c)) {
        if (stack.length < 2) throw new Error('Unbalanced brackets');
        i++; const n = num(); const t = stack.pop(); add(stack[stack.length - 1], t, n);
      } else if (/[A-Z]/.test(c)) {
        let sym = c; i++;
        if (/[a-z]/.test(s[i] || '')) sym += s[i++];
        if (!ELEMENTS.has(sym)) throw new Error(`"${sym}" is not a known element`);
        add(stack[stack.length - 1], { [sym]: 1 }, num());
      } else throw new Error(`Unexpected character "${c}"`);
    }
    if (stack.length !== 1) throw new Error('Unbalanced brackets');
    return stack[0];
  }

  function parseFormula(f) {
    f = f.replace(/\s+/g, '').replace(/[₀-₉]/g, (d) => d.charCodeAt(0) - 0x2080);
    if (!f) throw new Error('Empty formula');
    const total = {};
    for (const part of f.split(/[·*]/)) { // hydrates: CuSO4·5H2O
      const m = part.match(/^(\d+)(.+)$/);
      add(total, parseGroup(m ? m[2] : part), m ? +m[1] : 1);
    }
    return total;
  }

  // Quick local warning only. The real decision is whether >=2 databases confirm it.
  function plausibility(c) {
    const O = c.O || 0;
    const others = Object.keys(c).filter((e) => e !== 'O');
    if (O && others.length) {
      let budget = 0;
      for (const e of others) { if (!(e in MAX_OX)) return { suspicious: false }; budget += MAX_OX[e] * c[e]; }
      if (O > 2 * budget) // even if every O were a peroxide (-1), there is no way to balance it
        return { suspicious: true, reason: `${O} oxygen atoms cannot be balanced by these atoms, even as peroxides` };
    }
    return { suspicious: false };
  }

  async function requireOnline() {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('offline');
    try {
      const r = await fetch(config.apiBase + '/api/compound?ping=1', { cache: 'no-store', signal: AbortSignal.timeout(4000) });
      if (!r.ok) throw new Error('offline');
    } catch (_) { throw new Error('offline'); }
  }

  async function verify(input) {
    const q = String(input || '').trim();
    if (!q) return { status: 'invalid', reason: 'Nothing entered' };

    let warning = null;
    if (/^[A-Za-z0-9()\[\]{}·*.₀-₉]+$/.test(q) && /[A-Z]/.test(q) && /\d|^[A-Z][a-z]?$/.test(q)) {
      try { warning = plausibility(parseFormula(q)); }
      catch (e) { return { status: 'invalid', reason: e.message }; } // bad symbols / brackets: stop, no network needed
    }

    try { await requireOnline(); }
    catch (_) { return { status: 'offline', reason: 'No connection. Cannot verify, so no structure is shown.' }; }

    let j;
    try {
      const r = await fetch(config.apiBase + '/api/compound?q=' + encodeURIComponent(q), { signal: AbortSignal.timeout(15000) });
      if (r.status === 503) return { status: 'offline', reason: 'Data sources unreachable. No structure is shown.' };
      j = await r.json();
    } catch (_) { return { status: 'offline', reason: 'Could not reach the server. No structure is shown.' }; }

    if (!j.verified) {
      const why = warning && warning.suspicious ? warning.reason + '. ' : '';
      return { status: 'invalid', reason: `${why}Not confirmed by at least 2 of ${j.checked} sources, so it is not shown as a real compound.`, detail: j };
    }
    return { status: 'ok', data: j }; // data.formula, data.smiles, data.sdf3d, data.agreeing, data.conflicts
  }

  root.AtomixGuard = { verify, parseFormula, plausibility, config };
})(typeof window !== 'undefined' ? window : globalThis);
