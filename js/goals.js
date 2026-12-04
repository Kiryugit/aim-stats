/* EVXL 个人数据台 · 目标档位模块（纯函数，无 DOM 依赖）
 *
 * 「目标档位」= 给 benchmark 的某个子分类设一个想达到的档位（rank），
 * 然后持续显示"还差多少分"，并把进度写进历史快照，用来看长期趋势。
 *
 * 档位线来自 KovaaK 官方接口的 category rank_maxes（显示值），
 * 当前进度是 category 的 benchmark_progress（同样是显示值）。
 */
(function (root, factory) {
  const B = root.EVXL_BENCH || (typeof require === 'function' ? require('./bench.js') : null);
  const api = factory(B);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.EVXL_GOALS = api;
})(typeof self !== 'undefined' ? self : this, function (B) {
  'use strict';

  /** 目标 key：难度 ID + 大分类 + 子分类（换 benchmark 不会串） */
  function goalKey(diffId, cat, sub) {
    return `${diffId}::${cat}::${sub}`;
  }

  /** 找出树里的某个子分类 */
  function findSub(tree, cat, sub) {
    if (!tree) return null;
    for (const c of tree.categories) {
      if (cat && c.name !== cat) continue;
      for (const s of c.subs) if (s.name === sub) return { cat: c, sub: s };
    }
    return null;
  }

  /** 某个子分类在指定目标档位下还差多少分 */
  function progress(sub, targetIdx, names, diff) {
    if (!sub) return null;
    const maxes = sub.maxes || [];
    const have = Number(sub.progress) || 0;
    const need = targetIdx >= 1 && maxes.length >= targetIdx ? Number(maxes[targetIdx - 1]) : null;
    const curIdx = Math.round(sub.categoryRank || 0);
    const gap = need == null ? null : Math.max(0, need - have);
    const pct = need == null || need <= 0 ? (need === 0 ? 1 : 0) : Math.max(0, Math.min(1, have / need));
    return {
      targetIdx,
      targetName: names[targetIdx] || (targetIdx > 0 ? 'Rank ' + targetIdx : '—'),
      targetColor: B.rankColor(diff, names, targetIdx),
      currentIdx: curIdx,
      currentName: names[curIdx] || (curIdx > 0 ? 'Rank ' + curIdx : 'No Rank'),
      currentColor: B.rankColor(diff, names, curIdx),
      have,
      need,
      gap,
      pct,
      reached: need != null && have >= need,
      hasLine: need != null
    };
  }

  /**
   * 当前这棵树（benchmark + 难度）上所有目标的状态。
   * goals: { [key]: { bench, diff, diffId, cat, sub, tier } }
   */
  function rows(tree, goals) {
    if (!tree || !goals) return [];
    const diff = tree.difficulty;
    const names = tree.rankNames;
    const out = [];
    for (const key of Object.keys(goals)) {
      const g = goals[key];
      if (!g || String(g.diffId) !== String(diff && diff.id)) continue;
      const hit = findSub(tree, g.cat, g.sub);
      if (!hit) { out.push({ key, goal: g, missing: true }); continue; }
      const p = progress(hit.sub, g.tier, names, diff);
      out.push(Object.assign({
        key,
        goal: g,
        missing: false,
        cat: hit.cat.name,
        sub: hit.sub.name,
        color: hit.sub.color,
        played: hit.sub.played,
        total: hit.sub.total,
        scenarios: hit.sub.scenarios
      }, p));
    }
    out.sort((a, b) => {
      if (a.reached !== b.reached) return a.reached ? 1 : -1;
      return (a.gap == null ? Infinity : a.gap) - (b.gap == null ? Infinity : b.gap);
    });
    return out;
  }

  /** 达成率概览 */
  function summary(rowsList) {
    const list = (rowsList || []).filter((r) => !r.missing);
    const total = list.length;
    const reached = list.filter((r) => r.reached).length;
    const withLine = list.filter((r) => r.hasLine);
    const avgPct = withLine.length ? withLine.reduce((s, r) => s + r.pct, 0) / withLine.length : 0;
    const nearest = withLine.filter((r) => !r.reached).sort((a, b) => a.gap - b.gap)[0] || null;
    return { total, reached, pending: total - reached, avgPct, nearest };
  }

  /** 写进历史快照的紧凑结构 */
  function snapshot(tree, goals) {
    const list = rows(tree, goals);
    if (!list.length) return null;
    const out = {};
    for (const r of list) {
      if (r.missing) continue;
      out[r.key] = {
        n: r.goal.sub,
        c: r.goal.cat,
        t: r.targetIdx,
        h: Math.round(r.have * 100) / 100,
        d: r.gap == null ? null : Math.round(r.gap * 100) / 100,
        r: r.reached ? 1 : 0
      };
    }
    return Object.keys(out).length ? out : null;
  }

  /** 从历史里取出每个目标的时间序列（用于趋势页画"差距曲线"） */
  function series(history, goals) {
    const list = (history || []).slice().sort((a, b) => new Date(a.t).getTime() - new Date(b.t).getTime());
    const out = [];
    for (const key of Object.keys(goals || {})) {
      const g = goals[key];
      const pts = [];
      for (const h of list) {
        const gs = h.goals;
        if (!gs || !gs[key]) continue;
        const s = gs[key];
        pts.push({ t: h.t, have: s.h, gap: s.d, reached: !!s.r });
      }
      if (!pts.length) continue;
      out.push({ key, goal: g, points: pts, latest: pts[pts.length - 1], first: pts[0] });
    }
    return out;
  }

  const API = { goalKey, findSub, progress, rows, summary, snapshot, series };
  return API;
});
