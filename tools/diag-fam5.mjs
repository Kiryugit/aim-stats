import fs from 'fs';
const s = fs.readFileSync('F:/Manus/aim/evxl-dashboard/data/snapshot.js', 'utf8');
const i = s.indexOf('{'), j = s.lastIndexOf('}');
const o = JSON.parse(s.slice(i, j + 1));
const b = o.bench && o.bench['76561198204010675'];
console.log('bench type', Array.isArray(b) ? 'array' : typeof b, Array.isArray(b) ? b.length : Object.keys(b || {}).slice(0, 10));
const arr = Array.isArray(b) ? b : null;
if (arr) console.log(JSON.stringify(arr[0], null, 1));
else if (b) {
  const k = Object.keys(b)[0];
  console.log('key0', k, JSON.stringify(b[k], null, 1).slice(0, 700));
}
const d = o.benchDefs;
console.log('benchDefs', Array.isArray(d) ? d.length : Object.keys(d || {}).slice(0, 10));
if (Array.isArray(d)) {
  const hit = d.filter((x) => JSON.stringify(x).toLowerCase().includes('angelic')).slice(0, 3);
  console.log('defs angelic', JSON.stringify(hit, null, 1).slice(0, 1200));
} else if (d) {
  const k2 = Object.keys(d)[0];
  console.log('def0', k2, JSON.stringify(d[k2], null, 1).slice(0, 700));
}
