'use strict';
/* 浏览器端直接读 Kovaak 的 stats 文件夹。
 *
 * 为什么需要这个：桌面版由 Rust 主进程读盘，网页版（GitHub Pages）没有服务端，
 * 浏览器沙箱也不允许随意读路径。唯一合规的出口是 File System Access API ——
 * 用户点一次、明确授权某个目录，之后页面只能碰这一个目录，且全程只读。
 *
 * 数据不出机器：解析全在本地完成，不上传、不请求任何服务器。
 * 与 Rust / lib/local-stats.js 同一口径：按文件名时间倒序取最近 800 局，
 * 场景聚合 best / last / plays / avg10 / accuracy / ttk。
 *
 * 浏览器支持：Chrome / Edge / Safari 15.2+ 有 showDirectoryPicker；
 * Firefox 没有，走 <input webkitdirectory> 一次性导入（不能记住，每次要重选）。
 */
(function (global) {
  const DB = 'evxl-local-db';
  const STORE = 'kv';
  const HANDLE_KEY = 'stats-dir';
  const SCAN_LIMIT = 800;
  const MAX_FILE = 4 * 1024 * 1024;

  function hasFsApi() {
    return typeof global.showDirectoryPicker === 'function';
  }

  /* ── IndexedDB：只存一个目录句柄，下次打开不用重选 ───────────────── */
  function openDb() {
    return new Promise((res, rej) => {
      const r = global.indexedDB.open(DB, 1);
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE); };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }

  function idbGet(key) {
    return openDb().then((db) => new Promise((res, rej) => {
      const tx = db.transaction(STORE, 'readonly');
      const q = tx.objectStore(STORE).get(key);
      q.onsuccess = () => res(q.result || null);
      q.onerror = () => rej(q.error);
    }));
  }

  function idbSet(key, val) {
    return openDb().then((db) => new Promise((res, rej) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(val, key);
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    }));
  }

  /* ── 目录 ─────────────────────────────────────────────────────────── */

  async function pickDir() {
    const h = await global.showDirectoryPicker({ id: 'evxl-stats-csv', mode: 'read' });
    await idbSet(HANDLE_KEY, h).catch(() => {});
    return h;
  }

  /** 取上次授权的目录。granted=false 时还要用户在点击里再确认一次权限 */
  async function restoreDir() {
    let h = null;
    try { h = await idbGet(HANDLE_KEY); } catch (e) { return null; }
    if (!h) return null;
    try {
      const p = await h.queryPermission({ mode: 'read' });
      return { handle: h, granted: p === 'granted' };
    } catch (e) {
      return { handle: h, granted: false };
    }
  }

  /** 必须在用户手势里调用（浏览器规定），返回是否拿到权限 */
  async function requestPermission(handle) {
    try {
      const p = await handle.requestPermission({ mode: 'read' });
      return p === 'granted';
    } catch (e) {
      return false;
    }
  }

  function timeOf(name) {
    const m = /(\d{4})\.(\d{2})\.(\d{2})-(\d{2})\.(\d{2})\.(\d{2})/.exec(name);
    return m ? m[1] + '-' + m[2] + '-' + m[3] + 'T' + m[4] + ':' + m[5] + ':' + m[6] : '';
  }

  async function listDir(handle) {
    const out = [];
    for await (const [name, h] of handle.entries()) {
      if (!h || h.kind !== 'file') continue;
      if (!/\.csv$/i.test(name)) continue;
      out.push({ name, file: h });
    }
    out.sort((a, b) => (timeOf(b.name) || '').localeCompare(timeOf(a.name) || ''));
    return out;
  }

  /* ── 解析 ─────────────────────────────────────────────────────────── */

  function pick(txt, key) {
    const re = new RegExp('^' + key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ':,(.*)$', 'm');
    const m = re.exec(txt);
    return m ? m[1].trim() : null;
  }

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
      dpi: isFinite(dpi) ? dpi : null,
    };
  }

  async function readOne(entry) {
    let file;
    try { file = await entry.file.getFile(); } catch (e) { return null; }
    if (!file || file.size > MAX_FILE) return null;
    const buf = await file.arrayBuffer();
    let txt;
    try { txt = new TextDecoder('windows-1252').decode(buf); }
    catch (e) { txt = new TextDecoder('utf-8').decode(buf); }

    const scoreRaw = pick(txt, 'Score');
    if (scoreRaw == null) return null;
    const score = parseFloat(scoreRaw);
    if (!isFinite(score)) return null;
    const name = (pick(txt, 'Scenario') || entry.name.split(' - ').slice(0, -2).join(' - ') || '').trim();
    if (!name) return null;
    const hits = parseInt(pick(txt, 'Hit Count') || '0', 10) || 0;
    const miss = parseInt(pick(txt, 'Miss Count') || '0', 10) || 0;
    const ttk = parseFloat(pick(txt, 'Avg TTK') || '');
    const remain = parseFloat(pick(txt, 'Time Remaining') || '');
    return {
      id: entry.name.replace(/\s+Stats\.csv$/i, '').replace(/\.csv$/i, ''),
      name,
      hash: pick(txt, 'Hash') || '',
      score,
      at: timeOf(entry.name) || '',
      accuracy: hits + miss > 0 ? hits / (hits + miss) : null,
      ttk: isFinite(ttk) ? ttk : null,
      done: !isFinite(remain) || remain <= 0.05,
      sens: readSens(txt),
    };
  }

  function round(v, n) {
    const p = Math.pow(10, n);
    return Math.round(v * p) / p;
  }

  /** entries 已按时间倒序；与 Rust 的 merge 同口径（前 10 局算 avg10） */
  async function aggregate(entries, onProgress) {
    const total = entries.length;
    const limit = Math.min(total, SCAN_LIMIT);
    const byScene = new Map();
    const runs = [];
    let newest = '';
    /* 和 Rust 侧同口径：文件名尾部就是本地日期，按它数「今天打了几局」。
       readOne 的 at 是 ISO（2026-12-14T...），这里必须用横线日期，不能用点名。 */
    const d = new Date();
    const dayPrefix = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    for (let i = 0; i < limit; i++) {
      const r = await readOne(entries[i]);
      if (r) {
        if (!newest || r.at > newest) newest = r.at;
        const isToday = String(r.at || '').startsWith(dayPrefix);
        runs.push({
          id: r.id,
          scene: r.name,
          at: r.at,
          score: round(r.score, 3),
          accuracy: r.accuracy,
          ttk: r.ttk,
          done: r.done,
          today: isToday,
          sens: r.sens || null,
        });
        let s = byScene.get(r.name);
        if (!s) {
          s = { name: r.name, hash: r.hash, best: r.score, last: r.score, lastAt: r.at, plays: 0, today: 0, todayBest: 0, sens: r.sens || null, recent: [], accSum: 0, accN: 0, ttkSum: 0, ttkN: 0 };
          byScene.set(r.name, s);
        }
        s.plays++;
        if (isToday) {
          s.today++;
          if (r.score > s.todayBest) s.todayBest = r.score;
        }
        if (!s.sens && r.sens) s.sens = r.sens;
        if (r.score > s.best) s.best = r.score;
        if (!s.lastAt || r.at > s.lastAt) { s.lastAt = r.at; s.last = r.score; }
        if (r.accuracy != null) { s.accSum += r.accuracy; s.accN++; }
        if (r.ttk != null) { s.ttkSum += r.ttk; s.ttkN++; }
        if (s.recent.length < 10) s.recent.push(r.score);
      }
      if (i % 24 === 0) {
        if (onProgress) onProgress(i, limit);
        /* 让出主线程：读盘期间页面照样能滚、能点，不卡 */
        await new Promise((res) => setTimeout(res, 0));
      }
    }
    if (onProgress) onProgress(limit, limit);

    const scenes = [];
    for (const s of byScene.values()) {
      const sum = s.recent.reduce((a, b) => a + b, 0);
      scenes.push({
        name: s.name,
        hash: s.hash,
        best: round(s.best, 3),
        last: round(s.last, 3),
        lastAt: s.lastAt,
        plays: s.plays,
        today: s.today,
        todayBest: s.todayBest > 0 ? round(s.todayBest, 3) : null,
        sens: s.sens || null,
        avg10: round(sum / Math.max(1, s.recent.length), 3),
        accuracy: s.accN ? round(s.accSum / s.accN, 4) : null,
        ttk: s.ttkN ? round(s.ttkSum / s.ttkN, 4) : null,
      });
    }
    scenes.sort((a, b) => String(b.lastAt || '').localeCompare(String(a.lastAt || '')));
    runs.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));

    return {
      ok: true,
      dir: '',
      total,
      scanned: limit,
      scanLimit: SCAN_LIMIT,
      bestScope: total <= limit ? 'all' : 'recent',
      newest: newest,
      runs: runs.slice(0, 120),
      scenes,
    };
  }

  /* ── 对外 ─────────────────────────────────────────────────────────── */

  /** 从已授权的目录句柄扫描。onProgress(done, total) */
  async function scanHandle(handle, onProgress) {
    const entries = await listDir(handle);
    const out = await aggregate(entries, onProgress);
    out.dir = handle.name || '';
    return out;
  }

  /** 从 <input webkitdirectory> 的 FileList 扫描（Firefox 兜底，也是一次性导入） */
  async function scanFiles(fileList, onProgress) {
    const entries = [];
    for (const f of fileList) {
      if (!/\.csv$/i.test(f.name)) continue;
      entries.push({ name: f.name, file: { getFile: async () => f } });
    }
    entries.sort((a, b) => (timeOf(b.name) || '').localeCompare(timeOf(a.name) || ''));
    const out = await aggregate(entries, onProgress);
    out.dir = (fileList[0] && fileList[0].webkitRelativePath || '').split('/')[0] || '';
    return out;
  }

  global.EVXLLocalWeb = {
    hasFsApi,
    pickDir,
    restoreDir,
    requestPermission,
    scanHandle,
    scanFiles,
  };
})(window);
