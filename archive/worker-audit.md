# evxl-proxy Worker 审查报告（production = deploy/cloudflare-worker.js）

审查对象：仓库 `deploy/cloudflare-worker.js`（227 行，即线上 production 版）。优化版完整代码：`deploy/worker.optimized.js`（**未部署、未覆盖生产文件**）。
结论先行：**有 1 个真 P0 运行时 bug + 1 个 P0 合规/滥用面；其余为 P1 缓存/超时/限流与 P2 可维护性。** 功能路由设计（白名单前缀、vanity/avatar 校验、esc 防 XSS）本身是对的，保留。

## 问题清单（P0 → P2）

### P0
| # | 问题 | 依据（原文件行） | 修复 |
|---|------|------------------|------|
| P0-1 | **`display` TDZ ReferenceError**：`!p` 分支在 142 行用 `esc(display)`，但 `const display` 到 158 行才声明 → 未评级/取数失败时该分支直接抛错，友好页变 500 | 142 vs 158 | 优化版把 `const display` 提前到 `!p` 判断之前 |
| P0-2 | **合规/滥用面**：`/ratings/*` 把 pathname+search 原样转发（202 行），任意 playerId 可查 → 配合无无限流 + CORS `*`，等于给他人成绩做开放代理/批量抓取入口 | 201-202、35、无限流 | 优化版只放行 `/ratings/kovaaks/player(/results)?` 且 playerId 必须 17 位；加每 IP 限流；CORS 白名单 |

### P1
| # | 问题 | 依据 | 修复 |
|---|------|------|------|
| P1-1 | CORS 写死 `*`（35 行），生产无白名单 | 34-38 | 白名单回显 Origin + `Vary: Origin` + `max-age`；无凭证故不回 `*` |
| P1-2 | 无上游超时：219/43/59/67/116/136 行 fetch 均无 AbortController，上游挂起则 Worker 挂到 CF 上限 | 219 等 | 统一 `upFetch` 8s 超时 |
| P1-3 | 无失败兜底：上游失败直接透传/空响应，无 stale 回退 | 219-225、62、68 | 边缘缓存 + stale 兜底（`x-cache: stale`） |
| P1-4 | 缓存错误响应：223 行对**所有** upstream.status（含 4xx/5xx）设 `max-age=300` → 错误被缓存 5 分钟 | 221-225 | 只缓存 2xx；错误不缓存 |
| P1-5 | 无边缘缓存（未用 caches.default），每次回源 | 219-225 | cachedProxy：ratings 300s / search 60s / kvk 600s + stale 3600s |
| P1-6 | 无限流 | 全文 | best-effort 每 IP 60/min（cache 计数）+ 建议 CF Rate Limiting rule 为权威 |
| P1-7 | `/player-search` limit 不钳制（210 行透传 search）→ 可 limit=100000 打爆上游 | 208-210 | q≤64 字符、limit 钳 1..50 |

### P2
| # | 问题 | 依据 | 修复 |
|---|------|------|------|
| P2-1 | 方法未显式校验（非 GET 也走代理分支，fetch 默认 GET 丢 body） | 183-219 | 显式 405 非 GET/HEAD/OPTIONS |
| P2-2 | 上游错误 body 原样透传（225 行）可能泄露上游内部信息 | 225 | 统一 `{error}`，不透传上游 body |
| P2-3 | `decodeURIComponent` 未 try（190/197/205 行）畸形 % 抛错→500 | 190 等 | try/catch → 400 |
| P2-4 | resolveVanity 不查 `xml.ok` 就 parse（43-46 行）→ 403/429 误报 404 | 43-46 | 先查 ok |
| P2-5 | avatar 未验 content-type 为 image/*、无 nosniff | 69-76 | 校验 `^image/` + `x-content-type-options: nosniff` |
| P2-6 | 配置硬编码常量（22-28 行）、无 wrangler.toml、无日志/observability | 22-28、全文 | env 可配 + 集中 DEFAULTS；脱敏日志（只记 path+status，不记 query/steamId）；附 wrangler.toml |

**做得对的（保留）**：白名单前缀路由、vanity/avatar 正则校验、esc 防 XSS、og/twitter 完整、avatar/vanity 长缓存、profilePage 只查单人。

## 改动风险说明
- **CORS 白名单**：若自有站域名/开发端口不在 `ALLOWED_ORIGINS`，前端会被挡 → 部署前把实际域名加进 env。
- **ratings 子路径收紧**：若前端还调别的 `/ratings/…` 端点会 404 → 已确认前端只用 `player` 与 `player/results`（server.js 路由一致）；如有新增需扩白名单。
- **限流**：cache 计数为单 colo 近似，多 colo 下实际阈值≈N×配置；权威限流务必配 CF Rate Limiting rule，否则兜底偏松。
- **stale 兜底**：上游长时间故障时返回旧数据并标 `x-cache: stale`，前端应提示"数据可能过期"（自有站已有 stale 标记机制）。
- **未部署**：优化版仅为文件，production 仍跑旧版（含 P0-1 bug）。部署需 wrangler + 域名/env 确认，属单独一步。

## 附录：wrangler.toml 示例
```toml
name = "evxl-proxy"
main = "deploy/worker.optimized.js"
compatibility_date = "2026-12-01"

[vars]
UPSTREAM_RATINGS = "https://api.evxl.app"
UPSTREAM_KVK = "https://kovaaks.com/webapp-backend/benchmarks"
UPSTREAM_STEAM = "https://steamcommunity.com/id"
SITE = "https://kiryugit.github.io/aim-stats/"
COVER = "https://kiryugit.github.io/aim-stats/assets/og-cover.jpg"
ALLOWED_ORIGINS = "https://kiryugit.github.io,http://localhost:8953,http://127.0.0.1:8953"
RATE_LIMIT_PER_MIN = "60"
UPSTREAM_TIMEOUT_MS = "8000"
```
部署步骤：① 确认 ALLOWED_ORIGINS 含实际域名 → ② dashboard 配 Rate Limiting rule（如 100 req/min/IP）→ ③ `wrangler deploy` → ④ 数据台「设置→自定义代理」填 Worker 地址 → ⑤ 核对 /ratings、/u/、/avatar 三路由与错误率。