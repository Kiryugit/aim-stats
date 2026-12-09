# EVXL-Dashboard 外观规划

基于 voltaic.gg 的实测拆解（1440 / 390 双视口 computed style），落到本项目现状。 **不是换皮，是换骨架**：抄它的令牌体系、形状语言和动效纪律，不抄它的紫色身份和法务条款。

当前版本基线：v1.18.8。`css/style.css` 283.5 KB / 184 处 `border-radius` / 0 处 `clip-path`。

---

## 0. 抄什么，不抄什么

| voltaic 的手法 | 本项目决策 | 理由 |
|---|---|---|
| 单一强调色 + `color-mix` 染色 hover | **抄** | 你现在有 accent / ice / cyan / pink / lime / amber 六种亮色同时在用，视觉重心散 |
| 切角 `clip-path` + 双层伪描边 | **抄，但限容器** | 184 处圆角不动，只切 8 类容器型元素 |
| 动效令牌化（一条缓动 + 5 档时长 + 全局倍率） | **抄** | 你现在只有 3 档时长、无统一缓动 |
| 紫调黑底 `#13111C` | **不抄** | 本项目 12-09 已明确弃用紫调，现为中性灰骨架（`#0B0B0D`）；回紫是倒退 |
| 青色 `#33DCFF` | **不抄** | 现用霓虹蓝 `#38BDF8`，同为单强调色，没必要改 |
| 整幅青色反白横幅 | **抄一处** | 只给总览页的英雄数值区，用一次才有力 |
| `@font-face` 别名字体回退 | **不抄** | 那是为解决 webfont 加载 CLS；你不引 webfont 就没有这个问题 |
| 20+ 断点、`forced-colors`、`print` 样式 | **部分抄** | 补 `forced-colors` 与 `pointer:coarse` 两组，不追断点数量 |

一句话方向：**紫黑底 + 单一薄荷青 + 切角 HUD 语言 + 硬纪律动效**。

---

## 1. 设计令牌

### 1.1 颜色

现状是「透明面板叠在近黑上」（`--panel: rgba(255,255,255,.032)`），层级靠透明度堆，卡片压在光斑与噪点背景上会边缘渗色，压暗一档就看不出边界。改为**实色分层**。

> ⚠ 修正：本文初稿按"紫黑底"写的，落笔时没核到文件末尾还有一个 12-09 二次重设的 `:root`（中性灰 + 霓虹蓝）。以那个为准，下表为对齐后的版本。

| 令牌 | 现状 | 本批已改为 | 用途 |
|---|---|---|---|
| `--bg` | `#0B0B0D` | 不动 | 页面底（中性近黑） |
| `--bg-2` | `#0E0E11` | 不动 | 交替节律带 |
| `--panel` | `rgba(255,255,255,.032)` | **`#141417`** | 卡片面（实色） |
| `--panel-2` | `rgba(255,255,255,.062)` | **`#1C1C20`** | 次级面、hover 底 |
| `--raise` | — | **新增 `#1E1E23`** | 浮起层：弹窗、下拉、toast |
| `--line` | `rgba(255,255,255,.09)` | 不动（描边保持半透明才对） | 1px 分隔 |
| `--line-strong` | `rgba(56,189,248,.40)` | 不动 | 强调描边 |
| `--text/--ink` | `#F2F2F3` | 不动 | 主文字 |
| `--muted` | `#93939C` | 不动 | 次级文字 |
| `--accent` | `#38BDF8` | 不动 | **唯一强调色** |
| `--on-accent` | — | **新增 `#06131C`** | 蓝底上的字 |

骨架色已经是对的，不用再动。真正要改的只有一处：`--act-*` 四类动作色现在全在蓝系里靠明度分档（`#38BDF8` / `#22D3EE` / `#7DD3FC` / `#E4E4E7`），雷达图上四条轴几乎同色，靠明度分辨吃力。

建议放回四个可区分色相，但压饱和到同一明度带（别用 voltaic 那么粉）：

| 令牌 | 现色 | 建议 |
|---|---|---|
| `--act-tracking` | `#22D3EE` | `#8AA9FF`（偏蓝紫） |
| `--act-switching` | `#7DD3FC` | `#D7A2F0`（偏紫） |
| `--act-clicking` | `#38BDF8` | `#F4A37C`（偏橙） |
| `--act-movement` | `#E4E4E7` | `#F2D06B`（偏黄） |

这条未落地，因为会改变雷达图、成绩表色条、训练页动作标签的观感，属于第③批。**`--act-clicking` 现在等于强调色本身**，这是明确的语义冲突——"点击类"这个数据维度和"品牌主色"共用一色，选中态和分类标记会打架。

### 1.2 形状

| 令牌 | 值 | 用途 |
|---|---|---|
| `--cut-sm` | `8px` | 按钮、chip、kbd |
| `--cut` | `12px` | 卡片、弹窗、行内浮层 |
| `--cut-lg` | `18px` | 英雄区大框、空态容器 |
| `--radius` | `4px` | 保留兜底（进度条、小圆点） |

切角方向统一：**左上 + 右下斜切，右上与左下保持直角**。全站所有切角都朝这个方向，形成识别度；混着切就变成随便切。

### 1.3 间距

沿用你现有的 4px 栅格，只补三档语义间距，减少各组件各写各的：

| 令牌 | 值 | 用途 |
|---|---|---|
| `--gap-block` | `16px` | 卡片内元素间距 |
| `--gap-section` | `24px` | 区块之间 |
| `--gap-page` | `32px` | 页面 gutter（移动端 `max(16px, safe-area-inset)`） |

不做 voltaic 那种 `-52px` 负 margin 咬合——它的节律靠大幅留白撑，你的看板信息密度高，咬合会切掉表格行。

### 1.4 字体

**不引 webfont。** 现有 `--font: "Bahnschrift", ...` 是 Windows 本地字体，本身就是零 CLS，比 voltaic 那套 `@font-face` 别名回退更省事。你桌面版主力就是 Windows，这条不用改。

要补的只有两件：

- 数字列统一 `font-variant-numeric: tabular-nums`（评级、名次、时长），否则数字宽度不等，表格列会呼吸抖动
- 标题字距收到 `-.01em`、行高 `1.1`；全大写等宽小标签统一 `letter-spacing: .12em`（现在 `.tab .en` 已经是 0.12，但 `.brand-sub` 是 0.1，不齐）

### 1.5 动效

| 令牌 | 值 |
|---|---|
| `--ease` | `cubic-bezier(.23, 1, .32, 1)` |
| `--speed` | `1`（全局倍率，`prefers-reduced-motion` 时设 `0`） |
| `--dur-micro` | `calc(70ms * var(--speed))` — 行 hover、色变 |
| `--dur-fast` | `calc(120ms * var(--speed))` — 弹出、下拉 |
| `--dur` | `calc(180ms * var(--speed))` — 面板切换、切页 |
| `--dur-slow` | `calc(280ms * var(--speed))` — 大幅位移、遮罩 |

`--dur-fast` / `--dur` / `--dur-slow` 原本固定不乘倍率、也没统一缓动。**本批已落地**：三档全部改成 `calc(xs * var(--speed))`，文件末尾加 `@media (prefers-reduced-motion: reduce) { :root { --speed: 0 } }`，一个变量管住全站过渡（全站 184 处 `transition` 不用逐条改）。

---

## 2. 形状语言：切角怎么落地

核心难点：`clip-path` 会裁掉 `border`，所以不能写 `border: 1px`。标准解法是**双层伪描边**——外层铺描边色，内层缩 1px 继承同一个多边形，铺面板色。

```css
.cut {
  --cut: 12px;
  position: relative;
  background: var(--line-strong);
  clip-path: polygon(
    var(--cut) 0, 100% 0,
    100% calc(100% - var(--cut)), calc(100% - var(--cut)) 100%,
    0 100%, 0 var(--cut)
  );
}
.cut::before {
  content: "";
  position: absolute;
  inset: 1px;
  background: var(--panel);
  clip-path: inherit;   /* 多边形里切角是绝对 px、其余是百分比，缩 1px 后仍然对齐 */
}
```

`.cut::before` 里的内容要加 `position: relative; z-index: 1` 才盖得住。

**只切这 8 类**（其余保留现状）：

1. 顶栏容器与账号浮层
2. 主卡片（`.card` 系）
3. 弹窗卡片（`#acctadd`、设置面板 `.sheet-card`）
4. 主按钮 / 幽灵按钮
5. toast
6. 排行榜行 hover 态（只切右上角，1 处，成本低但很出效果）
7. 空态容器
8. 侧栏激活项

**不切**：表格行、列表项、输入框、chart 容器。理由：表格行切角会破坏横向对齐的视觉连续性，密集列表里切角=噪音。

---

## 3. 背景与氛围

现在 `--glow: rgba(159,220,255,.34)` 偏亮，大面积铺开后整页发灰。压到 `.13` 并收窄半径：

| 层 | 实现 | 强度 |
|---|---|---|
| 底色 | `--canvas` 纯色 | — |
| 漂移光斑 | `radial-gradient(closest-side, rgba(91,242,220,.13), rgba(91,79,190,.10) 58%, transparent)` + 60s 漂移 | 仅页面级 1 处，`body::before` |
| 卡片洗光 | `linear-gradient(transparent 70%, rgba(91,242,220,.05))` | 只给英雄数值卡，不是每张卡 |
| HUD 角标 | 4 段 1px 青色 `linear-gradient` | 只给英雄卡与空态 |
| 顶部扫描条 | `repeating-linear-gradient(90deg, accent 10px, transparent 10px 14px)` + sweep | **不做**，你已经有转圈同步指示，再加会打架 |

全站保持单暗色主题，不加浅色模式（`color-scheme: dark` 显式声明）。

---

## 4. 组件改造清单

| 组件 | 现状 | 目标 | 文件 | 风险 |
|---|---|---|---|---|
| 顶栏 | 无底边、与内容同色 | `--sunken` 底 + `--line` 1px 底边 + 切角右上 | index.html / style.css | 低 |
| 侧栏 | 图标线性、激活项靠亮度 | 激活项加 2px 左缘 accent + 切角 + `--raise` 底 | style.css | 低 |
| 卡片 | 半透明 `.028` | 实色 `--panel` + `--line` 1px + 切角 12px | style.css | 中（卡片很多，需逐个核对比度） |
| 按钮 | 圆角 4px，hover 提亮 | 切角 8px；主按钮青填充 + `--on-accent` 字；次级幽灵描边；hover 用 `color-mix` 染青 | style.css | 低 |
| 弹窗 | `.sheet-card` 圆角 | 切角 12px，遮罩 `rgba(4,3,8,.72)` + 6px blur | style.css | 低 |
| 排行榜行 | hover 整行提亮 | hover：左缘 2px accent + `color-mix(in srgb, accent 6%, transparent)` 底 + 右上切角 8px | style.css `.lb-*` | 低（新增块，回退容易） |
| 表格 | 表头无区分 | 表头 `--sunken` 底 + `--line` 下边 + 大写等宽标签 | style.css | 中（列宽可能重算） |
| chart | 网格线偏亮 | 网格降到 `--line`，坐标轴数字 `tabular-nums` | js/app.js 里 chart 配置 | 中（要改 JS 里的色值常量） |
| toast | 纯文字浮块 | 切角 8px + `--raise` 底 + 左侧 3px 状态色条 | style.css | 低 |

`color-mix` 的写法：

```css
.btn:hover {
  border-color: color-mix(in srgb, var(--accent) 50%, var(--line-strong));
  color: color-mix(in srgb, var(--accent) 70%, var(--text));
}
```

这样 hover 不引入新颜色，永远在当前体系内。Tauri 的 WebView2 支持 `color-mix`，Chrome 111+ 也支持，不需要降级方案。

---

## 5. 响应式与触控

不做 voltaic 那种 20 个断点。维持你现有的 1366 / 1200 / 900 / 720 / 560 五档，只补两组媒体查询：

```css
@media (hover: none), (pointer: coarse) {
  /* 触屏：取消 translateY 位移，只留色变；点击区补到 40×40 */
}
@media (forced-colors: active) {
  /* Windows 高对比：切角伪描边失效，回退成真实 border */
}
```

第二组是切角方案的必要补丁——`forced-colors` 模式下 `clip-path` 和伪元素背景会被系统覆盖，卡片会变成无边界色块。这一条不写，视障用户看到的是一堆融在一起的方块。

---

## 6. 无障碍基线

- 全部可聚焦元素 `:focus-visible` 统一 2px `--accent` 描边 + 2px offset
- 排行榜行是 `<button>` 语义，保留 `aria-label`（"加入 XX，排名 N，Rating XXXX"）
- 状态不单靠颜色：涨跌除色外带 `▲▼` 字符
- `prefers-reduced-motion: reduce` 时 `--speed: 0`，漂移光斑与扫描动画整体停掉
- 正文对比度不低于 4.5:1（`--muted` on `--panel` 需实测，`#A9A3C0` on `#14121C` ≈ 7.8:1，达标）

---

## 7. 实施批次

每批独立可发布、独立可回退。

| 批次 | 版本 | 内容 | 文件 | 风险 | 状态 |
|---|---|---|---|---|---|
| ① 令牌层 | v1.18.9 | 面改实色、`--raise`/`--on-accent`、动效乘倍率、切角令牌 | style.css `:root` | 低 | **已发布** |
| ② 形状层 | v1.18.10 | `.cut` 工具类 + 8 类容器套用 | style.css 末尾追加 | 中 | 待做 |
| ③ 组件层 | v1.18.11 | 顶栏/侧栏/按钮/弹窗/toast/表格/`--act-*` 换色 | style.css + index.html + app.js | 中高 | 待做 |
| ④ 氛围与动效 | v1.18.12 | 洗光、HUD 角标、`--ease` 全站替换 | style.css | 低 | 待做 |
| ⑤ 回归收尾 | v1.18.13 | 五档×六屏回归、`forced-colors` 校验、对比度实测 | site-revamp/verify-*.mjs | — | 待做 |

**第①批是分水岭。** 骨架色没变，变的是"面"——实色分层一眼能看出卡片边界，这是后面所有形状与层级工作的地基。第②批开始才是可见的观感变化。

第②批之后每批都要重跑 `verify-round1.mjs`（五档×六屏，判据是「不达标 0/30 屏档」），别攒到最后一起测。

---

## 8. 风险与回退

| 风险 | 影响 | 处置 |
|---|---|---|
| 面改实色后卡片失去背景透视 | 光斑/噪点不再透过卡片，可能显得平 | 已实测 1366/375 四屏，实色面 + 1px 描边反而更清楚；若后续觉得闷，把 vignette 强度提回一档即可 |
| 184 处圆角只改 8 类，新旧混排显脏 | 中 | ②批做完先截图对比，切角与 2px 圆角不要相邻出现 |
| `clip-path` 裁掉 `box-shadow` | 浮动层没阴影会"飘" | 浮动层级改用 `--raise` 实色 + 1px 描边，不依赖阴影 |
| chart 色值写死在 JS 里 | 令牌改了图表不跟 | 先把 `js/app.js` 里的十六进制色值抽成常量表，③批统一改 |
| 改变整体观感但你已习惯旧版 | 体验倒退 | 全部批次合并后保留 `[data-theme="legacy"]` 开关，一键回旧色 |

---

## 9. 验收清单

- [ ] 五档视口（375 / 560 / 900 / 1366 / 1920）× 六屏无横向溢出、无元素重叠
- [ ] 控制台 Error 0 条
- [ ] 128 色阶截图下，`--panel` 与 `--canvas` 可分辨（不糊成一坨）
- [ ] 所有 `:focus-visible` 可见，Tab 走完全站不丢焦点
- [ ] `forced-colors: active` 下卡片仍有边界
- [ ] `prefers-reduced-motion: reduce` 下无循环动画
- [ ] 排行榜 1000 行滚动帧率不低于改版前（`content-visibility: auto` 保留）
- [ ] 分享图渲染结果与页面一致