/* EVXL 个人数据台 · 核心数据层（纯函数，无 DOM 依赖）
 * 数据来源：https://api.evxl.app/ratings/kovaaks/*
 *   meta                -> 模型参数 / 榜单阈值 / 标签定义
 *   player              -> 四项总评 + 10 个 kind + 31 个 label + 名次分布
 *   player/results      -> 237 条成绩明细（含 careerPoints / skillWeight / skillPoints）
 *   scenarios           -> 2307 个场景的积分锚点（用于收益估算）
 *   player/scores       -> 实际分数（按 leaderboardId 批量拉取）
 */
(function (root) {
  'use strict';

  const KIND_LABEL = {
    career: 'Experience',
    skill: 'Peak',
    consistency: 'Average Performance',
    versatility: 'Versatility'
  };
  const KIND_CN = {
    career: '经验总量',
    skill: '峰值实力',
    consistency: '平均表现',
    versatility: '全面性'
  };
  const KIND_DESC = {
    skill: '最好成绩权重最高，较弱成绩按每条 ×0.86 递减。提升方式为刷新个人最好成绩。',
    versatility: '六个瞄准领域 Top% 的平均值（越低越强）。未涉及领域按 Top 100% 计。',
    career: '所有成绩积分之和。参与人数与高手密度越高的场景，好名次权重越大。',
    consistency: '经验总量 ÷ 已完成场景数，即每条成绩的平均积分。'
  };
  const KIND_SHORT = {
    skill: '刷新 PB 即可涨分',
    versatility: '六领域 Top% 平均',
    career: '增加高分场景',
    consistency: '低分场景提分慢'
  };
  const ACTION_CN = { clicking: '点击', tracking: '追踪', switching: '转火', movement: '移动' };

  /* ------------------------------------------------------------------ utils */
  const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const topPct = (rank, pop) => (rank > 0 && pop > 0 ? (rank / pop) * 100 : null);

  function fmtInt(v) {
    if (v == null) return '—';
    return Math.round(v).toLocaleString('en-US');
  }
  function fmtNum(v, digits) {
    if (v == null || !isFinite(v)) return '—';
    const a = Math.abs(v);
    if (digits != null) return v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
    if (a === 0) return '0';
    if (a < 1) return v.toLocaleString('en-US', { maximumSignificantDigits: 3 });
    if (a < 10) return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (a < 100) return v.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    return Math.round(v).toLocaleString('en-US');
  }
  function fmtPct(v, digits) {
    if (v == null || !isFinite(v)) return '—';
    const d = digits != null ? digits : v < 0.1 ? 3 : v < 1 ? 2 : v < 10 ? 1 : 0;
    return v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) + '%';
  }
  function fmtSigned(v, digits) {
    if (v == null || !isFinite(v)) return '—';
    const s = fmtNum(Math.abs(v), digits);
    return (v > 0 ? '+' : v < 0 ? '−' : '') + s;
  }
  function fmtDate(iso, withTime) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    const p = (n) => String(n).padStart(2, '0');
    const base = `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`;
    return withTime ? `${base} ${p(d.getHours())}:${p(d.getMinutes())}` : base;
  }
  /* 发布版本号长这样：20261208T183200Z~a0aebe（构建时间戳 + 提交短哈希）。
     它只是接口的构建标识，直接铺到页面上是噪音，也和页脚的应用版本 v1.17.x 打架。
     页面上只留日期，完整值继续放在 title 里给排查用。 */
  function fmtBuild(v) {
    if (!v) return '—';
    const s = String(v);
    const m = s.match(/^(\d{4})(\d{2})(\d{2})T/);
    return m ? `${m[1]}.${m[2]}.${m[3]}` : s;
  }
  function timeAgo(iso) {
    if (!iso) return '—';
    const t = new Date(iso).getTime();
    if (isNaN(t)) return '—';
    const s = Math.max(0, (Date.now() - t) / 1000);
    if (s < 60) return '刚刚';
    if (s < 3600) return `${Math.floor(s / 60)} 分钟前`;
    if (s < 86400) return `${Math.floor(s / 3600)} 小时前`;
    return `${Math.floor(s / 86400)} 天前`;
  }

  /* ------------------------------------------------------------- normalize */
  /** 国家/地区排名（EVXL 2026-12 新增的 inCountry 字段）：只有进入国家榜才有 rank */
  function normCountry(x) {
    if (!x) return null;
    const rank = num(x.rank), population = num(x.population);
    return rank > 0 ? { rank, population, topPercent: topPct(rank, population) } : null;
  }
  function normSetupMetric(x) {
    if (!x) return null;
    const median = num(x.median);
    if (median == null) return null;
    return { median, low: num(x.low), high: num(x.high), scenarios: num(x.scenarios) };
  }
  function normalizePlayer(raw) {
    if (!raw) return null;
    const ratings = {};
    for (const id of ['career', 'skill', 'consistency', 'versatility']) {
      const r = raw.ratings && raw.ratings[id];
      if (!r) continue;
      ratings[id] = {
        id,
        label: KIND_LABEL[id],
        cn: KIND_CN[id],
        desc: KIND_DESC[id],
        value: num(r.value),
        rank: num(r.rank),
        population: num(r.population),
        topPercent: topPct(r.rank, r.population),
        inCountry: normCountry(r.inCountry),
        minScenarios: num(r.minScenarios),
        minAreas: num(r.minAreas),
        status: r.status || null,
        areas: Array.isArray(r.areas) ? r.areas.map((a) => ({
          id: a.id,
          name: a.name,
          action: a.action,
          skill: a.skill,
          topPercent: num(a.topPercent),
          rank: num(a.rank),
          population: num(a.population),
          played: !!a.played
        })) : []
      };
    }
    return {
      game: raw.game,
      publication: raw.publication,
      builtAt: raw.builtAt,
      collectedAt: raw.collectedAt,
      playerId: raw.playerId,
      name: raw.name,
      country: raw.country,
      scenarios: num(raw.scenarios),
      minScenarios: num(raw.minScenarios),
      rated: !!raw.rated,
      ratings,
      kinds: (raw.kinds || []).map((k) => ({
        id: k.id, name: k.name, type: k.type, action: k.action || null,
        value: num(k.value), leader: num(k.leader), rank: num(k.rank), population: num(k.population),
        topPercent: topPct(k.rank, k.population),
        inCountry: normCountry(k.inCountry),
        pctOfLeader: k.leader > 0 ? (k.value / k.leader) * 100 : null
      })),
      labels: (raw.labels || []).map((l) => ({
        id: l.id, value: num(l.value), rank: num(l.rank), population: num(l.population),
        topPercent: topPct(l.rank, l.population)
      })),
      bands: (raw.bands || []).map((b) => ({ label: b.label, count: num(b.count) || 0 })),
      /* 灵敏度 / FPS（cm/360 与帧率中位数，单位来自成绩里的设置快照） */
      setup: raw.setup ? {
        cm360: normSetupMetric(raw.setup.cm360),
        fps: normSetupMetric(raw.setup.fps),
        categories: (raw.setup.categories || []).map((c) => ({ id: c.id, cm360: normSetupMetric(c.cm360), fps: normSetupMetric(c.fps) })),
        subcategories: (raw.setup.subcategories || []).map((c) => ({ id: c.id, cm360: normSetupMetric(c.cm360), fps: normSetupMetric(c.fps) }))
      } : null,
      /* 打法坐标 + 最像的玩家（EVXL style 字段，坐标 0–1，越高越偏这一项） */
      style: raw.style ? {
        axes: {
          overall: num(raw.style.axes && raw.style.axes.overall),
          tracking: num(raw.style.axes && raw.style.axes.tracking),
          clicking: num(raw.style.axes && raw.style.axes.clicking),
          switching: num(raw.style.axes && raw.style.axes.switching)
        },
        unusual: num(raw.style.unusual),
        near: (raw.style.near || []).map((n) => ({
          playerId: n.playerId || '', name: n.name || '', skillRank: num(n.skillRank), axes: n.axes || null
        }))
      } : null,
      scoreDates: raw.scoreDates || null,
      highlights: raw.highlights || {},
      changes: raw.changes || {},
      topScores: raw.topScores || null
    };
  }

  /** 等级 / XP：EVXL 官网用 Experience 与「第 100 名经验」锚点换算：P(级) = anchor × (级/100)² */
  function levelInfo(player, meta) {
    const anchor = num(meta && meta.ratingAtRank && meta.ratingAtRank.career && meta.ratingAtRank.career['100']);
    const exp = num(player && player.ratings && player.ratings.career && player.ratings.career.value);
    if (!(anchor > 0) || !(exp >= 0)) return null;
    const P = (l) => anchor * Math.pow(l / 100, 2);
    let level = Math.floor(100 * Math.sqrt(exp / anchor));
    while (P(level + 1) <= exp) level += 1;
    while (level > 0 && P(level) > exp) level -= 1;
    const floor = P(level), next = P(level + 1);
    return {
      level, experience: exp, anchor, floor, next,
      toNext: Math.max(0, next - exp),
      progress: clamp(next > floor ? (exp - floor) / (next - floor) : 0, 0, 1)
    };
  }

  /** 最佳榜单段位（/profile-ranks?best=1）：best 是官方按权重排好的前几条 */
  function normalizeProfileRanks(raw) {
    if (!raw) return null;
    const list = Array.isArray(raw.best) ? raw.best : [];
    const best = list.map((b) => ({
      benchmarkName: String(b.benchmarkName || ''),
      difficultyName: String(b.difficultyName || ''),
      rankName: String(b.rankName || ''),
      top: num(b.top),
      position: num(b.position),
      rankXp: num(b.rankXp),
      xp: num(b.xp)
    })).filter((b) => b.benchmarkName && b.rankName);
    return {
      count: num(raw.count),
      best,
      results: (Array.isArray(raw.results) ? raw.results : []).map((r) => ({
        benchmarkName: String(r.benchmarkName || ''),
        difficultyName: String(r.difficultyName || ''),
        rank: num(r.rank), rankName: String(r.rankName || ''), useComplete: !!r.useComplete
      })).filter((r) => r.rank > 0 && r.rankName)
    };
  }

  /** 外设 / 游戏设置（/kovaaks/profile-details） */
  function normalizeProfileDetails(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const d = raw.details || {};
    const settings = d.settings || {}, gear = d.gear || {};
    const clean = {};
    for (const k of Object.keys(settings)) if (settings[k] != null && String(settings[k]).trim() !== '') clean[k] = String(settings[k]).trim();
    const cleanGear = {};
    for (const k of Object.keys(gear)) if (gear[k] != null && String(gear[k]).trim() !== '') cleanGear[k] = String(gear[k]).trim();
    return {
      username: String(raw.username || ''),
      pending: !!raw.pending,
      discord: d.discord ? String(d.discord).trim() : '',
      settings: clean,
      gear: cleanGear
    };
  }

  function normalizeMeta(raw) {
    if (!raw) return null;
    const labels = {};
    for (const l of raw.labels || []) labels[l.id] = l;
    const kinds = {};
    for (const k of raw.kinds || []) kinds[k.id] = k;
    return {
      game: raw.game,
      publication: raw.publication,
      builtAt: raw.builtAt,
      collectedAt: raw.collectedAt,
      counts: raw.counts || {},
      model: raw.model || {},
      scales: raw.scales || {},
      populations: raw.populations || {},
      ratingAtRank: raw.ratingAtRank || {},
      plays: raw.plays || {},
      subcategories: raw.subcategories || {},
      classification: raw.classification || {},
      convergence: raw.convergence || {},
      previous: raw.previous || null,
      timingsMs: raw.timingsMs || {},
      allRoundAreas: raw.allRoundAreas || [],
      domains: raw.domains || [],
      labels,
      kinds
    };
  }

  function normalizeResults(raw) {
    if (!raw || !Array.isArray(raw.rows)) return { rows: [], model: {}, scales: {}, publication: null };
    const rows = raw.rows.map((r, i) => {
      const position = num(r[3]);
      const players = num(r[4]);
      return {
        idx: i,
        scenario: r[0],
        leaderboardId: String(r[1]),
        name: r[2],
        position,
        players,
        topPercent: topPct(position, players),
        careerPoints: num(r[5]) || 0,
        skillWeight: num(r[6]) || 0,
        skillPoints: num(r[7]) || 0,
        actions: Array.isArray(r[8]) ? r[8] : [],
        skills: Array.isArray(r[9]) ? r[9] : [],
        family: r[10],
        nicheEligible: r[11] === 1,
        lastPlace: r[12] === 1,
        verified: r[13] == null ? null : r[13],
        checkedScore: r[14] == null ? null : num(r[14]),
        score: null
      };
    });
    return { rows, model: raw.model || {}, scales: raw.scales || {}, publication: raw.publication || null, columns: raw.columns || [] };
  }

  function normalizeScenarios(raw) {
    if (!raw || !Array.isArray(raw.rows)) return [];
    return raw.rows.map((r) => ({
      scenario: r[0],
      leaderboardId: String(r[1]),
      name: r[2],
      players: num(r[3]),
      value: num(r[4]),
      pointsForFirst: num(r[5]),
      family: r[6],
      familyPopulation: num(r[7]),
      nicheEligible: r[8] === 1,
      actions: Array.isArray(r[9]) ? r[9] : [],
      skills: Array.isArray(r[10]) ? r[10] : [],
      source: r[11],
      benchmarks: Array.isArray(r[12]) ? r[12] : [],
      outvoted: Array.isArray(r[13]) ? r[13] : [],
      groups: Array.isArray(r[14]) ? r[14] : [],
      boards: Array.isArray(r[15]) ? r[15] : [],
      medianPoints: num(r[16]),
      top10Points: num(r[17]),
      top1Points: num(r[18])
    }));
  }

  /* --------------------------------------------------------- rating helpers */
  /**
   * 用 meta.ratingAtRank 的锚点，把评分值换算成预计名次（log-log 插值）。
   * calib: { value, rank } —— 用玩家当前真实名次校准插值偏差（锚点只有 6 个，原始插值会系统性偏悲观）
   */
  function rankFromValue(meta, kind, value, calib) {
    const anchors = meta && meta.ratingAtRank && meta.ratingAtRank[kind];
    if (!anchors || value == null) return null;
    const lowerIsBetter = kind === 'versatility';
    const val = (v) => (lowerIsBetter ? -v : v);
    const seq = Object.entries(anchors)
      .map(([r, v]) => ({ rank: Number(r), v: val(Number(v)) }))
      .filter((p) => isFinite(p.v))
      .sort((a, b) => a.v - b.v);
    if (!seq.length) return null;
    const interp = (x) => {
      if (x <= seq[0].v) return seq[0].rank;
      if (x >= seq[seq.length - 1].v) return seq[seq.length - 1].rank;
      for (let i = 1; i < seq.length; i++) {
        if (x <= seq[i].v) {
          const a = seq[i - 1], b = seq[i];
          const t = (x - a.v) / (b.v - a.v || 1);
          return Math.exp(Math.log(a.rank) + (Math.log(b.rank) - Math.log(a.rank)) * t);
        }
      }
      return seq[seq.length - 1].rank;
    };
    let offset = 0;
    if (calib && calib.value != null && calib.rank > 0) {
      offset = Math.log(calib.rank) - Math.log(interp(val(calib.value)));
    }
    return Math.max(1, Math.round(Math.exp(Math.log(interp(val(value))) + offset)));
  }

  /** 下一个要冲击的名次档位（1 / 10 / 100 / 1k / 10k / 100k 中，比当前名次更好的最近一档） */
  function nextMilestone(meta, kind, rank) {
    const anchors = meta && meta.ratingAtRank && meta.ratingAtRank[kind];
    if (!anchors || !(rank > 0)) return null;
    const order = [1, 10, 100, 1000, 10000, 100000].filter((r) => anchors[r] != null).sort((a, b) => b - a);
    const lowerIsBetter = kind === 'versatility';
    for (const r of order) {
      if (r < rank) return { rank: r, value: Number(anchors[r]), lowerIsBetter };
    }
    return null;
  }

  function ratingCards(player, meta) {
    if (!player) return [];
    const order = ['skill', 'versatility', 'career', 'consistency'];
    const changes = (player.changes && player.changes.ratings) || {};
    return order.map((id) => {
      const r = player.ratings[id];
      if (!r) return null;
      const ch = changes[id] || {};
      const ms = nextMilestone(meta, id, r.rank);
      let gap = null;
      if (ms && r.value != null) gap = ms.lowerIsBetter ? r.value - ms.value : ms.value - r.value;
      return {
        id,
        label: r.label,
        cn: r.cn,
        desc: r.desc,
        short: KIND_SHORT[id],
        value: r.value,
        rank: r.rank,
        population: r.population,
        topPercent: r.topPercent,
        inCountry: r.inCountry || null,
        deltaValue: num(ch.value),
        deltaRank: num(ch.rank),
        wasRanked: ch.wasRanked !== false,
        milestone: ms,
        gapToMilestone: gap,
        lowerIsBetter: id === 'versatility',
        ranked: r.rank > 0
      };
    }).filter(Boolean);
  }

  /** 名次阶梯：把 ratingAtRank 锚点和玩家位置画在 log 轴上 */
  function rankLadder(player, meta, kind) {
    const anchors = meta && meta.ratingAtRank && meta.ratingAtRank[kind];
    if (!anchors) return null;
    const r = player && player.ratings[kind];
    const steps = [1, 10, 100, 1000, 10000, 100000]
      .filter((k) => anchors[k] != null)
      .map((k) => ({ rank: k, value: Number(anchors[k]) }));
    return {
      kind,
      lowerIsBetter: kind === 'versatility',
      steps,
      player: r ? { rank: r.rank, value: r.value, population: r.population } : null
    };
  }

  /* ------------------------------------------------------------- radar/bars */
  /** 六领域雷达：top% 越小越强，用 log10(100/top%) 归一化成 0..1 */
  function areasRadar(player) {
    const v = player && player.ratings.versatility;
    if (!v || !v.areas.length) return null;
    const raw = v.areas.map((a) => {
      const tp = a.played ? clamp(a.topPercent == null ? 100 : a.topPercent, 1e-4, 100) : 100;
      return { ...a, strength: Math.log10(100 / tp) };
    });
    const max = Math.max(...raw.map((a) => a.strength), 0.0001);
    return {
      status: v.status,
      value: v.value,
      minAreas: v.minAreas,
      axes: raw.map((a) => ({
        id: a.id, name: a.name, action: a.action, played: a.played,
        topPercent: a.topPercent, rank: a.rank, population: a.population,
        score: a.played ? a.strength / max : 0,
        raw: a.strength
      }))
    };
  }

  function kindsBars(player) {
    if (!player) return [];
    return player.kinds.map((k) => ({ ...k, actionCn: k.action ? ACTION_CN[k.action] || k.action : '—' }));
  }

  function labelRows(player, meta) {
    if (!player) return [];
    // meta.labels 是**数组**（[{id,name,parent,skill,leader,...}]），不是对象。
    // 之前按 defs[l.id] 取永远是 undefined，导致「所属技能 / 占榜首 / Top%」三列全是空的。
    // 注意：normalizeMeta 之后它已经是对象，两种都要兼容。
    const raw = (meta && meta.labels) || [];
    const defs = {};
    if (Array.isArray(raw)) {
      for (const d of raw) if (d && d.id) defs[d.id] = d;
    } else if (raw && typeof raw === 'object') {
      Object.assign(defs, raw);
    }

    return (player.labels || []).map((l) => {
      const d = defs[l.id] || {};
      const value = num(l.value);
      const population = num(l.population);
      const leader = num(d.leader);
      return {
        id: l.id,
        name: d.name || l.id,
        parent: d.parent || null,
        root: d.root || null,
        skill: d.skill || null,
        scenarios: num(d.scenarios),
        players: num(d.players),
        leader,
        value,
        rank: num(l.rank),
        population,
        // 玩家标签里没有 topPercent，用 名次 / 人数 算出来
        topPercent: l.topPercent != null ? num(l.topPercent)
          : (l.rank > 0 && population > 0 ? (l.rank / population) * 100 : null),
        pctOfLeader: leader > 0 && value != null ? (value / leader) * 100 : null
      };
    }).sort((a, b) => (a.topPercent ?? 999) - (b.topPercent ?? 999));
  }

  function bandsData(player) {
    if (!player) return null;
    const bands = player.bands.map((b) => ({ ...b }));
    const total = bands.reduce((s, b) => s + b.count, 0) || 1;
    bands.forEach((b) => { b.share = (b.count / total) * 100; });
    const share = (player.highlights.shareBands || []).map((b) => ({ label: b.label, count: num(b.count) || 0 }));
    const stotal = share.reduce((s, b) => s + b.count, 0) || 1;
    share.forEach((b) => { b.share = (b.count / stotal) * 100; });
    return { bands, share, total, shareTotal: stotal };
  }

  /* --------------------------------------------------------- results 聚合 */
  function resultsStats(results) {
    const rows = results.rows;
    const totalCareer = rows.reduce((s, r) => s + r.careerPoints, 0);
    const totalSkill = rows.reduce((s, r) => s + r.skillPoints, 0);
    const bySkill = new Map();
    const byAction = new Map();
    for (const r of rows) {
      const skills = r.skills.length ? r.skills : ['other'];
      for (const s of skills) {
        const cur = bySkill.get(s) || { id: s, count: 0, career: 0, skill: 0 };
        cur.count += 1 / skills.length;
        cur.career += r.careerPoints / skills.length;
        cur.skill += r.skillPoints / skills.length;
        bySkill.set(s, cur);
      }
      const actions = r.actions.length ? r.actions : ['other'];
      for (const a of actions) {
        const cur = byAction.get(a) || { id: a, count: 0, career: 0, skill: 0 };
        cur.count += 1 / actions.length;
        cur.career += r.careerPoints / actions.length;
        cur.skill += r.skillPoints / actions.length;
        byAction.set(a, cur);
      }
    }
    const sorted = [...rows].sort((a, b) => b.careerPoints - a.careerPoints);
    const cum = [];
    let acc = 0;
    for (const r of sorted) {
      acc += r.careerPoints;
      cum.push({ name: r.name, points: r.careerPoints, cum: acc, share: totalCareer ? (acc / totalCareer) * 100 : 0 });
    }
    const shareAt = (n) => (totalCareer ? (sorted.slice(0, n).reduce((s, r) => s + r.careerPoints, 0) / totalCareer) * 100 : 0);
    /* 基尼系数：标准洛伦兹口径（升序、线性人口占比），与集中度图的 log 横轴解耦。
       Gini = 2·Σ(i·a_i) / (n·Σa_i) − (n+1)/n，a 为升序积分。0=完全均摊，1=完全集中。 */
    const asc = sorted.slice().reverse();
    let wsum = 0;
    for (let i = 0; i < asc.length; i++) wsum += (i + 1) * asc[i].careerPoints;
    const gini = totalCareer > 0 && asc.length ? (2 * wsum) / (asc.length * totalCareer) - (asc.length + 1) / asc.length : 0;
    const positions = rows.map((r) => r.position).filter((v) => v > 0).sort((a, b) => a - b);
    const medianPos = positions.length ? positions[Math.floor(positions.length / 2)] : null;
    const best = rows.reduce((m, r) => (!m || r.position < m.position ? r : m), null);
    return {
      count: rows.length,
      totalCareer,
      totalSkill,
      avgCareer: rows.length ? totalCareer / rows.length : 0,
      bySkill: [...bySkill.values()].sort((a, b) => b.career - a.career),
      byAction: [...byAction.values()].sort((a, b) => b.career - a.career),
      cumulative: cum,
      shareTop5: shareAt(5),
      shareTop10: shareAt(10),
      shareTop30: shareAt(30),
      shareTop50: shareAt(50),
      gini,
      medianPosition: medianPos,
      best,
      lastPlaceCount: rows.filter((r) => r.lastPlace).length,
      nicheEligibleCount: rows.filter((r) => r.nicheEligible).length
    };
  }

  /* ------------------------------------------------- 积分估算（场景锚点） */
  const DEFAULT_EXP = 0.32;

  function scenarioAnchors(sc) {
    const pts = [];
    if (sc.pointsForFirst > 0) pts.push({ pos: 1, points: sc.pointsForFirst });
    if (sc.top1Points > 0 && sc.players) pts.push({ pos: Math.max(1, Math.ceil(sc.players * 0.01)), points: sc.top1Points });
    if (sc.top10Points > 0 && sc.players) pts.push({ pos: Math.max(1, Math.ceil(sc.players * 0.1)), points: sc.top10Points });
    if (sc.medianPoints > 0 && sc.players) pts.push({ pos: Math.max(1, Math.ceil(sc.players / 2)), points: sc.medianPoints });
    pts.sort((a, b) => a.pos - b.pos);
    // 去重（同一位置取较大值）
    const out = [];
    for (const p of pts) {
      if (out.length && out[out.length - 1].pos === p.pos) out[out.length - 1].points = Math.max(out[out.length - 1].points, p.points);
      else out.push(p);
    }
    return out;
  }

  /** 估算在某个名次能拿到的积分（log-log 分段插值，超出范围用幂律外推） */
  function estimatePoints(sc, position) {
    if (!sc || !(position > 0)) return null;
    const anchors = scenarioAnchors(sc);
    const power = (p) => (sc.pointsForFirst > 0 ? sc.pointsForFirst * Math.pow(Math.max(1, p), -DEFAULT_EXP) : null);
    if (!anchors.length) return power(position);
    const pos = Math.max(1, position);
    const lx = Math.log(pos);
    if (pos <= anchors[0].pos) {
      if (anchors.length === 1) return power(pos);
      const a = anchors[0], b = anchors[1];
      const slope = (Math.log(b.points) - Math.log(a.points)) / (Math.log(b.pos) - Math.log(a.pos) || 1);
      return Math.exp(Math.log(a.points) + slope * (lx - Math.log(a.pos)));
    }
    for (let i = 1; i < anchors.length; i++) {
      if (pos <= anchors[i].pos) {
        const a = anchors[i - 1], b = anchors[i];
        const t = (lx - Math.log(a.pos)) / (Math.log(b.pos) - Math.log(a.pos) || 1);
        return Math.exp(Math.log(a.points) + (Math.log(b.points) - Math.log(a.points)) * t);
      }
    }
    const a = anchors[anchors.length - 2], b = anchors[anchors.length - 1];
    const slope = (Math.log(b.points) - Math.log(a.points)) / (Math.log(b.pos) - Math.log(a.pos) || 1);
    return Math.exp(Math.log(b.points) + slope * (lx - Math.log(b.pos)));
  }

  /** 用玩家自己的成绩校准估算系数（模型里强者拿分更高） */
  function calibrate(results, scenById) {
    const ratios = [];
    for (const r of results.rows) {
      const sc = scenById.get(r.leaderboardId);
      if (!sc || !(r.position > 0) || !(r.careerPoints > 0)) continue;
      const est = estimatePoints(sc, r.position);
      if (est > 0) ratios.push(r.careerPoints / est);
    }
    if (!ratios.length) return { k: 1, samples: 0 };
    ratios.sort((a, b) => a - b);
    const med = ratios[Math.floor(ratios.length / 2)];
    return { k: clamp(med, 0.4, 3), samples: ratios.length };
  }

  const TARGETS = [
    { id: 'top10', label: 'Top 10%', share: 0.1 },
    { id: 'top1', label: 'Top 1%', share: 0.01 },
    { id: 'top01', label: 'Top 0.1%', share: 0.001 },
    { id: 'first', label: '#1', share: 0 }
  ];
  const TARGET_BY_ID = TARGETS.reduce((o, t) => { o[t.id] = t; return o; }, {});

  function targetPosition(sc, share) {
    if (share === 0) return 1;
    return Math.max(1, Math.ceil((sc.players || 1) * share));
  }

  /** 已打场景的提升空间：把名次推进到各目标档位能多拿多少分 */
  function upsidePlayed(results, scenById, cal) {
    const k = cal ? cal.k : 1;
    const rows = [];
    for (const r of results.rows) {
      const sc = scenById.get(r.leaderboardId);
      if (!sc) continue;
      const targets = TARGETS.map((t) => {
        const pos = targetPosition(sc, t.share);
        const est = estimatePoints(sc, pos);
        const points = est == null ? null : est * k;
        return { id: t.id, label: t.label, position: pos, points, gain: points == null ? null : points - r.careerPoints };
      }).filter((t) => t.gain != null && t.gain > 0);
      if (!targets.length) continue;
      rows.push({
        leaderboardId: r.leaderboardId,
        name: r.name,
        skills: r.skills,
        actions: r.actions,
        position: r.position,
        players: r.players,
        topPercent: r.topPercent,
        careerPoints: r.careerPoints,
        skillWeight: r.skillWeight,
        skillPoints: r.skillPoints,
        pointsForFirst: sc.pointsForFirst,
        targets,
        byId: targets.reduce((o, t) => { o[t.id] = t; return o; }, {})
      });
    }
    return rows;
  }

  /** 按指定目标档位排序（默认 Top 1% —— 现实可达） */
  function sortUpside(rows, targetId) {
    const id = targetId || 'top1';
    return [...rows].sort((a, b) => {
      const ga = a.byId[id] ? a.byId[id].gain : -1;
      const gb = b.byId[id] ? b.byId[id].gain : -1;
      return gb - ga;
    });
  }

  /** 未打的高分场景（按你当前最弱的领域筛选） */
  function upsideUnplayed(results, scenarios, player, opts) {
    const played = new Set(results.rows.map((r) => r.leaderboardId));
    const weak = new Map();
    const areas = (player && player.ratings.versatility && player.ratings.versatility.areas) || [];
    for (const a of areas) weak.set(a.id, a.topPercent == null ? 100 : a.topPercent);
    const limit = (opts && opts.limit) || 60;
    const minPlayers = (opts && opts.minPlayers) || 1000;
    const share = (opts && opts.share) != null ? opts.share : 0.01;
    const out = [];
    for (const sc of scenarios) {
      if (played.has(sc.leaderboardId)) continue;
      if (!(sc.pointsForFirst > 0)) continue;
      if (!(sc.players >= minPlayers)) continue;
      const skill = (sc.skills || []).find((s) => weak.has(s)) || null;
      const areaTop = skill ? weak.get(skill) : null;
      const pos = targetPosition(sc, share);
      const est = estimatePoints(sc, pos);
      if (!(est > 0)) continue;
      out.push({
        leaderboardId: sc.leaderboardId,
        name: sc.name,
        skills: sc.skills,
        actions: sc.actions,
        players: sc.players,
        pointsForFirst: sc.pointsForFirst,
        benchmarks: sc.benchmarks,
        areaSkill: skill,
        areaTopPercent: areaTop,
        targetPosition: pos,
        targetShare: share,
        estPoints: est,
        family: sc.family,
        familyPopulation: sc.familyPopulation
      });
    }
    out.sort((a, b) => (b.estPoints || 0) - (a.estPoints || 0));
    return out.slice(0, limit);
  }

  /* --------------------------------------------------------- 模拟（预估） */
  const DECAY = 0.86;

  /** 重新计算 Peak：按 skillPoints 降序，每条权重 ×0.86 递减 */
  function computeSkill(rows) {
    const sorted = [...rows].sort((a, b) => b.careerPoints - a.careerPoints);
    let total = 0;
    const detail = [];
    sorted.forEach((r, i) => {
      const w = Math.pow(DECAY, i);
      const sp = r.careerPoints * 100 * w;
      total += sp;
      detail.push({ leaderboardId: r.leaderboardId, name: r.name, weight: w, skillPoints: sp });
    });
    return { total, detail };
  }

  /**
   * 模拟：把若干成绩替换/新增为新的积分，重算四项总评（versatility 无法模拟）
   * mods: [{ leaderboardId, careerPoints }]  已存在则替换，不存在则新增
   */
  function simulate(results, mods, meta, calibRanks) {
    const map = new Map();
    for (const r of results.rows) map.set(r.leaderboardId, { ...r });
    for (const m of mods) {
      if (!m || !(m.careerPoints > 0)) continue;
      const cur = map.get(m.leaderboardId);
      if (cur) cur.careerPoints = m.careerPoints;
      else map.set(m.leaderboardId, { leaderboardId: m.leaderboardId, name: m.name || m.leaderboardId, careerPoints: m.careerPoints, skills: m.skills || [], actions: m.actions || [] });
    }
    const rows = [...map.values()];
    const career = rows.reduce((s, r) => s + r.careerPoints, 0);
    const skill = computeSkill(rows).total;
    const scenarios = rows.length;
    const consistency = scenarios ? career / scenarios : 0;
    const cal = calibRanks || {};
    return {
      scenarios,
      career: { value: career, rank: rankFromValue(meta, 'career', career, cal.career) },
      skill: { value: skill, rank: rankFromValue(meta, 'skill', skill, cal.skill) },
      consistency: { value: consistency, rank: rankFromValue(meta, 'consistency', consistency, cal.consistency) }
    };
  }

  /** 基线：用玩家真实名次校准插值，让"预计名次"在当前点等于真实名次 */
  function baseline(results, meta, player) {
    const cal = {};
    if (player) {
      for (const k of ['career', 'skill', 'consistency']) {
        const r = player.ratings[k];
        if (r && r.rank > 0) cal[k] = { value: r.value, rank: r.rank };
      }
    }
    return { sim: simulate(results, [], meta, cal), calibRanks: cal };
  }

  /** 模拟并给出相对基线的变化 */
  function simulateDelta(results, mods, meta, player) {
    const base = baseline(results, meta, player);
    const next = simulate(results, mods, meta, base.calibRanks);
    const diff = (k) => ({
      value: next[k].value - base.sim[k].value,
      rank: (next[k].rank || 0) - (base.sim[k].rank || 0)
    });
    return {
      base: base.sim,
      next,
      delta: { career: diff('career'), skill: diff('skill'), consistency: diff('consistency') }
    };
  }

  /* ------------------------------------------------------------- history */
  /** 本地日期键（YYYY-MM-DD）—— 历史按"天"去重，跨时区也不会错位 */
  function dayKey(d) {
    const x = d instanceof Date ? d : new Date(d || Date.now());
    if (isNaN(x.getTime())) return '';
    const p = (n) => String(n).padStart(2, '0');
    return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}`;
  }

  /** 每个场景的当前分数（场景名 → 分数）。用名字当键，趋势页不用再 join 场景表 */
  function perScenarioOf(results) {
    const out = {};
    if (!results || !Array.isArray(results.rows)) return out;
    for (const r of results.rows) {
      if (!r) continue;
      const name = r.name || r.scenario;
      if (!name) continue;
      const v = r.score != null ? r.score : (r.checkedScore != null ? r.checkedScore : null);
      if (v == null || !isFinite(v)) continue;
      out[name] = Math.round(v * 100) / 100;
    }
    return out;
  }

  function snapshotOf(player, results, day) {
    if (!player) return null;
    const pick = (id) => {
      const r = player.ratings[id];
      return r ? { value: r.value, rank: r.rank, population: r.population } : null;
    };
    return {
      t: new Date().toISOString(),
      day: dayKey(day || new Date()),
      publication: player.publication,
      builtAt: player.builtAt,
      collectedAt: player.collectedAt,
      scenarios: player.scenarios,
      ratings: { career: pick('career'), skill: pick('skill'), consistency: pick('consistency'), versatility: pick('versatility') },
      kinds: player.kinds.reduce((o, k) => { o[k.id] = { value: k.value, rank: k.rank }; return o; }, {}),
      totalCareer: results ? results.rows.reduce((s, r) => s + r.careerPoints, 0) : null,
      perScenario: perScenarioOf(results)
    };
  }

  /** 同一天只留最后一条（v1.34.20）：旧版「记录快照」会在同一天 force 追加多条重复点，
      能把 1 天数据凑成 3 个点误判成平台期，也让曲线在同一天抖动。读取侧统一按 day 去重，
      已经被写脏的 localStorage 也就自动修回来了。返回按时间升序。 */
  function byDayLast(history) {
    const sorted = (history || []).slice().sort((a, b) => new Date(a.t).getTime() - new Date(b.t).getTime());
    const out = [];
    const idx = Object.create(null);
    for (const h of sorted) {
      if (!h) continue;
      const day = h.day || String(h.t || '').slice(0, 10);
      if (!day) continue;
      if (idx[day] == null) { idx[day] = out.length; out.push(h); }
      else out[idx[day]] = h;
    }
    return out;
  }

  function historySeries(history) {
    const list = byDayLast(history);
    const kinds = ['skill', 'versatility', 'career', 'consistency'];
    const series = {};
    for (const k of kinds) {
      series[k] = list.map((h) => ({
        t: h.t,
        value: h.ratings && h.ratings[k] ? h.ratings[k].value : null,
        rank: h.ratings && h.ratings[k] ? h.ratings[k].rank : null
      }));
    }
    return { points: list, series, count: list.length };
  }

  /** 相邻快照的变化（用于"上次同步以来"） */
  function historyDelta(history) {
    const list = byDayLast(history);
    if (list.length < 2) return null;
    const a = list[list.length - 2], b = list[list.length - 1];
    const out = {};
    for (const k of ['skill', 'versatility', 'career', 'consistency']) {
      const ra = a.ratings && a.ratings[k], rb = b.ratings && b.ratings[k];
      if (!ra || !rb) continue;
      out[k] = { dValue: rb.value - ra.value, dRank: (rb.rank || 0) - (ra.rank || 0), from: a.t, to: b.t };
    }
    return { since: a.t, to: b.t, ratings: out, dScenarios: (b.scenarios || 0) - (a.scenarios || 0) };
  }

  /**
   * 场景级趋势：把历史快照里的 perScenario 摊成「场景 × 天」的矩阵。
   * 只认带 perScenario 的快照 —— 老记录没这个字段，硬算会得出"所有场景都是 0"的假象。
   */
  function scenarioTrend(history) {
    const list = byDayLast((history || [])
      .filter((h) => h && h.perScenario && Object.keys(h.perScenario).length));
    const days = list.map((h) => h.day || String(h.t || '').slice(0, 10));
    const names = new Set();
    for (const h of list) for (const n in h.perScenario) names.add(n);
    const rows = [];
    for (const name of names) {
      const series = list.map((h) => (h.perScenario[name] == null ? null : h.perScenario[name]));
      const vals = series.filter((v) => v != null && isFinite(v));
      if (!vals.length) continue;
      const last = vals[vals.length - 1];
      const first = vals[0];
      const best = Math.max(...vals);
      const delta = last - first;
      const pct = first ? (delta / first) * 100 : 0;
      // 平台期：至少 3 个点、最近 3 次之间波动 <1%，而且没刷新历史最好
      const recent = series.slice(-3).filter((v) => v != null);
      const spread = recent.length >= 2 ? (Math.max(...recent) - Math.min(...recent)) : 0;
      const flat = recent.length >= 3 && Math.max(...recent) > 0 && (spread / Math.max(...recent)) * 100 < 1 && last < best * 1.0001;
      rows.push({ name, series, last, first, best, delta, pct, flat, points: vals.length });
    }
    // 平台期排前面，其次按变化幅度（涨跌都算）排
    rows.sort((a, b) => (b.flat - a.flat) || (Math.abs(b.pct) - Math.abs(a.pct)));
    return { days, rows, count: list.length, flatCount: rows.filter((r) => r.flat).length };
  }

  /** 名次百分位：越小越好，用来挑「最弱的领域」 */
  function kindPercentile(rank, population) {
    if (!rank || !population) return 1;
    return clamp(rank / population, 0, 1);
  }

  /**
   * 今日训练清单：从已打过的场景里挑 5 个，按「短板匹配 / 平台期 / 快破个人最好」加权。
   * 纯函数，输入都是规范化后的数据，方便单测。
   *   rows   结果行（name / score / topPercent / skills / position）
   *   kinds  玩家类别（id / rank / population）
   *   trend  scenarioTrend() 的返回值
   */
  function dailyPlan(rows, kinds, trend, opts) {
    /* fixed：用户今天手动锁定过的清单（场景名数组）。
       一旦传了它，就按这个顺序和内容原样返回，不再按权重重挑 ——
       否则用户删掉/加进来的项目会被下一次重算覆盖掉。 */
    const o = Object.assign({ limit: 5, fixed: null }, opts || {});
    // 快照模式拿不到实际分数（score 为 null），但名次 / 领域还在 —— 那种情况也要能出清单，只是没有目标分
    const pool = (rows || []).filter((r) => r && r.name && ((r.score != null && isFinite(r.score)) || r.topPercent != null));
    if (!pool.length && !(Array.isArray(o.fixed) && o.fixed.length)) return { weakKinds: [], items: [] };

    // 最弱的两个领域（按名次百分位，越大越弱）
    const weak = (kinds || [])
      .filter((k) => k && k.rank && k.population)
      .map((k) => ({ ...k, pct: kindPercentile(k.rank, k.population) }))
      .sort((a, b) => b.pct - a.pct)
      .slice(0, 2);
    const weakIds = weak.map((k) => k.id);
    // 领域的中文名由调用方传进来（core 里只有四项总评的 KIND_CN）
    const cnOf = (id) => {
      const hit = (kinds || []).find((k) => k && k.id === id);
      return (hit && (hit.cn || hit.name)) || id;
    };

    const tmap = new Map(((trend && trend.rows) || []).map((t) => [t.name, t]));

    const scored = pool.map((r) => {
      const skills = Array.isArray(r.skills) ? r.skills : [];
      const hit = weakIds.filter((id) => skills.indexOf(id) >= 0);
      const t = tmap.get(r.name) || null;

      // 1) 短板匹配：命中一个 +0.4，两个 +0.55
      const weakFit = hit.length >= 2 ? 0.55 : hit.length === 1 ? 0.4 : 0;
      // 2) 平台期：真停了才给分，点太少不给
      const stagnant = t && t.flat ? 0.3 : 0;
      // 3) 离个人最好只差一点点：差 0–3% 给 0.2，3–8% 给 0.1
      const hasScore = r.score != null && isFinite(r.score);
      const best = t ? t.best : (hasScore ? r.score : null);
      const gapPct = hasScore && best > 0 ? ((best - r.score) / best) * 100 : 0;
      const nearPb = gapPct > 0 ? (gapPct <= 3 ? 0.2 : gapPct <= 8 ? 0.1 : 0) : 0;
      // 4) 名次还有空间：Top% 超过 1% 才给一点
      const room = r.topPercent != null && r.topPercent > 1 ? 0.1 : 0;

      const score = weakFit + stagnant + nearPb + room;
      const hitName = hit.map(cnOf).join('、');
      // 理由只讲最强的那一条，别堆砌；文案压到最短 —— 清单是扫读用的，后缀颜色已经代表档位
      let reason = '';
      let tag = '';
      if (hit.length && (weakFit >= stagnant || !t || t.flat)) {
        reason = '短板 · ' + hitName;
        tag = 'weak';
      } else if (stagnant) {
        reason = '平台期';
        tag = 'flat';
      } else if (nearPb) {
        reason = 'PB 差 ' + gapPct.toFixed(1) + '%';
        tag = 'pb';
      } else {
        reason = 'Top ' + (r.topPercent == null ? '—' : fmtPct(r.topPercent));
        tag = 'room';
      }
      // 目标：先破个人最好，破过了就 +3%；没有分数（快照模式）就没有目标
      const target = !hasScore ? null : best > r.score ? best : r.score * 1.03;
      return {
        name: r.name, score: hasScore ? r.score : null, best, target, gapPct, reason, tag,
        weight: score, weakHit: hit.length, topPercent: r.topPercent
      };
    });

    scored.sort((a, b) => b.weight - a.weight || (b.topPercent || 0) - (a.topPercent || 0));

    if (Array.isArray(o.fixed) && o.fixed.length) {
      const byName = new Map(scored.map((s) => [s.name, s]));
      const items = o.fixed.map((n) => byName.get(n) || {
        /* 手动加的、今天还没打过的场景：占位一条，等打完之后下一帧就会被真实数据补上 */
        name: n, score: null, best: null, target: null, gapPct: 0,
        reason: '手动加入', tag: 'manual', weight: 0, weakHit: 0, topPercent: null
      });
      return { weakKinds: weak, items };
    }

    const items = scored.slice(0, o.limit);
    return { weakKinds: weak, items };
  }

  /* ------------------------------------------------------- 算法说明数据 */
  function methodNotes(meta) {
    const m = (meta && meta.model) || {};
    const c = (meta && meta.counts) || {};
    const cls = (meta && meta.classification) || {};
    return [
      {
        title: '数据来源',
        body: `直接采集 KovaaK's 官方全球排行榜（kovaaks.com/webapp-backend）。当前快照：${fmtInt(c.players)} 名玩家、${fmtInt(c.scenarios)} 个场景、${fmtInt(c.results)} 条成绩，其中 ${fmtInt(c.rated)} 人达到评级门槛。`,
        facts: [['采集时间', fmtDate(meta && meta.collectedAt, true)], ['构建时间', fmtDate(meta && meta.builtAt, true)], ['数据版本', fmtBuild(meta && meta.publication)]]
      },
      {
        title: '场景分类',
        body: '每个场景均标注「动作」（点击 / 追踪 / 转火 / 移动）与「技能」标签（静态点击、动态点击、反应追踪、精准追踪、速度转火、精确转火等），其下还有 34 个细分 label（如 1 wall、Pasu、Micro、Air、Ground）。分类体系版本：' + (cls.taxonomy || '—') + '。',
        facts: [['技能体系', cls.skills || '—'], ['带瞄准技能的成绩占比', cls.resultsWithAimSkill != null ? cls.resultsWithAimSkill + '%' : '—'], ['无技能标签的场景', cls.scenariosWithoutSkill != null ? String(cls.scenariosWithoutSkill) : '—']]
      },
      {
        title: '场景积分',
        body: `一个场景值多少分，取决于它前 ${m.plays ? m.plays.top : 100} 名成绩有多强，并做了反垄断修正——单人长期占据首位会压低场景分。至少 ${m.plays ? m.plays.minCounts : 5} 人完成才计入。`,
        facts: [['价值字段', 'value / pointsForFirst'], ['积分锚点', 'median / top10% / top1%']]
      },
      {
        title: '迭代评分模型',
        body: `玩家和场景都有"强度分"，像 Elo 一样互相迭代 ${m.rounds || 24} 轮直到收敛（最后一轮变化量 ${meta && meta.convergence && typeof meta.convergence.lastChange === 'number' ? meta.convergence.lastChange.toExponential(2) : '—'}）。玩家系数 ${m.playerC}、场景系数 ${m.scenarioC}、评分系数 ${m.ratingC}；并列成绩共享名次、最后一名不得分、每轮减去末位影响，最后统一缩放。`,
        facts: [['迭代轮数', String(m.rounds || 24)], ['并列共享', m.tiesShare ? '是' : '否'], ['末位得分', m.lastPlaceEarns ? '有' : '无'], ['收敛残差', meta && meta.convergence && typeof meta.convergence.lastChange === 'number' ? meta.convergence.lastChange.toExponential(2) : '—']]
      },
      {
        title: 'Experience（经验总量）',
        body: '所有成绩积分之和。每条成绩的积分 ≈ 场景"第一名分值" × 名次的幂函数（实测指数约 0.32），再叠加模型里玩家强度与场景强度的相互修正。',
        facts: [['最低场景数', String(m.minScenarios || 16)], ['子类别修正', JSON.stringify((m.subcategoryMultipliers) || {})]]
      },
      {
        title: 'Peak（峰值实力）',
        body: `把成绩按强度排序，第 1 名权重 1，之后每条 ×${m.skillDecay || 0.86} 递减，再乘 ${m.skillPerCareerPoint || 100}。因此最好的若干条成绩几乎决定了该分数。`,
        facts: [['衰减系数', String(m.skillDecay || 0.86)], ['每积分换算', String(m.skillPerCareerPoint || 100)]]
      },
      {
        title: 'Versatility（全面性）',
        body: `六个瞄准领域各取一个 Top%，求平均（越低越强）。未涉及领域按 Top 100% 计入，至少覆盖 ${m.allRoundMinAreas || 4} 个领域才计为完整。`,
        facts: [['领域数', '6'], ['最少领域', String(m.allRoundMinAreas || 4)]]
      },
      {
        title: 'Average Performance（平均表现）',
        body: `经验总量 ÷ 已完成场景数，至少 ${m.consistencyMinScenarios || 20} 个场景才计入。该指标衡量稳定性——一条偏低成绩会明显拉低该值。`,
        facts: [['最低场景数', String(m.consistencyMinScenarios || 20)], ['缩放基准', m.consistencyScale || 'career']]
      },
      {
        title: '名次与门槛',
        body: '四项总评分别在「已评级玩家」中排名。名次带宽为 1 / 10 / 100 / 1,000 / 10,000。ratingAtRank 给出每个名次档位对应的分数门槛，本工具据此估算「再涨多少分可进入前 X」。',
        facts: [
          ['已评级玩家', fmtInt((meta && meta.populations && meta.populations.career) || null)],
          ['全面性完整人数', fmtInt((meta && meta.populations && meta.populations.versatilityComplete) || null)],
          ['平均表现人数', fmtInt((meta && meta.populations && meta.populations.consistency) || null)]
        ]
      }
    ];
  }

  /* ---------------------------------------------------------------- export */
  const API = {
    KIND_LABEL, KIND_CN, KIND_DESC, KIND_SHORT, ACTION_CN, TARGETS, TARGET_BY_ID, DECAY, DEFAULT_EXP,
    num, clamp, topPct, fmtInt, fmtNum, fmtPct, fmtSigned, fmtDate, fmtBuild, timeAgo,
    normalizePlayer, normalizeMeta, normalizeResults, normalizeScenarios,
    levelInfo, normalizeProfileRanks, normalizeProfileDetails,
    rankFromValue, nextMilestone, ratingCards, rankLadder,
    areasRadar, kindsBars, labelRows, bandsData, resultsStats,
    scenarioAnchors, estimatePoints, calibrate, targetPosition,
    upsidePlayed, sortUpside, upsideUnplayed, computeSkill, simulate, baseline, simulateDelta,
    snapshotOf, dayKey, perScenarioOf, historySeries, historyDelta,
    scenarioTrend, dailyPlan, kindPercentile, methodNotes
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  root.EVXL_CORE = API;
})(typeof window !== 'undefined' ? window : globalThis);
