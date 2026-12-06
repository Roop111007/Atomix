/* ATOMIX chemistry validation and oxidation-state corrections.
   Conservative rule engine: rejects only clear valence impossibilities; ambiguous
   structures are sent for review rather than fabricated. */
(function () {
  'use strict';
  const SUB = {'₀':'0','₁':'1','₂':'2','₃':'3','₄':'4','₅':'5','₆':'6','₇':'7','₈':'8','₉':'9',
    '⁰':'0','¹':'1','²':'2','³':'3','⁴':'4','⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9','⁺':'+','⁻':'-'};
  function normalise(s) {
    return String(s || '').trim()
      .replace(/([⁰¹²³⁴⁵⁶⁷⁸⁹]*[⁺⁻])$/, m => '^' + [...m].map(c => SUB[c] || c).join(''))
      .replace(/[₀-₉]/g, c => SUB[c] || c)
      .replace(/[−–]/g,'-').replace(/\s+/g,'');
  }
  function splitCharge(s) {
    s = normalise(s);
    s = s.replace(/\^([+-])(\d*)$/, (_, sign, magnitude) => '^' + (magnitude || '') + sign);
    let m = s.match(/^(.*?)(?:\^(\d*)([+-])|([+-])(\d*))$/);
    if (!m) return {formula:s, charge:null};
    const mag = +(m[2] || m[5] || 1);
    const sign = (m[3] || m[4]) === '+' ? 1 : -1;
    return {formula:m[1], charge:mag*sign};
  }
  function parseFormula(input) {
    const raw = normalise(input), chargeInfo = splitCharge(raw);
    const parts = chargeInfo.formula.split(/[·.]/);
    const total = {};
    for (let part of parts) {
      if (!part) throw Error('Formula is incomplete.');
      let mult = 1;
      const mm = part.match(/^(\d+)(?=[A-Z(\[])/);
      if (mm) { mult=+mm[1]; part=part.slice(mm[0].length); }
      let i=0;
      function number(){const m=part.slice(i).match(/^\d+/);if(!m)return 1;i+=m[0].length;return +m[0];}
      function group(end) {
        const out={};
        while(i<part.length) {
          const ch=part[i];
          if(ch===')'||ch===']'){if(ch!==end)throw Error('Mismatched brackets in formula.');i++;return out;}
          if(ch==='('||ch==='['){i++;const inner=group(ch==='('?')':']');const n=number();for(const e in inner)out[e]=(out[e]||0)+inner[e]*n;continue;}
          const em=part.slice(i).match(/^[A-Z][a-z]?/);
          if(!em)throw Error('Unrecognised formula near "'+part.slice(i)+'".');
          const e=em[0];i+=e.length;const n=number();out[e]=(out[e]||0)+n;
        }
        if(end)throw Error('Unclosed bracket in formula.');
        return out;
      }
      const parsed=group(null);
      if(i!==part.length)throw Error('Could not read the complete formula.');
      for(const e in parsed)total[e]=(total[e]||0)+parsed[e]*mult;
    }
    if(!Object.keys(total).length)throw Error('Enter a chemical formula.');
    return {atoms:total,charge:chargeInfo.charge,formula:chargeInfo.formula};
  }
  const HAL=['F','Cl','Br','I'], G1=['Li','Na','K','Rb','Cs'], G2=['Be','Mg','Ca','Sr','Ba'];

  function validateFormula(input) {
    let p; try {p=parseFormula(input);} catch(e){return {valid:false,message:e.message};}
    const a=p.atoms, els=Object.keys(a);
    // Clear organic valence failures
    if(a.C && els.every(e=>['C','H','F','Cl','Br','I'].includes(e))) {
      const h=a.H||0, hal=HAL.reduce((n,e)=>n+(a[e]||0),0);
      const dbe=(2*a.C+2-h-hal)/2;
      if(dbe<0 || Math.abs(dbe-Math.round(dbe))>1e-8)
        return {valid:false,message:'This formula violates ordinary carbon/hydrogen/halogen valence. Check the atom counts and charge.'};
    }
    // Hydrogen cannot exceed four bonds on carbon
    if(a.C===1 && a.H>4 && els.every(e=>['C','H'].includes(e)) && (p.charge===null||p.charge===0))
      return {valid:false,message:'Neutral carbon has a maximum of four ordinary covalent bonds; this formula is not a valid neutral molecule.'};
    // Extremely sparse organics (C9H1 etc.) are invalid
    if(a.C && a.H !== undefined && a.H < a.C * 0.2 && els.every(e=>['C','H'].includes(e)))
      return {valid:false,message:'This formula has far too few hydrogen atoms for a realistic hydrocarbon. Check the formula.'};
    return {valid:true,atoms:a,charge:p.charge,formula:p.formula};
  }

  function oxidationStates(input, chargeArg) {
    // FIRST reject invalid formulas
    const v = validateFormula(input);
    if (!v.valid) throw Error(v.message || 'Invalid formula');

    const p = parseFormula(input), a = p.atoms, charge = (p.charge === null ? Number(chargeArg || 0) : p.charge);
    const els = Object.keys(a), ox = {}, notes = []; let siteStates = null;

    if (els.length === 1) {
      ox[els[0]] = charge / a[els[0]];
      return {ox, note: 'Elemental/monatomic species: oxidation state follows the total charge.'};
    }

    for (const e of els) {
      if (G1.includes(e)) ox[e] = 1;
      else if (G2.includes(e)) ox[e] = 2;
      else if (e === 'Al') ox[e] = 3;
      else if (['Zn', 'Cd'].includes(e)) ox[e] = 2;
      else if (e === 'Ag') ox[e] = 1;
      else if (e === 'F') ox[e] = -1;
    }

    // Fluorine is more electronegative than oxygen: OF2 has O(+2)
    if (a.O && a.F && els.every(e => ['O', 'F'].includes(e))) {
      ox.O = (charge + a.F) / a.O;
      notes.push('Oxygen is positive in an oxygen fluoride; fluorine is −1.');
    } else if (a.Cr === 1 && a.O === 5 && els.length === 2 && !a.H && charge === 0) {
      ox.Cr = 6;
      siteStates = {O: [{label: 'oxo oxygen', count: 1, value: -2}, {label: 'peroxide oxygen', count: 4, value: -1}]};
      notes.push('CrO5 contains one oxo oxygen (−2) and four peroxide oxygens (−1); oxygen does not have one common oxidation state in this molecule.');
    } else if (a.O && (a.O === 2 && (a.H === 2 || a.Na === 2 || a.Ba === 1 || a.Ca === 1))) {
      for (const e of els) if (e !== 'O' && ox[e] === undefined) {
        const fixedSum = Object.entries(ox).reduce((n, [k, v]) => n + v * a[k], 0);
        ox[e] = (charge - fixedSum + a.O) / a[e];
      }
      ox.O = -1;
      notes.push('Peroxide oxygen is −1.');
    } else if (a.O) ox.O = -2;

    if (a.H && ox.H === undefined) ox.H = (els.some(e => G1.includes(e) || G2.includes(e)) ? -1 : 1);
    for (const e of HAL) if (a[e] && ox[e] === undefined) ox[e] = -1;

    const unknown = els.filter(e => ox[e] === undefined && !(siteStates && siteStates[e]));
    const siteSum = siteStates ? Object.values(siteStates).flat().reduce((sum, site) => sum + site.count * site.value, 0) : 0;
    const fixedSum = Object.entries(ox).reduce((n, [e, v]) => n + v * a[e], 0);

    if (unknown.length > 1) throw Error('Cannot determine a unique oxidation state: more than one element has an unknown state (' + unknown.join(', ') + ').');
    if (unknown.length === 1) {
      const val = (charge - fixedSum - siteSum) / a[unknown[0]];
      // Reject non-integer oxidation states for common cases
      if (Math.abs(val - Math.round(val)) > 1e-6 && !['O', 'S', 'N', 'P', 'Cl', 'Br', 'I', 'Mn', 'Cr', 'Fe', 'Cu'].includes(unknown[0])) {
        throw Error('This formula does not produce integer oxidation states under ordinary rules. It is likely invalid.');
      }
      ox[unknown[0]] = val;
    } else if (Math.abs(fixedSum + siteSum - charge) > 1e-8) {
      throw Error('The usual oxidation-state rules do not balance to the stated overall charge. Check the formula and charge.');
    }

    return {ox, siteStates, note: notes.concat(['Sum of oxidation states equals the overall charge.']).join(' ')};
  }

  window.ATOMIXChemistry = {parseFormula, validateFormula, oxidationStates};

  function fmtOx(v) {
    return Number.isInteger(v) ? (v > 0 ? '+' + v : String(v)) : (v > 0 ? '+' : '−') + String(Number(Math.abs(v).toFixed(3)));
  }

  function install() {
    // ... keep existing ion badge + parseF wrappers ...

    const oxButton = document.getElementById('oxCalc');
    if (oxButton) oxButton.addEventListener('click', function (e) {
      e.stopImmediatePropagation();
      const input = document.getElementById('oxInput'), charge = document.getElementById('oxCharge'), out = document.getElementById('oxOut');
      try {
        const r = oxidationStates(input.value, charge.value);
        const rows = Object.entries(r.ox).map(([el, v]) => el + ': <b>' + fmtOx(v) + '</b>');
        if (r.siteStates) Object.entries(r.siteStates).forEach(([el, sites]) => sites.forEach(site => rows.push(el + ' (' + site.label + ' ×' + site.count + '): <b>' + fmtOx(site.value) + '</b>')));
        out.innerHTML = rows.join(' · ') + '<br><span class="mini">' + r.note + '</span>';
      } catch (err) {
        out.innerHTML = '<span style="color:#f87171">' + err.message + '</span>';
      }
    }, true);
    // The inline application calculates once before this add-on loads. Re-run
    // that initial calculation after this validation listener is installed.
    if (oxButton) oxButton.click();

    const oxInput = document.getElementById('oxInput');
    if (oxInput) oxInput.addEventListener('input', function () {
      const out = document.getElementById('oxOut'), value = oxInput.value.trim();
      if (!value) { out.textContent = 'Enter a chemical formula.'; return; }
      const result = validateFormula(value);
      if (!result.valid) { out.style.color = '#f87171'; out.textContent = 'Invalid formula: ' + result.message; }
      else { out.style.color = ''; }
    });

    // Prevent obvious impossible formulae
    const add = document.getElementById('bAdd'), formula = document.getElementById('fi'), box = document.getElementById('cands');
    if (formula) {
      formula.addEventListener('input', function () {
        const v = formula.value.trim();
        if (!v || !/^[A-Z]/.test(v) || /\s/.test(v)) { if (box) box.textContent = ''; return; }
        const result = validateFormula(v);
        if (box) box.textContent = result.valid ? '' : result.message;
      });
    }
    if (add && formula) add.addEventListener('click', function (e) {
      const v = formula.value.trim(); if (!v || /\s/.test(v)) return;
      const r = validateFormula(v);
      if (!r.valid) {
        e.preventDefault(); e.stopImmediatePropagation();
        if (box) box.textContent = r.message;
        const toast = document.getElementById('toast');
        if (toast) { toast.textContent = r.message; toast.classList.add('on'); }
      }
    }, true);

    // Let the drawing handler receive every stylus sample. The main handler
    // enforces a constant-time point cap without swallowing pointer events.
    const ink = document.getElementById('ink');
    if (ink) ink.style.touchAction = 'none';

    // Reduce yellow / gold accents
    const style = document.createElement('style');
    style.textContent = `
      :root {
        --accent: #8ba8d8;
        --gold: #a89b7a;
        --ac: #739bd5;
        --warn: #d28a62;
      }
      /* Tone down lab yellow glow */
      .t-lab #stage {
        background: radial-gradient(ellipse at 50% 35%, #1a2744, #0b1220 75%) !important;
      }
    `;
    document.head.appendChild(style);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install, {once: true});
  else install();
})();
