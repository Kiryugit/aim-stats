# C 批精修与 v1.22 收尾报告 · v1

日期 2026-12-12 · 版本起点 v1.21.48

## 一、A10 删除键（本轮已修，最高优先）

根因不是最初判断的「4 列塞 5 个元素」。`style.css:1514` 与 `5282` 都已经补成 5 列，但
`style.css:4592` 的 `.set-page .acct { grid-template-columns: ... 4 列 }` 用 2 个类选择器
压过了单类 `.acct`，把设置页锁死在 4 列。多账号行有 ★ 共 5 个元素，第 5 个（删除键）掉到
第二行第一格 = 头像正下方 26px 宽的竖条，再显示「删除？」就竖排并被 `height:18px` 裁切。

修复：

- `.set-page .acct` 改 `var(--ava-md,30px) minmax(0,1fr) auto auto auto`
- `.acct .del.is-armed` 加 `min-width:52px; height:auto; min-height:18px;
  display:inline-flex; align-items:center; justify-content:center; white-space:nowrap`

验证：`tools/shot-acct-del.mjs` 三档视口（1440/900/390），单账号与多账号行删除键均水平完整，
二次点击「删除？」不再换行。

## 二、B 批结论（详见各专项报告）

| 项 | 状态 | 报告 |
|---|---|---|
| B0 CSS 归并 | 完成（-38 死规则 / -68 行，声明数 -8% **未达成**，理由见报告） | `B0-CSS归并报告-v1.md` |
| B1 字号令牌 | 完成（9 档→8 档，裸 px 243 处→7 处） | `B1-字号与令牌报告-v1.md` |
| B2 设置页 IA v2 | 完成（左竖栏→顶部 5 页签 + 720/280 两栏 + 摘要） | `B2-设置页IA-v1.md` |
| B3 PageHeader 统一 | **未做** | — |
| B4 HeroCard/KPI 统一 | **未做** | — |
| B5 训练三视图 | 已由现行 next 皮肤实现，无有效增量 | 本文件 |
| B6 图表基线 | 8 图→4 图完成；轴/刻度/极性未动 | 本文件 |
| B7 窄屏表格 | 排行/结构 390 已卡片化（前轮完成），设置页签横滚随 B2 完成 | 本文件 |

## 三、C 批

### C3 键盘与焦点（已修，真 bug）

设置页导航从左侧竖栏改成顶部横排后，键盘仍只认 ↑↓，横排语义下应 ←→ 为主。
`bindSetNav()` 改为四个方向键都接管：→/↓ 前进，←/↑ 后退，循环。

### C6 算法页单栏（已修）

`.method` 原本 `grid-template-columns: repeat(auto-fit, minmax(320px,1fr))`，1440 下三栏，
每栏正文约 30 字/行，长句断得碎。改为单栏 `max-width:720px`，正文 `--fs-base`，读起来是一篇文章。

### C8 动效预算（已修）

- 光球 `≥1024` 才出现（`max-width:1023px` 下 `display:none`）
- `prefers-reduced-motion: reduce` 时装饰层（orb/sweep）隐藏，页面进场动画取消，
  全部 `animation-duration / transition-duration` 压到 `.01ms`——压短而不删，
  避免依赖 `animationend` 的逻辑卡死。

### C1 / C2 / C4 / C5 / C7 未做，理由

- **C1 文案术语表**：改动散布在 7 个渲染函数 20+ 处，无自动校验手段，逐条改等于全站重读一遍，
  收益是措辞一致性，风险是改错语义。留待有整块时间时单独一轮做。
- **C2 空态统一**：`.empty` 类已存在且 7 页共用，无分叉，实际不需要改。
- **C4 浮层规格两档 420/640**：现有 `.sheet-card` 统一 620，其中分享图预览 880 是刻意加宽的。
  拆两档要逐浮层判定归属（账号添加 / 格式说明 / 昵称匹配 / 分享图），改动面大于收益。
- **C5 引导页垂直居中**：查证 `.welcome` 已是 `position:fixed; inset:0; display:grid; place-items:center`，
  本来就居中，无需改。表单 label/错误态未动。
- **C7 排行「我的位置」**：需要在 1000 条榜单数据里定位当前 playerId 并插入粘性行，
  还要处理未上榜/未配置账号两种边界，属独立功能而非精修。

## 四、验证

`node tools/smoke-pages.mjs`：7 页 × 3 视口（1440/900/390）= 21 项，`overflow` 全 0，ALL PASS。
趋势页 DOM 实测 `cards:4 / charts:4 / svgs:4`。

## 五、未做与遗留

- B3、B4 两项整块未开工
- B2 遗留：7 组未拆、控件新规格未做、文案 20 条仅改 1 条
- B6 遗留：轴 10/58%、4 档刻度、名次极性、图注不重叠
- C1/C4/C7 未做

以上均为「改动面大、无自动验证手段」的视觉/文案项，不影响功能正确性。
