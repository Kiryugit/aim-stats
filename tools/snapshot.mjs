#!/usr/bin/env node
/* 生成静态快照：data/snapshot.js + data/snapshot.json
 *
 * 为什么需要：evxl 的 API 只放行 localhost 和 beta.evxl.app 两种来源，
 * 放到 GitHub Pages（或直接双击打开 html）时浏览器会被 CORS 挡住。
 * 所以由这个脚本（Node，无依赖）在服务端把数据抓下来写成静态文件，
 * 页面在拿不到实时数据时直接读快照 —— 打开就能用。
 *
 * 用法：
 *   node tools/snapshot.mjs                # 按 data/accounts.json 里的账号抓
 *   node tools/snapshot.mjs --player 76561198204010675
 *   node tools/snapshot.mjs --out data     # 输出目录（默认 data）
 *   node tools/snapshot.mjs --bench 12     # 烤进快照的 benchmark 数量（按 30 天热度，默认 12，0 = 不烤）
 *   node tools/snapshot.mjs --bench-list "Viscose Benchmarks S2,Voltaic S5"   # 指定名单
 *
 * 为什么还要烤 benchmark：KovaaK 的接口只允许 kovaaks.com 自己调用，
 * GitHub Pages / file:// 下一律被 CORS 挡住。所以把热门 benchmark 的档位进度也写进快照，
 * 离线也能看档位、算"还差多少分"。冷门 benchmark 在离线模式下会提示需要代理。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const API = 'https://api.evxl.app';
const args = process.argv.slice(2);
const opt = (name, def) => {
  const hit = args.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return def;
  const i = args.indexOf(hit);
  return hit.includes('=') ? hit.split('=').slice(1).join('=') : args[i + 1];
};

const OUT_DIR = path.resolve(ROOT, opt('out', 'data'));
const ONLY = opt('player', null);
const TIMEOUT = Number(opt('timeout', 60000));
const BENCH_TOP = Number(opt('bench', 12));
const BENCH_LIST = opt('bench-list', null);
const KVK = 'https://kovaaks.com/webapp-backend/benchmarks/player-progress-rank-benchmark';

async function getJSON(url) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT);
  try {
    const res = await fetch(url, { signal: ctl.signal, headers: { accept: 'application/json' } });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status} · ${url}`);
    return await res.json();
  } finally { clearTimeout(timer); }
}

function readAccounts() {
  const file = path.join(ROOT, 'data', 'accounts.json');
  let list = [];
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    list = Array.isArray(j) ? j : (j.accounts || []);
  } catch (e) { list = []; }
  if (ONLY) list = [{ playerId: ONLY, name: '', game: 'kovaaks' }];
  if (!list.length) list = [{ playerId: '76561198204010675', name: 'KiryuZ', game: 'kovaaks' }];
  return list.map((a) => ({
    playerId: String(a.playerId || '').trim(),
    name: a.name || '',
    game: a.game || 'kovaaks'
  })).filter((a) => /^\d{5,20}$/.test(a.playerId));
}

async function scoresFor(game, playerId, ids) {
  const out = {};
  for (let i = 0; i < ids.length; i += 50) {
    const batch = ids.slice(i, i + 50);
    try {
      const j = await getJSON(`${API}/ratings/${game}/player/scores?playerId=${playerId}&leaderboardIds=${batch.join(',')}`);
      Object.assign(out, (j && j.scores) || {});
    } catch (e) {
      console.warn('  ! scores 批次失败：' + e.message);
    }
  }
  return out;
}

/** 读 data/benchmarks.json，挑出要烤进快照的 benchmark（按 30 天热度取前 N，或用 --bench-list 指定） */
function readBenchDefs() {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'benchmarks.json'), 'utf8'));
    const arr = Array.isArray(j) ? j : (j.benchmarks || j.items || Object.values(j));
    return Array.isArray(arr) ? arr : [];
  } catch (e) { return []; }
}

function pickBenchmarks() {
  const defs = readBenchDefs();
  let picked;
  if (BENCH_LIST) {
    const want = BENCH_LIST.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    picked = defs.filter((b) => want.includes(String(b.name || '').toLowerCase()));
  } else if (BENCH_TOP > 0) {
    picked = defs.slice().sort((a, b) => (b.views30d || 0) - (a.views30d || 0)).slice(0, BENCH_TOP);
  } else {
    picked = [];
  }
  return picked
    .map((b) => ({
      name: b.name,
      views30d: b.views30d || 0,
      difficulties: (b.difficulties || []).map((d) => ({ id: d.id, name: d.name, sharecode: d.sharecode || null }))
    }))
    .filter((b) => b.difficulties.length);
}

/** 抓一个难度下的 KovaaK 档位进度（404 = 这个玩家没打过，返回 null） */
async function kvkProgress(diffId, steamId) {
  const url = `${KVK}?benchmarkId=${encodeURIComponent(diffId)}&steamId=${encodeURIComponent(steamId)}&page=0&max=100`;
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT);
    try {
      const res = await fetch(url, { signal: ctl.signal, headers: { accept: 'application/json', 'user-agent': 'evxl-dashboard-snapshot' } });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } finally { clearTimeout(timer); }
  } catch (e) {
    console.warn(`  ! kvk ${diffId} 失败：${e.message}`);
    return null;
  }
}

async function main() {
  const accounts = readAccounts();
  console.log(`账号：${accounts.map((a) => a.playerId).join(', ')}`);
  const games = {};
  const outAccounts = [];
  const benchmarks = pickBenchmarks();
  if (benchmarks.length) {
    const diffs = benchmarks.reduce((n, b) => n + b.difficulties.length, 0);
    console.log(`benchmark：${benchmarks.length} 个 / ${diffs} 个难度（${benchmarks.map((b) => b.name).join('、')}）`);
  } else {
    console.log('benchmark：跳过（--bench 0）');
  }
  /** bench[playerId][difficultyId] = KovaaK 原始进度 */
  const bench = {};

  // 增量模式（--player 指定单个账号 / --merge）：先把已有快照里其他账号的数据搬过来，
  // 这样加一个新朋友时不用把所有人的数据重抓一遍（快很多，也不会撞上游限流）。
  const MERGE = args.includes('--merge') || Boolean(ONLY);
  if (MERGE) {
    try {
      let raw = null;
      try {
        raw = fs.readFileSync(path.join(OUT_DIR, 'snapshot.json'), 'utf8');
      } catch (e) {
        // snapshot.json 是中间文件、不进 git，CI 上只会有 snapshot.js —— 从它里面把 JSON 抠出来
        const js = fs.readFileSync(path.join(OUT_DIR, 'snapshot.js'), 'utf8');
        raw = js.replace(/^\s*window\.EVXL_SNAPSHOT\s*=\s*/, '').replace(/;\s*$/, '');
      }
      const prev = JSON.parse(raw);
      if (prev && prev.games) {
        for (const g in prev.games) {
          const G0 = prev.games[g];
          games[g] = { meta: G0.meta || null, scenarios: G0.scenarios || null, players: { ...(G0.players || {}) } };
        }
        if (prev.bench) Object.assign(bench, prev.bench);
        for (const a of prev.accounts || []) {
          if (!outAccounts.some((x) => String(x.playerId) === String(a.playerId))) outAccounts.push(a);
        }
        console.log(`增量模式：沿用已有快照里的 ${outAccounts.length} 个账号`);
      }
    } catch (e) {
      console.log('增量模式：没有可沿用的旧快照，按全量抓取');
    }
  }

  for (const acc of accounts) {
    const g = acc.game;
    if (!games[g]) games[g] = { meta: null, scenarios: null, players: {} };
    const G = games[g];

    if (!G.meta) {
      console.log(`[${g}] meta …`);
      G.meta = await getJSON(`${API}/ratings/${g}/meta`);
    }
    if (!G.scenarios) {
      console.log(`[${g}] scenarios …`);
      G.scenarios = await getJSON(`${API}/ratings/${g}/scenarios`);
    }

    console.log(`[${g}] player ${acc.playerId} …`);
    const player = await getJSON(`${API}/ratings/${g}/player?playerId=${acc.playerId}`);
    if (!player) { console.warn(`  ! 找不到玩家 ${acc.playerId}，跳过`); continue; }
    const results = await getJSON(`${API}/ratings/${g}/player/results?playerId=${acc.playerId}`);
    const ids = [...new Set(((results && results.rows) || []).map((r) => String(r[1])))];
    console.log(`  成绩 ${ids.length} 条，拉取分数 …`);
    const scores = await scoresFor(g, acc.playerId, ids);

    // 统计规则升级后新增的可选数据：榜单段位+XP、KovaaK's 设置与外设。失败不影响主体快照。
    let ranks = null, details = null;
    try {
      ranks = await getJSON(`${API}/profile-ranks?steamId=${acc.playerId}&mode=${g}&best=1`);
    } catch (e) { console.warn('  ! profile-ranks 失败：' + e.message); }
    if (g === 'kovaaks') {
      try {
        details = await getJSON(`${API}/kovaaks/profile-details?steamId=${acc.playerId}`);
      } catch (e) { console.warn('  ! profile-details 失败：' + e.message); }
    }

    G.players[acc.playerId] = { player, results, scores, ranks, details };
    // 增量模式下这个账号可能已经在 outAccounts 里（从旧快照搬过来的），替换而不是重复追加
    const accEntry = { playerId: acc.playerId, name: player.name || acc.name, game: g };
    const at = outAccounts.findIndex((x) => String(x.playerId) === String(acc.playerId));
    if (at >= 0) outAccounts[at] = accEntry; else outAccounts.push(accEntry);

    if (benchmarks.length) {
      bench[acc.playerId] = {};
      let ok = 0;
      for (const b of benchmarks) {
        for (const d of b.difficulties) {
          const raw = await kvkProgress(d.id, acc.playerId);
          if (raw) { bench[acc.playerId][String(d.id)] = raw; ok++; }
        }
      }
      console.log(`  benchmark 进度：${ok} / ${benchmarks.reduce((n, b) => n + b.difficulties.length, 0)} 个难度`);
    }
  }

  const snap = {
    version: 2,
    generatedAt: new Date().toISOString(),
    source: API,
    note: '由 tools/snapshot.mjs 生成；GitHub Pages / file:// 下的兜底数据源',
    accounts: outAccounts,
    benchmarks,
    bench,
    benchDefs: readBenchDefs(),
    games
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const json = JSON.stringify(snap);
  const jsPath = path.join(OUT_DIR, 'snapshot.js');
  const jsonPath = path.join(OUT_DIR, 'snapshot.json');

  // 同一份数据反复抓，只有 generatedAt 会变。这种情况保留旧文件不动，
  // 免得 CI 每 6 小时留一条「只改了时间戳」的空提交。
  const strip = (s) => String(s).replace(/"generatedAt":"[^"]*"/, '');
  const nextJs = `window.EVXL_SNAPSHOT=${json};\n`;
  let prevJs = null;
  try { prevJs = fs.readFileSync(jsPath, 'utf8'); } catch (e) {}
  if (prevJs && strip(prevJs) === strip(nextJs)) {
    console.log('数据没有变化，保留原快照（不刷新 generatedAt）');
    return;
  }

  fs.writeFileSync(jsonPath, json);
  // .js 版本：file:// 下浏览器禁止 fetch 本地 JSON，但 <script> 可以加载
  fs.writeFileSync(jsPath, nextJs);
  const kb = (n) => (n / 1024).toFixed(0) + ' KB';
  console.log(`已写入 ${path.relative(ROOT, OUT_DIR)}/snapshot.json（${kb(json.length)}）与 snapshot.js`);
  console.log(`账号 ${outAccounts.length} 个 · benchmark ${benchmarks.length} 个 · 生成时间 ${snap.generatedAt}`);
}

main().catch((e) => { console.error('失败：' + (e && e.stack ? e.stack : e)); process.exit(1); });
