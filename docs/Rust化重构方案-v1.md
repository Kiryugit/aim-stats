# Rust 化重构方案 · v1

> 对象：`F:\Manus\aim\evxl-dashboard`（Kovaak's 成绩看板；GitHub Pages 静态站 + Netlify 镜像 + Tauri 2.x 桌面端）
> 目的：判断「能不能用 Rust 重构、把 Rust 占比做高」，并给出可执行的分期方案。
> 结论先行：**能，但不要整站重写。有一条不碰 UI 的路，把 Rust 从 6% 做到 30% 左右；想超过 50% 只有"上服务器"或"重做一遍站"两种代价。**

---

## 一、体检数据（实测，非估算）

| 部分 | 文件 | 行数 |
|---|---|---|
| 前端逻辑 | `js/app.js` `core.js` `charts.js` `bench.js` `skills.js` `goals.js` `share.js` `perf-monitor.js` | **9 830** |
| 样式 | `css/style.css` 5 162 / `css/theme.css` 3 830 / `css/next.css` 1 721 | **10 713** |
| 页面骨架 | `index.html` | 293 |
| 工具链（Node） | `tools/snapshot.mjs` 251、`leaderboard.mjs` 142、`zip.mjs` 126、`portable.mjs` 105、`ship.mjs` 295、`version.mjs` 62、`netlify-pack.mjs` 61、`audit.mjs` 31 | **1 073** |
| 本地预览 | `server.js` | 289 |
| 边缘服务 | `deploy/cloudflare-worker.js` | 227 |
| **Rust（现有）** | `src-tauri/src/main.rs` 286、`proxy.rs` 317、`monitor.rs` 111 | **714** |

按非 CSS 代码行算：Rust 714 / 11 844 ≈ **6%**。GitHub 的语言统计按字节算，CSS 权重更大，页面上通常显示 3–4%。

几个决定方案形态的事实：

1. **`js/app.js` 7 054 行是 DOM 直写**：479 处 `<div` 字符串模板、50 处 `innerHTML =`、106 个 `addEventListener`、59 处 `querySelector`、13 个 `render*` 函数。它把 `snapshot.json` 拼成 HTML。**这部分没有可移植的"逻辑"，只有可重做的"结构"。**
2. **`js/core.js` 958 行是纯函数**：`document`/`window` 命中 0 处、`localStorage` 命中 0 处（只有 `Date` 依赖）。格式化、分位、名次换算、`normalizePlayer/normalizeMeta` 全在这里。**这是唯一一块天然的 Rust 素材。**
3. **站点刻意依赖 `<script src="data/snapshot.js">` 而不是 `fetch`**，因为 `file://` 下要能双击打开（Tauri 的 `frontendDist` 就是本地目录）。任何 WASM 化都要绕开这条设计。
4. **CSS 10 713 行绑死在现有 DOM 与类名上**，且是 55 轮迭代、逐像素校准的结果（`.hero-subs` 列宽、`.tab` 内边距、`.set-ft` 间距都被实测锁过）。DOM 一换，全部作废。

---

## 二、三条路的对比

| | A · 计算层与桌面端 Rust 化 | B · 加 Rust 后端（Axum） | C · 整站 WASM（Leptos/Dioxus） |
|---|---|---|---|
| Rust 占比（非 CSS 行） | 6% → **30%±** | 6% → **35–45%** | 6% → **80%+** |
| 视觉风险 | **零**（DOM/CSS 全不动） | 低（只换托管） | **极高**（DOM 契约重建） |
| 首屏代价 | 0（可选 WASM 块 +120KB gzip） | 静态秒开变服务端渲染 | **+150–400KB gzip**，LCP 变差 |
| 部署 | 不变（Pages/Netlify/Tauri/Worker） | 需长期养一台服务（Fly.io/Render） | 不变，但构建链换血 |
| 现有工作流（12 条铁律 + Playwright 取证 + ship.mjs） | 基本保留 | 保留，多一条部署链 | **作废重写** |
| 工期 | 9–12 天（分 4 期，每期可回退） | 10–15 天 + 持续运维 | **3–4 周只做搬迁，不出新功能** |
| 建议 | **做** | 只有做账号系统/多用户时才做 | **不做** |

判据一句话：这个项目的资产是**视觉与工作流**，不是代码结构。C 会把资产清零换一个"Rust 占比"的数字；A 只动没有资产的部分。

---

## 三、方案 A · 四期（每期独立可发版）

### 期 1 · `crates/evxl-core`：把纯函数搬进 Rust（2–4 天）

**做什么**
- 新建 workspace：`Cargo.toml`（根，`members = ["src-tauri", "crates/evxl-core", "crates/evxl-etl"]`）。
- `crates/evxl-core`：移植 `js/core.js` 全量 + `bench.js`(404) 的档位计算 + `goals.js`(142) 的目标推进 + `skills.js`(267) 的六领域聚合中的纯计算部分。依赖只加 `serde`。
- 双 target：
  - `wasm-bindgen` 出 `assets/wasm/evxl_core_bg.wasm`，浏览器侧用一层 30 行的适配器替换 `window.EVXL_CORE`（对外 API 不变，`app.js` 一行不改）。
  - 同一份 crate 出 CLI 子命令，给期 3 用。
- **对拍**：用现有 `test/core.test.js` 的用例 + `fixture.json` 生成一份 JSON 用例集，Rust 端跑一遍、JS 端跑一遍，逐字段 diff。差异必须为 0 才允许接前端。

**触及**：新增 `crates/`、`Cargo.toml`(根)、`assets/wasm/`、CI 加 `cargo test`。
**风险**：浮点与 `toFixed` 舍入差异（JS 是"四舍六入五成双 + 二进制近似"）；`Intl`/日期格式化差异。→ 用字符串输出对齐，不在 Rust 里重写格式化规则，只搬数值与判定。
**回退**：适配器层一键切回 `js/core.js`，前端无感。

### 期 2 · 桌面端全 Rust 化（3–5 天）

**做什么**
- 把 10 个 `localStorage` 键（`evxl.cfg.v1` / `cache` / `history` / `plan` / `bm` / `accounts` / `goals` / `ui` / `hero`）在桌面端改为 Rust 侧持久化（`rusqlite` 或直接 JSON 文件 + 原子写），前端保留同名键的**只读取**兼容层，首次启动做一次迁移并置 `migrated: true`。
- 导出搬 Rust：CSV/JSON 直接由 Rust 生成；分享图 PNG 用 `resvg` + `tiny-skia`（现在是 `js/share.js` 429 行 canvas）。
- `proxy.rs` 扩展成统一数据层：快照抓取、Steam XML、头像缓存（已有）、断网回退、gzip。
- 窗口能力补齐：托盘、开机自启、`window-state`（已引入插件）。

**触及**：`src-tauri/src/*.rs`（+1 500~1 800 行）、`js/app.js` 的存储读写点、`js/perf-monitor.js`。
**风险**：**铁律 11「不改 localStorage 键名结构」**——这一期必然触碰，必须先改规并写迁移脚本，否则违规。分享图 Rust 化是"同图不同像素"的高风险项，建议本轮只做 CSV/JSON，PNG 留到最后一期单独验收。

### 期 3 · ETL 与工具链 Rust 化（2–3 天）

**做什么**
- `crates/evxl-etl`：`tools/snapshot.mjs`(251) + `tools/leaderboard.mjs`(142) 的 Rust 版（`reqwest` + `serde` + `clap`），产出**完全一致**的 `data/snapshot.js|json`、`data/leaderboard.js|json`（保留 `window.EVXL_SNAPSHOT = ...` 的 script 形态，别改成纯 JSON）。
- `.github/workflows/refresh-snapshot.yml` / `refresh-leaderboard.yml` 改为 `cargo run -p evxl-etl -- snapshot`。
- 顺手加 `brotli` 预压：`snapshot.json` 1.42 MB 是当前首屏最大的包袱（Rust 化不会自动解决，但要在这里解决）。
- `tools/zip.mjs` / `portable.mjs` 可换成 `cargo` 内的 `zip` crate，属于加分项，不急。

**风险**：`data/*.js` 是前端 `<script>` 直读的契约，字段名（`p/id/n/c/v/s` 短键）不能动；CI 抓取失败时要保持旧快照不被覆盖（现在 Node 版有并发组，Rust 版要保留同样语义）。

### 期 4 · Worker 换 `workers-rs`（1–2 天，可选）

**做什么**：`deploy/cloudflare-worker.js`(227) → `crates/evxl-worker`（`workers-rs`），CORS 白名单、缓存头、路径改写照搬。线上边缘从此是 Rust。
**风险**：Cloudflare 的 Rust 构建走 `wrangler` + `wasm-pack`，调试链路比 JS 长；Worker 只是代理层，收益偏"占比"而非能力。

---

## 四、占比测算（按非 CSS 行，估算）

| 阶段 | Rust 行 | 总行 | 占比 |
|---|---|---|---|
| 现状 | 714 | 11 844 | 6% |
| 期 1 后 | ≈1 600 | ≈12 700 | 13% |
| 期 2 后 | ≈3 400 | ≈14 500 | 23% |
| 期 3 后 | ≈4 300 | ≈15 400 | 28% |
| 期 4 后 | ≈4 800 | ≈15 900 | **30%** |
| 若再加 Axum BFF（B） | ≈6 300 | ≈17 900 | 35% |
| 若整站 WASM（C） | — | — | 80%+（但前端归零重写） |

要突破 50% 只有两条：把 `app.js` 的渲染层也 Rust 化（= C），或让服务端成为主运行体（= B）。

---

## 五、动手前必须先改的一条规矩

`iteration-spec.md` 第零章与 Rust 直接冲突的有三条：

- **铁律 2**「新增 CSS 只追加 `style.css` 末尾」→ 与 Rust 无关，保留。
- **铁律 7**「版本号只走 `tools/version.mjs`」→ 加 Rust 后要同时刷 `Cargo.toml` / `tauri.conf.json` 的版本（现在两处已经不同步：站点 1.21.24 / crate 1.21.29）。
- **铁律 10**「保持 IIFE、禁 ESM/构建」→ **Rust 必然引入构建**（cargo、wasm-pack）。这一条不改，方案 A 每一轮都在违规。

建议在 `iteration-spec.md` §0 后加一节「Rust 例外」：允许 `crates/**` 与 `src-tauri/**` 参与构建；允许前端通过一层适配器调用 WASM；`style.css` 末尾追加区规则不变；`version.mjs` 负责同步三处版本号。

---

## 六、第一步：3 天验证包（决定整条路是否成立）

只做期 1 的"对拍"部分，**不接前端、不改 `app.js`**：

1. 建 workspace + `crates/evxl-core`，移植 `core.js` 的 20 个纯函数（`fmtNum/fmtPct/fmtDate/timeAgo/topPct/normalizePlayer/...`）。
2. `cargo test` 跑 `fixture.json` + `data/snapshot.json` 的真实样本，JS 侧同一用例跑 `node --test`，产出两份 JSON 结果 diff。
3. 验收：**差异 0 条**，且 `cargo build --release` 时长可接受（首次 ≤3 分钟）。

- 通过 → 期 2/3 是体力活，按上面的顺序推进。
- 不通过（差异集中在浮点格式化） → 收缩范围，只搬"判定与聚合"（`topPct`、`normalize*`、档位判定），格式化继续留在 JS。此时 Rust 占比天花板约 18%，也算一个诚实的结论。

---

## 七、明确不做的事

- 不改 `js/app.js` 的渲染结构，不换 CSS 类名，不动 `index.html` 骨架。
- 不把 `data/*.js` 改成 `fetch`（会破坏 `file://` 直开）。
- 不引 `tokio` 进 Tauri 主进程（`ureq` + 线程足够，现有 `proxy.rs` 已证明）。
- 不为"占比"而把 `tools/version.mjs`、`ship.mjs` 这类 60~300 行的胶水脚本硬搬 Rust——它们换语言不会更可靠，只会让发版链路多一个失败点。
