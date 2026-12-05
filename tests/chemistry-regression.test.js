const assert = require('node:assert/strict');
global.window = {};
global.document = { readyState: 'loading', addEventListener() {} };
require('../chemistry-fixes.js');
const C = window.ATOMIXChemistry;
assert.ok(C, 'chemistry engine should be exported');
assert.equal(C.validateFormula('C9H1').valid, false, 'C9H1 must be rejected');
assert.equal(C.oxidationStates('SO4^2-', 0).ox.S, 6, 'sulfate sulfur must be +6');
assert.equal(C.oxidationStates('OF2', 0).ox.O, 2, 'oxygen in OF2 must be +2');
assert.equal(C.oxidationStates('CrO5', 0).ox.Cr, 6, 'chromium in CrO5 must be +6');
assert.equal(C.oxidationStates('H2O2', 0).ox.O, -1, 'peroxide oxygen must be -1');
const nitrate = C.oxidationStates('NaNO3', 0).ox;
assert.equal(nitrate.Na, 1);
assert.equal(nitrate.N, 5);
assert.equal(nitrate.O, -2);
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
const appSources = appCopies.map(file => fs.readFileSync(file, 'utf8'));
assert.ok(appSources.every(source => source === appSources[0]),
  'Web, Android, desktop and root app HTML must be byte-identical to prevent platform drift.');
const swCopies = ['sw.js', 'web/sw.js', 'android/app/src/main/assets/sw.js', 'desktop/renderer/sw.js']
  .map(file => fs.readFileSync(file, 'utf8'));
assert.ok(swCopies.every(source => source === swCopies[0]),
  'All platforms must use the same service worker.');
assert.match(swCopies[0], /atomix-static-v10/,
  'The service-worker cache must be versioned to invalidate stale application code.');
assert.match(swCopies[0], /appCode=request\.mode==='navigate'/,
  'HTML and JavaScript must be network-first while online, with cached offline fallback.');


const cr = C.oxidationStates('CrO5', 0);
assert.equal(cr.ox.Cr, 6);
assert.equal(cr.ox.O, undefined, 'CrO5 must not report a fictitious average oxygen oxidation state');
assert.deepEqual(cr.siteStates.O.map(x => [x.count, x.value]), [[1, -2], [4, -1]]);
assert.equal(C.parseFormula('SO4²⁻').charge, -2, 'superscript ionic charge must parse');
assert.equal(C.parseFormula('SO4^-2').charge, -2, 'internal charged-ion keys must parse for 3-D display');
