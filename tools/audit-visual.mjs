/* 视觉审计：按 docs/视觉验收清单.md 的三类可量化项，对 6 个页签 × 2 个视口采集数据，
   输出 docs/视觉审计报告-v1.md 与 shots/audit/*.png。
   用法：node tools/audit-visual.mjs [--port=8098] */

import { createRequire } from 'module';
import { writeFileSync, mkdirSync } from 'fs';

const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');

const PORT = (process.argv.find((a) => a.startsWith('--port=')) || '').split('=')[1] || '8098';
const BASE = `http://127.0.0.1:${PORT}/`;
const OUT_MD = 'docs/视觉审计报告-v1.md';
const SHOT_DIR = 'shots/audit';

const PAGES = [
  { tab: 'overview', scr: 'scr-overview', name: '总览' },
  { tab: 'skills', scr: 'scr-skills', name: '能力' },
  { tab: 'results', scr: 'scr-results', name: '成绩' },
  { tab: 'train', scr: 'scr-train', name: '训练' },
  { tab: 'history', scr: 'scr-history', name: '趋势' },
  { tab: 'rankings', scr: 'scr-rankings', name: '排行' }
];

const THRESH = {
  textColors: 8, bgColors: 5, borderColors: 4, fonts: 3,
  sizeMin: 6, sizeMax: 12, minFontPx: 9,
  contrasts: 0, overflow: 0, smallTargets: 0, spacingOff: 0,
  transitions: 900
};

/* 在页面里跑：只读 DOM，不改任何状态 */
const collectInPage = (scrId) => {
  const sec = document.getElementById(scrId);
  if (!sec) return { error: 'section missing' };

  const vis = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    if (Number(cs.opacity) < 0.05) return false;
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  };
  const hex = (c) => {
    const m = String(c || '').match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/);
    if (!m) return null;
    const a = m[4] === undefined ? 1 : Number(m[4]);
    if (a < 0.08) return null;
    return '#' + [1, 2, 3].map((i) => Number(m[i]).toString(16).padStart(2, '0')).join('');
  };
  const lum = (h) => {
    const v = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  };
  const ratio = (a, b) => {
    const l1 = lum(a), l2 = lum(b);
    const hi = Math.max(l1, l2), lo = Math.min(l1, l2);
    return (hi + 0.05) / (lo + 0.05);
  };
  const bgOf = (el) => {
    let n = el;
    for (let i = 0; i < 14 && n; i++) {
      const c = hex(getComputedStyle(n).backgroundColor);
      if (c) return c;
      n = n.parentElement;
    }
    return '#000000';
  };
  const hasOwnText = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1);
  /* 颜色聚类：每通道差之和 < 26 视为同一种颜色。
     不聚类的话 #f4f7fa / #e2eaf2 / #e2e8f0 会被数成 5 种，报告全是噪音。 */
  const merge = (map) => {
    const out = [];
    for (const [k, v] of map) {
      const rgb = [1, 3, 5].map((i) => parseInt(k.slice(i, i + 2), 16));
      const hit = out.find((o) => {
        const o2 = [1, 3, 5].map((i) => parseInt(o.k.slice(i, i + 2), 16));
        return Math.abs(rgb[0] - o2[0]) + Math.abs(rgb[1] - o2[1]) + Math.abs(rgb[2] - o2[2]) < 26;
      });
      if (hit) hit.v += v;
      else out.push({ k, v });
    }
    return out.sort((a, b) => b.v - a.v);
  };
  const short = (el) => {
    const id = el.id ? '#' + el.id : '';
    const cls = el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
    return el.tagName.toLowerCase() + id + cls;
  };

  const all = [...sec.querySelectorAll('*')].filter(vis).slice(0, 3200);
  const secBox = sec.getBoundingClientRect();
  const secArea = Math.max(1, secBox.width * secBox.height);

  const textColors = new Map(), bgColors = new Map(), borderColors = new Map();
  const fonts = new Map(), sizes = new Map();
  const gradients = [], glows = [], contrastFails = [], overflow = [], trunc = [];
  const spacingOff = [];
  let maxTransition = 0, transCount = 0;
  let textEls = 0, maxSize = 0, minSize = 99;

  for (const el of all) {
    const cs = getComputedStyle(el);
    const isText = hasOwnText(el);

    if (isText) {
      textEls++;
      const tc = hex(cs.color);
      if (tc) textColors.set(tc, (textColors.get(tc) || 0) + 1);
      const f = (cs.fontFamily || '').split(',')[0].replace(/["']/g, '').trim();
      if (f) fonts.set(f, (fonts.get(f) || 0) + 1);
      const px = Math.round(parseFloat(cs.fontSize) || 0);
      if (px) {
        sizes.set(px, (sizes.get(px) || 0) + 1);
        if (px > maxSize) maxSize = px;
        if (px < minSize) minSize = px;
      }
      const weight = Number(cs.fontWeight) || 400;
      const big = px >= 24 || (px >= 18.66 && weight >= 700);
      /* 渐变文字（background-clip:text）的 color 不是实际颜色，判对比度必然误报 */
      const fill = cs.webkitTextFillColor || '';
      const gradientText = fill.includes('rgba(0, 0, 0, 0)');
      if (tc && !gradientText && px >= 10) {
        const bgc = bgOf(el);
        const r = ratio(tc, bgc);
        /* 前景背景同色多半是渐变/遮罩叠出来的，判不了，跳过 */
        if (r > 1.1) {
          const need = big ? 3 : 4.5;
          if (r < need) contrastFails.push({ el: short(el), fg: tc, bg: bgc, ratio: Math.round(r * 100) / 100, need, text: (el.textContent || '').trim().slice(0, 18) });
        }
      }
    }

    /* 背景只统计「成片」的色块：面积不足页面 0.3% 的当做徽标/点缀，不计入主色 */
    const bc = hex(cs.backgroundColor);
    if (bc && cs.backgroundColor !== 'rgba(0, 0, 0, 0)') {
      const rb = el.getBoundingClientRect();
      if ((rb.width * rb.height) / secArea >= 0.003) bgColors.set(bc, (bgColors.get(bc) || 0) + 1);
    }

    const bw = parseFloat(cs.borderTopWidth) || 0;
    if (bw > 0) {
      const bdc = hex(cs.borderTopColor);
      if (bdc) borderColors.set(bdc, (borderColors.get(bdc) || 0) + 1);
    }

    const bi = cs.backgroundImage;
    /* 进度条 / 圆环 / 图形填充用渐变是画法，不是装饰；只抓「块面渐变」 */
    const fnGrad = el.matches('i, svg, .bar, .ring, .meter, .prog, .fill, [class*="bar"], [class*="ring"], [class*="meter"], [class*="prog"]');
    if (bi && bi !== 'none' && bi.includes('gradient') && !fnGrad) gradients.push({ el: short(el), value: bi.slice(0, 70) });

    const bs = cs.boxShadow;
    if (bs && bs !== 'none') {
      for (const m of bs.matchAll(/(rgba?\([^)]+\))\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+([\d.]+)px/g)) {
        const blur = Number(m[4]);
        const c = hex(m[1]);
        if (blur > 16 && c && c !== '#000000') glows.push({ el: short(el), blur, color: c });
      }
    }

    if (el.scrollWidth > el.clientWidth + 2 && cs.overflowX !== 'visible') {
      const skip = el.closest('.table-wrap, [data-scroll], .tbl, pre, textarea');
      if (!skip) overflow.push({ el: short(el), scrollW: el.scrollWidth, clientW: el.clientWidth });
    }

    if (cs.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) {
      if (!el.classList.contains('name') && !el.closest('.name')) {
        trunc.push({ el: short(el), text: (el.textContent || '').trim().slice(0, 18) });
      }
    }

    const td = parseFloat(cs.transitionDuration) || 0;
    if (td > 0) { transCount++; if (td * 1000 > maxTransition) maxTransition = Math.round(td * 1000); }

    /* 只查「结构性容器」的间距：面板、卡片、区块头。
       逐元素查会把所有 10px / 14px 的微调都抓出来，那不叫问题。 */
    if (el.matches('.panel, .card, .stat, .hero-card, .niche, .ov-top, .ov-bottom, .section-head, .panel-head, .panel-tools, .filters, .stat-row')) {
      const nums = [
        ['pt', cs.paddingTop], ['pr', cs.paddingRight], ['pb', cs.paddingBottom], ['pl', cs.paddingLeft],
        ['mt', cs.marginTop], ['mb', cs.marginBottom], ['gap', cs.rowGap]
      ];
      for (const [k, v] of nums) {
        const n = parseFloat(v);
        /* 允许 1px 以内的视觉补偿（13 / 15 / 11 这类），只报真正偏离网格的 */
        if (Number.isFinite(n) && n > 0) {
          const d = Math.min(n % 4, 4 - (n % 4));
          if (d > 1) {
            spacingOff.push({ el: short(el), prop: k, value: Math.round(n * 10) / 10 });
            break;
          }
        }
      }
    }
  }

  const smallTargets = [...sec.querySelectorAll('button, [data-act], a, .chip, .lbe-btn')]
    .filter(vis)
    .filter((el) => !el.closest('svg') && el.tagName !== 'TH')
    .map((el) => ({ el: short(el), h: Math.round(el.getBoundingClientRect().height) }))
    .filter((x) => x.h > 0 && x.h < 28);

  const top = (arr, n) => arr.slice(0, n);
  /* 只出现一次的颜色是「单点语义色」，不构成配色问题，滤掉 */
  const textPal = merge(textColors).filter((x) => x.v >= 2);
  const bgPal = merge(bgColors);
  const borderPal = merge(borderColors).filter((x) => x.v >= 2);

  return {
    textEls,
    textColors: top(textPal, 14),
    bgColors: top(bgPal, 10),
    borderColors: top(borderPal, 8),
    fonts: [...fonts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => ({ k, v })),
    sizes: [...sizes.entries()].sort((a, b) => b[0] - a[0]).map(([k, v]) => ({ px: k, n: v })),
    sizeRange: { min: minSize === 99 ? 0 : minSize, max: maxSize },
    gradients: gradients.slice(0, 10),
    glows: glows.slice(0, 10),
    contrastFails: contrastFails.slice(0, 12),
    overflow: overflow.slice(0, 10),
    spacingOff: spacingOff.slice(0, 12),
    smallTargets: smallTargets.slice(0, 12),
    trunc: trunc.slice(0, 10),
    transitions: { count: transCount, maxMs: maxTransition }
  };
};

/* ---------------------------------------------------------------- 判定 */
function grade(metric, data) {
  const rows = [];
  const push = (name, value, ok, detail, levelWhenFail = 'FAIL') => rows.push({ name, value, ok, detail: detail || '', level: ok ? 'PASS' : levelWhenFail });

  push('文字颜色种类', data.textColors.length, data.textColors.length <= THRESH.textColors, data.textColors.slice(0, 6).map((x) => x.k).join(' '));
  push('背景颜色种类', data.bgColors.length, data.bgColors.length <= THRESH.bgColors, data.bgColors.slice(0, 5).map((x) => x.k).join(' '));
  push('边框颜色种类', data.borderColors.length, data.borderColors.length <= THRESH.borderColors, data.borderColors.slice(0, 4).map((x) => x.k).join(' '));
  push('字体家族', data.fonts.length, data.fonts.length <= THRESH.fonts, data.fonts.map((x) => `${x.k}(${x.v})`).join(' · '));
  push('字号层级', data.sizes.length, data.sizes.length >= THRESH.sizeMin && data.sizes.length <= THRESH.sizeMax,
    `${data.sizeRange.min}–${data.sizeRange.max}px`);
  push('最小字号', data.sizeRange.min, data.sizeRange.min >= THRESH.minFontPx, `${data.sizeRange.min}px`);
  push('渐变背景', data.gradients.length, data.gradients.length === 0, data.gradients.map((x) => x.el).slice(0, 4).join(' '), 'WARN');
  push('彩色发光', data.glows.length, data.glows.length === 0, data.glows.map((x) => `${x.el} blur ${x.blur}`).slice(0, 4).join(' '), 'WARN');
  push('对比度不达标', data.contrastFails.length, data.contrastFails.length <= THRESH.contrasts, data.contrastFails.slice(0, 3).map((x) => `${x.el} ${x.ratio}:1`).join(' '));
  push('横向溢出', data.overflow.length, data.overflow.length <= THRESH.overflow, data.overflow.slice(0, 3).map((x) => x.el).join(' '));
  push('可点目标 <28px', data.smallTargets.length, data.smallTargets.length <= THRESH.smallTargets, data.smallTargets.slice(0, 4).map((x) => `${x.el}(${x.h})`).join(' '), 'WARN');
  push('间距偏离 4px 网格', data.spacingOff.length, data.spacingOff.length <= THRESH.spacingOff, data.spacingOff.slice(0, 4).map((x) => `${x.el}.${x.prop}=${x.value}`).join(' '), 'WARN');
  push('文字被截断', data.trunc.length, data.trunc.length === 0, data.trunc.slice(0, 3).map((x) => x.el).join(' '), 'WARN');
  push('最长动效', `${data.transitions.maxMs}ms (${data.transitions.count} 个)`, data.transitions.maxMs <= THRESH.transitions, '', 'WARN');
  return rows;
}

/* ---------------------------------------------------------------- 主流程 */
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--disable-gpu']
});

mkdirSync(SHOT_DIR, { recursive: true });

const result = {};
const errors = [];

async function runAt(width) {
  const page = await browser.newPage({ viewport: { width, height: 1000 } });
  page.on('pageerror', (e) => errors.push(`[${width}] ${e.message}`));

  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1000);
  await page.evaluate(() => new Promise((res) => {
    if (window.EVXL_SNAPSHOT) return res(1);
    const s = document.createElement('script');
    s.src = 'data/snapshot.js';
    s.onload = () => res(1);
    s.onerror = () => res(0);
    document.head.appendChild(s);
  }));
  await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById('wl-owner')?.click());
  await page.waitForSelector('#scr-overview table.tbl.is-top', { timeout: 25000 }).catch(() => {});
  await page.waitForTimeout(800);

  for (const p of PAGES) {
    const tabBtn = await page.$(`[data-tab="${p.tab}"]`);
    if (!tabBtn) { errors.push(`[${width}] tab ${p.tab} 不存在`); continue; }
    await tabBtn.click();
    await page.waitForTimeout(1000);
    const data = await page.evaluate(collectInPage, p.scr);
    result[`${p.tab}@${width}`] = data;
    await page.screenshot({ path: `${SHOT_DIR}/${p.tab}-${width}.png`, fullPage: true }).catch(() => {});
  }
  await page.close();
}

await runAt(1440);
await runAt(1280);
await browser.close();

/* ---------------------------------------------------------------- 报告 */
const now = new Date();
const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

let md = `# 视觉审计报告 v1\n\n生成时间：${stamp}　·　依据：\`docs/视觉验收清单.md\`　·　脚本：\`tools/audit-visual.mjs\`\n\n`;
md += `覆盖：${PAGES.map((p) => p.name).join(' / ')}，各 1440 与 1280 两个视口。方法与设置页无页签入口，未纳入自动采集。\n\n`;

let totalFail = 0, totalWarn = 0;
const summary = [];

for (const p of PAGES) {
  for (const w of [1440, 1280]) {
    const d = result[`${p.tab}@${w}`];
    if (!d || d.error) { summary.push({ name: `${p.name} ${w}`, fail: 0, warn: 0, note: d ? d.error : 'no data' }); continue; }
    const rows = grade(p.tab, d);
    const fail = rows.filter((r) => !r.ok && r.level === 'FAIL').length;
    const warn = rows.filter((r) => !r.ok && r.level === 'WARN').length;
    totalFail += fail; totalWarn += warn;
    summary.push({ name: `${p.name} ${w}`, fail, warn, note: '' });
  }
}

md += `## 总览\n\n| 页面 | FAIL | WARN |\n|---|---|---|\n`;
for (const s of summary) md += `| ${s.name}${s.note ? '（' + s.note + '）' : ''} | ${s.fail} | ${s.warn} |\n`;
md += `| **合计** | **${totalFail}** | **${totalWarn}** |\n\n`;

for (const p of PAGES) {
  md += `---\n\n## ${p.name}\n\n`;
  for (const w of [1440, 1280]) {
    const d = result[`${p.tab}@${w}`];
    if (!d || d.error) { md += `### ${w}px\n\n采集失败：${d ? d.error : '无数据'}\n\n`; continue; }
    const rows = grade(p.tab, d);
    md += `### ${w}px　（文字元素 ${d.textEls}）\n\n`;
    md += `| 指标 | 实测 | 判定 | 备注 |\n|---|---|---|---|\n`;
    for (const r of rows) md += `| ${r.name} | ${r.value} | ${r.ok ? 'PASS' : r.level} | ${r.detail || ''} |\n`;
    md += `\n`;

    const issues = rows.filter((r) => !r.ok);
    if (issues.length) {
      md += `**待处理**\n\n`;
      for (const r of issues) {
        md += `- ${r.level === 'FAIL' ? '🔴' : '🟡'} ${r.name}：实测 ${r.value}${r.detail ? `（${r.detail}）` : ''}\n`;
      }
      md += `\n`;
    }

    if (d.contrastFails.length) {
      md += `**对比度明细**（前 6 条）\n\n| 元素 | 前景 | 背景 | 比值 | 要求 | 文本 |\n|---|---|---|---|---|---|\n`;
      for (const c of d.contrastFails.slice(0, 6)) md += `| ${c.el} | ${c.fg} | ${c.bg} | ${c.ratio}:1 | ${c.need}:1 | ${c.text} |\n`;
      md += `\n`;
    }
    if (d.sizes.length) {
      md += `**字号分布**：${d.sizes.map((s) => `${s.px}px×${s.n}`).join('，')}\n\n`;
    }
  }
}

md += `---\n\n## 附：截图\n\n截图为本地产物（约 10MB，已在 .gitignore 里排除，不入库），只用于人工对照。\n\n`;
for (const p of PAGES) {
  md += `- ${p.name}：[1440](shots/audit/${p.tab}-1440.png) · [1280](shots/audit/${p.tab}-1280.png)\n`;
}
if (errors.length) md += `\n## 运行期错误\n\n${errors.map((e) => '- ' + e).join('\n')}\n`;

writeFileSync(OUT_MD, md, 'utf8');
console.log(`报告已写入 ${OUT_MD}`);
console.log(`FAIL ${totalFail} 项 · WARN ${totalWarn} 项`);
for (const s of summary) console.log(`  ${s.name}: FAIL ${s.fail} / WARN ${s.warn}${s.note ? ' · ' + s.note : ''}`);
if (errors.length) console.log('errors:', errors.slice(0, 5).join(' | '));
