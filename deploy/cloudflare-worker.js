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
 *   <worker>/kvk/*      -> https://kovaaks.com/webapp-backend/benchmarks/*
 *   <worker>/steam/id/<自定义链接>  -> 去 steamcommunity 的 XML 资料页里取 steamID64，返回 {"steamid":"7656…"}
 */
const UPSTREAM_RATINGS = 'https://api.evxl.app';
const UPSTREAM_KVK = 'https://kovaaks.com/webapp-backend/benchmarks';
const UPSTREAM_STEAM = 'https://steamcommunity.com/id';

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
    if (url.pathname.startsWith('/ratings/')) {
      target = UPSTREAM_RATINGS + url.pathname + url.search;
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