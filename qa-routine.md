# 巡逻纪律 · QA Routine

> 这份文件是给我自己（AI）看的作业规程，不是给用户看的说明书。
> 目的只有一个：**用户点出来的 BUG，应该在我发版之前就被我自己点出来。**
> 最近一次全线通过：2026-12-09 · 交互 17/17 · 布局 35/35。

---

## 一、三条铁律

**1. 先复现，再动手。**
没有复现脚本的 BUG 不修。截图只能证明"发生了"，不能证明"为什么发生"。
复现脚本一律放 `site-revamp/`，用 `playwright-core` + 本地 8953 端口，不许靠肉眼截图下结论。

**2. 断言"发生了什么变化"，不要断言"看起来对不对"。**
界面 bug 的形状只有两种：**点了没反应**、**点了反应了两次**。
所以每一步都做两件事：
- 点击前后比对容器 `outerHTML` 长度 + 文本签名，没变就是失败
- 数 toast 条数，一次点击**只允许 1 条**

v1.18.11 那个"删除点不掉、右侧堆 15 条提示"的 BUG，就是这两条判据同时命中抓出来的。

**3. 修完必须立刻重跑，不重跑等于没修。**
"我改了所以应该好了"是本项目历史上最贵的一句假设。

---

## 二、巡航路线（三圈）

### 第一圈 · 功能圈（17 项，约 30 秒）

```powershell
cd F:\Manus\aim\evxl-dashboard
node site-revamp\patrol.mjs --act
```

| 检查项 | 判据 |
|---|---|
| 6 个导航页签逐个切换 | 目标屏 `is-active` 且高度 > 40 |
| 深链 `#/method` | 算法页有内容（> 80 字符），不空白 |
| 设置面板开 / ✕ 关 | `body.debug-open` 真的翻转 |
| 删除账号（两次点击） | 行数 -1、元素消失、toast **正好 1 条** |
| 点顶栏账号浮层 | 浮层高度 > 10 |
| 排行榜首屏 | 1000 行 |
| 搜索 `leica` | 命中 ≥1 且 <50 行 |
| 搜 `zzzzzz` | 出现 `.lb-empty` 空态 |
| 清空搜索 | 回到 1000 行 |
| 点行加账号 | 账号切换成功，toast **正好 1 条** |

### 第二圈 · 布局圈（35 项，约 45 秒）

```powershell
node site-revamp\patrol.mjs --layout
```

5 档宽度 `375 / 768 / 1000 / 1366 / 1920` × 7 屏 `overview / skills / results / train / history / rankings / method`，每格判四件事：

1. 屏幕真的被激活
2. 高度 > 40（防止塌成一坨）
3. 没有横向溢出（`scrollWidth > clientWidth + 1`）
4. 没有真 console 报错（**网络噪声除外**，见下）

> 429 / 502 / `Failed to load resource` 是接口限流，不是页面 bug。
> 布局巡检查排版，网络层噪声一律过滤掉，否则一次全量会把 api.evxl.app 打到 429，然后自己把 19 项误判成红的。

### 第三圈 · 接口圈（人工，按需）

```powershell
# 单点接口是否活着
Invoke-WebRequest 'http://127.0.0.1:8953/api/ratings/kovaaks/player?playerId=76561198065865918'
# 榜单是否还只有 100 一批
Invoke-WebRequest 'http://127.0.0.1:8953/api/ratings/kovaaks/leaderboard?kind=skill&page=1&max=100'
```

接口出 429 / 502 时，**先等两分钟再判定产品问题**，别把限流当 BUG 修。

---

## 三、什么时候必须跑

| 时机 | 跑哪圈 |
|---|---|
| 改完任何 `js/` `css/` `index.html` | 一二两圈全跑 |
| 用户报"点了没反应 / 点了两次" | 先复现脚本，再跑第一圈 |
| 发版前（`ship.mjs` 之前） | 三圈全过，一红不发 |
| 只想看某个屏幕的排版 | `--layout` 里临时收窄 `SCREENS` |
| 修 `patrol.mjs` 本身 | `node --check` + 单圈跑通再上全量 |

---

## 四、失败了怎么归因（重要）

巡检红了一项，**第一反应不是改产品，是问：这是产品错了，还是脚本的假设错了？**

真实教训（2026-12-09，一晚上踩了四次）：

1. **脚本自己点错顺序** —— 先开了账号浮层、页面又 reload，导致设置面板没开就去点删除按钮，30 秒超时。错在脚本，不在产品。
2. **脚本用错选择器** —— 设置面板的容器是 `#debug`（开合状态挂 `body.debug-open`），不是 `#settings`；关闭按钮是 `#dbg-close`，不是 `#settings-x`。错在脚本。
3. **脚本假设有 `#tab-method`** —— 算法页没有导航格，入口在设置面板里，只能走 `#/method` 深链。错在脚本。
4. **429 当成页面报错** —— 35 个页面连发把接口打到限流。错在脚本。

反过来，**真产品 bug 长这样**（同一天抓到的三个）：

- 删除账号：数组改了、toast 弹了、界面不重画 → `syncDebugPanel()` 的 arming 护栏把重绘拦下了
- 切号并发的 `TypeError: Cannot read properties of null (reading 'publication')` → 飞行中的上一轮同步用了新的 `state.player` 为空
- 排行榜点行卡 20 秒"同步中" → `ensureScores()` 13 批分数**串行**请求，还被 `sync()` 同步 await

判别口径：**能不能用一句"用户能感知到的坏行为"描述它？** 能，就是产品 bug；不能，就是脚本问题。

---

## 五、脚本自身的卫生

- `patrol.mjs` 里每个交互步骤都自带 `ensureSettings()` 这类兜底，**不依赖上一步留下的界面状态**。巡检脚本自己假失败，比不巡检更浪费时间。
- 任何等待网络的地方用 `waitForSelector` / `Promise.race` 配超时，**不许 `waitForTimeout(固定值)` 猜时长**。
- 巡检脚本可以改，但改完必须 `node --check` 再单圈跑通。
- 临时探针（`debug-*.mjs`、`probe-*.mjs`）用完就删或留在 `site-revamp/`（已 gitignore），不进提交。

---

## 六、发版前清单

```powershell
cd F:\Manus\aim\evxl-dashboard
node --check js\app.js
node site-revamp\patrol.mjs --act
node site-revamp\patrol.mjs --layout
node tools\ship.mjs --exe --msg "release vX.Y.Z …"
```

四条全绿才按 Enter。发完默认重打 `dist-netlify.zip`，便携版 exe 一并交付。

---

## 七、巡逻日志

只记"红了什么、归因给谁、怎么收的"，三行以内。

| 日期 | 结果 | 备注 |
|---|---|---|
| 2026-12-09 | 17/17 · 35/35 | 首次全线绿。同日修：删除不重画、切号 null 崩溃、点行 20 秒卡死、toast 双弹；脚本侧修：点击顺序、选择器、method 深链、429 噪声过滤 |
| 2026-12-09 v1.18.15 | 17/17 · 35/35 | 「卡片贴底栏」真凶：`.screen.is-active` 的 `flex:1 1 auto + min-height:0` 在内容高于一屏时把屏幕压回容器高，卡片溢出主区 padding，末卡与底栏间距变 0。改为 `.screen.is-active:not(#scr-results){flex:1 0 auto}`，成绩页保留内部滚动。layout 圈原有「主区压底栏」判据抓不到这种 0 间距，只能靠 `foot.top - 卡片底` 量，已记在此 |
| 2026-12-10 v1.18.18 | 17/17 · 35/35 | 成绩行展开场景榜：新增 `/kvk` 通道（server.js 代理 + Netlify `_redirects` + 桌面 Rust 反代三处同一路由）。踩到两个坑：并发三发被上游 502 打回 → 改串行 + 重试；快照 position 与官方榜不同步（#441 vs 实际 #452）→ 只按 steamId 认人，找不到就明说，绝不按名次猜（曾把隔壁名次的人显示成"我"） |

| 2026-12-10 v1.18.19 | 17/17 · 35/35 | 排行榜搜不到 → 改为「榜内没命中就全服搜一次」（/player-search 全库 454,851 人），点候选就地查评级，删掉「去 evxl 官网」外链。上一版把人往站外推是没查这个接口，属于绕远路 |

| 2026-12-10 v1.18.20 | 17/17 · 35/35 | 全站右键菜单（`openCtx`）：排行榜行 / 场景榜玩家行 → 玩家操作；成绩行 → 展开场景榜、加进训练清单；训练页「今日清单」行 → 标记练完；「提升计划」行 → 加入/移出清单。放行输入框与已划字选区；不自动 focus 首项（抢焦会让首项常亮，看着像已选中）；右下角边缘自动翻转 |
