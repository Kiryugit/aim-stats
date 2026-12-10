/* EVXL 个人数据台 · 技能领域聚合模块（纯函数，无 DOM 依赖，可在 Node 里直接校验）
 *
 * 解决的事：evxl 的雷达图有 7 个领域（6 个瞄准领域 + Movement），
 * 网页上点某个领域（?tab=results&kind=evasive_switching）就能看到"练什么能提升它"。
 * 这里把同一套逻辑做成可复用的纯函数：
 *   areas()          -> 7 个领域（含 Top% / 名次 / 占榜首）
 *   labelsFor()      -> 某个领域下的细分标签（34 个 label 里属于它的那些）
 *   kindScenarios()  -> 某个领域（可再按细分标签过滤）的已打 / 未打场景
 *   kindSummary()    -> 领域概览（已打数、场景总数、积分占比、平均 Top%）
 */
(function (root, factory) {
  const C = root.EVXL_CORE || (typeof require === 'function' ? require('./core.js') : null);
  const api = factory(C);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.EVXL_SKILLS = api;
})(typeof self !== 'undefined' ? self : this, function (C) {
  'use strict';

  const KIND_ORDER = [
    'static_clicking', 'dynamic_clicking', 'reactive_tracking',
    'precise_tracking', 'speed_switching', 'evasive_switching', 'movement'
  ];
  const KIND_CN = {
    static_clicking: '静态点击', dynamic_clicking: '动态点击', reactive_tracking: '反应追踪',
    precise_tracking: '精准追踪', speed_switching: '速度转火', evasive_switching: '精确转火', movement: '移动'
  };
  /* 双语并列用：英文主名（后端 area.name 不一定稳定，这里写死一份权威叫法）。
     站内约定 —— 切换这一支统一叫「转火」，Evasive 取「精确转火」（考核导向：
     一次跟死优先于切换速度），不再用「躲避切换」。 */
  const KIND_EN = {
    static_clicking: 'Static Clicking', dynamic_clicking: 'Dynamic Clicking', reactive_tracking: 'Reactive Tracking',
    precise_tracking: 'Precise Tracking', speed_switching: 'Speed Switching', evasive_switching: 'Evasive Switching', movement: 'Movement'
  };
  const KIND_SHORT = {
    static_clicking: 'Static', dynamic_clicking: 'Dynamic', reactive_tracking: 'Reactive',
    precise_tracking: 'Precise', speed_switching: 'Speed', evasive_switching: 'Evasive', movement: 'Movement'
  };
  const KIND_ACTION = {
    static_clicking: 'clicking', dynamic_clicking: 'clicking', reactive_tracking: 'tracking',
    precise_tracking: 'tracking', speed_switching: 'switching', evasive_switching: 'switching', movement: 'movement'
  };
  const ACTION_CN = { clicking: '点击', tracking: '追踪', switching: '转火', movement: '移动' };

  /** evxl 网页上"按领域看成绩"的地址 */
  function evxlKindUrl(playerName, kindId) {
    if (!playerName || !kindId) return null;
    return `https://beta.evxl.app/u/${encodeURIComponent(playerName)}/ratings?tab=results&kind=${encodeURIComponent(kindId)}`;
  }

  /* ------------------------------------------------------------------ 领域 */
  /**
   * 7 个领域：6 个来自 versatility.areas，Movement 只有 kinds 里的数据。
   * topPercent 越低越强。
   */
  function areas(player) {
    if (!player) return [];
    const vers = (player.ratings && player.ratings.versatility && player.ratings.versatility.areas) || [];
    const byId = new Map(vers.map((a) => [a.id, a]));
    const kinds = new Map((player.kinds || []).map((k) => [k.id, k]));
    return KIND_ORDER.filter((id) => byId.has(id) || kinds.has(id)).map((id) => {
      const a = byId.get(id);
      const k = kinds.get(id);
      const topPercent = a && a.topPercent != null ? a.topPercent : (k ? k.topPercent : null);
      return {
        id,
        name: k ? k.name : (a ? a.name : id),
        en: KIND_EN[id] || (a && a.name) || id,
        cn: KIND_CN[id] || id,
        short: KIND_SHORT[id] || id,
        action: KIND_ACTION[id] || (a ? a.action : null),
        actionCn: ACTION_CN[KIND_ACTION[id]] || '—',
        topPercent,
        rank: a && a.rank ? a.rank : (k ? k.rank : null),
        population: a && a.population ? a.population : (k ? k.population : null),
        played: a ? !!a.played : !!(k && k.value > 0),
        inVersatility: !!a,
        value: k ? k.value : null,
        leader: k ? k.leader : null,
        pctOfLeader: k ? k.pctOfLeader : null
      };
    });
  }

  /** 最弱领域（Top% 最大）；未打过的按 100% 算 */
  function weakestArea(list) {
    const arr = (list || []).slice().sort((a, b) => (b.topPercent == null ? 100 : b.topPercent) - (a.topPercent == null ? 100 : a.topPercent));
    return arr[0] || null;
  }
  /** 最强领域（Top% 最小） */
  function strongestArea(list) {
    const arr = (list || []).slice().sort((a, b) => (a.topPercent == null ? 100 : a.topPercent) - (b.topPercent == null ? 100 : b.topPercent));
    return arr[0] || null;
  }

  /* ------------------------------------------------------------- 细分标签 */
  /**
   * 某个领域下的细分标签（meta.labels 里 skill === kindId 的那些）。
   * 玩家没建立排名的标签 ranked=false。
   */
  function labelsFor(meta, player, kindId) {
    // meta.labels 是**数组**，不是对象 —— 按数组处理（旧的 Object.keys(defs) 会把所有下标当 id，
    // 导致这里一只返回空，训练页的细分标签芯片一直不显示）
    const raw = (meta && meta.labels) || [];
    const defs = {};
    if (Array.isArray(raw)) {
      for (const d of raw) if (d && d.id) defs[d.id] = d;
    } else if (raw && typeof raw === 'object') {
      Object.assign(defs, raw);
    }

    const mine = new Map(((player && player.labels) || []).map((l) => [l.id, l]));
    const rows = Object.keys(defs).filter((id) => defs[id] && defs[id].skill === kindId).map((id) => {
      const d = defs[id];
      const p = mine.get(id);
      const parentDef = d.parent && defs[d.parent] ? defs[d.parent] : null;
      const population = p ? p.population : null;
      return {
        id,
        name: d.name || id,
        parent: d.parent || null,
        parentName: parentDef ? parentDef.name : (KIND_CN[d.parent] || d.parent || null),
        root: d.root || null,
        scenarios: d.scenarios == null ? null : d.scenarios,
        players: d.players == null ? null : d.players,
        leader: d.leader == null ? null : d.leader,
        value: p ? p.value : null,
        rank: p ? p.rank : null,
        population,
        // 玩家标签里没有 topPercent，用 名次 / 人数 算
        topPercent: p ? (p.topPercent != null ? p.topPercent
          : (p.rank > 0 && population > 0 ? (p.rank / population) * 100 : null)) : null,
        ranked: !!p,
        pctOfLeader: p && d.leader > 0 ? (p.value / d.leader) * 100 : null
      };
    });
    rows.sort((a, b) => (a.topPercent == null ? 999 : a.topPercent) - (b.topPercent == null ? 999 : b.topPercent));
    return rows;
  }

  /* --------------------------------------------------------------- 场景表 */
  /**
   * 某个领域（可再按细分标签过滤）的已打 / 未打场景。
   * o: { kindId, labelId, results, scenarios, scenById, upsideById, cal, minPlayers, share }
   */
  function kindScenarios(o) {
    const kindId = o.kindId;
    const labelId = o.labelId || null;
    const share = o.share == null ? 0.01 : o.share;
    const k = o.cal ? o.cal.k : 1;
    const playedIds = new Set();
    const played = [];

    if (o.results) {
      for (const r of o.results.rows) {
        playedIds.add(r.leaderboardId);
        if (!r.skills.includes(kindId)) continue;
        const sc = o.scenById ? o.scenById.get(r.leaderboardId) : null;
        const boards = sc ? sc.boards : [];
        if (labelId && !boards.includes(labelId)) continue;
        const up = o.upsideById ? o.upsideById.get(r.leaderboardId) : null;
        const t1 = up && up.byId ? up.byId.top1 : null;
        const t01 = up && up.byId ? up.byId.top01 : null;
        played.push(Object.assign({}, r, {
          boards,
          benchmarks: sc ? sc.benchmarks : [],
          pointsForFirst: sc ? sc.pointsForFirst : null,
          targetTop1: t1,
          targetTop01: t01,
          gainTop1: t1 ? t1.gain : null,
          gainTop01: t01 ? t01.gain : null
        }));
      }
    }

    const unplayed = [];
    if (o.scenarios) {
      const minPlayers = o.minPlayers || 0;
      for (const sc of o.scenarios) {
        if (playedIds.has(sc.leaderboardId)) continue;
        if (!sc.skills.includes(kindId)) continue;
        if (labelId && !sc.boards.includes(labelId)) continue;
        if (!(sc.players >= minPlayers)) continue;
        if (!(sc.pointsForFirst > 0)) continue;
        const pos = C.targetPosition(sc, share);
        const est = C.estimatePoints(sc, pos);
        unplayed.push({
          leaderboardId: sc.leaderboardId,
          name: sc.name,
          players: sc.players,
          pointsForFirst: sc.pointsForFirst,
          value: sc.value,
          skills: sc.skills,
          actions: sc.actions,
          boards: sc.boards,
          benchmarks: sc.benchmarks,
          family: sc.family,
          targetPosition: pos,
          targetShare: share,
          estPoints: est == null ? null : est * k
        });
      }
    }

    return { played, unplayed };
  }

  /** 领域概览：这个领域你打了多少、值多少分、平均 Top% */
  function kindSummary(o) {
    const { played, unplayed } = kindScenarios(o);
    const totalCareer = o.results ? o.results.rows.reduce((s, r) => s + r.careerPoints, 0) : 0;
    const career = played.reduce((s, r) => s + r.careerPoints, 0);
    const tps = played.map((r) => r.topPercent).filter((v) => v != null && isFinite(v));
    const avgTop = tps.length ? tps.reduce((a, b) => a + b, 0) / tps.length : null;
    const best = played.reduce((m, r) => (!m || r.position < m.position ? r : m), null);
    const totalScenarios = played.length + unplayed.length;
    return {
      playedCount: played.length,
      unplayedCount: unplayed.length,
      totalScenarios,
      coverage: totalScenarios ? played.length / totalScenarios : 0,
      career,
      careerShare: totalCareer ? (career / totalCareer) * 100 : 0,
      avgTopPercent: avgTop,
      best,
      played,
      unplayed
    };
  }

  /** 未打场景里"最值得练"的：按预估收益排序（默认 Top 1% 目标） */
  function bestUnplayed(unplayed, limit) {
    return (unplayed || []).slice().sort((a, b) => (b.estPoints || 0) - (a.estPoints || 0)).slice(0, limit || 20);
  }

  /** 已打场景里"最值得再冲"的：按 Top 1% 增益排序 */
  function bestPlayed(played, limit) {
    return (played || []).slice().sort((a, b) => (b.gainTop1 == null ? -1 : b.gainTop1) - (a.gainTop1 == null ? -1 : a.gainTop1)).slice(0, limit || 20);
  }

  /* ------------------------------------------------------------------ 熟练度 */
  /**
   * 熟练度分档。沿用站内已有的 Top% 阈值（"7 个技能 / 3 个大类"的条形图用的就是这套），
   * Top% 越低越强：
   *   较好 ≤ 0.5%  ·  中等 0.5–1.5%  ·  不足 > 1.5%  ·  未打过
   * id 用于着色：good / mid / low / none。
   */
  const PROF_TIERS = [
    { id: 'good', cn: '较好', max: 0.5 },
    { id: 'mid', cn: '中等', max: 1.5 },
    { id: 'low', cn: '不足', max: Infinity }
  ];

  function proficiency(topPercent, played) {
    const tp = topPercent == null ? null : Number(topPercent);
    if (!played || tp == null || !isFinite(tp)) return { id: 'none', cn: '未涉及', topPercent: null };
    const t = PROF_TIERS.find((x) => tp <= x.max) || PROF_TIERS[PROF_TIERS.length - 1];
    return { id: t.id, cn: t.cn, topPercent: tp };
  }

  const API = {
    KIND_ORDER, KIND_CN, KIND_SHORT, KIND_ACTION, ACTION_CN,
    evxlKindUrl, areas, weakestArea, strongestArea,
    labelsFor, kindScenarios, kindSummary, bestUnplayed, bestPlayed,
    PROF_TIERS, proficiency
  };
  return API;
});
