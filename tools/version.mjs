#!/usr/bin/env node
/* 刷新站点版本号与更新时间 —— 底栏正中显示的那一串就来自这两个 meta。
 *
 *   node tools/version.mjs            # 补丁号 +1（修 bug、微调）
 *   node tools/version.mjs --minor    # 次版本 +1（加功能）
 *   node tools/version.mjs --major    # 主版本 +1（大改版）
 *   node tools/version.mjs --set 2.3.1 # 直接指定
 *
 * 只改 index.html 里的两行 meta，不碰别的。零依赖，不需要 npm install。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const file = join(root, 'index.html');
const html = readFileSync(file, 'utf8');

const VER_RE = /(<meta name="evxl-version" content=")([^"]*)(")/;
const BUILT_RE = /(<meta name="evxl-built" content=")([^"]*)(")/;

if (!VER_RE.test(html) || !BUILT_RE.test(html)) {
  console.error('index.html 里找不到 evxl-version / evxl-built 这两个 meta，先手动补上。');
  process.exit(1);
}

const current = html.match(VER_RE)[2].trim();
const argv = process.argv.slice(2);
const flag = (k) => argv.includes(k);
const setIdx = argv.indexOf('--set');

let next;
if (setIdx >= 0) {
  next = argv[setIdx + 1];
  if (!/^\d+\.\d+\.\d+$/.test(next || '')) {
    console.error('--set 后面要跟 x.y.z，例如 --set 1.2.0');
    process.exit(1);
  }
} else {
  const [a, b, c] = current.split('.').map((n) => parseInt(n, 10) || 0);
  if (flag('--major')) next = `${a + 1}.0.0`;
  else if (flag('--minor')) next = `${a}.${b + 1}.0`;
  else next = `${a}.${b}.${c + 1}`;
}

/* 本机时区偏移自己算，别写死 +08:00 —— 换台机器跑也不会错 */
const now = new Date();
const p = (n) => String(n).padStart(2, '0');
const off = -now.getTimezoneOffset();
const sign = off >= 0 ? '+' : '-';
const tz = `${sign}${p(Math.floor(Math.abs(off) / 60))}:${p(Math.abs(off) % 60)}`;
const stamp = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}T${p(now.getHours())}:${p(now.getMinutes())}${tz}`;

/* 顺手给 css/js 的引用打上 ?v=版本号 —— GitHub Pages 会把 js 缓存 10 分钟，
 * 不换 URL 的话用户刷新后拿到的是新 HTML + 旧 JS，改动静默失效。*/
const out = html
  .replace(VER_RE, (_, a, _old, z) => a + next + z)
  .replace(BUILT_RE, (_, a, _old, z) => a + stamp + z)
  .replace(/((?:href|src)=")((?:css|js)\/[^"?#]+)(?:\?[^"]*)?(")/g, (_, p1, path, p3) => p1 + path + '?v=' + next + p3);

writeFileSync(file, out);
console.log(`${current} → ${next}  ·  ${stamp}`);