const assert = require('node:assert/strict');
const fs = require('node:fs');

const paths = [
  'lab-realism.js',
  'web/lab-realism.js',
  'android/app/src/main/assets/lab-realism.js',
  'desktop/renderer/lab-realism.js'
];
const sources = paths.map(path => fs.readFileSync(path, 'utf8'));
assert.ok(sources.every(source => source === sources[0]),
  'Root, web, Android and desktop must ship identical Lab realism code.');

const source = sources[0];
assert.match(source, /f: 'Br2', n: 'Bromine'/);
assert.match(source, /st: 'l', col: '#70271f'/);
assert.match(source, /__appearanceLocked: true/);
assert.match(source, /mode = 'bromine'/);
assert.match(source, /fume\.m\.material\.size = bromine \? 0\.72 : 1\.3/);
assert.match(source, /bromine \? 0\.10 \+ Math\.random\(\) \* \(0\.09 \+ heat \* 0\.12\)/);
new Function(source);
console.log('ATOMIX bromine Lab visual regression checks passed.');
