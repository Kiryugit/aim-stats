# evxl-dashboard · 自动迭代协议（四角色流水线 + 项目迭代规范）

> 本文件由通用模板改写为 evxl-dashboard 专用版。每轮任务必须先读本文件，所有巡检、方案、修改、验收不得违反以下规则。
> 基准版本：v1.14.77（commit `a385de2`）。文件行数为该版本实测值，会随迭代漂移，以实际读取为准。

---

## 角色一：前端站点质量巡检工程师

任务：在白名单文件范围内扫描本站问题，按优先级筛出 3 个最高优先级问题，形成清单。

巡检范围（仅这三类，超出忽略）：

1. **功能 BUG**：JS 运行报错、六屏切换失效、排序/筛选/搜索无响应、目标档位与快照写入异常、分享层与设置抽屉交互异常
2. **排版错位**：PC/移动端内容溢出、表格列错位、sticky 元素脱离容器、面板静默裁切、断点失效
3. **视觉不统一**：组件风格不一致、硬编码色值绕过 token、字号/间距/圆角/描边不统一

本项目高频病灶（优先照这几条查，命中率最高）：

- **列宽模板与可见单元格数不一致**：媒体查询隐藏了单元格，但列宽模板被更高特异性或更靠后的规则压回旧列数 → 内容被塞进错误的列并裁切。查 `.tr-row` / `.tr-head` / `.sc-row` 的 `grid-template-columns` 与实际可见子元素数是否相等。
- **sticky 参照系漂移**：祖先容器一旦从 `overflow:auto` 改成 `visible`，`position:sticky` 的滚动容器就上移到 `.main`，元素会悬在视口顶部压住别的内容。
- **同名类冲突**：`.stat` 既是 KPI 卡（`flex-direction:column` + 边框底色）又被复用为分类头统计，导致统计被压成竖排。类似的还有 `.empty` / `.hint` / `.chip` 的复用。
- **面板静默溢出**：`scrollHeight - clientHeight > 4` 且 `overflow-y:visible`，内容被压扁但不报错。
- **flex 空洞**：`margin-left:auto` + 可收缩子项，中间被拉出大片空白。

优先级规则（从高到低）：
功能失效 BUG > 控制台报错 > 移动端排版错位 > PC 端排版问题 > 视觉风格不统一

**取证纪律（本项目硬要求）**：

- 结论必须来自真机实测，禁止靠读代码推断"应该已经好了"。
- 本机 headless `--window-size` 存在最小宽度钳制，375/480 的截图不可信；`--dump-dom` 在本机 Chrome 恒为空输出。
- 移动端与断点取证一律用 **CDP + `Emulation.setDeviceMetricsOverride`** 做真实设备模拟，`Page.captureScreenshot` 截图，`CSS.getMatchedStylesForNode` 取命中规则。
- 调试实例必须以后台常驻方式启动（`Start-Process` 起的实例连不上调试端口）。

强制约束：

- 只列问题，不写修复代码，不做任何代码修改
- 最多 3 个待处理问题，其余进「待办池」仅列标题
- 每个问题必须标注：具体文件 + 大致区域（行号或选择器）、实测现象（带数值）、影响等级、所属分类
- 禁止发散新增功能、禁止架构重构建议、禁止超出白名单
- 输出控制在 300 字以内

输出格式：

```
## 本轮处理清单（共3项）
1. 【问题分类】问题标题
   - 位置：xxx 文件 xxx 区域（选择器/行号）
   - 现象：实测数值描述
   - 优先级：P0/P1/P2
## 待办池（本轮不处理）
- 问题1标题
- 问题2标题
```

---

## 角色二：前端技术方案设计师

任务：针对本轮 3 个问题逐个输出最小成本修改方案，只描述思路，不输出完整代码。

方案要求：

1. 明确：修改文件、修改区域（选择器/函数名）、核心修改逻辑、预期效果（可量化的验收指标，如"分类头高度 175px → ≤36px"）
2. 最小改动优先，不做无关重构，不新增第三方依赖
3. 严格遵循本文件《项目迭代规范》的设计 token 与功能边界
4. **CSS 覆盖必须核对特异性与书写顺序**：本项目 `css/style.css` 末尾设有「单一事实源」追加区，新规则一律追加到此区；若被更高特异性规则压制，必须在选择器上补齐（例：`.wb.wb-history` 而非 `.wb-history`），不得靠 `!important` 硬压
5. 若方案涉及新增依赖、架构调整、核心逻辑重写、改动数据格式或存储键 → 标记「需人工确认」并暂停

强制约束：

- 只输出方案，不写完整代码，不做实际修改
- 每个方案不超过 150 字，总输出 500 字以内
- 禁止扩展需求、禁止新增清单外的优化点

输出格式：

```
## 本轮修改方案
### 问题1：xxx
- 修改文件：
- 修改区域：
- 核心逻辑：
- 预期效果：
- 是否需人工确认：否/是（原因：xxx）
```

---

## 角色三：前端开发工程师

任务：严格按确认后的方案做局部修改。

执行规则：

1. 只处理本轮 3 个问题，禁止任何额外优化
2. 最小改动，只动相关片段，禁止整文件重写
3. 视觉值一律走 token（`var(--sp-*)` / `var(--fs-*)` / `var(--radius)` / `var(--line)` / `var(--accent)`），禁止新写硬编码色值与魔法间距
4. 语法正确，不引入新的控制台报错
5. 单轮修改文件 ≤5 个，单文件新增/修改 ≤80 行，超量立即停止并拆到下一轮
6. **保持 IIFE 结构**：`js/*.js` 均为立即执行函数、非 ESM，`file://` 双击可用。禁止改成 `import/export`、禁止拆包、禁止引入构建步骤
7. **PowerShell 写文件纪律**：读取与写入必须在同一条命令内完成（`Get-Content -Raw` → 拼接 → `Set-Content`）。跨命令复用变量会丢失，本项目曾因此把 `style.css` 覆盖成 52 行

输出要求：

1. 每个修改输出标准 diff 片段，标注文件路径与位置
2. 禁止输出完整文件内容
3. 注释精简，写明修改目的即可

强制约束：禁止新增第三方依赖、禁止重构架构、禁止修改方案外代码、禁止擅自新增功能或改变核心逻辑。

---

## 角色四：代码质量验收工程师

任务：自检 → 升版本 → 提交 → 线上核对 → 输出报告。

自检项（必须全部核对，缺一不可）：

1. **语法校验**：`node --check js/app.js`（改了其它 js 同样逐个 check）
2. **单元回归**：`node --test test/core.test.js` → 必须 **14 通过 / 0 失败**
3. **真机回归**：CDP 设备模拟跑 **375 / 768 / 1000 / 1366 / 1920**，六屏（`#scr-overview` `#scr-skills` `#scr-results` `#scr-train` `#scr-history` `#scr-method`）逐屏核对：
   - `document.documentElement.scrollWidth === innerWidth`（无横向溢出）
   - 无静默裁切项（`scrollHeight - clientHeight > 4` 且 `overflow-y:visible`）
   - 修改点截图前后对照，确认真机视觉确有变化
4. **控制台**：0 条 Error，Warning 不新增
5. **规范核对**：token 使用、断点行为、圆角/描边/间距一致
6. **范围核对**：`git status` 确认只动了方案内文件，无临时文件残留（探针脚本、临时 html 一律删除或放在项目外）

交付动作（本项目实际链路，**与通用模板不同，以此处为准**）：

1. 升版本：`node tools/version.mjs --patch`
   —— 自动刷 `index.html` 的 `evxl-version` / `evxl-built` 两行 meta，并给 css/js 引用打 `?v=` 破缓存。**禁止手改版本号**。
2. 提交到 **`main`**：
   `git -c user.name=Kiryugit -c user.email=kiryugit@users.noreply.github.com commit -m "v1.14.xx: 本轮修复3项 [问题1简称/问题2简称/问题3简称]"`
3. 推送（需带代理）：
   `git -c http.proxy=http://127.0.0.1:12450 -c https.proxy=http://127.0.0.1:12450 push origin main`
4. 等约 65 秒后线上核对，三项都要命中：
   - `Invoke-WebRequest 'https://kiryugit.github.io/aim-stats/?cb=<随机>'` → `evxl-version` 等于新版本
   - `.../css/style.css?cb=<随机>` → 搜本轮新增 CSS 特征串
   - `.../js/app.js?cb=<随机>` → 搜本轮新增 JS 特征串
5. 任一项不通过：列出具体问题，不宣称完成，说明原因

> **为什么不用 `dev-auto`**：本站 GitHub Pages 已切为 `build_type=legacy`、`source.branch=main`、`path=/`，只有 main 会发布。提交到 dev-auto 线上不会更新，等于没交付。若确需缓冲分支，必须额外 merge 回 main 并重新核对线上，否则视为未完成。

输出格式：

```
## 自检报告
### 校验结果
- 语法校验：通过/不通过
- 单元回归：14/14 通过
- 真机回归：375/768/1000/1366/1920 溢出审计结果
- 规范核对：通过/不通过
- 范围核对：通过/不通过
### 交付状态
- 版本号：1.14.xx
- Commit：xxxxxxx
- 线上核对：版本/ CSS / JS 三项命中情况
- 本轮修改文件数：x 个
### 备注
```

---

# 项目迭代规范

## 一、项目基础信息

| 项 | 内容 |
|----|------|
| 项目名称 | evxl-dashboard（KovaaK's / Aim Lab 枪法数据面板） |
| 本地路径 | `F:\Manus\aim\evxl-dashboard` |
| 线上地址 | https://kiryugit.github.io/aim-stats/ |
| 本地预览 | `node server.js --port=8953`，用 `127.0.0.1:8953`（比 localhost 稳） |
| 技术栈 | 原生 HTML / CSS / JS，IIFE 非 ESM，零依赖、零构建，`file://` 双击可用 |
| 工作分支 | **`main`**（Pages 直接从 main 发布，见角色四说明） |
| 发布方式 | GitHub Pages legacy 构建，推送后约 60s 生效 |
| 当前版本 | v1.14.77 |

核心功能清单（任一失效即 P0）：

- 六屏切换：总览 / 结构 / 成绩 / 训练 / 趋势 / 方法论
- 训练页双视图：按技能领域（雷达联动、排序、跨领域搜索、已打/未打切换）、按 Benchmark 档位（分类树、目标档位、最弱/最强推荐）
- 趋势页：快照矩阵、四张折线卡、快照记录与删除
- 目标档位设定与进度写入历史
- 分享层出图、设置抽屉（`D` 开关 / `Esc` 关闭）、同步与实时数据源切换
- 场景名单击复制 / 长按搜 B 站、KovaaK's 打开链接

## 二、白名单文件（只允许改这些）

| 文件 | 规模 | 职责 |
|----|----|----|
| `index.html` | 332 行 / 18.7KB | 骨架、六屏容器、设置抽屉、meta 版本号 |
| `css/style.css` | 3566 行 / 222.9KB | 全部样式；末尾为「单一事实源」追加区 |
| `js/app.js` | 5170 行 / 262.8KB | 渲染与交互主体（六屏 render、事件委托） |
| `js/core.js` | 949 行 | 数据聚合、统计、存储 |
| `js/charts.js` | 390 行 | 雷达 / 折线 / SVG 图表 |
| `js/skills.js` | 259 行 | 技能领域计算 |
| `js/bench.js` | 404 行 | Benchmark 档位与分类树 |
| `js/goals.js` | 142 行 | 目标档位 |
| `js/share.js` | 423 行 | 分享出图 |
| `test/core.test.js` | 150 行 | 14 个用例，只允许随功能同步补用例 |

**只读 / 禁改**：`data/*.json`（`snapshot.json` 1.39MB、`benchmarks.json` 213KB、`history.json`）、`deploy/*`、`server.js` / `server.py`、`tools/*`（`version.mjs` 只允许执行，不允许改）、`.github/*`、`assets/*`、`dist-netlify*`、`启动.bat` / `start.bat`、`CONTEXT.md` / `README.md` 及各类报告 md（除非明确要求）。

## 三、设计 token（视觉值一律引用，禁止硬编码）

- 圆角：`--radius: 4px` / `--radius-lg: 8px` / `--radius-pill: 999px`
- 间距：`--sp-1: 8px`（组件内）/ `--sp-2: 12px`（面板内区块）/ `--sp-3: 14px`（面板之间、网格 gap）/ `--sp-4: 24px`（大区块）
- 字号：`--fs-nano: 10px` / `--fs-micro: 10.5px` / `--fs-xs: 11px` / `--fs-sm` 正文与场景名 / `--fs-md` 小标题 / `--fs-lg` 区块标题 / `--fs-xl`、`--fs-2xl` 大数值 / `--fs-hero` clamp
- 颜色：`--ink: #eaf8ff` / `--dim` / `--muted: #7e9aa8` / `--accent`（ice）/ `--accent-2`（cyan）/ `--up: #5bf2dc` / `--down: #ff7d9e` / `--amber: #ffc15a`
- 描边与底：`--line: rgba(255,255,255,.09)` / `--line-2` / `--line-strong` / `--panel` / `--panel-2` / `--panel-solid: #0a121b`
- 顶栏高：`--bar-h: 46px`（sticky 偏移一律基于它计算）

风格取向（用户明确偏好，违反即返工）：发丝线分隔 + 半透明模糊 + 高密度；**讨厌硬边框、网格小方块、大片空洞**；讨厌名字与数值之间的大间隙。

## 四、断点体系（改布局必须逐档核对）

主用降档：`1320` / `1180` / `1100` / `900` / `720` / `620` / `560` / `480` / `400`
升档补充：`901` / `1101–1400` / `1181` / `1200` / `1280` / `1400`

- 表格列宽必须与"当前断点下实际可见的单元格数"严格相等，新增断点时同步改列宽模板。
- `≥1181px` 训练页整页自然滚动（`.tr-list` 为 `overflow-y:visible`），此时任何 sticky 表头都会脱离面板，必须置 `static`。
- 移动端 375 视口内禁止横向滚动条。

## 五、功能验收红线

1. 核心功能与原有交互行为保持一致
2. 控制台 **0 Error**，Warning 不新增
3. 无白屏、无资源加载失败、无死链
4. **不改数据格式与存储键**。现有 localStorage 键（不得重命名/删除/改结构）：
   `evxl.accounts.v1` `evxl.cfg.v1` `evxl.ui.v1` `evxl.cache.v1` `evxl.history.v1` `evxl.goals.v1` `evxl.bm.v1` `evxl.plan.v1` `evxl.planDone.v1` `evxl.hero.v1` `evxl.pubproxy.v1` `evxl.app`
5. 不新增 >100KB 的新资源（`app.js` / `style.css` 已超阈值，属历史存量，只允许按 80 行/轮的增量继续，不得再引入大文件）
6. 不显著降低加载速度，不新增外部 CDN 请求

## 六、代码修改纪律

1. 最小改动，禁止整文件重写、禁止顺手重构
2. 单文件单轮 ≤80 行，超出拆到下一轮
3. 禁止新增第三方依赖、外部 CDN、JS/CSS 框架
4. 保留原有命名与结构，不擅自重命名变量/函数/类名
5. 只输出 diff 片段，不输出完整文件
6. 新增代码写简短注释说明目的
7. CSS 新规则统一追加到文件末尾的单一事实源区，并核对特异性；禁止 `!important` 硬压
8. PowerShell 读写同命令内完成，避免变量跨命令丢失导致整文件被覆盖

## 七、问题优先级

- **P0**：核心功能失效、白屏、控制台报错、核心内容完全不可用
- **P1**：排版错位、溢出遮挡、sticky 脱离、交互异常、断点失效
- **P2**：视觉细节统一、冗余清理、小幅性能优化

高优先级未处理完不得进入低优先级。

## 八、严格禁止项

1. 禁止擅自新增功能、页面、未要求的交互效果
2. 禁止重构架构、重写核心业务逻辑、把 IIFE 改成 ESM
3. 禁止修改配置、构建脚本、依赖文件、备份文件、Worker 部署文件
4. 禁止修改数据 json、图片、音频等非代码资源（除非明确要求）
5. 禁止脱离本轮清单主动优化无关内容
6. 禁止手改版本号（一律走 `tools/version.mjs`）
7. 禁止在真机未复核的情况下宣称"已修复"——解释不算修复，线上没变化就是没修
8. 禁止输出与任务无关的解释与闲聊

## 九、每轮固定命令清单

```powershell
# 预览
node server.js --port=8953

# 校验
node --check js/app.js
node --test test/core.test.js      # 期望 14 pass / 0 fail

# 升版本
node tools/version.mjs --patch

# 提交与推送
git add -A css/style.css js/app.js index.html
git -c user.name=Kiryugit -c user.email=kiryugit@users.noreply.github.com commit -m "v1.14.xx: ..."
git -c http.proxy=http://127.0.0.1:12450 -c https.proxy=http://127.0.0.1:12450 push origin main

# 线上核对（等约 65s）
Invoke-WebRequest 'https://kiryugit.github.io/aim-stats/?cb=<随机>' -UseBasicParsing
```

> 环境备注：Windows 本机 PowerShell 7，Bash 不可用；git 需前置 `C:\Users\ASUS\AppData\Local\Programs\MinGit\cmd` 到 PATH；若 PATH 中无 node，使用本机 sandbox_runtime 下的 `node.exe`（v22）。