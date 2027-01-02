/* EVXL 个人数据台 · 分享图导出（纯 Canvas 2D，无第三方依赖）
 * Marathon 黑青灰：电青英雄牌 + 纸灰指标卡 + 能力雷达，和站内视觉同一套语言。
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
    paper: '#E7F0F1'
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
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw || 1;
    ctx.stroke();
  }
  /* 样板牌：黑色硬阴影 + 描边 + 切角面 */
  function plate(ctx, x, y, w, h, cut, fill, opts) {
    const o = opts || {};
    const shadow = o.shadow == null ? 6 : o.shadow;
    if (shadow) fillCut(ctx, x + shadow, y + shadow, w, h, cut, o.shadowColor || 'rgba(0,0,0,.55)');
    fillCut(ctx, x, y, w, h, cut, fill);
    if (o.stroke) strokeCut(ctx, x, y, w, h, cut, o.stroke, o.lw || 1.5);
    return { x, y, w, h, cut };
  }
  function fitText(ctx, text, x, y, maxW, font, basePx, minPx, weight) {
    let px = basePx;
    const w = weight || 700;
    ctx.textAlign = 'left';
    ctx.font = `${w} ${px}px ${font}`;
    while (px > minPx && ctx.measureText(String(text)).width > maxW) {
      px -= 0.5;
      ctx.font = `${w} ${px}px ${font}`;
    }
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
  function drawBackground(ctx, w, h) {
    ctx.fillStyle = C.bg;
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
    // 顶部一条电青细线
    ctx.fillStyle = C.cyan;
    ctx.fillRect(0, 0, w, 4);
    ctx.restore();
  }
  function drawRadar(ctx, axes, cx, cy, R, labelDist, opts) {
    const o = opts || {};
    const n = axes.length;
    if (!n) return;
    const ang = (i) => -Math.PI / 2 + (2 * Math.PI * i) / n;
    const pt = (i, r) => [cx + r * Math.cos(ang(i)), cy + r * Math.sin(ang(i))];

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
    ctx.stroke();

    // 顶点 + 标签
    const labelPx = o.labelPx || 14;
    const subPx = o.subPx || 12;
    const maxLabelW = o.maxLabelW || 110;
    axes.forEach((a, i) => {
      const p = shape[i];
      const col = ACTION_COLOR[a.action] || C.cyan;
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
      ctx.beginPath(); ctx.arc(lx + 4, y - 4, 4, 0, Math.PI * 2);
      ctx.fillStyle = ACTION_COLOR[k]; ctx.fill();
      text(ctx, label, lx + 14, y, FONT, px || 12, 400, C.mute);
      lx += (px || 12) * 4.4 + 18;
    });
  }
  function heroPlate(ctx, c, x, y, w, h, cut, scale) {
    const k = scale || 1;
    plate(ctx, x, y, w, h, cut, C.cyan, { stroke: C.ink, lw: 3 * k, shadow: 6 * k });
    if (!c) return;
    // 顶标签
    fillCut(ctx, x + 14 * k, y + 14 * k, 236 * k, 26 * k, 5 * k, C.ink);
    text(ctx, '01 // ' + (c.cn || '峰值实力') + ' / PEAK RATING', x + 24 * k, y + 32 * k, MONO, 12 * k, 700, C.cyan);
    // 主数字
    const val = fNum(c.value);
    ctx.font = `400 ${92 * k}px ${DISPLAY}`;
    const valW = ctx.measureText(val).width;
    ctx.fillStyle = C.ink;
    ctx.textAlign = 'left';
    ctx.fillText(val, x + 18 * k, y + h - 58 * k);
    // 右侧名次块
    const rx = x + Math.min(w - 240 * k, valW + 44 * k);
    text(ctx, '#' + f(c.rank), rx, y + 94 * k, DISPLAY, 38 * k, 400, C.ink);
    text(ctx, '/ ' + f(c.population) + ' 人', rx, y + 116 * k, MONO, 12 * k, 400, 'rgba(5,7,8,.72)');
    text(ctx, 'TOP ' + fPct(c.topPercent), rx, y + 138 * k, MONO, 13 * k, 700, C.ink);
    // 9 格进度 + slogan
    const by = y + h - 26 * k;
    segBar(ctx, x + 22 * k, by - 16 * k, w - 44 * k, 8 * k, Math.round(Math.max(0.1, Math.min(1, c.progress == null ? 0.5 : c.progress)) * 9), 9, C.ink, 'rgba(5,7,8,.2)');
    text(ctx, 'KEEP THE EDGE // AIM HIGHER', x + 22 * k, y + h - 7 * k, MONO, 11 * k, 700, 'rgba(5,7,8,.78)');
  }
  function paperCard(ctx, c, idx, x, y, w, h, cut, scale) {
    const k = scale || 1;
    plate(ctx, x, y, w, h, cut, C.paper, { stroke: C.ink, lw: 2 * k, shadow: 5 * k });
    if (!c) return;
    // 序号黑标
    fillCut(ctx, x + 12 * k, y + 12 * k, 30 * k, 22 * k, 4 * k, C.ink);
    text(ctx, String(idx).padStart(2, '0'), x + 27 * k, y + 28 * k, MONO, 12 * k, 700, C.cyan, 'center');
    text(ctx, c.cn || '', x + 50 * k, y + 28 * k, FONT, 13 * k, 900, C.ink);
    text(ctx, 'PTS', x + w - 14 * k, y + 28 * k, MONO, 11 * k, 700, 'rgba(5,7,8,.55)', 'right');
    // 数值
    let val = fNum(c.value);
    const isPct = c.cn === '全面性';
    ctx.font = `400 ${44 * k}px ${DISPLAY}`;
    ctx.fillStyle = C.ink;
    ctx.textAlign = 'left';
    const vx = x + 14 * k, vy = y + 82 * k;
    ctx.fillText(val, vx, vy);
    const vw = ctx.measureText(val).width;
    if (isPct) text(ctx, '%', vx + vw + 2 * k, vy, DISPLAY, 24 * k, 400, C.ink);
    // 名次行
    const line = '#' + f(c.rank) + ' · Top ' + fPct(c.topPercent);
    fitText(ctx, line, x + 14 * k, y + 104 * k, w - 28 * k, MONO, 12 * k, 10, 700);
    // 9 格进度
    const p = c.progress == null ? 0.5 : Math.max(0.05, Math.min(1, c.progress));
    segBar(ctx, x + 14 * k, y + h - 22 * k, w - 28 * k, 5 * k, Math.max(1, Math.round(p * 9)), 9, C.ink, 'rgba(5,7,8,.18)');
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
    drawBackground(ctx, W, H);

    // 头部
    ctx.fillStyle = C.cyan;
    ctx.fillRect(36, 30, 8, 8);
    text(ctx, 'EVXL // PLAYER CARD', 52, 39, MONO, 13, 700, C.cyan);
    text(ctx, "KOVAAK'S RATING BOARD · SEASON 06", W - 36, 39, MONO, 12, 400, C.mute, 'right');
    fitText(ctx, String(p.name || 'PLAYER'), 36, 96, 600, FONT, 42, 26, 900);
    ctx.fillStyle = C.ice;
    ctx.font = `900 42px ${FONT}`;
    const nameW = Math.min(600, ctx.measureText(String(p.name || 'PLAYER')).width);
    if (p.country) {
      fillCut(ctx, 36 + nameW + 14, 66, 42, 24, 4, C.panel2);
      text(ctx, String(p.country), 36 + nameW + 35, 83, MONO, 12, 700, C.cyan, 'center');
    }
    fitText(ctx, playerMeta(p), 36, 122, 700, MONO, 12, 9, 400);
    ctx.fillStyle = C.line;
    ctx.fillRect(36, 136, W - 72, 1);

    // 左侧：电青主牌
    const c0 = cards[0];
    heroPlate(ctx, c0, 36, 154, 560, 228, 20, 1);

    // 左下载：三张纸灰指标卡
    const mCards = cards.slice(1, 4);
    const mg = 12;
    const mw = (560 - mg * 2) / 3;
    mCards.forEach((c, i) => paperCard(ctx, c, i + 2, 36 + i * (mw + mg), 398, mw, 146, 12, 0.92));

    // 右侧：雷达面板
    const px = 612, py = 154, pw = 552, ph = 390;
    plate(ctx, px, py, pw, ph, 16, C.panel2, { stroke: C.line2, lw: 1.5, shadow: 6 });
    text(ctx, 'ABILITY RADAR // 领域雷达', px + 18, py + 30, MONO, 12, 700, C.cyan);
    text(ctx, '0 — 1', px + pw - 18, py + 30, MONO, 12, 400, C.mute, 'right');
    ctx.fillStyle = C.line; ctx.fillRect(px + 18, py + 42, pw - 36, 1);
    if (axes.length) {
      drawRadar(ctx, axes, px + pw / 2, py + 200, 92, 42, {
        labelPx: 14, subPx: 12, maxLabelW: 120,
        bounds: { x: px + 10, y: py + 46, w: pw - 20 }
      });
    }
    legend(ctx, px + 24, py + ph - 20, 12);

    // 总结句
    if (data.summary) {
      text(ctx, 'SUMMARY //', 36, 582, MONO, 12, 700, C.cyan);
      fitText(ctx, data.summary, 136, 582, 860, FONT, 13, 10, 500);
    }

    // 底部
    ctx.fillStyle = C.line;
    ctx.fillRect(36, 604, W - 72, 1);
    text(ctx, "数据来源 · evxl.app  ·  KovaaK's 全球排行榜", 36, 632, MONO, 12, 400, C.mute);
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
    drawBackground(ctx, PW, PH);

    // 头部
    ctx.fillStyle = C.cyan;
    ctx.fillRect(M, 52, 10, 10);
    text(ctx, 'EVXL // PLAYER CARD', M + 20, 62, MONO, 20, 700, C.cyan);
    text(ctx, "KOVAAK'S RATING BOARD", PW - M, 62, MONO, 18, 400, C.mute, 'right');
    fitText(ctx, String(p.name || 'PLAYER'), M, 166, PW - M * 2, FONT, 78, 44, 900);
    fitText(ctx, playerMeta(p), M, 214, PW - M * 2, MONO, 20, 13, 400);
    ctx.fillStyle = C.line; ctx.fillRect(M, 238, PW - M * 2, 1);

    // 电青主牌
    const c0 = cards[0];
    heroPlate(ctx, c0, M, 264, PW - M * 2, 318, 26, 1.24);

    // 三张纸灰指标卡
    const mCards = cards.slice(1, 4);
    const mg = 20;
    const mw = (PW - M * 2 - mg * 2) / 3;
    mCards.forEach((c, i) => paperCard(ctx, c, i + 2, M + i * (mw + mg), 606, mw, 196, 16, 1.16));

    // 雷达面板
    const px = M, py = 826, pw = PW - M * 2, ph = 600;
    plate(ctx, px, py, pw, ph, 22, C.panel2, { stroke: C.line2, lw: 2, shadow: 8 });
    text(ctx, 'ABILITY RADAR // 领域雷达', px + 28, py + 44, MONO, 20, 700, C.cyan);
    text(ctx, '0 — 1', px + pw - 28, py + 44, MONO, 18, 400, C.mute, 'right');
    ctx.fillStyle = C.line; ctx.fillRect(px + 28, py + 62, pw - 56, 1);
    if (axes.length) {
      drawRadar(ctx, axes, px + pw / 2, py + 306, 136, 58, {
        labelPx: 24, subPx: 18, maxLabelW: 190,
        bounds: { x: px + 16, y: py + 70, w: pw - 32 }
      });
    }
    legend(ctx, px + 34, py + ph - 26, 20);

    // 今日训练清单（纸灰牌）
    const tx = M, ty = 1452, tw = PW - M * 2, th = 350;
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
        // 勾选框
        cutPath(ctx, tx + 26, ry - 18, 24, 24, 4);
        ctx.strokeStyle = 'rgba(5,7,8,.5)'; ctx.lineWidth = 2; ctx.stroke();
        // 序号
        text(ctx, String(i + 1).padStart(2, '0'), tx + 62, ry + 1, MONO, 16, 700, 'rgba(5,7,8,.62)');
        // 名称
        const rightW = it.score != null && it.target != null ? 250 : 170;
        fitText(ctx, it.name || '', tx + 100, ry + 2, tw - 100 - rightW - 40, FONT, 21, 13, 700);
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

    // 底部
    ctx.fillStyle = C.line; ctx.fillRect(M, 1840, PW - M * 2, 1);
    text(ctx, "数据 · evxl.app  ·  KovaaK's 全球排行榜", M, 1882, MONO, 18, 400, C.mute);
    if (data.stamp) text(ctx, data.stamp, PW - M, 1882, MONO, 18, 400, C.mute, 'right');
    text(ctx, data.site || 'kiryugit.github.io/aim-stats', M, 1912, MONO, 15, 400, C.dim);
    return canvas;
  }

  function fileName(player) {
    const n = (player && player.name ? player.name : 'player').replace(/[^\w\u4e00-\u9fa5-]+/g, '_');
    const d = new Date();
    const ymd = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    return `evxl-${n}-${ymd}.png`;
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

  root.EVXL_SHARE = { W, H, PW, PH, render, renderPortrait, download, toUrl, copy, fileName };
})(typeof window !== 'undefined' ? window : globalThis);
