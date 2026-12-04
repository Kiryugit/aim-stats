/* EVXL 个人数据台 · 自绘 SVG 图表（无第三方依赖） */
(function (root) {
  'use strict';
  const C = root.EVXL_CORE;

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const f1 = (v) => (v == null || !isFinite(v) ? '—' : v.toFixed(1));

  /* ---------------------------------------------------------------- 雷达图 */
  function smoothClosedPath(pts, tension) {
    const n = pts.length;
    if (n < 3) return '';
    const t = tension == null ? 0.6 : tension;
    const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
    const f = (v) => v.toFixed(2);
    let d = `M${f(pts[0][0])},${f(pts[0][1])}`;
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      const d1 = dist(p0, p1), d2 = dist(p1, p2), d3 = dist(p2, p3);
      if (d1 < 1e-9 || d2 < 1e-9 || d3 < 1e-9) { d += `L${f(p2[0])},${f(p2[1])}`; continue; }
      const [a1, b1, c1] = [d1 ** t, d2 ** t, d3 ** t];
      const [a2, b2, c2] = [d1 ** (2 * t), d2 ** (2 * t), d3 ** (2 * t)];
      let cp1 = p1, cp2 = p2;
      const den1 = 2 * a2 + 3 * a1 * b1 + c2;
      const den2 = 3 * a1 * (a1 + b1);
      if (den1 > 1e-12 && den2 > 1e-12) {
        cp1 = [(p1[0] * den1 - p0[0] * c2 + p2[0] * a2) / den2, (p1[1] * den1 - p0[1] * c2 + p2[1] * a2) / den2];
      }
      const den3 = 2 * c2 + 3 * c1 * b1 + b2;
      const den4 = 3 * c1 * (c1 + b1);
      if (den3 > 1e-12 && den4 > 1e-12) {
        cp2 = [(p2[0] * den3 + p1[0] * b2 - p3[0] * a2) / den4, (p2[1] * den3 + p1[1] * b2 - p3[1] * a2) / den4];
      }
      d += `C${f(cp1[0])},${f(cp1[1])} ${f(cp2[0])},${f(cp2[1])} ${f(p2[0])},${f(p2[1])}`;
    }
    return d + 'Z';
  }

  /** 动作类型配色：点击 / 跟踪 / 切换 / 移动 —— 与 evxl 网页雷达一致 */
  const RADAR_ACTION_COLOR = { clicking: '#ff7d8f', tracking: '#b79bff', switching: '#5bf2dc', movement: '#ffc15a' };
  const RADAR_STROKE = '#8fd3ff';

  function radar(axes, opts) {
    const o = Object.assign({ width: 460, height: 380, radius: 118, showValues: true, interactive: false, act: 'train-kind', selected: null }, opts || {});
    const cx = o.width / 2, cy = o.height / 2;
    const n = Math.max(axes.length, 1);
    const ang = (i) => -Math.PI / 2 + (2 * Math.PI * i) / n;
    const pt = (i, r) => [cx + r * Math.cos(ang(i)), cy + r * Math.sin(ang(i))];
    const f1 = (v) => v.toFixed(1);
    /** 多边形环（直线边），与 evxl 网页雷达一致 */
    const polyPath = (r) => {
      let d = '';
      for (let i = 0; i < n; i++) {
        const [x, y] = pt(i, r);
        d += (i ? 'L' : 'M') + f1(x) + ',' + f1(y);
      }
      return d + 'Z';
    };
    const hit = (a) => (o.interactive ? ` data-act="${esc(o.act)}" data-kind="${esc(a.id)}" style="cursor:pointer"` : '');
    const colorOf = (a) => RADAR_ACTION_COLOR[a.action] || RADAR_STROKE;

    let s = `<svg class="chart${o.interactive ? ' is-interactive' : ''}" viewBox="0 0 ${o.width} ${o.height}" role="img" aria-label="领域雷达图">`;
    s += `<title>领域实力雷达</title>`;
    // 环：4 圈多边形
    for (const rr of [0.25, 0.5, 0.75, 1]) {
      s += `<path class="ring" d="${polyPath(o.radius * rr)}"/>`;
    }
    // 辐条
    for (let i = 0; i < n; i++) {
      const [x, y] = pt(i, o.radius);
      s += `<line class="spoke" x1="${f1(cx)}" y1="${f1(cy)}" x2="${f1(x)}" y2="${f1(y)}"/>`;
    }
    // 形状：直线多边形 + 外发光
    const shape = axes.map((a, i) => pt(i, o.radius * Math.max(0.04, a.score)));
    const shapePath = 'M' + shape.map(([x, y]) => f1(x) + ',' + f1(y)).join('L') + 'Z';
    s += `<path class="shape" d="${shapePath}"/>`;
    // 顶点：按动作类型着色
    axes.forEach((a, i) => {
      const [x, y] = shape[i];
      const sel = o.selected && o.selected === a.id ? ' is-selected' : '';
      const col = colorOf(a);
      s += `<circle class="dot${sel}" cx="${f1(x)}" cy="${f1(y)}" r="${sel ? 6 : 4.5}" style="stroke:${col}"${hit(a)}><title>${esc(a.name)} · Top ${C.fmtPct(a.topPercent)}</title></circle>`;
      if (o.interactive) s += `<circle class="hit" cx="${f1(x)}" cy="${f1(y)}" r="15"${hit(a)}></circle>`;
    });
    // 标签：领域名按动作类型着色，Top% 用灰色
    axes.forEach((a, i) => {
      const [lx, ly] = pt(i, o.radius + 30);
      const cos = Math.cos(ang(i));
      const anchor = Math.abs(cos) < 0.25 ? 'middle' : cos > 0 ? 'start' : 'end';
      const short = a.name.replace(/ (clicking|tracking|switching)$/i, '');
      const sel = o.selected && o.selected === a.id ? ' is-selected' : '';
      const col = colorOf(a);
      s += `<text class="label-strong${sel}" x="${f1(lx)}" y="${f1(ly - 3)}" text-anchor="${anchor}" style="fill:${col}"${hit(a)}>${esc(short)}</text>`;
      if (o.showValues) {
        const v = a.played ? `Top ${C.fmtPct(a.topPercent)}` : '未打过';
        s += `<text class="label" x="${f1(lx)}" y="${f1(ly + 12)}" text-anchor="${anchor}"${hit(a)}>${esc(v)}</text>`;
      }
    });
    s += '</svg>';
    return s;
  }

  /* -------------------------------------------------------------- 名次阶梯 */
  function rankLadder(ladder, opts) {
    if (!ladder) return '';
    const o = Object.assign({ width: 720, height: 118 }, opts || {});
    const padL = 20, padR = 20, axisY = 74;
    const maxRank = 100000;
    const x = (rank) => padL + (Math.log10(Math.max(1, rank)) / Math.log10(maxRank)) * (o.width - padL - padR);
    let s = `<svg class="chart" viewBox="0 0 ${o.width} ${o.height}" role="img" aria-label="名次阶梯">`;
    s += `<line class="axis" x1="${padL}" y1="${axisY}" x2="${o.width - padR}" y2="${axisY}"/>`;
    for (const st of ladder.steps) {
      const px = x(st.rank);
      s += `<line class="grid-line" x1="${px.toFixed(1)}" y1="${axisY - 26}" x2="${px.toFixed(1)}" y2="${axisY + 6}"/>`;
      s += `<text class="tick" x="${px.toFixed(1)}" y="${axisY + 20}" text-anchor="middle">#${st.rank >= 1000 ? (st.rank / 1000) + 'k' : st.rank}</text>`;
      s += `<text class="tick" x="${px.toFixed(1)}" y="${axisY - 32}" text-anchor="middle">${C.fmtNum(st.value)}</text>`;
    }
    if (ladder.player && ladder.player.rank > 0) {
      const px = x(Math.min(maxRank, ladder.player.rank));
      s += `<line class="line" x1="${px.toFixed(1)}" y1="${axisY - 44}" x2="${px.toFixed(1)}" y2="${axisY + 8}"/>`;
      s += `<circle class="marker" cx="${px.toFixed(1)}" cy="${axisY}" r="5"><title>你：#${ladder.player.rank} · ${C.fmtNum(ladder.player.value)}</title></circle>`;
      const anchor = px > o.width - 120 ? 'end' : px < 120 ? 'start' : 'middle';
      s += `<text class="label-strong" x="${px.toFixed(1)}" y="${axisY - 50}" text-anchor="${anchor}">你 #${ladder.player.rank}</text>`;
    }
    s += '</svg>';
    return s;
  }

  /* ---------------------------------------------------------------- 折线图 */
  function lineChart(points, opts) {
    const o = Object.assign({ width: 620, height: 170, invert: false, unit: '', label: '' }, opts || {});
    const pts = (points || []).filter((p) => p && p.value != null && isFinite(p.value));
    if (!pts.length) {
      return `<div class="empty">暂无数据</div>`;
    }
    if (pts.length === 1) {
      const p = pts[0];
      const cx = o.width / 2, cy = o.height / 2;
      return `<svg class="chart" viewBox="0 0 ${o.width} ${o.height}" role="img" aria-label="${esc(o.label || '趋势')}">
        <line class="grid-line" x1="40" y1="${cy}" x2="${o.width - 14}" y2="${cy}"/>
        <circle class="dot" cx="${cx}" cy="${cy}" r="5"><title>${C.fmtDate(p.t, true)} · ${C.fmtNum(p.value)}${o.unit}</title></circle>
        <text class="label-strong" x="${cx}" y="${cy - 14}" text-anchor="middle">${C.fmtNum(p.value)}${o.unit}</text>
        <text class="tick" x="${cx}" y="${cy + 24}" text-anchor="middle">只有 1 个快照（${C.fmtDate(p.t, true)}）· 下次数据更新后会出现曲线</text>
      </svg>`;
    }
    const padL = 46, padR = 14, padT = 16, padB = 24;
    const w = o.width - padL - padR, h = o.height - padT - padB;
    const vals = pts.map((p) => p.value);
    let min = Math.min(...vals), max = Math.max(...vals);
    if (max === min) { max = min + 1; min = min - 1; }
    const span = max - min;
    min -= span * 0.12; max += span * 0.12;
    const t0 = new Date(pts[0].t).getTime(), t1 = new Date(pts[pts.length - 1].t).getTime();
    const tx = (t) => padL + (t1 === t0 ? 0.5 : (new Date(t).getTime() - t0) / (t1 - t0)) * w;
    const ty = (v) => padT + (o.invert ? (v - min) / (max - min) : 1 - (v - min) / (max - min)) * h;
    const coords = pts.map((p) => [tx(p.t), ty(p.value)]);
    const line = coords.map((c, i) => `${i ? 'L' : 'M'}${c[0].toFixed(1)},${c[1].toFixed(1)}`).join('');
    const area = `${line}L${coords[coords.length - 1][0].toFixed(1)},${(padT + h).toFixed(1)}L${coords[0][0].toFixed(1)},${(padT + h).toFixed(1)}Z`;
    let s = `<svg class="chart" viewBox="0 0 ${o.width} ${o.height}" role="img" aria-label="${esc(o.label || '趋势')}">`;
    for (let i = 0; i <= 3; i++) {
      const v = min + ((max - min) * i) / 3;
      const y = ty(v);
      s += `<line class="grid-line" x1="${padL}" y1="${y.toFixed(1)}" x2="${o.width - padR}" y2="${y.toFixed(1)}"/>`;
      s += `<text class="tick" x="${padL - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end">${C.fmtNum(v)}</text>`;
    }
    s += `<path class="area" d="${area}"/>`;
    s += `<path class="line" d="${line}"/>`;
    coords.forEach((c, i) => {
      const p = pts[i];
      s += `<circle class="dot" cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="3"><title>${C.fmtDate(p.t, true)} · ${C.fmtNum(p.value)}${o.unit}</title></circle>`;
    });
    s += `<text class="tick" x="${padL}" y="${o.height - 6}">${C.fmtDate(pts[0].t)}</text>`;
    s += `<text class="tick" x="${o.width - padR}" y="${o.height - 6}" text-anchor="end">${C.fmtDate(pts[pts.length - 1].t)}</text>`;
    s += '</svg>';
    return s;
  }

  /* ------------------------------------------------------------ 累计占比曲线 */
  function cumulativeChart(cum, opts) {
    const o = Object.assign({ width: 620, height: 200 }, opts || {});
    if (!cum || cum.length < 2) return '<div class="empty">暂无数据</div>';
    const padL = 42, padR = 14, padT = 14, padB = 26;
    const w = o.width - padL - padR, h = o.height - padT - padB;
    const n = cum.length;
    const tx = (i) => padL + (i / (n - 1)) * w;
    const ty = (v) => padT + (1 - v / 100) * h;
    const marks = [5, 10, 30, 50, 100].filter((m) => m <= n);
    let s = `<svg class="chart" viewBox="0 0 ${o.width} ${o.height}" role="img" aria-label="积分集中度">`;
    for (const v of [25, 50, 75, 100]) {
      s += `<line class="grid-line" x1="${padL}" y1="${ty(v).toFixed(1)}" x2="${o.width - padR}" y2="${ty(v).toFixed(1)}"/>`;
      s += `<text class="tick" x="${padL - 6}" y="${(ty(v) + 3).toFixed(1)}" text-anchor="end">${v}%</text>`;
    }
    const line = cum.map((c, i) => `${i ? 'L' : 'M'}${tx(i).toFixed(1)},${ty(c.share).toFixed(1)}`).join('');
    s += `<path class="area" d="${line}L${tx(n - 1).toFixed(1)},${(padT + h).toFixed(1)}L${padL},${(padT + h).toFixed(1)}Z"/>`;
    s += `<path class="line" d="${line}"/>`;
    for (const m of marks) {
      const c = cum[m - 1];
      s += `<line class="grid-line" x1="${tx(m - 1).toFixed(1)}" y1="${ty(c.share).toFixed(1)}" x2="${tx(m - 1).toFixed(1)}" y2="${(padT + h).toFixed(1)}"/>`;
      s += `<circle class="dot" cx="${tx(m - 1).toFixed(1)}" cy="${ty(c.share).toFixed(1)}" r="3.5"><title>前 ${m} 条成绩占 ${c.share.toFixed(1)}%</title></circle>`;
      s += `<text class="tick" x="${tx(m - 1).toFixed(1)}" y="${o.height - 8}" text-anchor="middle">前${m}</text>`;
    }
    s += '</svg>';
    return s;
  }

  /* ---------------------------------------------------------------- 迷你线 */
  function sparkline(points, opts) {
    const o = Object.assign({ width: 120, height: 30, invert: false }, opts || {});
    const pts = (points || []).filter((p) => p && p.value != null);
    if (pts.length < 2) return '';
    const vals = pts.map((p) => p.value);
    let min = Math.min(...vals), max = Math.max(...vals);
    if (max === min) { max += 1; min -= 1; }
    const tx = (i) => 2 + (i / (pts.length - 1)) * (o.width - 4);
    const ty = (v) => 3 + (o.invert ? (v - min) / (max - min) : 1 - (v - min) / (max - min)) * (o.height - 6);
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${tx(i).toFixed(1)},${ty(p.value).toFixed(1)}`).join('');
    return `<svg class="chart" viewBox="0 0 ${o.width} ${o.height}" style="width:${o.width}px;height:${o.height}px" aria-hidden="true"><path class="line" d="${d}"/></svg>`;
  }

  root.EVXL_CHARTS = { esc, radar, rankLadder, lineChart, cumulativeChart, sparkline, smoothClosedPath };
})(typeof window !== 'undefined' ? window : globalThis);
