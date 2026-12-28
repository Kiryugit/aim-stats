/* EVXL 中文化 —— 词典查询与动态规则（纯函数，可在 Node 中独立测试） */
(function (root) {
  'use strict';

  var SOURCES = [
    root.EVXL_ZH_DICT_UI,
    root.EVXL_ZH_DICT_PAGES,
    root.EVXL_ZH_DICT_LEGAL,
    root.EVXL_ZH_DICT_EXTRA
  ];

  var EXACT = new Map();
  var LOWER = new Map();

  function normKey(s) {
    return String(s)
      .replace(/\u00a0/g, ' ')
      .replace(/[’‘`´]/g, "'")
      .replace(/[“”]/g, '"')
      .replace(/…/g, '...')
      .replace(/\s+/g, ' ')
      .trim();
  }

  SOURCES.forEach(function (dict) {
    if (!dict) return;
    Object.keys(dict).forEach(function (k) {
      var nk = normKey(k);
      if (!nk) return;
      EXACT.set(nk, dict[k]);
      var lk = nk.toLowerCase();
      if (!LOWER.has(lk)) LOWER.set(lk, dict[k]);
    });
  });

  function lookup(s) {
    if (EXACT.has(s)) return EXACT.get(s);
    if (s.length >= 3) {
      var lk = s.toLowerCase();
      if (LOWER.has(lk)) return LOWER.get(lk);
    }
    return null;
  }

  var MONTHS = {
    Jan: '1', Feb: '2', Mar: '3', Apr: '4', May: '5', Jun: '6',
    Jul: '7', Aug: '8', Sep: '9', Sept: '9', Oct: '10', Nov: '11', Dec: '12'
  };
  function monthZh(mon) {
    var n = MONTHS[mon];
    return n ? n + ' 月' : mon;
  }
  var UNITS = { s: '秒', m: '分钟', h: '小时', d: '天' };

  var RULES = [
    /* ---------- 玩家基准详情页 / 玩家评分明细页 / 表格设置（1.0.3 新功能） ---------- */
    [/^(.+)'s (KovaaK's|Aimlabs|Aimbeast|SkillPractice) (benchmarks|ratings)$/, function (m, name, game, what) {
      return name + ' 的 ' + game + (what === 'ratings' ? ' 评分' : ' 基准测试');
    }],
    [/^Return to (.+)'s profile$/, '返回 $1 的个人资料'],
    [/^(.+?) Complete$/, function (m, name) {
      var t = lookup(name) || translateCore(name) || name;
      return t + ' 已完成';
    }],
    [/^([A-Za-z]+)_(\d+)$/, function (m, tier, n) {
      var t = lookup(tier);
      return t ? t + ' ' + n : m[0];
    }],
    [/^(\d+)% to ([A-Za-z][A-Za-z ]+)$/, function (m, pct, tier) {
      var t = lookup(tier) || translateCore(tier) || tier;
      return '距' + t + '还差 ' + pct + '%';
    }],
    [/^(.+) \+(\d+)%$/, function (m, name, pct) {
      var t = lookup(name) || translateCore(name) || name;
      return t + ' +' + pct + '%';
    }],
    [/^of ([\d,]+)$/, '共 $1 人'],
    [/^of ([\d,]+) · Top ([\d.]+)%$/, '共 $1 人 · 前 $2%'],
    [/^(#[\d,]+) of ([\d,]+) · Top ([\d.]+)%$/, '$1 / 共 $2 人 · 前 $3%'],
    [/^Rating ([\d,.]+)$/, '评分 $1'],
    [/^([\d.]+)x better$/, '优于平均 $1 倍'],
    [/^([\d.]+)x worse$/, '低于平均 $1 倍'],
    [/^If (.+) matched your current average, your new average would be Top ([\d.]+)%\.$/, function (m, skill, pct) {
      var t = lookup(skill) || translateCore(skill) || skill;
      return '如果' + t + '达到你当前的平均水平，你的新平均将进入前 ' + pct + '%。';
    }],
    [/^Show top (\d+) results$/, '显示前 $1 项成绩'],
    [/^Other (\d+) results$/, '其他 $1 项成绩'],
    [/^Every benchmark table \/ (\d+) custom settings?$/, '所有基准测试表格 / $1 项自定义设置'],
    [/^Changed \((\d+)\)$/, '已更改（$1）'],
    [/^(\d+)deg$/, '$1°'],
    [/^([\d,.]+) Experience across (\d+) scenarios?\.$/, '$2 个场景共 $1 经验评分。'],
    [/^View scores for (.+)$/, '查看 $1 的成绩'],
    [/^Edit score ([\d,.]+)$/, '编辑分数 $1'],
    [/^(.+) leaderboard, #([\d,]+)$/, function (m, name, rank) {
      var t = lookup(name) || translateCore(name) || name;
      return t + '排行榜，第 ' + rank + ' 名';
    }],
    [/^#([\d,]+) · Top ([\d.]+)%$/, '第 $1 名 · 前 $2%'],
    [/^View (\d+) issues?$/, '查看 $1 个问题'],
    [/^Jump to benchmark leaderboard position (\d+)$/, '跳转到基准排行榜第 $1 名'],
    [/^Share of players: from (.+) to (.+)$/, '玩家占比：$1 至 $2'],
    [/^(.+), (.+?) \((KovaaK's|Aimlabs|Aimbeast|SkillPractice)\)$/, function (m, bench, diff, platform) {
      var d = lookup(diff) || translateCore(diff) || diff;
      return bench + '，' + d + '（' + platform + '）';
    }],
    [/^(.+): Top ([\d.]+)%$/, function (m, name, pct) {
      var t = lookup(name) || translateCore(name) || name;
      return t + '：前 ' + pct + '%';
    }],
    [/^(.+): (#[\d,]+) of ([\d,]+) players, Top ([\d.]+)% Rating ([\d,.]+)$/, function (m, name, rank, total, pct, rating) {
      var t = lookup(name) || translateCore(name) || name;
      return t + '：' + rank + ' / 共 ' + total + ' 名玩家 · 前 ' + pct + '%，评分 ' + rating;
    }],
    [/^(.+): (#[\d,]+) of ([\d,]+) players, Top ([\d.]+)% Average ([\d.]+)%: its skills' Top %s combined with an average that counts the weaker one a little less than a plain average, lower is better\. Its leaderboard ranks players by this\.$/, function (m, name, rank, total, pct, avg) {
      var t = lookup(name) || translateCore(name) || name;
      return t + '：' + rank + ' / 共 ' + total + ' 名玩家 · 前 ' + pct + '%。平均 ' + avg + '%：由各子技能的前百分比合并计算，其中较弱项权重略低于普通平均，越低越好；该排行榜按此排名。';
    }],
    [/^(.+): (#[\d,]+) of ([\d,]+) players, Top ([\d.]+)%$/, function (m, name, rank, total, pct) {
      var t = lookup(name) || translateCore(name) || name;
      return t + '：' + rank + ' / 共 ' + total + ' 名玩家 · 前 ' + pct + '%';
    }],
    [/^(.+): Top ([\d.]+)%\. At the average, Versatility would be Top ([\d.]+)%\.$/, function (m, name, pct, avg) {
      var t = lookup(name) || translateCore(name) || name;
      return t + '：前 ' + pct + '% 达到平均水平时，全能评分可进入前 ' + avg + '%。';
    }],
    [/^(#[\d,]+) of ([\d,]+) players on the (.+) leaderboard \(Top ([\d.]+)%\)\.$/, function (m, rank, total, name, pct) {
      var t = lookup(name) || translateCore(name) || name;
      return t + '排行榜第 ' + rank.replace('#', '') + ' 名 / 共 ' + total + ' 名玩家（前 ' + pct + '%）';
    }],
    [/^The best (\d+) of (\d+) results, best first: half of Peak from the best (\d+), 90% from the best (\d+)$/, '共 $2 项成绩中最好的 $1 项（由高到低）：前 $3 项贡献一半巅峰评分，前 $4 项贡献 90%'],
    [/^(\d+) results, best first: half of Experience from the best (\d+), 90% from the best (\d+)$/, '$1 项成绩（由高到低）：前 $2 项贡献一半经验评分，前 $3 项贡献 90%'],
    [/^Top ([\d.]+)[–-]([\d.]+)%$/, '前 $1–$2%'],
    [/^days in (\d{4})$/, '天（$1 年）'],
    [/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec) (\d{4})$/, function (m, mon, y) { return y + ' 年 ' + monthZh(mon); }],
    [/^(\d+) results$/, '$1 项成绩'],
    [/^(\d+) current records? set$/, '$1 条当前纪录'],
    [/^Records that day: from (\d+) to (\d+)$/, '当日纪录数：$1 至 $2'],
    [/^Current records by day, (\d{4})$/, '$1 年按天统计的当前纪录'],
    [/^(\d{1,2}) ([A-Z][a-z]{2,3}) (\d{4}), No current records set$/, function (m, d, mon, y) {
      return y + ' 年 ' + monthZh(mon) + ' ' + parseInt(d, 10) + ' 日，无当前纪录';
    }],
    [/^(\d{1,2}) ([A-Z][a-z]{2,3}) (\d{4}), (\d+) current records? set, (.+?)[,.] View day details$/, function (m, d, mon, y, n, tail) {
      var tr = tail.replace(/\bTop ([\d.]+)%/g, '前 $1%').replace(/,\s*and (\d+) more\.?/g, ' 等 $1 条');
      return y + ' 年 ' + monthZh(mon) + ' ' + parseInt(d, 10) + ' 日，' + n + ' 条当前纪录：' + tr + '，查看当日详情';
    }],
    [/^(Clicking|Tracking|Switching|Movement|Static|Dynamic|Linear|Precise|Reactive|Control|Speed|Evasive|Stability) (\d+)%$/, function (m, name, pct) {
      var t = lookup(name) || name;
      return t + ' ' + pct + '%';
    }],
    [/^(.+) last year$/, function (m, name) {
      var t = lookup(name) || translateCore(name) || name;
      return t + '（去年）';
    }],
    [/^(#[\d,]+) to (#[\d,]+)$/, function (m, a, b) { return '第 ' + a.replace('#', '') + ' 名 → 第 ' + b.replace('#', '') + ' 名'; }],
    [/^Top ([\d.]+)% a year ago$/, '一年前：前 $1%'],

    /* ---------- 标题 ---------- */
    [/^evxl \| Benchmark tracker for KovaaK's, Aimlabs and Aimbeast$/, "evxl | KovaaK's、Aimlabs 与 Aimbeast 基准测试追踪器"],
    [/^(.+) \| evxl$/, function (m, left) {
      var t = translateCore(left);
      return (t || left) + ' | evxl';
    }],
    [/^(.+) benchmark tracker$/, '$1 基准测试追踪器'],
    [/^(.+) benchmark builder$/, '$1 基准构建器'],
    [/^(.+) ratings temporarily unavailable$/, '$1 评分暂时不可用'],

    /* ---------- 个人资料页 ---------- */
    [/^Last player (.+)$/, '上次玩家：$1'],
    [/^Account menu for (.+)$/, '$1 的账号菜单'],
    [/^Copy Discord username (.+)$/, '复制 Discord 用户名 $1'],
    [/^Level (\d+), (\d+)% of the way to level (\d+)$/, '等级 $1，距升至 $3 级已完成 $2%'],
    [/^Versatile, weaker at (.+)$/, function (m, a) {
      var t = lookup(a) || translateCore(a) || a;
      return '全能型，' + t + '方面较弱';
    }],
    [/^Versatile, stronger at (.+)$/, function (m, a) {
      var t = lookup(a) || translateCore(a) || a;
      return '全能型，' + t + '方面较强';
    }],
    [/^(.+), (.+?)\. View all tiers$/, function (m, name, tier) {
      var tn = lookup(name) || translateCore(name) || name;
      var tt = tier.replace(/[A-Za-z]+/g, function (w) { return lookup(w) || w; });
      return tn + '，' + tt + '。查看全部层级';
    }],
    [/^Active ([A-Z][a-z]{2}) (\d{4}) to (\d{1,2}) ([A-Z][a-z]{2}) (\d{4})$/, function (m, m1, y1, d2, m2, y2) {
      return '活跃时间：' + y1 + ' 年 ' + (MONTHS[m1] || m1) + ' 月 至 ' + y2 + ' 年 ' + (MONTHS[m2] || m2) + ' 月 ' + parseInt(d2, 10) + ' 日';
    }],
    [/^Active ([A-Z][a-z]{2}) (\d{4}) to now$/, function (m, m1, y1) {
      return '活跃时间：' + y1 + ' 年 ' + (MONTHS[m1] || m1) + ' 月至今';
    }],
    [/^(#[\d,]+) in (.+)$/, '$1（$2）'],
    [/^(\d+) results? placed (.+)$/, '$1 项成绩位列 $2 名'],
    [/^Updated (.+)$/, '更新于 $1'],
    [/^(\d+) scenarios played$/, '已游玩 $1 个场景'],
    [/^(#[\d,]+) on (.+)'s leaderboard$/, '在 $2 排行榜中排名 $1'],
    [/^(#[\d,]+) on its leaderboard, (.+)$/, function (m, rank, tier) {
      var t = lookup(tier) || translateCore(tier) || tier;
      return '该榜第 ' + rank + ' 名，' + t;
    }],
    [/^Top ([\d.]+)% of its leaderboard, (.+)$/, function (m, pct, tier) {
      var t = lookup(tier) || translateCore(tier) || tier;
      return '该排行榜前 ' + pct + '%，' + t;
    }],
    [/^(Gold|Silver|Bronze|Platinum|Diamond|Jade|Lavender) (\d+)$/, function (m, tier, n) {
      return (lookup(tier) || tier) + ' ' + n;
    }],
    [/^Top (\d+)$/, '前 $1 名'],
    [/^Top (\d+) players$/, '前 $1 名玩家'],
    [/^([\d.]+)% of players$/, '$1% 的玩家'],
    [/^Top ([\d.]+)% on (\d+) leaderboards?$/, '在 $2 个排行榜中进入前 $1%'],
    [/^(\d+)% to (Gold|Silver|Bronze|Platinum|Diamond|Jade|Lavender) (\d+)$/, function (m, pct, tier, n) {
      return '距' + (lookup(tier) || tier) + ' ' + n + ' 还差 ' + pct + '%';
    }],
    [/^Played (\d+)$/, '已玩 $1'],
    [/^(Easier|Easy|Medium|Hard|Harder|Expert|Novice|Intermediate|Advanced|Elite \(Unofficial\)|Easy \(Unofficial\)|elite \(unofficial\)|Fundamentals|Entry|Veteran|Beginner|Basic|Normal): (.+)$/, function (m, a, b) {
      var ta = lookup(a) || translateCore(a) || a;
      var tb = lookup(b) || translateCore(b) || b.replace(/[A-Za-z]+/g, function (w) { return lookup(w) || w; });
      return ta + '：' + tb;
    }],

    /* ---------- 无障碍标签 / 标题属性 ---------- */
    [/^Show (.+) leaderboard$/, '显示 $1 排行榜'],
    [/^Show (.+) benchmarks$/, function (m, n) { return '显示 ' + (lookup(n) || n) + ' 基准'; }],
    [/^Play (.+) in (KovaaK's|Aimlabs|Aimbeast|Steam)$/, '在 $2 中游玩 $1'],
    [/^Play (.+)$/, '游玩 $1'],
    [/^Select (.+) color$/, function (m, n) {
      var t = translateCore(n) || n;
      return '选择' + t + '颜色';
    }],
    [/^Select (.+)$/, '选择 $1'],
    [/^Created by (.+)$/, '创建者：$1'],
    [/^Sort (.+)$/, function (m, n) { return '排序' + (translateCore(n) || n); }],
    [/^Subcategory of (.+)$/, function (m, n) { return (lookup(n) || n) + ' 的子类别'; }],
    [/^Category of (.+)$/, function (m, n) { return (lookup(n) || n) + ' 的类别'; }],
    [/^Add (.+) to favorites$/, '将 $1 加入收藏'],
    [/^Remove (.+) from favorites$/, '将 $1 移出收藏'],
    [/^Add (.+) to (.+)$/, function (m, a, b) {
      var ta = translateCore(a) || a;
      var tb = translateCore(b) || b;
      return '将 ' + ta + ' 添加到 ' + tb;
    }],
    [/^Remove (.+)$/, '移除 $1'],
    [/^Open (.+) leaderboard$/, '打开 $1 排行榜'],
    [/^Open (.+) color picker$/, function (m, name) {
      var t = translateCore(name) || name;
      return '打开' + t + '取色器';
    }],
    [/^Open (.+)$/, function (m, name) {
      var t = lookup(name);
      return '打开 ' + (t || name);
    }],
    [/^View (.+) on (KovaaK's|Aimlabs|Aimbeast|Steam)$/, '在 $2 上查看 $1'],
    [/^View (.+)$/, '查看 $1'],
    [/^(.+): No rank$/, '$1：暂无段位'],
    [/^(.+) color$/, function (m, name) {
      var t = lookup(name);
      return (t || name) + ' 颜色';
    }],
    [/^Drag to move (.+)$/, '拖动以移动 $1'],
    [/^Move (.+) up$/, '上移 $1'],
    [/^Move (.+) down$/, '下移 $1'],
    [/^Gradient for (.+)$/, '$1 的渐变'],
    [/^Delete (.+)$/, '删除 $1'],
    [/^Duplicate (.+)$/, '复制 $1'],
    [/^Collapse (.+)$/, function (m, n) { var t = lookup(n) || translateCore(n) || n; return '收起 ' + t; }],
    [/^Expand (.+)$/, function (m, n) { var t = lookup(n) || translateCore(n) || n; return '展开 ' + t; }],
    [/^Edit (.+) as$/, '编辑 $1 为'],
    [/^Difficulty: (.+), (\d+) to fix$/, '难度：$1，待修复 $2'],
    [/^Go to Difficulty: (.+), (\d+) to fix$/, '前往难度：$1（待修复 $2）'],
    [/^Difficulty: (.+)$/, '难度：$1'],
    [/^Difficulty (.+)$/, '难度：$1'],
    [/^Scenarios in (.+)$/, '$1 中的场景'],
    [/^Go to (.+)$/, '前往 $1'],
    [/^Copy code (.+)$/, '复制优惠码 $1'],
    [/^Copy (.+)$/, function (m, n) { return '复制' + (translateCore(n) || (' ' + n)); }],
    [/^Top (\d+) results for (.+)$/, '前 $1 名结果：$2'],
    [/^Top ([\d.]+)%$/, '前 $1%'],
    [/^Level (\d+), top (\d+)$/, '等级 $1，前 $2'],
    [/^Level (\d+)$/, '等级 $1'],
    [/^Step (\d+):$/, '第 $1 步：'],
    [/^by (.+)$/, '作者：$1'],
    [/^Qualified \+([\d.]+)%$/, '已达标 +$1%'],
    [/^cm\/360, lowest, 0th percentile: (.+)$/, 'cm/360，最低值（第 0 百分位）：$1'],
    [/^cm\/360, Q1, 25th percentile: (.+)$/, 'cm/360，Q1（第 25 百分位）：$1'],
    [/^cm\/360, median: (.+)$/, 'cm/360，中位数：$1'],
    [/^cm\/360, mean: (.+)$/, 'cm/360，平均值：$1'],
    [/^cm\/360, Q3, 75th percentile: (.+)$/, 'cm/360，Q3（第 75 百分位）：$1'],
    [/^cm\/360, highest, 100th percentile: (.+)$/, 'cm/360，最高值（第 100 百分位）：$1'],

    /* ---------- 技能标签 ---------- */
    [/^(.+) clicking$/, function (m, a) { var t = lookup(a); return (t || a) + '点击'; }],
    [/^(.+) tracking$/, function (m, a) { var t = lookup(a); return (t || a) + '追踪'; }],
    [/^(.+) switching$/, function (m, a) { var t = lookup(a); return (t || a) + '切换'; }],

    /* ---------- 数字 / 统计 ---------- */
    [/^(\d+) benchmarks? · (\d+) difficulties$/, '$1 项基准 · $2 项难度'],
    [/^(\d[\d,]*) benchmarks? · (\d[\d,]*) difficulties$/, '$1 项基准 · $2 项难度'],
    [/^(\d+) scenarios?$/, '$1 个场景'],
    [/^(\d+) benchmarks?$/, '$1 项基准'],
    [/^(\d+) difficulties$/, '$1 项难度'],
    [/^(\d+) rows$/, '$1 行'],
    [/^(\d+) players?\.$/, '共 $1 名玩家。'],
    [/^(\d+) outliers? excluded\.$/, '已排除 $1 个异常值。'],
    [/^Sensitivity of (\d+) players on (.+), in cm\/360: median (.+), middle half (.+) to (.+)\.$/, '$1 名玩家在 $2 上的灵敏度（cm/360）：中位数 $3，中间一半 $4 至 $5。'],
    [/^(\d[\d,]*) players have moved with newer verified scores, updated hourly\.$/, '$1 名玩家因更新的已验证成绩而排名变动，每小时更新。'],
    [/^(\d+) ranked players$/, '$1 名已排名玩家'],
    [/^(\d+) players$/, '$1 名玩家'],
    [/^Tier (\d+)$/, '第 $1 层'],
    [/^My changes \((\d+)\)$/, '我的更改（$1）'],
    [/^(\d+)% off$/, '立减 $1%'],
    [/^\$(\d+) off$/, '立减 $$$1'],
    [/^Billed (.+) monthly$/, '每月扣费 $1'],
    [/^(.+) billed yearly$/, '每年扣费 $1'],
    [/^Save (\d+)%$/, '省 $1%'],

    /* ---------- 相对时间 ---------- */
    [/^(\d+)([smhd]) ago$/, function (m, n, u) { return n + ' ' + UNITS[u] + '前'; }],
    [/^in (\d+)([smhd])$/, function (m, n, u) { return n + ' ' + UNITS[u] + '后'; }],

    /* ---------- 日期 ---------- */
    [/^Effective (\d{1,2}) ([A-Z][a-z]+) (\d{4})$/, function (m, d, mon, y) {
      return '生效日期：' + y + ' 年 ' + (MONTHS[mon] || mon) + ' 月 ' + parseInt(d, 10) + ' 日';
    }],
    [/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{1,2}), (\d{2})$/, function (m, mon, d, y) {
      return '20' + y + '年' + (MONTHS[mon] || mon) + '月' + parseInt(d, 10) + '日';
    }],

    /* ---------- 构建器校验 / 提示 ---------- */
    [/^(\d+) issues?$/, '$1 个问题'],
    [/^View (\d+) issues?$/, '查看 $1 个问题'],
    [/^(\d+) issues? in this draft$/, '此草稿中有 $1 个问题'],
    [/^(\d+) to fix$/, '待修复 $1'],
    [/^Add the KovaaK's benchmark ID for (.+)\.$/, "为 $1 添加 KovaaK's 基准 ID。"],
    [/^Add the KovaaK's playlist share code for (.+) before publishing\.$/, "发布前为 $1 添加 KovaaK's 播放列表分享码。"],
    [/^Edit tip for (.+)$/, '编辑提示：$1'],
    [/^Remove tip for (.+)$/, '移除提示：$1'],
    [/^Remove the tip for (.+)$/, '移除提示：$1'],

    /* ---------- 其它 ---------- */
    [/^These (\d+) skills?$/, '这 $1 项技能'],
    [/^(.+) ranked players$/, '$1 名已排名玩家']
  ];

  /* ---------- 评分机制页（/ratings?tab=method）：带行内公式的整段模板 ----------
     每个条目的源/目标都是按行内 KaTeX 公式切分后的文本片段数组；
     公式节点本身不参与替换，由 content.js 原地保留。 */
  var BLOCK_RULES = [
    [ /* Step 2，第 1 段（6 个公式） */
      ['Each scenario', 'is assigned the value', 'summing over every player', 'who has played the scenario. Here', 'is the value of player', 'and', 'is their leaderboard position.'],
      ['每个场景 ', ' 的分值记作 ', '，其中对玩过该场景的每位玩家 ', ' 求和。这里 ', ' 是玩家 ', ' 的分值，', ' 是他们在该场景排行榜上的名次。']
    ],
    [ /* Step 2，第 2 段（1 个公式） */
      ['The exponent of', "ensures that the value of a scenario is more strongly determined by players who are higher on that scenario's leaderboard."],
      ['指数 ', ' 确保场景分值更多地由在该场景排行榜上排名更靠前的玩家决定。']
    ],
    [ /* Step 3，第 1 段（7 个公式） */
      ['Each player is assigned the value', 'summing over every scenario', 'which has been played by the player. Here', 'is the value of scenario', 'and', 'is the leaderboard position of the player on that scenario.', 'is the number of players on scenario', ". By subtracting it, the player in last place receives no value from their placement on that scenario and everybody else's value is slightly reduced as well."],
      ['每位玩家的分值记作 ', '，其中对玩家玩过的每个场景 ', ' 求和。这里 ', ' 是场景 ', ' 的分值，而 ', ' 是玩家在该场景排行榜上的名次。', ' 是场景 ', ' 的玩家数量。减去它后，排在末位的玩家在该场景上得不到分值，其他玩家的分值也会略微降低。']
    ],
    [ /* 经验评分，第 2 段（4 个公式） */
      ['As this system has a very harsh fall-off in value based on leaderboard position, a final player step is performed where the exponent in the sum is reduced from', 'to', '. This means that rather than value being reduced by a factor of 10 when going from 1st to 10th etc., it is only reduced by a factor of', '. And the player in second place, instead of having half the value of the player in first place, gets', 'times the value.'],
      ['由于这套系统按排行榜名次计算时，分值下降非常陡峭，因此最后还会对玩家做一步处理：把求和中的指数从 ', ' 降低到 ', '。这意味着从第 1 名到第 10 名时，分值不再缩小为原来的 1/10，而只是除以约 ', '。同时，第二名玩家也不再获得第一名玩家的一半分值，而是获得其 ', ' 倍的分值。']
    ],
    [ /* 巅峰评分，第 1 段（3 个公式） */
      ["To measure a player's best results, the Peak rating is computed as", 'where', "is the list of individual results (as measured by the scenario value and the player's leaderboard position), sorted from highest to lowest, with list index", '.'],
      ['为了衡量玩家的最佳成绩，巅峰评分按以下公式计算：', ' 其中 ', ' 是各项成绩的列表（由场景分值和玩家的排行榜名次计算得出），按从高到低排序，列表索引为 ', '。']
    ],
    [ /* 巅峰评分，第 2 段（3 个公式） */
      ["In practical terms, this means a player's best result is counted with a factor of", ', the second best result with a factor of', ', the third best with a factor of', ' etc.'],
      ['通俗地说，这意味着玩家的最佳成绩按系数 ', ' 计入，第二好的成绩按系数 ', ' 计入，第三好的成绩按系数 ', ' 计入，依此类推。']
    ],
    [ /* 巅峰评分，第 3 段（1 个公式） */
      ['This means that roughly', "of the Peak rating is determined by a player's 15 best results, and the Peak rating thereby measures how good a player's best results are."],
      ['这意味着大约 ', ' 的巅峰评分由玩家最好的 15 项成绩决定，因此巅峰评分衡量的是玩家最佳成绩有多好。']
    ]
  ];
  var BLOCK_MAP = new Map();
  BLOCK_RULES.forEach(function (pair) {
    BLOCK_MAP.set(pair[0].map(normKey).join('\u0001'), pair[1]);
  });

  function translateBlock(segments) {
    if (!segments || !segments.length) return null;
    var key = segments.map(normKey).join('\u0001');
    return BLOCK_MAP.get(key) || null;
  }

  function applyRules(s) {
    for (var i = 0; i < RULES.length; i++) {
      var re = RULES[i][0];
      var rep = RULES[i][1];
      if (re.test(s)) return s.replace(re, rep);
    }
    return null;
  }

  function translateCore(core) {
    if (!core) return null;
    var norm = normKey(core);
    if (!norm) return null;
    var hit = lookup(norm);
    if (hit != null) return hit;
    var ruled = applyRules(norm);
    if (ruled != null && ruled !== norm) return ruled;
    return null;
  }

  function translateRaw(raw) {
    if (!raw) return null;
    var m = raw.match(/^(\s*)([\s\S]*?)(\s*)$/);
    if (!m || !m[2]) return null;
    var out = translateCore(m[2]);
    if (out == null) return null;
    return m[1] + out + m[3];
  }

  root.EVXL_ZH_TRANSLATE = translateRaw;
  root.EVXL_ZH_TRANSLATE_CORE = translateCore;
  root.EVXL_ZH_TRANSLATE_BLOCK = translateBlock;
  root.EVXL_ZH_BLOCK_COUNT = BLOCK_RULES.length;
  root.EVXL_ZH_DICT_SIZE = EXACT.size;
})(typeof window !== 'undefined' ? window : globalThis);