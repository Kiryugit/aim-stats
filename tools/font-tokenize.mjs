/* B1：把 font-size 的裸 px 收敛到 8 档令牌。
   跳过令牌定义行（--fs-*）。--dry 只出清单，不写文件。
   跑法：node tools/font-tokenize.mjs --dry
         node tools/font-tokenize.mjs
*/
import fs from 'node:fs';

const DRY = process.argv.includes('--dry');
const FILES = ['css/style.css', 'css/theme.css', 'css/next.css'];

// 8 档：2xs 9 / micro 10 / xs 11 / sm 12.5 / md 14 / lg 17 / xl 22 / 2xl 26
const MAP = new Map([
  [8, '2xs'], [8.5, '2xs'], [9, '2xs'], [9.5, '2xs'],
  [10, 'micro'], [10.5, 'micro'],
  [11, 'xs'], [11.5, 'xs'],
  [12, 'sm'], [12.5, 'sm'], [13, 'sm'],
  [14, 'md'], [15, 'md'],
  [17, 'lg'],
  [19, 'lg'], [20, 'xl'],
  [22, 'xl'], [24, 'xl'],
  [26, '2xl'], [32, '2xl'],
]);

const TARGET = { '2xs': 9, micro: 10, xs: 11, sm: 12.5, md: 14, lg: 17, xl: 22, '2xl': 26 };

const changes = [];
const stats = new Map();

for (const f of FILES) {
  const lines = fs.readFileSync(f, 'utf8').split('\n');
  let touched = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/--fs-[a-z0-9]+\s*:/.test(line)) continue; // 令牌定义本身
    if (!/font-size\s*:/.test(line)) continue;
    const next = line.replace(/font-size(\s*:\s*)([0-9.]+)(px)/g, (m, sep, num) => {
      const px = parseFloat(num);
      const tok = MAP.get(px);
      if (!tok) return m;
      const delta = +(TARGET[tok] - px).toFixed(1);
      if (Math.abs(delta) > 1) return m; // 位移超过 1px 保留原值，当作显式例外
      changes.push({ f, line: i + 1, from: px, to: TARGET[tok], token: tok, delta, raw: line.trim().slice(0, 96) });
      const key = px + '->' + TARGET[tok];
      stats.set(key, (stats.get(key) || 0) + 1);
      return 'font-size' + sep + 'var(--fs-' + tok + ')';
    });
    if (next !== line) { lines[i] = next; touched++; }
  }
  if (!DRY && touched) fs.writeFileSync(f, lines.join('\n'));
  console.log(`${f}: ${touched} 行改写`);
}

console.log('\n映射统计：');
for (const [k, n] of [...stats.entries()].sort((a, b) => b[1] - a[1])) console.log(`  ${k.padEnd(14)} ${n} 处`);

const big = changes.filter((c) => Math.abs(c.delta) > 1);
console.log(`\n位移 >1px 的 ${big.length} 处（需人工确认）：`);
for (const c of big) console.log(`  ${c.f}:${c.line}  ${c.from} -> ${c.to}  ${c.raw}`);

fs.writeFileSync('shots/font-tokenize-report.json', JSON.stringify(changes, null, 2));
console.log(`\n合计 ${changes.length} 处${DRY ? '（dry，未写盘）' : '，已写入'}`);
