/* CSS 重复扫描：找出同一 (media, selector) 出现多次的规则块。
   输出三类：
   - exact   声明完全一致 → 可安全删除多余那一条
   - conflict 声明不同     → 后者覆盖前者，需人工判断能否合并
   - 统计
   跑法：node tools/css-dup-scan.mjs [文件...]
*/
import fs from 'node:fs';
import path from 'node:path';

const files = process.argv.slice(2).length
  ? process.argv.slice(2)
  : ['css/style.css', 'css/theme.css', 'css/next.css'];

function normWs(s) { return s.replace(/\s+/g, ' ').trim(); }

function parse(css) {
  // 注释替换成等长空格而不是删掉，保证行号与原文一致
  css = css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  const out = [];
  const n = css.length;
  let i = 0;
  let selStart = 0;
  const mediaStack = [];

  while (i < n) {
    const c = css[i];
    if (c === '{') {
      const sel = normWs(css.slice(selStart, i));
      if (sel.startsWith('@media') || sel.startsWith('@supports') || sel.startsWith('@layer')) {
        mediaStack.push(sel);
        selStart = i + 1;
        i++;
        continue;
      }
      // 普通规则：找匹配的右括号
      let d = 1, j = i + 1;
      while (j < n && d > 0) {
        if (css[j] === '{') d++;
        else if (css[j] === '}') d--;
        j++;
      }
      const body = normWs(css.slice(i + 1, j - 1));
      out.push({
        media: mediaStack.join(' && '),
        selector: normWs(sel),
        body,
        line: css.slice(0, i).split('\n').length,
      });
      i = j;
      selStart = i;
      continue;
    }
    if (c === '}') {
      mediaStack.pop();
      selStart = i + 1;
    }
    i++;
  }
  return out;
}

const report = {};
let totalExact = 0, totalConflict = 0, totalRules = 0, totalBytes = 0, totalDead = 0;

/* 判断 A 的声明是否被同组的后续规则 B 完全吃掉：
   1) A 用到的每个属性，B 里都重新声明了
   2) A 不含 shorthand（shorthand 会跨属性覆盖，保守跳过）
   命中就可以把 A 整块删掉，视觉零变化。 */
const SHORTHAND = new Set([
  'font', 'background', 'border', 'margin', 'padding', 'inset', 'border-radius',
  'transition', 'animation', 'grid', 'flex', 'overflow', 'gap', 'list-style',
  'outline', 'text-decoration', 'place-items', 'place-content', 'border-top',
  'border-bottom', 'border-left', 'border-right', 'border-color', 'border-width',
]);

function decls(body) {
  return body.split(';').map((s) => s.trim()).filter(Boolean).map((s) => {
    const i = s.indexOf(':');
    return { prop: (i > 0 ? s.slice(0, i) : s).trim().toLowerCase(), val: i > 0 ? s.slice(i + 1).trim() : '' };
  });
}

function fullyOverwritten(a, b) {
  const da = decls(a), db = decls(b);
  if (da.some((d) => SHORTHAND.has(d.prop))) return false;
  if (db.some((d) => SHORTHAND.has(d.prop))) return false;
  const mapB = new Map();
  for (const d of db) mapB.set(d.prop, d.val); // 同块内后者生效
  return da.every((d) => {
    if (!mapB.has(d.prop)) return false;
    const aImp = /!important/i.test(d.val);
    const bImp = /!important/i.test(mapB.get(d.prop));
    if (aImp && !bImp) return false; // A 的 !important 没被同强度覆盖 → 仍生效，不能删
    return true;
  });
}

for (const f of files) {
  const raw = fs.readFileSync(f, 'utf8');
  totalBytes += raw.length;
  const rules = parse(raw);
  totalRules += rules.length;

  const groups = new Map();
  for (const r of rules) {
    const key = r.media + '||' + r.selector;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }

  const exact = [];
  const conflict = [];
  for (const [key, list] of groups) {
    if (list.length < 2) continue;
    const bodies = new Set(list.map((r) => r.body));
    const item = { selector: list[0].selector, media: list[0].media, lines: list.map((r) => r.line), count: list.length };
    if (bodies.size === 1) {
      item.savable = list.length - 1;
      exact.push(item);
      totalExact += item.savable;
    } else {
      const last = list[list.length - 1];
      const dead = list.slice(0, -1).filter((r) => fullyOverwritten(r.body, last.body));
      if (dead.length) {
        item.deadLines = dead.map((r) => r.line);
        totalDead += dead.length;
      }
      item.variants = list.map((r) => ({ line: r.line, body: r.body.slice(0, 160) }));
      conflict.push(item);
      totalConflict++;
    }
  }
  report[f] = { rules: rules.length, exact, conflict };
}

fs.writeFileSync('shots/css-dup-report.json', JSON.stringify(report, null, 2));

console.log('files=' + files.length + ' rules=' + totalRules + ' bytes=' + totalBytes);
for (const f of files) {
  const r = report[f];
  console.log(`\n## ${f}  rules=${r.rules}  exactGroups=${r.exact.length}  conflictGroups=${r.conflict.length}`);
  if (r.exact.length) {
    console.log('  -- 可安全删除（声明完全一致） --');
    for (const e of r.exact.slice(0, 40)) {
      console.log(`  x${e.count} L${e.lines.join(',')}  ${e.selector}${e.media ? '  @' + e.media : ''}`);
    }
    if (r.exact.length > 40) console.log(`  ... 还有 ${r.exact.length - 40} 组`);
  }
  if (r.conflict.length) {
    console.log('  -- 声明冲突（后者覆盖前者） --');
    for (const e of r.conflict.slice(0, 25)) {
      console.log(`  x${e.count} L${e.lines.join(',')}  ${e.selector}`);
    }
    if (r.conflict.length > 25) console.log(`  ... 还有 ${r.conflict.length - 25} 组`);
  }
}
console.log(`\nSUMMARY exactDeletable=${totalExact} conflictGroups=${totalConflict}`);
