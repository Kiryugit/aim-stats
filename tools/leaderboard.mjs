#!/usr/bin/env node
/**
 * 排行榜快照：把 evxl 的 Peak 榜前 N 名抓下来，写成 data/leaderboard.json + data/leaderboard.js
 *
 * 为什么要落成文件而不是前端直连：
 *   api.evxl.app 的 CORS 是 Origin 白名单（vary: Origin），只有 beta.evxl.app 能过，
 *   从 github.io / netlify / tauri://localhost / 本地预览请求一律 403。所以只能服务端抓、静态站读。
 *   顺带还有一个好处：桌面版把数据打进 exe，断网也能翻榜单。
 *
 * 字段压成短名（p/id/n/c/v/s）纯粹为了体积 —— 1000 行大约 70 KB，
 * 换成完整键名要翻一倍，而这几个键在 app.js 里只有一处在读。
 *
 * 用法：
 *   node tools/leaderboard.mjs                 # 抓 top 1000
 *   node tools/leaderboard.mjs --max 500       # 换数量（上限 10000，接口 max 每页 200）
 *   node tools/leaderboard.mjs --kind skill    # 榜单种类，默认 skill（Peak）
 *   node tools/leaderboard.mjs --dry            # 只抓不写
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_JSON = path.join(ROOT, 'data', 'leaderboard.json');
const OUT_JS = path.join(ROOT, 'data', 'leaderboard.js');

const BASE = 'https://api.evxl.app/ratings/kovaaks';
const PER_PAGE = 100;          // 接口硬上限：max > 100 直接 400（FST_ERR_VALIDATION）
const DEFAULT_MAX = 1000;
const RETRIES = 3;

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : dflt;
};
const flag = (name) => args.includes('--' + name);

const KIND = String(opt('kind', 'skill'));
const TARGET = Math.max(1, Math.min(10000, Number(opt('max', DEFAULT_MAX)) || DEFAULT_MAX));
const DRY = flag('dry');

const UA = 'EVXL-Dashboard leaderboard snapshot (+https://github.com/Kiryugit/aim-stats)';

async function getJSON(url) {
  let lastErr = null;
  for (let i = 0; i < RETRIES; i++) {
    try {
      const r = await fetch(url, {
        headers: { 'user-agent': UA, accept: 'application/json' },
        signal: AbortSignal.timeout(30000),
      });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } catch (e) {
      lastErr = e;
      if (i < RETRIES - 1) await new Promise((res) => setTimeout(res, 1500 * (i + 1)));
    }
  }
  throw lastErr;
}

async function main() {
  console.log(`▸ 抓 ${BASE}/leaderboard?kind=${KIND} · 目标 ${TARGET} 名 · 每页 ${PER_PAGE}`);

  const first = await getJSON(`${BASE}/leaderboard?kind=${KIND}&page=0&max=${Math.min(PER_PAGE, TARGET)}`);
  const publication = first.publication || '';
  const total = first.total || 0;

  const rows = [];
  const seen = new Set();
  const push = (r) => {
    const id = String(r.steamId || '');
    if (!id || seen.has(id)) return;
    seen.add(id);
    rows.push({
      p: r.position,
      id,
      n: r.name || r.kovaaksName || '',
      c: r.country || '',
      v: typeof r.value === 'number' ? Number(r.value.toFixed(2)) : null,
      s: r.scenarios || 0,
    });
  };

  (first.rows || []).forEach(push);

  const pages = Math.ceil(TARGET / PER_PAGE);
  for (let pg = 1; pg < pages; pg++) {
    if (rows.length >= TARGET) break;
    const j = await getJSON(`${BASE}/leaderboard?kind=${KIND}&page=${pg}&max=${PER_PAGE}`);
    const list = j.rows || [];
    if (!list.length) break;
    list.forEach(push);
    process.stdout.write(`\r  第 ${pg + 1}/${pages} 页 · 已收 ${rows.length} 行`);
    await new Promise((r) => setTimeout(r, 300));   // 别把人家接口打急
  }
  process.stdout.write('\n');

  const cut = rows.slice(0, TARGET);
  if (!cut.length) throw new Error('一行都没抓回来，接口可能变了');

  /* 数据没动就不刷新 fetchedAt —— workflow 靠 git diff 判断要不要提交，
     每次改这两个字段会让空跑也产生一条 commit。 */
  let prev = null;
  try { prev = JSON.parse(fs.readFileSync(OUT_JSON, 'utf8')); } catch (e) {}
  const sameRows = prev && prev.publication === publication && prev.kind === KIND
    && Array.isArray(prev.rows) && prev.rows.length === cut.length
    && JSON.stringify(prev.rows) === JSON.stringify(cut);

  const payload = {
    kind: KIND,
    label: KIND === 'skill' ? 'Peak' : KIND,
    publication,
    builtAt: first.live && first.live.builtAt ? first.live.builtAt : (first.builtAt || ''),
    fetchedAt: sameRows ? prev.fetchedAt : new Date().toISOString(),
    total,
    count: cut.length,
    rows: cut,
  };

  const json = JSON.stringify(payload);
  const kb = (Buffer.byteLength(json) / 1024).toFixed(1);
  console.log(`▸ ${payload.count} 行 · pub ${publication || '—'} · ${kb} KB${sameRows ? ' · 与旧文件一致' : ''}`);

  if (DRY) { console.log('▸ --dry，不写文件'); return; }

  fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
  fs.writeFileSync(OUT_JSON, json);
  /* .js 版本给页面用：<script> 加载，file:// 下也不受 fetch 限制 */
  fs.writeFileSync(OUT_JS, 'window.EVXL_LEADERBOARD = ' + json + ';\n');
  console.log(`▸ 已写 ${path.relative(ROOT, OUT_JSON)} 与 ${path.relative(ROOT, OUT_JS)}`);

  if (cut.length < Math.min(TARGET, total)) {
    console.log(`  注意：只拿到 ${cut.length}/${TARGET} 行（榜单共 ${total} 人）`);
  }
}

main().catch((e) => {
  console.error('✗ 抓取失败：' + (e && e.message ? e.message : e));
  process.exit(1);
});