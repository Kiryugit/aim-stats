/**
 * 可选：给 GitHub Pages 用的实时代理（Cloudflare Worker，免费）。
 *
 * 为什么需要：evxl 的 API 只放行 localhost 和 evxl.app 两种来源，
 * 放在 github.io 上会被 CORS 挡住。部署这个 Worker 之后，
 * 在数据台「设置 → 自定义代理」里填上它的地址，就能实时查任何账号（不只是快照里那几个）。
 *
 * 部署步骤（2 分钟）：
 *   1. 打开 https://dash.cloudflare.com → Workers & Pages → Create Worker
 *   2. 把本文件内容粘贴进去 → Deploy
 *   3. 复制 Worker 网址（形如 https://xxx.workers.dev），填到数据台的「自定义代理」里
 */
const UPSTREAM = 'https://api.evxl.app';

export default {
  async fetch(request) {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-methods': 'GET,OPTIONS',
          'access-control-allow-headers': 'content-type,accept'
        }
      });
    }

    // 只转发 evxl 的评分接口，避免被当成开放代理滥用
    if (!url.pathname.startsWith('/ratings/')) {
      return new Response('Not Found', { status: 404, headers: { 'access-control-allow-origin': '*' } });
    }

    const upstream = await fetch(UPSTREAM + url.pathname + url.search, {
      headers: { accept: 'application/json' }
    });

    const headers = new Headers();
    headers.set('content-type', upstream.headers.get('content-type') || 'application/json');
    headers.set('access-control-allow-origin', '*');
    headers.set('cache-control', 'public, max-age=300');

    return new Response(upstream.body, { status: upstream.status, headers });
  }
};
