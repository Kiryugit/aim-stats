/* 删除「被后写规则完全覆盖」的死块。
   只信 css-dup-scan.mjs 生成的 deadLines；每个块向上找到选择器起点，
   遇到空行 / 前一规则结尾 / @media 开头就停，向下按花括号配平找结尾。
   跑法：node tools/css-drop-dead.mjs --dry    先看边界
         node tools/css-drop-dead.mjs            真删（会先备份）
*/
import fs from 'node:fs';

const DRY = process.argv.includes('--dry');
const report = JSON.parse(fs.readFileSync('shots/css-dup-report.json', 'utf8'));

function blockRange(lines, braceLine) {
  let s = braceLine - 1;
  while (s > 0) {
    const prev = lines[s - 1].trim();
    if (prev === '' || prev.endsWith('}') || prev.endsWith(';') || prev.endsWith('{') ||
        prev.startsWith('/*') || prev.endsWith('*/')) break;
    s--;
  }
  let depth = 0, e = braceLine - 1;
  for (let i = braceLine - 1; i < lines.length; i++) {
    depth += (lines[i].match(/\{/g) || []).length;
    depth -= (lines[i].match(/\}/g) || []).length;
    if (depth === 0) { e = i; break; }
  }
  return [s, e];
}

if (!DRY) {
  fs.mkdirSync('shots/css-backup-B0', { recursive: true });
}

let total = 0;
for (const file of Object.keys(report)) {
  const groups = (report[file].conflict || []).filter((g) => g.deadLines);
  if (!groups.length) continue;
  const ranges = [];
  for (const g of groups) {
    for (const bl of g.deadLines) ranges.push({ line: bl, sel: g.selector, media: g.media });
  }
  console.log(`\n## ${file}  ${ranges.length} blocks`);
  let lines = fs.readFileSync(file, 'utf8').split('\n');
  const patch = [];
  for (const r of ranges) {
    const [s, e] = blockRange(lines, r.line);
    const first = lines[s].trim().slice(0, 90);
    const hasMedia = lines.slice(s, e + 1).some((l) => l.trim().startsWith('@media') || l.trim().startsWith('@supports'));
    console.log(`  L${s + 1}-${e + 1}${hasMedia ? ' [含@]' : ''}  ${first}`);
    if (hasMedia) { console.log('    !! 跳过：边界吃到 at-rule'); continue; }
    patch.push([s, e]);
  }
  if (DRY) continue;
  fs.copyFileSync(file, 'shots/css-backup-B0/' + file.replace(/\//g, '_'));
  patch.sort((a, b) => b[0] - a[0]);
  for (const [s, e] of patch) {
    lines.splice(s, e - s + 1);
    total++;
  }
  fs.writeFileSync(file, lines.join('\n'));
  console.log(`  -> 删除 ${patch.length} 块`);
}
console.log(DRY ? '\nDRY RUN，没有改动文件' : `\n共删除 ${total} 块`);
