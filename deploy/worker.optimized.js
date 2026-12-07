/**
 * evxl-proxy · 优化版（审查后重写，未部署）
 * 对照 deploy/cloudflare-worker.js 的 P0/P1/P2 修复，见 worker-audit.md。
 *
 * 部署：wrangler.toml 见 worker-audit.md 附录；`wrangler deploy` 前先在 dashboard
 * 配 Rate Limiting rule（本文件内置限流仅为 best-effort 兜底）。
 *
 * 环境变量（wrangler vars / secrets，均有默认值，可不配）：
 *   UPSTREAM_RATINGS / UPSTREAM_KVK / UPSTREAM_STEAM  上游基址
 *   SITE / COVER                                      分享落地页与 og 封面
 *   ALLOWED_ORIGINS                                   逗号分隔 CORS 白名单（含开发 localhost）
 *   RATE_LIMIT_PER_MIN                                每 IP 每分钟代理请求上限（默认 60）
 *   UPSTREAM_TIMEOUT_MS                               上游超时（默认 8000）
 */

const DEFAULTS = {
  UPSTREAM_RATINGS: 'https://api.evxl.app',
  UPSTREAM_KVK: 'https://kovaaks.com/webapp-backend/benchmarks',
  UPSTREAM_STEAM: 'https://steamcommunity.com/id',
  SITE: 'https://kiryugit.github.io/aim-stats/',
  COVER: 'https://kiryugit.github.io/aim-stats/assets/og-cover.jpg',
  ALLOWED_ORIGINS: 'https://kiryugit.github.io,http://localhost:8953,http://127.0.0.1:8953',
  RATE_LIMIT_PER_MIN: '60',
  UPSTREAM_TIMEOUT_MS: '8000'
};
const cfg = (env, k) => (env && env[k]) || DEFAULTS[k];

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = (v) => (v >= 10 ? v.toFixed(1) : v.toFixed(2));
const commafy = (n) => (typeof n === 'number' ? n.toLocaleString('en-US') : String(n == null ? '—' : n));

/** CORS：只回白名单内的 Origin，绝不回 *；带 Vary: Origin 供缓存区分。 */
function corsHeaders(env, request) {
  const origin = request.headers.get('origin') || '';
  const allow = cfg(env, 'ALLOWED_ORIGINS').split(',').map((s) => s.trim()).filter(Boolean);
  const h = {
    'access-control-allow-methods': 'GET,HEAD,OPTIONS',
    'access-control-allow-headers': 'content-type,accept',
    'access-control-max-age': '86400',
    vary: 'Origin'
  };
  if (allow.includes(origin)) h['access-control-allow-origin'] = origin;
  return h;
}
const json = (obj, status, headers) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json', ...headers } });

/** 上游 fetch 带上限超时；超时/网络错抛错由调用方兜底。 */
async function upFetch(env, url, init) {
  const ms = parseInt(cfg(env, 'UPSTREAM_TIMEOUT_MS'), 10) || 8000;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctl.signal });
  } finally { clearTimeout(t); }
}

/** best-effort 每 IP 限流（cache 计数，单 colo 近似）；权威限流靠 CF Rate Limiting rule。 */
async function rateLimited(env, request) {
  const max = parseInt(cfg(env, 'RATE_LIMIT_PER_MIN'), 10) || 60;
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  const window = Math.floor(Date.now() / 60000);
  const key = new Request(`https://rl.internal/${ip}/${window}`);
  const cache = caches.default;
  let n = 0;
  const hit = await cache.match(key);
  if (hit) n = parseInt(await hit.text(), 10) || 0;
  if (n >= max) return true;
  await cache.put(key, new Response(String(n + 1), { headers: { 'cache-control': 'public, max-age=60' } }));
  return false;
}

/** 边缘缓存 + stale 兜底：只缓存 2xx；上游失败回 stale 并标 x-cache。 */
async function cachedProxy(env, request, target, ttl) {
  const cache = caches.default;
  const freshKey = new Request(request.url);
  const staleKey = new Request(request.url + '~stale');
  const fresh = await cache.match(freshKey);
  if (fresh) return fresh;
  let upstream;
  try { upstream = await upFetch(env, target, { headers: { accept: 'application/json' } }); }
  catch (e) { upstream = null; }
  if (upstream && upstream.ok) {
    const body = await upstream.arrayBuffer();
    const ct = upstream.headers.get('content-type') || 'application/json';
    const mk = (maxAge) => new Response(body, { status: 200, headers: { 'content-type': ct, 'cache-control': `public, max-age=${maxAge}`, ...corsHeaders(env, request) } });
    await cache.put(freshKey, mk(ttl));
    await cache.put(staleKey, mk(3600));
    return mk(ttl);
  }
  const stale = await cache.match(staleKey);
  if (stale) { const h = new Headers(stale.headers); h.set('x-cache', 'stale'); return new Response(stale.body, { status: 200, headers: h }); }
  const status = upstream ? upstream.status : 504;
  return json({ error: status === 504 ? 'upstream timeout' : 'upstream error' }, status >= 400 && status < 600 ? status : 502, corsHeaders(env, request));
}

async function resolveVanity(env, request, vanity) {
  const H = corsHeaders(env, request);
  let xml;
  try { xml = await upFetch(env, `${cfg(env, 'UPSTREAM_STEAM')}/${encodeURIComponent(vanity)}/?xml=1`, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; evxl-dashboard)' } }); }
  catch (e) { return json({ error: 'upstream timeout' }, 504, H); }
  if (!xml.ok) return json({ error: 'not found' }, 404, H);
  const text = await xml.text();
  const m = text.match(/<steamID64>\s*(\d{17})\s*<\/steamID64>/) || text.match(/<steamID>\s*(\d{17})\s*<\/steamID>/);
  if (!m) return json({ error: 'not found' }, 404, H);
  return json({ steamid: m[1] }, 200, { ...H, 'cache-control': 'public, max-age=86400' });
}

async function steamAvatar(env, request, id) {
  const H = corsHeaders(env, request);
  let xml;
  try { xml = await upFetch(env, `https://steamcommunity.com/profiles/${id}/?xml=1`, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; evxl-dashboard)' } }); }
  catch (e) { return new Response('', { status: 504, headers: H }); }
  if (!xml.ok) return new Response('', { status: 502, headers: H });
  const text = await xml.text();
  const m = text.match(/<avatarFull><!\[CDATA\[([^\]]+)\]\]><\/avatarFull>/) || text.match(/<avatarMedium><!\[CDATA\[([^\]]+)\]\]><\/avatarMedium>/);
  if (!m) return new Response('', { status: 404, headers: { ...H, 'cache-control': 'public, max-age=600' } });
  let img;
  try { img = await upFetch(env, m[1], { headers: { 'user-agent': 'Mozilla/5.0' } }); }
  catch (e) { return new Response('', { status: 504, headers: H }); }
  const ct = img.headers.get('content-type') || '';
  if (!img.ok || !/^image\//.test(ct)) return new Response('', { status: 502, headers: H });
  return new Response(img.body, { status: 200, headers: { ...H, 'content-type': ct, 'cache-control': 'public, max-age=86400', 'x-content-type-options': 'nosniff' } });
}

/** 分享落地页 /u/<名字>：修复原版 display TDZ；只查单人、不做批量。 */
async function profilePage(env, request, raw) {
  const H = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=600' };
  const page = (title, desc, body, status) => new Response(
    `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><meta name="theme-color" content="#05090f">` +
    `<meta property="og:type" content="profile"><meta property="og:site_name" content="KiryuZ · 实力数据台">` +
    `<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">` +
    `<meta property="og:image" content="${cfg(env, 'COVER')}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:locale" content="zh_CN">` +
    `<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(desc)}"><meta name="twitter:image" content="${cfg(env, 'COVER')}">` +
    `<style>*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#05090f;color:#dfeaf2;font:14px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace;background-image:linear-gradient(rgba(159,220,255,.055) 1px,transparent 1px),linear-gradient(90deg,rgba(159,220,255,.055) 1px,transparent 1px);background-size:48px 48px}.card{width:min(460px,92vw);border:1px solid rgba(159,220,255,.16);border-radius:4px;padding:26px 24px;background:linear-gradient(180deg,rgba(11,20,30,.94),rgba(7,13,20,.94))}.k{font-size:10px;letter-spacing:.22em;color:#5d7d92;text-transform:uppercase}h1{margin:10px 0 2px;font-size:26px;letter-spacing:.02em;color:#e8f4fb}.sub{color:#6d8ea4;font-size:12px;margin-bottom:18px}.grid{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin:18px 0 22px}.cell{border-top:1px solid rgba(159,220,255,.14);padding-top:8px}.v{font-size:20px;color:#9fdcff;letter-spacing:.02em}.t{font-size:10px;color:#5d7d92;letter-spacing:.12em}a.go{display:block;text-align:center;text-decoration:none;padding:12px;border-radius:4px;background:#9fdcff;color:#04121a;font-weight:600;letter-spacing:.04em}.foot{margin-top:14px;font-size:10.5px;color:#4f6b7d;text-align:center}</style></head><body><div class="card">${body}</div></body></html>`,
    { status: status || 200, headers: H });

  let id = /^\d{17}$/.test(raw) ? raw : null;
  let name = raw;
  if (!id) {
    try {
      const s = await upFetch(env, `${cfg(env, 'UPSTREAM_RATINGS')}/player-search?q=${encodeURIComponent(raw)}&limit=1`, { headers: { accept: 'application/json' } });
      if (s.ok) {
        const j = await s.json();
        const list = j.data || j.players || (Array.isArray(j) ? j : []);
        const hit = list.find((x) => x && /^\d{17}$/.test(String(x.steamId || '')));
        if (hit) { id = String(hit.steamId); name = hit.displayName || hit.webappUsername || hit.steamAccountName || raw; }
      }
    } catch (e) {}
  }
  const SITE = cfg(env, 'SITE');
  if (!id) return page(`没找到「${raw}」· 实力数据台`, 'evxl 榜单里没有这个名字。', `<p class="k">EVXL · KOVAAK'S</p><h1>没找到「${esc(raw)}」</h1><p class="sub">evxl 榜单里没有这个名字</p><a class="go" href="${SITE}">回数据台搜一下</a>`, 404);

  let p = null;
  try { const r = await upFetch(env, `${cfg(env, 'UPSTREAM_RATINGS')}/ratings/kovaaks/player?playerId=${id}`, { headers: { accept: 'application/json' } }); if (r.ok) p = await r.json(); } catch (e) {}
  const display = (p && p.name) || name;   // 先定义再用，修复 TDZ
  if (!p) return page(`${display} · 实力数据台`, '这个号还没被 evxl 评级，或数据暂时取不到。', `<p class="k">EVXL · KOVAAK'S</p><h1>${esc(display)}</h1><p class="sub">这个号还没评级，或数据暂时取不到</p><a class="go" href="${SITE}">去数据台看看</a>`);

  const R = p.ratings || {};
  const skill = R.skill || {}, career = R.career || {}, cons = R.consistency || {}, vers = R.versatility || {};
  const topOf = (o) => { if (!o.rank || !o.population) return '—'; const v = (o.rank / o.population) * 100; return (v < 0.01 ? '0.01' : pct(v)) + '%'; };
  const title = `${display} · 峰值 ${commafy(Math.round(skill.value || 0))} · Top ${topOf(skill)}`;
  const desc = `经验 #${commafy(career.rank)} · 平均 ${cons.value != null ? cons.value.toFixed(2) : '—'} · 全面性 ${vers.value != null ? vers.value.toFixed(3) : '—'} ｜ ${p.scenarios || '—'} 个场景`;
  const body = `<p class="k">EVXL · KOVAAK'S · PLAYER RATINGS</p><h1>${esc(display)}</h1>` +
    `<p class="sub">${esc(String(p.country || '').toUpperCase())} · ${commafy(p.scenarios)} 个场景 · ${commafy(skill.population)} 人里的 #${commafy(skill.rank)}</p>` +
    `<div class="grid"><div class="cell"><div class="t">峰值实力</div><div class="v">${commafy(Math.round(skill.value || 0))}</div></div>` +
    `<div class="cell"><div class="t">最佳 TOP%</div><div class="v">${topOf(skill)}</div></div>` +
    `<div class="cell"><div class="t">经验总量</div><div class="v">#${commafy(career.rank)}</div></div>` +
    `<div class="cell"><div class="t">平均表现</div><div class="v">${cons.value != null ? cons.value.toFixed(2) : '—'}</div></div></div>` +
    `<a class="go" href="${SITE}">打开完整数据台 →</a><p class="foot">非官方第三方看板 · 数据来源 beta.evxl.app</p>`;
  return page(title, desc, body);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const H = corsHeaders(env, request);
    const path = url.pathname;

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: H });
    if (request.method !== 'GET' && request.method !== 'HEAD') return json({ error: 'method not allowed' }, 405, H);

    // 限流兜底（权威靠 CF Rate Limiting rule）
    if (await rateLimited(env, request)) return json({ error: 'rate limited' }, 429, { ...H, 'retry-after': '60' });

    // 路径白名单 + 参数校验
    if (path.startsWith('/steam/id/')) {
      let vanity; try { vanity = decodeURIComponent(path.slice('/steam/id/'.length)).trim(); } catch (e) { return json({ error: 'bad vanity' }, 400, H); }
      if (!/^[A-Za-z0-9_.-]{1,64}$/.test(vanity)) return json({ error: 'bad vanity' }, 400, H);
      return resolveVanity(env, request, vanity);
    }
    if (path.startsWith('/avatar/')) {
      let id; try { id = decodeURIComponent(path.slice('/avatar/'.length)).replace(/\/+$/, '').trim(); } catch (e) { return json({ error: 'bad id' }, 400, H); }
      if (!/^\d{17}$/.test(id)) return json({ error: 'bad id' }, 400, H);
      return steamAvatar(env, request, id);
    }
    if (path.startsWith('/u/')) {
      let raw; try { raw = decodeURIComponent(path.slice(3)).replace(/\/+$/, '').trim(); } catch (e) { return json({ error: 'bad name' }, 400, H); }
      if (!raw) return Response.redirect(cfg(env, 'SITE'), 302);
      return profilePage(env, request, raw);
    }
    if (path === '/player-search') {
      const q = (url.searchParams.get('q') || '').slice(0, 64);
      if (!q) return json({ error: 'Bad Request' }, 400, H);
      const limit = Math.min(Math.max(parseInt(url.searchParams.get('limit') || '20', 10) || 20, 1), 50);
      return cachedProxy(env, request, `${cfg(env, 'UPSTREAM_RATINGS')}/player-search?q=${encodeURIComponent(q)}&limit=${limit}`, 60);
    }
    if (path.startsWith('/ratings/')) {
      // 只放行单人评分端点（含 results），playerId 必须 17 位；不做批量/榜单代理
      if (!/^\/ratings\/kovaaks\/player(\/results)?$/.test(path)) return json({ error: 'Not Found' }, 404, H);
      const pid = url.searchParams.get('playerId') || '';
      if (!/^\d{17}$/.test(pid)) return json({ error: 'Bad Request' }, 400, H);
      return cachedProxy(env, request, `${cfg(env, 'UPSTREAM_RATINGS')}${path}?playerId=${pid}`, 300);
    }
    if (path.startsWith('/kvk/')) {
      const sub = path.slice('/kvk'.length);
      if (sub.includes('..') || sub.length > 200) return json({ error: 'Not Found' }, 404, H);
      return cachedProxy(env, request, `${cfg(env, 'UPSTREAM_KVK')}${sub}${url.search}`, 600);
    }
    return json({ error: 'Not Found' }, 404, H);
  }
};