// dev-only: everything authored in levels.js must be wired up in entities.js
import fs from 'fs';
const lv = fs.readFileSync('src/levels.js', 'utf8');
const en = fs.readFileSync('src/entities.js', 'utf8');

const build = en.slice(en.indexOf('World.prototype.build'), en.indexOf('World.prototype.tideUpdate'));
const cases = new Set([...build.matchAll(/case '(\w+)'/g)].map((m) => m[1]));
const propCases = new Set([...build.matchAll(/p\.t === '(\w+)'/g)].map((m) => m[1]));

const propKinds = [...new Set([...lv.matchAll(/t:\s*'(\w+)'/g)].map((m) => m[1]))].sort();
const tileChars = new Set();
for (const m of lv.matchAll(/put\(L,\s*'(\w)',/g)) tileChars.add(m[1]);
for (const m of lv.matchAll(/g\[[^\]]+\]\[[^\]]+\]\s*=\s*'(\S)'/g)) tileChars.add(m[1]);
for (const m of lv.matchAll(/row\w*\([^)]*,'(\S)'/g)) tileChars.add(m[1]);
tileChars.delete('.');

const badProps = propKinds.filter((k) => !propCases.has(k));
const badTiles = [...tileChars].filter((c) => !cases.has(c)).sort();
console.log('props authored :', propKinds.join(' '));
console.log('props wired  :', [...propCases].sort().join(' '));
console.log('tiles authored:', [...tileChars].sort().join(' '));
console.log('tiles wired  :', [...cases].sort().join(' '));
let bad = 0;
if (badProps.length) { console.log('UNWIRED PROPS:', badProps.join(' ')); bad++; }
if (badTiles.length) { console.log('UNWIRED TILES:', badTiles.join(' ')); bad++; }

// entity kinds the bot and renderer look for must exist
const kinds = [...new Set([...en.matchAll(/this\.kind = '(\w+)'/g)].map((m) => m[1]))].sort();
console.log('entity kinds :', kinds.join(' '));
console.log(bad ? bad + ' PROBLEM(S)' : 'everything authored is wired up');
