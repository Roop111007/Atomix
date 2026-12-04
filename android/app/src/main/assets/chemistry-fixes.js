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
    // Internal ion keys are stored as SO4^-2; accept them as well as SO4^2-.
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
    // Clear organic valence failures: degree of unsaturation must be a non-negative integer.
    if(a.C && els.every(e=>['C','H','F','Cl','Br','I'].includes(e))) {
      const h=a.H||0, hal=HAL.reduce((n,e)=>n+(a[e]||0),0);
      const dbe=(2*a.C+2-h-hal)/2;
      if(dbe<0 || Math.abs(dbe-Math.round(dbe))>1e-8)
        return {valid:false,message:'This formula violates ordinary carbon/hydrogen/halogen valence. Check the atom counts and charge.'};
    }
    // Hydrogen cannot exceed one ordinary covalent bond; CH5 is a clear invalid neutral formula.
    if(a.C===1 && a.H>4 && els.every(e=>['C','H'].includes(e)) && (p.charge===null||p.charge===0))
      return {valid:false,message:'Neutral carbon has a maximum of four ordinary covalent bonds; this formula is not a valid neutral molecule.'};
    return {valid:true,atoms:a,charge:p.charge,formula:p.formula};
  }
  function oxidationStates(input, chargeArg) {
    const p=parseFormula(input), a=p.atoms, charge=(p.charge===null?Number(chargeArg||0):p.charge);
    const els=Object.keys(a), ox={}, notes=[]; let siteStates=null;
    if(els.length===1){ox[els[0]]=charge/a[els[0]];return {ox,note:'Elemental/monatomic species: oxidation state follows the total charge.'};}
    for(const e of els){
      if(G1.includes(e))ox[e]=1;
      else if(G2.includes(e))ox[e]=2;
      else if(e==='Al')ox[e]=3;
      else if(['Zn','Cd'].includes(e))ox[e]=2;
      else if(e==='Ag')ox[e]=1;
      else if(e==='F')ox[e]=-1;
    }
    // Fluorine is more electronegative than oxygen: OF2 has O(+2).
    if(a.O && a.F && els.every(e=>['O','F'].includes(e))) {
      ox.O=(charge + a.F)/a.O;
      notes.push('Oxygen is positive in an oxygen fluoride; fluorine is −1.');
    } else if(a.Cr===1 && a.O===5 && els.length===2 && !a.H && charge===0) {
      ox.Cr=6; siteStates={O:[{label:'oxo oxygen',count:1,value:-2},{label:'peroxide oxygen',count:4,value:-1}]};
      notes.push('CrO5 contains one oxo oxygen (−2) and four peroxide oxygens (−1); oxygen does not have one common oxidation state in this molecule.');
    } else if(a.O && (a.O===2 && (a.H===2 || a.Na===2 || a.Ba===1 || a.Ca===1))) {
      for(const e of els)if(e!=='O'&&ox[e]===undefined) {
        const fixedSum=Object.entries(ox).reduce((n,[k,v])=>n+v*a[k],0);
        ox[e]=(charge-fixedSum+a.O)/a[e];
      }
      ox.O=-1; notes.push('Peroxide oxygen is −1.');
    } else if(a.O) ox.O=-2;
    if(a.H && ox.H===undefined) ox.H=(els.some(e=>G1.includes(e)||G2.includes(e))?-1:1);
    for(const e of HAL)if(a[e]&&ox[e]===undefined)ox[e]=-1;
    const unknown=els.filter(e=>ox[e]===undefined&&!(siteStates&&siteStates[e]));
    const siteSum=siteStates?Object.values(siteStates).flat().reduce((sum,site)=>sum+site.count*site.value,0):0;
    const fixedSum=Object.entries(ox).reduce((n,[e,v])=>n+v*a[e],0);
    if(unknown.length>1)throw Error('Cannot determine a unique oxidation state: more than one element has an unknown state ('+unknown.join(', ')+').');
    if(unknown.length===1)ox[unknown[0]]=(charge-fixedSum-siteSum)/a[unknown[0]];
    else if(Math.abs(fixedSum+siteSum-charge)>1e-8)throw Error('The usual oxidation-state rules do not balance to the stated overall charge. Check the formula and charge.');
    return {ox,siteStates,note:notes.concat(['Sum of oxidation states equals the overall charge.']).join(' ')};
  }
  window.ATOMIXChemistry={parseFormula,validateFormula,oxidationStates};
  function fmtOx(v){return Number.isInteger(v)?(v>0?'+'+v:String(v)):(v>0?'+':'−')+String(Number(Math.abs(v).toFixed(3)));}
  function install(){
    // Display an explicit charge badge when a standalone ion is opened in 3-D.
    const originalShowModel=window.showModel;
    if(typeof originalShowModel==='function'&&!originalShowModel.__atomixIonBadge){
      const chargedShowModel=function(value){
        const result=originalShowModel.apply(this,arguments);
        const match=String(value||'').match(/^(.*)\^([+-])(\d*)$/);
        if(match){
          const overlay=document.getElementById('ionicOverlay');
          if(overlay){
            const magnitude=+(match[3]||1),sign=match[2]==='+'?'+':'−';
            overlay.replaceChildren();
            const badge=document.createElement('div');
            badge.className='species'+(match[2]==='-'?' anion':'');
            badge.textContent=match[1]+(magnitude===1?sign:magnitude+sign);
            const caption=document.createElement('small');
            caption.textContent='CHARGED ION · NET CHARGE '+(match[2]==='+'?'+':'−')+magnitude;
            badge.appendChild(caption);overlay.appendChild(badge);overlay.style.display='flex';
          }
        }
        return result;
      };
      chargedShowModel.__atomixIonBadge=true;window.showModel=chargedShowModel;
    }
    const originalParseF=window.parseF;
    if(typeof originalParseF==='function'&&!originalParseF.__atomixChargeAware){
      const chargeAwareParseF=function(value){try{return originalParseF(parseFormula(value).formula)}catch(_){return originalParseF(value)}};
      chargeAwareParseF.__atomixChargeAware=true;window.parseF=chargeAwareParseF;
    }
    const oxButton=document.getElementById('oxCalc');
    if(oxButton) oxButton.addEventListener('click',function(e){
      e.stopImmediatePropagation();
      const input=document.getElementById('oxInput'), charge=document.getElementById('oxCharge'), out=document.getElementById('oxOut');
      try {
        const r=oxidationStates(input.value,charge.value);
        const rows=Object.entries(r.ox).map(([el,v])=>el+': <b>'+fmtOx(v)+'</b>');
        if(r.siteStates)Object.entries(r.siteStates).forEach(([el,sites])=>sites.forEach(site=>rows.push(el+' ('+site.label+' ×'+site.count+'): <b>'+fmtOx(site.value)+'</b>')));
        out.innerHTML=rows.join(' · ')+'<br><span class="mini">'+r.note+'</span>';
      } catch(err) {out.textContent=err.message;}
    },true);
    // Prevent obvious impossible formulae from entering the structure generator.
    const add=document.getElementById('bAdd'), formula=document.getElementById('fi'), box=document.getElementById('cands');
    // Live, chemistry-aware feedback while a formula is being typed.
    // Names are left to the compound search; formula-like input is validated locally.
    if(formula){
      formula.addEventListener('input',function(){
        const v=formula.value.trim();
        if(!v || !/^[A-Z]/.test(v) || /\\s/.test(v)){if(box)box.textContent='';return;}
        const result=validateFormula(v);
        if(box)box.textContent=result.valid?'':result.message;
      });
    }
    if(add&&formula)add.addEventListener('click',function(e){
      const v=formula.value.trim(); if(!v || /\\s/.test(v))return;
      const r=validateFormula(v);
      if(!r.valid){e.preventDefault();e.stopImmediatePropagation();const box=document.getElementById('cands');if(box)box.textContent=r.message;const toast=document.getElementById('toast');if(toast){toast.textContent=r.message;toast.classList.add('on');} }
    },true);
    // Cap high-frequency stylus input before the ink renderer receives every event.
    const ink=document.getElementById('ink');
    if(ink){
      ink.style.touchAction='none';
      let last=0,penMoves=0;
      ink.addEventListener('pointermove',function(e){
        if(e.pointerType!=='pen')return;
        const now=performance.now();
        if(now-last<12){e.stopImmediatePropagation();return;}
        last=now;penMoves++;
        if(penMoves>18000){e.stopImmediatePropagation();return;}
      },true);
      ink.addEventListener('pointerup',()=>{penMoves=0;last=0},true);
      ink.addEventListener('pointercancel',()=>{penMoves=0;last=0},true);
    }
    // Remove the obsolete Percent Yield card and its duplicate controls.
    document.querySelectorAll('#pTools .tool-card').forEach(card=>{
      if(/Percent yield/i.test(card.textContent))card.remove();
    });
    // Less saturated yellow-gold accents; preserve chemistry element colours.
    const style=document.createElement('style');
    style.textContent=':root{--accent:#8ba8d8;--gold:#c3a66a;--ac:#739bd5;--warn:#d28a62} .tool-card{scroll-margin-top:8px} #lbl{display:none!important}';
    document.head.appendChild(style);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install,{once:true});else install();
})();