# 自有站三块方案：视觉翻新 / Worker 审查 / Kovaak 数据分析功能

事实基线：参考站摸底 = 飞书 `survey.md`（reference 用途，robots: search=yes / ai-train=no / use=reference）；自有站现状 = 仓库 `F:\Manus\aim\evxl-dashboard`（零依赖静态站，v1.14.68，`index.html` + `css/style.css` + `js/{core,charts,skills,bench,goals,share,app}.js`，IIFE 非 ESM，`file://` 可双击）。Worker 源码**未提供**（飞书件不含），故 B 只给清单与通用最佳实践。

**总体结论**
- A：自有站设计 token 已成熟，翻新 =「收口 + 补层」而非重做；不引框架、不换栈。
- B：未见源码，不做任何现状断言；给可执行审查清单 + P0/P1/P2 模板，待源码后逐条落地。
- C：多数推荐指标自有站已有雏形（趋势/雷达/百分位/集中度），缺口在「基尼数值、弱项聚类、段位历史、routine 复用」；实时性选「按需 fetch + SWR 缓存 + 手动同步」，不引 WebSocket。

---

## A. 全站视觉翻新

### A.0 现状判断
零依赖静态站，暗色科技风已成型：`:root` 三层 token（primitive→semantic→component 雏形）、7 档字号、4 档间距、3 档圆角、3 档毛玻璃、动效三档。剩余视觉债 = 上轮评审遗留（首屏 skeleton、断点窄向归并、移动端领域概览三列折行）+ 组件层缺统一 elevation/legend 规范。**不需要推翻配色或换字体族。**

### A.1 现有页面与组件清单（自有站实测）
| 层 | 清单 |
|----|------|
| 屏（6） | `#scr-overview` 总览 / `#scr-skills` 结构 / `#scr-results` 成绩 / `#scr-train` 训练 / `#scr-history` 趋势 / `#scr-method` 评分方法 |
|  chrome | 顶栏（品牌 + 账号浮层 `.acct` + 页签 `.tabs/.tab-ind` + 操作 `.chip`）、底栏 `.bottombar`、设置抽屉 `.debug`、分享覆盖层、toast、引导/落地页 |
| 数据组件 | 身份卡 `.identity`、英雄卡 `.hero-card/.stat`、面板 `.panel/.panel-head`、表格 `.table-wrap/.tbl`、雷达 `radar`、集中度 `cum-chart`、迷你线 `sparkline`、名次分布 `.band-list/.band-row`、领域行 `.ar-row`、账号行 `.am-row`、分段 `.seg`、标签 `.tag` |
| 参考站有而自有站缺的产品页 | 公开榜单 / 玩家搜索 / 段位分布 / 分组落地页 / benchmark 自建（属 C 的功能缺口，非视觉债；合规上不做他人榜单搬运） |

### A.2 翻新方向 + 设计 token（数据可读性优先，深色科技风）
原则：单主色冰蓝 + 语义色分离（涨跌 / 熟练度 / 技能类别三套不混用）；正文 ≥12px；数字一律 `tabular-nums`；发丝线 + 半透明模糊，不用硬边框小方框。

| 类别 | token | 值 | 说明 |
|------|-------|----|------|
| 表面 | `--bg / --bg-2 / --panel-solid` | `#05090f / #070d15 / #0a121b` | 三级实底，sticky 单元格用 `--bg-2` |
| 表面叠 | `--panel / --panel-2` | `rgba(255,255,255,.028 / .055)` | 玻璃两档 |
| 主色 | `--accent-rgb` | `159,220,255` | 所有半透明叠色单点收编 |
| 语义 | `--up/--down` | `#5bf2dc / #ff7d9e` | 仅名次涨跌 |
| 语义 | `--pf-good/mid/low` | `#5fe3a1 / #ffc15a / #ff6b6b` | 仅熟练度分档 |
| 语义 | `--act-clicking/tracking/switching/movement` | `#ff7d8f / #b79bff / #5bf2dc / #ffc15a` | 仅技能类别 |
| 文本 | `--ink/--dim/--muted/--faint/--ghost` | `#eaf8ff / .56 / #7e9aa8 / .58 / .34` | ghost 仅装饰幽灵字 |
| 字号 | `--fs-nano…--fs-2xl` + `--fs-hero` | 10/10.5/11/12.5/14/17/22/26 + clamp(34,3.4vw,50) | 有意义文本 ≥11，正文 ≥12.5 |
| 间距 | `--sp-1…4` | 8/12/14/24 | 组件内/区块内/面板间/大区块 |
| 圆角 | `--radius/-lg/-pill` | 4/8/999 | 三档 |
| 阴影 | `--glow` | `rgba(var(--accent-rgb),.34)` | 唯一辉光 token |
| 动效 | `--dur-fast/--dur/--dur-slow` | .12/.18/.28s | 条宽生长单独 .6s |
| 断点 | 目标五档 | 1320/1180/900/720/560（+620 底栏、400 手机） | 现存 12 档，窄向归并留待单独一轮 |

新增补层（本轮可加）：`--chart-dot:#0b1118`（已有）、图表统一 `.chart .tick=--fs-xs`、统一 legend 组件 `.chart-legend`、elevation 注释规约（sticky/overlay 用实底而非玻璃）。

### A.3 废弃 / 向后兼容
- 已废弃：`.uid-chip`（v1.14.61 移除）。
- 待收口（保留别名一版再删）：`.is-fill` 与 `.table-wrap` 职责重叠 → 统一 `.table-wrap`，`.is-fill` 作别名；`.spec-grid` 与 `.stat-row.is-compact` 语义混淆 → 领域概览改用独立 `.spec-summary`，不再复用 hero 的 `.stat-row`。
- 兼容红线：**只改 class/CSS，不改 `id` 与 `data-act`**（app.js 全靠它们绑定）；每改必升版本 + 13 测试 + 多视口截图回归；伪元素覆盖必须一次复位 width/height/border/radius。

### A.4 可落地 HTML/CSS 结构（不引框架）
- 语义地标：`header.topbar / nav.tabs[role=tablist] / main > section.screen[role=tabpanel] / footer.bottombar / aside.debug[role=dialog]`。
- 面板统一骨架：`.panel > .panel-head(.panel-title+.panel-tools) > .panel-body`；表格 `.table-wrap > table.tbl`（首列 sticky + 右缘渐隐）。
- 图表统一：`<svg role="img" aria-label="…">` + `.chart-legend`；刻度 `.tick`、网格 `.grid-line`、数据点 `.cum-dot` 复用现有类。
- CSS 分层建议：`@layer tokens, base, components, utilities;`（现代浏览器支持，零依赖不变）；组件类只引用 token，不写裸 hex/裸 px。

### A.5 风险 / 落地步骤
风险：字号/断点替换面广易牵动布局；别名期双类名增加体积。步骤：① 补 legend/elevation 层 → ② 收口 `.is-fill/.spec-grid`（别名一版）→ ③ 断点窄向归并单独一轮逐边界回归 → ④ 每步升版本+线上核对。

---

## B. Cloudflare Worker 代理（evxl-proxy, production）审查

### B.0 现状判断
**源码未提供，不做任何现状断言。** 飞书件仅为参考站摸底。以下为先验清单；贴源码后按 P0/P1/P2 逐条标问题+依据+修复，并给优化后完整代码与改动风险。

### B.1 通用审查清单（贴源码后逐条对照）
| # | 维度 | 检查点 | 级别模板 |
|---|------|--------|----------|
| 1 | CORS | 来源白名单（自有域 + localhost 开发），禁 `*` 带 credentials；预检 OPTIONS 正确返回 | P0 |
| 2 | 密钥 | 上游地址/Token 走 `env`/secret binding，不硬编码、不回显到响应/日志 | P0 |
| 3 | 方法/路径 | 只允许白名单 GET 路径；拒绝 POST/PUT/DELETE 透传；路径参数校验（steamId 17 位等） | P0 |
| 4 | 合规 | 不代理 evxl 私有/他人榜单；仅自有账号授权数据或官方/授权源 | P0 |
| 5 | 上游超时 | `AbortController` 设上限（如 8s），超时返回可控错误而非挂起 | P1 |
| 6 | 失败兜底 | 上游失败回 stale 缓存 / 静态 snapshot，标 `stale:true` | P1 |
| 7 | 缓存 | 按端点 TTL + `stale-while-revalidate`；`Vary` 正确；私有数据 `no-store` | P1 |
| 8 | 限流 | 每 IP 速率限制（CF Rate Limiting rules 或 KV/DO 计数），防滥用上游 | P1 |
| 9 | 错误/日志 | 统一 `{error}` 格式；日志脱敏（不记 steamId/Token/完整 URL query） | P1 |
| 10 | 可维护 | 路由表集中、响应带版本头、wrangler 配置与 secret 分离、单测 | P2 |

### B.2 风险
缓存私有数据越权、CORS 通配带凭证、限流绕过打爆上游配额、密钥进日志/响应、把参考站私有接口当公开源代理（合规红线）。

### B.3 落地步骤
① 贴源码 → ② 按上表 P0/P1/P2 标注 → ③ 出优化完整代码 + 改动风险 → ④ `wrangler deploy --dry-run` → ⑤ 灰度切流 → ⑥ 线上核对错误率/缓存命中。

---

## C. Kovaak 玩家数据分析功能（线上实时、合规）

### C.0 现状判断
自有站已有：成绩趋势（history）、分项雷达（skills）、百分位/Top%（hero）、积分集中度（cum）、弱项/专精（niche）、训练清单（plan）。缺口：基尼数值、弱项场景聚类、按 benchmark 的段位历史、routine 复用与分享、数据新鲜度透明化。**数据只来自用户自录入 / 自有账号授权 / 官方导出。**

### C.1 功能清单（P0/P1/P2）
| 级 | 功能 | 解决什么 | 输入数据 | 展示 | 依赖指标 |
|----|------|----------|----------|------|----------|
| P0 | 成绩趋势 + PB 标记 | 看进步/平台期 | 自有快照 history | 折线 + PB 点 | score、t |
| P0 | 分项雷达 + 弱项 Top-N | 定位短板 | results×skill 标签 | 雷达 + 排序行 | 分 skill Top% |
| P0 | 百分位/段位对照 | 知道自己在哪 | results + 官方门槛 | 英雄卡 + 门槛表 | percentile、tier |
| P0 | 集中度 + 基尼数值 | 量化头部集中 | results careerPoints | cum 图 + Gini 数 | CR5/10/30、Gini |
| P1 | 弱项场景聚类 | 把短板归因到场景簇 | results×skill/action | 聚类卡片 | 簇内均值 Top% |
| P1 | 段位历史曲线 | 看 tier 变迁 | ratings_history | 阶梯折线 | tier、t |
| P1 | Routine 复用/分享 | 训练计划可复用 | 用户自建 plan | 计划详情 + 分享图 | 场景列表 |
| P2 | 数据新鲜度页 | 透明化 ingest | 快照时间戳 | 状态页 | generatedAt |
| P2 | 授权玩家对比 | 好友对照 | 双方授权数据 | 双雷达 | 同 P0 指标 |

### C.2 实时性取舍（静态站 + Worker）
- 选：**按需 fetch（加载/手动同步）+ Worker SWR 缓存 + 6h 自动快照**（自有站已有）。
- 不选 WebSocket：上游无推送源，CF WS 只增加复杂度无收益。
- 轮询仅用于「数据新鲜度/ingest-status」低频（≥60s），其余不轮询。

### C.3 数据表 / 字段（自有站存储：localStorage + Worker KV/D1）
| 表 | 字段 | 来源确认度 |
|----|------|-----------|
| players | steamId、displayName、avatar、country | 线索字段（推断） |
| results | scenarioId、name、score、rank、position、careerPoints、skillPoints、skills[]、actions[]、platform | 自有站 core.js 已确认 |
| snapshots | t、day、ratings{skill/versatility/career/consistency:{value,rank}}、scenarios | 自有站已确认 |
| ratings_history | benchmarkId、tier、score、percentile、t | 推断（待补证） |
| benchmarks / scenarios | benchmarkId、scenarioId、name、platform、difficulty、category、group | 推断（待补证） |
| routines | name、scenarioIds[]、config、owner | 用户自建（确认） |

### C.4 风险 / 顺序
风险：把推断字段当已确认建模；聚类无官方 skill 映射时归因失真；对比功能需双方授权否则合规越界。顺序：P0 基尼数值（纯前端、零新数据）→ P0 其余收口 → P1 聚类/段位历史（需补证映射）→ P2。

---

## 未确认清单（禁止臆造，写明补证来源）
| 项 | 需从哪里确认 |
|----|--------------|
| 榜单/玩家主页/段位历史完整后端端点与字段 | evxl 后端代码或**自有账号**登录态网络抓包（仅自有数据） |
| 写入接口（routines 保存/成绩上报）鉴权 | 同上 + 官方文档 |
| 评分/段位/百分位计算口径 | evxl 后端代码 / 官方说明；不可反推假设 |
| benchmark/scenario 完整清单与难度映射 | Voltaic/社区公开 sheet（授权参考）或官方导出 |
| Worker 当前实现 | 用户贴源码 |
| ratings_history/benchmarks 表字段 | 自有账号授权导出实测 |

合规重申：参考站仅 reference；不批量搬运榜单/成绩/文案、不镜像、不喂训练；自有站数据仅自录入/授权/官方导出；Worker 不代理他人私有榜单。