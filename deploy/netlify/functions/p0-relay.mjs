/* Netlify Function 跳板：替「网页版（Netlify 托管）」转发需要 POST 的 evxl 接口
 *
 * 背景：浏览器对非 GET/HEAD 请求（POST）一律自动附带 Origin 头：
 *     Origin: https://evxl-ratings.netlify.app
 * Netlify 的 _redirects 代理（/api/* → https://api.evxl.app/*）会把它原样转给上游，
 * 而 api.evxl.app 的 Origin 白名单只放行 beta.evxl.app，于是返回：
 *     403 {"statusCode":403,"error":"Forbidden","message":"Origin not allowed"}
 * （同源 GET 不带 Origin，所以大部分 GET 接口没事；只有 POST 的历史接口会 403。）
 * 桌面端 Tauri 反代（src-tauri/src/proxy.rs）与本地 server.js 一直是「只带 Referer、不带 Origin」，
 * 所以只有 Netlify 网页版会中招。本函数在 Netlify 服务端重发这个 POST（不带 Origin、只带最小头），
 * 把上游状态码与响应体原样回给浏览器；路径走白名单，避免变成开放代理。
 *
 * 部署（Netlify Drop 拖拽不会部署 Functions，需要 Netlify CLI）：
 *   npx netlify-cli login
 *   npx netlify-cli link          # 选已存在的站点 evxl-ratings
 *   npx netlify-cli deploy --prod --dir=dist-netlify --functions=deploy/netlify/functions
 * 之后更新也用同一条 CLI 命令（Drop 部署会生成不含函数的新部署，把跳板顶掉）。
 *
 * 前端调用：POST /.netlify/functions/p0-relay?path=%2Fratings%2Fkovaaks%2Fplayer%2Fhistory
 * 响应头带 x-evxl-relay: 1，前端据此判断「这是跳板的响应」还是「函数没部署的 404」。
 */

const UPSTREAM = 'https://api.evxl.app';

/* 只放行确实需要服务端跳板的 POST 接口（目前只有「玩家历史轨迹」一个）。 */
const ALLOWED = new Set([
  '/ratings/kovaaks/player/history'
]);

function reply(status, obj) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-evxl-relay': '1'
    }
  });
}

export default async function handler(req) {
  if (!req || req.method !== 'POST') return reply(405, { error: 'Method Not Allowed' });

  let path = '';
  try {
    path = new URL(req.url).searchParams.get('path') || '';
  } catch (e) {
    path = '';
  }
  if (!ALLOWED.has(path)) return reply(400, { error: 'Unknown relay path' });

  let body = '';
  try { body = await req.text(); } catch (e) { body = ''; }

  try {
    /* 关键：不转发浏览器的 Origin / Referer / Cookie，只带内容类型与 Accept。
       实测（2027-01-02）：直连 api.evxl.app POST 不带 Origin → 200；带 Origin: netlify → 403 Origin not allowed。 */
    const r = await fetch(UPSTREAM + path, {
      method: 'POST',
      headers: {
        'content-type': 'application/json; charset=utf-8',
        accept: 'application/json',
        'user-agent': 'evxl-dashboard-netlify-relay'
      },
      body
    });
    const text = await r.text();
    return new Response(text, {
      status: r.status,
      headers: {
        'content-type': r.headers.get('content-type') || 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'x-evxl-relay': '1'
      }
    });
  } catch (e) {
    return reply(502, { error: 'Upstream unreachable' });
  }
}
