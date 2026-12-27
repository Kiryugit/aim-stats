/**
 * 可选：给 GitHub Pages 用的实时代理（Cloudflare Worker，免费）。
 *
 * 为什么需要：evxl 的 API 只放行 localhost 和 evxl.app 两种来源，
 * 放在 github.io 上会被 CORS 挡住；KovaaK 的 benchmark 接口则只允许 kovaaks.com 自己调用。
 * 部署这个 Worker 之后，在数据台「设置 → 自定义代理」里填上它的地址，
 * 评分数据与 benchmark 档位都能实时查（不只是快照里那几个账号）。
 *
 * 部署步骤（2 分钟）：
 *   1. 打开 https://dash.cloudflare.com → Workers & Pages → Create Worker
 *   2. 把本文件内容粘贴进去 → Deploy
 *   3. 复制 Worker 网址（形如 https://xxx.workers.dev），填到数据台的「自定义代理」里
 *
 * 路由约定（与 server.js 保持一致）：
 *   <worker>/ratings/*  -> https://api.evxl.app/ratings/*
 *   <worker>/player-search?q=<名字>&limit=N  -> https://api.evxl.app/player-search（按昵称搜人）
 *   <worker>/u/<名字>   -> 生成一张带 og 预览的分享落地页（Discord / 推特抓的就是它）
 *   <worker>/kvk/*      -> https://kovaaks.com/webapp-backend/benchmarks/*
 *   <worker>/steam/id/<自定义链接>  -> 去 steamcommunity 的 XML 资料页里取 steamID64，返回 {"steamid":"7656…"}
 *   <worker>/avatar/<17 位 ID>     -> 取 Steam 头像原图（XML 里的 avatarFull）并整条转回来，给账号列表用
 */
const UPSTREAM_RATINGS = 'https://api.evxl.app';
const UPSTREAM_KVK = 'https://kovaaks.com/webapp-backend/benchmarks';
const UPSTREAM_STEAM = 'https://steamcommunity.com/id';

/** 站点与封面（分享卡用绝对地址，抓取方不会补相对路径） */
const SITE = 'https://kiryugit.github.io/aim-stats/';
const COVER = SITE + 'assets/og-cover.jpg';

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = (v) => (v >= 10 ? v.toFixed(1) : v.toFixed(2));
const commafy = (n) => (typeof n === 'number' ? n.toLocaleString('en-US') : String(n == null ? '—' : n));

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,OPTIONS',
  'access-control-allow-headers': 'content-type,accept'
};

/** 自定义链接 → SteamID64：抓 XML 资料页，正则取 <steamID64>。
    只认合法的 vanity（字母数字和 _ . -），别让这里变成任意抓取代理。 */
async function resolveVanity(vanity) {
  const xml = await fetch(`${UPSTREAM_STEAM}/${encodeURIComponent(vanity)}/?xml=1`, {
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; evxl-dashboard)' }
  });
  const text = await xml.text();
  const m = text.match(/<steamID64>\s*(\d{17})\s*<\/steamID64>/) || text.match(/<steamID>\s*(\d{17})\s*<\/steamID>/);
  if (!m) return new Response(JSON.stringify({ error: 'not found' }), { status: 404, headers: { ...CORS, 'content-type': 'application/json' } });
  return new Response(JSON.stringify({ steamid: m[1] }), {
    status: 200,
    headers: { ...CORS, 'content-type': 'application/json', 'cache-control': 'public, max-age=86400' }
  });
}

/** Steam 头像：/avatar/<17 位 ID>
    浏览器直连 steamcommunity 会被掐（国内尤其），所以由 Worker 去取资料 XML、
    再把 avatars.steamstatic.com 的图整条转回来。前端拿 img.onerror 兜底，取不到就退回字母缩写。 */
async function steamAvatar(id) {
  const xml = await fetch(`https://steamcommunity.com/profiles/${id}/?xml=1`, {
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; evxl-dashboard)' }
  });
  if (!xml.ok) return new Response('', { status: 502, headers: CORS });
  const text = await xml.text();
  const m = text.match(/<avatarFull><!\[CDATA\[([^\]]+)\]\]><\/avatarFull>/) ||
            text.match(/<avatarMedium><!\[CDATA\[([^\]]+)\]\]><\/avatarMedium>/);
  if (!m) return new Response('', { status: 404, headers: { ...CORS, 'cache-control': 'public, max-age=600' } });
  const img = await fetch(m[1], { headers: { 'user-agent': 'Mozilla/5.0' } });
  if (!img.ok) return new Response('', { status: 502, headers: CORS });
  return new Response(img.body, {
    status: 200,
    headers: {
      ...CORS,
      'content-type': img.headers.get('content-type') || 'image/jpeg',
      'cache-control': 'public, max-age=86400'
    }
  });
}

/** 分享落地页：/u/<名字>。只做三件事——查人、拿评分、拼一张带 og 的静态页。 */
async function profilePage(raw) {
  const page = (title, desc, body, status) => new Response(
    `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">` +
    `<meta name="theme-color" content="#05090f">` +
    `<meta property="og:type" content="profile"><meta property="og:site_name" content="KiryuZ · 实力数据台">` +
    `<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">` +
    `<meta property="og:image" content="${COVER}"><meta property="og:image:width" content="1200">` +
    `<meta property="og:image:height" content="630"><meta property="og:locale" content="zh_CN">` +
    `<meta name="twitter:card" content="summary_large_image">` +
    `<meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(desc)}">` +
    `<meta name="twitter:image" content="${COVER}">` +
    `<style>` +
    `*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#05090f;color:#dfeaf2;` +
    `font:14px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace;background-image:linear-gradient(rgba(159,220,255,.055) 1px,transparent 1px),linear-gradient(90deg,rgba(159,220,255,.055) 1px,transparent 1px);background-size:48px 48px}` +
    `.card{width:min(460px,92vw);border:1px solid rgba(159,220,255,.16);border-radius:4px;padding:26px 24px;` +
    `background:linear-gradient(180deg,rgba(11,20,30,.94),rgba(7,13,20,.94))}` +
    `.k{font-size:10px;letter-spacing:.22em;color:#5d7d92;text-transform:uppercase}` +
    `h1{margin:10px 0 2px;font-size:26px;letter-spacing:.02em;color:#e8f4fb}` +
    `.sub{color:#6d8ea4;font-size:12px;margin-bottom:18px}` +
    `.grid{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin:18px 0 22px}` +
    `.cell{border-top:1px solid rgba(159,220,255,.14);padding-top:8px}` +
    `.v{font-size:20px;color:#9fdcff;letter-spacing:.02em}` +
    `.t{font-size:10px;color:#5d7d92;letter-spacing:.12em}` +
    `a.go{display:block;text-align:center;text-decoration:none;padding:12px;border-radius:4px;` +
    `background:#9fdcff;color:#04121a;font-weight:600;letter-spacing:.04em}` +
    `.foot{margin-top:14px;font-size:10.5px;color:#4f6b7d;text-align:center}` +
    `</style></head><body><div class="card">${body}</div></body></html>`,
    { status: status || 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=600' } }
  );

  let id = /^\d{17}$/.test(raw) ? raw : null;
  let name = raw;
  if (!id) {
    try {
      const s = await fetch(`${UPSTREAM_RATINGS}/player-search?q=${encodeURIComponent(raw)}&limit=1`, { headers: { accept: 'application/json' } });
      if (s.ok) {
        const j = await s.json();
        const list = j.data || j.players || (Array.isArray(j) ? j : []);
        const hit = list.find((x) => x && /^\d{17}$/.test(String(x.steamId || '')));
        if (hit) { id = String(hit.steamId); name = hit.displayName || hit.webappUsername || hit.steamAccountName || raw; }
      }
    } catch (e) {}
  }

  if (!id) {
    return page(`没找到「${raw}」· 实力数据台`,
      'evxl 榜单里没有这个名字，Steam 上也查不到对应的号。回数据台换个写法再搜。',
      `<p class="k">EVXL · KOVAAK'S</p><h1>没找到「${esc(raw)}」</h1>` +
      `<p class="sub">evxl 榜单里没有这个名字</p>` +
      `<a class="go" href="${SITE}">回数据台搜一下</a>`, 404);
  }

  let p = null;
  try {
    const r = await fetch(`${UPSTREAM_RATINGS}/ratings/kovaaks/player?playerId=${id}`, { headers: { accept: 'application/json' } });
    if (r.ok) p = await r.json();
  } catch (e) {}

  if (!p) {
    return page(`${name} · 实力数据台`, '这个号还没被 evxl 评级，或者数据暂时取不到。',
      `<p class="k">EVXL · KOVAAK'S</p><h1>${esc(name)}</h1>` +
      `<p class="sub">这个号还没评级，或数据暂时取不到</p>` +
      `<a class="go" href="${SITE}">去数据台看看</a>`);
  }

  const R = p.ratings || {};
  const skill = R.skill || {};
  const career = R.career || {};
  const cons = R.consistency || {};
  const vers = R.versatility || {};
  const topOf = (o) => {
    if (!o.rank || !o.population) return '—';
    const v = (o.rank / o.population) * 100;
    // 顶尖选手会算成 0.003% 这种，显示 0.01% 比 0.00% 体面
    return (v < 0.01 ? '0.01' : pct(v)) + '%';
  };
  const display = p.name || name;

  const title = `${display} · 峰值 ${commafy(Math.round(skill.value || 0))} · Top ${topOf(skill)}`;
  const desc = `经验 #${commafy(career.rank)} · 平均 ${cons.value != null ? cons.value.toFixed(2) : '—'} · 全面性 ${vers.value != null ? vers.value.toFixed(3) : '—'} ｜ ${p.scenarios || '—'} 个场景，KovaaK's 评分看板`;

  const body =
    `<p class="k">EVXL · KOVAAK'S · PLAYER RATINGS</p>` +
    `<h1>${esc(display)}</h1>` +
    `<p class="sub">${esc(String(p.country || '').toUpperCase())} · ${commafy(p.scenarios)} 个场景 · ${commafy(skill.population)} 人里的 #${commafy(skill.rank)}</p>` +
    `<div class="grid">` +
    `<div class="cell"><div class="t">峰值实力</div><div class="v">${commafy(Math.round(skill.value || 0))}</div></div>` +
    `<div class="cell"><div class="t">最佳 TOP%</div><div class="v">${topOf(skill)}</div></div>` +
    `<div class="cell"><div class="t">经验总量</div><div class="v">#${commafy(career.rank)}</div></div>` +
    `<div class="cell"><div class="t">平均表现</div><div class="v">${cons.value != null ? cons.value.toFixed(2) : '—'}</div></div>` +
    `</div>` +
    `<a class="go" href="${SITE}">打开完整数据台 →</a>` +
    `<p class="foot">非官方第三方看板 · 数据来源 beta.evxl.app</p>`;

  return page(title, desc, body);
}

export default {
  async fetch(request) {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS });
    }

    // 只转发白名单前缀，避免被当成开放代理滥用
    let target = null;
    if (url.pathname.startsWith('/steam/id/')) {
      const vanity = decodeURIComponent(url.pathname.slice('/steam/id/'.length)).trim();
      if (!/^[A-Za-z0-9_.-]{1,64}$/.test(vanity)) {
        return new Response(JSON.stringify({ error: 'bad vanity' }), { status: 400, headers: { ...CORS, 'content-type': 'application/json' } });
      }
      return resolveVanity(vanity);
    }
    if (url.pathname.startsWith('/avatar/')) {
      const id = decodeURIComponent(url.pathname.slice('/avatar/'.length)).replace(/\/+$/, '').trim();
      if (!/^\d{17}$/.test(id)) return new Response('bad id', { status: 400, headers: CORS });
      return steamAvatar(id);
    }
    if (url.pathname === '/profile-ranks' || url.pathname === '/kovaaks/profile-details') {
      // 官网 2026-12 新增：榜单段位+XP / 个人设置与外设（GET，只读）
      target = UPSTREAM_RATINGS + url.pathname + url.search;
    } else if (url.pathname.startsWith('/ratings/')) {
      target = UPSTREAM_RATINGS + url.pathname + url.search;
    } else if (url.pathname.startsWith('/u/')) {
      // 分享落地页：/u/KiryuZ
      const raw = decodeURIComponent(url.pathname.slice(3)).replace(/\/+$/, '').trim();
      if (!raw) return Response.redirect(SITE, 302);
      return profilePage(raw);
    } else if (url.pathname === '/player-search') {
      // 按昵称搜人：evxl 榜单上那个搜索框用的就是它
      target = UPSTREAM_RATINGS + '/player-search' + url.search;
    } else if (url.pathname.startsWith('/kvk/')) {
      target = UPSTREAM_KVK + url.pathname.slice('/kvk'.length) + url.search;
    }

    if (!target) {
      return new Response('Not Found', { status: 404, headers: CORS });
    }

    const upstream = await fetch(target, { headers: { accept: 'application/json' } });

    const headers = new Headers(CORS);
    headers.set('content-type', upstream.headers.get('content-type') || 'application/json');
    headers.set('cache-control', 'public, max-age=300');

    return new Response(upstream.body, { status: upstream.status, headers });
  }
};