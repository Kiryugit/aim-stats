#!/usr/bin/env node
/* M4 字号 token 化工具（幂等）。
 * 把 css/ 下所有直接写死的 font-size: Npx / clamp(...) 换成 tokens.css 里的 --m-fs-*；
 * 同时去掉 var(--m-fs-*, fallback) 的 fallback px，保证排印只认一处定义。
 * 用法：node tools/tokenize-css.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cssDir = path.join(ROOT, 'css');

const pxMap = {
  '7': 'micro', '8': 'micro', '10': 'micro', '11': 'micro',
  '12': 'data', '12.5': 'secondary', '13': 'secondary', '14': 'body',
  '15': 'body', '16': 'panel', '17': 'panel', '18': 'subsection',
  '19': 'section', '20': 'section', '21': 'section',
  '22': 'num-1', '23': 'num-1', '24': 'num-2', '25': 'num-2', '26': 'num-2', '27': 'page-sm',
  '28': 'page-sm', '29': 'num-3', '30': 'num-3', '32': 'num-4', '34': 'num-4',
  '36': 'num-4', '38': 'num-4', '40': 'page', '42': 'num-5', '44': 'num-5',
  '48': 'num-6', '70': 'num-7', '72': 'num-7'
};

const clampMap = {
  // marathon.css
  'clamp(24px,2.4vw,34px)': 'title-fluid',
  'clamp(86px,9vw,132px)': 'hero-fluid',
  'clamp(46px,4.8vw,64px)': 'metric-fluid',
  'clamp(48px,15vw,68px)': 'hero-card-fluid',
  'clamp(34px,4vw,52px)': 'display-fluid',
  // marathon-views.css
  'clamp(28px,3vw,40px)': 'screen-title',
  'clamp(88px,9.2vw,144px)': 'hero-num',
  'clamp(48px,5.3vw,70px)': 'kpi',
  'clamp(42px,5vw,62px)': 'me-rank',
  'clamp(90px,10vw,150px)': 'live-num',
  'clamp(84px,9vw,124px)': 'hero-num-md',
  'clamp(82px,25vw,122px)': 'hero-num-sm',
  'clamp(72px,20vw,112px)': 'hero-num-xs',
  // legacy 样式层（当前 Marathon 主题不直接可见，映射到最接近的流式/展示令牌）
  'clamp(17px,1.8vw,23px)': 'num-1',
  'clamp(26px,3.4vw,40px)': 'screen-title',
  'clamp(32px,2.6vw,40px)': 'screen-title',
  'clamp(32px,3.1vw,40px)': 'screen-title',
  'clamp(32px,3.2vw,42px)': 'screen-title',
  'clamp(32px,3.6vw,45px)': 'num-5',
  'clamp(32px,9.6vw,38px)': 'num-4',
  'clamp(40px,4.6vw,58px)': 'num-6',
  'clamp(40px,5.2vw,62px)': 'num-6',
  'clamp(44px,11vw,64px)': 'num-6',
  'clamp(44px,3.6vw,58px)': 'num-6',
  'clamp(48px,5.2vw,72px)': 'num-6',
  'clamp(52px,6.4vw,88px)': 'kpi',
  'clamp(56px,5.6vw,78px)': 'kpi'
};

const normClamp = (s) => s.replace(/\s+/g, '').toLowerCase();
let totalPx = 0, totalClamp = 0, totalFallback = 0;
const unknown = [];

for (const f of fs.readdirSync(cssDir).filter((n) => n.endsWith('.css')).sort()) {
  if (f === 'fonts.css') continue;
  const fp = path.join(cssDir, f);
  let src = fs.readFileSync(fp, 'utf8');
  const before = src;

  // 1) 去掉 var(--m-fs-*, <literal>) 的 fallback（支持简单值；不含嵌套括号的 fallback 均为 px / clamp）
  src = src.replace(/var\((--m-fs-[a-z0-9-]+)\s*,\s*(?:clamp\([^)]*\)|\d+(?:\.\d+)?px)\)/g, (_, name) => {
    totalFallback++;
    return `var(${name})`;
  });

  // 2) clamp 字号 → 令牌
  src = src.replace(/(font-size\s*:\s*)(clamp\([^)]*\))(\s*!important)?/g, (m, pre, val, imp) => {
    const key = normClamp(val);
    if (clampMap[key]) {
      totalClamp++;
      return `${pre}var(--m-fs-${clampMap[key]})${imp || ''}`;
    }
    unknown.push(`${f}: ${val}`);
    return m;
  });

  // 3) 直接 px 字号 → 令牌（仅 font-size 属性，保留 !important）
  src = src.replace(/(font-size\s*:\s*)(\d+(?:\.\d+)?)px(\s*!important)?/g, (m, pre, num, imp) => {
    const tok = pxMap[num];
    if (!tok) { unknown.push(`${f}: ${num}px`); return m; }
    totalPx++;
    return `${pre}var(--m-fs-${tok})${imp || ''}`;
  });

  if (src !== before) fs.writeFileSync(fp, src, 'utf8');
  console.log(`${f}: ${before === src ? 'unchanged' : 'updated'}`);
}
console.log(`done: px=${totalPx} clamp=${totalClamp} fallback=${totalFallback} unknown=${unknown.length}`);
if (unknown.length) { console.log('UNKNOWN:\n' + [...new Set(unknown)].join('\n')); process.exitCode = 1; }
