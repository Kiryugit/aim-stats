'use strict';
/* 本地 Kovaak 成绩读取（零依赖）
 *
 * 数据源：<Steam 库>\steamapps\common\FPSAimTrainer\FPSAimTrainer\stats\*.csv
 *   每局一个文件，文件名 <场景> - <模式> - YYYY.MM.DD-HH.mm.ss Stats.csv
 *   内容分三段：逐击杀明细 / 汇总段（Score、Scenario、Hash…）/ 设备段
 *
 * 只读最近 N 个文件，按 mtime 排序；更早的历史由 TopScores.sav 兜底（P1 再接）。
 * 没有任何写入，改不到玩家的游戏目录。
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const STATS_TAIL = path.join('steamapps', 'common', 'FPSAimTrainer', 'FPSAimTrainer', 'stats');
const SCAN_LIMIT = 800;          // 最多解析多少个最新文件
const CACHE_TTL = 15000;         // 同一次会话内 15 秒内不重复扫

let cache = { at: 0, dir: null, sig: '', data: null };

/** 从注册表拿 Steam 根目录；失败返回 null */
function steamRootFromRegistry() {
  try {
    const out = execFileSync('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], {
      encoding: 'utf8', timeout: 4000, windowsHide: true
    });
    const m = out.match(/SteamPath\s+REG_SZ\s+(.+)/i);
    return m ? m[1].trim().replace(/\//g, '\\') : null;
  } catch (e) { return null; }
}

/** 读 libraryfolders.vdf，拿到所有 Steam 库路径 */
function steamLibraries(root) {
  const libs = [];
  if (root) libs.push(root);
  const vdf = root && path.join(root, 'steamapps', 'libraryfolders.vdf');
  if (vdf && fs.existsSync(vdf)) {
    try {
      const txt = fs.readFileSync(vdf, 'utf8');
      const re = /"path"\s+"([^"]+)"/g;
      let m;
      while ((m = re.exec(txt))) libs.push(m[1].replace(/\\\\/g, '\\'));
    } catch (e) { /* 忽略，退回注册表根 */ }
  }
  return [...new Set(libs)];
}

/** 猜 stats 目录：环境变量 > 配置文件 > 注册表 + 全部 Steam 库 */
function findStatsDir() {
  if (process.env.EVXL_STATS_DIR && fs.existsSync(process.env.EVXL_STATS_DIR)) return process.env.EVXL_STATS_DIR;
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'local-stats.json'), 'utf8'));
    if (cfg && cfg.statsPath && fs.existsSync(cfg.statsPath)) return cfg.statsPath;
  } catch (e) { /* 没配过 */ }
  for (const lib of steamLibraries(steamRootFromRegistry())) {
    const dir = path.join(lib, STATS_TAIL);
    try {
      if (fs.existsSync(dir) && fs.readdirSync(dir).some((f) => f.endsWith('.csv'))) return dir;
    } catch (e) { /* 无权限或不存在 */ }
  }
  return null;
}

/** 从文件名解析结束时间：2026.12.09-18.39.58 */
function timeFromName(name) {
  const m = name.match(/(\d{4})\.(\d{2})\.(\d{2})-(\d{2})\.(\d{2})\.(\d{2})/);
  if (!m) return null;
  return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`;
}

/** 从汇总段取 Key:,Value */
function pick(txt, key) {
  const m = txt.match(new RegExp('^' + key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ':,(.*)$', 'm'));
  return m ? m[1].trim() : null;
}

/** 解析单个 CSV；不再是完整一局就返回 null 以外的对象（带 done 标记） */
function readSens(txt) {
  const scale = pick(txt, 'Sens Scale') || pick(txt, 'Sensitivity Scale') || '';
  const raw = pick(txt, 'Sensitivity') || pick(txt, 'Sens') || pick(txt, 'Mouse Sensitivity') || '';
  const h = parseFloat(raw);
  const dpi = parseFloat(pick(txt, 'DPI') || pick(txt, 'Mouse DPI') || '');
  if (!isFinite(h) && !isFinite(dpi)) return null;
  return {
    scale: String(scale || ''),
    h: isFinite(h) ? h : null,
    v: isFinite(h) ? h : null,
    dpi: isFinite(dpi) ? dpi : null
  };
}

function parseOne(file, dir) {
  const full = path.join(dir, file);
  let txt;
  try { txt = fs.readFileSync(full, 'latin1'); } catch (e) { return null; }
  // 汇总段在文件末尾；没有 Score 就不是有效局
  const scoreRaw = pick(txt, 'Score');
  if (scoreRaw == null) return null;
  const score = parseFloat(scoreRaw);
  if (!isFinite(score)) return null;
  const name = pick(txt, 'Scenario') || file.split(' - ').slice(0, -2).join(' - ');
  if (!name) return null;
  const kills = parseInt(pick(txt, 'Kills') || '0', 10) || 0;
  const hits = parseInt(pick(txt, 'Hit Count') || '0', 10) || 0;
  const miss = parseInt(pick(txt, 'Miss Count') || '0', 10) || 0;
  const ttk = parseFloat(pick(txt, 'Avg TTK') || '');
  const remain = parseFloat(pick(txt, 'Time Remaining') || '0');
  const st = fs.statSync(full);
  return {
    id: file.replace(/\s+Stats\.csv$/i, '').replace(/\.csv$/i, ''),
    name: name.trim(),
    hash: pick(txt, 'Hash'),
    score,
    kills,
    accuracy: hits + miss > 0 ? hits / (hits + miss) : null,
    ttk: isFinite(ttk) ? ttk : null,
    done: !isFinite(remain) || remain <= 0.05,   // Time Remaining 还有剩 = 中途退
    at: timeFromName(file) || new Date(st.mtimeMs).toISOString().slice(0, 19),
    sens: readSens(txt),
    mtime: st.mtimeMs
  };
}

/** 扫描并聚合 */
function scan(opts) {
  const dir = (opts && opts.dir) || findStatsDir();
  if (!dir) return { ok: false, error: 'no-stats-dir', hint: '没找到 Kovaak 的 stats 目录，可在 data/local-stats.json 里写 {"statsPath": "..."}' };
  const limit = Math.max(50, Math.min(3000, Number(opts && opts.limit) || SCAN_LIMIT));

  let files;
  try { files = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.csv')); }
  catch (e) { return { ok: false, error: 'read-failed', dir, message: String(e.message || e) }; }

  // 目录签名：文件数 + 最大 mtime。没变就直接用缓存
  const stamped = files.map((f) => {
    try { return { f, m: fs.statSync(path.join(dir, f)).mtimeMs }; } catch (e) { return null; }
  }).filter(Boolean);
  stamped.sort((a, b) => b.m - a.m);
  const sig = files.length + '|' + (stamped[0] ? stamped[0].m : 0);
  if (cache.data && cache.dir === dir && cache.sig === sig && Date.now() - cache.at < CACHE_TTL) return cache.data;

  const recent = stamped.slice(0, limit);
  const byScene = new Map();
  const runs = [];
  const d = new Date();
  const dayPrefix = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  for (const it of recent) {
    const r = parseOne(it.f, dir);
    if (!r) continue;
    const isToday = String(r.at || '').startsWith(dayPrefix);
    runs.push({
      id: r.id, scene: r.name, at: r.at, score: +r.score.toFixed(3),
      accuracy: r.accuracy, ttk: r.ttk, done: r.done, today: isToday, sens: r.sens
    });
    let s = byScene.get(r.name);
    if (!s) {
      s = { name: r.name, hash: r.hash, best: r.score, last: r.score, lastAt: r.at, plays: 0, today: 0, todayBest: 0, sens: r.sens || null, accSum: 0, accN: 0, ttkSum: 0, ttkN: 0, recent: [] };
      byScene.set(r.name, s);
    }
    s.plays++;
    if (isToday) {
      s.today++;
      if (r.score > s.todayBest) s.todayBest = r.score;
    }
    if (!s.sens && r.sens) s.sens = r.sens;
    if (r.score > s.best) s.best = r.score;
    if (r.at > s.lastAt) { s.lastAt = r.at; s.last = r.score; }
    if (r.done) { if (r.accuracy != null) { s.accSum += r.accuracy; s.accN++; } if (r.ttk != null) { s.ttkSum += r.ttk; s.ttkN++; } }
    s.recent.push(r.score);
  }

  const scenes = [];
  for (const s of byScene.values()) {
    const arr = s.recent.slice(0, 10);
    scenes.push({
      name: s.name,
      hash: s.hash,
      best: +s.best.toFixed(3),
      last: +s.last.toFixed(3),
      lastAt: s.lastAt,
      plays: s.plays,
      today: s.today,
      todayBest: s.todayBest > 0 ? +s.todayBest.toFixed(3) : null,
      sens: s.sens || null,
      avg10: +(arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(3),
      accuracy: s.accN ? +(s.accSum / s.accN).toFixed(4) : null,
      ttk: s.ttkN ? +(s.ttkSum / s.ttkN).toFixed(4) : null
    });
  }
  scenes.sort((a, b) => (b.lastAt || '').localeCompare(a.lastAt || ''));
  runs.sort((a, b) => (b.at || '').localeCompare(a.at || ''));

  const data = {
    ok: true,
    dir,
    total: files.length,
    scanned: recent.length,
    scanLimit: limit,
    bestScope: files.length <= recent.length ? 'all' : 'recent',
    updatedAt: new Date().toISOString(),
    newest: runs[0] ? runs[0].at : null,
    runs: runs.slice(0, 120),
    scenes
  };
  cache = { at: Date.now(), dir, sig, data };
  return data;
}

module.exports = { scan, findStatsDir };
