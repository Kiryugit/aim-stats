/* EVXL 个人数据台 · Benchmark 分类模块（纯函数，可在 Node 里直接校验）
 *
 * 数据来源
 *   data/benchmarks.json  ← 从 evxl.app 前端包提取的 153 个 benchmark 定义
 *                            （难度 / kovaaksBenchmarkId / sharecode / rankColors / 分类层级）
 *   KovaaK's 官方接口      ← player-progress-rank-benchmark
 *                            给出 categories（子分类）→ scenarios（分数 / 名次 / 档位线）
 *
 * 关键坑：KovaaK 返回的 category key 会带尾随空格来区分同名子分类
 *         （如 "Speed" 与 "Speed "），所以必须按定义表的顺序映射，不能按名字查。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.EVXL_BENCH = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const KVK_APP_ID = '824270';

  /* ------------------------------------------------------------ 启动链接 */
  /** 打开 KovaaK's 并直接进入某个场景（挑战模式） */
  function scenarioUrl(name) {
    if (!name) return null;
    return `steam://run/${KVK_APP_ID}/?action=jump-to-scenario;name=${encodeURIComponent(name)};mode=challenge`;
  }

  /** 打开 KovaaK's 并加载整个 benchmark 播放列表 */
  function playlistUrl(sharecode) {
    if (!sharecode || sharecode === 'MANUAL') return null;
    return `steam://run/${KVK_APP_ID}/?action=jump-to-playlist;sharecode=${encodeURIComponent(sharecode)}`;
  }

  /** 场景在 evxl 上的页面（看分布 / 排行榜） */
  function evxlScenarioUrl(name) {
    if (!name) return null;
    return `https://evxl.app/scenarios/${encodeURIComponent(name)}`;
  }

  /* ------------------------------------------------------------ 定义表 */
  function normalizeDefs(raw) {
    const list = (raw && raw.benchmarks) || [];
    return list.map((b, i) => ({
      index: i,
      name: b.name,
      abbr: b.abbr || '',
      color: b.color || '#7dd3fc',
      rankCalc: b.rankCalc || 'basic',
      sheet: b.sheet || '',
      date: b.date || '',
      views30d: b.views30d || 0,
      trending: b.trending || 0,
      difficulties: (b.difficulties || []).map((d) => ({
        name: d.name,
        id: d.id,
        sharecode: d.sharecode || '',
        rankColors: d.rankColors || {},
        entries: d.entries || null,
        categories: (d.categories || []).map((c) => ({
          name: c.name,
          color: c.color || '#7dd3fc',
          subs: (c.subs || []).map((s) => ({ name: (s.name || '').trim(), count: s.count || 0, color: s.color || c.color || '#7dd3fc' }))
        }))
      }))
    }));
  }

  function findBenchmark(defs, name) {
    if (!name) return null;
    const key = String(name).toLowerCase();
    return defs.find((b) => b.name.toLowerCase() === key) || null;
  }

  /** 猜一个最接近的难度名（用户只说"Medium"时用） */
  function findDifficulty(bench, diffName) {
    if (!bench || !bench.difficulties.length) return null;
    if (!diffName) return bench.difficulties[0];
    const key = String(diffName).toLowerCase();
    return bench.difficulties.find((d) => d.name.toLowerCase() === key)
      || bench.difficulties.find((d) => d.name.toLowerCase().includes(key))
      || bench.difficulties[0];
  }

  /* ------------------------------------------------------------ 档位 */
  /** 档位序号 → 档位名（0 = 未评级，1..n 对应 rank_maxes 的第 n 条线） */
  function rankNames(ranks) {
    const list = (ranks || []).map((r) => (typeof r === 'string' ? r : r && r.name) || '');
    return list.length ? list : ['No Rank'];
  }

  function rankColor(diff, names, idx) {
    if (idx <= 0) return '#6b7280';
    const nm = names[idx];
    if (nm && diff && diff.rankColors && diff.rankColors[nm]) return diff.rankColors[nm];
    const vals = Object.values((diff && diff.rankColors) || {});
    return vals[idx - 1] || '#7dd3fc';
  }

  /** 解析 #rgb / #rrggbb；无效时返回 null */
  function hexToRgb(hex) {
    const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return null;
    let s = m[1];
    if (s.length === 3) s = s.split('').map((c) => c + c).join('');
    return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
  }

  function relLum(rgb) {
    const lin = rgb.map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  }

  function contrastRatio(a, b) {
    const la = relLum(a), lb = relLum(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }

  /**
   * 档位名取自深色主题色（如 Indigo #5C3896），直接当 12px 文本只有 ~2.3:1。
   * 保留色相，向白色混到对深色面板达到 4.6:1以上（WCAG AA 普通文字 4.5:1）。
   * 参照底色取比页面更亮的 #141417，保证实际背景上的对比度不缺。
   */
  function tierInk(hex, min) {
    const need = typeof min === 'number' && min > 1 ? min : 4.6;
    const rgb = hexToRgb(hex);
    const bg = hexToRgb('#141417');
    if (!rgb || !bg) return hex;
    let out = rgb;
    for (let t = 0; t <= 1; t += 0.05) {
      out = rgb.map((v) => Math.round(v + (255 - v) * t));
      if (contrastRatio(out, bg) >= need) break;
    }
    return '#' + out.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
  }

  /** 分数落在哪一档：返回 { idx, name, color, cur, next, progress } */
  function tierOf(score, maxes, names, diff) {
    const max = maxes || [];
    let idx = 0;
    for (let i = 0; i < max.length; i++) if (score >= max[i]) idx = i + 1;
    const cur = idx > 0 ? max[idx - 1] : 0;
    const next = idx < max.length ? max[idx] : null;
    let progress = 0;
    if (next != null) progress = Math.max(0, Math.min(1, (score - cur) / ((next - cur) || 1)));
    else if (idx > 0) progress = 1;
    return {
      idx,
      name: names[idx] || (idx > 0 ? 'Rank ' + idx : 'No Rank'),
      color: rankColor(diff, names, idx),
      cur,
      next,
      progress,
      gap: next == null ? null : Math.max(0, next - score),
      isMax: next == null && idx > 0
    };
  }

  /* ------------------------------------------------------------ 解析 */
  /**
   * 把 KovaaK 的返回和定义表合成一棵分类树。
   * 返回 { overall, categories:[{name,color,subs:[{name,color,scenarios:[...]}]}], scenarios:[扁平], stats }
   */
  function normalizeProgress(raw, diff, opts) {
    const o = opts || {};
    const names = rankNames(raw && raw.ranks);
    const apiCats = (raw && raw.categories) || {};
    const apiKeys = Object.keys(apiCats);

    const used = new Set();
    const categories = [];
    const all = [];

    /** 把一个 KovaaK category 节点拆成若干子分类。
     *  splitInto: [{name,color,count}] —— 按 count 顺序切分场景（Voltaic 这类只返回顶层分类的 benchmark） */
    const buildSub = (def, key, node, splitInto) => {
      const src = node || {};
      const entries = Object.entries(src.scenarios || {}).map(([name, s]) => {
        // KovaaK 的 score 是显示值的 100 倍（1446300 → 14,463），rank_maxes 则是显示值
        const score = (Number(s.score) || 0) / 100;
        const maxes = (s.rank_maxes || []).map(Number);
        return {
          name,
          score,
          leaderboardId: s.leaderboard_id || null,
          leaderboardRank: s.leaderboard_rank == null ? null : Number(s.leaderboard_rank),
          scenarioRank: Number(s.scenario_rank) || 0,
          maxes,
          tier: tierOf(score, maxes, names, diff),
          played: score > 0
        };
      });

      const subMaxes = (src.rank_maxes || []).map(Number);
      const subIdx = Number(src.category_rank) || 0;

      const mk = (subName, subColor, rows) => {
        const scenarios = rows.map((r) => {
          const row = Object.assign({}, r, {
            catName: def ? def.cat.name : (key || '').trim(),
            subName,
            playUrl: scenarioUrl(r.name),
            evxlUrl: evxlScenarioUrl(r.name)
          });
          all.push(row);
          return row;
        });
        const played = scenarios.filter((s) => s.played);
        // 拆分子分类时 KovaaK 没给子分类档位，用场景档位的平均值近似
        const derivedIdx = splitInto && splitInto.length > 1
          ? (played.length
              ? played.reduce((a, s) => a + s.scenarioRank, 0) / played.length
              : 0)
          : subIdx;
        const weakest = scenarios.filter((s) => s.tier.gap != null)
          .sort((a, b) => (b.tier.gap / (b.tier.next || 1)) - (a.tier.gap / (a.tier.next || 1)))[0] || null;
        return {
          name: subName,
          color: subColor,
          rawKey: key,
          scenarios,
          total: scenarios.length,
          played: played.length,
          categoryRank: splitInto && splitInto.length > 1 ? Math.round(derivedIdx) : subIdx,
          tierName: names[Math.round(derivedIdx)] || (derivedIdx > 0 ? 'Rank ' + Math.round(derivedIdx) : 'No Rank'),
          tierColor: rankColor(diff, names, Math.round(derivedIdx)),
          progress: Number(src.benchmark_progress) || 0,
          maxes: subMaxes,
          avgTierPct: subMaxes.length ? Math.min(1, derivedIdx / subMaxes.length) : 0,
          weakest
        };
      };

      if (splitInto && splitInto.length) {
        const out = [];
        let i = 0;
        for (const s of splitInto) {
          const n = s.count > 0 ? s.count : 0;
          const rows = n ? entries.slice(i, i + n) : [];
          i += n;
          out.push(mk(s.name, s.color, rows));
        }
        // count 对不上时把剩下的全塞给最后一个子分类
        if (i < entries.length && out.length) {
          const last = out[out.length - 1];
          const extra = entries.slice(i).map((r) => Object.assign({}, r, {
            catName: def ? def.cat.name : (key || '').trim(),
            subName: last.name,
            playUrl: scenarioUrl(r.name),
            evxlUrl: evxlScenarioUrl(r.name)
          }));
          extra.forEach((r) => all.push(r));
          last.scenarios = last.scenarios.concat(extra);
          last.total = last.scenarios.length;
          last.played = last.scenarios.filter((s) => s.played).length;
        }
        return out;
      }
      return [mk(def ? def.sub.name : (key || '').trim(), def ? def.sub.color : '#7dd3fc', entries)];
    };

    const defCats = (diff && diff.categories) || [];
    const flatDefs = [];
    for (const c of defCats) for (const s of c.subs) flatDefs.push({ cat: c, sub: s });

    // 三种形态：
    //  A) KovaaK 直接返回子分类（Viscose：14 个 key = 14 个子分类）→ 按顺序配对
    //  B) KovaaK 只返回顶层分类（Voltaic：3 个 key = 3 个大分类）→ 按 scenarioCount 切分
    //  C) 数量对不上 → 名字匹配，兜底归到"其他"
    const apiMatchesSubs = flatDefs.length && apiKeys.length === flatDefs.length;
    const apiMatchesCats = defCats.length && apiKeys.length === defCats.length
      && apiKeys.every((k) => defCats.some((c) => c.name.trim().toLowerCase() === k.trim().toLowerCase()));

    if (apiMatchesSubs) {
      for (let i = 0; i < apiKeys.length; i++) {
        const def = flatDefs[i];
        const key = apiKeys[i];
        used.add(key);
        let node = categories.find((c) => c.name === def.cat.name);
        if (!node) { node = { name: def.cat.name, color: def.cat.color, subs: [] }; categories.push(node); }
        node.subs.push(...buildSub(def, key, apiCats[key]));
      }
    } else if (apiMatchesCats) {
      for (const key of apiKeys) {
        used.add(key);
        const def = defCats.find((c) => c.name.trim().toLowerCase() === key.trim().toLowerCase());
        const node = { name: def.name, color: def.color, subs: [] };
        categories.push(node);
        node.subs.push(...buildSub({ cat: def, sub: null }, key, apiCats[key], def.subs));
      }
    } else {
      for (const key of apiKeys) {
        used.add(key);
        const kt = key.trim().toLowerCase();
        const defSub = flatDefs.find((d) => d.sub.name.trim().toLowerCase() === kt);
        const defCat = defCats.find((c) => c.name.trim().toLowerCase() === kt);
        if (defSub) {
          let node = categories.find((c) => c.name === defSub.cat.name);
          if (!node) { node = { name: defSub.cat.name, color: defSub.cat.color, subs: [] }; categories.push(node); }
          node.subs.push(...buildSub(defSub, key, apiCats[key]));
        } else if (defCat) {
          const node = { name: defCat.name, color: defCat.color, subs: [] };
          categories.push(node);
          node.subs.push(...buildSub({ cat: defCat, sub: null }, key, apiCats[key], defCat.subs));
        } else {
          let node = categories.find((c) => c.name === '其他');
          if (!node) { node = { name: '其他', color: '#7dd3fc', subs: [] }; categories.push(node); }
          node.subs.push(...buildSub(null, key, apiCats[key]));
        }
      }
    }

    // 每个大分类汇总（按子分类的档位进度加权）
    for (const c of categories) {
      const scs = c.subs.flatMap((s) => s.scenarios);
      const played = scs.filter((s) => s.played);
      const subsWithData = c.subs.filter((s) => s.played > 0);
      c.total = scs.length;
      c.played = played.length;
      c.avgTierPct = subsWithData.length
        ? subsWithData.reduce((a, s) => a + s.avgTierPct, 0) / subsWithData.length
        : 0;
      c.weakestSub = [...c.subs].filter((s) => s.played).sort((a, b) => a.avgTierPct - b.avgTierPct)[0] || null;
      c.strongestSub = [...c.subs].filter((s) => s.played).sort((a, b) => b.avgTierPct - a.avgTierPct)[0] || null;
    }

    const overallScore = Number(raw && raw.benchmark_progress) || 0;
    const overallIdx = Number(raw && raw.overall_rank) || 0;
    const playedAll = all.filter((s) => s.played);

    return {
      difficulty: diff ? { name: diff.name, id: diff.id, sharecode: diff.sharecode, rankColors: diff.rankColors } : null,
      rankNames: names,
      overall: {
        score: overallScore,
        idx: overallIdx,
        name: names[overallIdx] || (overallIdx > 0 ? 'Rank ' + overallIdx : 'No Rank'),
        color: rankColor(diff, names, overallIdx)
      },
      categories,
      scenarios: all,
      stats: {
        total: all.length,
        played: playedAll.length,
        unplayed: all.length - playedAll.length,
        maxed: playedAll.filter((s) => s.tier.isMax).length,
        avgTierPct: playedAll.length
          ? playedAll.reduce((a, s) => a + (s.maxes.length ? Math.min(1, s.scenarioRank / s.maxes.length) : 0), 0) / playedAll.length
          : 0
      }
    };
  }

  /* ------------------------------------------------------------ 分析 */
  /** 子分类强弱排行（用于"巩固最弱 / 强化最强"） */
  function subRanking(tree, mode) {
    const rows = [];
    for (const c of tree.categories) {
      for (const s of c.subs) {
        rows.push({
          cat: c.name,
          catColor: c.color,
          sub: s.name,
          color: s.color,
          total: s.total,
          played: s.played,
          categoryRank: s.categoryRank,
          avgTierPct: s.avgTierPct,
          progress: s.progress,
          weakest: s.weakest,
          scenarios: s.scenarios
        });
      }
    }
    const withData = rows.filter((r) => r.played > 0);
    withData.sort((a, b) => (mode === 'strong' ? b.avgTierPct - a.avgTierPct : a.avgTierPct - b.avgTierPct));
    return withData;
  }

  /**
   * 找出"最划算"的提升目标：距离下一档位最近（相对差距最小）的场景。
   * 只看已打的场景，因为没打的需要从零练。
   */
  function quickWins(tree, limit) {
    const rows = tree.scenarios
      .filter((s) => s.played && s.tier.gap != null && s.tier.gap > 0)
      .map((s) => ({
        name: s.name,
        cat: s.catName,
        sub: s.subName,
        score: s.score,
        maxes: s.maxes,
        tier: s.tier,
        relGap: s.tier.gap / (s.tier.next || 1),
        absGap: s.tier.gap,
        leaderboardId: s.leaderboardId,
        playUrl: s.playUrl
      }));
    rows.sort((a, b) => a.relGap - b.relGap);
    return rows.slice(0, limit || 12);
  }

  /** 完全没打过的场景（按所在子分类的强弱排序，弱的优先） */
  function unplayedList(tree, limit) {
    const rows = tree.scenarios.filter((s) => !s.played).map((s) => ({
      name: s.name,
      cat: s.catName,
      sub: s.subName,
      maxes: s.maxes,
      firstTier: s.maxes.length ? s.maxes[0] : null,
      topTier: s.maxes.length ? s.maxes[s.maxes.length - 1] : null,
      leaderboardId: s.leaderboardId,
      playUrl: s.playUrl
    }));
    return rows.slice(0, limit || 20);
  }

  /** 按子分类给出"练什么"清单：弱项优先，每个子分类挑 1-3 个场景 */
  function trainingPlan(tree, mode, perSub) {
    const n = perSub || 2;
    const ranking = subRanking(tree, mode);
    const out = [];
    for (const r of ranking) {
      const picks = r.scenarios
        .filter((s) => s.played && s.tier.gap != null)
        .sort((a, b) => (mode === 'strong'
          ? (b.maxes[b.maxes.length - 1] || 0) - (a.maxes[a.maxes.length - 1] || 0)
          : (a.tier.gap / (a.tier.next || 1)) - (b.tier.gap / (b.tier.next || 1))))
        .slice(0, n);
      const fresh = r.scenarios.filter((s) => !s.played).slice(0, 1);
      out.push({ cat: r.cat, catColor: r.catColor, sub: r.sub, color: r.color, avgTierPct: r.avgTierPct, played: r.played, total: r.total, picks, fresh });
    }
    return out;
  }

  /* ------------------------------------------------------------ 玩家对比 */
  /** 七项能力对比（EVXL 全站资料 kinds，不是 Benchmark 分类） */
  const COMPARE_DIMENSIONS = [
    { key: 'Static clicking', cn: '静态点击', en: 'Static clicking' },
    { key: 'Dynamic clicking', cn: '动态点击', en: 'Dynamic clicking' },
    { key: 'Precise tracking', cn: '精准追踪', en: 'Precise tracking' },
    { key: 'Reactive tracking', cn: '反应追踪', en: 'Reactive tracking' },
    { key: 'Speed switching', cn: '速度转火', en: 'Speed switching' },
    { key: 'Evasive switching', cn: '精确转火', en: 'Precise switching' },
    { key: 'Movement', cn: '移动', en: 'Movement' }
  ];
  /**
   * 把两名玩家的 EVXL kinds 对齐成固定 7 轴雷达数据。
   * 轴刻度：Top 100% = 0（圆心），每好一个数量级 +1/3：Top 10% = 1/3、Top 1% = 2/3、Top 0.1% = 1（外圈）；
   * 比 0.1% 更好 clamp 在外圈。两个玩家共用同一绝对刻度，不按任一方最大值拉伸。
   * 输入是 normalizePlayer 的 kinds（包含 7 项能力 + Clicking/Tracking/Switching 汇总项，汇总项忽略）。
   * 只有双方都有该维度 Top% 时才判领先；任一方未涉及都记 missing，不伪造。
   */
  function compareDimensions(mineKinds, otherKinds) {
    const pick = (kinds) => {
      const out = {};
      (Array.isArray(kinds) ? kinds : []).forEach((k) => {
        if (!k || !k.name) return;
        const name = String(k.name).trim();
        const top = Number(k.topPercent);
        out[name] = Number.isFinite(top) && top > 0 ? top : null;
      });
      return out;
    };
    const norm = (top) => {
      if (top == null) return { top: null, r: 0, played: false };
      const r = Math.min(1, Math.max(0, Math.log10(100 / Math.max(top, 1e-6)) / 3));
      return { top, r, played: true };
    };
    const mMap = pick(mineKinds);
    const oMap = pick(otherKinds);
    const axes = COMPARE_DIMENSIONS.map((d, i) => {
      const m = norm(mMap[d.key]);
      const o = norm(oMap[d.key]);
      let outcome = 'missing';
      if (m.played && o.played) {
        if (m.top < o.top) outcome = 'mineLead';
        else if (m.top > o.top) outcome = 'otherLead';
        else outcome = 'tie';
      }
      return {
        index: i, key: d.key, cn: d.cn, en: d.en,
        mine: m, other: o, outcome,
        diff: (m.played && o.played) ? (m.top - o.top) : null
      };
    });
    const summary = { total: axes.length, mineLead: 0, otherLead: 0, tie: 0, missing: 0 };
    axes.forEach((a) => { summary[a.outcome]++; });
    return { axes, summary, maxTop: 0.1 };
  }

  /**
   * 把两名玩家的同一 Benchmark 档位树按场景对齐，逐场景算差值。
   * 输入都是 normalizeProgress(raw, diff) 的返回值；同一难度下场景集合与阈值应一致。
   * 返回 { rankNames, rows:[...], summary:{...} }，纯函数，不读写状态。
   */
  function compareTrees(mine, other) {
    if (!mine || !other) return null;
    const norm = (s) => String(s == null ? '' : s).trim().toLowerCase();
    const otherMap = new Map();
    (other.scenarios || []).forEach((s) => { if (s && s.name) otherMap.set(norm(s.name), s); });
    const seen = new Set();
    const rows = [];
    const pushRow = (m, o) => {
      const mPlayed = !!(m && m.played);
      const oPlayed = !!(o && o.played);
      const maxes = (m && Array.isArray(m.maxes) && m.maxes.length ? m.maxes : (o && Array.isArray(o.maxes) ? o.maxes : [])) || [];
      const mTier = mPlayed && m && m.tier ? m.tier : null;
      const oTier = oPlayed && o && o.tier ? o.tier : null;
      const mIdx = mTier ? Number(mTier.idx) || 0 : 0;
      const oIdx = oTier ? Number(oTier.idx) || 0 : 0;
      const mScore = mPlayed && m ? (Number(m.score) || 0) : null;
      const oScore = oPlayed && o ? (Number(o.score) || 0) : null;
      let status = 'none', outcome = 'none';
      let tierDiff = null, scoreDiff = null;
      if (mPlayed && oPlayed) {
        status = 'both';
        tierDiff = oIdx - mIdx;
        scoreDiff = (oScore || 0) - (mScore || 0);
        if (tierDiff > 0) outcome = 'otherLead';
        else if (tierDiff < 0) outcome = 'mineLead';
        else if (scoreDiff > 0) outcome = 'otherLead';
        else if (scoreDiff < 0) outcome = 'mineLead';
        else outcome = 'tie';
      } else if (mPlayed) { status = 'mineOnly'; outcome = 'otherTodo'; }
      else if (oPlayed) { status = 'otherOnly'; outcome = 'mineTodo'; }
      const baseName = (m && m.name) || (o && o.name) || '';
      rows.push({
        name: baseName,
        catName: (m && m.catName) || (o && o.catName) || '',
        subName: (m && m.subName) || (o && o.subName) || '',
        tiers: maxes.length,
        first: maxes.length ? Number(maxes[0]) : null,
        top: maxes.length ? Number(maxes[maxes.length - 1]) : null,
        mine: { played: mPlayed, score: mScore, tier: mTier, idx: mIdx, playUrl: (m && m.playUrl) || scenarioUrl(baseName) || '' },
        other: { played: oPlayed, score: oScore, tier: oTier, idx: oIdx },
        status, outcome, tierDiff, scoreDiff
      });
    };
    for (const m of (mine.scenarios || [])) {
      if (!m || !m.name) continue;
      const k = norm(m.name);
      seen.add(k);
      pushRow(m, otherMap.get(k) || null);
    }
    for (const s of (other.scenarios || [])) {
      if (!s || !s.name) continue;
      const k = norm(s.name);
      if (seen.has(k)) continue;
      seen.add(k);
      pushRow(null, s);
    }

    const sum = { total: rows.length, both: 0, otherLead: 0, mineLead: 0, tie: 0, otherUnplayed: 0, mineUnplayed: 0, bothUnplayed: 0 };
    rows.forEach((r) => {
      if (r.status === 'both') {
        sum.both++;
        if (r.outcome === 'otherLead') sum.otherLead++;
        else if (r.outcome === 'mineLead') sum.mineLead++;
        else sum.tie++;
      } else if (r.status === 'mineOnly') sum.otherUnplayed++;
      else if (r.status === 'otherOnly') sum.mineUnplayed++;
      else sum.bothUnplayed++;
    });
    const side = (tree, isMine) => {
      const played = rows.filter((r) => (isMine ? r.mine.played : r.other.played));
      const ov = tree.overall || {};
      const st = tree.stats || {};
      const avgIdx = played.length
        ? played.reduce((acc, r) => acc + (isMine ? r.mine.idx : r.other.idx), 0) / played.length
        : 0;
      const maxed = played.filter((r) => {
        const t = isMine ? r.mine.tier : r.other.tier;
        return !!(t && t.isMax);
      }).length;
      return {
        idx: Number(ov.idx) || 0,
        name: ov.name || 'No Rank',
        color: ov.color || '#93A7AE',
        score: Number(ov.score) || 0,
        played: played.length,
        total: rows.length,
        maxed,
        avgTierPct: Number(st.avgTierPct) || 0,
        avgIdx
      };
    };
    const summary = Object.assign(sum, {
      mine: side(mine, true),
      other: side(other, false)
    });
    summary.tierDiff = summary.other.idx - summary.mine.idx;
    summary.scoreDiff = summary.other.score - summary.mine.score;
    return { rankNames: mine.rankNames || other.rankNames || [], rows, summary };
  }

  const API = {
    KVK_APP_ID, scenarioUrl, playlistUrl, evxlScenarioUrl,
    normalizeDefs, findBenchmark, findDifficulty,
    rankNames, rankColor, tierInk, tierOf, normalizeProgress,
    subRanking, quickWins, unplayedList, trainingPlan, compareTrees,
    COMPARE_DIMENSIONS, compareDimensions
  };
  return API;
});
