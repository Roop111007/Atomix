"""ATOMIX chemistry-aware handwriting corrector (free, no paid AI, no API key).

Input : several noisy readings of one handwritten formula (ML Kit, Tesseract,
        the on-device glyph matcher ...).
Output: ranked, chemically valid formulas, e.g.  H3PN8  ->  H3PO4.

How it works (a small "noisy channel" model):
  1. Handwriting confusion model - weighted edit distance where look-alike
     characters (O/0/Q, 1/l/I, S/5, 8/B, 4/9, N/O ...) are cheap to swap.
  2. Chemistry knowledge        - a lexicon of common compounds/ions with a
     "how likely would a student write this" prior.
  3. Chemistry validity         - a real formula parser plus an oxidation-state
     balance check, so impossible strings like H3PN8 are rejected.
  4. Online verification        - the best candidates are looked up in PubChem
     and boosted when PubChem really has a compound with that formula.
"""
import json
import re
import threading
import urllib.parse
import urllib.request
from functools import lru_cache
from collections import Counter

from _lexicon import LEXICON  # noqa: E402  (list of (formula, name, tier))

ELEMENTS = (
    "H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn "
    "Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce "
    "Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn "
    "Fr Ra Ac Th Pa U Np Pu Am Cm"
).split()
ELEMENT_SET = set(ELEMENTS)

# Common oxidation states (generous - this is a plausibility filter, not a proof).
OX = {
    "H": [1, -1], "Li": [1], "Na": [1], "K": [1], "Rb": [1], "Cs": [1], "Fr": [1],
    "Be": [2], "Mg": [2], "Ca": [2], "Sr": [2], "Ba": [2], "Ra": [2],
    "B": [3, -3], "Al": [3], "Ga": [3, 1], "In": [3, 1], "Tl": [1, 3],
    "C": [4, 3, 2, 1, 0, -1, -2, -3, -4], "Si": [4, -4, 2], "Ge": [4, 2], "Sn": [2, 4], "Pb": [2, 4],
    "N": [5, 4, 3, 2, 1, -1, -2, -3], "P": [5, 3, 1, -3], "As": [5, 3, -3], "Sb": [5, 3, -3], "Bi": [3, 5],
    "O": [-2, -1, -0.5, 2], "S": [6, 4, 2, -2, -1, 0, 2.5], "Se": [6, 4, -2], "Te": [6, 4, -2], "Po": [4, 2],
    "F": [-1], "Cl": [-1, 1, 3, 5, 7, 4], "Br": [-1, 1, 3, 5, 7], "I": [-1, 1, 3, 5, 7], "At": [-1],
    "Sc": [3], "Ti": [4, 3, 2], "V": [5, 4, 3, 2], "Cr": [6, 3, 2, 5], "Mn": [7, 6, 4, 2, 3],
    "Fe": [3, 2, 6], "Co": [2, 3], "Ni": [2, 3], "Cu": [2, 1], "Zn": [2], "Ag": [1, 2],
    "Cd": [2], "Hg": [2, 1], "Au": [3, 1], "Pt": [4, 2], "Pd": [2, 4], "Zr": [4], "Mo": [6, 4, 3],
    "W": [6, 4], "Ru": [3, 4, 8], "Os": [4, 8], "Ir": [3, 4], "Rh": [3], "U": [6, 4], "Th": [4],
    "He": [0], "Ne": [0], "Ar": [0], "Kr": [0, 2], "Xe": [0, 2, 4, 6], "Rn": [0],
}
DEFAULT_OX = list(range(-1, 9))

# ---------------------------------------------------------------- confusion model
SUB_COST = {}


def _pair(a, b, cost):
    for x, y in ((a, b), (b, a)):
        SUB_COST[(x, y)] = min(cost, SUB_COST.get((x, y), 9))


for a, b, c in [
    ("O", "0", .2), ("O", "Q", .5), ("O", "D", .6), ("O", "C", .6), ("0", "D", .5), ("0", "Q", .6), ("C", "G", .6),
    ("0", "6", .6), ("0", "8", .5), ("O", "U", .7), ("N", "O", .7), ("N", "M", .5), ("N", "H", .5), ("H", "K", .7),
    ("1", "I", .25), ("1", "l", .25), ("I", "l", .25), ("1", "|", .2), ("1", "7", .6), ("I", "T", .7), ("l", "i", .5),
    ("S", "5", .3), ("S", "8", .6), ("8", "B", .4), ("8", "3", .6), ("8", "6", .5), ("8", "4", .7), ("8", "9", .6),
    ("4", "9", .5), ("4", "A", .6), ("9", "g", .4), ("9", "q", .5), ("9", "7", .7), ("3", "5", .6), ("5", "6", .6),
    ("2", "Z", .3), ("2", "7", .7), ("6", "G", .4), ("6", "b", .5), ("U", "V", .4), ("V", "Y", .6),
    ("K", "X", .6), ("P", "F", .5), ("P", "R", .5), ("F", "E", .6), ("B", "R", .6), ("B", "3", .7), ("A", "R", .7),
    ("(", "C", .6), (")", "J", .7), ("(", "[", .2), (")", "]", .2), ("(", "1", .6), (")", "1", .6),
    ("z", "2", .3), ("o", "0", .3), ("s", "5", .4), ("i", "1", .5), ("q", "9", .5), ("b", "6", .5), ("t", "7", .7),
    ("H", "4", .7), ("L", "4", .7), ("T", "7", .6), ("Z", "7", .7), ("Y", "4", .7),
]:
    _pair(a, b, c)
for ch in "cosvwxzkpu":  # same letter, only the case is uncertain
    _pair(ch, ch.upper(), .15)
for ch in "abdefghijmnqrty":
    _pair(ch, ch.upper(), .5)

INDEL = 1.0
OTHER_SUB = 1.3


def sub_cost(a, b):
    if a == b:
        return 0.0
    return SUB_COST.get((a, b), OTHER_SUB)


def align(src, dst):
    """Weighted edit distance src->dst plus the list of non-trivial operations."""
    n, m = len(src), len(dst)
    d = [[0.0] * (m + 1) for _ in range(n + 1)]
    back = [[None] * (m + 1) for _ in range(n + 1)]
    for i in range(1, n + 1):
        d[i][0] = i * INDEL
        back[i][0] = "del"
    for j in range(1, m + 1):
        d[0][j] = j * INDEL
        back[0][j] = "ins"
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            s = d[i - 1][j - 1] + sub_cost(src[i - 1], dst[j - 1])
            de = d[i - 1][j] + INDEL
            ins = d[i][j - 1] + INDEL
            best = min(s, de, ins)
            d[i][j] = best
            back[i][j] = "sub" if best == s else ("del" if best == de else "ins")
    ops, i, j = [], n, m
    while i > 0 or j > 0:
        k = back[i][j]
        if k == "sub":
            if src[i - 1] != dst[j - 1]:
                ops.append((src[i - 1], dst[j - 1]))
            i, j = i - 1, j - 1
        elif k == "del":
            ops.append((src[i - 1], ""))
            i -= 1
        else:
            ops.append(("", dst[j - 1]))
            j -= 1
    ops.reverse()
    return d[n][m], ops


# ---------------------------------------------------------------- parsing
SUPERSCRIPT = str.maketrans("⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻₀₁₂₃₄₅₆₇₈₉₊₋", "0123456789+-0123456789+-")


def clean(text):
    """Normalise raw OCR output to the characters a formula can contain."""
    s = str(text or "").translate(SUPERSCRIPT)
    s = s.replace("−", "-").replace("–", "-").replace("—", "-").replace("•", "·").replace("∙", "·").replace("⋅", "·")
    s = re.sub(r"\s+", "", s)
    s = s.replace(".", "·")
    s = s.replace("{", "(").replace("}", ")")
    s = re.sub(r"[^A-Za-z0-9()\[\]+\-·.^]", "", s)
    s = s.strip("+-·^")
    return s[:40]


TOKEN = re.compile(r"([A-Z][a-z]?)|(\d+)|([(\[])|([)\]])")


def _parse_group(s):
    """Parse a formula without charge/hydrate into Counter, or None."""
    stack = [Counter()]
    opens = []
    i = 0
    last = None  # what a following number applies to
    while i < len(s):
        m = TOKEN.match(s, i)
        if not m:
            return None
        el, num, op, cl = m.groups()
        i = m.end()
        if el:
            if el not in ELEMENT_SET:
                return None
            stack[-1][el] += 1
            last = ("el", el)
        elif op:
            stack.append(Counter())
            opens.append(op)
            last = None
        elif cl:
            if len(stack) < 2 or opens.pop() != ("(" if cl == ")" else "["):
                return None
            grp = stack.pop()
            stack[-1].update(grp)
            last = ("grp", grp)
        else:
            n = int(num)
            if n == 0 or n > 99 or last is None or (len(num) > 1 and num[0] == "0"):
                return None
            if last[0] == "el":
                stack[-1][last[1]] += n - 1
            else:
                for k, v in last[1].items():
                    stack[-1][k] += v * (n - 1)
            last = None
    if len(stack) != 1 or not stack[0]:
        return None
    return stack[0]


@lru_cache(maxsize=20000)
def _parse_cached(text):
    """Return a list of (Counter, charge) interpretations; [] when not a formula."""
    s = clean(text)
    if not s or not re.match(r"^[A-Z(\[]", s):
        return []
    outs = []
    charges = [(s, 0)]
    m = re.match(r"^(.*?)\^?(\d?)([+-])$", s)
    if m and m.group(1):
        base, dig, sign = m.groups()
        c = (int(dig) if dig else 1) * (1 if sign == "+" else -1)
        charges.append((base, c))
        if dig:  # "SO42-" may also mean SO4 + "2-"; "NO3-" keeps its digit as subscript
            charges.append((base + dig, 1 if sign == "+" else -1))
    for body, ch in charges:
        parts = re.split(r"[·.](?=\d*[A-Z(\[])", body)
        total = Counter()
        ok = True
        for part in parts:
            mm = re.match(r"^(\d+)?(.+)$", part)
            mult = int(mm.group(1)) if (mm.group(1) and len(parts) > 1) else 1
            body_part = mm.group(2) if (mm.group(1) and len(parts) > 1) else part
            g = _parse_group(body_part)
            if g is None:
                ok = False
                break
            for k, v in g.items():
                total[k] += v * mult
        if ok and total:
            outs.append((total, ch))
    return tuple(outs)


def parse_formula(text):
    return list(_parse_cached(text))


MIXED_OK = {"Fe", "Pb", "Mn", "Co", "N", "S", "Cl"}  # may hold two oxidation states in one formula


def _contribs(el, n, strict=False):
    """Possible total oxidation number contributed by n atoms of one element."""
    if el == "C":  # carbon chains: every carbon can differ
        return set(range(-4 * n, 4 * n + 1))
    states = OX.get(el, DEFAULT_OX)
    if strict and el == "O":
        states = [-2]
    out = {round(st * n, 2) for st in states}
    if el in MIXED_OK and 2 <= n <= 4:
        for a in states:
            for b in states:
                for k in range(1, n):
                    out.add(round(a * k + b * (n - k), 2))
    return out


def plausible(counts, charge=0, strict=False):
    """Can the atoms take common oxidation states that add up to the charge?
    Deliberately strict for inorganic formulas: one state per element, no huge
    counts of one heavy atom (so 'H3PN8' is impossible but 'H3PO4' is fine)."""
    if len(counts) == 1:  # elements / allotropes: S8, P4, O2, N2 ...
        (el, n), = counts.items()
        return n <= 8 and float(charge) in {0.0, float(charge)} and n * 1 > 0
    for el, n in counts.items():
        if el not in ("C", "H", "O") and n > 6:
            return False
        if n > 60:
            return False
    # Neutral closed-shell hydrocarbons and halogenated derivatives require
    # a non-negative integer degree of unsaturation (DBE). Without this
    # structural check, the broad carbon oxidation-state range accepts C9H1.
    organic_elements = {"C", "H", "F", "Cl", "Br", "I"}
    if float(charge) == 0.0 and "C" in counts and set(counts).issubset(organic_elements):
        carbon = counts.get("C", 0)
        hydrogen = counts.get("H", 0)
        halogens = sum(counts.get(el, 0) for el in ("F", "Cl", "Br", "I"))
        dbe = (2 * carbon + 2 - hydrogen - halogens) / 2
        if dbe < 0 or abs(dbe - round(dbe)) > 1e-8:
            return False
    reach = {0.0}
    for el, n in counts.items():
        c = _contribs(el, n, strict)
        reach = {round(r + x, 2) for r in reach for x in c}
        if len(reach) > 5000:
            return True
    return float(charge) in reach


def is_plausible(text):
    return any(plausible(c, ch) for c, ch in parse_formula(text))


def plausibility(text):
    """0 = balances with ordinary states (O is -2), 1 = only with peroxide-type oxygen, None = impossible."""
    interp = parse_formula(text)
    if any(plausible(c, ch, True) for c, ch in interp):
        return 0
    if any(plausible(c, ch) for c, ch in interp):
        return 1
    return None


def canonical(text):
    interp = parse_formula(text)
    if not interp:
        return None
    return tuple(sorted(interp[0][0].items()))


# ---------------------------------------------------------------- lexicon
LEX = {}
for _f, _n, _t in LEXICON:
    LEX[_f] = (_n, _t)
for _el in ELEMENTS:
    LEX.setdefault(_el, ("Element " + _el, 3))
PRIOR = {1: 0.55, 2: 0.30, 3: 0.12}


def _generate(raw, budget=1.5, max_subs=2):
    """All strings reachable from raw by <= max_subs confusable substitutions."""
    seen = {raw: 0.0}
    frontier = [(raw, 0.0, 0)]
    alt = {}
    for (a, b), c in SUB_COST.items():
        alt.setdefault(a, []).append((b, c))
    while frontier:
        s, cost, k = frontier.pop()
        if k >= max_subs:
            continue
        for i, ch in enumerate(s):
            for b, c in alt.get(ch, ()):
                if c > 0.75 and cost + c > budget:
                    continue
                t = s[:i] + b + s[i + 1:]
                tc = cost + c
                if tc <= budget and tc < seen.get(t, 9):
                    seen[t] = tc
                    frontier.append((t, tc, k + 1))
    return seen


def _describe(ops):
    names = []
    for a, b in ops:
        if a and b:
            names.append(f"{a}→{b}")
        elif a:
            names.append(f"drop {a}")
        else:
            names.append(f"add {b}")
    return ", ".join(names)


def rank(candidates, limit=6):
    """candidates: [{'text': str, 'source': str, 'rank': int}]  ->  scored list (no network)."""
    reads = []
    for i, c in enumerate(candidates[:14]):
        t = clean(c.get("text") if isinstance(c, dict) else c)
        if len(t) >= 1:
            r = c.get("rank", i) if isinstance(c, dict) else i
            src = c.get("source", "ocr") if isinstance(c, dict) else "ocr"
            reads.append((t, src, int(r) if str(r).lstrip("-").isdigit() else i))
    pool = {}

    def put(formula, cost, name, how, src, rd, ops, prior):
        penalty = 0.12 * min(rd, 5)
        score = cost + penalty - prior
        e = pool.get(formula)
        if e is None:
            pool[formula] = {"formula": formula, "name": name, "score": score, "how": how,
                             "sources": {src}, "ops": ops, "votes": 1, "prior": prior}
        else:
            e["votes"] += 1
            e["sources"].add(src)
            if score < e["score"]:
                e.update(score=score, how=how, ops=ops)

    for raw, src, rd in reads:
        # (a) known compounds / ions close to what was read
        for f, (name, tier) in LEX.items():
            if abs(len(f) - len(raw)) > 3:
                continue
            cost, ops = align(raw, f)
            if cost <= max(1.0, 0.34 * len(f) + 0.3) and cost <= 2.3:
                put(f, cost, name, "known", src, rd, ops, PRIOR[tier] + (0.3 if cost == 0 else 0.0))
        # (b) any chemically valid formula reachable by look-alike swaps (must earn its edits)
        for cand, c in _generate(raw).items():
            if cand == raw or cand in LEX:
                continue
            if clean(cand) != cand:
                continue
            lvl = plausibility(cand)
            if lvl is None:
                continue
            put(cand, c + 0.9 + 0.35 * lvl, None, "valid", src, rd, align(raw, cand)[1], 0.0)
        # (c) the raw reading itself, penalised when it cannot exist
        if raw not in LEX and parse_formula(raw):
            lvl = plausibility(raw)
            # Do not surface a chemically impossible raw OCR string as an
            # accepted candidate. Plausible near-neighbours are ranked above.
            if lvl is not None:
                put(raw, 0.35 * lvl, None, "as-read", src, rd, [], 0.0)

    # agreement between independent readers is strong evidence
    for e in pool.values():
        e["score"] -= 0.18 * (len(e["sources"]) - 1) + 0.04 * (e["votes"] - 1)
    ranked = sorted(pool.values(), key=lambda e: (e["score"], len(e["formula"])))[:limit + 4]
    return ranked, reads


# ---------------------------------------------------------------- online verification
_PUBCHEM_CACHE = {}


def _pubchem(formula, timeout=4.0):
    if formula in _PUBCHEM_CACHE:
        return _PUBCHEM_CACHE[formula]
    result = None
    try:
        url = ("https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/"
               + urllib.parse.quote(formula, safe="") + "/property/MolecularFormula,Title/JSON")
        req = urllib.request.Request(url, headers={"User-Agent": "ATOMIX-Educational-Chemistry/1.0"})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            data = json.loads(resp.read().decode("utf-8", "replace"))
        want = canonical(formula)
        for p in data.get("PropertyTable", {}).get("Properties", [])[:5]:
            got = canonical(p.get("MolecularFormula", ""))
            if got and got == want:
                result = {"title": p.get("Title") or formula, "cid": p.get("CID")}
                break
    except Exception:
        result = None  # offline, rate-limited or unknown: simply "not verified"
    _PUBCHEM_CACHE[formula] = result
    if len(_PUBCHEM_CACHE) > 2000:
        _PUBCHEM_CACHE.clear()
    return result


def verify_online(entries, top=4, timeout=4.0):
    """Look the best few candidates up in PubChem in parallel. Returns True if reachable."""
    jobs = []
    out = {}

    def work(f):
        out[f] = _pubchem(f, timeout)

    for e in entries[:top]:
        if e["formula"] in LEX and LEX[e["formula"]][1] == 1:
            # very common school compounds: still verify, but it is not essential
            pass
        t = threading.Thread(target=work, args=(e["formula"],), daemon=True)
        t.start()
        jobs.append(t)
    for t in jobs:
        t.join(timeout + 1.0)
    for e in entries[:top]:
        info = out.get(e["formula"])
        if info:
            e["verified"] = info
            e["score"] -= 0.6
            if not e.get("name"):
                e["name"] = info["title"]
    return any(out.values())


def correct(candidates, online=True, limit=6):
    ranked, reads = rank(candidates, limit)
    if not ranked:
        return {"results": [], "readings": [r[0] for r in reads], "online": False}
    reachable = verify_online(ranked) if online else False
    ranked.sort(key=lambda e: (e["score"], len(e["formula"])))
    ranked = ranked[:limit]
    # confidence: softmax over scores (lower = better)
    import math
    w = [math.exp(-2.2 * (e["score"] - ranked[0]["score"])) for e in ranked]
    z = sum(w)
    results = []
    novel_kept = 0
    for idx, (e, wi) in enumerate(zip(ranked, w)):
        share = wi / z
        if idx > 0 and share < 0.08:
            continue  # long tail of unlikely guesses only adds noise
        if e["how"] == "valid" and not e.get("verified"):
            if novel_kept >= 1 and idx > 0:
                continue  # at most one invented formula per answer
            novel_kept += 1
        reason = []
        if e["ops"]:
            reason.append("fixed look-alike characters (" + _describe(e["ops"]) + ")")
        if e.get("verified"):
            reason.append("PubChem has this compound")
        elif e["how"] == "known":
            reason.append("matches a common compound")
        elif e["how"] == "implausible":
            reason.append("as written, but no normal oxidation states balance - check it")
        elif e["how"] == "as-read":
            reason.append("read as written and chemically valid")
        results.append({
            "formula": e["formula"],
            "name": e.get("name") or "",
            "confidence": round(wi / z, 3),
            "verified": bool(e.get("verified")),
            "pubchemCid": (e.get("verified") or {}).get("cid"),
            "changed": bool(e["ops"]),
            "reason": "; ".join(reason) or "valid formula",
            "sources": sorted(e["sources"]),
        })
    return {"results": results, "readings": [r[0] for r in reads], "online": bool(reachable)}
