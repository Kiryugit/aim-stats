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

  /** 动作类型配色：点击 / 追踪 / 转火 / 移动 —— 与 evxl 网页雷达一致 */
  // 动作色统一从 CSS token 取（--act-*），分享图与页面用同一套，
  // 拿不到就退回写死值，保证 file:// 直开也不炸。
  const cssVar = (name, fb) => {
    try {
      const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      return v || fb;
    } catch (e) { return fb; }
  };
  const RADAR_ACTION_COLOR = {
    clicking: cssVar('--act-clicking', '#ff7d8f'),
    tracking: cssVar('--act-tracking', '#b79bff'),
    switching: cssVar('--act-switching', '#5bf2dc'),
    movement: cssVar('--act-movement', '#ffc15a')
  };
  const RADAR_STROKE = cssVar('--accent', '#8fd3ff');
  /** 领域 → 动作类型色变量。雷达顶点与横条共用，保证同一个领域在两套图里颜色一致 */
  const ACT_VAR = { clicking: '--act-clicking', tracking: '--act-tracking', switching: '--act-switching', movement: '--act-movement' };

  /** 领域颜色：搜索命中优先绿色，其次按动作类型，最后退回主题强调色 */
  function areaColor(a, hits) {
    if (hits && hits.has && hits.has(a.id)) return `var(--pf-good, ${cssVar('--pf-good', '#5fe3a1')})`;
    const k = ACT_VAR[a.action];
    return k ? `var(${k}, ${RADAR_ACTION_COLOR[a.action] || RADAR_STROKE})` : `var(--accent, ${RADAR_STROKE})`;
  }

  function radar(axes, opts) {
    const o = Object.assign({ width: 460, height: 380, radius: 118, showValues: true, interactive: false, act: 'train-kind', selected: null, hits: null }, opts || {});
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
    /* 雷达顶点只有鼠标能点：键盘用户按 Tab 根本到不了这些圈子上。
       大命中圈补 tabindex + role=button，svg 自身在可交互时也从 img 降级成 group，
       否则读屏会把整张图当成一张图片、里面的按钮全被吞掉。 */
    const hitA11y = (a) => (o.interactive
      ? ` tabindex="0" role="button" aria-label="切至训练页查看 ${esc(a.cn || a.name)}（Top ${C.fmtPct(a.topPercent)}）"`
      : '');
    // 搜索命中：顶点 / 标签改用绿色，和左侧领域排行的绿色高亮保持一致
    const isHit = (a) => !!(o.hits && o.hits.has && o.hits.has(a.id));
    /* 顶点/标签色写成 var(--…) 而不是解析后的色值：
       设置页拖色调滑块时变量一变，已经画好的 SVG 会自己重算，
       不用整页重绘（雷达图在总览里，重绘一次要跑几百个节点）。 */
    const colorOf = (a) => areaColor(a, o.hits);

    // 读屏要说得出「哪个领域多强」，只报「领域雷达图」等于什么都没说
    const radarLabel = axes.map((a) => `${a.cn || a.name.replace(/ (clicking|tracking|switching)$/i, '')} ${a.played ? 'Top ' + C.fmtPct(a.topPercent) : '未涉及'}`).join('，');
    let s = `<svg class="chart${o.interactive ? ' is-interactive' : ''}" viewBox="0 0 ${o.width} ${o.height}" role="${o.interactive ? 'group' : 'img'}" aria-label="${esc('领域雷达图，共 ' + axes.length + ' 个领域：' + radarLabel)}">`;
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
      const ht = isHit(a) ? ' is-hit' : '';
      const col = colorOf(a);
      s += `<circle class="dot${sel}${ht}" cx="${f1(x)}" cy="${f1(y)}" r="${sel ? 6 : 4.5}" style="stroke:${col}"${hit(a)}><title>${esc(a.cn || a.name)} · Top ${C.fmtPct(a.topPercent)}</title></circle>`;
      if (o.interactive) s += `<circle class="hit" cx="${f1(x)}" cy="${f1(y)}" r="15"${hit(a)}${hitA11y(a)}></circle>`;
    });
    // 标签：领域名按动作类型着色，Top% 用灰色
    axes.forEach((a, i) => {
      const [lx, ly] = pt(i, o.radius + 22);
      const cos = Math.cos(ang(i));
      const anchor = Math.abs(cos) < 0.25 ? 'middle' : cos > 0 ? 'start' : 'end';
      /* 中文全名（静态点击 / 速度转火）比英文短名宽一倍：宽度按字符实际占位估，
         否则右侧标签只钳到一半，末尾会被 viewBox 裁掉。ASCII 6.6px、全角 12.2px 对应
         --fs-sm(12.5) 的等宽数字与汉字。 */
      const short = a.cn || a.name.replace(/ (clicking|tracking|switching)$/i, '');
      const textW = (str) => [...str].reduce((n, ch) => n + (/[\x00-\xff]/.test(ch) ? 6.6 : 12.2), 0);
      const sel = o.selected && o.selected === a.id ? ' is-selected' : '';
      const ht = isHit(a) ? ' is-hit' : '';
      const col = colorOf(a);
      const valTxt = a.played ? `Top ${C.fmtPct(a.topPercent)}` : '未涉及';
      /* 窄屏防裁切：把标签 x 钳回 viewBox 内，右标签不越右缘、左标签不越左缘 */
      const lw = Math.max(textW(short), o.showValues ? textW(valTxt) : 0) + 8;
      const lx2 = anchor === 'start' ? Math.min(lx, o.width - lw) : anchor === 'end' ? Math.max(lx, lw) : lx;
      /* 标签本身只有 9~13px 高，点起来很容易点空：垫一块透明矩形把可点范围撑到 26px */
      if (o.interactive) {
        const w = Math.max(textW(short), o.showValues ? textW(valTxt) : 0) + 10;
        const hx = anchor === 'start' ? lx2 - 5 : anchor === 'end' ? lx2 - w + 5 : lx2 - w / 2;
        s += `<rect class="hit" x="${f1(hx)}" y="${f1(ly - 22)}" width="${f1(w)}" height="40"${hit(a)}></rect>`;
      }
      s += `<text class="label-strong${sel}${ht}" x="${f1(lx2)}" y="${f1(ly - 3)}" text-anchor="${anchor}" style="fill:${col}"${hit(a)}>${esc(short)}</text>`;
      if (o.showValues) {
        s += `<text class="label${ht}" x="${f1(lx2)}" y="${f1(ly + 12)}" text-anchor="${anchor}"${hit(a)}>${esc(valTxt)}</text>`;
      }
    });
    s += '</svg>';
    return s;
  }

  /* 窄容器下的领域图。雷达是 viewBox 等比缩放：卡片一窄，整张图连同标签一起缩到看不清。
     横条图宽度吃满容器、字号固定，7 行一眼扫完，强弱和 Top% 一个不少。 */
  function areaBars(axes, opts) {
    const o = Object.assign({ interactive: false, act: 'train-kind', selected: null, hits: null, showValues: true }, opts || {});
    if (!axes.length) return '';
    const hit = (a) => (o.interactive ? ` data-act="${esc(o.act)}" data-kind="${esc(a.id)}"` : '');
    const rows = axes.map((a) => {
      const col = areaColor(a, o.hits);
      const sel = !!(o.selected && o.selected === a.id);
      const val = a.played ? (o.showValues ? 'Top ' + C.fmtPct(a.topPercent) : '') : '未涉及';
      // a.score 是 0..1 的强度；留 4% 底宽，免得极弱的领域看起来像没数据
      const w = Math.max(4, Math.min(100, Math.round((a.score || 0) * 1000) / 10));
      /* 两行式：名称 + Top% 同行，进度条独占一行。
         卡片可能只有 130px 宽（三栏挤压），三列并排会互相顶掉，两行式任何宽度都成立。 */
      return (
        `<div class="ar-bars-row${sel ? ' is-selected' : ''}"${hit(a)}` +
        ` style="display:flex;flex-direction:column;justify-content:center;gap:4px;flex:1;padding:2px 0;min-width:0;${o.interactive ? 'cursor:pointer;' : ''}">` +
        `<span style="display:flex;align-items:baseline;justify-content:space-between;gap:8px;min-width:0">` +
        `<span style="font-weight:600;font-size:var(--fs-sm);line-height:1.2;color:${col};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0">${esc(a.cn || a.name)}</span>` +
        `<span style="font-size:var(--fs-xs);line-height:1.2;color:var(--text-3,#8b93a7);white-space:nowrap;font-variant-numeric:tabular-nums">${esc(val)}</span>` +
        `</span>` +
        `<span style="position:relative;height:5px;border-radius:3px;background:rgba(255,255,255,.07);overflow:hidden">` +
        `<span style="position:absolute;left:0;top:0;bottom:0;width:${w}%;border-radius:3px;background:${col};opacity:.9"></span>` +
        `</span>` +
        `</div>`
      );
    }).join('');
    const label = axes.map((a) => `${a.cn || a.name} ${a.played ? 'Top ' + C.fmtPct(a.topPercent) : '未涉及'}`).join('，');
    return (
      `<div class="ar-bars" role="group" aria-label="${esc('领域强度条形图，共 ' + axes.length + ' 个领域：' + label)}"` +
      ` style="display:flex;flex-direction:column;justify-content:center;min-height:${axes.length * 30}px;padding:4px 2px">${rows}</div>`
    );
  }

  /* -------------------------------------------------------------- 名次阶梯 */
  function rankLadder(ladder, opts) {
    if (!ladder) return '';
    const o = Object.assign({ width: 720, height: 118 }, opts || {});
    const padL = 20, padR = 20;
    // axisY 必须跟着高度走：写死 74 时，矮高度（62）会把底部的档位刻度整条裁掉
    const axisY = Math.max(56, o.height - 24);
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
      s += `<circle class="marker" cx="${px.toFixed(1)}" cy="${axisY}" r="5"><title>本人：#${ladder.player.rank} · ${C.fmtNum(ladder.player.value)}</title></circle>`;
      const anchor = px > o.width - 120 ? 'end' : px < 120 ? 'start' : 'middle';
      s += `<text class="label-strong" x="${px.toFixed(1)}" y="${axisY - 50}" text-anchor="${anchor}">本人 #${ladder.player.rank}</text>`;
    }
    s += '</svg>';
    return s;
  }

  /* ---------------------------------------------------------------- 折线图 */
  /** 固定种子的伪随机：保证演示曲线每次渲染形状一致，不会乱跳 */
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * 演示曲线：只有 1 个真实点时，往前补几个示意点，终点严格等于真实值。
   * invert = true 表示数值越低越好（名次）—— 往回推时数值变大。
   * 示意点带 demo:true，渲染时用虚线 + 斜纹，和真实数据区分开。
   */
  function demoSeries(real, opts) {
    const o = Object.assign({ steps: 5, stepDays: 3, invert: false }, opts || {});
    const last = real[real.length - 1];
    if (!last || last.value == null || !isFinite(last.value)) return real;
    const seed = (Math.round(Math.abs(last.value) * 1000) % 2147483647) || 12345;
    const rnd = mulberry32(seed);
    const rate = o.invert ? 0.05 : 0.018; // 名次每步改善约 5% · 分数每步涨约 1.8%
    const t1 = new Date(last.t).getTime();
    const out = [];
    let v = last.value;
    for (let i = 1; i <= o.steps; i++) {
      const jitter = 0.65 + rnd() * 0.7; // 0.65 ~ 1.35，让曲线有点起伏
      v = o.invert ? v * (1 + rate * jitter) : v / (1 + rate * jitter);
      if (o.invert) v = Math.max(1, v);
      out.unshift({ t: new Date(t1 - i * o.stepDays * 86400000).toISOString(), value: v, demo: true });
    }
    return out.concat([{ t: last.t, value: last.value, demo: false }]);
  }

  let demoUid = 0;

  function lineChart(points, opts) {
    const o = Object.assign({ width: 620, height: 170, invert: false, unit: '', label: '', demo: false, demoSteps: 5, demoStepDays: 3, noEnd: false }, opts || {});
    let pts = (points || []).filter((p) => p && p.value != null && isFinite(p.value));
    if (!pts.length) {
      return `<div class="empty">暂无数据</div>`;
    }
    if (pts.length === 1 && o.demo) {
      pts = demoSeries(pts, { steps: o.demoSteps, stepDays: o.demoStepDays, invert: o.invert });
    }
    /* 读屏拿不到图形，所以把关键数值塞进 aria-label：
       多少点、最新值、区间。演示段（demo）不算进统计，避免把假数据说成真的。 */
    const realPts = pts.filter((p) => !p.demo);
    const statPts = realPts.length ? realPts : pts;
    const vMin = Math.min(...statPts.map((p) => p.value));
    const vMax = Math.max(...statPts.map((p) => p.value));
    const vLast = statPts[statPts.length - 1].value;
    const ariaLabel = `${o.label || '趋势'}走势图：${statPts.length} 个数据点，最新 ${C.fmtNum(vLast)}${o.unit}，区间 ${C.fmtNum(vMin)}${o.unit} 至 ${C.fmtNum(vMax)}${o.unit}`;
    if (pts.length === 1) {
      const p = pts[0];
      const cx = o.width / 2, cy = o.height / 2;
      return `<svg class="chart" viewBox="0 0 ${o.width} ${o.height}" role="img" aria-label="${esc(ariaLabel)}">
        <line class="grid-line" x1="40" y1="${cy}" x2="${o.width - 14}" y2="${cy}"/>
        <circle class="dot" cx="${cx}" cy="${cy}" r="5"><title>${C.fmtDate(p.t, true)} · ${C.fmtNum(p.value)}${o.unit}</title></circle>
        <text class="label-strong" x="${cx}" y="${cy - 14}" text-anchor="middle">${C.fmtNum(p.value)}${o.unit}</text>
        <text class="tick" x="${cx}" y="${cy + 24}" text-anchor="middle">只有 1 个快照（${C.fmtDate(p.t, true)}）· 下次数据更新后会出现曲线</text>
      </svg>`;
    }
    /* 右侧 44px：终点数值标签 + 末端圆点原来贴着 viewBox 边（padR 14），
       标签被挤出画面右缘、和浮在右上的图注叠在一起。留出 44px 后标签有地方站，
       图注改浮左上（见 theme.css「hc-fig 左上角标」），两处不再抢同一块位置。 */
    const padL = 74, padR = 44, padT = 16, padB = 24;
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
    const path = (from, to) => coords.slice(from, to + 1).map((c, i) => `${i ? 'L' : 'M'}${c[0].toFixed(1)},${c[1].toFixed(1)}`).join('');
    const areaOf = (from, to) => {
      const seg = path(from, to);
      return `${seg}L${coords[to][0].toFixed(1)},${(padT + h).toFixed(1)}L${coords[from][0].toFixed(1)},${(padT + h).toFixed(1)}Z`;
    };
    // 真实数据从第一个非 demo 点开始；它前面的都是演示段（要和第一个真实点连起来，才不会断）
    const firstReal = pts.findIndex((p) => !p.demo);
    const split = firstReal <= 0 ? -1 : firstReal;
    const hasDemo = split > 0;
    const uid = ++demoUid;

    let s = `<svg class="chart${hasDemo ? ' has-demo' : ''}" viewBox="0 0 ${o.width} ${o.height}" role="img" aria-label="${esc(ariaLabel)}">`;
    /* 面积用竖向渐变而不是一层平铺色：贴线处亮、到底部彻底透明，
       曲线才有"从地面长出来"的感觉，也不会把网格线闷住。 */
    const gid = `ag${uid}`;
    s += `<defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" style="stop-color:rgba(var(--accent-rgb),.20)"/>
      <stop offset="0.6" style="stop-color:rgba(var(--accent-rgb),.06)"/>
      <stop offset="1" style="stop-color:rgba(var(--accent-rgb),0)"/>
    </linearGradient></defs>`;
    if (hasDemo) {
      s += `<defs><pattern id="demoHatch${uid}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <line x1="0" y1="0" x2="0" y2="6" style="stroke:rgba(var(--accent-rgb),.30)" stroke-width="1.6"/>
      </pattern></defs>`;
    }
    for (let i = 0; i <= 2; i++) {
      const v = min + ((max - min) * i) / 2;
      const y = ty(v);
      s += `<line class="grid-line" x1="${padL}" y1="${y.toFixed(1)}" x2="${o.width - padR}" y2="${y.toFixed(1)}"/>`;
      s += `<text class="tick" x="${padL - 8}" y="${(y + 3).toFixed(1)}" text-anchor="end">${C.fmtNum(v)}</text>`;
    }
    /* 名次轴方向提示：名次数字越小越好，但轴上只有数字，不标方向就得靠猜。
       写在绘图区左上角内侧；往下让 16px 是为了躲开浮在左上角、高 12px 的图注
       （窄屏整张图按 viewBox 等比缩到 0.5，两个元素的实际像素间距只剩 4px 左右，别再往下压）。
       用 invert 判断而不是看单位字符串 —— 目标差距那几张图同样是「越小越好」。 */
    if (o.invert) {
      s += `<text class="tick is-axis-dir" x="${padL + 4}" y="${padT + 16}" text-anchor="start">↑ 更好</text>`;
    }
    if (hasDemo) {
      // 演示段：斜纹面积 + 虚线；真实段：正常面积 + 实线
      s += `<path class="area is-demo" d="${areaOf(0, split)}" style="fill:url(#demoHatch${uid})"/>`;
      s += `<path class="line is-demo" d="${path(0, split)}"/>`;
      s += `<line class="demo-sep" x1="${coords[split][0].toFixed(1)}" y1="${padT}" x2="${coords[split][0].toFixed(1)}" y2="${(padT + h).toFixed(1)}"/>`;
      if (split < coords.length - 1) {
        s += `<path class="area" d="${areaOf(split, coords.length - 1)}" style="fill:url(#${gid})"/>`;
        s += `<path class="line" d="${path(split, coords.length - 1)}"/>`;
      }
    } else {
      s += `<path class="area" d="${areaOf(0, coords.length - 1)}" style="fill:url(#${gid})"/>`;
      s += `<path class="line" d="${path(0, coords.length - 1)}"/>`;
    }
    coords.forEach((c, i) => {
      const p = pts[i];
      const tip = p.demo
        ? `演示数据（非真实）· ${C.fmtDate(p.t, true)} · 约 ${C.fmtNum(p.value)}${o.unit}`
        : `${C.fmtDate(p.t, true)} · ${C.fmtNum(p.value)}${o.unit}`;
      // 只有 1 个快照时，演示段占满图表，真实数据只剩右上角一个点 —— 必须让它足够醒目，
      // 否则假数据比真数据更抢眼。真实终点放大 + 加光环。
      const isRealLast = !p.demo && hasDemo && i === coords.length - 1;
      if (isRealLast) {
        s += `<circle class="dot-halo" cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="9"/>`;
      }
      s += `<circle class="dot${p.demo ? ' is-demo' : ''}${isRealLast ? ' is-real-last' : ''}" cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="${p.demo ? 2.2 : (isRealLast ? 5.2 : 3)}"><title>${tip}</title></circle>`;
    });
    /* 终点标注：曲线末端补一个实心点和数值 —— 图不用配图例也能看出"现在多少" */
    const realIdx = pts.map((p, i) => i).filter((i) => !pts[i].demo);
    const lastI = realIdx.length ? realIdx[realIdx.length - 1] : -1;
    if (lastI >= 0 && coords.length > 1 && !(hasDemo && lastI === split)) {
      const c = coords[lastI];
      const lx = Math.min(c[0], o.width - padR);
      const ly = Math.max(padT + 7, c[1] - 16);
      const anchor = lx > o.width - 56 ? 'end' : 'middle';
      s += `<circle class="dot is-last" cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="4.2"><title>最新 ${C.fmtNum(pts[lastI].value)}${o.unit}</title></circle>`;
      /* noEnd：终点数值交给卡片标题行用 HTML 显示 —— SVG 内的文字在窄容器里会被
         终点圆点和卡片边框挤住，html 那层完全可控 */
      if (!o.noEnd) {
        s += `<text class="label-strong is-endval" x="${(anchor === 'end' ? lx - 10 : lx).toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="${anchor}">${C.fmtNum(pts[lastI].value)}${o.unit}</text>`;
      }
    }
    if (hasDemo) {
      const c = coords[split];
      const nearRight = c[0] > o.width - 70;
      s += `<text class="tick" x="${(nearRight ? c[0] - 8 : c[0]).toFixed(1)}" y="${Math.max(padT + 8, c[1] - 9).toFixed(1)}" text-anchor="${nearRight ? 'end' : 'middle'}">真实起点</text>`;
    }
    s += `<text class="tick" x="${padL}" y="${o.height - 6}">${hasDemo ? '演示 · ' : ''}${C.fmtDate(pts[0].t)}</text>`;
    s += `<text class="tick" x="${o.width - padR}" y="${o.height - 6}" text-anchor="end">${C.fmtDate(pts[pts.length - 1].t)}</text>`;
    s += '</svg>';
    return s;
  }

  /* ------------------------------------------------------------ 累计占比曲线
     横轴走对数：成绩条数从 1 到 239，线性轴上「前 5 / 前 10 / 前 30」全挤在最左边一坨，
     点、刻度、竖线互相压在一起，读不出东西。对数轴上这几档各占一段，正好对应
     「越靠前越值钱」的直觉。纵轴固定 0–100%，并补一条「完全均匀」的基准：
     没有基准时，一条单调曲线说明不了任何事 —— 它只是在陈述"累计值会变大"。 */
  function cumulativeChart(cum, opts) {
    const o = Object.assign({ width: 620, height: 168 }, opts || {});
    if (!cum || cum.length < 2) return '<div class="empty">暂无数据</div>';
    /* 第 22 轮：padR 18 → 34。原来曲线最右点离 viewBox 只有 18px，
       前 100 条那档关键线一旦贴着右边，就会读成"线跑出框外"。 */
    const padL = 40, padR = 34, padT = 16, padB = 26;
    const w = o.width - padL - padR, h = o.height - padT - padB;
    const n = cum.length;
    const denom = Math.log10(Math.max(n, 2));
    const tx = (m) => padL + (Math.log10(Math.max(1, m)) / denom) * w;
    const ty = (v) => padT + (1 - Math.max(0, Math.min(100, v)) / 100) * h;
    const base = ty(0);
    const f1 = (v) => v.toFixed(1);
    const marks = [5, 10, 30, 50, 100].filter((m) => m <= n);
    let s = `<svg class="chart cum-chart" viewBox="0 0 ${o.width} ${o.height}" role="img" aria-label="积分集中度曲线：横轴为按积分排序的成绩条数（对数），纵轴为累计占比">`;
    // 面积渐变：顶端 accent 26%，落地透明 —— 只用一条线时下面那半张图是纯空白
    s += `<defs><linearGradient id="cumFill" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" style="stop-color:rgba(var(--accent-rgb),.17)"/>
      <stop offset="1" style="stop-color:rgba(var(--accent-rgb),0)"/>
    </linearGradient></defs>`;
    // 纵轴刻度：0 不标，避免和横轴文字撞在一条线上
    for (const v of [25, 50, 75, 100]) {
      s += `<line class="grid-line" x1="${padL}" y1="${f1(ty(v))}" x2="${o.width - padR}" y2="${f1(ty(v))}"/>`;
      s += `<text class="tick" x="${padL - 6}" y="${f1(ty(v) + 3)}" text-anchor="end">${v}%</text>`;
    }
    // 均匀基准：若每条成绩贡献相同，前 m 条占比 = m/n。横轴是条数取对数，
    // 故基准呈指数曲线而非直线；采样必须按 log 均匀（m=n^(k/24)），线性采样会把左段弦化。
    let refd = '';
    for (let k = 0; k <= 24; k++) {
      const m = Math.pow(n, k / 24);
      refd += (k ? 'L' : 'M') + f1(tx(m)) + ',' + f1(ty((m / n) * 100));
    }
    s += `<path class="cum-ref" d="${refd}"/>`;
    /* 基准线不再配文字：它和曲线在中段几乎并行，标签放哪儿都像糊在线上，
       改由面板右上角一行 hint 解释。 */
    // 真实曲线 + 面积。面积右侧不在最后一点垂直落地 —— 那条竖边会在卡片里切出一个
    // 直角三角，看着像漏画的斜纹；把落地线推到 viewBox 右侧之外，斜线收尾更自然。
    const line = cum.map((c, i) => `${i ? 'L' : 'M'}${f1(tx(i + 1))},${f1(ty(c.share))}`).join('');
    /* 第 22 轮：面积收尾不再推到 viewBox 之外。
       原来落在 w+10 处，SVG 一裁就变成贴着右边的一道竖直色带，
       看起来像曲线溢出图框。改成从最后一点垂直落回基线。 */
    const edgeX = o.width - padR;
    const lastY = ty(cum[n - 1].share);
    s += `<path class="cum-area" d="${line}L${f1(edgeX)},${f1(lastY)}L${f1(edgeX)},${f1(base)}L${f1(padL)},${f1(base)}Z"/>`;
    s += `<path class="line" d="${line}"/>`;
    // 关键档位：一条淡竖虚线 + 曲线上一个发光点，数值留白给下面那四块
    // 第 22 轮：最右一档若压到右边界，竖线与曲线末端会叠成一根粗线，
    // 标记位置 clamp 到 plot 内，横轴文字随之翻到内侧对齐。
    const plotR = o.width - padR;
    for (const m of marks) {
      const c = cum[m - 1];
      const px = Math.min(tx(m), plotR), py = ty(c.share);
      const big = m === 10 || m === 100;
      s += `<line class="${big ? 'cum-mark is-strong' : 'cum-mark'}" x1="${f1(px)}" y1="${f1(py)}" x2="${f1(px)}" y2="${f1(base)}"/>`;
      s += `<circle class="cum-dot${big ? ' is-strong' : ''}" cx="${f1(px)}" cy="${f1(py)}" r="${big ? 4 : 3}"><title>前 ${m} 条成绩占 ${c.share.toFixed(1)}%</title></circle>`;
      const flip = px > plotR - 20;
      s += `<text class="tick" x="${f1(flip ? px + 5 : px)}" y="${o.height - 8}" text-anchor="${flip ? 'end' : 'middle'}">前${m}</text>`;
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

  root.EVXL_CHARTS = { esc, radar, areaBars, rankLadder, lineChart, demoSeries, cumulativeChart, sparkline, smoothClosedPath };
})(typeof window !== 'undefined' ? window : globalThis);
