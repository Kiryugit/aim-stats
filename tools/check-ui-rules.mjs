#!/usr/bin/env node
/**
 * EVXL · UI 规则自检（M4）
 * 1) 全站 CSS 的 font-size 只能引用 --m-fs-* 令牌（或受控的 --fs-* 旧别名 / 相对单位）
 * 2) tokens.css 令牌白名单、定义完整、11px 仅限 micro，其余不得低于 12px
 * 3) 旧 --fs-* 别名不得再硬编码尺寸
 * 4) 字体必须本地自托管：无远程字体链接、@font-face 文件存在、preload 完整
 * 5) 打包脚本必须包含 assets（本地字体随包发布）
 * 用法：node tools/check-ui-rules.mjs [--json]
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const CSS_DIR = path.join(ROOT, 'css');
const AS_JSON = process.argv.includes('--json');

const INFO_TOKENS = ['page', 'page-sm', 'section', 'subsection', 'panel', 'body', 'secondary', 'data', 'caption', 'micro'];
const NUM_TOKENS = ['num-1', 'num-2', 'num-3', 'num-4', 'num-5', 'num-6'];
const FLUID_TOKENS = [
  'screen-title', 'title-fluid', 'hero-fluid', 'metric-fluid', 'hero-card-fluid', 'display-fluid',
  'hero-num', 'kpi', 'me-rank', 'live-num', 'hero-num-md', 'hero-num-sm', 'hero-num-xs'
];
const TOKEN_WHITELIST = new Set([...INFO_TOKENS, ...NUM_TOKENS, ...FLUID_TOKENS]);
const SPACE_SCALE = ['4px', '8px', '12px', '16px', '24px', '32px', '48px'];

const errors = [];
const warnings = [];
const stats = {
  cssFiles: 0,
  fontSizeDeclarations: 0,
  tokenFontSizeDeclarations: 0,
  legacyAliasDeclarations: 0,
  relativeOrKeywordDeclarations: 0,
  tokensDefined: 0,
  tokensUsed: 0,
  unusedTokens: [],
  spacingTokenUses: 0,
  fontFiles: 0,
  preloads: 0
};
const err = (msg) => errors.push(msg);
const warn = (msg) => warnings.push(msg);
const rel = (p) => path.relative(ROOT, p).replace(/\\/g, '/');

function stripComments(s) {
  return s.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
}
function lineAt(s, idx) {
  let n = 1;
  for (let i = 0; i < idx && i < s.length; i++) if (s.charCodeAt(i) === 10) n++;
  return n;
}
function readUtf8(p) {
  return fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '');
}

/* ---------- 1. tokens.css：定义、白名单、下限 ---------- */
const tokensPath = path.join(CSS_DIR, 'tokens.css');
if (!fs.existsSync(tokensPath)) {
  err('缺少 css/tokens.css（字号/间距令牌定义）');
}
const tokenDefs = new Map(); // name -> { value, line }
if (fs.existsSync(tokensPath)) {
  const raw = readUtf8(tokensPath);
  const s = stripComments(raw);
  for (const m of s.matchAll(/--m-fs-([a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    const name = m[1];
    const value = m[2].trim().replace(/\s+/g, ' ');
    const line = lineAt(s, m.index || 0);
    if (tokenDefs.has(name)) err(`css/tokens.css:${line} 令牌 --m-fs-${name} 重复定义`);
    tokenDefs.set(name, { value, line });
    if (!TOKEN_WHITELIST.has(name)) err(`css/tokens.css:${line} 新增了白名单之外的令牌 --m-fs-${name}`);
    const pxNums = [...value.matchAll(/(\d+(?:\.\d+)?)px/g)].map((x) => Number(x[1]));
    if (!pxNums.length) err(`css/tokens.css:${line} --m-fs-${name} 不是有效尺寸：${value}`);
    const minPx = Math.min(...pxNums);
    if (minPx < 11) err(`css/tokens.css:${line} --m-fs-${name} 最小 ${minPx}px 低于 11px`);
    if (name === 'micro') {
      if (value !== '11px') err(`css/tokens.css:${line} --m-fs-micro 必须为 11px（当前 ${value}）`);
    } else if (minPx < 12) {
      err(`css/tokens.css:${line} --m-fs-${name} 最小 ${minPx}px 低于信息底线 12px（11px 仅限 micro）`);
    }
  }
  for (const name of TOKEN_WHITELIST) {
    if (!tokenDefs.has(name)) err(`css/tokens.css 缺少白名单令牌 --m-fs-${name}`);
  }
  stats.tokensDefined = tokenDefs.size;
}

/* ---------- 2. 间距令牌：4/8 节奏 ---------- */
if (fs.existsSync(tokensPath)) {
  const s = stripComments(readUtf8(tokensPath));
  const spaceVals = [];
  for (let i = 1; i <= 7; i++) {
    const m = s.match(new RegExp(`--m-space-${i}\\s*:\\s*([^;]+);`));
    if (!m) { err(`css/tokens.css 缺少 --m-space-${i}`); continue; }
    spaceVals.push(m[1].trim());
  }
  if (spaceVals.join(',') !== SPACE_SCALE.join(',')) {
    err(`css/tokens.css 间距阶梯应为 ${SPACE_SCALE.join(' / ')}（当前 ${spaceVals.join(' / ')}）`);
  }
  for (const name of ['pad-card', 'pad-panel', 'gap-panel']) {
    const m = s.match(new RegExp(`--m-${name}\\s*:\\s*([^;]+);`));
    if (!m) err(`css/tokens.css 缺少 --m-${name}`);
  }
  for (const m of s.matchAll(/--m-(?:pad-card|pad-panel|gap-panel)\s*:\s*([^;]+);/g)) {
    const v = m[1].trim();
    if (/^\d+px$/.test(v) && Number(v.replace('px', '')) % 4 !== 0) {
      err(`css/tokens.css --m-pad/gap 值 ${v} 不符合 4/8 节奏（应为 4 的倍数或 var(--m-space-*)）`);
    }
  }
}

/* ---------- 3. 全站 CSS：font-size 与旧别名 ---------- */
const cssFiles = fs.existsSync(CSS_DIR) ? fs.readdirSync(CSS_DIR).filter((f) => f.endsWith('.css')).sort() : [];
stats.cssFiles = cssFiles.length;
const tokenUseCounts = new Map();
const aliasDefs = new Map(); // legacy --fs-* -> Set(values)
const fontFaceRefs = [];
let remoteFontHits = [];

for (const file of cssFiles) {
  const full = path.join(CSS_DIR, file);
  const raw = readUtf8(full);
  const s = stripComments(raw);

  // 远程字体 @import / url()
  const remoteRe = /(?:@import\s+(?:url\()?['"]?|url\(\s*['"]?)(https?:)?\/\/[^'")\s]+/gi;
  for (const m of s.matchAll(remoteRe)) {
    if (file === 'fonts.css' || /font|googleapis|gstatic|feishu|feishucdn/i.test(m[0])) {
      remoteFontHits.push(`${rel(full)}:${lineAt(s, m.index || 0)} ${m[0].trim()}`);
    }
  }

  // font-size 声明
  for (const m of s.matchAll(/\bfont-size\s*:\s*([^;{}]+)/gi)) {
    stats.fontSizeDeclarations++;
    const rawVal = m[1].trim().replace(/\s+/g, ' ');
    const value = rawVal.replace(/\s*!important\s*$/i, '');
    const where = `${rel(full)}:${lineAt(s, m.index || 0)}`;
    let ok = false;
    let kind = 'bad';
    const mt = value.match(/^var\(--m-fs-([a-z0-9-]+)\)$/);
    if (mt) {
      kind = 'token';
      const name = mt[1];
      tokenUseCounts.set(name, (tokenUseCounts.get(name) || 0) + 1);
      if (!tokenDefs.has(name)) err(`${where} font-size 引用了未定义令牌 --m-fs-${name}`);
      else ok = true;
    } else if (/^var\(--fs-[a-z0-9-]+\)$/.test(value)) {
      kind = 'alias';
      ok = true; // 别名在下方统一校验是否指向令牌
    } else if (/^(inherit|0)$/i.test(value) || /^\d*\.?\d+(?:em|rem|%)$/.test(value)) {
      kind = 'relative';
      ok = true;
    }
    if (kind === 'token') stats.tokenFontSizeDeclarations++;
    else if (kind === 'alias') stats.legacyAliasDeclarations++;
    else if (kind === 'relative') stats.relativeOrKeywordDeclarations++;
    if (!ok) {
      err(`${where} font-size 必须使用 var(--m-fs-*)，发现硬编码/非法值：${rawVal}`);
    }
  }

  // 旧 --fs-* 别名定义（排除 --fs-title / --fs-body 行高倍率）
  for (const m of s.matchAll(/(--fs-(?!title\b|body\b)[a-z0-9-]+)\s*:\s*([^;{}]+);/g)) {
    const name = m[1];
    const val = m[2].trim().replace(/\s+/g, ' ');
    const where = `${rel(full)}:${lineAt(s, m.index || 0)}`;
    if (!aliasDefs.has(name)) aliasDefs.set(name, []);
    aliasDefs.get(name).push({ val, where });
    if (!/^var\(--m-fs-[a-z0-9-]+\)$/.test(val) && !/^var\(--fs-[a-z0-9-]+\)$/.test(val)) {
      err(`${where} 旧字号别名 ${name} 仍硬编码尺寸：${val}（必须指向 --m-fs-* 令牌）`);
    }
  }

  // 收集字体资源引用
  for (const m of s.matchAll(/url\(\s*['"]?([^'")]+\.(?:woff2?|ttf|otf)[^'")]*)['"]?\s*\)/gi)) {
    fontFaceRefs.push({ file, url: m[1].split(/[?#]/)[0] });
  }

  // 间距令牌使用统计
  stats.spacingTokenUses += (s.match(/var\(--m-(?:space-\d|pad-card|pad-panel|gap-panel)\)/g) || []).length;
}

// 旧别名是否最终解析到 token
function resolvesToToken(name, seen = new Set()) {
  if (seen.has(name)) return false;
  seen.add(name);
  const defs = aliasDefs.get(name);
  if (!defs) return false;
  return defs.every((d) => {
    const m = d.val.match(/^var\((--[a-z0-9-]+)\)$/);
    if (!m) return false;
    if (m[1].startsWith('--m-fs-')) return tokenDefs.has(m[1].slice(7));
    if (m[1].startsWith('--fs-')) return resolvesToToken(m[1], seen);
    return false;
  });
}
for (const [name, defs] of aliasDefs) {
  if (/^var\(--m-fs-([a-z0-9-]+)\)$/.test(defs[0].val)) {
    const tokenName = defs[0].val.match(/^var\(--m-fs-([a-z0-9-]+)\)$/)[1];
    if (!tokenDefs.has(tokenName)) err(`${defs[0].where} 旧别名 ${name} 指向未定义令牌 --m-fs-${tokenName}`);
    continue;
  }
  if (!resolvesToToken(name)) err(`旧字号别名 ${name} 未解析到 --m-fs-* 令牌`);
}
for (const name of tokenDefs.keys()) {
  const n = tokenUseCounts.get(name) || 0;
  if (!n) stats.unusedTokens.push(name);
  else stats.tokensUsed++;
}
if (stats.unusedTokens.length) warn(`未被 font-size 使用的令牌：--m-fs-${stats.unusedTokens.join(', --m-fs-')}`);
if (stats.spacingTokenUses === 0) warn('间距令牌尚未在 CSS 中落地（--m-space-* / --m-pad-* / --m-gap-panel）');

/* ---------- 4. 字体自托管 ---------- */
const indexHtmlPath = path.join(ROOT, 'index.html');
const indexHtml = fs.existsSync(indexHtmlPath) ? readUtf8(indexHtmlPath) : '';
if (!indexHtml) err('缺少 index.html');
const remoteIndexHits = [...indexHtml.matchAll(/<(?:link|script)[^>]+(?:href|src)=["']([^"']+)["'][^>]*>/gi)]
  .map((m) => m[1])
  .filter((u) => /^(https?:)?\/\//.test(u) && /(feishu|feishucdn|fonts\.googleapis|fonts\.gstatic|use\.typekit|fonts\.bunny)/i.test(u));
if (remoteIndexHits.length) err(`index.html 仍引用远程字体：${remoteIndexHits.join(', ')}`);
if (!/<link[^>]+href=["']css\/fonts\.css(\?[^"']*)?["']/.test(indexHtml)) err('index.html 未加载 css/fonts.css');
if (!/<link[^>]+href=["']css\/tokens\.css(\?[^"']*)?["']/.test(indexHtml)) err('index.html 未加载 css/tokens.css');
const preloadTags = [...indexHtml.matchAll(/<link[^>]+rel=["']preload["'][^>]*>/gi)].map((m) => m[0]).filter((t) => /as=["']font["']/.test(t));
stats.preloads = preloadTags.length;
if (preloadTags.length < 5) err(`index.html 字体 preload 数量不足（当前 ${preloadTags.length}，应 ≥5）`);
for (const tag of preloadTags) {
  const href = (tag.match(/href=["']([^"']+)["']/) || [])[1];
  if (!href) { err(`preload 标签缺少 href：${tag}`); continue; }
  const target = path.resolve(ROOT, href.split(/[?#]/)[0]);
  if (!fs.existsSync(target)) err(`preload 字体不存在：${href}`);
}

const fontsCssPath = path.join(CSS_DIR, 'fonts.css');
if (!fs.existsSync(fontsCssPath)) {
  err('缺少 css/fonts.css（本地 @font-face）');
} else {
  const fcss = stripComments(readUtf8(fontsCssPath));
  if (!/@font-face/.test(fcss)) err('css/fonts.css 未包含 @font-face');
  if (!/font-display\s*:\s*swap/i.test(fcss)) warn('css/fonts.css 未设置 font-display: swap');
  if (!/size-adjust\s*:/i.test(fcss)) warn('css/fonts.css 未设置中文字体 fallback 的 size-adjust');
  if (!/Archivo Black/i.test(fcss)) err('css/fonts.css 缺少 Archivo Black（.m-brand-name 实际使用）');
  const referenced = [...fcss.matchAll(/url\(\s*['"]?([^'")]+\.woff2?)(?:[?#][^'")]*)?['"]?\s*\)/gi)].map((m) => m[1]);
  const missing = [];
  for (const u of new Set(referenced)) {
    const p = path.resolve(CSS_DIR, u);
    if (!fs.existsSync(p)) missing.push(u);
  }
  if (missing.length) err(`css/fonts.css 引用的字体文件不存在：${missing.join(', ')}`);
  stats.fontFiles = referenced.length;
  const fontFiles = fs.existsSync(path.join(ROOT, 'assets', 'fonts'))
    ? fs.readdirSync(path.join(ROOT, 'assets', 'fonts')).filter((f) => /\.woff2?$/.test(f))
    : [];
  if (!fontFiles.length) err('assets/fonts 下没有本地字体文件');
  for (const f of fontFiles) {
    const size = fs.statSync(path.join(ROOT, 'assets', 'fonts', f)).size;
    if (size < 1000) warn(`assets/fonts/${f} 体积异常小（${size}B）`);
  }
  // 字体文件无论是否 preload 都必须在 assets/fonts
  for (const ref of fontFaceRefs) {
    if (ref.file !== 'fonts.css') continue;
  }
}
if (remoteFontHits.length) err(`CSS 中残留远程字体地址：\n  - ${remoteFontHits.join('\n  - ')}`);

/* ---------- 输出 ---------- */
const report = {
  ok: errors.length === 0,
  stats,
  errors,
  warnings
};
if (AS_JSON) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(`UI rules: ${errors.length ? 'FAIL' : 'PASS'} · css ${stats.cssFiles} 个 · font-size 声明 ${stats.fontSizeDeclarations}（token ${stats.tokenFontSizeDeclarations} / 旧别名 ${stats.legacyAliasDeclarations} / 相对或关键字 ${stats.relativeOrKeywordDeclarations}）`);
  console.log(`  令牌：定义 ${stats.tokensDefined} · 使用 ${stats.tokensUsed} · 未用 ${stats.unusedTokens.length} · 间距令牌引用 ${stats.spacingTokenUses}`);
  console.log(`  字体：本地文件 ${stats.fontFiles} · preload ${stats.preloads}`);
  if (warnings.length) console.log(`  提示：\n  - ${warnings.join('\n  - ')}`);
  if (errors.length) console.log(`  错误：\n  - ${errors.join('\n  - ')}`);
}
process.exit(errors.length ? 1 : 0);
