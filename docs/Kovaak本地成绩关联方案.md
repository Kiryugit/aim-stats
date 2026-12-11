# Kovaak 实时成绩关联方案（v2）

> 结论：**能做，而且比 v1 简单一个量级。**
> 真正的实时源是游戏目录下的 `FPSAimTrainer\stats\*.csv` —— 每局一个文件，里面就有 `Score`、`Scenario`、`Hash`、`Kills`、`Hit/Miss`、`Avg TTK`。
> 不需要解析二进制存档，不需要联网，也不受 6 小时快照的限制。
> 仍然只有一样东西拿不到：**名次与百分位**，它必须来自 kovaaks.com 全服榜。

---

## 1. 为什么现在不实时

取数结构里没有「本地」这条腿：

| 打开方式 | 数据来自 | 刷新节奏 |
|---|---|---|
| 桌面端（Tauri） | 本地反代 `/api` → `api.evxl.app` | 等上游抓一次 |
| Netlify / 自建带转发 | 同源 `/api` 转发 | 同上 |
| GitHub Pages | `data/snapshot.js` | 每 6 小时（`cron '0 */6 * * *'`） |

排行榜另有 `cron '17 * * * *'`，每小时一次。

三条都是云端聚合视图，没有一条能反映「刚打完的这一局」。补上本地直读即可，不需要改同步逻辑。

---

## 2. 实时源：游戏目录的 stats

### 2.1 定位

```
<Steam 库>\steamapps\common\FPSAimTrainer\FPSAimTrainer\stats\
```

本机路径 `F:\Program Files (x86)\Steam\steamapps\common\FPSAimTrainer\FPSAimTrainer\stats`，实测：

| 项 | 值 |
|---|---|
| CSV 数量 | 11,546 个 |
| 总大小 | 62.8 MB |
| 时间跨度 | 2021-11-04 → 2026-12-09 |
| 近 7 天新增 | 12 个 |
| 目录内文件类型 | 只有 `.csv` |

**路径不能硬编码**：玩家可能把游戏装在任意盘、任意 Steam 库。定位办法见 5.1。

### 2.2 每局一个文件

文件名：`<场景名> - <模式> - YYYY.MM.DD-HH.mm.ss Stats.csv`

```
Popcorn MV Medium - Challenge - 2026.12.09-18.39.58 Stats.csv
1wall 6targets small - Challenge - 2026.12.07-02.33.35 Stats.csv
```

文件名里的时间 = 本局结束时刻，和最后一击的时间戳一致。所以**一局打完才落盘**，玩家退图后 1–3 秒内出现新文件。

文件内容三段：

1. **逐击杀明细**：`Kill #, Timestamp, Bot, Weapon, TTK, Shots, Hits, Accuracy, Damage Done, Damage Possible, Efficiency, Cheated, OverShots`
2. **汇总段**（关键）
3. **设备段**：DPI、FOV、灵敏度、准星、分辨率、Avg FPS

### 2.3 汇总段字段（实测全文）

```
Kills:,146          Deaths:,0            Fight Time:,4.618
Time Remaining:,0.0 Avg TTK:,0.410763    Hit Count:,146
Miss Count:,13      Total Overshots:,0   MBS Points:,0.0
Score:,1340.628906  Scenario:,1wall 6targets small
Hash:,7378a811f430b6072d052a75896afb98
```

对照同一条记录的 `TopScores.sav`：hash `7378a811f430b6072d052a75896afb98` 完全一致 —— 两套数据可以按 hash 精确对齐。

**`Score` 就是这一局的官方分数**，不需要自己算（Kovaak 各场景计分规则不同，自己算不可能对）。

派生指标：

| 指标 | 算法 |
|---|---|
| 命中率 | `Hit Count / (Hit + Miss)` = 146/159 = 91.8% |
| 击杀效率 | `Kills / Fight Time` |
| TTK | 直接取 `Avg TTK` |
| 稳定性 | 同场景近 N 局 Score 的标准差 |

### 2.4 辅助源：TopScores.sav

`%LOCALAPPDATA%\FPSAimTrainer\Saved\SaveGames\<SteamID64>\TopScores.sav`

存每图历史最高分（本机 59 条，UE4 `GVAS` 二进制，字段为 `ScenarioName / Score / bIsAccuracyValue / AccuracyOrDamageEfficientcy / ScenarioHash`）。

它的价值现在降为：**历史最高分兜底**。因为只解析最近 N 天的 CSV 就够实时，更早的最高分从这里取，不用把 11,546 个文件全读一遍。

### 2.5 session.sav

只存当前地图、Bot 配置、收藏列表，无任何成绩，**不需要读**。

---

## 3. 能力边界（修正版）

| 能力 | 数据来源 | 实时 |
|---|---|---|
| 每局分数 | stats CSV `Score` | ✅ 秒级 |
| 命中率 / TTK / 击杀效率 | stats CSV 汇总段 | ✅ 秒级 |
| 每图最高分 | CSV 聚合 + TopScores.sav | ✅ |
| 七领域分数、短板、优先级 | 本地聚合 + `core.js` 纯函数重算 | ✅ |
| 平台期判定 | 同场景近 N 局波动 | ✅ 本地就能算 |
| 名次 `#592` | kovaaks.com 全服榜 | ❌ 沿用在线值 + 时间标注 |
| 百分位 `Top 0.13%`、总人数 | 同上 | ❌ 同左 |
| benchmark 档位进度 | 官方难度定义 | ❌ 需在线 |

**校准这条链路可以 100% 本地闭环**，因为校准看的是「自己各领域相对强弱 + 稳定性 + 平台期」，不依赖名次。名次只是展示层的一列。

---

## 4. 三条落地路线

| | A 桌面端 Rust 直读 | B 网页 File System Access | C 手动导入 |
|---|---|---|---|
| 前提 | 装 Tauri 桌面版 | Chrome/Edge + https | 无 |
| 玩家操作 | 零 | 首次授权一次文件夹 | 每次拖文件 |
| 刷新 | 目录监听，秒级 | 页面开着才生效，重开要一次点击恢复 | 手动 |
| 覆盖面 | 只覆盖桌面端 | 覆盖网页玩家 | 兜底 |
| 成本 | 1–1.5 天 | +0.5 天 | +0.2 天 |
| 风险 | 低（纯只读） | 中（Safari/Firefox 不支持，句柄会失效） | 体验差 |

**推荐 A 优先，B 后补，C 只做兜底入口。**

---

## 5. 实现（方案 A）

### 5.1 目录定位

```
1. 注册表 HKCU\Software\Valve\Steam\SteamPath  → Steam 根目录
2. 读 <root>\steamapps\libraryfolders.vdf       → 所有库路径
3. 每个库拼 steamapps\common\FPSAimTrainer\FPSAimTrainer\stats
4. 取第一个存在且含 *.csv 的
5. 全都失败 → 让玩家手动选一次，存进配置
```

不要写死盘符，也不要假设只有一个库。

### 5.2 增量索引

首次扫描只读**文件名**建索引（场景名 + 结束时间），不解析内容。11,546 个文件约 0.3–1 秒，可接受。

之后只处理：
- mtime 更新过的文件
- 新增文件

更早的历史用 `TopScores.sav` 的最高分兜底，不需要解析完所有 CSV。

### 5.3 监听

```
notify 监听 stats 目录（Create / Modify / Rename）
→ 新文件出现后等 1.5 秒、确认大小不再变化
→ 解析 → emit "kovaak:round"
```

等 1.5 秒是因为 UE 是边写边刷，直接读会拿到半截文件。

### 5.4 解析

只读文件尾部（汇总段在最后 50 行内），用 `read_from_end` 或读全文件（单文件 5 KB 左右，直接读也行）。

按 `Key:,Value` 逐行切，取 `Score / Scenario / Hash / Kills / Hit Count / Miss Count / Avg TTK / Fight Time / Time Remaining`。

`Time Remaining:0.0` 配合 `Challenge Start` 可判「打满」还是「中途退出」——退出局不该进校准样本，要过滤掉。

### 5.5 校准链路

```
新局 CSV
  → 归一化场景名（hash 优先）
  → 归到七领域之一（复用站点场景表）
  → 该领域取「历史最高分 + 近 10 局分」
  → computeSkill 重算分数
  → 短板排序 / 平台期检测 / 训练清单刷新
```

`core.js` 里的 `computeSkill / scenarioTrend / dailyPlan` 全是纯函数、零 DOM 依赖，可以直接复用，不需要重写。

### 5.6 UI

设置页新增「本地成绩」：

- 路径（自动定位结果，可改）
- 状态：已连接 / 未检测到 / 未授权
- `上次同步 22:31 · 新增 3 局`
- 「立即扫描」+「监听本目录」开关

成绩页每行加一个小标记：`本地 · 22:31`（分数来自本地）/ `名次滞后`（rank 来自在线）。

### 5.7 边界

| 场景 | 处理 |
|---|---|
| 中途退出（Time Remaining > 0） | 不进校准样本，只记一条 |
| 文件正在写 | 等 1.5s + 大小稳定校验 |
| 场景 hash 匹配不到 | 退回场景名归一化匹配 |
| 玩家有多个 Steam 库 | 全部扫描，取有数据的 |
| 没装 Kovaak | 显示「未检测到」，其余功能零影响 |
| 文件名含特殊字符 | 按 ` - ` 从右往左切，不用正则硬解 |

---

## 6. 工期

| 期 | 内容 | 工时 |
|---|---|---|
| P0 | 验证版：`server.js` 加 `/api/local`，localhost 下先跑通「打完一局页面变」 | 0.2 天 |
| P1 | Rust 目录定位 + 解析 + IPC + 设置页手动扫描 | 0.5 天 |
| P2 | 目录监听 + 前端增量刷新 | 0.5 天 |
| P3 | 校准链路对接（领域分/短板/平台期）+ 行内标注 | 0.5 天 |
| P4 | 六档回归 + 无存档/多库/中途退出降级 + 发版 | 0.3 天 |

比 v1 少一半，因为不用啃 GVAS 二进制。

---

## 7. 验收

1. 打完一局，**5 秒内**该场景分数变化，页面不刷新。
2. 中途退出的那局不进校准样本。
3. 11,546 个历史文件首次索引 < 2 秒，不卡界面。
4. 多 Steam 库时能自动找到有数据的那个。
5. 未装 Kovaak 的机器无报错、无弹窗。
6. `file://`、`localhost`、Pages 三种打开方式都不崩（网页端自动隐藏该模块）。

---

## 8. 风险

| 风险 | 影响 | 应对 |
|---|---|---|
| Kovaak 改 CSV 格式 | 解析失败 | 缺 `Score` 就跳过该文件并计数，UI 提示「N 个文件格式不支持」，不崩 |
| 玩家换 Steam 库 | 路径失效 | 每次启动重定位，失败回退到上次路径 |
| 分数口径差异（部分场景 Score 是 ACC） | 校准偏差 | 用 `bIsAccuracyValue`（TopScores.sav 里有）判断口径，不与分数混算 |
| 名次长期不更新 | 误导 | 所有在线字段强制显示时间戳 |

---

## 9. 附录：取证

| 文件 | 说明 |
|---|---|
| `site-revamp/parse-topscores.mjs` | GVAS 最高分解析（现降级为兜底路径） |
| `site-revamp/topscores-parsed.json` | 解析结果 |
| `site-revamp/probe-sav.mjs` | 二进制结构探针 |

v1 里那条「59 条只解析出 29 条」的问题，在 v2 里已不构成风险：CSV 是纯文本 `Key:,Value`，无字节对齐问题，且只有 CSV 缺失时才回退到 GVAS。
