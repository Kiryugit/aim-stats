#!/usr/bin/env node
/* EVXL 个人数据台 · 本地服务（零依赖）
 *   静态文件  ->  ./index.html, ./css, ./js, ./data
 *   /api/*    ->  代理到 https://api.evxl.app/*（绕开 CORS，file:// 打开也能用）
 *   /kvk/*    ->  代理到 https://kovaaks.com/webapp-backend/benchmarks/*（benchmark 分类数据）
 *   /history  ->  快照历史（GET 读取 / POST 追加 / DELETE 清空），存 data/history.json
 *   /__evxl_ping -> 前端探测用
 *
 * 用法：node server.js [--open] [--port=8787]
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const localStats = require('./lib/local-stats.js');

const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const HIST_FILE = path.join(DATA_DIR, 'history.json');
const UPSTREAM = 'https://api.evxl.app';
const UPSTREAM_KVK = 'https://kovaaks.com/webapp-backend/benchmarks';
const MAX_HISTORY = 400;

const args = process.argv.slice(2);
const flag = (name) => args.some((a) => a === '--' + name || a.startsWith('--' + name + '='));
const opt = (name, def) => {
  const hit = args.find((a) => a.startsWith('--' + name + '='));
  return hit ? hit.split('=').slice(1).join('=') : def;
};
const OPEN = flag('open');
let port = Number(opt('port', process.env.PORT || 8787));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8'
};

function cors(res) {
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-allow-methods', 'GET,POST,DELETE,OPTIONS');
  res.setHeader('access-control-allow-headers', 'content-type,accept,authorization');
}

function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  cors(res);
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(body);
}

function readHistory() {
  try {
    const raw = fs.readFileSync(HIST_FILE, 'utf8');
    const j = JSON.parse(raw);
    return Array.isArray(j) ? j : (Array.isArray(j.history) ? j.history : []);
  } catch (e) { return []; }
}

function writeHistory(list) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(HIST_FILE, JSON.stringify(list, null, 1), 'utf8');
}

function bodyOf(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => { chunks.push(c); if (chunks.reduce((s, b) => s + b.length, 0) > 4e6) reject(new Error('body too large')); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function proxy(req, res, url) {
  const target = UPSTREAM + url.pathname.replace(/^\/api/, '') + url.search;
  try {
    const chunks = [];
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      for await (const c of req) chunks.push(c);
    }
    const body = Buffer.concat(chunks);
    const headers = { accept: 'application/json', 'user-agent': 'evxl-dashboard-local' };
    if (body.length) headers['content-type'] = req.headers['content-type'] || 'application/json';
    const upstream = await fetch(target, {
      method: req.method,
      headers,
      body: body.length ? body : undefined,
      cache: 'no-store'
    });
    const buf = Buffer.from(await upstream.arrayBuffer());
    cors(res);
    res.writeHead(upstream.status, {
      'content-type': upstream.headers.get('content-type') || 'application/json; charset=utf-8',
      'cache-control': 'no-store'
    });
    res.end(buf);
  } catch (e) {
    sendJson(res, 502, { error: 'upstream failed', detail: String(e && e.message ? e.message : e) });
  }
}

/** KovaaK's 官方接口代理（benchmark 分类 / 档位线 / 每场景成绩 / 单场景榜单） */
async function proxyKvk(req, res, url) {
  const rest = url.pathname.replace(/^\/kvk/, '');
  const pass = (upstream) => {
    const buf = Buffer.from(upstream.body);
    cors(res);
    res.writeHead(upstream.status, {
      'content-type': upstream.headers.get('content-type') || 'application/json; charset=utf-8',
      'cache-control': 'no-store'
    });
    res.end(buf);
  };
  try {
    /* 单场景全球榜：?leaderboardId=2&page=0&max=50 */
    if (/^\/leaderboard\/scores\/global$/.test(rest)) {
      const lid = url.searchParams.get('leaderboardId');
      const page = url.searchParams.get('page') || '0';
      const max = url.searchParams.get('max') || '50';
      if (!/^\d{1,9}$/.test(lid || '') || !/^\d{1,4}$/.test(page) || !/^\d{1,3}$/.test(max)) { sendJson(res, 400, { error: 'bad params' }); return; }
      const r = await fetch(`https://kovaaks.com/webapp-backend/leaderboard/scores/global?leaderboardId=${lid}&page=${page}&max=${Math.min(100, Number(max))}`, {
        headers: { accept: 'application/json', 'user-agent': 'evxl-dashboard-local' },
        cache: 'no-store'
      });
      pass({ status: r.status, headers: r.headers, body: Buffer.from(await r.arrayBuffer()) });
      return;
    }
    if (!/^\/player-progress-rank-benchmark$/.test(rest)) { sendJson(res, 404, { error: 'not found', path: rest }); return; }
    const bid = url.searchParams.get('benchmarkId');
    const sid = url.searchParams.get('steamId');
    if (!/^\d{1,9}$/.test(bid || '') || !/^\d{17}$/.test(sid || '')) { sendJson(res, 400, { error: 'bad params' }); return; }
    const target = `${UPSTREAM_KVK}/player-progress-rank-benchmark?benchmarkId=${bid}&steamId=${sid}&page=0&max=100`;
    const upstream = await fetch(target, {
      headers: { accept: 'application/json', 'user-agent': 'evxl-dashboard-local' },
      cache: 'no-store'
    });
    pass({ status: upstream.status, headers: upstream.headers, body: Buffer.from(await upstream.arrayBuffer()) });
  } catch (e) {
    sendJson(res, 502, { error: 'kovaaks upstream failed', detail: String(e && e.message ? e.message : e) });
  }
}

/** Steam 自定义链接 → SteamID64（本地调试用；线上走 Worker 的 /steam/id/） */
async function proxySteam(req, res, url) {
  const vanity = decodeURIComponent(url.pathname.replace(/^\/api\/steam\/id\//, '')).trim();
  if (!/^[A-Za-z0-9_.-]{1,64}$/.test(vanity)) { sendJson(res, 400, { error: 'bad vanity' }); return; }
  try {
    const upstream = await fetch('https://steamcommunity.com/id/' + encodeURIComponent(vanity) + '/?xml=1', {
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; evxl-dashboard-local)' },
      cache: 'no-store'
    });
    const text = await upstream.text();
    const m = text.match(/<steamID64>\s*(\d{17})\s*<\/steamID64>/) || text.match(/<steamID>\s*(\d{17})\s*<\/steamID>/);
    if (!m) { sendJson(res, 404, { error: 'not found', vanity }); return; }
    sendJson(res, 200, { steamid: m[1] });
  } catch (e) {
    sendJson(res, 502, { error: 'steam upstream failed', detail: String(e && e.message ? e.message : e) });
  }
}

/** Steam 头像：/api/avatar/<17 位 ID>
    做法和 Worker 一样：先抓资料 XML 拿 avatarFull，再把图整条转回来。
    本机直连 steamcommunity 常常连不上（SNI 被掐）。拿不到时不再回 502 ——
    返回 200 + 1×1 透明 PNG，前端按「图宽 ≤1px」识别失败、保留字母缩写，
    控制台不再刷 Bad Gateway 报错。 */
const EMPTY_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
async function proxyAvatar(req, res, url) {
  const id = decodeURIComponent(url.pathname.replace(/^\/api\/avatar\//, '')).replace(/\/+$/, '').trim();
  if (!/^\d{17}$/.test(id)) { sendJson(res, 400, { error: 'bad id' }); return; }
  const quiet = () => {
    cors(res);
    res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store' });
    res.end(EMPTY_PNG);
  };
  try {
    const xml = await fetch('https://steamcommunity.com/profiles/' + id + '/?xml=1', {
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; evxl-dashboard-local)' },
      signal: AbortSignal.timeout(8000)
    });
    if (!xml.ok) { quiet(); return; }
    const text = await xml.text();
    const m = text.match(/<avatarFull><!\[CDATA\[([^\]]+)\]\]><\/avatarFull>/) ||
              text.match(/<avatarMedium><!\[CDATA\[([^\]]+)\]\]><\/avatarMedium>/);
    if (!m) { quiet(); return; }
    const img = await fetch(m[1], {
      headers: { 'user-agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(8000)
    });
    if (!img.ok) { quiet(); return; }
    const buf = Buffer.from(await img.arrayBuffer());
    cors(res);
    res.writeHead(200, {
      'content-type': img.headers.get('content-type') || 'image/jpeg',
      'cache-control': 'public, max-age=86400'
    });
    res.end(buf);
  } catch (e) {
    quiet();
  }
}

function histKey(snap) {
  // 历史去重键：账号 + 日期。前端会带 day，老记录退化成 t 的前 10 位。
  return String(snap.playerId || '') + '|' + (snap.day || String(snap.t || '').slice(0, 10));
}

function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/' || rel === '') rel = '/index.html';
  const file = path.normalize(path.join(ROOT, rel));
  if (!file.startsWith(ROOT)) { sendJson(res, 403, { error: 'forbidden' }); return; }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { sendJson(res, 404, { error: 'not found', path: rel }); return; }
    cors(res);
    res.writeHead(200, {
      'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'cache-control': 'no-cache'
    });
    fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (req.method === 'OPTIONS') { cors(res); res.writeHead(204); res.end(); return; }

  if (url.pathname === '/__evxl_ping') { sendJson(res, 200, { ok: true, mode: 'proxy', upstream: UPSTREAM }); return; }

  /* 本地 Kovaak 成绩：读 <Steam 库>\...\FPSAimTrainer\stats\*.csv
     只读最近 N 局，纯 GET，不写任何文件。 */
  if (url.pathname === '/local/stats') {
    const j = localStats.scan({ limit: url.searchParams.get('limit') });
    sendJson(res, j.ok ? 200 : 404, j);
    return;
  }

  if (url.pathname === '/history') {
    if (req.method === 'GET') { sendJson(res, 200, { history: readHistory() }); return; }
    if (req.method === 'DELETE') { writeHistory([]); sendJson(res, 200, { ok: true, history: [] }); return; }
    if (req.method === 'POST') {
      try {
        const snap = JSON.parse(await bodyOf(req));
        if (!snap || !snap.t || !snap.ratings) { sendJson(res, 400, { error: 'bad snapshot' }); return; }
        const list = readHistory().filter((h) => histKey(h) !== histKey(snap));
        list.push(snap);
        list.sort((a, b) => new Date(a.t).getTime() - new Date(b.t).getTime());
        writeHistory(list.slice(-MAX_HISTORY));
        sendJson(res, 200, { ok: true, count: list.length });
      } catch (e) { sendJson(res, 400, { error: String(e && e.message ? e.message : e) }); }
      return;
    }
    sendJson(res, 405, { error: 'method not allowed' });
    return;
  }

  if (url.pathname.startsWith('/api/avatar/')) { await proxyAvatar(req, res, url); return; }
  if (url.pathname.startsWith('/api/steam/id/')) { await proxySteam(req, res, url); return; }
  if (url.pathname.startsWith('/api/')) { await proxy(req, res, url); return; }
  if (url.pathname.startsWith('/kvk/')) { await proxyKvk(req, res, url); return; }

  if (req.method !== 'GET' && req.method !== 'HEAD') { sendJson(res, 405, { error: 'method not allowed' }); return; }
  serveStatic(req, res, url);
});

function openBrowser(url) {
  const cmd = process.platform === 'win32' ? `cmd /c start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
  exec(cmd, () => {});
}

let tries = 0;
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE' && tries < 12) {
    tries += 1;
    port += 1;
    console.log(`端口被占用，改用 ${port} …`);
    server.listen(port, '127.0.0.1');
    return;
  }
  console.error('启动失败：', e.message);
  process.exit(1);
});

server.on('listening', () => {
  const url = `http://localhost:${port}/`;
  console.log('');
  console.log('  EVXL 个人数据台 已启动');
  console.log('  ────────────────────────────────');
  console.log('  打开：  ' + url);
  console.log('  代理：  /api/*  →  ' + UPSTREAM);
  console.log('  代理：  /kvk/*  →  ' + UPSTREAM_KVK);
  console.log('  历史：  ' + HIST_FILE);
  console.log('  关闭：  Ctrl + C');
  console.log('');
  if (OPEN) openBrowser(url);
});

server.listen(port, '127.0.0.1');
