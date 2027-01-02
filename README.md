# EVXL 实力数据台

把 [evxl.app](https://evxl.app) 的个人实力评分（Experience / Peak / Average Performance / Versatility）
和 KovaaK's 官方 benchmark 的细分档位，做成一个自己看的可视化数据台 —— 打开就能用，不用登录、不用装东西。

数据来源与 evxl 网页完全一致（`api.evxl.app/ratings/kovaaks/*`），只是把它画得更细，并且能一键在 KovaaK's 里打开要练的场景。

**在线地址：https://kiryugit.github.io/aim-stats/**

---

## 一、怎么用（四选一）

### 1. 在线使用（推荐，零安装）

把这个仓库 fork / 上传到自己的 GitHub，然后：

1. 仓库 **Settings → Pages** → Source 选 **Deploy from a branch**，分支 `main`、目录 `/ (root)` → Save
2. 等 1 分钟，打开它给你的网址（形如 `https://你的名字.github.io/仓库名/`）
3. 想看实时数据（不只是快照）→ 见下面「三、实时数据」

> GitHub Pages 上默认读 `data/snapshot.js`（静态快照）。
> 仓库里的 `.github/workflows/refresh-snapshot.yml` 会**每 6 小时**自动重新抓一次并提交，
> 所以数据最多滞后 6 小时。想加别人账号：编辑 `data/accounts.json` 再手动跑一次 workflow（Actions → refresh-snapshot → Run workflow）。

快照里除了 evxl 的评分数据，还烤进了**热门 benchmark 的档位进度**（默认按 30 天热度取前 12 个，共 32 个难度）
和全部 153 个 benchmark 的定义表 —— 所以 Pages 上训练页的档位、目标、"还差多少分"都能正常用。
想要全部 benchmark 的实时数据，见「三、实时数据」。

### 2. 本地一键（实时数据，推荐日常用）

双击 **`启动.bat`**。它会起一个本地服务（`http://localhost:8787`）并自动打开浏览器，**不用装任何东西**：

- 有 Python（Windows 上通常已经有了）→ 跑 `server.py`，纯标准库
- 没有 Python 但有 Node → 跑 `server.js`
- 两个都没有 → 提示去装 Python（一装就好，不用配）

`启动.bat` / `start.bat` 是同一个入口（后者只是转调）。桌面快捷方式可以自己拖一个出来，指到 `启动.bat`。

两个服务做的事情一样：把 `/api/*` 代理到 `api.evxl.app`（绕开 CORS）、`/kvk/*` 代理到 KovaaK's 官方 benchmark 接口、
`/history` 把历史快照存进 `data/history.json`。

### 3. 纯静态双击打开

直接双击 `index.html` 也能用（读 `data/snapshot.js`），只是拿不到实时数据。

### 4. 桌面版（Windows，免浏览器）

同一个页面包成了 Tauri 桌面壳：自带窗口状态记忆、单实例、外链走系统浏览器，并且**内置 `/api` 反代**，
所以不装任何代理也能直连 `api.evxl.app` 拿实时数据。

安装包在 `src-tauri/target/release/bundle/msi/EVXL Dashboard_<版本>_x64_zh-CN.msi`，双击一路下一步即可。
首次运行 Windows SmartScreen 会拦一下：点「更多信息 → 仍要运行」。

自己重新打包（需要 Rust + VS2022 Build Tools）：

```powershell
node src-tauri/prepare.mjs          # 把 index.html/css/js/data/assets 拷进 dist-tauri/，并同步版本号
npx --yes @tauri-apps/cli@2 build   # 产物同上路径
node tools/portable.mjs             # 拷进 dist-portable/，只留当前版，旧版自动挪进 dist-portable\OLD\
```

`dist-portable\` 里永远只有两个文件：固定名 `EVXL-Dashboard.exe`（Release 固定链接指向它）和带版本号的
`EVXL-Dashboard-<版本>.exe`。历史版本由 `tools/portable.mjs` 自动归档到 `OLD\`，不用手动清。

> 版本号只改 `tools/version.mjs`，它会同步 `index.html`、`tauri.conf.json`、`Cargo.toml`。

### 5. 浏览器汉化插件（桌面版内置）

桌面版把 `evxl.app` 汉化扩展内嵌进了 exe：打开 **设置 → 插件 → 一键安装**，会把扩展解压到
`%LOCALAPPDATA%\EVXL-Dashboard\plugins\evxl-zh-cn\`，并写入 Edge / Chrome 的外部扩展注册表；
面板会实时显示本机是否已安装、是否已启用（扫描 Edge / Chrome 的配置目录）。

- 扩展源码在 `extensions/evxl-zh-cn/`（固定扩展 ID `lioepjpgnkhpbkhoippjjflnfcnpgphg`，当前 v1.0.3，已覆盖玩家基准详情页与评分明细页）
- 重新打包 CRX：`node tools/plugin-pack.mjs` → `extensions/evxl-zh-cn.crx`
- Edge / Chrome 对非商店扩展有安全限制：重启浏览器后首次如显示「待启用」，点面板里的「打开扩展页」把开关打开一次即可。

### 第一次打开：引导页

站点不预置任何人的数据。第一次进来看到的是引导页，填 **SteamID64** 即可：

- 直接填 17 位数字：`76561190000000000`
- 或整条粘贴资料链接，自动换成 ID：
  - `steamcommunity.com/id/<自定义链接>` / `steamcommunity.com/profiles/<17 位数字>`
  - `beta.evxl.app/u/<自定义链接或数字>`
- 站长自己的号不在默认列表里，只在「算法 → 关于」的专属按钮里。
- 拿不准能填什么：引导页那行小字末尾的「能看到哪几种写法？」、或设置面板账号区右侧的「写法说明」，
  都会打开同一张说明卡（四种写法的完整例子 + 什么时候会失败）。

> 昵称（`L9AoD` 这种）先走 evxl 自己的搜索接口 `player-search`，命中不直接进站，而是**弹出一个小窗**列出查到的人
> （头像 / 昵称 / evxl 用户名 / SteamID64 / 「资料 ↗」跳 Steam 主页），点一行才真正加载；
> 没命中再当成 Steam 自定义链接（`/id/xxx`）解析，解析出来同样走这个确认窗。两条都要服务端转发一下：
> 优先用你在「设置 → 自定义代理」里填的 Worker，没填就走本仓库公开的 `evxl-proxy` Worker；
> **桌面版不需要代理**（内置反代，昵称搜索直接可用）。纯 GitHub Pages 静态站没有 `/api`，昵称搜索不可用，只能填 ID 或链接。

---

## 二、页面有什么

| 页签 | 内容 |
|---|---|
| **总览** | 四项总评卡片（含"到下一名次档还差多少分"）、7 领域雷达（**点顶点直达训练**）、名次门槛表、名次分布条、积分集中度、专精与短板、最高价值成绩（前 10 条） |
| **结构** | 7 个领域明细、3 个动作、34 个细分标签排行（点行也能直达训练）· 雷达只在总览页，这里只留数字 |
| **成绩** | 全部成绩明细，可搜索 / 按技能或动作筛选 / 排序，每行 ▶ 一键打开场景 |
| **训练** | 三个视图：按技能领域 / 按 Benchmark 档位 / 按提升计划。顶部还有**今日训练清单** |
| **趋势** | 每次同步自动记快照；四项总评曲线 + 目标档位进度 + **逐场景矩阵（含平台期标记）** |

（算法说明不在导航里，入口是设置面板 →「说明 → 算法怎么算的 →」。）

**今日训练清单**：训练页顶部每天给 5 个场景，按"短板领域优先 → 平台期 → 离个人最好只差一点"加权排序；
右边数字是当天要冲的目标（先破个人最好，破过就 +3%）。点一行算练完，当天记住，第二天自动换。

**场景矩阵**：趋势页里把历史快照的逐场景分数摊成"场景 × 天"，显示最近分数、个人最好、变化百分比和一条迷你走势线；
连续 3 次波动 <1% 且没刷新个人最好的标为**平台期**。只有 1 天数据时显示为"基线"，等第二天同步才会长出变化列。

**训练页 · 按技能领域**（默认）：点雷达顶点或领域按钮（Static / Dynamic / Reactive / Precise / Speed / Evasive / Movement）→
左边是"没打过但很值"的场景，右边是"打过但还能冲"的场景，再按 34 个细分标签（如 *Stability switching*、*1 wall*、*Pasu*）过滤。
每个场景都有 ▶ 按钮，点一下 KovaaK's 直接进那个场景。

**训练页 · 按 Benchmark 档位**：KovaaK 官方把领域拆得更细（Viscose S2 → 4 大类 / 14 子类），
可以给每个子分类设**目标档位**，面板持续显示"还差多少分"，进度自动写进趋势历史。

**训练页 · 按提升计划**（原来的独立「提升」页）：勾选场景 → 实时预估四项总评变化（已打场景的提升空间 + 未打的高价值场景）。

**分享图**：右上角「分享图」→ 把雷达 + 四项总评导出成 1200×675 的 PNG；设置 → 数据 → 「导出竖版卡」是一张 1080×1920 的竖图，多一段今日训练清单，适合小红书 / 短视频封面。

**多账号 / 多游戏**：设置面板（按 `D`）里添加 SteamID64 即可切换；历史、计划、目标都按账号分开存。

**第一次进来**：不预置任何人的数据，先弹引导页让你填 SteamID64（或直接粘贴 Steam / evxl 资料链接，自动转 ID）。站长自己的号只放在「算法 → 关于」里那个按钮后面。

---

## 三、实时数据（可选）

**先说结论：不想折腾就别折腾。** 网页版是只读快照站，本地双击 `启动.bat` 就是全量实时版，两者共用同一套代码。

| | 网页版（GitHub Pages） | 本地（双击 `启动.bat`） |
|---|---|---|
| 能看谁 | 快照里烤的固定几个号 | 任意 SteamID64 |
| 数据 | 每 6 小时刷新一次的快照 | 实时 |
| 需要配置 | 无 | 无（不用装东西，Python 或 Node 有一个就行） |
| 自动打开浏览器 | — | 是，`http://localhost:8787` |

数据台会按 **自定义代理 → 同源 /api → 本地代理 → 直连 → 静态快照** 的顺序自动挑一个能用的，右上角状态会显示当前用的是哪种。
静态托管（`*.github.io` 这类）探测不到同源 `/api` 就直接走快照，不再空等直连 —— 反正 `api.evxl.app` 会 403 掉它，等 3 秒只是让人干看转圈。

> `*.workers.dev` 在中国大陆很多网络下会被按 SNI 直接掐断（DNS 也返回假 IP，`nslookup` 出来是 Facebook 的地址）。
> 这种网络里唯一的稳定通道是**同源 `/api` 转发**：见下面「国内网络：Netlify 镜像」。但这条属于「想折腾才做」，不是必须。

- **evxl 评分数据**：`api.evxl.app` 只放行 `localhost` 和 `evxl.app` 两种来源，
  `kiryugit.github.io` 会被 403 挡掉（2026-12-06 实测）。浏览器端绕不过，必须有服务端转发。
- **KovaaK benchmark 档位**：这个接口只允许 kovaaks.com 自己调用，浏览器直接访问会被拦。
  想要**任意 benchmark 的实时档位**，需要一条转发（`deploy/cloudflare-worker.js` 同时处理 `/ratings/*`、`/player-search`、`/kvk/*`、`/steam/id/*`）：

1. 打开 Cloudflare → Workers & Pages → 选已有的 `evxl-proxy`（没有就 Create Worker）
2. 粘贴 `deploy/cloudflare-worker.js` 的内容 → Deploy
3. 复制 Worker 网址，填到数据台「设置 → 自定义代理」里

> 每次 `deploy/cloudflare-worker.js` 有改动（比如新加的 `/player-search`），都要重新粘贴部署一次，官网才会跟着生效；
> 没部署的话昵称查找会 404，前端会自动退回 Steam 自定义链接解析。

本地服务模式（`启动.bat`）自带代理，153 个 benchmark 全部实时，`/api/steam/id/<名字>`、`/api/player-search?q=<名字>` 也能用。

### 国内网络：Netlify 镜像（已上线）

GitHub Pages 只能托管静态文件，没法做服务端转发；Cloudflare Worker 又被掐。想在这种网络里也能查任意账号：

**线上地址：<https://aimsis.netlify.app/>**（2027-01-02 迁到新 Netlify 账号，当前 v1.34.27，公开、无需登录；含 `p0-relay` 跳板）
旧站 `evxl-ratings.netlify.app` 留在旧账号（v1.34.16，免费额度用尽后生产部署被 Netlify 暂停），可当备份，不再更新。

更新流程（CLI，带函数）：

1. `node tools/netlify-pack.mjs` → 生成 `dist-netlify/`（带 `_redirects`）
2. 在项目目录执行 `npx netlify-cli deploy --prod`（`netlify.toml` 已配 `publish = "dist-netlify"` 与 `functions = "deploy/netlify/functions"`；等价于 `--dir=dist-netlify --functions=deploy/netlify/functions`）
3. 新账号/新机器第一次：`npx netlify-cli login` → `npx netlify-cli link --name aimsis`
4. 新项目默认 Private（`sso_login: true`，整站 401）：到 **Project configuration → 访问控制 → Who can see it 改 Public**（或 API `PATCH /api/v1/sites/<id>` 传 `{"sso_login":false}`），改完匿名访问应为 200

`/api/*` 在服务端转到 `api.evxl.app`，`/api/steam/id/*` 转到 Steam 的资料页 XML（`netlify.app` 实测可直连，不像 `workers.dev` / `vercel.app` / `pages.dev`）。

静态站会自动探测同源 `/api`，探测通了就整站走实时数据 —— 不需要在设置里填任何东西。

> 注意：Netlify 转发时会带上浏览器的 `Referer`，但同源 GET 不带 `Origin`。
> `api.evxl.app` 对带外部 `Origin` 的请求会 403，所以不要在前端用跨域 `fetch` 直打，只走同源 `/api`。

> **例外：`POST /ratings/kovaaks/player/history`（总览「峰值构成」/ 趋势页历史轨迹）**
> 浏览器对 POST 请求总会自动附带 `Origin: https://aimsis.netlify.app`，经 `_redirects` 转发到 `api.evxl.app` 会被 403 `Origin not allowed`（GET 不带 Origin 所以没事）。
> 网页版靠 Netlify Function 跳板 `deploy/netlify/functions/p0-relay.mjs` 兜底：服务端重发请求、不带 Origin，把上游结果原样回给前端；前端 `p0Post` 遇 403 自动改走 `/.netlify/functions/p0-relay`。
> **Netlify Drop 拖拽不会部署 Functions**，所以网页版必须用 Netlify CLI 部署（登录一次，之后一条命令）：
>
> ```
> npx netlify-cli login
> npx netlify-cli link --name aimsis
> npx netlify-cli deploy --prod --dir=dist-netlify --functions=deploy/netlify/functions
> ```
>
> 以后更新网页版都用这一条 CLI 命令（别再用 Drop：Drop 部署会生成不含函数的新部署，把已部署的跳板顶掉）。

---

## 四、数据从哪来

| 用途 | 接口 |
|---|---|
| 四项总评 / 领域 / 标签 | `api.evxl.app/ratings/kovaaks/player`、`/player/results`、`/meta` |
| 场景价值锚点（2307 个场景） | `api.evxl.app/ratings/kovaaks/scenarios` |
| 实际分数 | `api.evxl.app/ratings/kovaaks/player/scores` |
| benchmark 分类 + 档位线 | `kovaaks.com/webapp-backend/benchmarks/player-progress-rank-benchmark` |
| benchmark 定义（153 个） | `data/benchmarks.json`（从 evxl 前端包提取） |

评分模型已用真实数据反推验证（237 条成绩拟合，误差 < 0.01%）：

```
careerPoints ≈ pointsForFirst × 名次^(-0.32)
Experience   = Σ careerPoints
Peak         = Σ careerPoints × 100 × 0.86^(排序序号)
Avg Perf     = Experience ÷ 已打场景数
Versatility  = 六个瞄准领域 Top% 的平均（越低越强）
```

在 KovaaK's 里打开场景用的是 Steam 协议（不需要任何授权）：

```
steam://run/824270/?action=jump-to-scenario;name=<场景名>;mode=challenge
steam://run/824270/?action=jump-to-playlist;sharecode=<sharecode>
```

---

## 五、目录结构

```
index.html            页面骨架
css/style.css         全部样式
js/core.js            核心数据层（评分换算、积分估算、模拟、历史）—— 纯函数
js/skills.js          领域 / 细分标签 / 场景聚合 —— 纯函数
js/bench.js           KovaaK benchmark 分类树 + 档位 —— 纯函数
js/goals.js           目标档位进度 —— 纯函数
js/charts.js          自绘 SVG 图表（雷达 / 阶梯 / 折线 / 累计）
js/share.js           分享图（Canvas）
js/app.js             界面与交互
data/benchmarks.json  153 个 benchmark 定义
data/accounts.json    快照要抓哪些账号
data/snapshot.js      静态快照（GitHub Pages / file:// 的数据源：评分 + 场景 + 热门 benchmark 档位 + 定义表）
server.js             本地零依赖服务（静态 + /api 代理 + /history）
tools/snapshot.mjs    生成快照的脚本（GitHub Actions 调用）
tools/version.mjs     改完代码跑一次，刷新底栏正中的版本号与更新时间
deploy/cloudflare-worker.js  可选的实时代理
```

页面底栏正中显示 `v版本号 · 更新时间`，值写在 `index.html` 的两行 meta 里，由
`node tools/version.mjs` 维护（默认补丁号 +1，`--minor` / `--major` / `--set x.y.z` 可选）。

---

## 六、常见问题

**Q：GitHub Pages 上某个账号显示"静态快照里没有这个账号的数据"？**
把那个 SteamID64 加进 `data/accounts.json`，然后到 Actions 手动跑一次 `refresh-snapshot`。

**Q：训练页的 Benchmark 档位在 Pages 上能用吗？**
能，但只有快照里烤进去的热门 benchmark（默认前 12 个，共 32 个难度）。选择器里标了「✓ 离线可用」的就是。
选到没烤的会提示需要代理 —— 部署 Cloudflare Worker 或用 `start.bat` 本地打开即可看全部 153 个。
想多烤几个：`node tools/snapshot.mjs --bench 30`，或 `--bench-list "Voltaic S5,TSK Mixed Benchmarks"` 指定名单。

**Q：历史趋势为什么是阶梯状？**
evxl 本身只在发布新版本时更新数据（通常一天一次），所以曲线是台阶。趋势存在浏览器本地（Pages 模式）或 `data/history.json`（本地服务模式）。

**Q：换浏览器后历史没了？**
Pages 模式下历史存在 localStorage，换浏览器就没了。要长期保存，用本地服务模式。
