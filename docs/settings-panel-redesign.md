# 设置面板重构 · 设计方案

> 版本：v1.1（2026-12-09）· 第 1 轮已执行
> 对应项目版本：v1.18.3
> 迭代等级：**L2 优化级**
> 影响文件：`js/app.js`、`css/style.css`（第 1 轮未动 `index.html`；第 2 轮要动）
> 状态：第 1 轮已交付（v1.18.2 + 配色修正 v1.18.3），第 2 轮待开发
>
> **v1.1 修订说明**：v1.0 把面板方向写反了（写成"从左侧弹出、改到右侧抽屉"），
> 实际 `#debug` 从 v1.17 起就是 `position: fixed; right: 0`，从来不在左侧；
> 用户真实意图是**左下角从底栏向上弹出**。本次按实测结果与已交付实现回写全部数值。

---

## 一、问题诊断

| # | 现状问题 | 实测/观察 | 影响 |
|---|---|---|---|
| 1 | 面板从右侧整块滑出 | `position: fixed; right: 0`，自顶栏下方一直铺到屏幕底部，宽 372px、高占比 75%+，在宽屏上与主内容争夺视区 | 侵入感强，是本次改造的主因 |
| 2 | 功能平铺无分组 | 账号 / 导出 / 外观 / 同步 / 动效 / 代理 / 危险操作纵向连排 | 找选项要扫全屏，识别成本高 |
| 3 | 说明文案常驻 | 同步机制、代理用法、动效逐项说明均为长句常驻 | 占掉约 1/3 面板高度，信息密度被拉低 |
| 4 | 权重不分 | 账号切换（高频）与清空历史（极低频）视觉权重一致 | 高频操作不够快，危险操作不够远 |
| 5 | 控件不成体系 | 按钮尺寸不一、对齐方式混用、输入框与按钮高度不等 | 缺少秩序感 |
| 6 | 无扩展位 | 结构为纯网页版设计 | 桌面端设置（热键/置顶/自启）加进去只能继续往下堆 |

---

## 二、改造目标

1. 入口保持在左下角，**面板改到左下角、从底栏上沿向上弹出**（`transform-origin: bottom left`），不再从右侧整块滑出、不压顶栏。
2. 按「使用频率 + 功能属性」重排为 5 组，高频前置、低频折叠、危险隔离。
3. 说明文字默认收起，改问号 tooltip，压缩常驻高度（实测目标 534px，较原版减少 11%）。
4. 预留桌面端专属分组，Tauri 环境渲染、网页版隐藏。

**不做**：不改数据源、不改同步逻辑、不改 localStorage 键、不加依赖、不改 IIFE 结构。

---

## 三、交互形态

### 3.1 入口

- 位置：左下角，与左侧导航项同一套样式（图标 + 文字，左对齐）
- 选中态：弱底色 + 左侧 2px accent 竖线，不做高亮填充按钮
- 现有 `#debug` 的触发逻辑保留，只换容器、定位与出现方向

### 3.2 面板

| 项 | 规范（v1.18.3 实测） |
|---|---|
| 定位 | `position: fixed; left: 0; bottom: var(--bar-h)`，`transform-origin: bottom left` |
| 宽度 | 桌面 340px（`max-width: none`）；≤1180px 时 300px；≤720px 时全宽 `100%` |
| 高度 | `max-height: calc(100vh - var(--bar-h) * 2 - 8px)`；≤720px 改 `calc(100vh - var(--bar-h) - 8px)`；实测常驻 534px |
| 边界 | 仅上、右两条 1px `var(--line)`，无外阴影、无圆角、无 `backdrop-filter` |
| 底色 | `linear-gradient(180deg, rgba(255,255,255,.022) 0%, rgba(255,255,255,0) 12%), var(--bg-2)`（即 #0E0E11，比页面 #0B0B0D 亮 3 级） |
| 滚动 | 三段式 `.set-hd`(32px) / `.set-body`(唯一滚动区) / `.set-ft`(26px)，`overscroll-behavior: contain` |
| 层级 | 高于主内容，低于分享层与二次确认弹窗；打开时去掉模态压暗（`body.debug-open::before { opacity: 0 }`） |

### 3.3 开合逻辑

- 打开：150ms ease-out，`translateY(10px) scale(.995) → none`，`opacity: 0 → 1`
- 关闭：三种方式等价 —— ✕ 按钮（`#dbg-close`）/ `Esc` / 点击面板外主内容区（`closest('.sheet')` 放过分享层与说明层）
- 不记忆展开状态，进页面默认关闭
- 焦点管理：打开时焦点移到面板首个可聚焦项，关闭时还给入口按钮

---

## 四、信息架构（自上而下）

```
✕ 设置                        ← .set-hd（32px）
────────────────────────
账号  3
  [.acct-list：30px 头像 + 名称 + 状态点 + 「当前」胶囊]
  [.set-inp SteamID64 / 昵称 / 链接 + .set-btn 添加]
  [.set-inp 备注名（可留空） + .set-help ?]
────────────────────────
导出  先预览再存
  [分享图] [竖版卡] [JSON] [成绩CSV]     ← .set-tools 1×4 单行，26px 高
────────────────────────
外观
  密度      [紧凑 | 舒适]              ← .seg 两段式
  背景动效 8 项 ▼                      ← .set-fold 折叠，内部 .fx-grid 8 个 checkbox
────────────────────────
数据
  上次同步 —                      ← .set-line
  [?] 数据源说明                  ← .set-note
  [立即同步] [记录快照]            ← .set-tools.is-pair 次要按钮
  数据明细 ▼                      ← 成绩 / 场景 / 历史 / 目标
────────────────────────
▼ 更多                           ← .set-fold.set-fold-more
  自定义代理 [输入框]
  清空缓存 / 清空历史（弱红描边，二次确认）
────────────────────────
获取 SteamID ↗ · 算法说明 · v1.18.3   ← .set-ft（26px，版本读 meta，不写死）
```

> **第 1 轮实际交付 ≠ 本方案全部内容**，两处按现状写：
> 1. 主题切换已在 v1.17.26 下线（`css/style.css` 154–156 行注释），外观组没有主题行，以后也不加。
> 2. 「动效强度三档下拉」是**第 2 轮待做**；当前外观组里是 **8 项 checkbox 折叠**（`#fx-grain` 等），
>    不存在 10 项，也不存在三档聚合控件。桌面端分组（热键/置顶/自启）同样尚未实现。

### 4.1 账号组（最高频）

- 头像 30px（账号菜单内），行高实测 42px
- 当前账号标识：左侧 2px accent 竖线 + 文字 `--ink` + 「当前」胶囊，取消整块高亮背景
- 状态点固定头像右下角（6px 圆点 + 2px 底色描边分离），不单独占行
- 添加账号：默认只留输入框 + 按钮；「写法说明」改为 `?` 图标 tooltip
- 首屏空白 BUG（快照已就位时列表不渲染）已在 v1.18.3 修复

### 4.2 导出组

- 4 个大按钮 → **1×4 单行**小型工具按钮：图标 + 短文字，高度 26px（与面板其它控件统一）
- 不再分两排（v1.18.2 已按 340px 宽度实测，单行更省 40px 高度）
- 「先预览再存」降为右上角灰色小字，不单独占行

### 4.3 外观组

- 统一「左标签 + 右控件」单行布局，行高 36px
- ~~主题 [下拉]~~ —— 主题切换已下线，不设该行
- 背景动效：**现状是 8 项 checkbox 折叠**（`.fx-grid`）；第 2 轮再聚合成「关闭 / 精简 / 完整」三档下拉，明细降为次级折叠
- 改动即时生效，不设保存按钮；点击后浮「已保存」提示 1.2s（`.set-saved`，`role="status"`）

### 4.4 数据组

- 只留「上次同步时间 + 数据状态」；成绩数 / 场景数 / 历史数折叠进详情
- 「立即同步」「记录快照」降为次要按钮
- 同步机制说明 → tooltip

### 4.5 更多组（默认折叠）

- 折叠标题一行，展开后内容区缩进
- 危险操作：容器 1px 弱红描边（`color-mix` 或半透明红），按钮为文字式弱样式
- 每次危险操作触发极简二次确认（复用现有确认弹窗，不新造组件）
- 桌面端分组用环境判断渲染：`window.__TAURI__` 存在才生成，网页版 DOM 里不出现 —— **第 2 轮实现，当前未做**

### 4.6 底部

- 版本号读 `meta[name="evxl-version"]`，不硬编码（已实现：`.set-ver`，`buildSettingsPanel()` 里读 meta）
- 算法说明、获取 SteamID 用灰色小字链接（已实现：`#dbg-method` 按钮 + `#dbg-find` 外链）

---

## 五、视觉规范

### 5.1 尺寸与间距

| 项 | 实测值 | 说明 |
|---|---|---|
| 面板内左右内边距 | **12px**（`.set-hd` / `.set-body` / `.set-ft` 统一） | 用了 raw 12px，等于 `--sp-2` 基准值；compact 档 `--sp-2` 是 9px，故此处未走 token |
| 分组纵向内边距 | **8px 0**（`.set-grp`），组间靠 1px `rgba(255,255,255,.055)` 分隔线 | 不用 margin 堆间距 |
| 组内行距 | 分组标题下 5px、`.set-line` 下 4px | 属已知碎值，checklist 记为 P2 |
| 分组标题 | 11px / 600 / `--muted` | `--fs-xs` |
| 正文与选项标签 | 12.5px，`--ink` 或 `--dim` | `--fs-sm` |
| 辅助说明 | 10.5px / `--faint` | `--fs-micro` |
| 控件高度 | 输入框 / 按钮 / 分段 26px（**待定：是否升 28px**），开关 18px 轨道 | — |
| 圆角 | 控件 0，面板 0，按钮组 0 —— 全站哑光无圆角，`--radius` 保留但不用于面板 | — |
| 触控区 | `.set-x` 22×22、`.set-help` 24×26、`.set-fold summary` 24 高（≤720 时是否补到 40×40 待定） | — |

### 5.2 颜色

- 只允许引用现有 token（`--ink` / `--dim` / `--muted` / `--faint` / `--line` / `--accent` / `--panel*`）
- 危险色用 `--down` 的 40% 透明度做描边、100% 做文字，不做填充
- 禁止在本次改造中新增硬编码色值；确需新增必须先补进 `:root`

### 5.3 动效

| 动作 | 时长 | 缓动 |
|---|---|---|
| 面板开合 | 150ms | ease-out |
| 悬停描边/亮度 | 120ms | linear |
| 折叠展开高度 | 160ms | ease-out |
| 开关滑块 | 120ms | ease-out |

- 全部纳入 `prefers-reduced-motion: reduce` 降级：动效置 0.01ms
- 禁止弹跳；主位移只允许「向上 10px + scale(.995)」这一种，不用大幅滑入

---

## 六、结构建议（DOM 骨架）

```html
<aside class="debug set-panel" id="debug" role="dialog" aria-modal="true" aria-hidden="true" aria-label="设置">
  <header class="set-hd">
    <span class="set-hd-t">设置</span>
    <button type="button" class="set-x" id="dbg-close" aria-label="关闭设置 (Esc)">✕</button>
  </header>

  <div class="set-body">
    <section class="set-grp">
      <h3 class="set-grp-t">账号 <span class="set-fold-n" id="dbg-acct-num"></span></h3>
      <div class="acct-list" id="dbg-accounts"></div>
      <div class="acct-add" id="acct-add-box">
        <div class="set-add-row">
          <input class="set-inp" id="dbg-new-id" placeholder="SteamID64 / 昵称 / 链接">
          <button class="set-btn is-solid" id="dbg-add">添加</button>
        </div>
        <div class="set-add-row is-sub">
          <input class="set-inp" id="dbg-new-name" placeholder="备注名（可留空）">
          <button class="set-help" id="dbg-id-help">?</button>
        </div>
      </div>
    </section>

    <section class="set-grp">
      <h3 class="set-grp-t">导出 <em>先预览再存</em></h3>
      <div class="set-tools">…4 个 .set-tool，1×4 单行…</div>
    </section>

    <section class="set-grp">
      <h3 class="set-grp-t">外观</h3>
      <div class="set-row">
        <span class="set-lb">密度</span>
        <div class="seg" id="dbg-seg">…紧凑 / 舒适…</div>
        <select id="dbg-density" hidden aria-hidden="true">…</select>
      </div>
      <details class="set-fold">
        <summary>背景动效 <span class="set-fold-n">8 项</span></summary>
        <div class="fx-grid">…8 个 checkbox（#fx-grain 等）…</div>
      </details>
    </section>

    <section class="set-grp">
      <h3 class="set-grp-t">数据</h3>
      <p class="set-line"><span>上次同步</span><b id="kv-at">—</b><i id="kv-data">—</i></p>
      <p class="set-note" id="dbg-api-note">—</p>
      <div class="set-tools is-pair">…立即同步 / 记录快照…</div>
      <details class="set-fold"><summary>数据明细</summary>…成绩 / 场景 / 历史 / 目标…</details>
    </section>

    <details class="set-fold set-fold-more" id="dbg-more">
      <summary>更多</summary>
      <div class="set-field"><span class="set-lb">自定义代理</span><input class="set-inp" id="dbg-proxy"></div>
      <div class="set-danger">…清空缓存 / 清空历史…</div>
    </details>
  </div>

  <footer class="set-ft">
    <a id="dbg-find" href="https://beta.evxl.app/ratings" target="_blank" rel="noopener">获取 SteamID ↗</a>
    <button type="button" id="dbg-method">算法说明</button>
    <span class="set-ver">v1.18.3</span>
  </footer>
  <div class="set-saved" id="dbg-saved" role="status" aria-live="polite">已保存</div>
</aside>
```

> **第 1 轮的临时状态**：上述内容目前由 `js/app.js:4223 buildSettingsPanel()` 在运行时
> 塞进 `index.html` 里那个空的 `<aside class="debug" id="debug">`（旧标记 165–274 行成为死代码）。
> 第 2 轮把骨架直接写回 HTML、删掉这 110 行。
> **类名以实际实现为准**（已 grep `css/style.css` 与 `js/app.js` 核对）：
> `set-hd` / `set-hd-t` / `set-x` / `set-body` / `set-ft` / `set-ver` / `set-grp` / `set-grp-t` /
> `set-fold` / `set-fold-n` / `set-fold-more` / `set-line` / `set-note` / `set-row` / `set-field` /
> `set-lb` / `set-inp` / `set-btn` / `set-tool` / `set-tools` / `set-help` / `set-add-row` /
> `set-danger` / `set-dbtn` / `set-saved`；另有复用的旧类 `.acct-list` / `.acct-add` / `.seg` / `.kv`。
> v1.0 写的 `set-panel__hd`、`set-grp__t`、`set-sel`、`set-seg`、`set-acct-list`、`set-acct-add`
> **都不存在**，按本文执行会写出空样式。

**类名约定**：统一 `set-` 前缀，避免与现有 `.stat` / `.empty` / `.chip` 这类已复用类冲突（本项目已有同名类踩坑记录）。

---

## 七、JS 改造点

| 位置 | 改动 | 说明 |
|---|---|---|
| 现有设置面板渲染函数 | 容器由「右侧全高」改「左下角上弹」，加 `set-panel` 类 | 内容结构按第五节骨架重组；已落地的为 `buildSettingsPanel()` |
| 打开/关闭逻辑 | `aria-hidden` 同步、焦点管理、`Esc` 与外部点击关闭 | ✕ 用 `id="dbg-close"`（不是 `data-act`），三条关闭路径都走 `closeSettings()` |
| 打开时数据刷新 | `toggleSettings` 里快照已就位也要调 `syncDebugPanel()` | v1.18.3 修掉的真 bug：原来只在快照为空时才拉取，导致首次打开账号组空白 |
| 动效强度 | 新增三档映射到原有 **8 项**开关的组合值 | 保留原有开关状态存储，只是上层多一个聚合入口 |
| 桌面端分组 | `window.__TAURI__` 判断后追加节点 | 网页版不生成 |
| 危险操作 | 复用现有确认弹窗 | 不新造组件 |

**兼容要求**：原有 localStorage 键（`evxl.cfg.v1` / `evxl.ui.v1` 等）一个都不改；动效强度若需持久化，只能新增字段，不得重命名旧字段，且旧值缺失时按「完整」兜底。

---

## 八、改动清单

| 文件 | 操作 | 内容 | 风险 | 等级 |
|---|---|---|---|---|
| `css/style.css` | 追加（文件末尾单一事实源区） | `.set-` 系列 **186 行**（已落地 4321 行起） | 低：新前缀，无选择器冲突 | L2 |
| `js/app.js` | 局部修改 | 设置面板渲染与开合逻辑 **157 行**（已落地 4218 行附近） | 中：涉及现有 DOM 结构，需逐屏回归 | L2 |
| `index.html` | **第 1 轮不改，第 2 轮改** | 删旧 `<aside class="debug">` 约 110 行死代码，骨架搬回 HTML | 中：删错会丢节点 | L2 |

预估合计：约 300 行，**已拆两轮**。第 1 轮（已交付）＝容器 + 五组骨架；第 2 轮（待做）＝动效强度聚合 + 桌面端分组 + 清 index.html + 骨架搬回 HTML。

---

## 九、验收标准

| # | 项 | 判定 |
|---|---|---|
| 1 | 面板从**左下角向上弹出**，不压顶栏、不遮挡左侧导航 | 1366 下截图确认（已过） |
| 2 | 关闭三路径（✕ / Esc / 点外部）全部生效 | 手动逐个验证（已过） |
| 3 | 账号切换、添加账号、4 项导出、密度、动效、同步全部可用（**无主题项**） | 功能回归 |
| 4 | 面板常驻高度控制在 534px 基线 ±5%（较原版缩短 11%） | 量 `scrollHeight` 对比 |
| 5 | 375 / 768 / 1000 / 1366 / 1920 无横向溢出、无元素截断 | CDP 五档真机 |
| 6 | `prefers-reduced-motion` 降级生效 | 模拟媒体特性验证 |
| 7 | 网页版 DOM 中不存在桌面端分组节点 | 控制台查节点 |
| 8 | 控制台 0 Error，14/14 单测通过 | 必过 |
| 9 | 键盘可完整操作（Tab 顺序、焦点可见、Esc 关闭） | 手动 + 可访问性核对 |

---

## 十、风险与回滚

| 风险 | 概率 | 应对 |
|---|---|---|
| `set-` 前缀与既有样式冲突 | 低 | 落地前 `grep set- css/style.css` 确认无同名 |
| 设置项 DOM 改动导致事件委托失效 | 中 | 关闭按钮改回 `id="dbg-close"` 直连；其余 `data-act` 值保持不变，只改结构不改属性 |
| 面板改左下后移动端全宽遮挡内容 | 中 | ≤720px 全宽 + 独立滚动，关闭后恢复 |
| 动效强度聚合后旧开关状态丢失 | 中 | 只读旧字段做映射，写回时新旧字段并存 |

**回滚方式**：改动集中在单个 commit，异常直接 `git revert <commit>`；CSS 为纯追加，回滚后无残留规则影响。

---

## 十一、执行建议

1. ~~先做第 1 轮：容器右侧化~~ → **已做：容器左下角化 + 五组骨架 + 文案精简**（v1.18.2 `4449067`，配色修正 v1.18.3 `c761231`）。
2. 验收通过后再做第 2 轮：动效强度三档、桌面端分组、tooltip 体系、清 index.html 死代码、骨架搬回 HTML。
3. 每轮单独升 patch 版本，不合并成一次大提交。

---

## 十二、执行记录

| 轮次 | 版本 | commit | 内容 | 遗留 |
|---|---|---|---|---|
| 第 1 轮 | v1.18.2 | `4449067` | 左下角上弹（`left:0; bottom:var(--bar-h)`、`transform-origin:bottom left`、150ms ease-out）、五组骨架、三路径关闭、常驻高度 600→534px | 首屏账号组空白 |
| 配色修正 | v1.18.3 | `c761231` | 底色从 `--panel-solid`(#141417) 改 `--bg-2` + 顶部 2.2% 白渐变(#0E0E11)；修 `toggleSettings` 快照已就位时不刷新；`.set-line i` 改 `::before "·"` 消除 200px 空洞 | — |
| 第 2 轮 | 待定 | — | 动效三档、桌面端分组、tooltip、清 index.html、骨架搬回 | — |

**实测基线（v1.18.3，`site-revamp/probe-setpanel.mjs` 五档）**

- 面板 340×534 @1366；300 宽 @≤1180；100% 宽 @≤720
- 分组高度：账号 156 / 导出 66 / 外观 93 / 数据 133 / 更多 24，加头 32 + 脚 26
- 行高 42（账号行）／36（外观行），控件 26px，头像 30px
- 无圆角、无阴影、无 `backdrop-filter`，仅上/右各 1px `var(--line)`