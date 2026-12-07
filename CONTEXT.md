# 开发上下文

这份文件记录**为什么这么做**和**哪里会炸**，不是使用说明。使用看 `README.md`。
内容整理自 2026-12-04 / 12-05 两天的开发记录，去掉了临时调试细节。

---

## 一、三种运行模式（按能力排序）

| 模式 | 怎么开 | evxl 评分 | benchmark 档位 |
|---|---|---|---|
| 本地服务 | 双击 `start.bat`（`node server.js`） | 实时（`/api` 代理） | 实时，153 个全量（`/kvk` 代理） |
| Pages + 自定义代理 | 部署 `deploy/cloudflare-worker.js`，地址填进设置面板 | 实时 | 实时 |
| GitHub Pages | 直接打开网址 | **快照** | 快照里烤进去的热门 12 个 |

`file://` 双击也能开，读 `data/snapshot.js`，两种数据都是快照。

---

## 二、跨域真相（别再试直连）

- `api.evxl.app` **只放行 `localhost`（任意端口）和 `evxl.app`**。
  `https://kiryugit.github.io` → 403，`file://`（null origin）→ 403，`127.0.0.1` 也会被拒。
  2026-12-06 复测确认。
- `kovaaks.com/webapp-backend/**` **只允许 kovaaks.com 自己调用**，任何第三方来源都会被拦。
- 结论：浏览器端不存在"直连拿到实时数据"这条路。曾经的 `mode=direct` 分支在 github.io 上必然失败。

---

## 三、数据源

| 用途 | 接口 |
|---|---|
| 模型参数 / 榜单锚点 / 标签定义 | `/ratings/kovaaks/meta` |
| 四项总评 + kind + label | `/ratings/kovaaks/player?playerId=` |
| 成绩明细 | `/ratings/kovaaks/player/results?playerId=` |
| 实际分数 | `/ratings/kovaaks/player/scores?playerId=&leaderboardIds=`（**每批 ≤50 个**） |
| 场景积分锚点 | `/ratings/kovaaks/scenarios`（2307 行） |
| benchmark 清单与热度 | evxl 前端包的静态数组（153 个）+ `/api/views/benchmarks` |

账号：`KiryuZ` = `76561198204010675`，game = `kovaaks`。

---

## 四、评分模型（已用 237 条成绩反推验证）

```
careerPoints ≈ pointsForFirst × 名次^(-0.32)      // 实测 0.314–0.328
Experience   = Σ careerPoints
Peak         = Σ careerPoints × 100 × 0.86^(排序序号)
Avg Perf     = Experience ÷ 已打场景数
Versatility  = 六领域 Top% 平均（未打领域按 100% 计）
```

meta.model 关键参数：`playerC=1`、`scenarioC=0.25`、`ratingC=0.3`、`rounds=24`、`minScenarios=16`。
`skillDecay=0.86`。

---

## 五、KovaaK benchmark 接口的三个坑

1. **`score` 是显示值的 100 倍**（`1446300` 对应 `14,463`），而 `rank_maxes` 是显示值。不除会全部判成满档。
2. **category key 带尾随空格**用来区分同名子分类（`Speed` 与 `Speed `），必须按定义表顺序映射，不能按 key 名匹配。
3. **两种返回形态**：Viscose 直接给 14 个子分类；Voltaic 只给 3 个顶层分类，要按定义表的
   `scenarioCount` 顺序切分场景。代码里是三分支自适应。

其它：
- 用假 steamId `00000000000000000` 也能拿到完整场景结构（无成绩时用）。
- `benchmarkId` 必须用真实 id（定义表 `difficulties[].id`，如 `2335`），用 `1` 会 404。
- 一键开图：`steam://run/824270/?action=jump-to-scenario;name=<encodeURIComponent(场景名)>;mode=challenge`
- 整个播放列表：`steam://run/824270/?action=jump-to-playlist;sharecode=<sharecode>`

---

## 六、部署

- 仓库 `Kiryugit/aim-stats`（公开），分支 `main`，Pages 用 branch + `/ (root)`，legacy 构建。
- `.nojekyll` 必须随仓库提交，否则 `_` 开头的路径会被 Jekyll 吃掉。
- 快照由 `.github/workflows/refresh-snapshot.yml` 每 6 小时重抓并提交。加新账号要改
  `data/accounts.json` 再手动跑一次 workflow。
- 快照体积随账号数线性增长：单账号约 1.1MB，两个账号 1.4MB。
- 底栏正中的版本号来自 `index.html` 里两行 meta：`evxl-version` / `evxl-built`。
  **每次改动提交前跑一次 `node tools/version.mjs`**（补丁号 +1；加功能用 `--minor`，
  大改版用 `--major`，要指定就 `--set 1.4.2`），它会把版本号和当前时间一起写进去。
  页面只读这两行，不读 git 信息 —— 所以忘了跑脚本，底栏就会一直停在上一个版本。

### 推送通道（2026-12-06 实测）

- 正常路线：本机 DNS 把 `github.com` 打到黑洞，必须走 `gh-tunnel.js`（127.0.0.1:8899，
  把自己的 CONNECT 头剥掉再转发，别原样灌给 GitHub），然后
  `git -c http.proxy=http://127.0.0.1:8899 push origin main`。
- **但 github.com:443 会被整段掐掉**（`schannel: server closed abruptly` / `failed to receive handshake`），
  而 `api.github.com` 一直通。这时用 GitHub REST API 手动造一个提交，tree 用本地 `git rev-parse HEAD^{tree}` 校验：
  `POST /git/blobs`（内容用 `git cat-file blob HEAD:<path>` 取，保证是仓库里的 LF 版本）→
  `POST /git/trees`（带 `base_tree`）→ `POST /git/commits`（parent = 远端 head）→ `PATCH /git/refs/heads/main`。
  **判断是否成功的方法**：API 返回的 tree sha 要和本地 `HEAD^{tree}` 完全相等。
- 副作用：远端多了一个新 sha，本地 `main` 仍停在自己的提交上（tree 相同、parent 相同，只是元数据不同）。
  等 github.com 恢复后先 `git fetch`，再 `git reset --hard origin/main`，两边就一致了。

---

## 七、布局约定（一屏化的关键数值）

> **2026-12-06 起：总览页不再追求一屏。** 总览改成正常长页（`#scr-overview { display:block }`，
> 块与块之间允许往下滚），下面这些 `calc(var(--vh) - N)` / `.is-tight` / flex 分配高度的写法只对
> **训练 / 结构 / 成绩 / 趋势**四页有效。当初为了"五个页签都正好一屏"把总览压成 flex 三栏 + 内部滚动，
> 结果是主区一紧就压字、名次阶梯的数字叠在一起，所以这条硬约束在总览上作废。

这些数字是量出来的，不是猜的，改之前先看原因：

- 内部滚动区的最大高度一律写成 `calc(var(--vh) - N)`，**不要写 100vh**：
  `--vh` 在支持的浏览器里是 `100dvh`（手机地址栏伸缩时跟着变），不支持才退回 `100vh`。
- `.wb-main .tr-list { max-height: calc(var(--vh) - 335px) }` —— 900px 视口实测刚好一屏。
  250/290 都会溢出，因为 `.main` 还有 26px 上 + 40px 下 padding。
- 技能页用 `calc(var(--vh) - 505px)`，**不能**沿用训练页的 335，否则"3 个动作"整块被裁。
- 矮屏（`max-height: 800px`）左右两栏都要内部滚动，否则左栏固定高度压不动。
- `≤1180px` 回退单列堆叠，列表取消高度限制。
- `.main.is-tight` 收掉底部 40px padding —— 这是 5 个页签从"差 30~60px"到"正好一屏"的开关。
- `.tr-list` 是 grid，容器有富余高度时行会被 stretch，必须 `align-content: start`。
- 毛玻璃只有三档 token：`--blur-hud`（顶栏 / 底栏 / toast，12px）、`--blur-panel`（面板，9px）、
  `--blur-overlay`（设置抽屉，20px）。值里自带 `blur()`，因为整条属性都用 `var()` 填。
  面板那层别删：`--panel` 只有 2.8% 白，全靠这 9px 把漂移的网格糊掉，删了会看到网格线横穿卡片。

---

## 八、术语与分档（方向容易搞反）

**提升空间**（衡量"现在练得够不够"，不是"能多拿多少分"）：

| 档 | 阈值 | 颜色 |
|---|---|---|
| 大 | Top% > 5% | 绿（该练） |
| 中 | 1% < Top% ≤ 5% | 黄（可冲） |
| 小 | Top% ≤ 1% | 红（够用） |
| 冲前十 | Top% ≤ 1% 且名次 > 10 | 青（分数够但仍要练） |

未打过的场景一律算"大"。排序按 Top% 降序，最该练的排最前。

**熟练度**（绝对 Top%，不与别人比）：≤0.5% 较好 · 0.5–1.5% 中等 · >1.5% 不足。

**强度条**是相对自己最强领域归一化的：`log10(100/Top%) ÷ max`。
早期用 `100 - topPercent` 会让 Top 0.13% 和 Top 4.0% 的条几乎一样长，视觉上误导成并列第一。

---

## 九、已知坑

- **上游会抖**：`api.evxl.app` 每 10~20 分钟返 502，持续几十秒。回归测试前先探活
  `meta` / `player` / `player/results` 三个接口全 200，否则大概率白跑。
- **日志里出现过 `127.0.0.1` 静态模式整页失败**：`apiGet()` 的 catch 回退调 `snapGet()` 时快照还没加载
  （`loadSnapshot()` 靠 `<script>` 注入），`window.EVXL_SNAPSHOT` 是 undefined。修复是回退前先 `await loadSnapshot()`。
- **`String.replace(a, b)` 只替换第一处**，批量替换要用 `split(a).join(b)`。
- **`kvkProgress()` 遇 404 不要立刻 `return null`**，会绕过快照兜底；要记 `sawNotFound` 试完全部来源再回退。
- **静态托管上不要探测 `/__evxl_ping` 和 `/kvk/*`**，必然 404 留一堆控制台报错，只在 localhost 上探测。
- **git 走沙箱代理连不上 github.com**（`api.github.com`、`codeload`、`*.github.io` 正常）。
  需要 `export -n http_proxy https_proxy HTTP_PROXY HTTPS_PROXY` 后直连。
- **判断 `git fetch` 是否成功不能用管道**：`if git fetch | tail -3; then` 的退出码是 `tail` 的，恒为 0，
  曾因此把三个文件 reset 回旧版本。要 `git fetch > log 2>&1; echo $?`。
- 本地跑快照脚本要 `env -u http_proxy -u https_proxy node tools/snapshot.mjs`，代理会挡 Node 的 fetch。

---

## 十、验证方式

不要靠截图猜布局，用 CDP + Node 量：

- 几何：`getBoundingClientRect()` 相对 `.main` 的 top/bottom，一眼看出哪块越界。
- 回归指标：`needsScroll`（是否一屏）、`tinyText`（<10px 文本数）、`clipped`（截断数）。
  **总览页现在允许纵向滚动**（`needsScroll` 对它不再算失败），另外四页目标仍为 0。
- 三种模式都要过一遍：`localhost:8787` 代理模式、假域名模拟 Pages、`file://` 双击。
- 控制台必须零报错。

---

## 十一、首访引导与账号（v1.3.0）

- `DEFAULT_CFG.playerId` 是空串，`loadAccounts()` 的 fallback 是 `[]`。
  **任何人（包括站长）的数据都不进默认配置**，`boot()` 发现账号为空就显示 `#welcome` 全屏引导层，
  并且不读缓存、不 `resolveApi()`、不 `sync()` —— 否则引导层底下会闪一下上一个人的数据。
- 站长的号在常量 `OWNER_ID` / `OWNER_NAME`，只由「算法 → 关于」的按钮（`#method-owner`）和引导页页脚按钮调用。
- 解析链：`parsePlayerRefEx()`（纯函数，认 17 位数字 / `/u/<id>` / `/profiles/<id>` / `/id/<vanity>` / 裸昵称）
  → `resolveVanity()`（依次试 `cfg.proxyUrl`、`PUBLIC_RESOLVER`、`/api`）→ `addAndOpen()` → `switchAccount()`。
- `PUBLIC_RESOLVER = https://evxl-proxy.kiryuzzz.workers.dev`，它的 `/steam/id/<名字>` 抓
  `steamcommunity.com/id/<名字>/?xml=1` 里的 `<steamID64>`。**本机直连 steamcommunity 会被重置**（curl 35），
  所以本地调试只能走 Worker，别以为是代码错。
- 截图注意：`.welcome` 用了 `backdrop-filter`，内置浏览器截图会**整层不绘制**（DOM/AX 都正常、几何也对）。
  截图前先注入 `*{backdrop-filter:none!important;animation:none!important;transition:none!important}`。

## 十一之二、静态站/本地两条线（v1.3.4 / v1.4.0）

- `resolveApi()`：`isStatic`（http 且非 localhost）探测不到同源 `/api` 就**直接认命走快照**，
  不再试直连 —— `api.evxl.app` 对 `github.io`、`file://`（Origin: null）都返回 403，等 3 秒纯属折磨。
- `apiGet()` 的 catch 里，静态站且快照也没这个号时，把 `state.api` 切成 `{base:null, mode:'snapshot'}`
  再抛「这个账号不在静态快照里」，这样 `emptyState()` 的出口面板才命中；
  只在 `mode==='snapshot'` 上判断会漏，因为失败时 mode 还停在 `direct`。
- `启动.bat` 是正式入口（`start.bat` 只是转调它）。之前界面文案写「启动.bat」但仓库里只有 `start.bat`，用户会找不到。
- **这台机器上没有 Node.js**（真实 PATH 里只有 Python 3.13）。所以 v1.4.0 加了 `server.py`：
  纯标准库实现，接口与 `server.js` 一一对应（`/api/*`、`/kvk/*`、`/api/steam/id/*`、`/history`、`/__evxl_ping`、静态文件）。
  `启动.bat` 的探测顺序是 `py -3` → `python` → `node` → 提示装 Python。
- **`.bat` 必须存成 GBK（cp936）**。Write 工具默认写 UTF-8，cmd.exe 按 GBK 解析，
  中文注释会把脚本撕成 `'EVXL' is not recognized` / `'ho' is not recognized` 这种乱码报错 ——
  现象很怪，但原因就是这个。用 `[System.IO.File]::WriteAllText(path, text, Encoding.GetEncoding(936))` 写。
- **静态资源必须带 `?v=` 版本参数**（`tools/version.mjs` 自动改写 `href/src`）。
  GitHub Pages 对 js 给 `max-age=600`，不带版本号升级时用户会拿到「新 HTML + 旧 JS」，改动静默失效 ——
  本轮就在这上面浪费了两轮，以为是逻辑没生效。

---

## 十一之三、历史快照的粒度（v1.5.0）

- `snapshotOf()` 现在多带两个字段：`day`（本地日期 YYYY-MM-DD）和 `perScenario`（场景名 → 分数）。
  分数是 `ensureScores()` 异步补的，所以 `sync()` 里补完还要 `attachScenarioScores()` 回填一次。
- 去重键从「时间戳」改成「账号 + day」，服务端（py/js 两份）同键**原地替换**，前端 `pushHistory()` 同日替换最后一条。
  以前按时间戳追加，连点三次同步就三条同分钟记录，趋势图全是毛刺；实测现在点 3 次仍是 1 条/天。
- 老记录没有 `day`/`perScenario`，按 `t` 的前 10 位当日期兜底；它们不会参与场景级趋势。

## 十一之四、仓库瘦身（v1.5.0）

- `data/snapshot.json`（1.39 MB）是生成器的中间产物，和 `snapshot.js` 内容完全一样 —— 已移出版本库并 gitignore。
  `tools/snapshot.mjs` 的增量模式在没有 json 时改从 `snapshot.js` 里抠 JSON，CI 上照常能只更新单个账号。
- `dist-netlify.zip`（625 KB）是当初交付给用户的打包产物，误提交进了仓库，已移除。仓库体积 4.1 MB → 2.1 MB。
- `tools/audit.mjs`：扫「声明了但没人调用」的函数 + CSS 里从未出现的类名。当前 app.js 已清零。

---

## 十一之五、导航从 7 格收到 5 格（v1.6.0）

- 一级页签：总览 / 结构 / 成绩 / 训练 / 趋势。`TAB_IDS` 仍含 `method`（路由能到达），`NAV_IDS` 只有 5 个（数字键 1–5）。
- 「提升 PLANNER」并进训练页，成为第三个视图（`state.ui.train.view = 'plan'`），复用 `plannerHtml()`，
  渲染目标改成 `#scr-train`；`#scr-planner` 这个 section 已删。老链接 `#/planner` 在 `tabFromHash()` 里映射成训练页的计划视图。
- 「技能」改名「结构 STRUCTURE」，页内删掉那份重复的实力雷达（总览和训练各有一份），保留最强/最弱/全面性三格 + 7 技能 / 3 动作 / 领域明细 / 细分标签。
- 「算法」从导航撤掉，入口移到设置面板「说明 → 算法怎么算的 →」，页内加了「← 返回总览」。
  在 method 页时高亮「总览」当锚点，否则顶上一格都不亮。
- 窄屏（≤1040px）导航只留中文，否则 5 格也挤不下（`.tab { font-size: 0 }` + `.tab .cn` 复原，是个老办法但有效）。
- ~~CSS 里还留着几条 `#scr-planner ...` 的选择器~~ —— v1.9.0 已删（16 行，确认没有对应 DOM）。

---

## 十一之六、场景矩阵与今日清单（v1.7.0 / 竖版卡 v1.8.2）

- 纯函数（`core.js`，都有回归测试）：`scenarioTrend(history)` 把带 `perScenario` 的快照摊成"场景 × 天"，
  算出 last / best / pct / **flat（平台期：≥3 个点、最近 3 次波动 <1%、没刷新最好）**；`dailyPlan(rows, kinds, trend)`
  给已打场景打分：短板领域命中 0.4（双命中 0.55）+ 平台期 0.3 + 离个人最好 0–3% 0.2 / 3–8% 0.1 + Top% >1% 0.1。
- 领域中文名由 app 侧传 `S.areas()` 的 `cn` 进去 —— `core.js` 里的 `KIND_CN` 只覆盖四项总评，不含 7 个领域。
- 趋势页顶部「场景矩阵」：≥2 天才显示走势线和变化列，1 天时按场景名排、判断列写"基线"；
  默认只列 12 个，展开状态存在 `state.ui.hist.matrixAll`。
- 训练页顶部「今日训练清单」：5 个场景，目标 = 破个人最好，破过了就 +3%；勾选写 `localStorage['evxl.planDone.v1']`，
  键是 `playerId|YYYY-MM-DD`，只保留最近 10 天。
- **踩过的坑（很重要）**：`sync()` 里 `pushHistory()` 用的是当时的快照，而那会儿 `ensureScores()` 还没跑完，
  写进去的记录 `perScenario` 是空的；等分数异步补齐时又只回填"最后一条"，于是趋势页永远显示"只有 1 天"。
  修法是：`sync()` 里先 `await ensureScores()` 再 `buildSnapshot()`；`buildSnapshot()` 顺手带上 `perScenario`；
  回填逻辑抽成 `hydrateLastScenario()`，`scenarioMatrixHtml()` 渲染前也调用一次（不会递归重画）。
- `attachScenarioScores()` 只在真补到东西时才 `renderHistory()`（否则会和渲染互相触发）。

---

## 十一之七、竖版分享卡 1080×1920（v1.8.0）

- `share.js` 里 `drawBackground(ctx, accent, w, h)` / `drawRadar(..., scale)` / `drawCard(..., accent, s)` 都加了缩放参数，
  默认 1 时横版行为完全不变；`drawRadar` 的边界 clamp 改成读 `ctx.canvas.width`，竖版加宽才不会被裁。
- `renderPortrait(data)`：`PW=1080, PH=1920, M=64`。头部 120 / 名字 232 / meta 286；四项总评 2×2 从 y=330 起、
  卡高 205、间距 24、`s=1.2`；雷达 `cy=1090, R=235, s=1.35`（**上边要留 ~75px 给 "Static" 标签，否则压到第二排卡片上** —— 第一次就是撞在这）；
  今日清单标题 y=1436、行高 60、共 5 行（到 1788）；页脚线 `PH-132`，两行站点与 stamp。
- 竖版不画动作图例：雷达下方到清单之间没有空间，且 4 个动作在结构页已经讲清楚。
- app 侧拆成 `shareData()` + `shareCanvas()` + `sharePortraitCanvas()`（竖版额外传 `plan: C.dailyPlan(...).items` 与 `site`）；
  设置面板「数据」组有 `#dbg-share-portrait` 按钮，导出文件名在横版基础上加 `-竖版`。
- 竖版卡涉及的都是 canvas 绘制，改完必须用独立预览页（`tools/portrait-preview.html`，临时文件，提交前删）+ 假数据截图核对，
  不要拿站点整页截图去量：内置浏览器对 `position:fixed` 的 canvas 覆盖层不绘制，也截不到。

---

## 十一之八、总览页改版（v1.9.0）

判断依据：同一个数字在上面四张总评卡里已经写过一遍，往下又用图/表再写一遍；四张卡又是同一模板套
四种量纲（分 / 名次 / 指数）。所以改版的思路是**去重复、把口径说清**，不是换皮。

- **01–06 编号全部去掉**：编号没有步骤含义，只是历史遗留，反而增加噪音。面板标题改
  「中文 + `.pt-en` 英文小字」（`名次门槛 THRESHOLDS`），靠字号和留白分层。
- **名次阶梯 → 名次门槛表**（`tbl-ladder`）：原来四张 268px 宽的 log 小图，六档刻度 + 当前值互相压字，
  宽屏也救不了。现在是 4 行 × 5 列：指标 / 当前 / 名次（+Top%）/ 下一档（#名次 · 所需分数）/ 还差（↑涨 ↓要降）。
  数据直接取 `C.ratingCards(p, meta)` 的 `milestone` 与 `gapToMilestone`，不再单独调 `C.rankLadder`。
- **名次分布只留色块条**：柱状图跟色块条讲同一件事，柱子还没有 y 轴刻度（看着像缺数据）。现在图例是
  「色块 · 区间 · 数量」三列对齐。
- **技能配色说明压成一行**（`glow-inline`）：原来独占一个「配色 · 技能」面板；现在是 05 面板底部一行小图例。
- **专精与短板**：`.stat-row.is-compact .stat .k` 有 `nowrap + ellipsis`，四个字就被裁成「最弱细—」。
  改成 `.spec-grid / .spec-cell`，标签独立一行、值允许换行（`overflow-wrap:anywhere`）。
- **版面**：`ov-main` 两列（雷达+分布 / 门槛表+集中度），`ov-bottom` 两列（专精 / 成绩表，成绩表取前 10 条）。
  `≤1180px` 退单列。
- **口径统一**：`heroCard` 里 `msNote` 从「冲击 #100 还需 2,284」改成「到 #100 还差 2,284 分」，四张卡同一句话、同一单位。
- **改写实现**：新规则全部追加在 `style.css` 末尾、带注释，用 `!important` 覆盖前面为压缩高度写的
  `flex` / `min-height`。旧规则没删（其它页还在用 `.ov-panel`），但 `#scr-overview` 下已被覆盖。
- **踩坑**：雷达 SVG 是 `width:100%` 的，放进宽栏会被拉成一张巨图（字号跟着放大）。必须包一层
  `.radar-wrap{max-width:560px;margin:0 auto}`。

---

## 十一之九、输入格式说明弹层（v1.10.0）

- 起因：设置面板账号区原来那行 `.note` 把四种写法（含两条 17 位 URL）塞进一行，换行四次，
  中间还被省略号截成 `steamcommunity.com/profiles/7656…`，等于没讲清楚。
- 现在正文只留一句「支持 SteamID64、Steam 资料链接、evxl 链接」+ 一枚「写法说明」chip（`#dbg-id-help`）；
  引导页那行小字末尾多一个「能看到哪几种写法？」文字按钮（`#wl-fmt`）。两个入口都开同一层 `#idhelp`。
- 弹层结构：`.sheet > .sheet-mask + .sheet-card`，`<dl class="fmt">` 四行 = 左标签 / 右 `<code>` 例子 + 一句限制。
  `code` 用 `overflow-wrap:anywhere`，所以长 URL 是换行不是截断（这次的教训就这一条）。
- 交互：`bindIdHelp()` 里绑开关；**Esc 用捕获阶段 + `stopPropagation`**，否则会把引导页一起关掉。
  `z-index: calc(var(--z-overlay) + 10)`，压过引导页（两者原本同为 90，靠 DOM 顺序也能赢，但别赌这个）。
- 关弹层后焦点回上一个触发按钮；`hidden` 属性控制显隐（`.sheet[hidden]{display:none}`）。

---

## 十一之十、页签点了不跳转（v1.10.4）

- 现象：点顶栏任一页签，高亮（下划线）跟着走，内容却一直停在总览。
- 根因不是事件没绑上，是 CSS：v1.9.0 为「总览不再一屏化」写了一行
  `#scr-overview { display: block !important; }`。而 `.screen` 正是靠 `display:none` 隐藏非当前页，
  这条 `!important` 把总览钉成常显，加上它在 DOM 里排第一，就把后四页整块盖住了。
- 修法：改成 `#scr-overview.is-active { display: block; }`，并在原处留注释：这里不许再写 `!important`。
  **教训：`!important` 只配用来压第三方样式，压自家布局规则一定会埋雷。**
- 顺手加固 `switchTab()`：
  - 入参先收敛（去掉历史遗留的 `tab-` 前缀）+ 白名单校验，任何调用方传错都退化成「什么也不做」而不是半途失败；
  - 页签点击 `data-tab` 缺失时用 `id.replace(/^tab-/,'')` 兜底；
  - 换页同时把 `#main.scrollTop` 与 `window.scrollY` 归零（将来改成整页滚动也不会失灵），
    **同一页签再点一次回顶部**（长页滚到底再点，没反应会让人以为坏了）；
  - `ensureScores()` / `ensureScenarios()` / `loadBench()` 包 try/catch + toast，
    数据加载抛错不会再出现「高亮切了、内容空着」。
- 验证口径：逐个点五个页签，断言 `document.querySelectorAll('.screen')` 里只有一块可见、且 hash 同步成 `#/xxx`；
  前进 / 后退、直接打开 `#/history` 深链都能落位。

---

## 十一之十一、长按跳转之后不许再复制（v1.10.5）

- 手势约定：场景名**点一下 = 复制**，**按住 0.6s = 开 B 站搜这个项目**（`#lp-tip` 倒计时条）。
- 老实现的问题：`lpSuppressClick` 是个一次性布尔，靠「松手后的那次 click」把它用掉。
  两个漏点——① 新标签页抢焦点时那次 click 根本不会回到本页，开关就一直挂着，
  把下一次真心点击吃掉（表现为「第一次点复制没反应」）；② 按住超过 1.5s 时，
  `doneTimer` 直接把长按状态清了，松手时已经没人记得这次是长按，复制又冒出来。
- 现在的口径：
  - `lpEnd()` 里按「松手时刻」记 `lpFiredAt`，并从松手开始算 `LP_BLOCK_MS = 700ms` 的封禁窗口；
  - `click` 在**捕获阶段**统一掐掉（`preventDefault + stopPropagation`），赶在 `#main` 的 `data-act` 分发之前，
    所以复制、排序、跳转一个都不会误触发；
  - `lpBlockedClick()` 一用即清，并带 700ms 过期判断 —— 绝不留到下一次点击；
  - `doneTimer` 只收提示、不再结束手势，`lp` 一定活到 `pointerup`；
  - 新的 `pointerdown` 会作废上一轮残留的封禁状态（新按下 = 新意图）。
- 自测口径（合成 PointerEvent）：短按 → click 放行；长按 0.7s → click 被拦；紧接着再点一次 → 放行；
  按住 2s → click 被拦；按住后横拖 60px → 长按取消、click 放行。

---

## 十一之十二、界面体检与分档色收敛（v1.10.6）

- 用本地 skill `ui-ux-pro-max` 过了一遍（产品 / 风格 / 图表 / UX 四类检索），结论写在 `docs/ui-audit.md`：
  产品定位 `Analytics Dashboard` → Data-Dense + Dark Mode，与现有方向一致，**不换风格**。
- 真正动手只做「同一页里两套颜色标准」这一件事：
  - `:root` 新增 `--pf-good/mid/low` + `--pf-*-rgb` 三分量（半透明叠色 `rgba(var(--pf-good-rgb), .28)` 也能跟着换）；
  - `style.css` 里 60 余处 `rgba(95,227,161,…)` / `rgba(255,193,90,…)` / `rgba(255,107,107,…)` 全部换成 token；
  - 「7 个技能 / 3 个动作」条形图从 青+琥珀+粉红 改成 绿/琥珀/红，与领域明细表同一套档（类名 `is-good/is-mid/is-low`）。
- 顺手补了键盘通路（原来只有鼠标）：
  - 雷达顶点 `<circle>` 加 `tabindex="0" role="button" aria-label`，可交互时 `<svg role="group">`（否则 `role="img"` 会把内部按钮对读屏吞掉）；
  - 领域明细行 `<tr>` 加 `tabindex="0"`；
  - `#main` 的 Enter/空格处理从「只认 `[data-act="sort"]`」扩到「所有非原生控件的 `[data-act]`」。
- 实测对比度：`--ink` 18.4、`--muted` 6.7、`--dim` 6.0、分档三色 12.3/12.4/7.2，均过 4.5；
  `--faint` 2.85 只用于装饰描边，未承载文字。

---

## 十一之十三、复制改由「松手」判定（v1.10.7）

- 病灶：v1.10.5 还是靠 click 来复制，长按跳走之后靠 700ms 时间窗吞 click。窗口是"猜"出来的：
  用户按住超过 700ms 再松手、或新标签页抢焦点把 click 延后，click 就漏过去了，复制照样发生。
- 反过来做：**复制不再等 click**，由 `pointerup` 当场判定——
  - 短按（没触发、没拖拽、按住 < `LP_GO_MS+60`）→ 立刻 `copyScene()`；
  - 长按已触发 / 拖拽 / 按住过久 → 一个字都不复制；
  - 松手时记 `lastPointerCopyAt`，随后 1500ms 内到达的 click 一律忽略，click 分支只留给键盘 Enter 与辅助技术；
  - 兜底：click 到达时若 `lp` 还挂着且 `lp.fired`（松手事件被新标签吃掉），先 `lpEnd()` 再吞掉这次 click。
- 复制逻辑收成 `copyScene(node, txt)` 一处，pointerup 与 click 共用，避免两份 toast 文案走岔。
- 合成事件实测：单击 = 1 次复制；长按 0.7s = 0；长按 2.4s = 0；拖拽 = 0；紧接着再来一次单击 = 1。

---

## 十一之十四、示例 ID 换成假号（v1.10.8）

- 「这个框能填四种东西」弹层里的示例原来是真实账号（一个 SteamID64 + 一个自定义昵称），
  等于把别人的地址印在页面上。现在统一成一眼看得出是样例的假值：
  `76561190000000000`、`steamcommunity.com/id/exampleplayer`、`beta.evxl.app/u/exampleplayer`。
- 同款替换同步到 `README.md` 与 `parsePlayerRefEx()` 的注释，避免文档里继续带着真号。
- 解析逻辑没动：四种写法照旧全认，只是示例不再是真人。

---

## 十一之十五、复制只有一条路：pointerup（v1.10.9）

- v1.10.7 之后实测仍会复制，说明 click 这条路只要存在就迟早漏：长按把新标签页顶到前台后，
  浏览器可能把这一下 click 拖到几百毫秒甚至几秒后才补派回来，任何时间窗都猜不准。
- 现在把 click 复制整段删掉：`#main` 里 `data-act="copy"` 直接 `return`，一个字节都不做。
  复制只发生在 `pointerup`，并且要同时满足三条——
  - 这次按下确实是短按（`alive <= LP_CLICK_MAX` 400ms）；
  - 没被判定成拖拽（位移 ≤ 8px）、没有触发长按；
  - 最近 1.5s 内这一页没长按触发过（`lpLastFireAt`）。
- 另外堵住一个隐蔽漏洞：同一次按住如果被派两次 `pointerdown`（触屏 + 合成鼠标），
  第二次会把计时重置成"刚开始"，松手时只剩 100ms 就被判成单击。现在按住期间的重复
  `pointerdown` 直接无视（`lp` 在、未触发、且未超过 3s 的僵尸态才允许重建）。
- 实测矩阵：单击 1 次 / 长按 0 次 / 重复 pointerdown 0 次 / 长按后 4s 补派 click 0 次 / 再单击 1 次。

---

## 十一之十六、设置面板瘦身（v1.11.0）

- 原来 5 个分组、9 个按钮、8 个复选框全摊在面板里，一屏放不下，还得滚。现在压成 4 块：
  账号 / 同步与数据 / 外观 / 算法入口，默认状态基本一屏看全。
- 只留两件"打开就要按"的事在明面上：**立即同步**、**记录快照**。其余全部收进折叠：
  添加 / 导入账号、导出（分享图 · 竖版卡 · JSON · CSV）、清理（缓存 · 历史）、自定义代理、背景动效。
- 动效 8 个勾从竖排一行一个改成两列网格，一屏看完。
- 删掉的东西：只有 `kovaaks` 一个选项的「游戏」下拉（数据源里也没第二种）、
  三段解释性长文案（数据源说明、"紧凑会缩小…"、"公式、模型参数、关于…"）、
  「说明」整组（只剩一个按钮，改成底部一条文字链）。
- 顺手把面板底色从 `rgba(5,12,18,.96)` 改成实色 `#060d13`：不依赖 backdrop-filter 也是干净的黑，
  在核显/关掉特效的环境里不会透出底下的正文。
- 所有 id 原样保留（`dbg-*`、`fx-*`），JS 一行没改。

---

## 十一之十七、分享图改成「先预览、再决定存」（v1.12.0）

- 以前点「分享图 / 竖版卡」直接把 PNG 塞进下载文件夹，想挑一张、想换个位置都没得选。
- 现在点下去先弹预览层（复用 `.sheet` 那套）：图按宽度铺满，竖版在框内滚动，底部固定两行操作——
  「在新标签打开」（拿原图，可用浏览器自己的缩放 / 右键）、「保存到下载文件夹」。
  想自己选路径就图片右键「图片另存为」，页脚那句提示写明了这一点。
- 图片走 `URL.createObjectURL(blob)`，关闭弹层时 `revokeObjectURL` 并清掉 `img.src`，
  不把已失效的 blob 留在 DOM 里。Esc（捕获阶段）只关这一层，不会连带关掉别的弹层。
- `share.js` 新增 `toUrl(canvas)`，`download()` 保留给别处用。

---

## 十二、待办

- Pages 上的实时数据依赖 Cloudflare Worker，目前是可选部署，没有默认开启。
- 站内还有几处配色不统一：7 个技能 / 3 个动作的条形图仍是青/琥珀/红的老配色，
  与领域明细表的绿/黄/红（熟练度）阈值相同但色值不同。
- 分享图现在有横版 1200×675 和竖版 1080×1920 两套，竖版带今日清单、适合小红书 / 短视频封面。
- 静态站（快照模式）读不到 `results.rows[].score`，所以清单在那里只给场景、不给目标分（`dailyPlan` 允许 score 为 null）。
## 十一之十八、JSON / CSV 也先预览（v1.13.0）

导出不再"点一下文件就落进下载文件夹"，四类导出全部先给一份能看的预览：

- 预览层从"只装图片"变成"三选一"：`#shot-stage`（图片）/ `#shot-code`（等宽原文）
  / `#shot-table`（只读表格），由 `showShotBody(kind)` 用 `hidden` 互斥切换。
  关闭时三块内容一并清空（`img.src`、`pre.textContent`、表格 `innerHTML`）。
- `showTextShot(text, name, label, mime, asTable)`：文本统一用
  `text/plain;charset=utf-8` 的 blob，这样「在新标签打开」是浏览器内联显示，
  不会因为 `application/json` / `text/csv` 直接触发下载。
- JSON：`<pre>` 显示前 200 行，脚注标注总行数、体积和"后面还有 N 行"。
- CSV：自己写了个 `csvCells()` 解析（带引号转义），摊成表头 sticky 的只读表，
  默认显示前 40 行，数字列右对齐；BOM 留在文本里给 Excel 认 UTF-8，
  渲染表格前先剥掉。
- 「保存到下载文件夹」仍是显式动作，文件名不变（`evxl-<player>-<date>.json` /
  `evxl-results-<date>.csv`）。
## 十一之十九、顶栏软化（v1.13.5）

用户截图吐槽顶栏「不美观太生硬」。原来右上角是三个同款硬边框小方框
（`10px` 大写等宽 + `3px` 圆角 + 1px 描边），和左侧纯文字的导航挤在一起，
读起来像三个默认按钮。

- 导航：去掉选中块的底色与整宽下划线，改成"中文着色 + 短下划线"，
  内边距 7→8/11px，圆角 8px 只留给悬停；英文小标仍在 >1040px 才出现。
- 操作区：分享图 / 设置 变幽灵按钮（无边框、无底色，悬停才浮出），
  整条顶栏只保留一个实心主操作「同步」（浅蓝渐变 + 深色字）；
  操作区前加一条 1px 竖分隔，和左边导航断开。
- 品牌块：标记圆角 3→8px，字距 .2em→.12em，副标题降到 `--fs-micro`。
- 顶栏底色从平涂改为自上而下的渐变 + 6% 白色发丝线，代替原来的实线边框。
## 十一之二十、设置面板重排（v1.14.x）

按「控制台式排版 + 左标签右控件」重做了一遍，只动 `index.html` 的面板段、
`css/style.css` 的 `.debug` 段和 `js/app.js` 里的面板同步函数。

- 信息架构从「6 组平铺」改成 5 块：账号 / 同步与数据 / 导出 / 外观 / 高级。
  导出从折叠提到明面 2×2；清理和代理收进「高级」。
- 组标题改成「小字标签 + 向右淡出的细线」，一组一个节奏。
- 同步与数据的长句拆成 `.kv` 键值网格：上次同步 / 数据 / 成绩 / 场景 / 历史 / 目标。
  `#dbg-note` 只留给「显示的是本地缓存」这类告警。
- 每组只留一个实心主按钮（立即同步），记录快照降为次级。
- 主色圆点加名字，选中态改成外环；密度从下拉改成两段 `.seg` 控件，
  点一下写回隐藏的 `#dbg-density` 再派 change，旧分支逻辑没动。
- 折叠符从 `+ / −` 换成会转的 `›`；危险操作改红字描边，点两次才生效（3 秒复原）。
- 面板底部一条「已保存」轻提示替代 toast；Esc 关面板、Tab 锁在面板内。

## 十一之二十一、五轮体验焕新（v1.14.3 → v1.14.9）

用户要求「一次性跑五轮，中途别问」，于是按 令牌 → 排版 → 文案 → 联动 → 窄屏 五条线各做一轮，
每轮独立提交，`node --test` 与页面实测通过再进下一轮。

- 第 1 轮 动作色令牌化：`:root` 新增 `--act-clicking / --act-tracking / --act-switching / --act-movement`，
  `.kind-chip`、`.radar-legend`、`charts.js` 里的 `RADAR_ACTION_COLOR` / `HIT_COLOR` 全部改从 token 取
  （`charts.js` 新增 `cssVar()`，读不到就回退写死色）。以后换主题色只改一处。
- 第 2 轮 排版：`--fs-micro` 10→10.5px（11px 系统缩放下的最小可读档），表头字距 .16em→.12em，
  条形圆角 2→3px 与面板圆角对齐。
- 第 3 轮 文案：空状态从「没有匹配的成绩」升级成「没有符合条件的成绩 · 清空搜索或筛选再看看」，
  三处「还没有数据」的 toast 改成「还没拿到数据，先点一次同步」，脚注公式翻成白话，
  `#btn-share` 的 title 明说「先预览，再决定存不存」。
- 第 4 轮 联动：筛选生效时表格标题右侧挂一枚 `N/M · 清空` 胶囊，点一下复位筛选与搜索；
  脚注补第二行分档图例（● Top ≤0.5% ● 0.5–1.5% ● >1.5%），行底色终于有了说明。
- 第 5 轮 窄屏：补 `@media (max-width:720px)` 与 `(max-width:560px)`。顶栏依次退场副标题 → 状态文字 →
  分隔线 → 品牌文字 → 分享图按钮，把宽度全留给五格导航；面板头在窄屏换行（标题一行、搜索一行、筛选一行），
  统计六宫格降三列，表格改为面板内横向滚动 + 细滚动条。

窄屏两处老 bug 顺手修掉：

- `@media (max-width:620px)` 里 `.tab .cn { display: none; }` 把中文标签藏了，而 1040 的规则又把英文压成
  0 号字 —— 结果 620px 以下整条导航是空的。现在中文保留，英文交给 0 号字隐藏。
- `.screen` 上写了 `margin: 0 auto`，flex 列里的自动外边距会吃掉 stretch，宽度退化成 max-content，
  成绩面板在 390px 下被撑到 783px，整页右侧全被裁掉。补 `width: 100%` 后回到 362px。
## 十一之二十二、阅读密度收紧（v1.14.11）

用户反馈「间距太宽不利于阅读」。量了一遍：行高 35px、表头 25px、单元格左右 8px，
问题不在留白总量，而在**每一行的横向跨度**——场景名和右侧七个数字之间隔了一条 40px 的空廊。

- 表格：成绩表行高 35 → 31，表头 25 → 23，单元格左右 8 → 7（`--pad-cell-x` 收紧到 7）。
- 表头字距 .18em → .1em：等宽大写本来就宽，叠上大字号字距会散。
- 场景列 `width: 100%` 吃掉富余宽度，右侧名次/人数/TOP%/积分/权重/PEAK/分数挤成连续一块，
  扫一行从「横移七八跳」变成两三跳。
- 统计格内边距 7px → 6px、行间 gap 2 → 1，六个格子矮 11px。
- 工作台页签 `padding-top` 26 → 16，标题更贴顶栏。
- 触屏（≤720px）行高保持 35px、内边距 5/8，别把可点区挤没。

结果：一屏从 15 行涨到 17 行。

## 十一之二十三、横向空廊治理（v1.14.13）

上一版把行高压下去了，但用户截图指出的是另一个问题：宽屏上**首列吃满剩余宽度**，
场景名到右侧数字之间出现一条 700–800px 的空廊。根因是 v1.14.11 里给结果表加的
`td.name { width: 100% }` —— 在 967px 上正好，在 1928px 上就变成一条空路。

- 容器：`.screen` 最大宽 1560 → **1360**。一行读太长本来就不利于扫，整体收一档后
  所有表都跟着变紧，雷达区和名次门槛表仍是两列。
- 结果表：`td.name` 由 `width:100%` 改为 **40% / 上限 640px**，数字列回到等距栅格（约 90–130px 一档）。
- 历史趋势表：`.mx-nm` 给 36%，走势火花线改为右对齐（`svg { margin-left:auto }`），
  紧贴「最近」一列，不再悬在中间。
- 今日训练清单：≥1200px 时铺**两列网格**，每行长度减半，`名字 → 分数` 的距离从 ~1000px 收到 ~250px。

## 十一之二十四、账号设置区重写（v1.14.17 → v1.14.18）

原来的账号行就是「名字 + 一串 17 位数字 + 切换/✕」，点哪儿都不好点，删号一点就没了。
重写后：

- 每行左侧加 26px 缩写头像（英文取首两字母，中文取首字，实在没有用 ID 末两位），
  当前账号头像换青色，整行淡青底 + 描边。
- **整行可点即切换**，右端「切换」常显（40% 透明，悬停变亮）；当前账号显示「当前」并禁用点击。
- SteamID 单独一行，等宽 9.5px，**点击即复制**（走 copyText，成功后 toast）。
- ✕ 改为悬停才出现，且要**两次点击**：第一次变「删除？」，2.4 秒内再点才真删。
- 添加区拆成「ID 一栏 + 备注/添加一行」，按钮从「添加并切换」缩成「添加」，文本框回车即可提交。
- 账号数量 >1 时标题右侧显示「N 个」；一个账号都没有时给虚线空状态文案而不是留白。

## 十一之二十五 · 按昵称找人（v1.14.19）

痛点：知道对面叫 `L9AoD`，但他的 Steam 自定义链接是 `allegiance` —— 拿名字去猜 `/id/<名字>` 必然 404。

做法：evxl 榜单上那个搜索框其实调的是 `https://api.evxl.app/player-search?q=<名字>&limit=N`，
返回 `{"total":1,"data":[{"steamId":"7656119900399…","displayName":"L9AoD","steamAccountName":"allegiance","webappUsername":"L9AoD"}]}`。
这个接口同样只放行 localhost / evxl.app，所以必须过代理：

- `deploy/cloudflare-worker.js` 新增 `/player-search` 转发分支（**改完要重新粘贴部署一次**，否则线上 404）。
- `js/app.js` 新增 `playerSearch(name)`：按「自定义代理 → 公共代理 → 当前数据源 → 本地 8787」依次试，6s 超时，
  兼容 `data / players / 裸数组` 三种返回形状，只保留 17 位 steamId。
- `resolvePlayerRef()` 顺序改为：17 位数字 → **昵称搜 evxl 库** → Steam 自定义链接兜底。
  昵称命中时优先取 displayName / webappUsername / steamAccountName 与输入完全一致的那条，否则取第一条，
  然后 toast「已匹配到 <名字> · <id>」。
- `parsePlayerRefEx()` 放宽纯名字匹配：原来要求首字母且只允许 `A-Za-z0-9_.-`，现在 64 字符以内、不含斜杠都当名字
  （Steam 昵称常带空格、中文、符号）。
- 文案：输入框 placeholder 改「SteamID64 / 昵称 / 资料链接」，写法说明从四种变五种（新增「昵称」一条），
  解析失败的提示改成「evxl 榜单里没有这个名字，Steam 上也没有这个自定义链接」。

验证：本地 8787 下 `fetch('/api/player-search?q=L9AoD')` 200 且 JSON 正确；
在设置里输入 `L9AoD` 点添加 → toast 命中 `76561199004033923`，账号以 `L9AoD` 落库并切成当前（2 个）。
