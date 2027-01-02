/* EVXL 个人数据台 · 分享图导出（纯 Canvas 2D，无第三方依赖）
 * Marathon 黑青灰：电青英雄牌 + 纸灰指标卡 + 能力雷达，和站内视觉同一套语言。
 * 切角描边统一由 strokeCut 闭合描边完成：直边与斜切边同线宽、闭合连续（与站内切角描边逻辑一致）。
 */
(function (root) {
  'use strict';

  const W = 1200, H = 675;
  const PW = 1080, PH = 1920;
  const FONT = '"Noto Sans SC","Microsoft YaHei UI","Microsoft YaHei","Segoe UI",system-ui,sans-serif';
  const DISPLAY = '"Anton","Noto Sans SC","Microsoft YaHei UI",sans-serif';
  const MONO = '"Space Mono","Cascadia Mono","Consolas","Microsoft YaHei UI",ui-monospace,monospace';

  const C = {
    bg: '#060A0D',
    panel: '#0D1518',
    panel2: '#161F23',
    line: '#223036',
    line2: '#31434A',
    ink: '#050708',
    ice: '#E7F0F1',
    ice2: '#C9D8DB',
    mute: '#93A7AE',
    dim: '#768B92',
    cyan: '#24E6F0',
    cyanInk: '#032529',
    paper: '#E7F0F1',
    other: '#FF8A5C'
  };
  /* 单一色相阶梯：点击→追踪→转火→移动 */
  const ACTION_COLOR = { clicking: C.cyan, tracking: C.ice, switching: C.ice2, movement: C.dim };

  const f = (v, d) => (v == null || !isFinite(v) ? '—' : Number(v).toLocaleString('en-US', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }));
  const pubDate = (v) => String(v || '').replace(/^(\d{4})(\d{2})(\d{2})T[\s\S]*$/, '$1.$2.$3');
  const fNum = (v) => {
    if (v == null || !isFinite(v)) return '—';
    const a = Math.abs(v);
    if (a >= 100) return Math.round(v).toLocaleString('en-US');
    if (a >= 10) return v.toFixed(1);
    if (a >= 1) return v.toFixed(2);
    return v.toPrecision(3);
  };
  const fPct = (v) => {
    if (v == null || !isFinite(v)) return '—';
    const d = v < 0.1 ? 3 : v < 1 ? 2 : v < 10 ? 1 : 0;
    return v.toFixed(d) + '%';
  };

  /* ---------------- 通用绘制工具 ---------------- */
  function cutPath(ctx, x, y, w, h, c) {
    const k = Math.max(0, Math.min(c || 0, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + k, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + h - k);
    ctx.lineTo(x + w - k, y + h);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x, y + k);
    ctx.closePath();
  }
  function fillCut(ctx, x, y, w, h, c, fill) {
    cutPath(ctx, x, y, w, h, c);
    ctx.fillStyle = fill;
    ctx.fill();
  }
  function strokeCut(ctx, x, y, w, h, c, stroke, lw) {
    cutPath(ctx, x, y, w, h, c);
    ctx.save();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw || 1;
    ctx.lineJoin = 'miter';
    ctx.lineCap = 'butt';
    ctx.stroke();
    ctx.restore();
  }
  /* 样板牌：黑色硬阴影 + 闭合切角描边（含斜边）+ 切角面 */
  function plate(ctx, x, y, w, h, cut, fill, opts) {
    const o = opts || {};
    const shadow = o.shadow == null ? 6 : o.shadow;
    if (shadow) fillCut(ctx, x + shadow, y + shadow, w, h, cut, o.shadowColor || 'rgba(0,0,0,.55)');
    fillCut(ctx, x, y, w, h, cut, fill);
    if (o.stroke) strokeCut(ctx, x, y, w, h, cut, o.stroke, o.lw || 1.5);
    return { x, y, w, h, cut };
  }
  function fitText(ctx, text, x, y, maxW, font, basePx, minPx, weight, color) {
    let px = basePx;
    const w = weight || 700;
    ctx.textAlign = 'left';
    ctx.font = `${w} ${px}px ${font}`;
    while (px > minPx && ctx.measureText(String(text)).width > maxW) {
      px -= 0.5;
      ctx.font = `${w} ${px}px ${font}`;
    }
    if (color) ctx.fillStyle = color;
    ctx.fillText(String(text), x, y);
    return px;
  }
  function text(ctx, str, x, y, font, px, weight, color, align) {
    ctx.font = `${weight || 400} ${px}px ${font}`;
    ctx.fillStyle = color;
    ctx.textAlign = align || 'left';
    ctx.fillText(String(str == null ? '' : str), x, y);
    ctx.textAlign = 'left';
  }
  function segBar(ctx, x, y, w, h, on, total, onColor, offColor) {
    const n = total || 9;
    const gap = 4;
    const sw = (w - gap * (n - 1)) / n;
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = i < on ? onColor : offColor;
      ctx.fillRect(Math.round(x + i * (sw + gap)), Math.round(y), Math.ceil(sw), h);
    }
  }
  /* 外框：切角描边（闭合）+ 左上 / 右下斜切边用青色强调 —— 与站内切角斜线同一套逻辑 */
  function cornerFrame(ctx, w, h, inset, cut) {
    strokeCut(ctx, inset, inset, w - inset * 2, h - inset * 2, cut, 'rgba(49,67,74,.62)', 1.5);
    ctx.save();
    ctx.strokeStyle = C.cyan;
    ctx.lineWidth = 3;
    ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.moveTo(inset, inset + cut); ctx.lineTo(inset + cut, inset); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(w - inset, h - inset - cut); ctx.lineTo(w - inset - cut, h - inset); ctx.stroke();
    ctx.restore();
  }
  function drawBackground(ctx, w, h, opts) {
    const o = opts || {};
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, w, h);
    // 右上角低对比青晕，给纯黑底一点纵深
    const g = ctx.createRadialGradient(w * 0.78, 0, 0, w * 0.78, 0, w * 0.55);
    g.addColorStop(0, 'rgba(36,230,240,.075)');
    g.addColorStop(0.45, 'rgba(22,31,35,.26)');
    g.addColorStop(1, 'rgba(6,10,13,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // 细网格：低对比度，不抢主体
    ctx.save();
    ctx.strokeStyle = 'rgba(36,230,240,.045)';
    ctx.lineWidth = 1;
    const step = 48;
    for (let x = step; x < w; x += step) {
      ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, h); ctx.stroke();
    }
    for (let y = step; y < h; y += step) {
      ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); ctx.stroke();
    }
    ctx.restore();
    // 顶部电青条
    ctx.fillStyle = C.cyan;
    ctx.fillRect(0, 0, w, o.barH || 4);
    if (o.frame !== false) cornerFrame(ctx, w, h, o.inset || 14, o.cut || 22);
  }
  function divider(ctx, x, y, w) {
    ctx.fillStyle = C.cyan;
    ctx.fillRect(x, y - 1, 54, 2);
    ctx.fillStyle = C.line;
    ctx.fillRect(x + 54, y - 0.5, Math.max(0, w - 54), 1);
  }
  function drawRadar(ctx, axes, cx, cy, R, labelDist, opts) {
    const o = opts || {};
    const n = axes.length;
    if (!n) return;
    const ang = (i) => -Math.PI / 2 + (2 * Math.PI * i) / n;
    const pt = (i, r) => [cx + r * Math.cos(ang(i)), cy + r * Math.sin(ang(i))];

    // 外圈罗盘刻度（细，不抢雷达主体）
    ctx.save();
    for (let i = 0; i < 48; i++) {
      const a = -Math.PI / 2 + (2 * Math.PI * i) / 48;
      const major = i % 4 === 0;
      const r1 = R + 5;
      const r2 = r1 + (major ? 7 : 3);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      ctx.strokeStyle = major ? 'rgba(36,230,240,.5)' : 'rgba(147,167,174,.28)';
      ctx.lineWidth = major ? 1.4 : 1;
      ctx.stroke();
    }
    // 中心十字准星
    ctx.strokeStyle = 'rgba(147,167,174,.32)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - 6, cy); ctx.lineTo(cx + 6, cy);
    ctx.moveTo(cx, cy - 6); ctx.lineTo(cx, cy + 6);
    ctx.stroke();
    ctx.restore();

    // 环
    [0.25, 0.5, 0.75, 1].forEach((rr) => {
      ctx.beginPath();
      for (let i = 0; i <= n; i++) {
        const p = pt(i % n, R * rr);
        if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
      }
      ctx.closePath();
      ctx.strokeStyle = rr === 1 ? 'rgba(201,216,219,.24)' : 'rgba(201,216,219,.12)';
      ctx.lineWidth = rr === 1 ? 1.4 : 1;
      ctx.stroke();
      if (rr === 1) { ctx.fillStyle = 'rgba(22,31,35,.55)'; ctx.fill(); }
    });
    // 辐条
    for (let i = 0; i < n; i++) {
      const p = pt(i, R);
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(p[0], p[1]);
      ctx.strokeStyle = 'rgba(201,216,219,.10)'; ctx.lineWidth = 1; ctx.stroke();
    }
    // 形状：电青描边 + 薄填充
    const shape = axes.map((a, i) => pt(i, R * Math.max(0.06, Math.min(1, a.score || 0))));
    ctx.beginPath();
    shape.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.closePath();
    ctx.fillStyle = 'rgba(36,230,240,.14)';
    ctx.fill();
    ctx.strokeStyle = C.cyan;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'miter';
    ctx.stroke();

    // 顶点 + 标签
    const labelPx = o.labelPx || 14;
    const subPx = o.subPx || 12;
    const maxLabelW = o.maxLabelW || 110;
    axes.forEach((a, i) => {
      const p = shape[i];
      const col = ACTION_COLOR[a.action] || C.cyan;
      ctx.beginPath(); ctx.arc(p[0], p[1], 7, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(36,230,240,.16)'; ctx.fill();
      ctx.beginPath(); ctx.arc(p[0], p[1], 4, 0, Math.PI * 2);
      ctx.fillStyle = C.ink; ctx.fill();
      ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.stroke();

      const [lx, ly] = pt(i, R + labelDist);
      const cos = Math.cos(ang(i));
      const sin = Math.sin(ang(i));
      let align = Math.abs(cos) < 0.28 ? 'center' : cos > 0 ? 'left' : 'right';
      const short = a.cn || String(a.name || '').replace(/ (clicking|tracking|switching)$/i, '');
      const sub = a.played === false ? '未涉及' : 'Top ' + fPct(a.topPercent);
      ctx.textAlign = align;
      ctx.font = `700 ${labelPx}px ${FONT}`;
      // 防止左右标签越出面板
      let tx = lx;
      if (o.bounds) {
        const half = Math.min(maxLabelW, ctx.measureText(short).width) / 2;
        tx = Math.max(o.bounds.x + half + 8, Math.min(o.bounds.x + o.bounds.w - half - 8, tx));
      }
      ctx.fillStyle = C.ice;
      let px = labelPx;
      ctx.font = `700 ${px}px ${FONT}`;
      while (px > 11 && ctx.measureText(short).width > maxLabelW) {
        px -= 0.5; ctx.font = `700 ${px}px ${FONT}`;
      }
      const yOff = sin < -0.3 ? -labelPx * 0.55 : sin > 0.55 ? labelPx * 0.95 : 0;
      ctx.fillText(short, tx, ly + yOff);
      ctx.font = `400 ${subPx}px ${MONO}`;
      ctx.fillStyle = C.mute;
      ctx.fillText(sub, tx, ly + yOff + subPx + 4);
      ctx.textAlign = 'left';
    });
  }
  function legend(ctx, x, y, px) {
    const items = [['clicking', '点击'], ['tracking', '追踪'], ['switching', '转火'], ['movement', '移动']];
    let lx = x;
    items.forEach(([k, label]) => {
      fillCut(ctx, lx, y - 9, 7, 7, 2, ACTION_COLOR[k]);
      text(ctx, label, lx + 13, y, FONT, px || 12, 400, C.mute);
      lx += (px || 12) * 4.4 + 18;
    });
  }
  /* 电青主牌：左侧峰值数值，右侧右对齐 GLOBAL RANK 信息块，底部九格能量轨 */
  function heroPlate(ctx, c, x, y, w, h, cut, scale) {
    const k = scale || 1;
    plate(ctx, x, y, w, h, cut, C.cyan, { stroke: C.ink, lw: 3 * k, shadow: 6 * k });
    strokeCut(ctx, x + 9 * k, y + 9 * k, w - 18 * k, h - 18 * k, Math.max(4, cut - 7 * k), 'rgba(5,7,8,.20)', 1.2 * k);
    if (!c) return;
    // 顶标签
    const tag = '01 // ' + (c.cn || '峰值实力') + ' / PEAK RATING';
    ctx.font = `700 ${12 * k}px ${MONO}`;
    const tagW = ctx.measureText(tag).width + 20 * k;
    fillCut(ctx, x + 16 * k, y + 14 * k, tagW, 26 * k, 5 * k, C.ink);
    text(ctx, tag, x + 26 * k, y + 31.5 * k, MONO, 12 * k, 700, C.cyan);
    // 右块分隔线
    ctx.fillStyle = 'rgba(5,7,8,.16)';
    ctx.fillRect(x + w - 250 * k, y + 42 * k, Math.max(1, 1 * k), Math.max(0, h - 98 * k));
    // 主数字
    const val = fNum(c.value);
    fitText(ctx, val, x + 20 * k, y + h - 56 * k, w - 300 * k, DISPLAY, 104 * k, 50 * k, 400, C.ink);
    // 右侧名次块（右对齐贴齐卡片右内边距）
    const rx = x + w - 22 * k;
    text(ctx, 'GLOBAL RANK // 全球名次', rx, y + 48 * k, MONO, 11 * k, 700, 'rgba(5,7,8,.62)', 'right');
    text(ctx, '#' + f(c.rank), rx, y + 96 * k, DISPLAY, 42 * k, 400, C.ink, 'right');
    text(ctx, '/ ' + f(c.population) + ' 人', rx, y + 118 * k, MONO, 12 * k, 400, 'rgba(5,7,8,.72)', 'right');
    const topStr = 'TOP ' + fPct(c.topPercent);
    ctx.font = `700 ${13 * k}px ${MONO}`;
    const tw = ctx.measureText(topStr).width + 18 * k;
    fillCut(ctx, rx - tw, y + 128 * k, tw, 24 * k, 4 * k, C.ink);
    text(ctx, topStr, rx - tw / 2, y + 144 * k, MONO, 13 * k, 700, C.cyan, 'center');
    // 九格能量轨 + slogan
    const on = Math.round(Math.max(0.1, Math.min(1, c.progress == null ? 0.5 : c.progress)) * 9);
    segBar(ctx, x + 22 * k, y + h - 36 * k, w - 44 * k, 7 * k, on, 9, C.ink, 'rgba(5,7,8,.2)');
    text(ctx, 'KEEP THE EDGE // AIM HIGHER', x + 22 * k, y + h - 14 * k, MONO, 11 * k, 700, 'rgba(5,7,8,.78)');
  }
  function paperCard(ctx, c, idx, x, y, w, h, cut, scale) {
    const k = scale || 1;
    plate(ctx, x, y, w, h, cut, C.paper, { stroke: C.ink, lw: 2.2 * k, shadow: 5 * k });
    if (!c) return;
    // 序号黑标
    fillCut(ctx, x + 12 * k, y + 12 * k, 30 * k, 22 * k, 4 * k, C.ink);
    text(ctx, String(idx).padStart(2, '0'), x + 27 * k, y + 28 * k, MONO, 12 * k, 700, C.cyan, 'center');
    text(ctx, c.cn || '', x + 50 * k, y + 28 * k, FONT, 13.5 * k, 900, C.ink);
    text(ctx, 'PTS', x + w - 14 * k, y + 28 * k, MONO, 11 * k, 700, 'rgba(5,7,8,.52)', 'right');
    // 数值（含 % 时整体量宽，避免撑出卡片）
    const val = fNum(c.value);
    const isPct = c.cn === '全面性';
    const suffix = isPct ? '%' : '';
    const base = 46 * k, minPx = 24 * k;
    let vpx = base;
    ctx.font = `400 ${vpx}px ${DISPLAY}`;
    while (vpx > minPx && ctx.measureText(val + suffix).width > w - 30 * k) {
      vpx -= 1; ctx.font = `400 ${vpx}px ${DISPLAY}`;
    }
    ctx.fillStyle = C.ink;
    ctx.textAlign = 'left';
    const vx = x + 14 * k, vy = y + 84 * k;
    ctx.fillText(val, vx, vy);
    const vw = ctx.measureText(val).width;
    if (isPct) text(ctx, '%', vx + vw + 2 * k, vy, DISPLAY, 25 * k, 400, C.ink);
    // 名次行
    const line = '#' + f(c.rank) + ' · Top ' + fPct(c.topPercent);
    fitText(ctx, line, x + 14 * k, y + 108 * k, w - 28 * k, MONO, 12 * k, 10, 700, 'rgba(5,7,8,.78)');
    // 九格能量轨
    const p = c.progress == null ? 0.5 : Math.max(0.05, Math.min(1, c.progress));
    segBar(ctx, x + 14 * k, y + h - 24 * k, w - 28 * k, 6 * k, Math.max(1, Math.round(p * 9)), 9, C.ink, 'rgba(5,7,8,.16)');
  }
  function playerMeta(p) {
    return [
      p.playerId ? 'STEAMID ' + p.playerId : null,
      p.scenarios != null ? p.scenarios + ' 场景' : null,
      p.publication ? pubDate(p.publication) : null
    ].filter(Boolean).join('  ·  ');
  }

  /* ============================================================
   * 横版 1200×675
   * ========================================================== */
  function render(data) {
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    const p = data.player || {};
    const cards = data.cards || [];
    const axes = data.radarAxes || [];
    drawBackground(ctx, W, H, { inset: 14, cut: 22, barH: 4 });

    // 头部
    fillCut(ctx, 36, 28, 11, 11, 3, C.cyan);
    text(ctx, 'EVXL // PLAYER CARD', 54, 39, MONO, 13, 700, C.cyan);
    text(ctx, "KOVAAK'S RATING BOARD · SEASON 06", W - 36, 39, MONO, 12, 400, C.mute, 'right');
    const namePx = fitText(ctx, String(p.name || 'PLAYER'), 36, 96, 560, FONT, 46, 28, 900, C.ice);
    ctx.font = `900 ${namePx}px ${FONT}`;
    const nameW = ctx.measureText(String(p.name || 'PLAYER')).width;
    if (p.country) {
      const bx = 36 + nameW + 14;
      fillCut(ctx, bx, 68, 42, 26, 5, C.panel2);
      strokeCut(ctx, bx, 68, 42, 26, 5, 'rgba(36,230,240,.45)', 1);
      text(ctx, String(p.country), bx + 21, 86, MONO, 12, 700, C.cyan, 'center');
    }
    text(ctx, playerMeta(p), 36, 124, MONO, 12, 400, C.mute);
    divider(ctx, 36, 138, W - 72);

    // 左侧：电青主牌
    const c0 = cards[0];
    heroPlate(ctx, c0, 36, 154, 560, 230, 20, 1);

    // 左下载：三张纸灰指标卡
    const mCards = cards.slice(1, 4);
    const mg = 12;
    const mw = (560 - mg * 2) / 3;
    mCards.forEach((c, i) => paperCard(ctx, c, i + 2, 36 + i * (mw + mg), 402, mw, 146, 12, 0.92));

    // 右侧：雷达面板
    const px = 612, py = 154, pw = 552, ph = 394;
    plate(ctx, px, py, pw, ph, 16, C.panel2, { stroke: C.line2, lw: 1.6, shadow: 6 });
    text(ctx, 'ABILITY RADAR // 领域雷达', px + 18, py + 30, MONO, 12, 700, C.cyan);
    text(ctx, '0 — 1', px + pw - 18, py + 30, MONO, 12, 400, C.mute, 'right');
    ctx.fillStyle = C.line; ctx.fillRect(px + 18, py + 42, pw - 36, 1);
    if (axes.length) {
      drawRadar(ctx, axes, px + pw / 2, py + 198, 92, 42, {
        labelPx: 14, subPx: 12, maxLabelW: 120,
        bounds: { x: px + 10, y: py + 46, w: pw - 20 }
      });
    }
    legend(ctx, px + 24, py + ph - 18, 12);

    // 总结句
    if (data.summary) {
      text(ctx, 'SUMMARY //', 36, 582, MONO, 12, 700, C.cyan);
      fitText(ctx, data.summary, 136, 582, 860, FONT, 13, 10, 500, C.ice2);
    }

    // 底部
    ctx.fillStyle = C.line;
    ctx.fillRect(36, 604, W - 72, 1);
    text(ctx, "数据来源 · evxl.app  ·  KovaaK's 全球排行榜", 36, 632, MONO, 12, 400, C.mute);
    text(ctx, 'kiryugit.github.io/aim-stats', W / 2, 632, MONO, 11, 400, C.dim, 'center');
    text(ctx, data.stamp || new Date().toISOString().slice(0, 10), W - 36, 632, MONO, 12, 400, C.mute, 'right');
    return canvas;
  }

  /* ============================================================
   * 竖版 1080×1920
   * ========================================================== */
  function renderPortrait(data) {
    const canvas = document.createElement('canvas');
    canvas.width = PW; canvas.height = PH;
    const ctx = canvas.getContext('2d');
    const p = data.player || {};
    const cards = data.cards || [];
    const axes = data.radarAxes || [];
    const plan = (data.plan || []).slice(0, 5);
    const M = 56;
    drawBackground(ctx, PW, PH, { inset: 16, cut: 26, barH: 5 });

    // 头部
    fillCut(ctx, M, 48, 12, 12, 4, C.cyan);
    text(ctx, 'EVXL // PLAYER CARD', M + 22, 60, MONO, 20, 700, C.cyan);
    text(ctx, "KOVAAK'S RATING BOARD", PW - M, 60, MONO, 18, 400, C.mute, 'right');
    const namePx = fitText(ctx, String(p.name || 'PLAYER'), M, 164, PW - M * 2 - 96, FONT, 84, 44, 900, C.ice);
    ctx.font = `900 ${namePx}px ${FONT}`;
    const nameW = ctx.measureText(String(p.name || 'PLAYER')).width;
    if (p.country) {
      const bx = M + nameW + 18;
      fillCut(ctx, bx, 130, 52, 30, 6, C.panel2);
      strokeCut(ctx, bx, 130, 52, 30, 6, 'rgba(36,230,240,.45)', 1.2);
      text(ctx, String(p.country), bx + 26, 152, MONO, 15, 700, C.cyan, 'center');
    }
    text(ctx, playerMeta(p), M, 216, MONO, 20, 400, C.mute);
    divider(ctx, M, 242, PW - M * 2);

    // 电青主牌
    const c0 = cards[0];
    heroPlate(ctx, c0, M, 266, PW - M * 2, 310, 26, 1.24);

    // 三张纸灰指标卡
    const mCards = cards.slice(1, 4);
    const mg = 20;
    const mw = (PW - M * 2 - mg * 2) / 3;
    mCards.forEach((c, i) => paperCard(ctx, c, i + 2, M + i * (mw + mg), 602, mw, 196, 16, 1.16));

    // 雷达面板
    const px = M, py = 822, pw = PW - M * 2, ph = 600;
    plate(ctx, px, py, pw, ph, 22, C.panel2, { stroke: C.line2, lw: 2, shadow: 8 });
    text(ctx, 'ABILITY RADAR // 领域雷达', px + 28, py + 44, MONO, 20, 700, C.cyan);
    text(ctx, '0 — 1', px + pw - 28, py + 44, MONO, 18, 400, C.mute, 'right');
    ctx.fillStyle = C.line; ctx.fillRect(px + 28, py + 62, pw - 56, 1);
    if (axes.length) {
      drawRadar(ctx, axes, px + pw / 2, py + 304, 136, 58, {
        labelPx: 24, subPx: 18, maxLabelW: 190,
        bounds: { x: px + 16, y: py + 70, w: pw - 32 }
      });
    }
    legend(ctx, px + 34, py + ph - 24, 20);

    // 今日训练清单（纸灰牌）
    const tx = M, ty = 1448, tw = PW - M * 2, th = 354;
    plate(ctx, tx, ty, tw, th, 20, C.paper, { stroke: C.ink, lw: 2.5, shadow: 7 });
    text(ctx, "TODAY'S PLAN // 今日训练清单", tx + 26, ty + 48, MONO, 20, 700, C.ink);
    text(ctx, plan.length ? plan.length + ' 项' : '', tx + tw - 26, ty + 48, MONO, 18, 700, 'rgba(5,7,8,.6)', 'right');
    ctx.fillStyle = 'rgba(5,7,8,.18)'; ctx.fillRect(tx + 26, ty + 64, tw - 52, 2);
    if (!plan.length) {
      text(ctx, '今日暂无训练清单', tx + 26, ty + 130, FONT, 24, 500, 'rgba(5,7,8,.55)');
    } else {
      const rowH = 54;
      plan.forEach((it, i) => {
        const ry = ty + 82 + i * rowH;
        // 勾选框（切角描边）
        cutPath(ctx, tx + 26, ry - 18, 24, 24, 4);
        ctx.strokeStyle = 'rgba(5,7,8,.5)'; ctx.lineWidth = 2; ctx.stroke();
        // 序号
        text(ctx, String(i + 1).padStart(2, '0'), tx + 62, ry + 1, MONO, 16, 700, 'rgba(5,7,8,.62)');
        // 名称
        const rightW = it.score != null && it.target != null ? 250 : 170;
        fitText(ctx, it.name || '', tx + 100, ry + 2, tw - 100 - rightW - 40, FONT, 21, 13, 700, C.ink);
        if (it.score != null && it.target != null) {
          text(ctx, fNum(it.score) + ' → ' + fNum(it.target), tx + tw - 26, ry + 1, MONO, 17, 700, C.ink, 'right');
        } else {
          text(ctx, it.reason || '', tx + tw - 26, ry + 1, FONT, 16, 400, 'rgba(5,7,8,.58)', 'right');
        }
        if (i < plan.length - 1) {
          ctx.fillStyle = 'rgba(5,7,8,.12)';
          ctx.fillRect(tx + 26, ry + rowH - 16, tw - 52, 1);
        }
      });
    }

    // 底部（留出外框切角距离）
    ctx.fillStyle = C.line; ctx.fillRect(M, 1828, PW - M * 2, 1);
    text(ctx, "数据 · evxl.app  ·  KovaaK's 全球排行榜", M, 1866, MONO, 17, 400, C.mute);
    if (data.stamp) text(ctx, data.stamp, PW - M, 1866, MONO, 17, 400, C.mute, 'right');
    text(ctx, data.site || 'kiryugit.github.io/aim-stats', M, 1890, MONO, 14, 400, C.dim);
    return canvas;
  }

  /* ============================================================
   * 维度对比卡 1200×675（七项能力双人雷达）
   * 复用站内玩家对比口径：EVXL 全站七项能力 Top%，对数刻度，
   * 青实线实心点 = 我，暖橙虚线空心点 = 对方。
   * ========================================================== */
  function shortName(name, max) {
    const s = String(name || '—').trim() || '—';
    const lim = max || 18;
    const arr = Array.from(s);
    return arr.length > lim ? arr.slice(0, Math.max(1, lim - 1)).join('') + '…' : s;
  }
  function topTxt(v, played) {
    return played === false || v == null || !isFinite(v) ? '—' : fPct(v);
  }
  function deltaTxt(v) {
    if (v == null || !isFinite(v)) return '';
    const d = Math.abs(Number(v));
    return d < 0.01 ? d.toFixed(3) : d < 1 ? d.toFixed(2) : d < 10 ? d.toFixed(1) : d.toFixed(0);
  }
  function drawCompareTitle(ctx, x, y, maxW, meName, otherName) {
    const me = shortName(meName || '我', 20);
    const other = shortName(otherName || '对方', 20);
    let px = 42;
    let w1 = 0, w2 = 0, ws = 0;
    for (; px > 22; px -= 1) {
      ctx.font = `900 ${px}px ${FONT}`;
      w1 = ctx.measureText(me).width;
      w2 = ctx.measureText(other).width;
      ctx.font = `700 ${Math.max(12, Math.round(px * 0.34))}px ${MONO}`;
      ws = ctx.measureText('VS').width + 28;
      if (w1 + ws + w2 <= maxW) break;
    }
    let cx = x;
    ctx.textAlign = 'left';
    ctx.font = `900 ${px}px ${FONT}`;
    ctx.fillStyle = C.cyan;
    ctx.fillText(me, cx, y);
    cx += w1 + 14;
    ctx.font = `700 ${Math.max(12, Math.round(px * 0.34))}px ${MONO}`;
    ctx.fillStyle = C.mute;
    ctx.fillText('VS', cx, y - 4);
    cx += ctx.measureText('VS').width + 14;
    ctx.font = `900 ${px}px ${FONT}`;
    ctx.fillStyle = C.other;
    ctx.fillText(other, cx, y);
    ctx.textAlign = 'left';
  }
  function drawCompareSummary(ctx, x, y, sm, maxW) {
    const s = sm || {};
    const segs = [
      ['我领先', s.mineLead || 0, C.cyan],
      ['对方领先', s.otherLead || 0, C.other],
      ['持平', s.tie || 0, C.ice2],
      ['未涉及', s.missing || 0, C.dim]
    ];
    let px = 13;
    const gap = 18;
    const layout = () => {
      ctx.font = `700 ${px}px ${FONT}`;
      const parts = segs.map(([label, n, color]) => ({ label: label + ' ', n: String(n), color, lw: ctx.measureText(label + ' ').width, nw: ctx.measureText(String(n)).width }));
      return { parts, total: parts.reduce((a, p) => a + p.lw + p.nw, 0) + gap * (parts.length - 1) };
    };
    let lay = layout();
    while (px > 10 && lay.total > maxW) { px -= 0.5; lay = layout(); }
    let cx = x;
    lay.parts.forEach((p) => {
      ctx.font = `700 ${px}px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.fillStyle = C.mute;
      ctx.fillText(p.label, cx, y);
      ctx.fillStyle = p.color;
      ctx.fillText(p.n, cx + p.lw, y);
      cx += p.lw + p.nw + gap;
    });
    ctx.textAlign = 'left';
  }
  function drawCompareRadar(ctx, axes, cx, cy, R, o) {
    const opt = o || {};
    const n = axes.length;
    if (!n) return;
    const ang = (i) => -Math.PI / 2 + (2 * Math.PI * i) / n;
    const pt = (i, r) => [cx + r * Math.cos(ang(i)), cy + r * Math.sin(ang(i))];
    const ringPath = (rr) => {
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const p = pt(i, R * rr);
        if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
      }
      ctx.closePath();
    };
    // 外圈底盘轻填充
    ringPath(1);
    ctx.fillStyle = 'rgba(22,31,35,.5)';
    ctx.fill();
    // 外圈罗盘刻度（细，保持仪表感）
    ctx.save();
    for (let i = 0; i < 42; i++) {
      const a = -Math.PI / 2 + (2 * Math.PI * i) / 42;
      const major = i % 6 === 0;
      const r1 = R + 5;
      const r2 = r1 + (major ? 7 : 3);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      ctx.strokeStyle = major ? 'rgba(36,230,240,.48)' : 'rgba(147,167,174,.28)';
      ctx.lineWidth = major ? 1.4 : 1;
      ctx.stroke();
    }
    ctx.restore();
    // 同心环
    [1, 2 / 3, 1 / 3].forEach((rr, idx) => {
      ringPath(rr);
      ctx.strokeStyle = idx === 0 ? 'rgba(201,216,219,.30)' : 'rgba(201,216,219,.15)';
      ctx.lineWidth = idx === 0 ? 1.5 : 1.1;
      ctx.stroke();
    });
    // 辐条
    for (let i = 0; i < n; i++) {
      const p = pt(i, R);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(p[0], p[1]);
      ctx.strokeStyle = 'rgba(201,216,219,.13)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    // 刻度（外→内：0.1% / 1% / 10%）
    [[1, '0.1%'], [2 / 3, '1%'], [1 / 3, '10%']].forEach(([rr, label]) => {
      text(ctx, label, cx + 8, cy - R * rr + 4, MONO, 12, 400, C.dim);
    });
    // 双人多边形
    const drawPoly = (side, color, fill, dash, lw) => {
      const has = axes.some((a) => a[side] && a[side].played);
      if (!has) return;
      ctx.save();
      ctx.beginPath();
      axes.forEach((a, i) => {
        const v = a[side];
        const rr = v && v.played ? Math.max(0, Math.min(1, v.r || 0)) : 0;
        const p = pt(i, R * rr);
        if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
      });
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = lw || 2.2;
      ctx.lineJoin = 'miter';
      ctx.lineCap = 'butt';
      if (dash) ctx.setLineDash(dash);
      ctx.stroke();
      ctx.restore();
    };
    drawPoly('other', C.other, 'rgba(255,138,92,.14)', [8, 5], 2.2);
    drawPoly('mine', C.cyan, 'rgba(36,230,240,.14)', null, 2.4);
    // 顶点：对方空心，我在上实心
    axes.forEach((a, i) => {
      const v = a.other;
      if (!v || !v.played) return;
      const p = pt(i, R * Math.max(0, Math.min(1, v.r || 0)));
      ctx.beginPath();
      ctx.arc(p[0], p[1], 4.6, 0, Math.PI * 2);
      ctx.fillStyle = C.ink;
      ctx.fill();
      ctx.strokeStyle = C.other;
      ctx.lineWidth = 2.1;
      ctx.stroke();
    });
    axes.forEach((a, i) => {
      const v = a.mine;
      if (!v || !v.played) return;
      const p = pt(i, R * Math.max(0, Math.min(1, v.r || 0)));
      ctx.beginPath();
      ctx.arc(p[0], p[1], 4.4, 0, Math.PI * 2);
      ctx.fillStyle = C.cyan;
      ctx.fill();
    });
    // 轴标签
    const labelPx = opt.labelPx || 15;
    const labelDist = opt.labelDist || 42;
    axes.forEach((a, i) => {
      const [lx, ly] = pt(i, R + labelDist);
      const cos = Math.cos(ang(i));
      const sin = Math.sin(ang(i));
      const align = Math.abs(cos) < 0.28 ? 'center' : cos > 0 ? 'left' : 'right';
      const label = a.cn || '';
      ctx.font = `700 ${labelPx}px ${FONT}`;
      const w = ctx.measureText(label).width;
      let tx = lx;
      if (opt.bounds) {
        const left = opt.bounds.x + (align === 'right' ? w : align === 'center' ? w / 2 : 0);
        const right = opt.bounds.x + opt.bounds.w - (align === 'left' ? w : align === 'center' ? w / 2 : 0);
        tx = Math.max(left, Math.min(right, tx));
      }
      const yOff = sin < -0.3 ? -labelPx * 0.55 : sin > 0.55 ? labelPx * 0.95 : labelPx * 0.32;
      ctx.textAlign = align;
      ctx.fillStyle = C.ice;
      ctx.fillText(label, tx, ly + yOff);
      ctx.textAlign = 'left';
    });
  }
  function drawCompareLegend(ctx, x, y, maxW, meName, otherName) {
    const items = [
      { kind: 'me', label: '我 · ' + shortName(meName, 16), color: C.cyan },
      { kind: 'other', label: '对方 · ' + shortName(otherName, 16), color: C.other }
    ];
    let px = 13;
    const gap = 24, sample = 26;
    let widths = [];
    for (; px > 10; px -= 0.5) {
      ctx.font = `700 ${px}px ${FONT}`;
      widths = items.map((it) => ctx.measureText(it.label).width);
      if (sample + 8 + widths[0] + gap + sample + 8 + widths[1] <= maxW) break;
    }
    let cx = x;
    items.forEach((it, i) => {
      const ly = y - 4;
      ctx.save();
      ctx.strokeStyle = it.color;
      ctx.lineWidth = 2;
      if (it.kind === 'other') ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(cx, ly);
      ctx.lineTo(cx + sample, ly);
      ctx.stroke();
      ctx.restore();
      // 端点示意：我在左端实心，对方左端空心
      const dx = cx + 6;
      ctx.beginPath();
      ctx.arc(dx, ly, 3.5, 0, Math.PI * 2);
      if (it.kind === 'other') {
        ctx.fillStyle = C.ink; ctx.fill();
        ctx.strokeStyle = it.color; ctx.lineWidth = 1.8; ctx.stroke();
      } else {
        ctx.fillStyle = it.color; ctx.fill();
      }
      ctx.font = `700 ${px}px ${FONT}`;
      ctx.fillStyle = it.color;
      ctx.textAlign = 'left';
      ctx.fillText(it.label, cx + sample + 8, y);
      cx += sample + 8 + widths[i] + gap;
    });
    ctx.textAlign = 'left';
  }
  function drawCompareRows(ctx, axes, x, y, w, rowH) {
    const mineX = x + 296, otherX = x + 384, resX = x + w;
    const outcomeMap = {
      mineLead: { label: '我领先', color: C.cyan },
      otherLead: { label: '对方领先', color: C.other },
      tie: { label: '持平', color: C.ice2 },
      missing: { label: '未涉及', color: C.dim }
    };
    axes.forEach((a, i) => {
      const ry = y + i * rowH;
      ctx.fillStyle = 'rgba(201,216,219,.11)';
      ctx.fillRect(x, ry, w, 1);
      const base = ry + 26;
      // 维度
      text(ctx, a.cn || '', x, base, FONT, 14, 700, C.ice);
      ctx.font = `700 14px ${FONT}`;
      const cw = ctx.measureText(a.cn || '').width;
      ctx.font = `400 11px ${MONO}`;
      ctx.fillStyle = C.dim;
      ctx.textAlign = 'left';
      ctx.fillText(String(a.en || ''), x + cw + 8, base);
      // 我 / 对方 Top%
      const mv = a.mine && a.mine.played ? topTxt(a.mine.top, true) : '—';
      const ov = a.other && a.other.played ? topTxt(a.other.top, true) : '—';
      text(ctx, mv, mineX, base, MONO, 14, 700, a.mine && a.mine.played ? C.cyan : C.dim, 'right');
      text(ctx, ov, otherX, base, MONO, 14, 700, a.other && a.other.played ? C.other : C.dim, 'right');
      // 结论 + Δ
      const om = outcomeMap[a.outcome] || outcomeMap.missing;
      text(ctx, om.label, resX, ry + 19, FONT, 13, 700, om.color, 'right');
      const delta = (a.outcome === 'mineLead' || a.outcome === 'otherLead') ? deltaTxt(a.diff) : '';
      if (delta) text(ctx, 'Δ ' + delta, resX, ry + 34, MONO, 11, 400, C.dim, 'right');
    });
    ctx.textAlign = 'left';
  }
  function renderCompare(data) {
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    const d = data || {};
    const me = d.me || {};
    const other = d.other || {};
    const axes = d.axes || [];
    drawBackground(ctx, W, H, { inset: 14, cut: 22, barH: 4 });

    // 头部
    fillCut(ctx, 36, 28, 11, 11, 3, C.cyan);
    text(ctx, 'EVXL // DIMENSION COMPARE', 54, 39, MONO, 13, 700, C.cyan);
    text(ctx, 'SEVEN ABILITIES · TOP%', W - 36, 39, MONO, 12, 400, C.mute, 'right');
    drawCompareTitle(ctx, 36, 92, W - 72, me.name, other.name);
    text(ctx, '七项能力对比 · EVXL 全站 Top% 越低越强 · 与 Benchmark 逐场景对比独立统计', 36, 121, FONT, 13, 500, C.mute);
    divider(ctx, 36, 136, W - 72);

    // 左侧：七维双人雷达
    const lx = 36, ly = 152, lw = 560, lh = 440;
    plate(ctx, lx, ly, lw, lh, 16, C.panel2, { stroke: C.line2, lw: 1.6, shadow: 6 });
    text(ctx, 'DIMENSION RADAR // 七维雷达', lx + 18, ly + 30, MONO, 12, 700, C.cyan);
    text(ctx, 'TOP% LOG', lx + lw - 18, ly + 30, MONO, 12, 400, C.mute, 'right');
    ctx.fillStyle = C.line;
    ctx.fillRect(lx + 18, ly + 42, lw - 36, 1);
    drawCompareRadar(ctx, axes, lx + lw / 2, ly + 234, 118, {
      labelPx: 15, labelDist: 42, bounds: { x: lx + 18, y: ly + 46, w: lw - 36 }
    });
    drawCompareLegend(ctx, lx + 24, ly + lh - 20, lw - 48, me.name, other.name);

    // 右侧：七项明细
    const rx = 616, ry = 152, rw = 548, rh = 440;
    plate(ctx, rx, ry, rw, rh, 16, C.panel2, { stroke: C.line2, lw: 1.6, shadow: 6 });
    text(ctx, 'ABILITY BREAKDOWN // 七项明细', rx + 18, ry + 30, MONO, 12, 700, C.cyan);
    text(ctx, 'TOP%', rx + rw - 18, ry + 30, MONO, 12, 400, C.mute, 'right');
    ctx.fillStyle = C.line;
    ctx.fillRect(rx + 18, ry + 42, rw - 36, 1);
    drawCompareSummary(ctx, rx + 18, ry + 64, d.summary, rw - 36);
    ctx.fillStyle = C.line;
    ctx.fillRect(rx + 18, ry + 76, rw - 36, 1);
    // 表头
    const tx = rx + 18, tw = rw - 36;
    text(ctx, '维度 / 能力', tx, ry + 94, MONO, 12, 700, C.mute);
    text(ctx, '我', tx + 296, ry + 94, FONT, 12, 700, C.mute, 'right');
    text(ctx, '对方', tx + 384, ry + 94, FONT, 12, 700, C.mute, 'right');
    text(ctx, '对比', tx + tw, ry + 94, FONT, 12, 700, C.mute, 'right');
    ctx.fillStyle = C.line;
    ctx.fillRect(tx, ry + 102, tw, 1);
    drawCompareRows(ctx, axes, tx, ry + 106, tw, 42);
    text(ctx, 'Δ = Top% 差值（百分点） · 越低越强', tx, ry + 424, FONT, 11, 400, C.dim);

    // 底部
    ctx.fillStyle = C.line;
    ctx.fillRect(36, 606, W - 72, 1);
    text(ctx, '数据来源 · EVXL 全站七项能力 · Top% 越低越强 · 刻度：圆心 100% — 外圈 0.1%', 36, 632, MONO, 12, 400, C.mute);
    text(ctx, d.stamp || new Date().toISOString().slice(0, 10), W - 36, 632, MONO, 12, 400, C.mute, 'right');
    return canvas;
  }

  function fileName(player) {
    const n = (player && player.name ? player.name : 'player').replace(/[^\w\u4e00-\u9fa5-]+/g, '_');
    const d = new Date();
    const ymd = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    return `evxl-${n}-${ymd}.png`;
  }
  function fileNameCompare(meName, otherName) {
    const clean = (s) => String(s || 'player').replace(/[^\w\u4e00-\u9fa5-]+/g, '_');
    const d = new Date();
    const ymd = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    return `evxl-compare-${clean(meName)}-vs-${clean(otherName)}-${ymd}.png`;
  }
  function download(canvas, name) {
    return new Promise((resolve) => {
      canvas.toBlob((blob) => {
        if (!blob) { resolve(false); return; }
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 1500);
        resolve(true);
      }, 'image/png');
    });
  }
  function toUrl(canvas) {
    return new Promise((resolve) => {
      canvas.toBlob((blob) => {
        if (!blob) { resolve(null); return; }
        resolve({ url: URL.createObjectURL(blob), blob });
      }, 'image/png');
    });
  }
  async function copy(canvas) {
    if (!navigator.clipboard || !window.ClipboardItem) return false;
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
    if (!blob) return false;
    try {
      await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
      return true;
    } catch (e) { return false; }
  }

  root.EVXL_SHARE = { W, H, PW, PH, render, renderPortrait, renderCompare, download, toUrl, copy, fileName, fileNameCompare };
})(typeof window !== 'undefined' ? window : globalThis);
