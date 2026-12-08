# L3 演进专项方案（两个）

> 依据 `iteration-spec.md` 编制。基线：**v1.16.0**（`index.html` meta `evxl-version=1.16.0`，build 2026-12-08T15:09+08:00）。
> 实测现状：`css/style.css` 3684 行 / `js/app.js` 5191 行 / `index.html` 332 行；CSS 内硬编码 hex 117 处、`@media` 77 段、`transition` 54 处、`backdrop-filter` 22 处、常驻 `infinite` 动画 8 处、`prefers-reduced-motion` 6 处。
> 环境实测：node v22.23.2 可用；**rustc / cargo 未安装**；`vswhere.exe` 缺失（无 VS Build Tools）；WebView2 运行时已装（158.0.4370.61）。
> 执行顺序：**专项一完整上线并稳定运行后再启动专项二**，两者不并行。

---

# 专项一：全站视觉焕新

**方向**：轻量化动效 × 极简冷峻 —— 冷峻深色数据仪表盘底子保留，主色降饱和、面板改哑光半透明、动效收敛到只服务状态反馈。

**三条硬约束的落地方式**

| 约束 | 落地方式 | 风险 |
|---|---|---|
| 核心功能不变 | 只动 CSS 视觉层，`js/*` 零改动，六屏 DOM 与事件委托不碰 | 无 |
| 保留原有变量命名 | **不新增同义 token、不改名**：在文件末尾追加 `:root{}` 二次声明，覆盖值而非换名，全站 22 处 `var(--accent-rgb)` 等引用自动跟随 | 低（追加区特异性天然高于首段 `:root`） |
| CSS 追加到末尾 | 全部写入文件末尾「单一事实源」追加区，按轮次加版本注释块；仅第 3 轮允许把 3 处常驻 `animation` 改 `none`（同选择器原位覆盖，仍在追加区） | 低 |

## 1. 色彩 Token 对比表

原则：只压低饱和度、拉开层次，不改色相家族（冰蓝主色不动，避免整套图表语义漂移）。所有 `--act-*` / `--pf-*` / `--up` / `--down` 的**语义分工保持原样**。

### 1.1 底色与面板

| Token | 现值 | 提案值 | 理由 |
|---|---|---|---|
| `--bg` | `#05090f` | `#06090d` | 去青提中性，压暗 1 档，深色更"冷峻" |
| `--bg-2` | `#070d15` | `#090d12` | 与 `--bg` 拉开 1 层，不再偏蓝紫 |
| `--panel-solid` | `#0a121b` | `#0b1015` | 实心回退底色同步中性化 |
| `--chart-dot` | `#0b1118` | `#0c1216` | 与实心底同族，点在渐变面上仍可辨 |
| `--panel` | `rgba(255,255,255,.028)` | `rgba(16,20,24,.52)` | **哑光关键**：纯白叠加会发亮发灰，改"暗色实底 + 低透明度"，面板变哑光而非玻璃反光 |
| `--panel-2` | `rgba(255,255,255,.055)` | `rgba(22,27,32,.62)` | 抬升态同族加深，避免"越亮越贵"的错觉 |
| `--line` | `rgba(255,255,255,.09)` | `rgba(228,238,244,.075)` | 发丝线更细更冷，减少白色硬边感 |
| `--line-2` | `rgba(accent,.18)` | `rgba(accent,.14)` | 主色描边降一档 |
| `--line-strong` | `rgba(accent,.34)` | `rgba(accent,.26)` | 角标/强调线克制化 |

### 1.2 主色与语义色

| Token | 现值 | 提案值 | 理由 |
|---|---|---|---|
| `--ice` | `#9fdcff` | `#96c6de` | 主色降饱和（S 82%→56%），从"荧光冰"变"雾面冰" |
| `--accent-rgb` | `159, 220, 255` | `150, 198, 222` | 全站半透明叠色唯一来源，改这一行等于改全站 |
| `--cyan` | `#5bf2dc` | `#74d0c2` | 降饱和，避免小字发光 |
| `--up` | `var(--cyan)` | `var(--cyan)`（跟随） | 涨色语义不变，只随主族降饱和 |
| `--down` | `#ff7d9e` | `#e08498` | 跌色去掉甜感红，保留警示 |
| `--amber` | `#ffc15a` | `#dcae72` | 中间档不再抢主色 |
| `--pf-good` | `#5fe3a1` | `#6fcd9c` | 达标绿去荧光 |
| `--pf-low` | `#ff6b6b` | `#dd7f7f` | 不足红降纯 |
| `--pf-hi-rgb` | `183, 155, 255` | `176, 160, 224` | 冲前十紫降饱和 |
| `--act-clicking` | `#ff7d8f` | `#e08b97` | 四类动作色整体降 1 档，雷达图不再"彩虹" |
| `--act-tracking` | `#b79bff` | `#a89cd8` | 同上 |
| `--act-movement` | `#ffc15a` | 跟随新 `--amber` | 同上 |
| `--glow` | `rgba(accent,.34)` | `rgba(accent,.16)` | 辉光减半，服务于"克制" |
| `--accent-soft` | `rgba(accent,.13)` | `rgba(accent,.10)` | 选中底更淡 |

### 1.3 文字

| Token | 现值 | 提案值 | 理由 |
|---|---|---|---|
| `--ink` | `#eaf8ff` | `#e4ebf0` | 正文去青，长时间读不刺眼 |
| `--dim` | `rgba(234,248,255,.56)` | `rgba(228,235,240,.54)` | 同步去青 |
| `--muted` | `#7e9aa8` | `#78868f` | 次要信息更中性 |
| `--faint` | `rgba(accent,.58)` | `rgba(accent,.52)` | 装饰对比降一档 |
| `--ghost` | `rgba(accent,.34)` | `rgba(accent,.26)` | 幽灵字更隐 |

### 1.4 新增 Token（只增不改名，4 个）

| 新 Token | 值 | 用途 |
|---|---|---|
| `--panel-edge` | `rgba(255,255,255,.05)` | 面板顶部 1px 内侧高光，替代靠亮背景模拟的"受光" |
| `--panel-sheen` | `linear-gradient(180deg, rgba(255,255,255,.022), transparent 42%)` | 面板哑光质感叠层（单条 background-image，不做伪元素） |
| `--ease-std` | `cubic-bezier(.2, .7, .3, 1)` | 统一缓动，替代散落的 `ease` / `ease-out` |
| `--dur-micro` | `.10s` | 在 `--dur-fast .12s` 之下补一档，用于 hover 色变 |

> 说明：`--dur-fast/.18/.28`、`--radius*`、`--sp-*`、`--fs-*`、`--bar-h`、`--blur-*`、`--z-*` **全部保留原值不动**，避免牵动已按此调好的排版。

## 2. 组件焕新规则

| 组件（选择器） | 现状病灶 | 焕新规则 | 验收指标 |
|---|---|---|---|
| `.panel` | `rgba(255,255,255,.028)` 叠加 + `blur(9px)`，暗底上呈灰玻璃，22 处 blur 里占大头 | 改 `background: var(--panel)`（新哑光值）+ `background-image: var(--panel-sheen)`；`border-color: var(--line)`；`box-shadow: inset 0 1px 0 var(--panel-edge)`；`blur` 只在 `@media (min-width: 900px)` 保留，移动端置 `none` | 面板与页面底亮度差 ≤ 6%（取色比对）；375 下无 blur |
| `.panel::before`（左上角标） | 与 `--line-strong` 一起偏亮 | 跟随新 `--line-strong`，`opacity .7 → .55` | 角标宽度仍 14px，不出现"小棍"残影 |
| `.panel.is-raised` | 靠变亮区分层级，与哑光冲突 | 改用 `--panel-2` + `border-color: var(--line-2)` 双线区分，不再提亮 | 层级差靠描边可辨，亮度差 ≤ 3% |
| `.chip` / `.chip.is-primary` | 主按钮是 `linear-gradient(180deg,#bdeaff,#8fd4f7)` 高亮渐变 + 发光投影 | 主按钮改**实心** `background: var(--accent)` + `color: var(--bg-2)`；hover 只 `filter: brightness(1.06)` → 改为 `background: color-mix(in srgb, var(--accent) 88%, #fff)`（无则退回 `opacity:.92`）；删除 `box-shadow` 辉光 | 主按钮不再是渐变白块；hover 位移 0 |
| `.chip:active` | `translateY(.5px)` 已有 | 保留，时长走 `--dur-micro` | 位移 ≤1px |
| `.tr-row` / `.sc-row` hover | 底色偏白 | hover 底色统一 `rgba(var(--accent-rgb), .045)`，斑马纹不加 | 行 hover 亮度差可感知但不刺眼 |
| `.tr-head`（sticky 表头） | 半透明背景下滚动时内容透出 | 背景改 `color-mix` 或 `linear-gradient(var(--bg-2), var(--bg-2))` 不透明底 + 底部 `1px var(--line)` | ≥1181px 仍按规范置 `static`（不改行为） |
| KPI 大数值（`--fs-xl/2xl`） | 数字宽度抖动 | 追加 `font-variant-numeric: tabular-nums`（仅数字容器） | 数值切换时列宽不跳 |
| `.bar` / 进度条 | 渐变高亮 | 单色 `var(--accent)` + `border-radius: var(--radius-pill)`，条内高光靠 `--panel-edge` 一条 | 宽度动画仍 `.6s`（原规则不动） |
| `.topbar` / `.bottombar` | blur(12px) 固定层 | **保留** blur（固定层是 blur 唯一划算的地方），仅换 `--line` | 滚动时顶栏不抖 |
| 设置抽屉 / toast | 大面积 blur(20px) | 保留 1 处，其余覆盖层取消 blur，改 `rgba(6,9,13,.86)` 实底 | 打开抽屉帧率不降 |

## 3. 动效规范

- **时长三档 + 一档微交互**：`--dur-micro .10s`（hover 色变）→ `--dur-fast .12s`（active）→ `--dur .18s`（状态切换）→ `--dur-slow .28s`（面板/抽屉展开）。不新增第四档。
- **只允许过渡这 5 个属性**：`color`、`background-color`、`border-color`、`opacity`、`transform`。禁止对 `height` / `top` / `filter` / `box-shadow` / `backdrop-filter` 做过渡（这些是滚动掉帧主因）。
- **统一缓动**：全部走 `--ease-std`，`linear` 只留给加载条与旋转。
- **常驻无限动画 8 → 2**：
  - 删：`grain`（1.1s steps，整层合成）、`sweep`（14s 掠光）、`frameBreath`（8s 呼吸）→ 保留静态样式，视觉骨架不变。
  - 降频：`gridDrift` 42s → 90s、位移幅度减半（仍是 `transform`，GPU 合成）；`floaty`（光球 24s）在 `≤900px` 置 `none`。
  - 保留：`pulse`（7px 状态点）、`markSpin`（仅同步中）——成本可忽略且承担状态语义。
- **入场**：`screenIn` 保持 1 次、`opacity + translateY(6px)`、≤ `--dur-slow`；不做逐元素错峰（列表 30+ 行时会排队卡顿）。
- **reduced-motion**：把已有 6 处规则合并为统一块，`prefers-reduced-motion: reduce` 下所有 `animation` / `transition` 一律 `none`（原规则分散，存在遗漏）。
- **克制的边界**：不做 hover 放大（scale）、不做卡片跟随鼠标、不做滚动视差。

## 4. 性能约束

| 项 | 上限 | 检查方法 |
|---|---|---|
| 常驻无限动画 | ≤ 2 | 全文 `infinite` 计数（现 8） |
| `backdrop-filter` 使用点 | ≤ 10（现 22），移动端 ≤ 2 | 计数 + 375 模拟下 `CSS.getMatchedStylesForNode` 抽查 |
| 本轮新增 CSS | ≤ 6KB（gzip ≤ 2KB） | 追加区字节数 |
| 新增外部请求 / 依赖 / 字体 | 0 | 网络面板零新增 |
| 六屏切换主线程 | 单帧 ≤ 16ms | CDP Performance 录制对比 |
| 375 视口 | 无横向滚动、无 blur、无光球 | `scrollWidth === innerWidth` |
| 首屏 | 视觉焕新后 LCP 不比 v1.16.0 差 >5% | 前后各 3 次取中位数 |

## 5. 分轮交付与预估改动量

| 轮次 | 内容 | 文件 | 行数 | 版本 |
|---|---|---|---|---|
| R1 | 追加区二次 `:root`（全部 token 覆盖 + 4 个新 token）、`.panel` / `.panel::before` / `.panel.is-raised` 换哑光 | `css/style.css` | ~130 | `--minor` → 1.17.0 |
| R2 | `.chip` / 主按钮实心化 / 行 hover / sticky 表头底 / 进度条 / tabular-nums | `css/style.css` | ~110 | 1.17.1 |
| R3 | 动效收敛（3 删 2 降频）、`reduced-motion` 合并、移动端 blur 降级、色值残留清理（仅 CSS 内高频 28 处） | `css/style.css` | ~60 + 3 处原位覆盖 | 1.17.2 |

- **总计**：CSS 追加 ~300 行，JS 0 行，HTML 0 行；**0 新增依赖**。
- **工时**：R1 1.5h / R2 1.5h / R3 1.5h + 每轮验收 0.5h ≈ **5 小时**（3 轮，每轮独立走角色四验收并线上核对）。
- **风险等级**：**中低**。主要风险是 R2 的组件特异性（`.chip.is-primary` 有多处派生规则）与 R3 删动画后个别入场态残留 `opacity:0`；对策：每轮只在末尾追加、不删原规则，删动画用同选择器 `animation: none` 覆盖，逐断点截图对照。
- **回滚**：每轮 `git revert` 单提交即可，视觉改动与逻辑零耦合。

---

# 专项二：Windows 桌面端改造（Tauri 2.x）

**目标**：`.msi` 安装包；接口走原生直连，从根上消灭"同步失败：实时接口没连上"。网页版零改动、Pages 链路保留。

**关键判断（已核实代码）**：`js/app.js` 的 `resolveApi()` 在静态托管上**先探测同源 `/api`**（`probe(location.origin + '/api', 2000)`），命中即整站走实时。Tauri 在 Windows 上页面源是 `http://tauri.localhost`，`hostname` 不是 `localhost`，因此**天然走静态分支并探测 `http://tauri.localhost/api`**。只要我们在 WebView 里把这一族请求重写到本机 Rust 反代，**前端一行都不用改**——这是整个方案不侵入的支点。

## 1. 目录结构

```
F:\Manus\aim\evxl-dashboard\
├─ index.html / css / js / data / assets        ← 共用前端，原样不动
├─ src-tauri\
│  ├─ tauri.conf.json        窗口 / bundle / msi / CSP 配置
│  ├─ Cargo.toml             依赖：tauri 2, tokio, axum 0.7, reqwest 0.12
│  ├─ build.rs               tauri-build
│  ├─ prepare.mjs            把前端拷进 dist-tauri/（打包专用，不碰 tools/）
│  ├─ icons\                 icon.ico / 32x32 / 128x128 / 128x128@2x
│  └─ src\
│     ├─ main.rs             入口：动态端口起反代 → 建窗口 → 注入 init 脚本
│     ├─ proxy.rs            axum 路由 + reqwest 上游转发
│     └─ init.js             注入到 WebView 的 fetch 重写（字符串常量嵌入）
├─ dist-tauri\               构建产物（.gitignore）
└─ target\                   Rust 编译产物（.gitignore）
```

一处**超出白名单**的动作需你确认：新增 `src-tauri/prepare.mjs`（打包时复制 `index.html`/`css`/`js`/`data`/`assets` 到 `dist-tauri/`）。替代方案是 `frontendDist: ".."`，但那会把 `.git`、`dist-netlify` 一起打进包（体积 +数百 MB），不推荐。

## 2. 核心配置

**tauri.conf.json（要点）**

```json
{
  "productName": "EVXL 实力数据台",
  "identifier": "app.kiryugit.evxl",
  "version": "1.17.2",
  "build": { "frontendDist": "../dist-tauri" },
  "app": {
    "windows": [{
      "title": "EVXL 实力数据台",
      "width": 1440, "height": 900,
      "minWidth": 1000, "minHeight": 680,
      "resizable": true, "center": true,
      "dragDropEnabled": false
    }],
    "security": {
      "csp": "default-src 'self'; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self' http://127.0.0.1:* ipc: http://ipc.localhost"
    }
  },
  "bundle": { "active": true, "targets": ["msi"], "icon": ["icons/icon.ico"],
    "windows": { "wix": { "language": ["zh-CN"] } } }
}
```

- `dragDropEnabled: false`：否则 WebView 吃掉 HTML5 拖拽，影响设置抽屉里的任何拖放交互。
- `script-src 'unsafe-inline'`：前端在 `index.html` 内有内联脚本，保持现状，不为此改前端。
- `version` 与网页版同号，便于"功能一致性"对账。

**Cargo.toml 依赖**：`tauri = { version = "2", features = [] }`、`tokio = { version = "1", features = ["rt-multi-thread","net"] }`、`axum = "0.7"`、`reqwest = { version = "0.12", features = ["rustls-tls","stream","gzip"], default-features = false }`。rustls 而非 native-tls，免 OpenSSL。

## 3. 接口直连兼容方案（不改前端）

**链路**：WebView 的 `fetch('/api/…')` → 注入脚本改写到 `http://127.0.0.1:<port>/api/…` → Rust axum 收到 → reqwest 带上干净头访问上游 → 回灌。

| 前端请求 | Rust 侧上游 | 处理 |
|---|---|---|
| `/api/ratings/*`、`/api/player-search`、`/api/…` | `https://api.evxl.app/*`（剥掉 `/api`） | 透传 query；**删除** `Origin` / `Referer` / `Cookie`；`UA` 固定 `EVXL-Desktop/<ver>` |
| `/api/steam/id/<name>?xml=1` | `https://steamcommunity.com/id/<name>/?xml=1` | 同 `_redirects` 语义，返回 XML，`Content-Type: text/xml` |
| `/kvk/*` | `https://kovaaks.com/webapp-backend/*` | 桌面端可让 benchmark 档位也实时（网页版仅本地服务有） |
| `/__evxl_ping` | 本地回 `{"mode":"proxy"}` | 兜底：以防将来前端在 `localhost` 分支上探测 |
| 其他静态资源 | `tauri://` 自身 | 不经过代理 |

**为什么能解 CORS**：请求由 Rust 发出，没有浏览器 `Origin`，`api.evxl.app` 不会 403；WebView 侧看到的是同源 `127.0.0.1`（且 `connect-src` 已放行），也就没有预检。这正好绕开了实测到的"带外部 Origin → 403"根因。

**注入脚本（init.js，约 25 行）**：

```js
(() => {
  const BASE = 'http://127.0.0.1:__PORT__';
  const native = window.fetch;
  window.fetch = function (input, init) {
    try {
      const u = typeof input === 'string' ? input : (input && input.url) || '';
      if (u.startsWith(location.origin) && new URL(u).pathname.startsWith('/api')) {
        return native.call(this, BASE + u.slice(location.origin.length), init);
      }
    } catch (e) {}
    return native.call(this, input, init);
  };
})();
```

- 只拦截 `location.origin + '/api'`，不碰其他请求；XHR 不需处理（前端统一用 `fetch`）。
- `__PORT__` 由 Rust 在窗口创建前替换为实际端口（`TcpListener::bind("127.0.0.1:0")` 后取 `local_addr().port()`，避免端口冲突）。
- 通过 `WebviewWindowBuilder::initialization_script()` 注入，**页面加载前**生效，`resolveApi()` 首次探测即命中。

## 4. 分阶段交付路径

| 阶段 | 内容 | 产出 | 工时 |
|---|---|---|---|
| **D0 环境** | 装 Rust（rustup + MSVC toolchain）+ VS Build Tools（C++ 生成工具）。当前 `rustc`/`cargo`/`vswhere` 均缺，是唯一硬前置 | `cargo -V` 可执行 | 1–3h（含下载） |
| D1 骨架 | `prepare.mjs` → `dist-tauri/`；Tauri 空壳能开窗、能加载六屏（此时 `/api` 未接，走快照） | `cargo tauri dev` 起窗 | 2h |
| D2 直连 | `proxy.rs` + 端口注入 + `init.js`；六屏全实时，`/api/steam/id` 可解析昵称 | 关掉本机代理也能同步 | 3h |
| D3 打包 | 图标、`bundle.targets: ["msi"]`、`cargo tauri build` → `target/release/bundle/msi/*.msi`；装到干净机验证 | 可分发 `.msi`（预估 6–9MB） | 2h |
| D4 体验 | 窗口尺寸/位置记忆、外链走系统浏览器（B 站搜索、evxl 主页）、`steam://` 协议放行、单实例 | 日常可用 | 2h |
| D5 验收 | 下方验收清单逐项过 + 文档（README 新增「桌面版」小节） | 报告 | 1h |

**合计 11–13 小时**（不含 D0 下载等待）。

## 5. 验收标准

1. **无代理**：系统代理全关，填 `76561198830211513` → 8 秒内出真实数据，状态栏不出现「直连 evxl 接口」以外的降级提示，控制台 0 Error。
2. **代理在线**：本机 `127.0.0.1:12450` 开着也不影响（走本地回环，不经系统代理）。
3. **昵称解析**：输入 `kiryuz` → 正确换成 SteamID64（走 `/api/steam/id`），不报 403/404。
4. **功能对齐**：六屏全开、设置抽屉 `D`/`Esc`、分享出图、场景名单击复制 / 长按 B 站、Steam 打开链接 —— 与网页版 v1.17.x 逐项一致。
5. **安装包**：双击 `.msi` 安装成功、开始菜单有图标、控制面板可卸载且无残留目录；安装后断网启动不白屏（走快照）。
6. **性能**：冷启动到首屏 ≤ 2.5s（机械盘放宽到 4s）；常驻内存 ≤ 220MB；窗口 1440×900 下 375 断点模拟无横向滚动。
7. **零回归**：GitHub Pages 线上版本号、CSS、JS 三项核对仍命中（桌面端改动不影响网页链路）。

## 6. 风险点

| 风险 | 影响 | 对策 |
|---|---|---|
| Rust + MSVC 工具链未装，下载 2–6GB | D0 可能卡住半天 | 先跑 D0 再排后续；MSVC 只勾"使用 C++ 的桌面开发"最小集 |
| 无代码签名证书 | 首次运行触发 SmartScreen"未知发布者" | 自用可接受；文档写明"更多信息→仍要运行"；后续可上 EV 证书 |
| `api.evxl.app` 若按 UA/IP 限流 | 桌面端并发高时可能 429 | 反代内加 200ms 退避 + 单飞（同一路径 500ms 内合并请求），不新增依赖 |
| 源变化导致本地数据不继承 | 浏览器里 `evxl.accounts.v1` 等 12 个键不会带进桌面端 | 文档写清；如需迁移，后续做一次性导入（读剪贴板 JSON），不改存储键 |
| Tauri v2 API 细节漂移 | 编译期报错 | 锁 `tauri = "2"` + `Cargo.lock` 提交；只用稳定 API（窗口构建、初始化脚本） |
| 打包把 `.git`/`dist-netlify` 卷进去 | 包体暴涨 | 用 `prepare.mjs` 白名单复制，不用 `frontendDist: ".."` |
| macOS 分支误判（`tauri://localhost` hostname 是 `localhost`） | 只在 Mac 上会出现，本项目仅 Windows | 反代额外实现 `/__evxl_ping` 兜底 |

**工作量 / 风险小结**：专项二 **11–13h + 环境 1–3h**，**风险等级：中高**（外部工具链是主要不确定性，业务代码风险低——因为前端零改动）。

---

# 汇总

| 专项 | 工时 | 风险 | 改动面 | 依赖前置 |
|---|---|---|---|---|
| 一、全站视觉焕新 | ≈5h（3 轮） | 中低 | 仅 `css/style.css` 追加 ~300 行 | 无 |
| 二、Windows 桌面端 | 11–13h + 环境 1–3h | 中高 | 新增 `src-tauri/`，前端零改动 | Rust + VS Build Tools |

**暂停点**：以上为完整方案，尚未修改任何代码、未创建 `src-tauri/`、未安装任何工具链。等你确认后，按「专项一 R1 → 验收上线 → R2 → R3 → 稳定观察 → 专项二 D0」的顺序推进。