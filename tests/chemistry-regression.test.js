const assert = require('node:assert/strict');
global.window = {};
global.document = { readyState: 'loading', addEventListener() {} };
require('../chemistry-fixes.js');
const C = window.ATOMIXChemistry;
assert.ok(C, 'chemistry engine should be exported');
const nitrate = C.oxidationStates('NaNO3', 0).ox;
assert.equal(nitrate.Na, 1);
assert.equal(nitrate.N, 5);
assert.equal(nitrate.O, -2);
assert.equal(C.validateFormula('C9H1').valid, false, 'C9H1 must be rejected before oxidation-state calculation');
assert.throws(() => C.oxidationStates('C9H1', 0), /invalid|violates|far too few/i);
const ammonium = C.oxidationStates('NH4+', 0).ox;
assert.equal(ammonium.N, -3);
console.log('ATOMIX chemistry regression tests passed.');

const fs = require('node:fs');
const appCopies = [
  'index.html',
  'web/index.html',
  'android/app/src/main/assets/index.html',
  'desktop/renderer/index.html',
  'ATOMIX_TEMP/index.html'
];
for (const file of appCopies) {
  const source = fs.readFileSync(file, 'utf8');
  assert.match(source, /const ionKey=base\+'\^'/, file + ': charged ions must have their own database key');
  assert.match(source, /DB\[ionKey\]=c;return c/, file + ': charged ions must not overwrite neutral compounds');
  assert.doesNotMatch(source, /d\('NaNO3','Sodium nitrate'/, file + ': no one-off sodium nitrate model');
  assert.match(source, /\{f:'NO3',q:-1\}/, file + ': nitrate must be handled by the shared ion table');
}
console.log('ATOMIX shared-ion architecture checks passed.');

const chemistryFixes = fs.readFileSync('chemistry-fixes.js', 'utf8');
assert.match(chemistryFixes, /oxButton\.click\(\)/, 'initial oxidation output must be recalculated after validator load');
assert.match(chemistryFixes, /low-memory handwriting fallback/, 'pen fallback must avoid allocating the full 620-template bank on Android');
assert.match(chemistryFixes, /const fonts = \['sans-serif', 'serif', 'monospace'\]/, 'pen fallback must use the compact three-font bank');
const appSources = appCopies.map(file => fs.readFileSync(file, 'utf8'));
assert.ok(appSources.every(source => source === appSources[0]),
  'Web, Android, desktop and root app HTML must be byte-identical to prevent platform drift.');
const swCopies = ['sw.js', 'web/sw.js', 'android/app/src/main/assets/sw.js', 'desktop/renderer/sw.js', 'ATOMIX_TEMP/sw.js']
  .map(file => fs.readFileSync(file, 'utf8'));
assert.ok(swCopies.every(source => source === swCopies[0]),
  'All platforms must use the same service worker.');
assert.match(swCopies[0], /atomix-static-v\d+/, 'The service-worker cache must be versioned to invalidate stale application code.');
assert.match(swCopies[0], /appCode=request\.mode==='navigate'/,
  'HTML and JavaScript must be network-first while online, with cached offline fallback.');


const cr = C.oxidationStates('CrO5', 0);
assert.equal(cr.ox.Cr, 6);
assert.equal(cr.ox.O, undefined, 'CrO5 must not report a fictitious average oxygen oxidation state');
assert.deepEqual(cr.siteStates.O.map(x => [x.count, x.value]), [[1, -2], [4, -1]]);
assert.equal(C.parseFormula('SO4²⁻').charge, -2, 'superscript ionic charge must parse');
assert.equal(C.parseFormula('SO4^-2').charge, -2, 'internal charged-ion keys must parse for 3-D display');

for (const file of appCopies) {
  const source = fs.readFileSync(file, 'utf8');
  assert.match(source, /#tray:empty\{display:none!important\}/, file + ': empty tray must not reserve a blank row');
  assert.match(source, /body\.t-write #histFav\{display:none!important\}/, file + ': recent history strip must be removed from Write');
  assert.match(source, /x\.geometry!==aiAtomGeo/, file + ': reset must keep the shared molecule geometry alive');
  assert.match(source, /inkPointCount=0/, file + ': pen point counter must be bounded and constant-time');
  assert.doesNotMatch(source, /strokes\.reduce\(\(n,s\)=>n\+s\.length,0\)/, file + ': pointer handler must not rescan all strokes');
  assert.match(source, /representativeMoleculeCount/, file + ': Lab must render multiple representative molecules');
  assert.match(source, /setSplitHeight\(startH-dy\)/, file + ': split handle must follow finger direction');
  assert.match(source, /DirectionalLight\(0xdde9ff,.58\)/, file + ': Lab must use neutral cool studio lighting');
  const inlineScripts = [...source.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  for (const match of inlineScripts) {
    if (!/\bsrc\s*=/i.test(match[1]) && match[2].trim()) new Function(match[2]);
  }
}

const legacyRoot = fs.readFileSync('ATOMIX_TEMP/index.html', 'utf8');
assert.equal(legacyRoot, appSources[0], 'ATOMIX_TEMP must mirror the active renderer so legacy project-root settings cannot serve stale UI.');
assert.ok(!appSources[0].includes('#tray:empty::before'), 'The obsolete empty-bench pseudo-element must not exist.');
assert.ok(appSources[0].includes('#tray:empty{display:none!important}'), 'An empty tray must not reserve a row.');
assert.ok(appSources[0].includes('particles=litres>0?litres*101325/(8.314462618*kelvin)*6.02214076e23:0'), 'Gas volume must be converted to an ideal-gas molecule estimate.');
assert.ok(appSources[0].includes('function representativeMoleculeCount('), 'Lab 3D must use representative particles, not equate litres to a single molecule.');
assert.ok(!appSources[0].includes('new THREE.DirectionalLight(0xfff1df,1.35)'), 'The old warm yellow key light must be removed.');
const recognizerStart = appSources[0].indexOf('async function recognizeBase(){');
const recognizerEnd = appSources[0].indexOf('// Pen pad entry point', recognizerStart);
const recognizerSource = appSources[0].slice(recognizerStart, recognizerEnd);
assert.ok(recognizerSource.indexOf('const api=window.ChemLabMLKit') < recognizerSource.indexOf('recognizeLocal()'),
  'Android must try native ML Kit before allocating the browser glyph-template matcher.');
assert.ok(recognizerSource.includes('const localFallback=()=>local||(local=recognizeLocal())'),
  'The browser recognizer must be lazy and only run as a fallback.');
assert.ok(appSources[0].includes('inkPointCount>=6000'), 'Pen input must have a hard point cap.');
assert.ok(appSources[0].includes('maxPanelHeight()'), 'The split handle must calculate its usable full-screen travel range.');
assert.ok(appSources[0].includes('chemistry-fixes.js?v=7'));
assert.ok(appSources[0].includes('ink-reader.js?v=4'));
const inkReader = fs.readFileSync('ink-reader.js', 'utf8');
assert.ok(inkReader.includes('const nativeProducedFormula = (base?.list || []).some'),
  'Tesseract must remain available when Android ML Kit returns no usable formula.');
assert.ok(inkReader.includes('if (!nativeProducedFormula)'),
  'Tesseract must not be skipped merely because the native bridge exists.');
const formulaApi = fs.readFileSync('api/formula.py', 'utf8');
assert.ok(formulaApi.includes('GEMINI_API_KEY'));
assert.ok(formulaApi.includes('_gemini_formula_suggestions'));
assert.ok(formulaApi.includes('_validated_ai_results'));
assert.ok(formulaApi.includes('plausibility(formula) is None'), 'AI suggestions must pass local chemistry plausibility checks.');
const mirroredFormulaApi = fs.readFileSync('ATOMIX_TEMP/api/formula.py', 'utf8');
assert.equal(mirroredFormulaApi, formulaApi, 'The legacy deployment root must include the formula AI endpoint.');
assert.equal(fs.readFileSync('ATOMIX_TEMP/android/app/src/main/assets/index.html', 'utf8'), appSources[0], 'Legacy Android assets must use the same renderer.');
assert.equal(fs.readFileSync('ATOMIX_TEMP/desktop/renderer/index.html', 'utf8'), appSources[0], 'Legacy desktop assets must use the same renderer.');


const labRealism = fs.readFileSync('lab-realism.js', 'utf8');
assert.match(labRealism, /f: 'Br2', n: 'Bromine'/, 'Br2 must have a curated chemical record instead of a guessed formula-only entry.');
assert.match(labRealism, /st: 'l', col: '#70271f'/, 'Bromine must render as a reddish-brown liquid at room temperature.');
assert.match(labRealism, /__appearanceLocked: true/, 'Noisy online appearance text must not overwrite curated bromine colour or phase.');
assert.match(labRealism, /mode = 'bromine'/, 'Bromine vapour must use its dedicated animation path.');
assert.match(labRealism, /fume\.m\.material\.size = bromine \? 0\.72 : 1\.3/, 'Bromine vapour must use smaller, finer particles.');
assert.match(labRealism, /bromine \? 0\.10 \+ Math\.random\(\) \* \(0\.09 \+ heat \* 0\.12\)/, 'Bromine vapour must rise more slowly than generic fumes.');
const labCopies = [
  'lab-realism.js',
  'web/lab-realism.js',
  'android/app/src/main/assets/lab-realism.js',
  'desktop/renderer/lab-realism.js'
].map(file => fs.readFileSync(file, 'utf8'));
assert.ok(labCopies.every(source => source === labCopies[0]),
  'Web, Android, desktop and root must use the same Lab realism engine.');
new Function(labCopies[0]);
console.log('ATOMIX bromine Lab visual regression checks passed.');
