// 一次性体检脚本：找出「声明了但全站没人调用」的函数。用完可删。
import { readFileSync, readdirSync } from 'node:fs';

const files = readdirSync('js').filter((f) => f.endsWith('.js')).map((f) => 'js/' + f);
files.push('index.html');
const src = Object.fromEntries(files.map((f) => [f, readFileSync(f, 'utf8')]));
const total = Object.values(src).join('\n');

let any = false;
for (const f of files) {
  if (!f.endsWith('.js')) continue;
  const t = src[f];
  const names = [...t.matchAll(/function\s+([A-Za-z_$][\w$]*)\s*\(/g)].map((m) => m[1]);
  const dead = [];
  for (const n of new Set(names)) {
    const hits = total.match(new RegExp(`\\b${n.replace(/\$/g, '\\$')}\\b`, 'g')) || [];
    if (hits.length <= 1) dead.push(n);
  }
  if (dead.length) {
    any = true;
    console.log(`${f}  未被调用(${dead.length}): ${dead.join(', ')}`);
  }
}
if (!any) console.log('没有发现完全未调用的函数。');

// 顺带：CSS 里有多少选择器在 html/js 中从未出现（粗略，只看类名）
const css = readFileSync('css/style.css', 'utf8');
const classes = [...new Set([...css.matchAll(/\.([a-zA-Z][\w-]{2,})/g)].map((m) => m[1]))];
const unused = classes.filter((c) => !total.includes(c));
console.log(`\nCSS 类名 ${classes.length} 个，疑似未使用 ${unused.length} 个：`);
console.log(unused.slice(0, 40).join(', '));