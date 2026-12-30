#!/usr/bin/env node
/* 视觉基线巡检：固定账号、固定视口、固定页签，截图后与基线做像素级对照。
 *
 * 用法：
 *   node tools/verify-ui.mjs --update      重建基线（只在确认视觉改动后执行）
 *   node tools/verify-ui.mjs               采集当前图并与基线对照
 *   node tools/verify-ui.mjs --tabs=overview,train --widths=1366,1920
 *
 * 产物：
 *   shots/ui-baseline/<宽>/<页签>.png      基线（入库）
 *   shots/ui-current/<宽>/<页签>.png       当前图（不入库）
 *   shots/ui-diff/<宽>/<页签>.png          失败项差异图（不入库）
 *   shots/ui-current/report.md             本次报告（不入库）
 *
 * 说明：
 * - 只截首屏视口，不截整页；断点覆盖 375 / 768 / 1000 / 1366 / 1920。
 * - 固定 KiryuZ 快照、关闭背景动效、冻结时间，并屏蔽状态栏/同步时间/版本号等动态文本。
 * - data/snapshot.js、leaderboard.js、benchmarks.json 使用 shots/ui-baseline/fixture/ 的冻结副本；
 *   history.json 由公开快照合成（不含 playerId / 真实历史），日常数据刷新不会触发像素回归。
 * - 像素阈值：单通道差 > 12 记为差异像素；差异像素占比 > 0.20% 判失败。
 */

import { createRequire } from 'module';
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync, cpSync } from 'fs';
import { createHash } from 'crypto';
import vm from 'node:vm';
import { dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';

const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, fallback = '') => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const UPDATE = process.argv.includes('--update') || process.argv.includes('--baseline');
const DEBUG = process.argv.includes('--debug');
const PORT = Number(arg('port', '8098'));
const BASE = `http://127.0.0.1:${PORT}/`;
const MAX_DELTA = Number(arg('pixel-delta', '12'));
const MAX_RATIO = Number(arg('max-ratio', '0.002'));

const ALL_TABS = ['overview', 'skills', 'results', 'train', 'history', 'rankings'];
const TAB_NAMES = {
  overview: '总览', skills: '能力', results: '成绩',
  train: '训练', history: '趋势', rankings: '排行'
};
const ALL_VIEWPORTS = [
  { w: 375, h: 812, name: '375' },
  { w: 768, h: 1024, name: '768' },
  { w: 1000, h: 1000, name: '1000' },
  { w: 1366, h: 1000, name: '1366' },
  { w: 1920, h: 1200, name: '1920' }
];
const TABS = (arg('tabs', ALL_TABS.join(',')) || '').split(',').map((s) => s.trim()).filter((s) => ALL_TABS.includes(s));
const WIDTHS = (arg('widths', '') || '').split(',').map((s) => s.trim()).filter(Boolean);
const VIEWPORTS = WIDTHS.length ? ALL_VIEWPORTS.filter((v) => WIDTHS.includes(v.name)) : ALL_VIEWPORTS;

const DIRS = {
  baseline: join(ROOT, 'shots', 'ui-baseline'),
  current: join(ROOT, 'shots', 'ui-current'),
  diff: join(ROOT, 'shots', 'ui-diff')
};
const REPORT = join(DIRS.current, 'report.md');
const FIXTURE_DIR = join(DIRS.baseline, 'fixture');
const FIXTURE_FILES = [
  { key: 'data/snapshot.js', type: 'application/javascript' },
  { key: 'data/leaderboard.js', type: 'application/javascript' },
  { key: 'data/benchmarks.json', type: 'application/json' }
];
const FIXTURE_ALIASES = {
  history: 'data/history.json',
  'api/history': 'data/history.json'
};

const OWNER = {
  playerId: '76561198204010675',
  name: 'KiryuZ',
  game: 'kovaaks',
  vanity: 'KiryuZ'
};

function ensureDir(p) { mkdirSync(p, { recursive: true }); }
function imagePath(dir, vp, tab) { return join(dir, vp.name, `${tab}.png`); }
function readVersion() {
  try {
    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    return (html.match(/<meta name="evxl-version" content="([^"]*)"/) || [])[1]
      || (html.match(/id="evxl-version"[^>]*>([^<]+)</) || [])[1]
      || 'unknown';
  } catch (e) { return 'unknown'; }
}

function makeSyntheticHistory() {
  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(readFileSync(join(ROOT, 'data', 'snapshot.js'), 'utf8'), ctx, { timeout: 5000 });
  const snap = ctx.window.EVXL_SNAPSHOT;
  const k = snap && snap.games && snap.games.kovaaks;
  const pl = k && k.players && k.players[OWNER.playerId];
  const base = pl && pl.player;
  if (!base) throw new Error('data/snapshot.js 里找不到 KiryuZ，无法生成合成历史夹具');
  const rows = (pl.results && pl.results.rows) || [];
  const days = [
    '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07',
    '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11',
    '2026-12-12', '2026-12-13'
  ];
  const round = (n, d) => Math.round(Number(n) * Math.pow(10, d)) / Math.pow(10, d);
  return days.map((day, i) => {
    const f = 1 - (days.length - 1 - i) * 0.0015;
    const ratings = {};
    for (const [key, v] of Object.entries(base.ratings || {})) {
      ratings[key] = Object.assign({}, v, { value: round(Number(v.value) * f, 4) });
    }
    const perScenario = {};
    for (const r of rows) {
      const sc = r && (r.score != null ? r.score : r.checkedScore);
      if (r && r.name && sc != null && isFinite(Number(sc))) {
        perScenario[r.name] = round(Number(sc) * f, 2);
      }
    }
    return {
      t: `${day}T04:00:00.000Z`,
      day,
      publication: base.publication,
      builtAt: base.builtAt,
      collectedAt: base.collectedAt,
      scenarios: base.scenarios,
      ratings,
      kinds: base.kinds,
      totalCareer: base.ratings && base.ratings.career ? base.ratings.career.value : 0,
      perScenario,
      game: 'kovaaks'
    };
  });
}

function copyFixtures() {
  ensureDir(FIXTURE_DIR);
  for (const f of FIXTURE_FILES) {
    cpSync(join(ROOT, f.key), join(FIXTURE_DIR, f.key.split('/').pop()));
  }
  // 历史是个人数据：不复制 data/history.json，只用公开快照合成一份无身份信息的夹具。
  writeFileSync(join(FIXTURE_DIR, 'history.json'), JSON.stringify(makeSyntheticHistory()) + '\n');
}

function loadFixtures() {
  const out = {};
  for (const f of FIXTURE_FILES) {
    const p = join(FIXTURE_DIR, f.key.split('/').pop());
    if (!existsSync(p)) {
      throw new Error(`缺少视觉基线数据夹具 ${p}，先执行 node tools/verify-ui.mjs --update`);
    }
    const body = readFileSync(p);
    out[f.key] = {
      body,
      type: f.type,
      hash: createHash('sha256').update(body).digest('hex').slice(0, 16)
    };
  }
  return out;
}

function log(msg) { process.stdout.write(msg + '\n'); }

async function captureViewport(browser, vp, outDir, fixtures) {
  const context = await browser.newContext({
    viewport: { width: vp.w, height: vp.h },
    deviceScaleFactor: 1,
    colorScheme: 'dark',
    reducedMotion: 'reduce',
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    serviceWorkers: 'block'
  });
  let historySeed = [];
  try {
    const all = JSON.parse(fixtures['data/history.json'].body.toString('utf8'));
    historySeed = Array.isArray(all)
      ? all.filter((h) => h && (!h.playerId || String(h.playerId) === String(OWNER.playerId)))
      : [];
  } catch (e) {}
  await context.addInitScript(({ owner, historySeed }) => {
    try {
      // 固定账号与关闭背景动效，避免每次截图因环境光/账号差异产生假阳性。
      localStorage.setItem('evxl.cfg.v1', JSON.stringify({
        playerId: owner.playerId,
        game: owner.game,
        fx: {
          ambient: false, grain: false, sweep: false, orbs: false, grid: false,
          scan: false, frame: false, vertical: false, letterbox: false
        },
        navOrder: ['overview', 'skills', 'train', 'results', 'history', 'rankings']
      }));
      localStorage.setItem('evxl.accounts.v1', JSON.stringify([owner]));
      // 今日训练清单固定为同一组场景，避免首帧/同步时序不同导致每日清单重算。
      localStorage.setItem('evxl.planMeta.v1', JSON.stringify({
        mode: 'daily',
        days: {
          [`${owner.playerId}|2026-12-13`]: {
            locked: true,
            list: [
              'ktnTS Voltaic',
              'VT AngleStrafe Advanced',
              'VT AirStrafe Advanced',
              'VT PatStrafe Advanced',
              'tamTargetSwitch Control Hard 30% Larger'
            ],
            rounds: {},
            base: {}
          }
        }
      }));
      localStorage.removeItem('evxl.planDone.v1');
      localStorage.removeItem('evxl.planManual.v1');
      localStorage.removeItem('evxl.ui.v1');
      localStorage.removeItem('evxl.cache.v1');
      // 历史用冻结夹具，趋势页不随 data/history.json 刷新而漂移。
      localStorage.setItem('evxl.history.v1', JSON.stringify(historySeed));
    } catch (e) {}
  }, { owner: OWNER, historySeed });

  const page = await context.newPage();
  // 冻结“现在”，让“1 天前”“本地快照”等相对时间不随运行日期漂移；计时器仍正常走。
  if (page.clock && page.clock.setFixedTime) {
    await page.clock.setFixedTime(new Date('2026-12-13T12:00:00+08:00'));
  }
  page.on('pageerror', (e) => log(`  [pageerror ${vp.name}] ${String(e.message || e).slice(0, 160)}`));
  // 只允许本地预览资源；数据文件用基线夹具，外链头像/接口一律断开。
  // 这样 data/ 每日刷新不会把像素基线顶掉，只有真正的 UI 改动才会产生差异。
  await page.route('**/*', (route) => {
    const url = route.request().url();
    let key = '';
    try { key = new URL(url).pathname.replace(/^\/+/, ''); } catch (e) {}
    const fixtureKey = fixtures[key] ? key : FIXTURE_ALIASES[key];
    const fx = fixtureKey ? fixtures[fixtureKey] : null;
    if (fx) {
      return route.fulfill({ status: 200, contentType: fx.type, body: fx.body });
    }
    if (url.startsWith(BASE) || url.startsWith('data:') || url.startsWith('blob:')) return route.continue();
    return route.abort();
  });

  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)); });

  await page.goto(`${BASE}#/overview`, { waitUntil: 'load', timeout: 30000 });
  await page.waitForFunction(() => {
    const app = window.EVXL_APP;
    const sec = document.querySelector('#scr-overview');
    return !!(app && app.state && app.state.player && sec && sec.textContent.trim().length > 200);
  }, { timeout: 45000 }).catch(() => {});
  // 等首轮 sync 落完，避免趋势页在“历史还没补写/还在渲染”的中间态被截。
  await page.waitForFunction(() => {
    const s = window.EVXL_APP && window.EVXL_APP.state;
    return !!(s && s.player && s.lastSync && s.loading === false);
  }, { timeout: 45000 }).catch(() => {});
  // 训练页的领域标签/档位文案依赖 benchmarks 定义；等它落地再截，避免半加载态。
  await page.waitForFunction(() => {
    const s = window.EVXL_APP && window.EVXL_APP.state;
    return !!(s && Array.isArray(s.benchDefs) && s.benchDefs.length);
  }, { timeout: 30000 }).catch(() => {});
  await page.evaluate(() => document.fonts && document.fonts.ready).catch(() => {});
  await page.waitForTimeout(1200);

  await page.addStyleTag({ content: `
    *, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }
    html { scroll-behavior: auto !important; }
    #status, #live, #foot-sync, #foot-next, #foot-ver, #toasts { visibility: hidden !important; }
  ` });
  await page.evaluate(() => {
    const main = document.querySelector('#main');
    if (main) main.scrollTop = 0;
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(300);

  for (const tab of TABS) {
    await page.evaluate((t) => {
      const btn = document.querySelector('#tab-' + t);
      if (btn) btn.click();
      else window.EVXL_APP?.switchTab?.(t);
    }, tab);
    await page.waitForFunction((t) => {
      const sec = document.querySelector('#scr-' + t);
      return !!(sec && sec.classList.contains('is-active'));
    }, tab, { timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(tab === 'rankings' ? 1600 : 1100);
    await page.evaluate(() => {
      const main = document.querySelector('#main');
      if (main) main.scrollTop = 0;
      window.scrollTo(0, 0);
    });
    const p = imagePath(outDir, vp, tab);
    ensureDir(dirname(p));
    await page.screenshot({
      path: p,
      fullPage: false,
      animations: 'disabled',
      caret: 'hide',
      scale: 'css'
    });
    if (DEBUG && tab === 'train') {
      const dbg = await page.evaluate(() => {
        const s = window.EVXL_APP && window.EVXL_APP.state;
        return {
          now: new Date().toString(),
          days: s && s.planMeta ? Object.keys(s.planMeta.days) : [],
          meta: s && s.planMeta ? s.planMeta.days : null,
          items: s && s.planItems ? s.planItems.slice() : null
        };
      });
      log(`  debug ${vp.name}/${tab} ${JSON.stringify(dbg)}`);
    }
    log(`  captured ${vp.name}/${tab}`);
  }

  await context.close();
  return errors;
}

async function comparePair(comparePage, basePath, curPath, diffPath) {
  const a = readFileSync(basePath).toString('base64');
  const b = readFileSync(curPath).toString('base64');
  const res = await comparePage.evaluate(async ({ a, b, maxDelta }) => {
    const load = (src) => new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = 'data:image/png;base64,' + src;
    });
    const [ia, ib] = await Promise.all([load(a), load(b)]);
    if (ia.width !== ib.width || ia.height !== ib.height) {
      return { error: `尺寸不同：${ia.width}x${ia.height} vs ${ib.width}x${ib.height}` };
    }
    const w = ia.width, h = ia.height;
    const ca = document.createElement('canvas'); ca.width = w; ca.height = h;
    const cb = document.createElement('canvas'); cb.width = w; cb.height = h;
    const xa = ca.getContext('2d', { willReadFrequently: true });
    const xb = cb.getContext('2d', { willReadFrequently: true });
    xa.drawImage(ia, 0, 0); xb.drawImage(ib, 0, 0);
    const da = xa.getImageData(0, 0, w, h).data;
    const db = xb.getImageData(0, 0, w, h).data;
    const out = xb.getImageData(0, 0, w, h);
    const od = out.data;
    let changed = 0, maxSeen = 0;
    for (let i = 0; i < da.length; i += 4) {
      const dr = Math.abs(da[i] - db[i]);
      const dg = Math.abs(da[i + 1] - db[i + 1]);
      const dbl = Math.abs(da[i + 2] - db[i + 2]);
      const d = Math.max(dr, dg, dbl);
      if (d > maxSeen) maxSeen = d;
      if (d > maxDelta) {
        changed++;
        od[i] = 255; od[i + 1] = 64; od[i + 2] = 64; od[i + 3] = 255;
      } else {
        // 把未变化区压暗，红色差异更清楚
        od[i] = Math.round(od[i] * 0.28);
        od[i + 1] = Math.round(od[i + 1] * 0.28);
        od[i + 2] = Math.round(od[i + 2] * 0.28);
      }
    }
    const xo = cb.getContext('2d');
    xo.putImageData(out, 0, 0);
    const total = w * h;
    return {
      changed, total, ratio: changed / total, maxDelta: maxSeen,
      diff: cb.toDataURL('image/png')
    };
  }, { a, b, maxDelta: MAX_DELTA });

  if (res.diff) {
    ensureDir(dirname(diffPath));
    writeFileSync(diffPath, Buffer.from(res.diff.split(',')[1], 'base64'));
  }
  return res;
}

function writeReport(rows, startedAt, errors = []) {
  ensureDir(DIRS.current);
  const fail = rows.filter((r) => !r.ok);
  const lines = [
    '# UI 像素基线报告',
    '',
    `- 生成时间：${new Date().toISOString()}`,
    `- 版本：${readVersion()}`,
    `- 阈值：单通道差 > ${MAX_DELTA}；差异像素占比 > ${(MAX_RATIO * 100).toFixed(2)}% 判失败`,
    `- 基线：\`shots/ui-baseline/\``,
    `- 结果：${rows.length - fail.length}/${rows.length} 通过`,
    '',
    '| 断点 | 页签 | 差异像素 | 占比 | 最大通道差 | 结果 |',
    '|---|---|---:|---:|---:|---|',
    ...rows.map((r) => `| ${r.vp} | ${TAB_NAMES[r.tab] || r.tab} | ${r.changed ?? '—'} | ${r.ratio == null ? '—' : (r.ratio * 100).toFixed(3) + '%'} | ${r.maxDelta ?? '—'} | ${r.ok ? '通过' : '失败'} |`),
    '',
    ...(fail.length ? ['## 失败项', '', ...fail.map((r) => `- ${r.vp}/${r.tab}：${r.note || '超过像素阈值'}，差异图 \`${r.diffPath}\``), ''] : []),
    ...(errors.length ? ['## 采集期控制台错误', '', ...errors.slice(0, 20).map((e) => `- ${e}`), ''] : []),
    `- 耗时：${((Date.now() - startedAt) / 1000).toFixed(1)}s`,
    ''
  ];
  writeFileSync(REPORT, lines.join('\n'));
}

async function main() {
  if (!TABS.length) throw new Error('--tabs 没有有效页签');
  if (!VIEWPORTS.length) throw new Error('--widths 没有有效断点');
  if (!existsSync(DIRS.baseline) && !UPDATE) {
    throw new Error('缺少 shots/ui-baseline/，先执行 node tools/verify-ui.mjs --update');
  }
  if (UPDATE) {
    rmSync(DIRS.baseline, { recursive: true, force: true });
    copyFixtures();
  }
  rmSync(DIRS.current, { recursive: true, force: true });
  rmSync(DIRS.diff, { recursive: true, force: true });
  ensureDir(DIRS.current);
  const fixtures = loadFixtures();

  const startedAt = Date.now();
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: [
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-default-apps',
      '--disable-sync',
      '--hide-scrollbars',
      '--force-color-profile=srgb'
    ]
  });

  const allErrors = [];
  try {
    for (const vp of VIEWPORTS) {
      log(`viewport ${vp.name} (${vp.w}x${vp.h})`);
      const outDir = UPDATE ? DIRS.baseline : DIRS.current;
      const errors = await captureViewport(browser, vp, outDir, fixtures);
      allErrors.push(...errors.map((e) => `${vp.name}: ${e}`));
    }

    if (UPDATE) {
      const manifest = {
        generatedAt: new Date().toISOString(),
        tool: 'tools/verify-ui.mjs',
        version: readVersion(),
        playerId: OWNER.playerId,
        player: OWNER.name,
        viewports: VIEWPORTS.map((v) => `${v.w}x${v.h}`),
        tabs: TABS,
        maxDelta: MAX_DELTA,
        maxRatio: MAX_RATIO,
        fixtures: Object.fromEntries(Object.entries(fixtures).map(([k, v]) => [k, v.hash])),
        note: '首屏视口截图；数据来自 shots/ui-baseline/fixture/（history 为公开快照合成）；已关闭背景动效、冻结时间，并隐藏状态栏/同步时间/版本号等动态文本。'
      };
      writeFileSync(join(DIRS.baseline, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
      log(`\n基线已更新：${VIEWPORTS.length * TABS.length} 张，shots/ui-baseline/`);
      return;
    }

    const rows = [];
    const comparePage = await browser.newPage();
    await comparePage.goto('about:blank');
    for (const vp of VIEWPORTS) {
      for (const tab of TABS) {
        const basePath = imagePath(DIRS.baseline, vp, tab);
        const curPath = imagePath(DIRS.current, vp, tab);
        const diffPath = imagePath(DIRS.diff, vp, tab);
        if (!existsSync(basePath)) {
          rows.push({ vp: vp.name, tab, ok: false, note: '缺少基线图', diffPath: '—' });
          continue;
        }
        const r = await comparePair(comparePage, basePath, curPath, diffPath);
        if (r.error) {
          rows.push({ vp: vp.name, tab, ok: false, note: r.error, diffPath: '—' });
          continue;
        }
        const ok = r.ratio <= MAX_RATIO;
        rows.push({
          vp: vp.name, tab, changed: r.changed, total: r.total,
          ratio: r.ratio, maxDelta: r.maxDelta, ok,
          note: ok ? '' : `差异 ${(r.ratio * 100).toFixed(3)}% > ${(MAX_RATIO * 100).toFixed(2)}%`,
          diffPath: ok ? '—' : diffPath.replace(ROOT + '\\\\', '')
        });
      }
    }
    await comparePage.close();

    writeReport(rows, startedAt, allErrors);
    const fail = rows.filter((r) => !r.ok);
    log('');
    for (const r of rows) {
      log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.vp}/${r.tab}  ${r.changed ?? '—'}/${r.total ?? '—'}  ${r.ratio == null ? '' : (r.ratio * 100).toFixed(3) + '%'}`);
    }
    log(`\n${rows.length - fail.length}/${rows.length} 通过 · 报告 ${REPORT.replace(ROOT + '\\\\', '')}`);
    if (fail.length) process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error(String(e && e.stack || e));
  process.exit(1);
});
