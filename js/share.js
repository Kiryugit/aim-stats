/* EVXL 个人数据台 · 分享图导出（纯 Canvas 2D，无第三方依赖）
 * 把「四项总评 + 领域雷达」画成一张 1200×675 的 PNG，方便直接发出去。
 */
(function (root) {
  'use strict';

  const W = 1200, H = 675;
  const FONT = '"Bahnschrift","Segoe UI Variable Display","Segoe UI","Microsoft YaHei UI","Microsoft YaHei",system-ui,sans-serif';
  const MONO = '"Cascadia Mono","Consolas","JetBrains Mono","Microsoft YaHei UI",ui-monospace,monospace';
  /* 第 33 轮（D17）：分享图原来用一套彩虹色（粉/紫/青绿/琥珀 + 七顶点各自带色），
     与站内 THEME v2「纯黑 + 唯一电光青」完全脱节 —— 图发出去是另一个产品。
     截图走 canvas，读不到 CSS 变量，所以这里按同一套令牌写死：
     四类操作只用「青 → 冰蓝 → 白 → 灰」的明度阶梯区分，不引入第二个色相。 */
  const ACTION_COLOR = { clicking: '#4DE3FF', tracking: '#9FE9FF', switching: '#E2EAF2', movement: '#7C8792' };
  const ACCENTS = { ice: '#4DE3FF', cyan: '#4DE3FF', pink: '#9FE9FF', lime: '#E2EAF2' };

  const f = (v, d) => (v == null || !isFinite(v) ? '—' : Number(v).toLocaleString('en-US', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }));
  /* 接口的 publication 是 20261208T183200Z~a0aebe 这种构建戳，印在分享图上没意义，只留日期 */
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

  /* 文字超宽时自动缩小字号，避免字体回退（Bahnschrift / Cascadia 不存在）时溢出重叠 */
  function fitText(ctx, text, x, y, maxW, font, basePx, minPx, weight) {
    let px = basePx;
    ctx.font = `${weight || 600} ${px}px ${font}`;
    while (px > minPx && ctx.measureText(text).width > maxW) {
      px -= 0.5;
      ctx.font = `${weight || 600} ${px}px ${font}`;
    }
    ctx.fillText(text, x, y);
    return px;
  }
  /* 把标签夹在画布内，避免贴边被裁 */
  function clampX(x, halfW, pad) {
    return Math.max((pad || 8) + halfW, Math.min(W - (pad || 8) - halfW, x));
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawBackground(ctx, accent, w, h) {
    const W2 = w || W, H2 = h || H;
    ctx.fillStyle = '#06070A';
    ctx.fillRect(0, 0, W2, H2);
    const g = ctx.createRadialGradient(W2 * 0.78, H2 * 0.36, 20, W2 * 0.78, H2 * 0.36, W2 * 0.62);
    g.addColorStop(0, accent + '2e');
    g.addColorStop(0.55, accent + '0c');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W2, H2);

    ctx.strokeStyle = 'rgba(255,255,255,.035)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= W2; x += 40) { ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H2); ctx.stroke(); }
    for (let y = 0; y <= H2; y += 40) { ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(W2, y + 0.5); ctx.stroke(); }

    // 取景框角标
    ctx.strokeStyle = accent + '88';
    ctx.lineWidth = 2;
    const m = 22, L = 26;
    [[m, m, 1, 1], [W2 - m, m, -1, 1], [m, H2 - m, 1, -1], [W2 - m, H2 - m, -1, -1]].forEach(([x, y, dx, dy]) => {
      ctx.beginPath();
      ctx.moveTo(x + dx * L, y); ctx.lineTo(x, y); ctx.lineTo(x, y + dy * L);
      ctx.stroke();
    });
  }

  function drawRadar(ctx, axes, cx, cy, R, accent, scale) {
    const s = scale || 1;
    const n = axes.length;
    const ang = (i) => -Math.PI / 2 + (2 * Math.PI * i) / n;
    const pt = (i, r) => [cx + r * Math.cos(ang(i)), cy + r * Math.sin(ang(i))];

    // 环
    [0.25, 0.5, 0.75, 1].forEach((rr) => {
      ctx.beginPath();
      for (let i = 0; i <= n; i++) {
        const [x, y] = pt(i % n, R * rr);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = 'rgba(255,255,255,.09)';
      ctx.lineWidth = 1;
      ctx.stroke();
      if (rr === 1) { ctx.fillStyle = 'rgba(255,255,255,.015)'; ctx.fill(); }
    });
    // 辐条
    for (let i = 0; i < n; i++) {
      const [x, y] = pt(i, R);
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(x, y);
      ctx.strokeStyle = 'rgba(255,255,255,.07)'; ctx.stroke();
    }
    // 形状
    const shape = axes.map((a, i) => pt(i, R * Math.max(0.05, a.score || 0)));
    ctx.beginPath();
    shape.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, R);
    g.addColorStop(0, accent + '10');
    g.addColorStop(1, accent + '44');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 14;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // 点 + 标签
    axes.forEach((a, i) => {
      const [x, y] = shape[i];
      const col = ACTION_COLOR[a.action] || accent;
      ctx.beginPath(); ctx.arc(x, y, 5 * s, 0, Math.PI * 2);
      ctx.fillStyle = '#06070A'; ctx.fill();
      ctx.strokeStyle = col; ctx.lineWidth = 2.5; ctx.stroke();

      let [lx, ly] = pt(i, R + 34 * s);
      const cos = Math.cos(ang(i));
      ctx.textAlign = Math.abs(cos) < 0.25 ? 'center' : cos > 0 ? 'left' : 'right';
      const short = a.cn || String(a.name || '').replace(/ (clicking|tracking|switching)$/i, '');
      const sub = a.played ? 'Top ' + fPct(a.topPercent) : '未涉及';
      // 量出文字宽度，把标签夹在画布内（左右各留 12px），防止贴边被裁
      ctx.font = `700 ${17 * s}px ${FONT}`;
      const wMain = ctx.measureText(short).width;
      ctx.font = `600 ${13 * s}px ${MONO}`;
      const wSub = ctx.measureText(sub).width;
      const half = Math.max(wMain, wSub) / 2;
      // 竖版画布更宽，边界跟着画布走
      const cw = ctx.canvas ? ctx.canvas.width : W;
      const pad = 12 * s;
      if (ctx.textAlign === 'left') lx = Math.min(lx, cw - pad - half * 2);
      else if (ctx.textAlign === 'right') lx = Math.max(lx, pad + half * 2);
      else lx = clampX(lx, half, pad);
      ctx.fillStyle = col;
      fitText(ctx, short, lx, ly - 2 * s, 150 * s, FONT, 17 * s, 11, 700);
      ctx.fillStyle = 'rgba(226,234,242,.62)';
      fitText(ctx, sub, lx, ly + 16 * s, 150 * s, MONO, 13 * s, 9, 600);
    });
  }

  function drawCard(ctx, c, x, y, w, h, accent, s) {
    const k = s || 1;
    const pad = 16 * k;
    roundRect(ctx, x, y, w, h, 5);
    ctx.fillStyle = 'rgba(255,255,255,.035)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.1)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'left';
    const inner = w - pad * 2;   // 卡片内可用宽度
    ctx.fillStyle = accent;
    fitText(ctx, String(c.label || '').toUpperCase(), x + pad, y + 26 * k, inner, MONO, 12 * k, 9, 700);
    ctx.fillStyle = 'rgba(226,234,242,.5)';
    fitText(ctx, c.cn || '', x + pad, y + 44 * k, inner, MONO, 12 * k, 9, 600);

    ctx.fillStyle = '#F4F7FA';
    fitText(ctx, fNum(c.value), x + pad, y + 84 * k, inner, FONT, 34 * k, 20, 700);

    ctx.font = `600 ${13 * k}px ${MONO}`;
    ctx.fillStyle = 'rgba(226,234,242,.72)';
    const rankTxt = '#' + f(c.rank);
    ctx.fillText(rankTxt, x + pad, y + 108 * k);
    const rw = ctx.measureText(rankTxt).width;
    ctx.fillStyle = 'rgba(226,234,242,.42)';
    // 剩余宽度不够就缩小字号，绝不让「/ 人数 · Top%」溢出卡片
    fitText(ctx, ` / ${f(c.population)} 人 · Top ${fPct(c.topPercent)}`, x + pad + rw, y + 108 * k, inner - rw, MONO, 13 * k, 8.5, 600);

    // 进度条
    const bw = w - pad * 2;
    ctx.fillStyle = 'rgba(255,255,255,.07)';
    ctx.fillRect(x + pad, y + h - 18 * k, bw, 3);
    const p = c.progress == null ? 0.5 : Math.max(0.04, Math.min(1, c.progress));
    ctx.fillStyle = accent;
    ctx.fillRect(x + pad, y + h - 18 * k, bw * p, 3);
  }

  /**
   * 生成分享图。
   * data: { player, cards, radarAxes, accent, extra }
   * 返回 HTMLCanvasElement
   */
  function render(data) {
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    const accent = ACCENTS.ice; /* 主色已锁定，不再跟随 cfg.accent */
    const p = data.player || {};
    const cards = data.cards || [];
    const axes = data.radarAxes || [];

    drawBackground(ctx, accent);

    // 头部
    ctx.textAlign = 'left';
    ctx.font = `700 12px ${MONO}`;
    ctx.fillStyle = accent;
    ctx.fillText('EVXL RATINGS · KOVAAK\'S', 48, 62);

    ctx.fillStyle = '#F4F7FA';
    fitText(ctx, String(p.name || 'PLAYER').toUpperCase(), 48, 112, 520, FONT, 46, 24, 700);

    ctx.font = `600 12px ${MONO}`;
    ctx.fillStyle = 'rgba(226,234,242,.5)';
    const meta = [
      p.playerId ? 'STEAMID ' + p.playerId : null,
      p.scenarios != null ? p.scenarios + ' 个场景' : null,
      p.publication ? 'PUB ' + pubDate(p.publication) : null
    ].filter(Boolean).join('  ·  ');
    ctx.fillText(meta, 48, 136);

    // 四项总评
    const cw = 248, chh = 132, gap = 14;
    const x0 = 48, y0 = 166;
    cards.slice(0, 4).forEach((c, i) => {
      const col = i % 2, row = Math.floor(i / 2);
      drawCard(ctx, c, x0 + col * (cw + gap), y0 + row * (chh + gap), cw, chh, accent);
    });

    // 雷达
    if (axes.length) drawRadar(ctx, axes, 880, 330, 150, accent);

    // 图例
    const legend = [['clicking', '点击'], ['tracking', '追踪'], ['switching', '转火'], ['movement', '移动']];
    let lx = 48;
    const ly = 470;
    ctx.font = `600 12px ${MONO}`;
    legend.forEach(([k, label]) => {
      ctx.beginPath(); ctx.arc(lx + 5, ly - 4, 5, 0, Math.PI * 2);
      ctx.fillStyle = ACTION_COLOR[k]; ctx.fill();
      ctx.fillStyle = 'rgba(226,234,242,.66)';
      ctx.textAlign = 'left';
      ctx.fillText(label, lx + 16, ly);
      lx += 74;
    });

    // 领域强弱一句话
    if (data.summary) {
      ctx.fillStyle = 'rgba(226,234,242,.72)';
      ctx.textAlign = 'left';
      // 左侧内容区宽约 620px，超宽就缩小字号，别压到右侧雷达图
      fitText(ctx, data.summary, 48, 506, 620, FONT, 13, 9.5, 600);
    }

    // 底部
    ctx.strokeStyle = 'rgba(255,255,255,.09)';
    ctx.beginPath(); ctx.moveTo(48, H - 68); ctx.lineTo(W - 48, H - 68); ctx.stroke();
    ctx.font = `600 12px ${MONO}`;
    ctx.fillStyle = 'rgba(226,234,242,.5)';
    ctx.textAlign = 'left';
    ctx.fillText('数据来源 · evxl.app  ·  KovaaK\'s 全球排行榜', 48, H - 42);
    ctx.textAlign = 'right';
    ctx.fillText(data.stamp || new Date().toISOString().slice(0, 10), W - 48, H - 42);

    return canvas;
  }

  /* 竖版分享卡：1080×1920，给小红书 / 视频号封面用。
   data 同 render()，额外吃 data.plan（今日清单的 name / score / reason）。 */
  const PW = 1080, PH = 1920;

  function renderPortrait(data) {
    const canvas = document.createElement('canvas');
    canvas.width = PW; canvas.height = PH;
    const ctx = canvas.getContext('2d');
    const accent = ACCENTS.ice; /* 主色已锁定，不再跟随 cfg.accent */
    const p = data.player || {};
    const cards = data.cards || [];
    const axes = data.radarAxes || [];
    const plan = (data.plan || []).slice(0, 5);
    const M = 64;

    drawBackground(ctx, accent, PW, PH);

    // 头部
    ctx.textAlign = 'left';
    ctx.font = `700 22px ${MONO}`;
    ctx.fillStyle = accent;
    ctx.fillText('EVXL RATINGS · KOVAAK\'S', M, 120);

    ctx.fillStyle = '#F4F7FA';
    fitText(ctx, String(p.name || 'PLAYER').toUpperCase(), M, 232, PW - M * 2, FONT, 88, 44, 700);

    ctx.font = `600 24px ${MONO}`;
    ctx.fillStyle = 'rgba(226,234,242,.5)';
    const meta = [
      p.playerId ? 'STEAMID ' + p.playerId : null,
      p.scenarios != null ? p.scenarios + ' 个场景' : null,
      p.publication ? 'PUB ' + pubDate(p.publication) : null
    ].filter(Boolean).join('  ·  ');
    fitText(ctx, meta, M, 286, PW - M * 2, MONO, 24, 14, 600);

    // 四项总评 2×2
    const gap = 24, cw = (PW - M * 2 - gap) / 2, chh = 205;
    cards.slice(0, 4).forEach((c, i) => {
      const col = i % 2, row = Math.floor(i / 2);
      drawCard(ctx, c, M + col * (cw + gap), 330 + row * (chh + gap), cw, chh, accent, 1.2);
    });

    // 雷达（放大，标签跟着放大）—— 上边界要留出标签空间，别压到卡片上
    if (axes.length) drawRadar(ctx, axes, PW / 2, 1090, 235, accent, 1.35);

    // 今日清单
    const top = 1436;
    ctx.textAlign = 'left';
    ctx.font = `700 26px ${FONT}`;
    ctx.fillStyle = '#F4F7FA';
    ctx.fillText('今日训练清单', M, top);
    ctx.font = `600 20px ${MONO}`;
    ctx.fillStyle = 'rgba(226,234,242,.45)';
    ctx.textAlign = 'right';
    ctx.fillText(plan.length ? plan.length + ' 个' : '', PW - M, top);

    const rowH = 60;
    plan.forEach((it, i) => {
      const y = top + 26 + i * rowH;
      const nameY = y + 28;
      // 序号 / 勾选框
      roundRect(ctx, M, y + 4, 28, 28, 4);
      ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 2; ctx.stroke();
      ctx.textAlign = 'left';
      ctx.font = `700 24px ${FONT}`;
      ctx.fillStyle = '#F4F7FA';
      fitText(ctx, it.name || '', M + 44, nameY, 620, FONT, 24, 14, 700);

      // 右侧：现状 → 目标（没有分数就只写理由）
      ctx.textAlign = 'right';
      if (it.score != null && it.target != null) {
        ctx.font = `600 19px ${MONO}`;
        ctx.fillStyle = accent;
        ctx.fillText(fNum(it.score) + ' → ' + fNum(it.target), PW - M, nameY - 2);
        const wv = ctx.measureText(fNum(it.score) + ' → ' + fNum(it.target)).width;
        ctx.font = `600 16px ${MONO}`;
        ctx.fillStyle = 'rgba(226,234,242,.42)';
        ctx.fillText(it.reason || '', PW - M - wv - 18, nameY - 2);
      } else {
        ctx.font = `600 18px ${MONO}`;
        ctx.fillStyle = 'rgba(226,234,242,.5)';
        ctx.fillText(it.reason || '', PW - M, nameY - 2);
      }
      if (i < plan.length - 1) {
        ctx.beginPath();
        ctx.moveTo(M, y + rowH - 12); ctx.lineTo(PW - M, y + rowH - 12);
        ctx.strokeStyle = 'rgba(255,255,255,.07)'; ctx.lineWidth = 1; ctx.stroke();
      }
    });

    // 底部
    ctx.beginPath(); ctx.moveTo(M, PH - 132); ctx.lineTo(PW - M, PH - 132);
    ctx.strokeStyle = 'rgba(255,255,255,.1)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.textAlign = 'left';
    ctx.font = `600 22px ${MONO}`;
    ctx.fillStyle = 'rgba(226,234,242,.52)';
    ctx.fillText('数据 · evxl.app  ·  KovaaK\'s 全球排行榜', M, PH - 82);
    ctx.font = `600 19px ${MONO}`;
    ctx.fillStyle = 'rgba(226,234,242,.38)';
    ctx.fillText(data.site || 'kiryugit.github.io/aim-stats', M, PH - 46);
    ctx.textAlign = 'right';
    ctx.font = `600 19px ${MONO}`;
    ctx.fillStyle = 'rgba(226,234,242,.38)';
    ctx.fillText(data.stamp || new Date().toISOString().slice(0, 10), PW - M, PH - 46);

    return canvas;
  }

  function fileName(player) {
    const n = (player && player.name ? player.name : 'player').replace(/[^\w\u4e00-\u9fa5-]+/g, '_');
    return `evxl-${n}-${new Date().toISOString().slice(0, 10)}.png`;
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

  /* 先给一张能看的原图，存不存由用户决定：返回 blob 的临时地址 */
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
