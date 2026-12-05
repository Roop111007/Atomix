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
  'desktop/renderer/index.html'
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
assert.match(chemistryFixes, /oxButton\\.click\\(\\)/, 'initial oxidation output must be recalculated after validator load');
const appSources = appCopies.map(file => fs.readFileSync(file, 'utf8'));
assert.ok(appSources.every(source => source === appSources[0]),
  'Web, Android, desktop and root app HTML must be byte-identical to prevent platform drift.');
const swCopies = ['sw.js', 'web/sw.js', 'android/app/src/main/assets/sw.js', 'desktop/renderer/sw.js']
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
