/* EVXL · MARATHON 黑青灰：壳层增强 + 总览/训练/场记样板视图
   只读取 app.js / live.js 已渲染的 DOM 与公开 state，不改数据与业务逻辑。
   旧页面 DOM 保留在屏幕里、由 CSS 隐藏，用作数据源与事件转发。 */
(function () {
  'use strict';

  const PAPER_SELECTORS = [
    '#scr-skills .wb-main > .panel',
    '#scr-results .is-fill-panel',
    '#scr-rankings .rk-panel'
  ];

  const state = {
    selSkill: 'movement',
    skDomain: '',
    skTag: '',
    skStyle: '',
    skSort: { key: 'top', dir: 1 },
    drill: null,
    bmFocus: '',
    bmTier: '',
    cmpFilter: 'all',
    cmpPick: false,
    cmpBusy: false,
    ctx: null,
    inspector: null,
    inspectorHtml: '',
    inspectorPrev: null,
    inspectorPrevFocus: null,
    queue: [],
    queueLoaded: false,
    receiptStamp: 0,
    /* v1.34.42 · 实时页「最近 20 场」：展开态（null=还没决定默认值）、选中场次、上次的 id 串、新到那一场的 id */
    liveRunsOpen: null,
    liveRunSel: -1,
    liveRunIds: null,
    liveNewId: '',
    sig: { overview: '', skills: '', train: '', live: '', history: '', rankings: '' },
    ovData: null,
    planMore: { 0: false, 1: false },
    p0: {
      tab: 'ratings', kind: 'skill', scope: '', page: 0,
      lbCache: {}, lbLoading: {}, lbErr: {},
      scenarios: null, scenLoading: false, scenErr: '', scenSort: 'players', scenSkill: '', scenQ: '', scenPage: 0,
      top: null, topLoading: false, topErr: '', topQ: '', topPage: 0, topScenQ: '',
      history: null, histLoading: false, histErr: '', histMonth: '',
      breakTab: 'peak', bmFilter: 'all'
    }
  };
  const appState = () => (window.EVXL_APP && window.EVXL_APP.state) || {};

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
  const clean = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  /* 幂等加类：classList.add 即使类已存在也会产生 class 属性变更，被 main 上的
     MutationObserver 捕获后会再次 schedule，形成每帧刷新-改类-再刷新的自循环。 */
  const addCls = (el, cls) => { if (el && !el.classList.contains(cls)) el.classList.add(cls); };
  const txt = (root, sel) => clean(root && root.querySelector(sel) ? root.querySelector(sel).textContent : '');
  const num = (v) => { const n = Number(String(v == null ? '' : v).replace(/,/g, '')); return Number.isFinite(n) ? n : null; };
  const pad2 = (n) => String(n).padStart(2, '0');
  const fmt = (n, d) => (n == null ? '—' : Number(n).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: d == null ? 2 : d }));
  const plate = (cls, inner) => `<div class="plate ${cls}"><div class="plate-frame"><div class="plate-fill">${inner}</div></div></div>`;
  /* v1.34.0 · M4 加载骨架：行/列结构与最终数据态保持一致，避免文本占位撑高→回缩 */
  const skPager = () => `<div class="p0-pager is-skel" aria-hidden="true"><span class="sk sk-page"></span><div><span class="sk sk-btn"></span><span class="sk sk-btn"></span><span class="sk sk-btn"></span></div></div>`;
  const skRatingRows = (n = 50) => {
    const row = `<div class="p0-lrow is-skel" aria-hidden="true">
      <span class="sk sk-pos"></span>
      <span class="p0-player"><span class="sk sk-name"></span><span class="sk sk-sub"></span></span>
      <span class="p0-val"><span class="sk sk-val"></span><span class="sk sk-sub"></span></span>
      <span class="p0-extra"><span class="sk sk-extra"></span></span>
    </div>`;
    return Array.from({ length: n }, () => row).join('');
  };
  const skSceneRows = (n = 20) => {
    const row = `<div class="p0-scrow is-skel" aria-hidden="true">
      <span class="sk sk-pos"></span>
      <span class="p0-scname"><span class="sk sk-name"></span><span class="sk sk-sub"></span></span>
      <span class="p0-v-main"><span class="sk sk-val"></span><span class="sk sk-sub"></span></span>
      <span class="p0-v-sub"><span class="sk sk-val is-short"></span><span class="sk sk-sub"></span></span>
      <span class="p0-v-sub"><span class="sk sk-val is-short"></span><span class="sk sk-sub"></span></span>
      <span class="p0-scact"><span class="sk sk-act"></span><span class="sk sk-act"></span></span>
    </div>`;
    return Array.from({ length: n }, () => row).join('');
  };
  const skTopRows = (n = 20) => {
    const row = `<div class="p0-toprow is-skel" aria-hidden="true">
      <span class="sk sk-pos"></span>
      <span class="p0-scname"><span class="sk sk-name"></span><span class="sk sk-sub"></span></span>
      <span class="p0-player is-sm"><span class="sk sk-name is-short"></span><span class="sk sk-sub"></span></span>
      <span class="p0-v-main"><span class="sk sk-val"></span><span class="sk sk-sub"></span></span>
      <span class="p0-v-main is-pts"><span class="sk sk-val"></span><span class="sk sk-sub"></span></span>
    </div>`;
    return Array.from({ length: n }, () => row).join('');
  };
  const skDrillRows = (n = 8) => {
    const row = `<div class="bm-srow dr-row is-skel" aria-hidden="true">
      <span class="bm-snm dr-cname"><span class="sk sk-name"></span></span>
      <span class="c-dr dr-c1"><span class="sk sk-cell"></span></span>
      <span class="c-dr dr-c2"><span class="sk sk-cell"></span></span>
      <span class="c-dr dr-c3"><span class="sk sk-cell"></span></span>
      <span class="c-dr dr-c4"><span class="sk sk-cell"></span></span>
      <span class="bm-sact"><span class="sk sk-act"></span><span class="sk sk-act"></span><span class="sk sk-act"></span></span>
    </div>`;
    return Array.from({ length: n }, () => row).join('');
  };
  const skPartsHtml = () => {
    const row = `<div class="rating-li is-skel" aria-hidden="true">
      <span class="rli-i"><span class="sk sk-rli-i"></span></span>
      <span class="rli-name"><span class="sk sk-rli-name"></span></span>
      <span class="rli-bar"><span class="sk sk-rli-bar"></span></span>
      <span class="rli-v"><span class="sk sk-rli-num"></span><span class="sk sk-rli-pct"></span></span>
      <span class="rli-go"><span class="sk sk-rli-go"></span></span>
    </div>`;
    return `<div class="rating-list is-skel" role="status" aria-label="正在加载历史数据"><span class="sk-sr">正在加载历史数据，加载后显示 Peak 贡献场景…</span>${Array.from({ length: 8 }, () => row).join('')}<div class="rating-foot is-skel" aria-hidden="true"><span class="sk sk-foot"></span><span class="sk sk-foot is-short"></span></div></div>`;
  };
  const skHistoryPage = (headHtml) => {
    const metric = plate('light hist-metric is-skel', '<span class="sk sk-hm-lab"></span><span class="sk sk-hm-val"></span><span class="sk sk-hm-sub"></span>');
    const chart = plate('light hist-chart is-skel', '<div class="hc-top"><span class="sk sk-title"></span><span class="sk sk-kpi"></span></div><div class="sk sk-chart"></div><div class="hc-axis"><span class="sk sk-axis"></span><span class="sk sk-axis is-short"></span><span class="sk sk-axis"></span></div><div class="hc-rank is-skel" aria-hidden="true"><span class="sk sk-axis"></span><span class="sk sk-axis is-long"></span></div>');
    const hrow = '<div class="sk-hrow" aria-hidden="true"><span class="sk sk-hm-lab"></span><span class="sk sk-hm-val is-short"></span><span class="sk sk-hm-sub"></span></div>';
    return `<div class="mv-screen p0-skel-hist" role="status" aria-label="正在读取玩家历史"><span class="sk-sr">正在读取玩家历史…</span>
      ${headHtml}
      <div class="hist-metrics">${metric.repeat(4)}</div>
      <div class="hist-charts">${chart.repeat(2)}</div>
      <div class="hist-grid">
        ${plate('dark hist-table is-skel', `<div class="panel-head"><div><span class="sk sk-kicker"></span><span class="sk sk-title"></span></div><span class="sk sk-chip"></span></div><div class="sk-hlist">${hrow.repeat(8)}</div>`)}
        ${plate('light hist-detail is-skel', `<div class="panel-head"><div><span class="sk sk-kicker"></span><span class="sk sk-title"></span></div><span class="sk sk-chip"></span></div><div class="sk-hdetail"><span class="sk sk-chart"></span><span class="sk sk-chart is-short"></span></div>`)}
      </div>
    </div>`;
  };
  const seg9 = (on, total = 9) => {
    let out = '<div class="seg9" aria-hidden="true">';
    for (let i = 0; i < total; i++) out += `<i class="${i < on ? 'on' : ''}"></i>`;
    return out + '</div>';
  };
  /* v1.34.54 · 段位色九格：到什么段位，已得格统一用该段位色（不做彩虹色阶梯） */
  const seg9Tier = (on, total = 9, color = '') => {
    const c = typeof color === 'string' ? color : '';
    let out = '<div class="seg9 seg9-tier" aria-hidden="true">';
    for (let i = 0; i < total; i++) {
      const filled = i < on;
      out += `<i class="${filled ? 'on' : ''}"${filled && c ? ` style="--c:${esc(c)}"` : ''}></i>`;
    }
    return out + '</div>';
  };
  const head = (kicker, cn, en, chips, lead = '') => {
    const tags = (chips || []).map((c) => `<span class="chip">${esc(c)}</span>`).join('');
    return `<header class="screen-head">
      <div>
        <p class="kicker">${esc(kicker)}</p>
        <h1 class="screen-title">${esc(cn)}<span class="en">${esc(en)}</span></h1>
        ${lead ? `<p class="screen-lead">${esc(lead)}</p>` : ''}
      </div>
      <div class="head-tags">${tags}</div>
    </header>`;
  };

  /* ============================================================
   * 壳层：侧栏分组 / 编号 / 账号副标题 / 评分方法
   * ========================================================== */
  const NAV_ORDER = ['overview', 'skills', 'results', 'history', 'rankings', 'train', 'live'];
  /* v1.34.30 · 页签右列改回英文名（原来被写成了 01–07 序号，纯装饰、还挤） */
  const TAB_EN = { overview: 'Overview', skills: 'Skills', results: 'Results', train: 'Training', history: 'Trends', rankings: 'Rankings', live: 'Live' };

  function enhanceSidebar() {
    const sidebar = document.querySelector('.sidebar');
    if (!sidebar) return;
    const sub = sidebar.querySelector('.side-brand .brand-sub');
    if (sub) {
      const ident = document.querySelector('#scr-overview .identity');
      const t = ident ? clean(ident.textContent) : '';
      const c = (t.match(/·\s*(CN|US|JP|KR)\b/) || [])[1];
      const lv = (t.match(/Lv\s*(\d+)/) || [])[1];
      const nextSub = `${c || 'CN'} · ${lv ? 'Lv ' + lv : 'PLAYER'}`;
      if (sub.textContent !== nextSub) sub.textContent = nextSub;
    }
    const tabs = sidebar.querySelector('.tabs');
    if (tabs) {
      const byId = {};
      tabs.querySelectorAll('.tab').forEach((t) => {
        byId[t.dataset.tab || String(t.id || '').replace(/^tab-/, '')] = t;
      });
      /* 用户自定义顺序（启动首页置顶 / 频率自动排序 / 手动置顶）生效时，让权给 app.js 的 applyStartupNav：
         不强行搬回 NAV_ORDER、不插入「看数据 / 行动」分组标题；编号始终按 DOM 顺序实时生成。 */
      const userOrder = tabs.dataset.mvUserOrder === '1';
      /* 只在顺序真的不对时才移动节点：每次刷新都 appendChild 会在鼠标按下/抬起之间
         把按钮从 DOM 里搬走，浏览器会取消 click —— 桌面端左侧“点不动”的根因。
         拖拽排序进行中也不搬，交给 app.js 自己保存顺序。 */
      if (!userOrder) {
        const curOrder = Array.from(tabs.querySelectorAll('.tab'))
          .map((t) => t.dataset.tab || String(t.id || '').replace(/^tab-/, ''))
          .filter((id) => NAV_ORDER.includes(id));
        const wantOrder = NAV_ORDER.filter((id) => byId[id]);
        const sameOrder = curOrder.join('|') === wantOrder.join('|');
        if (!sameOrder && !tabs.classList.contains('is-reordering')) {
          wantOrder.forEach((id) => { if (byId[id]) tabs.appendChild(byId[id]); });
        }
      }
      Array.from(tabs.querySelectorAll('.tab')).forEach((t) => {
        const en = t.querySelector('.en');
        const key = t.dataset.tab || String(t.id || '').replace(/^tab-/, '');
        const label = TAB_EN[key] || '';
        if (en && en.textContent !== label) en.textContent = label;
      });
      /* v1.34.30 · 分组标题只剩一个「看板 DASHBOARD」：7 个页签连成一组，去掉「行动 / ACTION」那道分组线 */
      if (userOrder) {
        tabs.querySelectorAll('.m-nav-cap').forEach((e) => e.remove());
      } else {
        let cap1 = tabs.querySelector('.m-nav-cap[data-cap="nav"]');
        tabs.querySelectorAll('.m-nav-cap').forEach((e) => {
          if (e !== cap1) e.remove();
        });
        if (!cap1) {
          cap1 = document.createElement('div');
          cap1.className = 'm-nav-cap';
          cap1.dataset.cap = 'nav';
          cap1.innerHTML = '<span>看板</span><span>DASHBOARD</span>';
        }
        if (!cap1.parentElement) tabs.insertBefore(cap1, tabs.firstChild);
        if (byId.overview && cap1.nextElementSibling !== byId.overview) {
          tabs.insertBefore(cap1, byId.overview);
        }
      }
    }
    /* v1.34.30 · 侧栏中段摘要（今日 / 队列）：把页签与动作卡之间的空白填成两行真实数据 */
    let brief = sidebar.querySelector('.m-side-brief');
    if (!brief) {
      brief = document.createElement('div');
      brief.className = 'm-side-brief';
      brief.setAttribute('aria-hidden', 'true');
    }
    const actsEl = sidebar.querySelector('.side-acts');
    if (brief.parentElement !== sidebar) {
      if (actsEl) sidebar.insertBefore(brief, actsEl);
      else sidebar.appendChild(brief);
    }
    let briefToday = '—';
    let briefQueue = '空';
    try {
      const lv = readLive();
      if (lv && lv.data) {
        const L = lv.data;
        briefToday = L.isEmpty ? '暂无记录' : `${L.rows.length} 项 · 核心 ${L.sync || '—'}`;
      }
      const q = queueReceipt();
      if (q) briefQueue = q.total ? `${q.done}/${q.total}` : '空';
    } catch (e) {}
    /* v1.34.45 · 侧栏底部整理：「今日 / 队列」合并成一行（今日 <值> │ 队列 <值>）；显示用短写「1 项 · 100%」，title 保留完整「核心」说明 */
    const briefTodayShort = briefToday.replace(' · 核心 ', ' · ');
    const briefHtml = `<span class="sb-k">今日</span><b class="sb-v sb-today" title="今日 · ${esc(briefToday)}">${esc(briefTodayShort)}</b><i class="sb-sep" aria-hidden="true"></i><span class="sb-k">队列</span><b class="sb-v sb-q" title="训练队列 · ${esc(briefQueue)}">${esc(briefQueue)}</b>`;
    if (brief.dataset.h !== briefHtml) {
      brief.dataset.h = briefHtml;
      brief.innerHTML = briefHtml;
    }
    let meta = sidebar.querySelector('.m-side-meta');
    if (!meta) {
      meta = document.createElement('div');
      meta.className = 'm-side-meta';
    }
    /* v1.34.30：从最底下一行搬进 .side-foot，跟「设置」同一排；只留「评分方法」按钮（版本号归底栏） */
    const sideFoot = sidebar.querySelector('.side-foot');
    if (sideFoot && meta.parentElement !== sideFoot) sideFoot.appendChild(meta);
    else if (!sideFoot && meta.parentElement !== sidebar) sidebar.appendChild(meta);
    if (meta.dataset.v !== 'method-link') {
      meta.dataset.v = 'method-link';
      meta.innerHTML = '<button type="button" class="ss-link" title="看评分怎么算的">评分方法</button>';
    }
    if (!meta._mvBound) {
      meta._mvBound = true;
      meta.addEventListener('click', (ev) => {
        const btn = ev.target && ev.target.closest ? ev.target.closest('.ss-link') : null;
        if (!btn) return;
        try { window.EVXL_APP.switchTab('method'); } catch (e) {}
      });
    }
    const cap = sidebar.querySelector('.side-cap');
    if (cap && cap.style.display !== 'none') cap.style.display = 'none';
  }

  /* ============================================================
   * 总览：样板结构（身份条 / 电青主牌 + 名次阶梯 / 三纸灰卡 / 训练优先 + 领域强度）
   * ========================================================== */
  const KIND_META = {
    'Static clicking': ['静态点击', 'Static clicking'],
    'Precise tracking': ['精准追踪', 'Precise tracking'],
    'Speed switching': ['速度转火', 'Speed switching'],
    'Dynamic clicking': ['动态点击', 'Dynamic clicking'],
    'Reactive tracking': ['反应追踪', 'Reactive tracking'],
    'Evasive switching': ['精确转火', 'Precise switching'],
    'Movement': ['移动', 'Movement']
  };

  function domainsFromState() {
    const kinds = (window.EVXL_APP && window.EVXL_APP.state && window.EVXL_APP.state.player && window.EVXL_APP.state.player.kinds) || [];
    const rows = [];
    for (const k of kinds) {
      const meta = KIND_META[k.name];
      if (!meta) continue;
      const top = Number(k.topPercent);
      if (!Number.isFinite(top)) continue;
      const strength = Math.round(Math.max(8, Math.min(100, 100 + 34.5 * Math.log10(0.1270685 / Math.max(top, 0.01)))));
      const level = top <= 0.5 ? 'good' : (top <= 1.5 ? 'mid' : 'low');
      const tag = level === 'good' ? '较好' : (level === 'mid' ? '中等' : '不足');
      rows.push({
        name: meta[0], en: meta[1], top, topStr: top < 1 ? top.toFixed(2) + '%' : top.toFixed(1) + '%',
        rank: k.rank, strength, level, tag, id: k.id || meta[1]
      });
    }
    rows.sort((a, b) => a.top - b.top);
    return rows;
  }

  function readOverview() {
    const scr = document.getElementById('scr-overview');
    if (!scr) return null;
    const ident = scr.querySelector('.identity');
    const lead = scr.querySelector('.hero-card.is-lead');
    if (!ident || !lead) return null;

    const it = clean(ident.textContent);
    const nameEl = ident.querySelector('.who .name');
    let name = '';
    if (nameEl) {
      const clone = nameEl.cloneNode(true);
      const tagEl = clone.querySelector('.tag');
      if (tagEl) tagEl.remove();
      name = clean(clone.textContent);
    }
    const tag = txt(ident, '.who .name .tag') || ((it.match(/·\s*(CN|US|JP|KR)\b/) || [])[1] || 'CN');
    const ava = txt(ident, '.avatar span') || name.slice(0, 2).toUpperCase();
    const steam = (it.match(/STEAMID\s*(\d+)/) || [])[1] || '';
    const lv = (it.match(/Lv\s*(\d+)/) || [])[1] || '';
    const cm360 = (it.match(/([\d.]+)\s*cm\/360/) || [])[1] || '—';
    const fps = (it.match(/(\d+)\s*FPS/) || [])[1] || '—';
    const scenes = (it.match(/已打场景\s*([\d,]+)/) || [])[1] || '—';
    const collected = (it.match(/数据采集\s*(\d{4}\.\d{2}\.\d{2})/) || [])[1] || '—';
    const median = (it.match(/中位名次\s*(#[0-9,]+)/) || [])[1] || '—';
    const medianTop = (it.match(/中位名次\s*#[0-9,]+\s*Top\s*([\d.]+%)/) || [])[1] || '';
    const bestTop = (it.match(/最佳\s*Top%\s*([\d.]+%)/) || [])[1] || '';

    const peak = txt(lead, '.hero-value .num') || '—';
    const rankB = txt(lead, '.hero-rank b') || '—';
    const hrMeta = txt(lead, '.hr-meta');
    let topPct = txt(lead, '.ring-v') || txt(lead, '.hr-cc');
    topPct = topPct.replace(/^Top\s*/i, '').replace(/^TOP\s*/, '');
    if (!/%/.test(topPct)) topPct = (hrMeta.match(/TOP\s*([\d.]+%)/i) || [])[1] || topPct;
    const hmK = txt(lead, '.hm-k');
    const nextTier = (hmK.match(/#[0-9,]+/) || [])[0] || '—';
    const gap = (txt(lead, '.progress-note').match(/[0-9][0-9.,]*/) || [])[0] || '—';
    const progW = parseFloat((lead.querySelector('.progress i') || {}).style ? lead.querySelector('.progress i').style.width : '') || 0;
    const segOn = Math.max(0, Math.min(9, Math.ceil(progW / 100 * 9)));
    const rankNum = parseInt(String(rankB).replace(/[^\d]/g, ''), 10) || 1498;
    const ladderPos = Math.max(4, Math.min(96, (Math.log10(rankNum) - 2) / 3 * 100));

    const metrics = Array.from(scr.querySelectorAll('.hero-subs .hero-card')).slice(0, 3).map((card, i) => {
      const label = txt(card, '.hero-label .cn') || ['全面性', '经验总量', '平均表现'][i];
      let value = txt(card, '.hero-value .num') || '—';
      let unit = '';
      if (value.endsWith('%')) { value = value.replace(/%$/, ''); unit = '%'; }
      if (!unit && label === '全面性') unit = '%';
      const rankWrap = clean((card.querySelector('.hero-rank') || {}).textContent || '');
      const top = (rankWrap.match(/Top\s*[\d.]+%/i) || [])[0] || '';
      const cn = (rankWrap.match(/CN\s*#[\d,]+/) || [])[0] || '';
      const gapTxt = txt(card, '.progress-note');
      const w = parseFloat((card.querySelector('.progress i') || {}).style ? card.querySelector('.progress i').style.width : '') || 0;
      const note = ['越低越好', '高分场景', '低分拖累'][i] || '';
      return {
        idx: pad2(i + 1), name: label, note, value, unit, rank: txt(card, '.hero-rank b') || '—', top, cn, gap: gapTxt,
        on: Math.max(0, Math.min(9, Math.ceil(w / 100 * 9)))
      };
    });

    const rxEl = scr.querySelector('.panel.rx');
    const rxRows = Array.from(scr.querySelectorAll('.panel.rx .rx-row')).slice(0, 3).map((r) => {
      const nm = txt(r, '.rx-nm b');
      const en = txt(r, '.rx-nm i');
      const nums = txt(r, '.rx-nums') || clean(r.textContent);
      const m = nums.match(/([0-9][0-9.,]*)\s*→\s*([0-9][0-9.,]*)\s*([+\-−][0-9.]+)?/);
      return { name: nm, en, from: m ? m[1] : '', to: m ? m[2] : '', gain: m && m[3] ? m[3] : '' };
    });
    const rxT = rxEl ? clean(rxEl.textContent) : '';
    const note1 = (rxT.match(/最强场景组\s*(.+?)\s*你在这一组/) || [])[1] || '';
    const note2 = (rxT.match(/最佳一局\s*(.+?)\s*查看/) || [])[1] || '';

    const domains = domainsFromState();
    const sig = JSON.stringify({ name, tag, ava, steam, lv, cm360, fps, scenes, collected, median, medianTop, bestTop, peak, rankB, hrMeta, topPct, nextTier, gap, progW, metrics, rxRows, note1, note2, domains, sel: state.selSkill });
    return { sig, data: { name, tag, ava, steam, lv, cm360, fps, scenes, collected, median, medianTop, bestTop, peak, rankB, hrMeta, topPct, nextTier, gap, segOn, ladderPos, metrics, rxRows, note1, note2, domains } };
  }

  function renderOverview(d) {
    const selSkill = d.domains.find((x) => x.id === state.selSkill || x.name === state.selSkill) || d.domains[d.domains.length - 1] || null;
    const metricHtml = d.metrics.map((m) => plate('light metric', `
      <div class="m-top"><span class="m-idx">${esc(m.idx)}</span><span class="m-name">${esc(m.name)}</span><span class="m-note">${esc(m.note)}</span></div>
      <div class="m-value">${esc(m.value)}${m.unit ? `<span class="unit">${esc(m.unit)}</span>` : ''}</div>
      <div class="m-rank"><b>${esc(m.rank)}</b>${m.top ? `<span class="rank-top">${esc(m.top.toUpperCase())}</span>` : ''}${m.cn ? `<span>${esc(m.cn)}</span>` : ''}</div>
      <div class="m-gap">${seg9(m.on)}<span>${esc(m.gap).replace(/(还差\s*)([0-9][0-9.,]*)/, '$1<b>$2</b>')}</span></div>
    `)).join('');

    const trainHtml = d.rxRows.map((t, i) => `
      <button class="train-row" type="button" data-mv-rx="${i}">
        <span class="tr-idx">${pad2(i + 1)}</span>
        <span class="tr-main"><b>${esc(t.name)}<em>${esc(t.en)}</em></b><small>当前 ${esc(t.from || '—')} → 目标 ${esc(t.to || '—')}</small></span>
        <span class="tr-stat"><b>→ ${esc(t.to || '—')}</b><small>下一档目标</small></span>
        <span class="tr-gain">${esc(t.gain || '—')}<small>预计分</small></span>
        <span class="tr-arrow" aria-hidden="true">↗</span>
      </button>`).join('');

    const matrixHtml = d.domains.map((s) => `
      <button class="sk-row is-${s.level} ${selSkill && s.id === selSkill.id ? 'is-sel' : ''}" type="button" data-mv-skill="${esc(s.id)}" data-mv-skill-name="${esc(s.name)}" title="选中查看详情；再点进入能力页" aria-pressed="${selSkill && s.id === selSkill.id ? 'true' : 'false'}">
        <span class="sk-name">${esc(s.name)}</span>
        <span class="sk-bar" aria-hidden="true"><i style="width:${s.strength}%"></i></span>
        <span class="sk-top">${esc(s.topStr)}</span>
        <span class="sk-tag ${s.level}">${esc(s.tag)}</span>
      </button>`).join('');

    return `<div class="mv-screen">
      ${head('EVXL // OVERVIEW', '总览', 'OVERVIEW', ['黑青灰配色', `DATA ${d.collected !== '—' ? d.collected : 'SNAPSHOT'}`])}

      <div class="player-strip">
        <span class="p-ava" aria-hidden="true">${esc(d.ava)}</span>
        <div class="p-id">
          <b>${esc(d.name)}<span class="p-chip">${esc(String(d.tag).toUpperCase())}</span></b>
          <small>STEAMID ${esc(d.steam || '—')} · LV ${esc(d.lv || '—')}</small>
        </div>
        <div class="p-facts">
          <span class="p-fact"><b>${esc(d.cm360)}</b> cm/360</span>
          <span class="p-fact"><b>${esc(d.fps)}</b> FPS</span>
          <span class="p-fact"><b>${esc(d.scenes)}</b> 场</span>
          <span class="p-fact">采集 <b>${esc(d.collected)}</b></span>
        </div>
      </div>

      <div class="hero-grid">
        ${plate('hero cyan', `
          <div class="hero-in">
            <div class="hero-top">
              <span class="tag-black"><i></i><span class="tb-cn">峰值实力</span><span class="tb-sep">/</span><span class="tb-en">PEAK RATING</span></span>
              <span class="hero-idx">S·01 // SEASON 06</span>
            </div>
            <div class="hero-main">
              <div class="hero-num">${esc(d.peak)}<small>PTS</small></div>
              <div class="hero-ranks">
                <div class="hero-rank-big">${esc(d.rankB)}</div>
                <div class="hero-rank-meta">${esc(d.hrMeta || '—')}</div>
                <div class="hero-rank-meta">TOP <b>${esc(d.topPct || '—')}</b>${d.bestTop ? ` · 最佳 TOP <b>${esc(d.bestTop)}</b>` : ''}</div>
              </div>
            </div>
            <div class="hero-prog">
              <div class="prog-head"><span>下一档 <b>${esc(d.nextTier)}</b></span><span>还差 <b>${esc(d.gap)}</b> 分</span></div>
              ${seg9(d.segOn)}
            </div>
            <div class="hero-foot"><span>KEEP THE EDGE // AIM HIGHER</span><span class="barcode" aria-hidden="true"></span></div>
          </div>
        `)}

        ${plate('dark ladder-plate', `
          <div class="panel-head">
            <div><span class="p-kicker">名次阶梯 / RANK LADDER</span></div>
            <span class="p-tag">当前 ${esc(d.rankB)}</span>
          </div>
          <div class="ladder">
            <div class="ladder-line">
              <i class="ladder-fill" style="width:${d.ladderPos.toFixed(1)}%" aria-hidden="true"></i>
              <b class="ladder-mark" style="left:${d.ladderPos.toFixed(1)}%">${esc(d.rankB)}</b>
            </div>
            <div class="ladder-ticks"><span>#100</span><span>#1,000</span><span>#10,000</span><span>#100,000</span></div>
            <div class="ladder-dir"><span>← 更强</span><span>更弱 →</span></div>
          </div>
          <div class="ladder-stats">
            <div class="ls-cell"><span>中位名次</span><b>${esc(d.median)}</b><small>${esc(d.medianTop ? 'TOP ' + d.medianTop : '—')}</small></div>
            <div class="ls-cell"><span>最佳 TOP</span><b>${esc(d.bestTop || '—')}</b><small>PERSONAL BEST</small></div>
          </div>
          <div class="ladder-goal"><span>目标 <b>#1,000</b> · 差 ${esc(d.gap)} 分</span><button class="link-btn" type="button" data-mv-go="train">按下一步练 →</button></div>
        `)}
      </div>

      <div class="metric-grid">${metricHtml}</div>

      <div class="lower-grid">
        ${plate('dark train-panel', `
          <div class="panel-head">
            <div><span class="p-kicker">训练优先 / TRAIN NEXT</span><h2 class="panel-title">离下一档最近的场景</h2></div>
            <button class="link-btn" type="button" data-mv-go="train">打开训练页 →</button>
          </div>
          <div class="train-list">${trainHtml || '<div class="mv-empty-note">暂无推荐场景。</div>'}</div>
          <div class="train-note">
            ${d.note1 ? `<span>${esc(d.note1)}</span>` : ''}
            ${d.note2 ? `<span>${esc(d.note2)}</span>` : ''}
          </div>
        `)}

        ${plate('dark matrix-panel', `
          <div class="panel-head">
            <div><span class="p-kicker">能力快照 / 7 DOMAINS</span><h2 class="panel-title">领域强度</h2></div>
            <button class="link-btn" type="button" data-mv-go="skills">全部 7 领域 →</button>
          </div>
          <div class="sk-list">${matrixHtml || '<div class="mv-empty-note">暂无领域数据。</div>'}</div>
          <div class="matrix-foot">
            <span>${selSkill ? `已选 <b>${esc(selSkill.name)} · TOP ${esc(selSkill.topStr)} · #${esc(fmt(selSkill.rank, 0))} · 强度 ${esc(selSkill.strength)}</b>` : '暂无数据'}</span>
            <span>${selSkill ? '再点进入能力页 →' : '7 个领域'}</span>
          </div>
        `)}
      </div>

      ${renderBreakdown()}
    </div>`;
  }

  /* ============================================================
   * P0 · 玩家评分分解（Peak / Versatility / Experience / Average / Results）
   * 全部取 EVXL_APP.state 与公开 history 接口，指标含义与 EVXL 评级体系一致。
   * ========================================================== */
  function breakdownVal(kind, r) {
    if (!r) return '—';
    if (kind === 'peak') return fmt(r.value, 1);
    if (kind === 'versatility') return fmt(r.value, 3) + '%';
    if (kind === 'experience') return fmt(r.value, 0);
    if (kind === 'average') return fmt(r.value, 2);
    return '—';
  }

  function renderBreakdown() {
    const app = appState();
    const p = app.player || {};
    const ratings = p.ratings || {};
    const meta = app.meta || {};
    const hist = state.p0.history;
    const tab = state.p0.breakTab || 'peak';
    const tabs = [
      ['peak', 'Peak', '峰值实力', ratings.skill],
      ['versatility', 'Versatility', '全面性', ratings.versatility],
      ['experience', 'Experience', '经验总量', ratings.career],
      ['average', 'Average', '平均表现', ratings.consistency],
      ['results', 'Results', '成绩明细', null]
    ];
    const tabHtml = tabs.map(([k, en, cn, r]) => {
      const on = k === tab;
      const val = k === 'results' ? 'TOP' : breakdownVal(k, r);
      const top = r && r.topPercent != null ? `TOP ${r.topPercent < 1 ? r.topPercent.toFixed(2) : r.topPercent.toFixed(1)}%` : '';
      return `<button type="button" class="rating-tab${on ? ' is-on' : ''}" data-p0-break="${k}" aria-pressed="${on ? 'true' : 'false'}">
        <span class="rt-en">${esc(en)}</span>
        <b class="rt-val">${esc(val)}</b>
        <small class="rt-sub">${esc(cn)}${top ? ' · ' + esc(top) : ''}</small>
      </button>`;
    }).join('');

    let body = '';
    if (tab === 'peak') {
      const r = ratings.skill || {};
      const cn = r.inCountry || {};
      const latest = hist && hist.months && hist.months.length ? hist.months[hist.months.length - 1] : null;
      let partsHtml = '';
      if (!hist) {
        partsHtml = state.p0.histErr
          ? `<div class="rating-empty">历史接口暂不可用：${esc(state.p0.histErr)}</div>`
          : skPartsHtml();
      } else if (!latest || !latest.parts || !latest.parts.length) {
        partsHtml = '<div class="rating-empty">本月暂无 Peak 组成数据。</div>';
      } else {
        const rows = latest.parts.map((it) => {
          const id = String(it[0]);
          const pts = Number(it[1]) || 0;
          const sc = hist.scenarios && hist.scenarios[id];
          return { name: (sc && sc.name) || ('场景 #' + id), pts };
        }).filter((x) => x.pts > 0).sort((a, b) => b.pts - a.pts);
        const sum = rows.reduce((s, x) => s + x.pts, 0) || 1;
        const top = rows.slice(0, 8);
        const maxPts = top[0] ? top[0].pts : 1;
        partsHtml = `<div class="rating-list">
          ${top.map((x, i) => `<button type="button" class="rating-li is-link" data-mv-inspect="scenario" data-mv-scen-name="${esc(x.name)}" data-mv-scen-month="${esc(latest.month || '')}" data-mv-scen-pts="${esc(x.pts)}" title="查看 ${esc(x.name)} 的诊断与重练">
            <span class="rli-i">${pad2(i + 1)}</span>
            <span class="rli-name" title="${esc(x.name)}">${esc(x.name)}</span>
            <span class="rli-bar"><i style="width:${Math.max(4, Math.round(x.pts / maxPts * 100))}%"></i></span>
            <span class="rli-v"><b>${esc(fmt(x.pts, 2))}</b><small>${(x.pts / sum * 100).toFixed(1)}%</small></span>
            <span class="rli-go" aria-hidden="true">›</span>
          </button>`).join('')}
          <div class="rating-foot"><span>${esc(latest.month)} · 共 ${rows.length} 个计分场景 · 点场景看详情</span><button type="button" class="link-btn" data-mv-go="history">查看历史轨迹 →</button></div>
        </div>`;
      }
      body = `<div class="rating-cols">
        <div class="rating-stats">
          <div><span>GLOBAL 排名</span><b>#${esc(fmt(r.rank, 0))}</b><small>/ ${esc(fmt(r.population, 0))} · TOP ${esc(r.topPercent != null ? r.topPercent.toFixed(2) : '—')}%</small></div>
          <div><span>CN 排名</span><b>${cn.rank ? '#' + esc(fmt(cn.rank, 0)) : '—'}</b><small>${cn.population ? '/ ' + esc(fmt(cn.population, 0)) : '暂无地区数据'}</small></div>
          <div><span>当前分值</span><b>${esc(fmt(r.value, 2))}</b><small>PEAK RATING</small></div>
        </div>
        <div class="rating-detail"><p class="rating-dtitle">峰值构成 / TOP CONTRIBUTORS</p>${partsHtml}</div>
      </div>`;
    } else if (tab === 'versatility') {
      const r = ratings.versatility || {};
      const areas = (r.areas || []).slice().sort((a, b) => (a.topPercent || 999) - (b.topPercent || 999));
      const cn = r.inCountry || {};
      const rows = areas.map((a, i) => {
        const top = Number(a.topPercent) || 0;
        const strength = Math.max(6, Math.min(100, Math.round(100 * Math.exp(-top / 2.2))));
        const cnMeta = KIND_META[a.name];
        const label = cnMeta ? cnMeta[0] : a.name;
        return `<div class="rating-li">
          <span class="rli-i">${pad2(i + 1)}</span>
          <span class="rli-name">${esc(label)}${i === areas.length - 1 ? '<em>短板</em>' : ''}</span>
          <span class="rli-bar"><i style="width:${strength}%"></i></span>
          <span class="rli-v"><b>TOP ${esc(top.toFixed(2))}%</b><small>#${esc(fmt(a.rank, 0))}</small></span>
        </div>`;
      }).join('');
      body = `<div class="rating-cols">
        <div class="rating-stats">
          <div><span>GLOBAL 排名</span><b>#${esc(fmt(r.rank, 0))}</b><small>/ ${esc(fmt(r.population, 0))} · TOP ${esc(r.topPercent != null ? r.topPercent.toFixed(2) : '—')}%</small></div>
          <div><span>CN 排名</span><b>${cn.rank ? '#' + esc(fmt(cn.rank, 0)) : '—'}</b><small>${cn.population ? '/ ' + esc(fmt(cn.population, 0)) : '暂无地区数据'}</small></div>
          <div><span>覆盖领域</span><b>${areas.length}/6</b><small>${esc(r.status === 'complete' ? 'COMPLETE · 至少 ' + (r.minAreas || 4) + ' 领域' : (r.status || '—'))}</small></div>
        </div>
        <div class="rating-detail"><p class="rating-dtitle">六领域贡献 / SIX AREAS · 越靠前越强</p><div class="rating-list">${rows || '<div class="rating-empty">暂无领域数据。</div>'}</div></div>
      </div>`;
    } else if (tab === 'experience') {
      const r = ratings.career || {};
      const cn = r.inCountry || {};
      const lv = window.EVXL_CORE && window.EVXL_CORE.levelInfo ? window.EVXL_CORE.levelInfo(p, meta) : null;
      body = `<div class="rating-cols">
        <div class="rating-stats">
          <div><span>GLOBAL 排名</span><b>#${esc(fmt(r.rank, 0))}</b><small>/ ${esc(fmt(r.population, 0))} · TOP ${esc(r.topPercent != null ? r.topPercent.toFixed(2) : '—')}%</small></div>
          <div><span>CN 排名</span><b>${cn.rank ? '#' + esc(fmt(cn.rank, 0)) : '—'}</b><small>${cn.population ? '/ ' + esc(fmt(cn.population, 0)) : '暂无地区数据'}</small></div>
          <div><span>经验等级</span><b>LV ${lv ? lv.level : '—'}</b><small>${lv ? '距下一级 ' + fmt(lv.toNext, 0) + ' 分' : 'EXPERIENCE'}</small></div>
        </div>
        <div class="rating-detail"><p class="rating-dtitle">等级进度 / LEVEL PROGRESS</p>
          <div class="rating-level">
            <div class="rl-head"><span>LV ${lv ? lv.level : '—'}</span><span>LV ${lv ? lv.level + 1 : '—'}</span></div>
            <div class="rl-bar"><i style="width:${lv ? Math.max(2, Math.round(lv.progress * 100)) : 0}%"></i></div>
            <div class="rl-foot"><span>经验总量 ${esc(fmt(r.value, 2))}</span><span>${lv ? '本级 ' + fmt(lv.floor, 0) + ' → ' + fmt(lv.next, 0) : '—'}</span></div>
          </div>
          <p class="rating-note">Experience 由生涯成绩累计，等级按官方排名锚点换算；每升一级所需经验递增。</p>
        </div>
      </div>`;
    } else if (tab === 'average') {
      const r = ratings.consistency || {};
      const bands = (p.bands || []).slice().sort((a, b) => (Number(a.count) || 0) - (Number(b.count) || 0));
      const maxC = Math.max.apply(null, bands.map((b) => Number(b.count) || 0).concat([1]));
      const rows = bands.map((b) => `<div class="rating-li">
        <span class="rli-name">${esc(b.label)}</span>
        <span class="rli-bar"><i style="width:${Math.max(3, Math.round((Number(b.count) || 0) / maxC * 100))}%"></i></span>
        <span class="rli-v"><b>${esc(fmt(b.count, 0))}</b><small>场景</small></span>
      </div>`).join('');
      body = `<div class="rating-cols">
        <div class="rating-stats">
          <div><span>GLOBAL 排名</span><b>#${esc(fmt(r.rank, 0))}</b><small>/ ${esc(fmt(r.population, 0))} · TOP ${esc(r.topPercent != null ? r.topPercent.toFixed(2) : '—')}%</small></div>
          <div><span>平均表现</span><b>${esc(breakdownVal('average', r))}</b><small>AVERAGE PERFORMANCE</small></div>
          <div><span>最低样本</span><b>${esc(r.minScenarios || 20)}</b><small>已打场景达标</small></div>
        </div>
        <div class="rating-detail"><p class="rating-dtitle">表现分布 / PERFORMANCE BANDS</p><div class="rating-list">${rows || '<div class="rating-empty">暂无表现分布数据。</div>'}</div></div>
      </div>`;
    } else {
      const results = app.results || state.results || {};
      const rows = Array.isArray(results.rows) ? results.rows.slice() : [];
      const sorted = rows.map((r) => ({ name: r.name || '—', pts: Number(r.careerPoints) || 0, skillPts: Number(r.skillPoints) || 0 }))
        .filter((r) => r.pts > 0).sort((a, b) => b.pts - a.pts);
      const sum = sorted.reduce((s, x) => s + x.pts, 0) || 1;
      const maxPts = sorted[0] ? sorted[0].pts : 1;
      const top = sorted.slice(0, 8);
      const list = top.map((x, i) => `<button type="button" class="rating-li is-link" data-mv-inspect="scenario" data-mv-scen-name="${esc(x.name)}" title="查看 ${esc(x.name)} 的诊断与重练">
        <span class="rli-i">${pad2(i + 1)}</span>
        <span class="rli-name" title="${esc(x.name)}">${esc(x.name)}</span>
        <span class="rli-bar"><i style="width:${Math.max(4, Math.round(x.pts / maxPts * 100))}%"></i></span>
        <span class="rli-v"><b>${esc(fmt(x.pts, 1))}</b><small>${(x.pts / sum * 100).toFixed(1)}%</small></span>
        <span class="rli-go" aria-hidden="true">›</span>
      </button>`).join('');
      body = `<div class="rating-cols">
        <div class="rating-stats">
          <div><span>场景数</span><b>${rows.length}</b><small>有成绩的场景</small></div>
          <div><span>生涯点数</span><b>${esc(fmt(sum, 0))}</b><small>CAREER POINTS</small></div>
          <div><span>头部集中度</span><b>${top.length ? ((top[0].pts / sum) * 100).toFixed(1) : '0.0'}%</b><small>最高单项占比</small></div>
        </div>
        <div class="rating-detail"><p class="rating-dtitle">成绩贡献 / TOP RESULTS</p>
          <div class="rating-list">${list || '<div class="rating-empty">暂无成绩数据。</div>'}
          <div class="rating-foot"><span>按生涯点数排序 · 完整表见成绩页</span><button type="button" class="link-btn" data-mv-go="results">打开成绩页 →</button></div></div>
        </div>
      </div>`;
    }

    return plate('dark rating-panel', `
      <div class="panel-head rating-head">
        <div><h2 class="panel-title">五项指标拆解</h2></div>
        <span class="p-tag">EVXL RATINGS</span>
      </div>
      <div class="rating-tabs">${tabHtml}</div>
      ${body}
    `);
  }

  /* ============================================================
   * P0 · EVXL 公开评分接口（榜单 / 场景价值 / 成绩 / 历史）
   * 复用 app.js 已探测的数据通道 state.api.base；POST 用于玩家历史接口。
   * ========================================================== */
  function p0Base() {
    const api = appState().api || {};
    return String(api.base || '/api').replace(/\/$/, '');
  }
  async function p0Get(path, params) {
    const qs = new URLSearchParams();
    for (const k in params || {}) if (params[k] != null && params[k] !== '') qs.set(k, String(params[k]));
    const url = p0Base() + path + (qs.toString() ? '?' + qs.toString() : '');
    const res = await fetch(url, { headers: { accept: 'application/json' }, cache: 'no-store' });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }
  async function p0Post(path, body) {
    const opts = {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(body || {}),
      cache: 'no-store'
    };
    let res = await fetch(p0Base() + path, opts);
    /* 网页版（Netlify）上浏览器对 POST 必带 Origin（https://evxl-ratings.netlify.app），
       上游 api.evxl.app 的 Origin 白名单只放行 beta.evxl.app → 403 Origin not allowed。
       403 时改走 Netlify Function 跳板（服务端转发、不带 Origin，见 deploy/netlify/functions/p0-relay.mjs）。
       没部署跳板的站点（GitHub Pages / 本地）拿不到 x-evxl-relay 响应头 → 维持原 403 报错，不掩盖问题。 */
    if (res.status === 403) {
      try {
        const relay = await fetch('/.netlify/functions/p0-relay?path=' + encodeURIComponent(path), opts);
        if (relay.headers.get('x-evxl-relay') === '1') res = relay;
      } catch (e) {}
    }
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }
  function ensureHistory() {
    const p0 = state.p0;
    if (p0.history || p0.histLoading || p0.histErr) return;
    const pid = appState().cfg && appState().cfg.playerId ? String(appState().cfg.playerId) : '';
    const player = appState().player || {};
    const id = pid || String(player.playerId || '');
    if (!id) return;
    p0.histLoading = true;
    p0.histErr = '';
    p0Post('/ratings/kovaaks/player/history', { playerId: id }).then((j) => {
      p0.histLoading = false;
      if (j && Array.isArray(j.months)) {
        p0.history = j;
        p0.histErr = '';
        p0.histMonth = j.months.length ? j.months[j.months.length - 1].month : '';
        state.sig.history = '';
        state.sig.overview = '';
      } else {
        p0.histErr = '返回数据为空';
      }
      schedule();
    }).catch((e) => {
      p0.histLoading = false;
      p0.histErr = String((e && e.message) || e);
      state.sig.history = '';
      state.sig.overview = '';
      schedule();
    });
  }
  function scoreLb(kind, scope, page) {
    const max = 50;
    const q = page == null ? 0 : page;
    const p0 = state.p0;
    const key = kind + '|' + (scope || '') + '|' + q;
    const cache = p0.lbCache || (p0.lbCache = {});
    const loading = p0.lbLoading || (p0.lbLoading = {});
    const errs = p0.lbErr || (p0.lbErr = {});
    if (cache[key] || loading[key] || errs[key]) return;
    loading[key] = true;
    errs[key] = '';
    p0Get('/ratings/kovaaks/leaderboard', { kind: kind, country: scope || undefined, page: q, max: max }).then((j) => {
      loading[key] = false;
      cache[key] = j || null;
      if (!j) errs[key] = '没有返回数据';
      state.sig.rankings = '';
      schedule();
    }).catch((e) => {
      loading[key] = false;
      errs[key] = String((e && e.message) || e);
      state.sig.rankings = '';
      schedule();
    });
  }
  function ensureScenariosData() {
    const p0 = state.p0;
    if (p0.scenarios || p0.scenLoading || p0.scenErr) return;
    p0.scenLoading = true;
    p0.scenErr = '';
    p0Get('/ratings/kovaaks/scenarios', {}).then((j) => {
      p0.scenLoading = false;
      if (j && Array.isArray(j.rows) && Array.isArray(j.columns)) {
        const col = {};
        j.columns.forEach((c, i) => { col[c] = i; });
        p0.scenarios = { col: col, rows: j.rows };
      } else {
        p0.scenErr = '场景数据为空';
      }
      state.sig.rankings = '';
      schedule();
    }).catch((e) => {
      p0.scenLoading = false;
      p0.scenErr = String((e && e.message) || e);
      state.sig.rankings = '';
      schedule();
    });
  }
  function topKeyNow() {
    const p0 = state.p0;
    return (p0.topQ || '') + '|' + (p0.topScenQ || '') + '|' + (p0.topPage || 0);
  }
  function ensureTopData() {
    const p0 = state.p0;
    const key = topKeyNow();
    if ((p0.top && p0.top.key === key) || p0.topLoading) return;
    if (p0.topErr && p0.topErrKey === key) return;
    p0.topLoading = true;
    p0.topErr = '';
    p0.topErrKey = '';
    p0Get('/ratings/kovaaks/top-scores', {
      page: p0.topPage || 0, max: 20,
      scenarioSearch: p0.topScenQ || undefined,
      usernameSearch: p0.topQ || undefined
    }).then((j) => {
      p0.topLoading = false;
      p0.top = { key: key, data: j || null };
      if (!j) p0.topErr = '没有返回数据';
      state.sig.rankings = '';
      schedule();
    }).catch((e) => {
      p0.topLoading = false;
      p0.topErr = String((e && e.message) || e);
      p0.topErrKey = key;
      state.sig.rankings = '';
      schedule();
    });
  }
  function ensureRankingsData() {
    const p0 = state.p0;
    if (p0.tab === 'ratings') scoreLb(p0.kind, p0.scope, p0.page);
    else if (p0.tab === 'scenarios' || p0.tab === 'values') ensureScenariosData();
    else if (p0.tab === 'top') ensureTopData();
  }

  const P0_KINDS = [
    ['skill', 'Peak', '峰值实力'],
    ['versatility', 'Versatility', '全面性'],
    ['career', 'Experience', '经验总量'],
    ['consistency', 'Average', '平均表现']
  ];
  const P0_SKILLS = [
    ['static_clicking', '静态点击'], ['dynamic_clicking', '动态点击'],
    ['reactive_tracking', '反应追踪'], ['precise_tracking', '精准追踪'],
    ['speed_switching', '速度转火'], ['evasive_switching', '精确转火']
  ];
  const P0_ACTIONS = { clicking: '点击', tracking: '追踪', switching: '转火' };
  const p0FmtVal = (kind, v) => {
    if (v == null) return '—';
    if (kind === 'versatility') {
      const a = Math.abs(Number(v) || 0);
      const d = a === 0 ? 0 : a < 0.001 ? 5 : a < 0.01 ? 4 : 3;
      return fmt(v, d) + '%';
    }
    if (kind === 'consistency') return fmt(v, 2);
    return fmt(v, 1);
  };
  const p0TopPct = (rank, pop) => (rank > 0 && pop > 0 ? (rank / pop * 100) : null);
  const p0PctTxt = (p) => (p == null ? '—' : (p < 1 ? p.toFixed(2) : p.toFixed(1)) + '%');

  /* ============================================================
   * P0 · 历史轨迹（玩家历史接口：月度记录 / 趋势 / Peak 构成 / 六领域）
   * ========================================================== */
  function svgLine(points, invert, selMonth) {
    if (!points || !points.length) return '';
    if (points.length === 1) points = points.concat(points);
    const W = 640, H = 150, PX = 8, PY = 12;
    const vals = points.map((p) => p.v);
    let lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
    if (lo === hi) { lo -= 1; hi += 1; }
    const xy = points.map((p, i) => {
      const x = PX + (i / (points.length - 1)) * (W - PX * 2);
      const n = (p.v - lo) / (hi - lo);
      const y = invert ? PY + n * (H - PY * 2) : H - PY - n * (H - PY * 2);
      return [x.toFixed(1), y.toFixed(1)];
    });
    const line = xy.map((p, i) => (i ? 'L' : 'M') + p[0] + ' ' + p[1]).join(' ');
    const last = xy[xy.length - 1];
    const area = line + ' L' + last[0] + ' ' + (H - 2) + ' L' + xy[0][0] + ' ' + (H - 2) + ' Z';
    const dots = points.map((p, i) => {
      const on = selMonth && p.m === selMonth;
      return `<g>
        <circle cx="${xy[i][0]}" cy="${xy[i][1]}" r="9" fill="rgba(0,0,0,0)" pointer-events="all" style="cursor:pointer" data-p0-hpoint="${esc(p.m || '')}"><title>${esc(p.m || '')}${p.v != null ? ' · ' + esc(fmt(p.v, 2)) : ''}</title></circle>
        <circle class="hist-dot${on ? ' is-on' : ''}" cx="${xy[i][0]}" cy="${xy[i][1]}" r="${on ? 3.4 : 1.7}" fill="#00727B" fill-opacity="${on ? 1 : .38}" pointer-events="none"></circle>
      </g>`;
    }).join('');
    return `<svg class="hist-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-hidden="true">
      <path class="hist-area" d="${area}" fill="rgba(0,114,123,.16)"></path>
      <path class="hist-line" d="${line}" fill="none" stroke="#00727B" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"></path>
      ${dots}
    </svg>`;
  }

  function renderHistory() {
    const p0 = state.p0;
    const hist = p0.history;
    const headHtml = head('EVXL // HISTORY', '历史轨迹', 'HISTORY', ['EVXL HISTORY', hist ? (hist.months || []).length + ' 个月' : '公开接口'], '按月回看 Peak、全面性与六领域贡献。');
    if (!hist && !p0.histErr) return skHistoryPage(headHtml);
    if (!hist) {
      return `<div class="mv-screen">${headHtml}
        ${plate('dark p0-state', `<span class="p-kicker">CAREER ARCHIVE / 历史数据</span>
          <div class="p0-state-body"><b>历史数据加载失败</b><span>${esc(p0.histErr)}</span><button type="button" class="bm-dcopy" data-p0-hist-retry>重新加载</button></div>`)}
      </div>`;
    }
    const allMonths = (hist.months || []).slice().sort((a, b) => String(a.month).localeCompare(String(b.month)));
    const months = allMonths.filter((m) => m && (m.peak || m.versatility || m.scenarios));
    const latest = months[months.length - 1] || null;
    const prev = months[months.length - 2] || null;
    if (!latest) return `<div class="mv-screen">${headHtml}${plate('dark p0-state', '<div class="p0-state-body"><b>还没有月度历史</b><span>evxl 的月度记录里还没返回任何月份的数据。等它更新，或重新加载试试。</span><button type="button" class="bm-dcopy" data-p0-hist-retry>重新加载</button></div>')}</div>`;
    const selMonth = allMonths.find((m) => m.month === p0.histMonth) || latest;
    const selIdx = months.indexOf(selMonth);
    const prevSel = selIdx > 0 ? months[selIdx - 1] : null;
    const peakSeries = months.filter((m) => m.peak && Number.isFinite(Number(m.peak.value))).map((m) => ({ m: m.month, v: Number(m.peak.value) }));
    const versSeries = months.filter((m) => m.versatility && Number.isFinite(Number(m.versatility.value))).map((m) => ({ m: m.month, v: Number(m.versatility.value) }));
    const peakRankSeries = months.filter((m) => m.peak && m.peak.rank).map((m) => ({ m: m.month, v: Number(m.peak.rank) }));
    const versRankSeries = months.filter((m) => m.versatility && m.versatility.rank).map((m) => ({ m: m.month, v: Number(m.versatility.rank) }));

    const peakTop = (m) => (m && m.peak && m.peak.population ? p0TopPct(m.peak.rank, m.peak.population) : p0TopPct(latest.peak && latest.peak.rank, latest.peak && latest.peak.population));
    const versTop = (m) => (m && m.versatility && m.versatility.population ? p0TopPct(m.versatility.rank, m.versatility.population) : null);
    const peakVal = latest.peak ? fmt(latest.peak.value, 0) : '—';
    const peakRank = latest.peak && latest.peak.rank ? '#' + fmt(latest.peak.rank, 0) : '—';
    const versVal = latest.versatility ? fmt(latest.versatility.value, 3) + '%' : '—';
    const versRank = latest.versatility && latest.versatility.rank ? '#' + fmt(latest.versatility.rank, 0) : '—';
    const monthDelta = prev ? latest.scenarios - prev.scenarios : null;

    /* 四张指标卡统一用纸灰卡面：同一层级不再混用深/浅两种底 */
    const metricCard = (label, val, sub) => plate('light hist-metric', `
      <span class="hm-lab">${esc(label)}</span>
      <b class="hm-val">${esc(val)}</b>
      <div class="hm-sub">${esc(sub || '')}</div>`);

    const chartPlate = (title, series, cur, curSub, rankSeries, rankLabel) => {
      const vals = series.map((p) => p.v);
      const min = vals.length ? Math.min.apply(null, vals) : null;
      const max = vals.length ? Math.max.apply(null, vals) : null;
      const rvals = rankSeries.map((p) => p.v);
      const rmin = rvals.length ? Math.min.apply(null, rvals) : null;
      const rcur = rvals.length ? rvals[rvals.length - 1] : null;
      const first = series[0] ? series[0].m : '—';
      const last = series[series.length - 1] ? series[series.length - 1].m : '—';
      return plate('light hist-chart', `
        <div class="hc-top">
          <div><h2 class="panel-title">${esc(title)}</h2></div>
          <div class="hc-cur"><b>${esc(cur)}</b><small>${esc(curSub)}</small></div>
        </div>
        <div class="hc-svg">${svgLine(series, false, selMonth.month) || '<div class="rating-empty">暂无趋势数据</div>'}</div>
        <div class="hc-axis"><span>${esc(first)}</span><span>${min != null ? '低 ' + esc(fmt(min, 1)) + ' · 高 ' + esc(fmt(max, 1)) : '—'}</span><span>${esc(last)}</span></div>
        <div class="hc-rank"><span>${esc(rankLabel)}</span><span>最佳 <b>${rmin != null ? '#' + esc(fmt(rmin, 0)) : '—'}</b> · 当前 <b>${rcur != null ? '#' + esc(fmt(rcur, 0)) : '—'}</b></span></div>
      `);
    };

    const rows = months.slice().reverse().map((m) => {
      const pk = m.peak || {};
      const vr = m.versatility || {};
      const on = m.month === selMonth.month;
      const prevM = months[months.indexOf(m) - 1];
      const d = prevM ? (m.scenarios - prevM.scenarios) : null;
      const dTxt = d == null ? '' : (d > 0 ? '+' + d : String(d));
      return `<button type="button" class="hist-mrow${on ? ' is-on' : ''}" data-p0-hmonth="${esc(m.month)}" aria-pressed="${on ? 'true' : 'false'}">
        <span class="hm-m">${esc(m.month)}</span>
        <span class="hm-sc">${esc(fmt(m.scenarios, 0))}${dTxt ? `<em class="${d > 0 ? 'up' : 'down'}">${esc(dTxt)}</em>` : ''}</span>
        <span class="hm-peak">${pk.value != null ? fmt(pk.value, 0) : '—'}</span>
        <span class="hm-rank">${pk.rank ? '#' + fmt(pk.rank, 0) : '—'}</span>
        <span class="hm-vers">${vr.value != null ? fmt(vr.value, 3) : '—'}</span>
      </button>`;
    }).join('');

    const areas = Array.isArray(hist.areas) ? hist.areas : [];
    const selAreas = areas.map((a, i) => {
      const id = Array.isArray(a) ? a[0] : a.id;
      const en = Array.isArray(a) ? a[1] : a.name;
      const raw = selMonth.areas && selMonth.areas[i] != null ? Number(selMonth.areas[i]) : null;
      const meta = KIND_META[en] || [];
      const label = meta[0] || en || id;
      const strength = raw == null ? 0 : Math.max(5, Math.min(100, Math.round(100 * Math.exp(-raw / 2.2))));
      return `<div class="hist-area">
        <span class="ha-nm">${esc(label)}</span>
        <span class="ha-bar"><i style="width:${strength}%"></i></span>
        <b>${raw == null ? '—' : 'TOP ' + (raw < 1 ? raw.toFixed(2) : raw.toFixed(1)) + '%'}</b>
      </div>`;
    }).join('');

    let partsHtml = '<div class="rating-empty">该月暂无 Peak 构成数据。</div>';
    if (selMonth.parts && selMonth.parts.length) {
      const parts = selMonth.parts.map((it) => {
        const id = String(it[0]), pts = Number(it[1]) || 0;
        const sc = hist.scenarios && hist.scenarios[id];
        return { name: (sc && sc.name) || ('场景 #' + id), pts: pts };
      }).filter((x) => x.pts > 0).sort((a, b) => b.pts - a.pts);
      const sum = parts.reduce((s, x) => s + x.pts, 0) || 1;
      const maxP = parts[0] ? parts[0].pts : 1;
      partsHtml = `<div class="rating-list hist-parts">
        ${parts.slice(0, 10).map((x, i) => `<button type="button" class="rating-li is-link" data-mv-inspect="scenario" data-mv-scen-name="${esc(x.name)}" data-mv-scen-month="${esc(selMonth.month)}" data-mv-scen-pts="${esc(x.pts)}" title="查看 ${esc(x.name)} 的诊断与训练入口">
          <span class="rli-i">${pad2(i + 1)}</span>
          <span class="rli-name" title="${esc(x.name)}">${esc(x.name)}</span>
          <span class="rli-bar"><i style="width:${Math.max(4, Math.round(x.pts / maxP * 100))}%"></i></span>
          <span class="rli-v"><b>${esc(fmt(x.pts, 2))}</b><small>${(x.pts / sum * 100).toFixed(1)}%</small></span>
          <span class="rli-go" aria-hidden="true">›</span>
        </button>`).join('')}
      </div>
      <div class="hist-parts-foot">Top ${Math.min(10, parts.length)} / 共 ${parts.length} 个计分场景 · 点场景查看诊断与重练 · 构成合计 ${esc(fmt(sum, 1))}</div>`;
    }

    const selPeak = selMonth.peak || {};
    const selVers = selMonth.versatility || {};
    const chips = [`${months.length} 个月`, `最近 ${latest.month}`, `场景 ${fmt(latest.scenarios, 0)}`, `Peak ${peakRank}`];
    return `<div class="mv-screen">
      ${head('EVXL // HISTORY', '历史轨迹', 'HISTORY', chips, '按月回看 Peak、全面性与六领域贡献。')}
      <div class="hist-metrics">
        ${metricCard('Peak 分值', peakVal, peakRank + ' · TOP ' + p0PctTxt(peakTop(latest)))}
        ${metricCard('全面性', versVal, versRank + ' · TOP ' + p0PctTxt(versTop(latest)))}
        ${metricCard('已打场景', fmt(latest.scenarios, 0), monthDelta == null ? '本月' : (monthDelta >= 0 ? '+' : '') + monthDelta + ' vs 上月')}
        ${metricCard('记录跨度', String(months.length), '个月 · ' + months[0].month + ' → ' + latest.month)}
      </div>
      <div class="hist-charts">
        ${chartPlate('Peak 走势 · 月峰值', peakSeries, peakVal, '当前 ' + peakRank, peakRankSeries, 'Peak 名次（越低越好）')}
        ${chartPlate('全面性走势 · 月数值', versSeries, versVal, '当前 ' + versRank, versRankSeries, '全面性名次（越低越好）')}
      </div>
      <div class="hist-grid">
        ${plate('dark hist-table', `
          <div class="panel-head">
            <div><span class="p-kicker">MONTHLY RECORDS / 月度记录</span><h2 class="panel-title">按月回放</h2></div>
            <span class="p-tag">${months.length} 个月</span>
          </div>
          <div class="hist-mhead"><span>月份</span><span>场景</span><span>Peak 分</span><span>名次</span><span>全面性</span></div>
          <div class="hist-mlist">${rows}</div>
        `)}
        ${plate('light hist-detail', `
          <div class="panel-head">
            <div><span class="p-kicker ink">SELECTED MONTH / 月度拆解</span><h2 class="panel-title">${esc(selMonth.month)}</h2></div>
            <span class="chip is-ink">${esc(fmt(selMonth.scenarios, 0))} 场景</span>
          </div>
          <div class="hd-stats">
            <div><span>Peak 分值</span><b>${esc(selPeak.value != null ? fmt(selPeak.value, 1) : '—')}</b><small>${selPeak.rank ? '#' + esc(fmt(selPeak.rank, 0)) + ' / ' + esc(fmt(selPeak.population, 0)) : '—'}</small></div>
            <div><span>全面性</span><b>${esc(selVers.value != null ? fmt(selVers.value, 3) + '%' : '—')}</b><small>${selVers.rank ? '#' + esc(fmt(selVers.rank, 0)) + ' / ' + esc(fmt(selVers.population, 0)) : '—'}</small></div>
          </div>
          <p class="rating-dtitle">六领域 Top%（当月）</p>
          <div class="hist-areas">${selAreas || '<div class="rating-empty">暂无领域数据。</div>'}</div>
          <p class="rating-dtitle">Peak 构成 / 当月贡献 Top 场景</p>
          ${partsHtml}
        `)}
      </div>
    </div>`;
  }

  /* ============================================================
   * P0 · 榜单中心（评级榜 / 场景榜 / 场景价值 / 最有价值成绩）
   * ========================================================== */
  function sceneRowFields(col, row) {
    return {
      name: row[col.name], leaderboardId: row[col.leaderboardId], players: Number(row[col.players]) || 0,
      value: Number(row[col.value]) || 0, pointsForFirst: Number(row[col.pointsForFirst]) || 0,
      medianPoints: Number(row[col.medianPoints]) || 0, top10Points: Number(row[col.top10Points]) || 0,
      top1Points: Number(row[col.top1Points]) || 0, skills: row[col.skills] || [], actions: row[col.actions] || [],
      benchmarks: row[col.benchmarks] || []
    };
  }

  function renderRankings() {
    const p0 = state.p0;
    const app = appState();
    const tabNames = { ratings: '评级榜', scenarios: '场景榜', values: '场景价值', top: '最有价值成绩' };
    const tabEn = { ratings: 'PLAYER RATINGS', scenarios: 'SCENARIO PLAYS', values: 'SCENARIO VALUES', top: 'TOP RESULTS' };
    const tabs = [
      ['ratings', '评级榜', 'RATINGS'],
      ['scenarios', '场景榜', 'SCENARIOS'],
      ['values', '场景价值', 'VALUES'],
      ['top', '最有价值成绩', 'TOP RESULTS']
    ].map(([k, cn, en]) => `<button type="button" class="p0-tab${p0.tab === k ? ' is-on' : ''}" data-p0-tab="${k}" aria-pressed="${p0.tab === k ? 'true' : 'false'}"><b>${cn}</b><span>${en}</span></button>`).join('');
    const headChips = ['EVXL API', 'KOVAAK\'S', tabNames[p0.tab] || '榜单'];
    let body = '';

    if (p0.tab === 'ratings') {
      const kindMeta = P0_KINDS.find((k) => k[0] === p0.kind) || P0_KINDS[0];
      const page = p0.page || 0;
      const key = p0.kind + '|' + (p0.scope || '') + '|' + page;
      const res = p0.lbCache ? p0.lbCache[key] : null;
      const loading = p0.lbLoading && p0.lbLoading[key];
      const err = p0.lbErr && p0.lbErr[key];
      const me = (app.player && app.player.ratings && app.player.ratings[p0.kind]) || null;
      const meLoc = me && p0.scope === 'cn' && me.inCountry ? me.inCountry : me;
      const meRank = meLoc ? meLoc.rank : null;
      const mePop = meLoc ? meLoc.population : null;
      const kindBtns = P0_KINDS.map(([k, en, cn]) => `<button type="button" class="p0-fbtn${p0.kind === k ? ' is-on' : ''}" data-p0-kind="${k}" aria-pressed="${p0.kind === k ? 'true' : 'false'}"><b>${cn}</b><span>${en}</span></button>`).join('');
      const scopeBtns = [['', '全球'], ['cn', '中国']].map(([k, label]) => `<button type="button" class="p0-fbtn is-scope${p0.scope === k ? ' is-on' : ''}" data-p0-scope="${k}" aria-pressed="${p0.scope === k ? 'true' : 'false'}">${label}</button>`).join('');
      const meVal = me ? p0FmtVal(p0.kind, me.value) : '—';
      const meStrip = me ? `<div class="p0-me">
        <span class="p0-me-tag"><span class="pm-full">我的位置</span><span class="pm-short">我</span></span>
        <b>${esc(meVal)}</b>
        <span class="p0-me-rank">${meRank ? '#' + esc(fmt(meRank, 0)) : '—'}${mePop ? ' / ' + esc(fmt(mePop, 0)) : ''}</span>
        <span class="p0-me-top">${meRank && mePop ? 'TOP ' + esc(p0PctTxt(p0TopPct(meRank, mePop))) : ''}</span>
        ${meRank ? `<button type="button" class="bm-dcopy" data-p0-locate>定位到我</button>` : ''}
      </div>` : '';
      const headRow = `<div class="p0-rhead"><span>#</span><span>玩家</span><span>${esc(kindMeta[1])}</span><span>场景</span></div>`;
      let table = '';
      if (!res) {
        table = err
          ? `<div class="p0-state-body"><b>榜单加载失败</b><span>${esc(err)}</span><button type="button" class="bm-dcopy" data-p0-retry>重新加载</button></div>`
          : `<div class="p0-skel p0-skel-rank" role="status" aria-label="正在加载评级榜"><span class="sk-sr">正在加载评级榜…</span><div class="p0-rhead-wrap">${headRow}</div><div class="p0-rlist">${skRatingRows(50)}</div>${skPager()}</div>`;
      } else {
        const rows = Array.isArray(res.rows) ? res.rows : [];
        const maxPos = res.total || res.population || 0;
        const pages = Math.max(1, Math.ceil(maxPos / 50));
        const isCn = p0.scope === 'cn';
        const popTop = isCn ? (res.total || res.population) : res.population;
        const rowHtml = rows.map((r) => {
          const isMe = app.player && String(r.steamId) === String(app.player.playerId || app.player.steamId || (app.cfg && app.cfg.playerId));
          const pos = isCn && r.place != null ? r.place : r.position;
          const rankN = isCn && r.place != null ? r.place : r.rank;
          const top = p0TopPct(rankN, popTop);
          const sub = r.detail && r.detail.weakest ? '短板 ' + r.detail.weakest : (r.scenarios ? r.scenarios + ' 场景' : '');
          const delta = r.newer && r.newer.rank && r.position ? (r.newer.rank < r.rank ? '↑' : r.newer.rank > r.rank ? '↓' : '') : '';
          return `<button type="button" class="p0-lrow${isMe ? ' is-me' : ''}" data-mv-player="${esc(r.steamId || '')}" data-mv-name="${esc(r.name || '')}" data-mv-inspect="player" data-mv-kind="${esc(p0.kind)}" data-mv-pos="${esc(fmt(pos, 0))}" data-mv-val="${esc(p0FmtVal(p0.kind, r.value))}" data-mv-top="${top != null ? esc(p0PctTxt(top)) : ''}" data-mv-scen="${esc(fmt(r.scenarios, 0))}" data-mv-country="${esc(r.country || '')}" title="查看 ${esc(r.name || '玩家')} 的玩家信息">
            <span class="p0-pos">${esc(fmt(pos, 0))}</span>
            <span class="p0-player">
              <b title="${esc(r.name || '')}">${esc(r.name || '—')}${r.country ? `<em>${esc(String(r.country).toUpperCase())}</em>` : ''}</b>
              <small>${esc(sub)}${delta ? ' · ' + delta : ''}</small>
            </span>
            <span class="p0-val"><b>${esc(p0FmtVal(p0.kind, r.value))}</b>${top != null ? `<small>TOP ${esc(p0PctTxt(top))}</small>` : ''}</span>
            <span class="p0-extra">${esc(fmt(r.scenarios, 0))}</span>
          </button>`;
        }).join('');
        table = `<div class="p0-rhead-wrap">${headRow}</div><div class="p0-rlist">${rowHtml || '<div class="rating-empty">当前页没有数据。</div>'}</div>
          <div class="p0-pager">
            <span>第 ${esc(fmt(page + 1, 0))} / ${esc(fmt(pages, 0))} 页 · 共 ${esc(fmt(maxPos, 0))} 人</span>
            <div><button type="button" class="bm-dcopy" data-p0-page="0" ${page <= 0 ? 'disabled' : ''}>首页</button><button type="button" class="bm-dcopy" data-p0-page="${page - 1}" ${page <= 0 ? 'disabled' : ''}>上一页</button><button type="button" class="bm-dcopy" data-p0-page="${page + 1}" ${page >= pages - 1 ? 'disabled' : ''}>下一页</button></div>
          </div>`;
      }
      body = `<div class="p0-filters">
          <div class="p0-fgroup">${kindBtns}</div>
          <div class="p0-fgroup is-scope">${scopeBtns}</div>
        </div>
        ${meStrip}
        ${plate('dark p0-list-plate', `<div class="panel-head"><div><span class="p-kicker">LEADERBOARD / 评级榜</span><h2 class="panel-title">${esc(kindMeta[2])} · ${esc(kindMeta[1])}</h2></div><span class="p-tag">TOP 50</span></div>${table}`)}`;
    } else if (p0.tab === 'scenarios' || p0.tab === 'values') {
      ensureScenariosData();
      const isVal = p0.tab === 'values';
      const sortKey = isVal ? 'value' : (p0.scenSort || 'players');
      const data = p0.scenarios;
      const skillBtns = [['', '全部'], ...P0_SKILLS].map(([id, label]) => `<button type="button" class="bm-dfilter${p0.scenSkill === id ? ' is-on' : ''}" data-p0-scenskill="${id}">${label}</button>`).join('');
      const sortBtns = isVal ? '' : `<div class="p0-fgroup is-sort"><button type="button" class="bm-dfilter${sortKey === 'players' ? ' is-on' : ''}" data-p0-scensort="players">玩家数</button><button type="button" class="bm-dfilter${sortKey === 'medianPoints' ? ' is-on' : ''}" data-p0-scensort="medianPoints">中位分</button><button type="button" class="bm-dfilter${sortKey === 'top1Points' ? ' is-on' : ''}" data-p0-scensort="top1Points">Top1% 分</button></div>`;
      const scToolsHtml = `<div class="p0-sc-tools">
            <input class="p0-search" type="search" data-p0-scenq placeholder="搜索场景名 / 基准名…" value="${esc(p0.scenQ || '')}" autocomplete="off">
            <div class="p0-skillbar">${skillBtns}</div>
            ${sortBtns}
          </div>`;
      const scHeadHtml = `<div class="p0-schead"><span>#</span><span>场景</span><span>${isVal ? '价值' : '玩家数'}</span><span>${isVal ? '首位分' : '中位分'}</span><span>Top 1%</span><span></span></div>`;
      let bodyInner = '';
      if (!data) {
        bodyInner = p0.scenErr
          ? `<div class="p0-state-body"><b>场景数据加载失败</b><span>${esc(p0.scenErr)}</span><button type="button" class="bm-dcopy" data-p0-retry>重新加载</button></div>`
          : `${scToolsHtml}
          <div class="p0-sc-meta is-skel" aria-hidden="true"><span class="sk sk-meta"></span><span class="sk sk-meta is-short"></span></div>
          ${scHeadHtml}
          <div class="p0-sclist p0-skel-list" role="status" aria-label="${isVal ? '正在加载场景价值数据' : '正在加载场景榜数据'}"><span class="sk-sr">正在加载 3,000+ 场景数据…</span>${skSceneRows(20)}</div>
          ${skPager()}`;
      } else {
        const col = data.col;
        const q = (p0.scenQ || '').trim().toLowerCase();
        let rows = data.rows.map((r) => sceneRowFields(col, r));
        if (p0.scenSkill) rows = rows.filter((r) => (r.skills || []).indexOf(p0.scenSkill) >= 0);
        if (q) rows = rows.filter((r) => String(r.name).toLowerCase().includes(q) || (r.benchmarks || []).some((b) => String(b).toLowerCase().includes(q)));
        rows.sort((a, b) => (b[sortKey] || 0) - (a[sortKey] || 0) || String(a.name).localeCompare(String(b.name)));
        const pageSize = 20;
        const pages = Math.max(1, Math.ceil(rows.length / pageSize));
        const page = Math.max(0, Math.min(pages - 1, p0.scenPage || 0));
        if (page !== p0.scenPage) p0.scenPage = page;
        const start = page * pageSize;
        const slice = rows.slice(start, start + pageSize);
        const list = slice.map((r, i) => {
          const rank = start + i + 1;
          const skillTxt = (r.skills || []).map((id) => (P0_SKILLS.find((s) => s[0] === id) || [id, id])[1]).join(' · ');
          const valCell = isVal
            ? `<span class="p0-v-main"><b>${esc(fmt(r.value, 2))}</b><small>价值</small></span>`
            : `<span class="p0-v-main"><b>${esc(fmt(r.players, 0))}</b><small>玩家</small></span>`;
          return `<div class="p0-scrow">
            <span class="p0-pos">${rank}</span>
            <button type="button" class="p0-scname is-link" data-mv-inspect="scenario" data-mv-scen-name="${esc(r.name)}" title="查看 ${esc(r.name)} 的场景详情"><b title="${esc(r.name)}">${esc(r.name)}</b><small>${esc(skillTxt || '—')}${r.benchmarks && r.benchmarks.length ? ' · ' + esc(r.benchmarks.length) + ' 个基准' : ''}</small></button>
            ${valCell}
            <span class="p0-v-sub"><b>${isVal ? fmt(r.pointsForFirst, 2) : fmt(r.medianPoints, 1)}</b><small>${isVal ? '首位分' : '中位分'}</small></span>
            <span class="p0-v-sub"><b>${fmt(r.top1Points, 2)}</b><small>Top 1%</small></span>
            <span class="p0-scact"><button type="button" class="bm-iact" data-p0-copy="${esc(r.name)}" title="复制场景名" aria-label="复制场景名 ${esc(r.name)}">复</button><button type="button" class="bm-iact" data-mv-inspect="scenario" data-mv-scen-name="${esc(r.name)}" title="查看场景详情" aria-label="查看 ${esc(r.name)} 详情">详</button></span>
          </div>`;
        }).join('');
        bodyInner = `${scToolsHtml}
          <div class="p0-sc-meta"><span>筛选后 <b>${esc(fmt(rows.length, 0))}</b> / ${esc(fmt(data.rows.length, 0))} 个场景</span><span>${isVal ? '按 EVXL 场景价值排序' : '按' + (sortKey === 'players' ? '玩家数' : sortKey === 'medianPoints' ? '中位分' : 'Top1% 分') + '排序'}</span></div>
          ${scHeadHtml}
          <div class="p0-sclist" id="p0-scen-body">${list || '<div class="rating-empty">没有匹配的场景。</div>'}</div>
          <div class="p0-pager" id="p0-scen-pager">
            <span>第 ${esc(fmt(page + 1, 0))} / ${esc(fmt(pages, 0))} 页 · 共 ${esc(fmt(rows.length, 0))} 条</span>
            <div><button type="button" class="bm-dcopy" data-p0-scenpage="${page - 1}" ${page <= 0 ? 'disabled' : ''}>上一页</button><button type="button" class="bm-dcopy" data-p0-scenpage="${page + 1}" ${page >= pages - 1 ? 'disabled' : ''}>下一页</button></div>
          </div>`;
      }
      body = plate('dark p0-list-plate', `
        <div class="panel-head"><div><span class="p-kicker">${isVal ? 'SCENARIO VALUES / 场景价值' : 'SCENARIO PLAYS / 场景榜'}</span><h2 class="panel-title">${isVal ? '最有价值的场景' : '最热门的场景'}</h2></div><span class="p-tag">${isVal ? 'VALUE' : 'PLAYS'}</span></div>
        ${bodyInner}
      `);
    } else {
      ensureTopData();
      const key = topKeyNow();
      const cached = p0.top && p0.top.key === key ? p0.top.data : null;
      const loading = p0.topLoading;
      const topSearchHtml = `<div class="p0-topsearch">
            <input class="p0-search" type="search" data-p0-topuser placeholder="玩家名…" value="${esc(p0.topQ || '')}" autocomplete="off">
            <input class="p0-search" type="search" data-p0-topscen placeholder="场景名…" value="${esc(p0.topScenQ || '')}" autocomplete="off">
            <button type="button" class="bm-dcopy is-primary" data-p0-topgo>筛选</button>
            ${(p0.topQ || p0.topScenQ) ? '<button type="button" class="bm-dcopy" data-p0-topclear>清除</button>' : ''}
          </div>`;
      let bodyInner = '';
      if (!cached) {
        bodyInner = p0.topErr
          ? `<div class="p0-state-body"><b>成绩加载失败</b><span>${esc(p0.topErr)}</span><button type="button" class="bm-dcopy" data-p0-retry>重新加载</button></div>`
          : `${topSearchHtml}
          <div class="p0-sc-meta is-skel" aria-hidden="true"><span class="sk sk-meta"></span><span class="sk sk-meta is-short"></span></div>
          <div class="p0-tophead"><span>#</span><span>场景</span><span>玩家</span><span>成绩</span><span>价值积分</span></div>
          <div class="p0-toplist p0-skel-list" role="status" aria-label="正在加载最有价值成绩"><span class="sk-sr">正在加载最有价值成绩…</span>${skTopRows(20)}</div>
          ${skPager()}`;
      } else {
        const rows = Array.isArray(cached.rows) ? cached.rows : [];
        const maxPos = cached.total || 0;
        const max = 20;
        const pages = Math.max(1, Math.ceil(maxPos / max));
        const page = p0.topPage || 0;
        const list = rows.map((r) => `<div class="p0-toprow" data-mv-player="${esc(r.steamId || '')}" data-mv-name="${esc(r.name || '')}">
            <span class="p0-pos">${esc(fmt(r.position, 0))}</span>
            <button type="button" class="p0-scname is-link" data-mv-inspect="scenario" data-mv-scen-name="${esc(r.scenario || '')}" title="查看 ${esc(r.scenario || '')} 的场景详情"><b title="${esc(r.scenario || '')}">${esc(r.scenario || '—')}</b><small>${esc(P0_SKILLS.find((s) => s[0] === (r.skills && r.skills[0])) ? P0_SKILLS.find((s) => s[0] === (r.skills && r.skills[0]))[1] : (r.skills && r.skills[0]) || '—')} · ${esc(fmt(r.players, 0))} 人</small></button>
            <span class="p0-player is-sm"><b title="${esc(r.name || '')}">${esc(r.name || '—')}${r.country ? `<em>${esc(String(r.country).toUpperCase())}</em>` : ''}</b><small>${r.rank ? '#' + fmt(r.rank, 0) + ' / ' + fmt(r.players, 0) : '—'}</small></span>
            <span class="p0-v-main"><b>${esc(fmt(r.score, 2))}</b><small>成绩</small></span>
            <span class="p0-v-main is-pts"><b>${esc(fmt(r.points, 2))}</b><small>价值积分</small></span>
          </div>`).join('');
        bodyInner = `${topSearchHtml}
          <div class="p0-sc-meta"><span>共 <b>${esc(fmt(maxPos, 0))}</b> 条成绩${p0.topScenQ ? ' · 场景“' + esc(p0.topScenQ) + '”' : ''}${p0.topQ ? ' · 玩家“' + esc(p0.topQ) + '”' : ''}</span><span>Most valuable results</span></div>
          <div class="p0-tophead"><span>#</span><span>场景</span><span>玩家</span><span>成绩</span><span>价值积分</span></div>
          <div class="p0-toplist">${list || '<div class="rating-empty">没有匹配的成绩。</div>'}</div>
          <div class="p0-pager">
            <span>第 ${esc(fmt(page + 1, 0))} / ${esc(fmt(pages, 0))} 页 · 共 ${esc(fmt(maxPos, 0))} 条</span>
            <div><button type="button" class="bm-dcopy" data-p0-toppage="0" ${page <= 0 ? 'disabled' : ''}>首页</button><button type="button" class="bm-dcopy" data-p0-toppage="${page - 1}" ${page <= 0 ? 'disabled' : ''}>上一页</button><button type="button" class="bm-dcopy" data-p0-toppage="${page + 1}" ${page >= pages - 1 ? 'disabled' : ''}>下一页</button></div>
          </div>`;
      }
      body = plate('dark p0-list-plate', `
        <div class="panel-head"><div><span class="p-kicker">MOST VALUABLE RESULTS / 最有价值成绩</span><h2 class="panel-title">高分成绩榜</h2></div><span class="p-tag">TOP 10K</span></div>
        ${bodyInner}
      `);
    }

    return `<div class="mv-screen">
      ${head('EVXL // RANKINGS', '榜单中心', 'RANKINGS', headChips, '评级榜、场景价值与高分成绩，一张表看清自己在哪。')}
      <div class="p0-tabs">${tabs}</div>
      <div class="p0-body">${body}</div>
    </div>`;
  }

  /* ============================================================
   * 训练：样板结构（纸灰今日训练单 + 深色训练逻辑）
   * ========================================================== */
  const trainTabs = (active) => `<div class="mv-sub-tabs">
    <button class="mv-sub-tab ${active === 'track' ? 'is-on' : ''}" type="button" data-mv-trainview="track"><span>Benchmark</span></button>
    <button class="mv-sub-tab ${active === 'bench' ? 'is-on' : ''}" type="button" data-mv-trainview="bench"><span>档位诊断</span></button>
    <button class="mv-sub-tab ${active === 'skills' ? 'is-on' : ''}" type="button" data-mv-trainview="skills"><span>按技能领域</span></button>
    <button class="mv-sub-tab ${active === 'plan' ? 'is-on' : ''}" type="button" data-mv-trainview="plan"><span>按提升计划</span></button>
    <button class="mv-sub-tab ${active === 'compare' ? 'is-on' : ''}" type="button" data-mv-trainview="compare"><span>玩家对比</span></button>
  </div>`;

  function readTrainBench(scr, view) {
    const sel = scr.querySelector('#bm-select');
    const options = sel ? Array.from(sel.options).map((o) => ({ v: o.value, t: clean(o.textContent), sel: o.selected })) : [];
    const bm = scr.querySelector('.bm-head');
    const rank = bm ? txt(bm, '.gem') : '';
    const name = bm ? txt(bm, '.nm') : '';
    const sub = bm ? txt(bm, '.sub') : '';
    const meta = bm ? Array.from(bm.querySelectorAll('.bm-meta span')).map((x) => clean(x.textContent)) : [];
    const openA = scr.querySelector('a.play.is-lg');
    const openHref = openA ? (openA.getAttribute('href') || '') : '';
    const modeBtns = Array.from(scr.querySelectorAll('[data-act="bm-mode"]')).map((b) => ({
      mode: b.getAttribute('data-mode') || '', label: clean(b.textContent), on: b.classList.contains('is-on')
    }));
    const weak = Array.from(scr.querySelectorAll('.pw')).map((pw) => {
      const pct = txt(pw, '.vl') || '0%';
      const bar = pw.querySelector('.tr i');
      const wRaw = parseFloat(bar && bar.style ? bar.style.width : '');
      const w = Number.isFinite(wRaw) ? wRaw : (parseFloat(pct) || 0);
      return { name: txt(pw, '.nm'), pct, w: Math.max(0, Math.min(100, w)) };
    });
    const nearP = Array.from(scr.querySelectorAll(':scope > .panel')).find((p) => /离下一档最近/.test(txt(p, '.panel-title')));
    const near = nearP ? Array.from(nearP.querySelectorAll('.sc-row')).map((r) => {
      const nmEl = r.querySelector('.nm');
      let nm = '', cat = '';
      if (nmEl) {
        const clone = nmEl.cloneNode(true);
        const muted = clone.querySelector('.muted');
        if (muted) { cat = clean(muted.textContent).replace(/^·\s*/, ''); muted.remove(); }
        nm = clean(clone.textContent);
      }
      const all = clean(r.textContent);
      const gm = all.match(/差\s*([0-9][0-9.,]*)\s*\(([\d.]+%)\)/);
      const title = (r.querySelector('.tierbar') || {}).getAttribute ? (r.querySelector('.tierbar').getAttribute('title') || '') : '';
      const tier = title ? clean(title.split('·')[0]) : '';
      return {
        name: nm, cat, score: txt(r, '.sc'),
        gap: gm ? gm[1] : ((all.match(/差\s*([0-9][0-9.,]*)/) || [])[1] || ''),
        rate: gm ? gm[2] : '', tier,
        href: (r.querySelector('a.play') || {}).getAttribute ? (r.querySelector('a.play').getAttribute('href') || '') : ''
      };
    }) : [];
    const targetP = Array.from(scr.querySelectorAll(':scope > .panel')).find((p) => /目标档位/.test(txt(p, '.panel-title')));
    const targetEmpty = targetP ? !!targetP.querySelector('.empty') : true;
    const targetTxt = targetP && !targetEmpty ? clean(targetP.textContent).slice(0, 220) : '';

    /* P0：完整 Benchmark 详情（全档位场景表、阈值、档位分布、Playlist / Sharecode） */
    const app = appState();
    const tree = app.benchTree || null;
    const benchDefs = app.benchDefs || [];
    const benchName = sel ? sel.value : '';
    const benchDef = benchDefs.find((b) => b.name === benchName) || null;
    const curDiffEl = scr.querySelector('.bm-diff .is-on');
    const curDiff = (curDiffEl ? clean(curDiffEl.textContent) : '') || (benchDef && benchDef.difficulties && benchDef.difficulties[0] ? benchDef.difficulties[0].name : '') || '';
    const diffBtns = Array.from(scr.querySelectorAll('.bm-diff [data-act="bm-diff"]')).map((b) => ({
      name: b.getAttribute('data-name') || clean(b.textContent), on: b.classList.contains('is-on')
    }));
    const diffDef = benchDef && benchDef.difficulties ? (benchDef.difficulties.find((x) => x.name === curDiff) || benchDef.difficulties[0]) : null;
    const metaAll = meta.join(' ');
    const scAll = (tree && tree.scenarios) || [];
    let detail = null;
    if (tree) {
      const counts = {
        all: scAll.length,
        todo: scAll.filter((s) => !s.played).length,
        gap: scAll.filter((s) => s.played && !s.tier.isMax && s.tier.gap != null && s.tier.gap > 0).length,
        max: scAll.filter((s) => s.played && s.tier.isMax).length
      };
      const Bn = window.EVXL_BENCH;
      const rn = tree.rankNames || [];
      const diffObj = diffDef || tree.difficulty || {};
      const namedRanks = rn.length && rn[0] === 'No Rank' ? rn.slice(1) : rn;
      const tierColors = namedRanks.map((nm) => {
        const idx = rn.indexOf(nm);
        return (Bn && Bn.rankColor) ? Bn.rankColor(diffObj, rn, idx) : '';
      });
      const dist = [{ name: '未打', count: counts.todo, color: '' }].concat(rn.map((nm, idx) => ({
        name: nm,
        count: scAll.filter((s) => s.played && s.tier && ((s.tier.name || rn[s.tier.idx] || '') === nm)).length,
        color: (idx > 0 && nm !== 'No Rank' && Bn && Bn.rankColor) ? Bn.rankColor(diffObj, rn, idx) : ''
      })));
      const bm = metaAll.match(/BENCHMARK ID\s+(\d+)/i);
      detail = {
        sharecode: diffDef && diffDef.sharecode ? diffDef.sharecode : ((metaAll.match(/SHARECODE\s+([A-Za-z0-9_-]+)/i) || [])[1] || ''),
        benchId: bm ? bm[1] : (diffDef ? String(diffDef.id || '') : ''),
        entries: diffDef && diffDef.entries != null ? Number(diffDef.entries) : null,
        sheet: benchDef && benchDef.sheet ? benchDef.sheet : '',
        date: benchDef && benchDef.date ? benchDef.date : '',
        overall: tree.overall || null,
        stats: tree.stats || null,
        rankNames: tree.rankNames || [],
        tierColors,
        tierMax: namedRanks.length,
        categories: (tree.categories || []).map((c) => ({
          name: c.name, color: c.color, played: c.played, total: c.total,
          avgTierPct: c.avgTierPct, tierName: c.tierName, tierColor: c.tierColor,
          categoryRank: c.categoryRank, progress: c.progress,
          subs: (c.subs || []).map((s) => ({
            name: s.name, color: s.color, played: s.played, total: s.total,
            avgTierPct: s.avgTierPct, tierName: s.tierName, tierColor: s.tierColor,
            scenarios: (s.scenarios || []).map((sc) => ({
              name: sc.name, score: sc.score, played: sc.played,
              leaderboardRank: sc.leaderboardRank, scenarioRank: sc.scenarioRank,
              tier: sc.tier || null, playUrl: sc.playUrl || '', evxlUrl: sc.evxlUrl || ''
            }))
          }))
        })),
        counts, dist
      };
      if (weak && weak.length) {
        const subMap = new Map();
        (tree.categories || []).forEach((c) => (c.subs || []).forEach((s) => {
          subMap.set(clean(c.name + ' · ' + s.name), s);
        }));
        weak.forEach((w) => {
          const hit = subMap.get(clean(w.name));
          if (hit) { w.tierColor = hit.tierColor || ''; w.tierName = hit.tierName || ''; }
        });
      }
    }
    const data = {
      view: view === 'track' ? 'track' : 'bench', val: sel ? sel.value : '', options, rank, name, sub, meta, openHref,
      modeBtns, weak, near, targetEmpty, targetTxt,
      diffBtns, curDiff, defName: benchDef ? benchDef.name : benchName, detail,
      loading: !!app.benchLoading, error: app.benchError || '',
      filter: state.p0.bmFilter || 'all',
      focus: state.bmFocus || '', tier: state.bmTier || ''
    };
    const sig = JSON.stringify(data);
    return { sig, data };
  }

  /* v1.34.52 · 玩家对比：以当前 Benchmark 档位为共同刻度，基准 / 我 / 对方三列。
     数据源：app.benchTree（我方，已缓存）+ app.compare.tree（对方，独立拉取，不覆盖我方）。 */
  function readTrainCompare() {
    const app = appState();
    const B = window.EVXL_BENCH;
    const defs = app.benchDefs || [];
    const ui = (app.ui && app.ui.bench) || {};
    const bench = defs.length && B ? (B.findBenchmark(defs, ui.name) || defs[0]) : null;
    const diff = bench && B ? (B.findDifficulty(bench, ui.diff) || (bench.difficulties && bench.difficulties[0]) || null) : null;
    const myId = String((app.cfg && app.cfg.playerId) || '');
    const acc = (app.accounts || []).find((a) => String(a.playerId) === myId);
    const myName = (app.player && app.player.name) || (acc && acc.name) || (myId ? '我 · ' + myId.slice(-6) : '我');
    const c = app.compare || {};
    const player = c.player || null;
    const myTree = app.benchTree || null;
    const otherTree = c.tree || null;
    const cmp = (myTree && otherTree && B && B.compareTrees) ? B.compareTrees(myTree, otherTree) : null;
    const filter = state.cmpFilter || 'all';
    const counts = cmp ? {
      all: cmp.rows.length,
      otherLead: cmp.summary.otherLead,
      mineLead: cmp.summary.mineLead,
      otherTodo: cmp.summary.otherUnplayed,
      mineTodo: cmp.summary.mineUnplayed
    } : { all: 0, otherLead: 0, mineLead: 0, otherTodo: 0, mineTodo: 0 };
    const filterFn = (r) => {
      if (filter === 'all') return true;
      if (filter === 'otherLead') return r.outcome === 'otherLead';
      if (filter === 'mineLead') return r.outcome === 'mineLead';
      if (filter === 'otherTodo') return r.outcome === 'otherTodo';
      if (filter === 'mineTodo') return r.outcome === 'mineTodo';
      return true;
    };
    const rows = cmp ? cmp.rows.filter(filterFn) : [];
    const sortedDefs = defs.slice().sort((a, b) => (b.views30d || 0) - (a.views30d || 0));
    const options = sortedDefs.map((b) => ({
      v: b.name,
      t: b.name + (b.views30d ? ` · ${(b.views30d / 1000).toFixed(1)}k 关注` : ''),
      sel: !!(bench && b.name === bench.name)
    }));
    const diffBtns = bench ? (bench.difficulties || []).map((d) => ({ name: d.name, on: !!(diff && d.name === diff.name) })) : [];
    const accounts = (app.accounts || [])
      .filter((a) => a && /^\d{5,20}$/.test(String(a.playerId)) && String(a.playerId) !== myId)
      .map((a) => ({
        id: String(a.playerId),
        name: String(a.name || '').trim() || ('玩家 ' + String(a.playerId).slice(-6)),
        vanity: String(a.vanity || '')
      }));
    const lb = (window.EVXL_LEADERBOARD && Array.isArray(window.EVXL_LEADERBOARD.rows)) ? window.EVXL_LEADERBOARD : null;
    const tiers = myTree && myTree.rankNames ? myTree.rankNames.length : (otherTree && otherTree.rankNames ? otherTree.rankNames.length : 0);
    const rankNamesCmp = (myTree && myTree.rankNames) || (otherTree && otherTree.rankNames) || [];
    const diffCmp = (myTree && myTree.difficulty) || (otherTree && otherTree.difficulty) || {};
    const namedRanksCmp = rankNamesCmp.length && rankNamesCmp[0] === 'No Rank' ? rankNamesCmp.slice(1) : rankNamesCmp;
    const tierColors = namedRanksCmp.map((nm) => {
      const idx = rankNamesCmp.indexOf(nm);
      return (B && B.rankColor) ? B.rankColor(diffCmp, rankNamesCmp, idx) : '';
    });
    const myKinds = (app.player && Array.isArray(app.player.kinds)) ? app.player.kinds : [];
    const otherKinds = (c.profile && Array.isArray(c.profile.kinds)) ? c.profile.kinds : [];
    const radar = (B && B.compareDimensions) ? B.compareDimensions(myKinds, otherKinds) : null;
    const data = {
      view: 'compare',
      defsReady: defs.length > 0,
      bench: bench ? {
        name: bench.name,
        diff: diff ? diff.name : '',
        id: diff ? String(diff.id || '') : '',
        sharecode: diff && diff.sharecode ? diff.sharecode : '',
        scenes: myTree && myTree.stats ? myTree.stats.total : (otherTree && otherTree.stats ? otherTree.stats.total : 0),
        tiers
      } : null,
      options, diffBtns,
      me: { id: myId, name: myName },
      player: player ? {
        id: String(player.playerId),
        name: String(player.name || player.playerId),
        source: String(player.source || 'manual'),
        rank: player.rank == null ? null : Number(player.rank)
      } : null,
      picking: !player || !!state.cmpPick,
      busy: !!state.cmpBusy,
      accounts,
      tierColors,
      myKindsReady: myKinds.length > 0,
      otherKindsReady: otherKinds.length > 0,
      profileLoading: !!c.profileLoading,
      profileError: c.profileError || '',
      radar,
      lbReady: !!lb,
      lbCount: lb ? (lb.rows || []).length : 0,
      myLoading: !!app.benchLoading,
      otherLoading: !!c.loading,
      myError: app.benchError || '',
      otherError: c.error || '',
      summary: cmp ? cmp.summary : null,
      rows,
      filter,
      counts,
      totalRows: cmp ? cmp.rows.length : 0,
      filterEmpty: !!(cmp && cmp.rows.length && !rows.length)
    };
    return { sig: JSON.stringify(data), data };
  }

  function readTrainPlan(scr) {
    const targetBtns = Array.from(scr.querySelectorAll('#plan-target button')).map((b) => ({
      id: b.getAttribute('data-id') || '', label: clean(b.textContent), on: b.classList.contains('is-on')
    }));
    const clearB = scr.querySelector('[data-act="clear-plan"]');
    const p1 = scr.querySelector(':scope > .panel');
    const emptyEl = p1 ? p1.querySelector('.empty.is-slim') : null;
    const emptyNote = emptyEl ? clean(emptyEl.textContent) : '';
    const projections = p1 ? Array.from(p1.querySelectorAll('.projection .proj')).map((pr) => ({
      k: txt(pr, '.k'), from: txt(pr, '.from'), to: txt(pr, '.to'),
      rank: clean((pr.querySelector('.rnk') || {}).textContent || ''),
      w: parseFloat((((pr.querySelector('.progress i') || {}).style || {}).width || '')) || 0
    })) : [];
    const panels = Array.from(scr.querySelectorAll(':scope > .grid > .panel')).slice(0, 2);
    const lists = panels.map((p) => {
      const title = clean((p.querySelector('.panel-title') || {}).textContent || '').replace(/^\d+\s*/, '');
      const sel = p.querySelector('select');
      const dirB = p.querySelector('[data-act="sort-dir"]');
      const items = Array.from(p.querySelectorAll('.plan-item')).map((it) => ({
        name: txt(it, '.t'),
        info: clean((it.querySelector('.info .s') || {}).textContent || '').replace(/(#[0-9][0-9,]*)(?=[\u4e00-\u9fff])/g, '$1 · '),
        gain: txt(it, '.gain b'), gainSub: txt(it, '.gain small').replace(/\s*·\s*约\s*/, '约 '),
        href: (it.querySelector('a.play') || {}).getAttribute ? (it.querySelector('a.play').getAttribute('href') || '') : '',
        picked: it.classList.contains('is-picked')
      }));
      return {
        title,
        sortOpts: sel ? Array.from(sel.options).map((o) => ({ v: o.value, t: clean(o.textContent), sel: o.selected })) : [],
        sortVal: sel ? sel.value : '',
        dirTxt: dirB ? clean(dirB.textContent) : '',
        hint: txt(p, '.hint'),
        items
      };
    });
    const data = {
      view: 'plan', targetBtns,
      clearDisabled: clearB ? clearB.hasAttribute('disabled') : true,
      clearTxt: clearB ? clean(clearB.textContent) : '清空计划（0）',
      emptyNote, projections, lists, more: Object.assign({}, state.planMore)
    };
    const sig = JSON.stringify(data);
    return { sig, data };
  }

  /* 能力页 → 训练专项：把旧版按领域/细分标签筛好的场景清单读成 Marathon 数据结构。
     旧版 DOM 仍在 #scr-train .wb-train 里（Marathon 只隐藏它），列表/排序/启动链接都复用它。 */
  function readTrainDrill(scr) {
    const wb = scr.querySelector('.wb-train');
    if (!wb) return null;
    const rows = Array.from(wb.querySelectorAll('.tr-list .tr-row')).slice(0, 200).map((r) => {
      const nameEl = r.querySelector('.nm .n');
      const playEl = r.querySelector('a.play');
      const cells = Array.from(r.querySelectorAll(':scope > .c')).map((c) => {
        if (c.classList.contains('gain')) {
          return {
            text: clean(c.textContent), gain: true,
            state: c.classList.contains('is-big') ? 'big' : (c.classList.contains('is-mid') ? 'mid' : 'small'),
            top: txt(c, 'b'), size: txt(c, 'em')
          };
        }
        return { text: clean(c.textContent), gain: false };
      });
      return {
        name: nameEl ? clean(nameEl.textContent) : '',
        href: playEl ? (playEl.getAttribute('href') || '') : '',
        lb: r.getAttribute('data-lb') || '',
        cls: r.className || '',
        queued: queueHas(nameEl ? clean(nameEl.textContent) : ''),
        cells
      };
    }).filter((r) => r.name);
    const modeBtns = Array.from(wb.querySelectorAll('[data-act="train-list"]')).map((b) => ({
      mode: b.getAttribute('data-list') || '', label: clean(b.textContent), on: b.classList.contains('is-on')
    }));
    const headBtns = Array.from(wb.querySelectorAll('.tr-head [data-act="sort"]')).map((b) => ({
      key: b.getAttribute('data-key') || '',
      label: clean(b.textContent).replace(/[▲▼△▽]/g, '').trim(),
      on: b.classList.contains('is-sorted'),
      dir: clean((b.querySelector('.arrow') || {}).textContent || '')
    }));
    const dr = state.drill || {};
    const app = appState();
    const hasScen = !!(app.scenarios && app.scenarios.length);
    const loading = !hasScen && !dr.fallback && !dr.timedOut;
    let empty = txt(wb, '.tr-list .empty') || '没有匹配的场景。';
    if (loading && dr.label && !rows.length) empty = '正在加载该标签的场景映射…';
    const data = {
      view: 'drill',
      loading,
      drill: {
        labelName: dr.labelName || '', domainName: dr.domainName || '',
        fallback: !!dr.fallback, top: dr.top || ''
      },
      rows, modeBtns, headBtns, empty
    };
    return { sig: JSON.stringify(data) + '|' + queueSigNow(), data };
  }

  function readTrain() {
    const scr = document.getElementById('scr-train');
    if (!scr) return null;
    const activeView = scr.querySelector('.tv.is-on');
    const viewKey = activeView ? (activeView.getAttribute('data-view') || '') : '';
    const av = activeView ? clean(activeView.textContent) : '';
    const appView = (appState().ui && appState().ui.train && appState().ui.train.view) || '';
    if (viewKey === 'compare' || appView === 'compare' || /^玩家对比$/.test(av)) return readTrainCompare();
    if ((viewKey === 'skills' || /按技能领域/.test(av)) && state.drill && state.drill.active) {
      const dr = readTrainDrill(scr);
      if (dr) return dr;
    }
    if (viewKey === 'track' || /全档位追踪|^Benchmark/.test(av)) return readTrainBench(scr, 'track');
    if (viewKey === 'bench' || /按 Benchmark|Benchmark 档位|档位诊断/.test(av)) return readTrainBench(scr, 'bench');
    if (viewKey === 'plan' || /提升计划/.test(av)) return readTrainPlan(scr);
    const plan = scr.querySelector('.daily-plan');
    const oldRows = Array.from(scr.querySelectorAll('.daily-plan .dp-row'));
    if (!plan || !oldRows.length) {
      /* v1.34.43 · 兜底：今天没有训练单（缺本地 stats / 领域数据）时，训练页仍要能管理队列 → 只含队列的视图 */
      const queue = queueReceipt();
      const receiptStamp = state.receiptStamp && (Date.now() - state.receiptStamp) < 1200 ? state.receiptStamp : 0;
      return { sig: JSON.stringify({ queueOnly: 1, queue, receiptStamp }), data: { queueOnly: true, queue, receiptStamp } };
    }

    const rows = oldRows.map((r) => {
      const name = txt(r, '.dp-nm') || r.getAttribute('data-name') || '';
      const cur = txt(r, '.dp-v');
      const tgt = txt(r, '.dp-t');
      const tag = txt(r, '.dp-tag').replace(/^短板\s*·\s*/, '');
      const em = txt(r, '.dp-rounds em') || '/3';
      const target = parseInt(em.replace(/[^\d]/g, ''), 10) || 3;
      const roundDoneRaw = parseInt((txt(r, '.dp-rounds b') || '0').replace(/[^\d]/g, ''), 10);
      const roundDone = Number.isFinite(roundDoneRaw) && roundDoneRaw > 0 ? roundDoneRaw : 0;
      const done = r.classList.contains('is-done');
      const c = num(cur), t = num(tgt);
      const diff = c != null && t != null ? t - c : null;
      const diffStr = diff == null ? '—' : (diff > 0 ? '+' : '') + (Math.abs(diff) >= 10 ? diff.toFixed(0) : diff.toFixed(1));
      return { name, cur, tgt, tag: tag || '今日短板', target, roundDone, done, diff, diffStr };
    });

    const areas = Array.from(scr.querySelectorAll('.ar-row')).map((r) => {
      const nm = txt(r, '.nm');
      const v = txt(r, '.v');
      const iw = txt(r, '.bar i');
      const w = parseFloat((r.querySelector('.bar i') || {}).style ? r.querySelector('.bar i').style.width : '') || 0;
      return { name: nm, top: v, w };
    });
    const why = areas.slice(-3).reverse();

    const totalDelta = rows.reduce((acc, r) => acc + (r.diff != null && r.diff > 0 ? r.diff : 0), 0);
    const totalStr = totalDelta > 0 ? '+' + (totalDelta >= 10 ? Math.round(totalDelta) : totalDelta.toFixed(1)) : '—';
    const doneCount = rows.filter((r) => r.done).length;
    const qNames = [];
    const qSeen = new Set();
    rows.forEach((r) => {
      const nm = clean(r.name);
      const k = nm.toLowerCase();
      if (!k || qSeen.has(k)) return;
      qSeen.add(k);
      qNames.push(nm);
    });
    ensureQueue();
    const qFlags = qNames.map((nm) => (queueHas(nm) ? 1 : 0)).join('');
    const qAll = qNames.length > 0 && qFlags.indexOf('0') < 0;
    const qFull = qNames.length > 0 && !qAll && state.queue.length >= 40;
    const fl = state.planQAllFlash;
    const qFlash = fl && fl.until > Date.now() ? fl.txt : '';
    /* v1.34.43 · 轮数聚合（给头部 chip）+ 队列/回执（本页底部队列块）一并进 sig，paintPlanRounds 改旧 DOM 后能触发重绘 */
    const rdDone = rows.reduce((a, r) => a + Math.min(r.roundDone || 0, r.target || 0), 0);
    const rdAll = rows.reduce((a, r) => a + (r.target || 0), 0);
    const queue = queueReceipt();
    const receiptStamp = state.receiptStamp && (Date.now() - state.receiptStamp) < 1200 ? state.receiptStamp : 0;
    const sig = JSON.stringify({ rows, why, totalStr, doneCount, rdDone, rdAll, qFlags, qFull, qFlash, queue, receiptStamp });
    return { sig, data: { rows, why, totalStr, doneCount, rdDone, rdAll, qNames, qAll, qFull, qFlash, queue, receiptStamp } };
  }

  function renderTrainDrill(d) {
    const dr = d.drill || {};
    const heads = d.headBtns || [];
    const nameHead = heads[0] || { key: 'name', label: '场景', on: false, dir: '' };
    const dataHeads = heads.slice(1, 5);
    const hBtn = (h) => `<button type="button" class="dr-hbtn${h.on ? ' is-on' : ''}" data-mv-drill-sort="${esc(h.key)}" title="按${esc(h.label)}排序">${esc(h.label)}${h.dir ? ` <b>${esc(h.dir)}</b>` : ''}</button>`;
    const title = dr.labelName || dr.domainName || '训练专项';
    const kicker = dr.labelName ? 'FOCUS / 标签专项' : 'FOCUS / 领域专项';
    const sub = dr.fallback
      ? `${dr.domainName}${dr.labelName ? ' · ' + dr.labelName : ''} · 该标签暂无场景映射，先练所属领域`
      : `${dr.domainName}${dr.labelName ? ' · ' + dr.labelName : ''}`;
    const chips = [dr.labelName ? '标签专项' : '领域专项', '能力页筛选'].filter(Boolean);
    const cellsHtml = (r) => (r.cells || []).slice(0, 4).map((c, i) => {
      if (c.gain) {
        return `<span class="c-dr dr-c${i + 1} dr-gain is-${esc(c.state || 'small')}" title="${esc(c.text)}"><b>${esc(c.top || c.text)}</b>${c.size ? `<em>${esc(c.size)}</em>` : ''}</span>`;
      }
      return `<span class="c-dr dr-c${i + 1}" title="${esc(c.text)}">${esc(c.text)}</span>`;
    }).join('');
    const padCells = (r) => {
      const n = (r.cells || []).length;
      if (n >= 4) return '';
      return Array.from({ length: 4 - n }, (_, i) => `<span class="c-dr dr-c${n + i + 1}">—</span>`).join('');
    };
    const rows = d.rows.map((r) => `
      <div class="bm-srow dr-row">
        <button type="button" class="bm-snm dr-nm" data-p0-copy="${esc(r.name)}" title="单击复制场景名 · ${esc(r.name)}">${esc(r.name)}</button>
        ${cellsHtml(r)}${padCells(r)}
        <span class="bm-sact">
          <button type="button" class="bm-iact is-q${r.queued ? ' is-on' : ''}" data-mv-queue-toggle="${esc(r.name)}" title="${r.queued ? '已在训练队列 · 点击移出' : '加入训练队列'}" aria-label="${r.queued ? '移出训练队列' : '加入训练队列'} ${esc(r.name)}" aria-pressed="${r.queued ? 'true' : 'false'}">${r.queued ? '✓' : '＋'}</button>
          <button type="button" class="bm-iact" data-mv-inspect="scenario" data-mv-scen-name="${esc(r.name)}" title="查看场景详情" aria-label="查看 ${esc(r.name)} 详情">详</button>
          ${r.href ? `<a class="bm-iact" href="${esc(r.href)}" title="在 KovaaK's 中打开" aria-label="在 KovaaK's 中打开 ${esc(r.name)}">▶</a>` : ''}
        </span>
      </div>`).join('');
    const showModes = !(d.loading && !d.rows.length);
    const modeBtns = showModes ? d.modeBtns.map((b) => `<button type="button" class="bm-dfilter${b.on ? ' is-on' : ''}" data-mv-drill-list="${esc(b.mode)}" aria-pressed="${b.on ? 'true' : 'false'}">${esc(b.label)}</button>`).join('') : '';
    const legend = d.loading
      ? (d.rows.length ? '正在同步场景库…' : '')
      : '＋ 加入队列 · 详 查看 · ▶ 启动 · 点场景名复制 · 点表头重排';
    const headHtml = dataHeads.length
      ? dataHeads.map((h, i) => `<span class="dr-h dr-c${i + 1}">${hBtn(h)}</span>`).join('')
      : '<span class="dr-h dr-c1"></span><span class="dr-h dr-c2"></span><span class="dr-h dr-c3"></span><span class="dr-h dr-c4"></span>';
    return `<div class="mv-screen">
      ${head('EVXL // TRAINING · FOCUS', '训练', 'TRAINING', chips, '聚焦单个领域或标签，按技能筛选出可直接启动的训练场景。')}
      ${trainTabs('skills')}
      ${plate('dark train-dark dr-plate', `
        <div class="result-head-meta dr-head">
          <div>
            <span class="p-kicker ink">${esc(kicker)}</span>
            <h2 class="panel-title">${esc(title)}</h2>
            <p class="dr-lead">${esc(sub)}</p>
          </div>
          <button type="button" class="dr-clear" data-mv-drill-clear="1" title="回到今日训练单">清除聚焦 ✕</button>
        </div>
        <div class="bm-d-filters dr-tools">
          <div class="bm-dfbtns" role="group" aria-label="训练清单筛选">${modeBtns}</div>
          <span class="bm-d-legend">${esc(legend)}</span>
        </div>
        <div class="bm-dtable dr-table">
          <div class="bm-srow is-head">
            <span class="bm-snm dr-cname">${hBtn(nameHead)}</span>
            ${headHtml}
            <span class="bm-sact">操作</span>
          </div>
          ${rows || (d.loading
            ? `<div class="dr-skel" role="status" aria-label="正在加载该标签的场景映射"><span class="sk-sr">正在加载该标签的场景映射…</span>${skDrillRows(8)}</div>`
            : `<div class="mv-empty-note">${esc(d.empty || '当前筛选下没有场景。')}</div>`)}
        </div>
      `)}
    </div>`;
  }

  /* v1.34.43 · 训练枢纽：今日训练单行内轮数小刻度（段数 = min(目标轮数, 12)，已完成段点亮） */
  function planRoundSegs(done, target) {
    const t = Math.max(1, Math.min(12, Number(target) || 3));
    const d = Math.max(0, Math.min(t, Number(done) || 0));
    let s = '';
    for (let i = 0; i < t; i++) s += `<i${i < d ? ' class="is-on"' : ''}></i>`;
    return `<span class="plan-segs" aria-hidden="true">${s}</span>`;
  }
  /* v1.34.43 · 兜底：今天没有训练单时，训练页仍保留子页签 + 队列块，保证队列永远有落点 */
  function renderTrainQueueOnly(d) {
    const q = d.queue || { total: 0, done: 0 };
    const chips = ['今日无训练单', ...(q.total ? [`队列 ${q.done}/${q.total}`] : [])];
    return `<div class="mv-screen">
      ${head('EVXL // TRAINING', '训练', 'TRAINING', chips, '先补最短的板，再冲下一档。')}
      ${trainTabs('skills')}
      <p class="mv-empty-note train-queue-only-note">今天还没有训练单：本地 stats 或领域数据到位后，每天会自动重挑 5 个；训练队列照常可用。</p>
      <div class="train-queue-wrap" id="train-queue">${queuePlateHtml(d.queue, d.receiptStamp, true)}</div>
    </div>`;
  }
  function renderTrain(d) {
    if (d && d.view === 'drill') return renderTrainDrill(d);
    if (d && d.view === 'track') return renderTrainTrack(d);
    if (d && d.view === 'bench') return renderTrainBench(d);
    if (d && d.view === 'plan') return renderTrainPlan(d);
    if (d && d.view === 'compare') return renderTrainCompare(d);
    if (d && d.queueOnly) return renderTrainQueueOnly(d);
    const qHas = !!(d.qNames && d.qNames.length);
    const qFlash = d.qFlash || '';
    const qAll = !!d.qAll;
    const qFull = !!d.qFull;
    const rdDone = d.rdDone || 0;
    const rdAll = d.rdAll || 0;
    const nextRow = d.rows.find((r) => !r.done) || null;
    const nextUrl = nextRow ? scenarioUrl(nextRow.name) : '';
    const plans = d.rows.map((r, i) => {
      const url = scenarioUrl(r.name);
      const rDone = Math.max(0, Number(r.roundDone) || 0);
      const rTgt = Math.max(1, Number(r.target) || 3);
      return `<div class="plan-row ${r.done ? 'is-done' : ''}" data-mv-plan-row="${i}" data-mv-plan-name="${esc(r.name)}" role="button" tabindex="0" aria-pressed="${r.done ? 'true' : 'false'}">
        <span class="check-box" aria-hidden="true">${r.done ? '✓' : ''}</span>
        <span class="plan-main"><b><span class="plan-sc-no">${pad2(i + 1)} ·</span> <span class="plan-sc-name">${esc(r.name)}</span><em>${esc(r.tag)}</em></b><small>当前 ${esc(r.cur || '—')} → 目标 ${esc(r.tgt || '—')}</small></span>
        <span class="plan-rounds" title="目标 ${rTgt} 轮 · 今日已打 ${rDone} 局（本地 stats 自动计，满轮自动完成）"><b>${rDone}<small>/${rTgt}</small></b><em>轮</em>${planRoundSegs(rDone, rTgt)}</span>
        <span class="plan-gain">${esc(r.diffStr)}<small>目标差</small></span>
        <span class="plan-acts">
          ${url ? `<a class="bm-iact plan-play" data-mv-plan-play="1" href="${esc(url)}" title="在 KovaaK's 中开练 ${esc(r.name)}" aria-label="在 KovaaK's 中开练 ${esc(r.name)}">▶</a>` : ''}
          <button type="button" class="bm-iact plan-menu-btn" data-mv-plan-menu="${i}" title="更多：改目标轮数 / 增删场景 / 重新生成" aria-label="更多操作 ${esc(r.name)}">⋯</button>
        </span>
      </div>`;
    }).join('');

    const whyRows = d.why.map((w) => `
      <div class="why-row"><span>${esc(w.name)}</span><span class="pbar" aria-hidden="true"><i style="width:${w.w.toFixed(1)}%"></i></span><b>${esc(w.top)}</b></div>`).join('');

    /* 主 CTA：真链接，直接开 KovaaK 第一个未完成项；全完成 → 完成态；次按钮按队列状态切换 */
    let primaryCta = '';
    if (nextRow && nextUrl) {
      primaryCta = `<div class="btn-shadow is-full"><a class="btn btn-cyan btn-wide plan-go" href="${esc(nextUrl)}" title="在 KovaaK's 中开练 ${esc(nextRow.name)}">开练最弱项 · ${esc(nextRow.name)} ▶</a></div>`;
    } else if (nextRow) {
      primaryCta = `<div class="btn-shadow is-full"><span class="btn btn-cyan btn-wide plan-go is-off" aria-disabled="true">开练最弱项 · ${esc(nextRow.name)} ▶</span></div>`;
    } else {
      primaryCta = `<span class="btn btn-wide plan-done-all" aria-disabled="true">今日清单已全部完成 ✓</span>`;
    }
    let qBtn = '';
    if (qFlash) {
      qBtn = `<div class="btn-shadow is-full"><button class="btn btn-wide mv-plan-qall" type="button" disabled>${esc(qFlash)}</button></div>`;
    } else if (!qHas) {
      qBtn = `<div class="btn-shadow is-full"><button class="btn btn-wide mv-plan-qall" type="button" disabled>暂无训练单</button></div>`;
    } else if (qAll) {
      qBtn = `<div class="btn-shadow is-full"><button class="btn btn-wide mv-plan-qall" type="button" data-mv-queue-jump="1" title="滚到本页底部的训练队列">查看队列 ↓</button></div>`;
    } else if (qFull) {
      qBtn = `<div class="btn-shadow is-full"><button class="btn btn-wide mv-plan-qall" type="button" disabled>队列已满（40）</button></div>`;
    } else {
      qBtn = `<div class="btn-shadow is-full"><button class="btn btn-wide mv-plan-qall" type="button" data-mv-plan-queue-all="1">全部加入队列</button></div>`;
    }

    return `<div class="mv-screen">
      ${head('EVXL // TRAINING', '训练', 'TRAINING', [`今日 ${d.rows.length} 项`, `目标 ${d.totalStr}`, '按最弱优先'], '先补最短的板，再冲下一档。')}
      ${trainTabs('skills')}

      <div class="train-grid">
        ${plate('dark train-dark train-plan', `
          <div class="panel-head">
            <div><span class="p-kicker ink">今日训练单 / TODAY</span><h2 class="panel-title">${esc(d.rows.length ? '今日短板，按收益排序' : '今日暂无训练单')}</h2></div>
            <div class="plan-chips">
              <span class="chip is-ink">${d.doneCount}/${d.rows.length} 已完成</span>
              <span class="chip is-ink">${rdDone}/${rdAll} 轮</span>
            </div>
          </div>
          <div class="plan-list">${plans}</div>
          <div class="plan-foot">单击 = 标记完成 · <b>⋯</b> / 右键 = 改目标轮数、增删场景、重新生成 · 每打一局自动 +1 轮，满轮自动完成</div>
        `)}

        ${plate('dark why-panel', `
          <span class="p-kicker">训练逻辑 / WHY THESE</span>
          <h2 class="panel-title">为什么先练这些</h2>
          <div class="why-list">${whyRows || '<div class="mv-empty-note">暂无领域数据。</div>'}</div>
          <p class="why-rule">每天自动挑 5 个：最弱两个领域里的场景加分（命中 1 个 +0.4 / 两个 +0.55），平台期 +0.3，离 PB 近 +0.2 / +0.1，名次还有空间 +0.1，分高者入选。</p>
          <div class="why-total"><span>目标分差合计 / Δ</span><b>${esc(d.totalStr)}<small>Δ</small></b></div>
          ${primaryCta}
          ${qBtn}
        `)}
      </div>

      <div class="train-queue-wrap" id="train-queue">${queuePlateHtml(d.queue, d.receiptStamp, true)}</div>
    </div>`;
  }

  /* ---------- v1.34.52 · 玩家对比（训练第 5 子页签） ---------- */
  function cmpInk(color) {
    try {
      if (window.EVXL_BENCH && EVXL_BENCH.tierInk) return EVXL_BENCH.tierInk(color || '#93A7AE', 6);
    } catch (e) {}
    return color || '#93A7AE';
  }
  function cmpInitials(name) {
    const s = clean(name || '?');
    return esc((s.slice(0, 2) || '?').toUpperCase());
  }
  function cmpSourceLabel(p) {
    if (!p) return '';
    if (p.source === 'account') return '已添加账号';
    if (p.source === 'rank' || /^rank/.test(String(p.source || ''))) return p.rank ? '排行榜 #' + p.rank : '排行榜';
    return '手动添加';
  }
  /* v1.34.56 · 玩家对比 · 七项能力雷达（一个七边形叠两个玩家；刻度 Top% 越低越外扩） */
  function cmpTopTxt(v) {
    const n = Number(v);
    if (v == null || !Number.isFinite(n) || n <= 0) return '—';
    return (n < 1 ? n.toFixed(2) : n.toFixed(1)) + '%';
  }
  function cmpDeltaTxt(v) {
    const n = Math.abs(Number(v));
    if (!Number.isFinite(n)) return '';
    return n < 0.01 ? n.toFixed(3) : (n < 1 ? n.toFixed(2) : n.toFixed(1));
  }
  function cmpRadarSvg(r, hasMine, hasOther) {
    const W = 380, H = 336, cx = 190, cy = 168, R = 108;
    const pt = (i, rr) => {
      const a = (-90 + i * 360 / 7) * Math.PI / 180;
      return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr];
    };
    const f1 = (n) => (Math.round(n * 10) / 10).toString();
    const rings = [1 / 3, 2 / 3, 1].map((f, k) => {
      const pts = r.axes.map((_, i) => { const [x, y] = pt(i, R * f); return f1(x) + ',' + f1(y); }).join(' ');
      return `<polygon class="cmp-rd-ring${k === 2 ? ' is-outer' : ''}" points="${pts}"></polygon>`;
    }).join('');
    const spokes = r.axes.map((_, i) => {
      const [x, y] = pt(i, R);
      return `<line class="cmp-rd-axis" data-cmp-daxis="${i}" x1="${cx}" y1="${cy}" x2="${f1(x)}" y2="${f1(y)}"></line>`;
    }).join('');
    const ticks = [[1, '0.1%'], [2 / 3, '1%'], [1 / 3, '10%']].map(([f, t]) =>
      `<text class="cmp-rd-tick" x="${cx + 6}" y="${f1(cy - R * f + 4)}" text-anchor="start">${t}</text>`
    ).join('');
    const labels = r.axes.map((a, i) => {
      const [x, y] = pt(i, R + 22);
      const deg = -90 + i * 360 / 7;
      const c = Math.cos(deg * Math.PI / 180);
      const anchor = c > 0.25 ? 'start' : (c < -0.25 ? 'end' : 'middle');
      return `<text class="cmp-rd-lab" data-cmp-daxis="${i}" x="${f1(x)}" y="${f1(y + 4)}" text-anchor="${anchor}">${esc(a.cn)}</text>`;
    }).join('');
    const polyPts = (side) => r.axes.map((a, i) => {
      const v = a[side];
      const [x, y] = pt(i, v.played ? R * v.r : 0);
      return f1(x) + ',' + f1(y);
    }).join(' ');
    const anyPlayed = (side) => r.axes.some((a) => a[side].played);
    const dots = (side, cls) => r.axes.map((a, i) => {
      const v = a[side];
      if (!v.played) return '';
      const [x, y] = pt(i, R * v.r);
      return `<circle class="cmp-rd-dot ${cls}" data-cmp-daxis="${i}" cx="${f1(x)}" cy="${f1(y)}" r="${cls === 'is-me' ? 3.5 : 3.2}"></circle>`;
    }).join('');
    const otherPoly = (hasOther && anyPlayed('other')) ? `<polygon class="cmp-rd-poly is-other" points="${polyPts('other')}"></polygon>` : '';
    const minePoly = (hasMine && anyPlayed('mine')) ? `<polygon class="cmp-rd-poly is-me" points="${polyPts('mine')}"></polygon>` : '';
    const otherDots = hasOther ? dots('other', 'is-other') : '';
    const mineDots = hasMine ? dots('mine', 'is-me') : '';
    const aria = '七项能力雷达图：' + r.axes.map((a) =>
      `${a.cn} 我 ${a.mine.played ? cmpTopTxt(a.mine.top) : '未涉及'}，对方 ${a.other.played ? cmpTopTxt(a.other.top) : '未涉及'}`
    ).join('；');
    return `<svg class="cmp-radar-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(aria)}">
      ${rings}${spokes}${ticks}${otherPoly}${minePoly}${otherDots}${mineDots}${labels}
      <circle class="cmp-rd-center" cx="${cx}" cy="${cy}" r="2.5"></circle>
    </svg>`;
  }
  function renderCompareRadar(d) {
    const r = d.radar;
    const hasMine = !!d.myKindsReady;
    const hasOther = !!d.otherKindsReady;
    if (!r || (!hasMine && !hasOther && !d.profileLoading && !d.profileError)) return '';
    const p = d.player || {};
    const sm = r.summary || { mineLead: 0, otherLead: 0, tie: 0, missing: 0 };
    let sumHtml = '';
    if (hasMine && hasOther) {
      sumHtml = `<span class="cmp-rd-sum is-me">我领先 <b>${sm.mineLead}</b></span><span class="cmp-rd-sum is-other">对方领先 <b>${sm.otherLead}</b></span><span class="cmp-rd-sum is-tie">持平 <b>${sm.tie}</b></span><span class="cmp-rd-sum is-miss">未涉及 <b>${sm.missing}</b></span>`;
    } else if (!hasMine) {
      sumHtml = `<span class="cmp-rd-sum is-miss">我的 EVXL 资料尚未同步</span>`;
    } else {
      sumHtml = `<span class="cmp-rd-sum is-miss">${esc(p.name || '对方')} 的维度数据暂缺</span>`;
    }
    const states = [];
    if (d.profileLoading && !hasOther) states.push(`<div class="cmp-rd-state is-loading">正在读取 ${esc(p.name || '对方')} 的 EVXL 七项能力…</div>`);
    if (d.profileError && !hasOther) states.push(`<div class="cmp-rd-state is-error">${esc(d.profileError)}</div>`);
    if (!hasMine) states.push(`<div class="cmp-rd-state">我的 EVXL 七项能力还没同步；同步完成后会显示我的轮廓。</div>`);
    const rows = r.axes.map((a) => {
      const mTxt = a.mine.played ? cmpTopTxt(a.mine.top) : '—';
      const oTxt = a.other.played ? cmpTopTxt(a.other.top) : '—';
      let label = '未涉及', delta = '';
      if (a.outcome === 'mineLead') { label = '我领先'; delta = 'Δ ' + cmpDeltaTxt(a.diff); }
      else if (a.outcome === 'otherLead') { label = '对方领先'; delta = 'Δ ' + cmpDeltaTxt(a.diff); }
      else if (a.outcome === 'tie') { label = '持平'; delta = 'Δ 0'; }
      const aria = `${a.cn} ${a.en}：我 ${mTxt}，对方 ${oTxt}，${label}${delta ? ' ' + delta : ''}`;
      return `<div class="cmp-drow is-${esc(a.outcome)}" role="listitem" tabindex="0" data-cmp-drow="${a.index}" aria-label="${esc(aria)}">
        <span class="cmp-dname"><b>${esc(a.cn)}</b><small>${esc(a.en)}</small></span>
        <span class="cmp-dval is-me${a.mine.played ? '' : ' is-blank'}">${esc(mTxt)}</span>
        <span class="cmp-dval is-other${a.other.played ? '' : ' is-blank'}">${esc(oTxt)}</span>
        <span class="cmp-dres"><b>${esc(label)}</b>${delta ? `<small>${esc(delta)}</small>` : ''}</span>
      </div>`;
    }).join('');
    const svg = cmpRadarSvg(r, hasMine, hasOther);
    return `<section class="cmp-radar" aria-label="七项能力对比">
      <div class="cmp-radar-head">
        <div><span class="p-kicker ink">DIMENSION RADAR / 七维</span><h3 class="cmp-radar-title">七项能力对比</h3></div>
        <div class="cmp-radar-head-r">
          <div class="cmp-radar-sum">${sumHtml}</div>
          <button type="button" class="bm-btn cmp-rd-share" data-mv-cmp-share title="生成你和对方七项能力的分享图">分享对比图</button>
        </div>
      </div>
      <div class="cmp-radar-main">
        <div class="cmp-radar-chart">${svg}</div>
        <div class="cmp-radar-side">
          <div class="cmp-radar-legend">
            <span class="cmp-rleg is-me"><i></i>我 · ${esc(d.me.name)}</span>
            <span class="cmp-rleg is-other"><i></i>对方 · ${esc(p.name || '—')}</span>
          </div>
          ${states.join('')}
          <div class="cmp-dtable" role="list" aria-label="七项能力数值对比">
            <div class="cmp-drow is-head" aria-hidden="true"><span class="cmp-dh is-name">维度 / 能力</span><span class="cmp-dh is-v">我 Top%</span><span class="cmp-dh is-v">对方 Top%</span><span class="cmp-dh is-res">对比</span></div>
            ${rows}
          </div>
          <p class="cmp-radar-note">EVXL 全站七项能力 Top%，越低越强；刻度：外圈 Top 0.1% · 1% · 10% · 中心 100%。Δ 为 Top% 差值（百分点）；与上方 Benchmark 逐场景对比是两套口径。</p>
        </div>
      </div>
    </section>`;
  }
  function renderTrainCompareBench(d) {
    if (!d.defsReady) return plate('dark train-dark cmp-bench', `<div class="cmp-state is-loading"><b>正在读取 Benchmark 定义…</b></div>`);
    if (!d.bench) return '';
    const opts = d.options.map((o) => `<option value="${esc(o.v)}"${o.sel || o.v === d.bench.name ? ' selected' : ''}>${esc(o.t)}</option>`).join('');
    const pills = d.diffBtns.map((b) => `<button type="button" class="bm-dfilter${b.on ? ' is-on' : ''}" data-mv-cmp-diff="${esc(b.name)}" aria-pressed="${b.on ? 'true' : 'false'}">${esc(b.name)}</button>`).join('');
    return plate('dark train-dark cmp-bench', `
      <div class="panel-head cmp-bench-head">
        <div>
          <span class="p-kicker ink">BENCHMARK / 共同刻度</span>
          <h2 class="panel-title">${esc(d.bench.name)} · ${esc(d.bench.diff || '—')}</h2>
        </div>
        <div class="cmp-bench-tools">
          <label class="cmp-lab" for="mv-cmp-bm">切换基准</label>
          <select class="bm-select is-sm cmp-bm-sel" id="mv-cmp-bm" data-mv-cmp-bm aria-label="切换 Benchmark">${opts}</select>
          <button class="bm-btn is-sm" type="button" data-mv-cmp-retry>刷新</button>
        </div>
      </div>
      <div class="cmp-bench-meta">
        <div class="cmp-diffs" role="group" aria-label="切换难度">${pills}</div>
        <span class="cmp-meta-txt">${esc(fmt(d.bench.scenes, 0))} 场景 · ${esc(String(d.bench.tiers || 0))} 档 · ID ${esc(d.bench.id || '—')}</span>
      </div>
    `);
  }
  function renderComparePicker(d) {
    const accHtml = d.accounts.length
      ? d.accounts.map((a) => `<button type="button" class="cmp-acc${d.busy ? ' is-busy' : ''}" data-mv-cmp-account="${esc(a.id)}" ${d.busy ? 'disabled' : ''}><b>${esc(a.name)}</b><small>${esc(a.id)}</small></button>`).join('')
      : `<div class="cmp-inline-note">还没有其它账号。去「设置 → 账号」添加，或用右侧两种方式。</div>`;
    let lbHtml = '';
    const lb = (window.EVXL_LEADERBOARD && Array.isArray(window.EVXL_LEADERBOARD.rows) && window.EVXL_LEADERBOARD.rows.length) ? window.EVXL_LEADERBOARD : null;
    if (lb) {
      const rows = lb.rows.slice(0, 1000);
      const opts = rows.map((r, i) => `<option value="${i}">#${esc(String(r.p))} · ${esc(r.n || '')} · ${esc(fmt(r.v, 0))}</option>`).join('');
      lbHtml = `<div class="cmp-lb-row"><select class="bm-select cmp-lb-sel" data-mv-cmp-lb-select aria-label="从排行榜选择玩家"><option value="">选择排行榜玩家…</option>${opts}</select><button class="bm-btn is-primary" type="button" data-mv-cmp-lb-add ${d.busy ? 'disabled' : ''}>加入对比</button></div><small class="cmp-note">来源：Peak 榜快照前 ${esc(fmt(rows.length, 0))} 名（全榜 ${esc(fmt(lb.total || rows.length, 0))} 人）。</small>`;
    } else {
      lbHtml = `<div class="cmp-inline-note">${d.lbReady ? '排行榜快照里没有可选的玩家。' : '正在载入排行榜快照…'}</div>`;
    }
    return `<div class="cmp-pick">
      <div class="cmp-pick-col">
        <span class="cmp-pick-k">01 / 已添加账号</span>
        <div class="cmp-acc-list">${accHtml}</div>
      </div>
      <div class="cmp-pick-col">
        <span class="cmp-pick-k">02 / 排行榜</span>
        ${lbHtml}
      </div>
      <div class="cmp-pick-col">
        <span class="cmp-pick-k">03 / 手动添加</span>
        <div class="cmp-manual-row">
          <input class="bm-select cmp-manual-inp" data-mv-cmp-manual-input type="text" placeholder="SteamID64 / 昵称 / Steam 主页链接" autocomplete="off" aria-label="手动输入 SteamID64、昵称或 Steam 主页链接">
          <button class="bm-btn is-primary" type="button" data-mv-cmp-manual-add ${d.busy ? 'disabled' : ''}>${d.busy ? '查询中…' : '加入对比'}</button>
        </div>
        <small class="cmp-note">昵称匹配到多人时会弹出候选列表让你挑；选完用当前 Benchmark 逐场景对比。</small>
      </div>
    </div>`;
  }
  function renderTrainComparePlayer(d) {
    const p = d.player;
    if (!p) {
      return plate('dark train-dark cmp-player', `
        <div class="panel-head">
          <div><span class="p-kicker ink">PLAYER / 对比玩家</span><h2 class="panel-title">先选一名对比玩家</h2><p class="cmp-lead">先支持同时对比 1 名玩家；可从已添加账号、排行榜或手动输入添加。</p></div>
          <span class="chip is-ink">未选择</span>
        </div>
        ${renderComparePicker(d)}
      `);
    }
    const src = cmpSourceLabel(p);
    if (!d.picking) {
      return plate('dark train-dark cmp-player', `
        <div class="cmp-slot">
          <div class="cmp-slot-id">
            <span class="cmp-ava" aria-hidden="true">${cmpInitials(p.name)}</span>
            <div class="cmp-slot-txt">
              <span class="cmp-pick-k">对比玩家 / OPPONENT</span>
              <b title="${esc(p.name)}">${esc(p.name)}</b>
              <small>${esc(p.id)}${src ? ' · ' + esc(src) : ''}</small>
            </div>
          </div>
          <div class="cmp-slot-acts">
            <button class="bm-btn is-sm" type="button" data-mv-cmp-change>更换玩家</button>
            <button class="bm-btn is-sm" type="button" data-mv-cmp-remove>移除</button>
          </div>
        </div>
      `);
    }
    return plate('dark train-dark cmp-player', `
      <div class="panel-head">
        <div><span class="p-kicker ink">PLAYER / 更换对比玩家</span><h2 class="panel-title">当前：${esc(p.name)}</h2></div>
        <button class="bm-btn is-sm" type="button" data-mv-cmp-cancel-pick>取消更换</button>
      </div>
      ${renderComparePicker(d)}
    `);
  }
  function renderTrainCompareResult(d) {
    const p = d.player;
    if (!p) return '';
    const radarHtml = renderCompareRadar(d);
    const errs = [];
    if (d.myError) errs.push('我方数据：' + d.myError);
    if (d.otherError) errs.push('对方数据：' + d.otherError);
    if ((d.myLoading || d.otherLoading) && !d.summary) {
      return plate('dark train-dark cmp-result', `
        <div class="cmp-state is-loading">
          <b>正在读取 ${esc(p.name)} 的 Benchmark 进度…</b>
          <small>${d.myLoading ? '同时同步我的 Benchmark 数据。' : '我的进度已就绪。'}</small>
        </div>
        ${radarHtml}
      `);
    }
    if (errs.length || !d.summary) {
      return plate('dark train-dark cmp-result', `
        <div class="panel-head">
          <div><span class="p-kicker ink">COMPARE / 对比结果</span><h2 class="panel-title">暂时没法对比</h2></div>
          <button class="bm-btn is-primary" type="button" data-mv-cmp-retry>重新读取</button>
        </div>
        <div class="cmp-state is-error">
          ${(errs.length ? errs : ['暂无可用数据，稍后重试。']).map((e) => `<span class="cmp-err-line">${esc(e)}</span>`).join('')}
          <small>如果对方没打过这个 Benchmark，或数据接口不可用，就读不到；不会用估算值代替。</small>
        </div>
        ${radarHtml}
      `);
    }
    const s = d.summary;
    const mine = s.mine, oth = s.other;
    const pct = (v) => Math.round(Math.max(0, Math.min(1, Number(v) || 0)) * 100) + '%';
    const tierBadge = (side) => {
      const c = side.color || '#93A7AE';
      return `<span class="cmp-tier" style="--tc:${esc(c)};--tc-ink:${esc(cmpInk(c))}">${esc(side.name || '—')}</span>`;
    };
    const td = s.tierDiff || 0;
    const deltaHead = td > 0 ? `对方高 ${td} 档` : (td < 0 ? `我高 ${-td} 档` : '整体同档位');
    const deltaParts = [];
    if (s.scoreDiff) deltaParts.push(`总进度差 ${s.scoreDiff > 0 ? '对方 +' : '我 +'}${fmt(Math.abs(s.scoreDiff), 2)}`);
    else deltaParts.push('总进度相同');
    if (s.otherUnplayed) deltaParts.push(`对方未打 ${s.otherUnplayed}`);
    if (s.mineUnplayed) deltaParts.push(`我未打 ${s.mineUnplayed}`);
    const deltaSubHtml = deltaParts.map((t) => `<span class="cmp-nowrap">${esc(t)}</span>`).join('<i>·</i>');

    const outcomeChips = `
      <div class="cmp-outcomes" aria-label="对比概览">
        <span>对方领先 <b>${s.otherLead}</b></span>
        <span>我领先 <b>${s.mineLead}</b></span>
        <span>打平 <b>${s.tie}</b></span>
        <span>对方未打 <b>${s.otherUnplayed}</b></span>
        <span>我未打 <b>${s.mineUnplayed}</b></span>
      </div>`;

    const filters = [
      ['all', '全部', d.counts.all],
      ['otherLead', '对方领先', d.counts.otherLead],
      ['mineLead', '我领先', d.counts.mineLead],
      ['otherTodo', '对方未打', d.counts.otherTodo],
      ['mineTodo', '我未打', d.counts.mineTodo]
    ];
    const filterHtml = `
      <div class="cmp-filters">
        <div class="bm-d-fbtns" role="group" aria-label="筛选场景">
          ${filters.map(([k, label, n]) => `<button type="button" class="bm-dfilter${d.filter === k ? ' is-on' : ''}" data-mv-cmp-filter="${k}" aria-pressed="${d.filter === k ? 'true' : 'false'}">${label} <b>${n}</b></button>`).join('')}
        </div>
        <span class="cmp-filter-note">共 ${d.totalRows} 个场景 · 当前 ${d.rows.length} 条</span>
      </div>`;

    const sideCell = (side, tier, tiers) => {
      if (!side.played) return `<span class="cmp-todo">未打</span>`;
      const idx = tier ? (Number(tier.idx) || 0) : 0;
      const on = Math.max(0, Math.min(9, Math.round(idx / Math.max(1, tiers || 9) * 9)));
      const gap = tier && tier.isMax ? '已到顶' : (tier && tier.gap != null ? '距下一档 ' + fmt(tier.gap, 2) : '—');
      const tc = tier && tier.color ? tier.color : '';
      const tst = tc ? ` style="--tc:${esc(tc)};--tc-ink:${esc(cmpInk(tc))}"` : '';
      return `<div class="cmp-side-top"><span class="cmp-score">${esc(fmt(side.score, 2))}</span><span class="cmp-tier"${tst}>${esc((tier && tier.name) || '—')}</span></div>
        <div class="cmp-side-mid">${seg9Tier(on, 9, tc)}</div>
        <small class="cmp-side-gap">${esc(gap)}</small>`;
    };
    const deltaCell = (r) => {
      if (r.status === 'both') {
        if (r.outcome === 'mineLead') {
          const label = r.tierDiff ? `我 +${-r.tierDiff} 档` : '我领先';
          const sf = r.scoreDiff > 0 ? '对方 +' : '我 +';
          return `<b class="is-up">${esc(label)}</b><small>分差 ${esc(sf + fmt(Math.abs(r.scoreDiff), 2))}</small>`;
        }
        if (r.outcome === 'otherLead') {
          const label = r.tierDiff ? `对方 +${r.tierDiff} 档` : '对方领先';
          const sf = r.scoreDiff > 0 ? '对方 +' : '我 +';
          return `<b class="is-down">${esc(label)}</b><small>分差 ${esc(sf + fmt(Math.abs(r.scoreDiff), 2))}</small>`;
        }
        return `<b class="is-even">同档持平</b><small>分数相同</small>`;
      }
      if (r.status === 'mineOnly') return `<b class="is-even">对方未打</b><small>仅我有成绩</small>`;
      if (r.status === 'otherOnly') return `<b class="is-even">我未打</b><small>对方有成绩</small>`;
      return `<b class="is-even">都未打</b><small>—</small>`;
    };
    const rowsHtml = d.rows.map((r) => {
      const sub = [r.catName, r.subName].filter(Boolean).join(' · ');
      const base = r.tiers
        ? `<b>${r.tiers} 档</b><small>首档 ${esc(fmt(r.first, 2))} · 最高 ${esc(fmt(r.top, 2))}</small>`
        : `<b>—</b><small>无档位阈值</small>`;
      return `<div class="cmp-srow is-${esc(r.outcome)}">
        <div class="cmp-sc">
          <button type="button" class="cmp-scname" data-mv-inspect="scenario" data-mv-scen-name="${esc(r.name)}" title="查看 ${esc(r.name)} 的场景详情">${esc(r.name)}</button>
          <small>${esc(sub || '—')}</small>
        </div>
        <div class="cmp-base">${base}</div>
        <div class="cmp-side cmp-me"><span class="cmp-col-lab">我</span>${sideCell(r.mine, r.mine.tier, r.tiers)}</div>
        <div class="cmp-side cmp-other"><span class="cmp-col-lab">对方</span>${sideCell(r.other, r.other.tier, r.tiers)}</div>
        <div class="cmp-delta">${deltaCell(r)}</div>
      </div>`;
    }).join('');
    const tableHtml = d.rows.length
      ? `<div class="cmp-table">
          <div class="cmp-srow is-head">
            <span>场景 / SCENARIO</span><span>基准刻度</span><span>我 / ME</span><span>对方 / OTHER</span><span>差值 / Δ</span>
          </div>
          ${rowsHtml}
        </div>`
      : `<div class="mv-empty-note">${d.filterEmpty ? '当前筛选下没有场景，换一个筛选条件。' : '当前 Benchmark 没有可对比的场景。'}</div>`;

    return plate('dark train-dark cmp-result', `
      <div class="panel-head">
        <div><span class="p-kicker ink">PLAYER COMPARE / 玩家对比</span><h2 class="panel-title">${esc(d.bench.name)} · ${esc(d.bench.diff)}</h2></div>
        <div class="cmp-result-tools"><button class="bm-btn is-sm" type="button" data-mv-cmp-retry>刷新</button></div>
      </div>
      <div class="cmp-sum">
        <div class="cmp-sum-card cmp-sum-base">
          <span class="cmp-sum-role">基准 / BENCH</span>
          <b title="${esc(d.bench.name)}">${esc(d.bench.name)}</b>
          <span class="cmp-sum-rank"><span class="cmp-tier is-base">${esc(d.bench.diff || '—')}</span><strong>${esc(String(d.bench.scenes || 0))} 场景</strong></span>
          <small>${esc(String(d.bench.tiers || 0))} 个档位 · 逐场景同一把尺子</small>
        </div>
        <div class="cmp-sum-card">
          <span class="cmp-sum-role">我 / ME</span>
          <b title="${esc(d.me.name)}">${esc(d.me.name)}</b>
          <span class="cmp-sum-rank">${tierBadge(mine)}<strong>${esc(fmt(mine.score, 2))}</strong></span>
          <small>已打 ${mine.played}/${mine.total} · 到顶 ${mine.maxed} · 档位进度 ${pct(mine.avgTierPct)}</small>
        </div>
        <div class="cmp-sum-card">
          <span class="cmp-sum-role">对方 / OTHER</span>
          <b title="${esc(p.name)}">${esc(p.name)}</b>
          <span class="cmp-sum-rank">${tierBadge(oth)}<strong>${esc(fmt(oth.score, 2))}</strong></span>
          <small>已打 ${oth.played}/${oth.total} · 到顶 ${oth.maxed} · 档位进度 ${pct(oth.avgTierPct)}</small>
        </div>
        <div class="cmp-sum-card cmp-sum-delta">
          <span class="cmp-sum-role">差值 / Δ</span>
          <b>${esc(deltaHead)}</b>
          <small>${deltaSubHtml}</small>
        </div>
      </div>
      ${radarHtml}
      ${outcomeChips}
      ${filterHtml}
      ${tableHtml}
    `);
  }
  function renderTrainCompare(d) {
    const chips = [];
    if (d.bench) chips.push(`${d.bench.name} · ${d.bench.diff}`);
    chips.push(d.player ? '1 名玩家' : '未选玩家');
    const benchHtml = renderTrainCompareBench(d);
    const playerHtml = renderTrainComparePlayer(d);
    const resultHtml = renderTrainCompareResult(d);
    return `<div class="mv-screen is-compareview">
      ${head('EVXL // TRAINING · COMPARE', '训练', 'TRAINING', chips, '以当前 Benchmark 的档位为共同刻度，逐场景对比你与另一名玩家。')}
      ${trainTabs('compare')}
      <div class="cmp-body">${benchHtml}${playerHtml}${resultHtml}</div>
    </div>`;
  }

  function renderBenchOverview(d) {
    const opts = d.options.map((o) => `<option value="${esc(o.v)}"${o.sel || o.v === d.val ? ' selected' : ''}>${esc(o.t)}</option>`).join('');
    const ov = d.detail && d.detail.overall ? d.detail.overall : null;
    const ovColor = ov && ov.color ? ov.color : '';
    const rankStyle = ovColor ? ` style="--tc:${esc(ovColor)};--tc-ink:${esc(cmpInk(ovColor))}"` : '';
    return plate('dark train-dark bm-overview', `
      <div class="bm-ov">
        <div class="bm-rankbox${ovColor ? ' has-tier' : ''}"${rankStyle}><b>${esc(d.rank || '—')}</b><small>当前档位</small></div>
        <div class="bm-ov-main">
          <span class="p-kicker ink">BENCHMARK / 当前基准</span>
          <h2 class="bm-bmname">${esc(d.name || '—')}</h2>
          <p class="bm-sub">${esc(d.sub || '')}</p>
        </div>
        <div class="bm-metas">${(d.meta || []).map((m) => `<span>${esc(m)}</span>`).join('')}</div>
      </div>
      <div class="bm-tools">
        <label class="bm-tool-lab" for="mv-bm-select">切换基准</label>
        <select class="bm-select" id="mv-bm-select" data-mv-bm-select>${opts}</select>
        <button class="bm-btn" type="button" data-mv-bm-reload>刷新</button>
        ${d.openHref ? `<a class="bm-btn is-primary" href="${esc(d.openHref)}" title="在 KovaaK's 中打开整个播放列表">打开播放列表 →</a>` : ''}
      </div>
      ${d.diffBtns && d.diffBtns.length ? `<div class="bm-diffpills" role="group" aria-label="切换难度">
        ${d.diffBtns.map((b) => `<button type="button" class="bm-diffpill${b.on ? ' is-on' : ''}" data-mv-bmdiff="${esc(b.name)}" aria-pressed="${b.on ? 'true' : 'false'}">${esc(b.name)}</button>`).join('')}
      </div>` : ''}
    `);
  }

  function renderTrainBench(d) {
    const focus = d.focus || '';
    let fCat = '', fSub = '';
    if (focus) {
      const ix = focus.indexOf('·');
      if (ix >= 0) { fCat = focus.slice(0, ix).trim(); fSub = focus.slice(ix + 1).trim(); }
      else fSub = focus.trim();
    }
    let nearList = d.near;
    let focusResolved = false;
    if (focus && d.detail) {
      const cats = d.detail.categories || [];
      const cat = cats.find((c) => clean(c.name).toLowerCase() === fCat.toLowerCase())
        || cats.find((c) => fCat.toLowerCase().indexOf(clean(c.name).toLowerCase()) >= 0);
      const sub = cat ? (cat.subs || []).find((s) => clean(s.name).toLowerCase() === fSub.toLowerCase()) : null;
      if (cat && sub) {
        focusResolved = true;
        nearList = (sub.scenarios || [])
          .filter((sc) => sc.played && sc.tier && !sc.tier.isMax && sc.tier.gap != null && Number(sc.tier.gap) > 0)
          .sort((a, b) => Number(a.tier.gap || 0) - Number(b.tier.gap || 0)).slice(0, 12)
          .map((sc) => ({
            name: sc.name, cat: `${cat.name} / ${sub.name}`,
            score: fmt(sc.score, 2), gap: fmt(sc.tier.gap, 2), rate: '', tier: sc.tier.name || '',
            href: sc.playUrl || scenarioUrl(sc.name)
          }));
      }
    }
    if (focus && !d.detail) {
      nearList = d.near.filter((r) => clean(r.cat).toLowerCase() === fSub.toLowerCase());
    }
    const weakRows = d.weak.map((w) => {
      const on = focus === w.name;
      const tc = w.tierColor || '';
      const wst = tc ? ` style="--tc:${esc(tc)};--tc-ink:${esc(cmpInk(tc))}"` : '';
      return `<button type="button" class="bm-weak-row${on ? ' is-on' : ''}${tc ? ' has-tier' : ''}" data-mv-bm-weak="${esc(w.name)}" aria-pressed="${on ? 'true' : 'false'}" title="联动右侧优先打：${esc(w.name)}"${wst}>
        <span class="bm-weak-nm" title="${esc(w.name)}">${esc(w.name)}</span>
        ${seg9Tier(Math.max(0, Math.min(9, Math.round(w.w / 100 * 9))), 9, tc)}
        <b>${esc(w.pct)}</b>
      </button>`;
    }).join('');
    const nearRows = nearList.map((r, i) => `
      <div class="bm-near-row">
        <span class="bm-near-idx">${pad2(i + 1)}</span>
        <button type="button" class="bm-near-main" data-mv-inspect="scenario" data-mv-scen-name="${esc(r.name)}" title="查看 ${esc(r.name)} 的诊断与训练入口"><b>${esc(r.name)}</b><small>${esc(r.cat)}${r.score ? ` · 当前 ${esc(r.score)}` : ''}</small></button>
        <span class="bm-near-gap"><b>${r.gap ? `差 ${esc(r.gap)}` : '—'}</b><small>${esc([r.tier, r.rate].filter(Boolean).join(' · ') || '—')}</small></span>
        ${r.href ? `<a class="bm-play" href="${esc(r.href)}" title="在 KovaaK's 中打开" aria-label="在 KovaaK's 中打开 ${esc(r.name)}">▶</a>` : '<span></span>'}
      </div>`).join('');
    /* 顶部 chips 与下方 Benchmark 概览里的 metas 重复，只保留概览那一处 */
    return `<div class="mv-screen is-benchview">
      ${head('EVXL // TRAINING · DIAGNOSIS', '训练', 'TRAINING', [], '左侧点最弱分类，右侧只看该子分类里离下一档最近的场景；点场景看详情。')}
      ${trainTabs('bench')}
      ${renderBenchOverview(d)}
      <div class="bm-grid">
        ${plate('dark bm-weak', `
          <div class="panel-head">
            <div><span class="p-kicker">WEAKEST / 最弱分类</span><h2 class="panel-title">先补最短的板</h2></div>
            <div class="bm-seg">${d.modeBtns.map((b) => `<button class="${b.on ? 'is-on' : ''}" type="button" data-mv-bm-mode="${esc(b.mode)}">${esc(b.label)}</button>`).join('')}</div>
          </div>
          <div class="bm-weak-list">${weakRows || '<div class="mv-empty-note">暂无档位数据。</div>'}</div>
        `)}
        ${plate('dark train-dark bm-near', `
          <div class="panel-head">
            <div><span class="p-kicker ink">NEXT TIER / 优先打</span><h2 class="panel-title">${focus ? `重点场景 · ${esc(fSub)}` : '离下一档最近的场景'}</h2><p class="bm-near-sub">${focus ? `来自最弱分类 ${esc(fCat)} · 点分类可切换` : '点左侧最弱分类，右侧只看该子分类可提升场景。'}</p></div>
            ${focus ? `<button type="button" class="bm-focus-chip" data-mv-bm-weak-clear="1" title="清除分类联动">${esc(fSub || focus)} · ${nearList.length} ✕</button>` : `<span class="chip is-ink">${d.near.length} 个</span>`}
          </div>
          <div class="bm-near-list">${nearRows || `<div class="mv-empty-note">${focusResolved ? '该子分类当前没有可提升场景，换一个最弱分类或清除联动。' : (focus ? '该子分类暂无优先打场景。' : '暂无可用场景。')}</div>`}</div>
        `)}
      </div>
    </div>`;
  }

  function renderTrainTrack(d) {
    const detail = d.detail
      ? renderBenchDetail(d)
      : plate('dark train-dark bm-detail', `<div class="bm-d-empty">${d.loading ? '正在同步 Benchmark 数据…' : esc(d.error || '暂无全档位数据。')}</div>`);
    const cmpP = (appState().compare && appState().compare.player) || null;
    const cmpEntry = `<div class="cmp-entry">
      <div class="cmp-entry-txt">
        <span class="p-kicker ink">PLAYER COMPARE / 玩家对比</span>
        <p class="cmp-entry-lead">${cmpP ? `当前对比玩家：${esc(cmpP.name)} · 在同一档位刻度下逐场景看差距。` : '加入 1 名玩家，用同一套 Benchmark 档位逐场景对比。'}</p>
      </div>
      <button type="button" class="bm-btn is-primary" data-mv-cmp-open>${cmpP ? '查看玩家对比 →' : '加入对比 →'}</button>
    </div>`;
    return `<div class="mv-screen is-trackview">
      ${head('EVXL // TRAINING · BENCHMARK', '训练', 'TRAINING', [], '按 Benchmark 全档位查看每个场景的分数、阈值与距下一档差距。')}
      ${trainTabs('track')}
      ${renderBenchOverview(d)}
      ${cmpEntry}
      ${detail}
    </div>`;
  }

  function renderBenchDetail(d) {
    const t = d.detail;
    if (!t) return '';
    const ov = t.overall || {};
    const st = t.stats || {};
    const counts = t.counts || { all: 0, gap: 0, todo: 0, max: 0 };
    const filter = d.filter || 'all';
    const tierSel = d.tier || '';
    const filters = [['all', '全部', counts.all], ['gap', '可提升', counts.gap], ['todo', '未打', counts.todo], ['max', '已到顶', counts.max]];
    const distMax = Math.max.apply(null, (t.dist || []).map((x) => x.count).concat([1]));
    const rnAll = t.rankNames || [];
    const namedMax = Math.max(1, Number(t.tierMax) || (rnAll.length - (rnAll[0] === 'No Rank' ? 1 : 0)) || 1);
    const selDist = (t.dist || []).find((x) => x.name === tierSel);
    const selTc = selDist && selDist.color ? selDist.color : '';
    const chipStyle = selTc ? ` style="--tc:${esc(selTc)};--tc-ink:${esc(cmpInk(selTc))}"` : '';
    const distHtml = (t.dist || []).map((x) => {
      const rowStyle = x.color ? ` style="--tc:${esc(x.color)};--tc-ink:${esc(cmpInk(x.color))}"` : '';
      const barStyle = `width:${Math.max(x.count ? 3 : 0, Math.round(x.count / distMax * 100))}%${x.color ? `;--tc:${esc(x.color)}` : ''}`;
      return `
      <button type="button" class="bm-dist-row${tierSel === x.name ? ' is-on' : ''}${x.color ? ' has-tier' : ''}" data-mv-bm-tier="${esc(x.name)}" aria-pressed="${tierSel === x.name ? 'true' : 'false'}" ${x.count ? '' : 'disabled'} title="${x.count ? `按档位「${esc(x.name)}」筛选场景` : `档位「${esc(x.name)}」暂无场景`}"${rowStyle}>
        <span class="bm-dist-name">${esc(x.name)}</span>
        <span class="bm-dist-bar"><i class="${x.color ? 'has-tier' : 'is-neutral'}" style="${barStyle}"></i></span>
        <b>${x.count}</b>
      </button>`;
    }).join('');
    const tierCount = Math.max(1, (t.rankNames || []).length);
    const testFilter = (sc) => {
      if (filter === 'todo' && sc.played) return false;
      if (filter === 'gap' && !(sc.played && sc.tier && !sc.tier.isMax && sc.tier.gap != null && sc.tier.gap > 0)) return false;
      if (filter === 'max' && !(sc.played && sc.tier && sc.tier.isMax)) return false;
      if (tierSel) {
        if (tierSel === '未打') { if (sc.played) return false; }
        else if (!(sc.played && sc.tier && (sc.tier.name || '') === tierSel)) return false;
      }
      return true;
    };
    const catsHtml = (t.categories || []).map((c) => {
      const subsHtml = (c.subs || []).map((s) => {
        const list = (s.scenarios || []).filter(testFilter);
        if (!list.length) return '';
        const rows = list.map((sc) => {
          const tier = sc.tier || {};
          const tcol = tier.color || '';
          const maxSteps = tier.isMax ? 9 : Math.max(0, Math.min(9, Math.round((tier.idx || 0) / namedMax * 9)));
          const nextTxt = sc.played
            ? (tier.isMax ? '已达最高档' : (tier.next != null ? `下一档 ${fmt(tier.next, 2)}` : '—'))
            : (tier.next != null ? `首档 ${fmt(tier.next, 2)}` : '—');
          const gapTxt = sc.played ? (tier.isMax ? 'MAX' : (tier.gap != null ? fmt(tier.gap, 2) : '—')) : '未打';
          const tierName = sc.played ? (tier.name || '—') : '未打';
          const badgeStyle = sc.played && tcol ? ` style="--tc:${esc(tcol)};--tc-ink:${esc(cmpInk(tcol))}"` : '';
          return `<div class="bm-srow${sc.played ? '' : ' is-todo'}">
            <span class="bm-snm" title="${esc(sc.name)}">${esc(sc.name)}</span>
            <span class="bm-sscore">${sc.played ? esc(fmt(sc.score, 2)) : '—'}</span>
            <span class="bm-stier"><b class="${sc.played ? (tcol ? 'has-tier' : '') : 'is-todo'}"${badgeStyle}>${esc(tierName)}</b></span>
            <span class="bm-sprog" title="${esc(nextTxt)}">${seg9Tier(maxSteps, 9, tcol)}<small>${esc(nextTxt)}</small></span>
            <span class="bm-sgap">${esc(gapTxt)}</span>
            <span class="bm-sact">
              <button type="button" class="bm-iact" data-mv-inspect="scenario" data-mv-scen-name="${esc(sc.name)}" title="查看场景详情" aria-label="查看 ${esc(sc.name)} 详情">详</button>
              ${sc.playUrl ? `<a class="bm-iact" href="${esc(sc.playUrl)}" title="在 KovaaK's 中打开" aria-label="在 KovaaK's 中打开 ${esc(sc.name)}">▶</a>` : ''}
              ${sc.evxlUrl ? `<a class="bm-iact" href="${esc(sc.evxlUrl)}" target="_blank" rel="noopener" title="在 EVXL 查看该场景" aria-label="在 EVXL 查看 ${esc(sc.name)}">↗</a>` : ''}
            </span>
          </div>`;
        }).join('');
        const subTc = s.tierColor || '';
        const subTst = subTc ? ` style="--tc:${esc(subTc)};--tc-ink:${esc(cmpInk(subTc))}"` : '';
        return `<div class="bm-dsub">
          <div class="bm-dsub-head">
            <span><b>${esc(s.name)}</b><em>${esc(s.played)}/${esc(s.total)}</em></span>
            <span class="bm-dsub-meta">${s.tierName ? `<i class="${subTc ? 'has-tier' : ''}"${subTst}>${esc(s.tierName)}</i>` : ''}<small>档位 ${Math.round((s.avgTierPct || 0) * 100)}%</small></span>
          </div>
          ${rows}
        </div>`;
      }).join('');
      if (!subsHtml) return '';
      return `<div class="bm-dcat">
        <div class="bm-dcat-head">
          <span class="bm-dcat-nm">${esc(c.name)}</span>
          <span class="bm-dcat-meta">${esc(c.played)}/${esc(c.total)} 场景 · 档位 ${Math.round((c.avgTierPct || 0) * 100)}%${c.tierName ? ' · ' + esc(c.tierName) : ''}</span>
        </div>
        ${subsHtml}
      </div>`;
    }).join('');
    const sharecode = t.sharecode || '';
    const metaRows = [
      ['当前难度', d.curDiff || '—'],
      ['BENCHMARK ID', t.benchId || '—'],
      ['参与成绩', t.entries != null ? fmt(t.entries, 0) : '—'],
      ['发布', t.date || '—']
    ].map(([k, v]) => `<div class="bm-dmr"><span>${esc(k)}</span><b title="${esc(v)}">${esc(v)}</b></div>`).join('');
    const shareRow = `<div class="bm-dmr is-wide"><span>SHARECODE</span><b title="${esc(sharecode || '—')}">${esc(sharecode || '—')}</b></div>`;
    const shareBtns = `<div class="bm-d-links">
            ${sharecode ? `<button type="button" class="bm-dcopy" data-p0-copy="${esc(sharecode)}">复制 Sharecode</button>` : ''}
            ${sharecode && window.EVXL_BENCH ? `<a class="bm-dcopy is-primary" href="${esc(window.EVXL_BENCH.playlistUrl(sharecode) || '#')}" title="在 KovaaK's 打开整个播放列表">Playlist ▶</a>` : ''}
            ${t.sheet ? `<a class="bm-dcopy" href="${esc(t.sheet)}" target="_blank" rel="noopener">官方表格 ↗</a>` : ''}
          </div>`;
    const catCount = (t.categories || []).length;
    const subCount = (t.categories || []).reduce((n, c) => n + ((c.subs || []).length), 0);
    return plate('dark train-dark bm-detail', `
      <div class="bm-d-top">
        <div><span class="p-kicker ink">FULL DETAIL / 全档位明细</span><h2 class="panel-title">场景阈值与进度</h2></div>
        <span class="bm-d-count">${catCount} 分类 · ${subCount} 子分类 · ${counts.all} 场景</span>
      </div>
      <div class="bm-d-summary">
        <div class="bm-d-score">
          <span>总进度 / OVERALL</span>
          <div class="bm-d-scoreline">
            <b>${esc(fmt(ov.score, 2))}</b>
            <div class="bm-d-scorebar">${seg9Tier(Math.max(0, Math.min(9, ov.idx || 0)), 9, ov.color || '')}</div>
          </div>
          <small class="bm-d-scmeta"><span class="sc-tier${ov.color ? ' has-tier' : ''}"${ov.color ? ` style="--tc:${esc(ov.color)};--tc-ink:${esc(cmpInk(ov.color))}"` : ''}>${esc(ov.name || '—')}</span><span>已打 <b>${esc(st.played || 0)}/${esc(st.total || 0)}</b></span><span>到顶 <b>${esc(st.maxed || 0)}</b></span></small>
        </div>
        <div class="bm-d-meta">
          <div class="bm-d-meta-grid">${metaRows}${shareRow}</div>
          ${shareBtns}
        </div>
        <div class="bm-d-dist">
          <span class="bm-d-lab">档位分布 / TIER DIST</span>
          <div class="bm-d-dist-grid">${distHtml || '<div class="mv-empty-note">暂无场景数据。</div>'}</div>
        </div>
        <details class="bm-d-fold">
          <summary>玩法信息与档位分布</summary>
          <div class="bm-d-fold-body">
            <div class="bm-d-meta-grid">${metaRows}${shareRow}</div>
            ${shareBtns}
            <div class="bm-d-dist-grid">${distHtml || '<div class="mv-empty-note">暂无场景数据。</div>'}</div>
          </div>
        </details>
      </div>
      <div class="bm-d-filters">
        <div class="bm-d-fbtns" role="group" aria-label="筛选场景">
          ${filters.map(([k, label, n]) => `<button type="button" class="bm-dfilter${filter === k ? ' is-on' : ''}" data-mv-bmfilter="${k}" aria-pressed="${filter === k ? 'true' : 'false'}">${esc(label)} <b>${n}</b></button>`).join('')}
        </div>
        <span class="bm-d-legend">${tierSel ? `<button type="button" class="bm-tier-chip${selTc ? ' has-tier' : ''}"${chipStyle} data-mv-bm-tier-clear="1" title="清除档位筛选">档位 ${esc(tierSel)} ✕</button> · ` : ''}点档位可筛选 · 详 查看 · ▶ 启动 · ↗ EVXL</span>
      </div>
      <div class="bm-dtable">
        <div class="bm-srow is-head">
          <span class="bm-snm">场景 / SCENARIO</span>
          <span class="bm-sscore">分数</span>
          <span class="bm-stier">当前档位</span>
          <span class="bm-sprog">下一档阈值</span>
          <span class="bm-sgap">差距</span>
          <span class="bm-sact">操作</span>
        </div>
        ${catsHtml || `<div class="mv-empty-note">当前筛选下没有场景，换一个筛选条件${tierSel ? '或清除档位筛选' : ''}。</div>`}
      </div>
    `);
  }

  function renderTrainPlan(d) {
    const targets = d.targetBtns.map((b) => `<button type="button" class="plan-tbtn ${b.on ? 'is-on' : ''}" data-mv-plan-target="${esc(b.id)}">${esc(b.label)}</button>`).join('');
    const projs = d.projections.length ? `<div class="plan-proj-grid">${d.projections.map((p) => `
      <div class="plan-proj">
        <span class="pp-l">${esc(p.k)}</span>
        <span class="pp-vals"><b>${esc(p.from)}</b><i>→</i><b class="is-to">${esc(p.to)}</b></span>
        <small title="${esc(p.rank)}">${esc(p.rank)}</small>
      </div>`).join('')}</div>` : `<p class="plan-empty">${esc(d.emptyNote || '尚未选择场景。')}</p>`;

    const lists = d.lists.map((l, pi) => {
      const open = !!d.more[pi];
      const shown = open ? l.items : l.items.slice(0, 12);
      const sortOpts = l.sortOpts.map((o) => `<option value="${esc(o.v)}"${o.sel || o.v === l.sortVal ? ' selected' : ''}>${esc(o.t)}</option>`).join('');
      const rows = shown.map((it, ii) => `
        <div class="plan-trow ${it.picked ? 'is-picked' : ''}">
          <button class="plan-chk" type="button" data-mv-plan-chk="${pi}:${ii}" aria-label="${it.picked ? '从计划移除' : '加入计划'} ${esc(it.name)}" aria-pressed="${it.picked ? 'true' : 'false'}">${it.picked ? '✓' : ''}</button>
          <span class="pt-name" title="${esc(it.name)}"><b>${esc(it.name)}</b></span>
          <span class="pt-info" title="${esc(it.info)}">${esc(it.info)}</span>
          <span class="pt-gain"><b>${esc(it.gain)}</b><small>${esc(it.gainSub)}</small></span>
          ${it.href ? `<a class="bm-play" href="${esc(it.href)}" title="在 KovaaK's 中打开" aria-label="在 KovaaK's 中打开 ${esc(it.name)}">▶</a>` : '<span></span>'}
        </div>`).join('');
      return plate('dark train-dark plan-table', `
        <div class="panel-head">
          <div><span class="p-kicker ink">PLAN LIST 0${pi + 1}</span><h2 class="panel-title">${esc(l.title)}</h2></div>
          <div class="plan-list-tools">
            ${sortOpts ? `<select class="bm-select is-sm" data-mv-plan-sort="${pi}" aria-label="排序">${sortOpts}</select>` : ''}
            ${l.dirTxt ? `<button class="bm-btn is-sm" type="button" data-mv-plan-dir="${pi}">${esc(l.dirTxt)}</button>` : ''}
            <span class="chip is-ink">${esc(l.hint || (l.items.length + ' 条'))}</span>
          </div>
        </div>
        <div class="plan-tbl">
          <div class="plan-trow is-head"><span></span><span>场景 / SCENE</span><span>位置与目标</span><span>增益</span><span></span></div>
          ${rows || '<div class="mv-empty-note">暂无场景。</div>'}
        </div>
        ${l.items.length > 12 ? `<button class="plan-more" type="button" data-mv-plan-more="${pi}">${open ? '收起' : `展开全部 ${l.items.length} 条`}</button>` : ''}
      `);
    }).join('');

    return `<div class="mv-screen">
      ${head('EVXL // TRAINING · PLAN', '训练', 'TRAINING', d.targetBtns.length ? [`目标 ${((d.targetBtns.find((b) => b.on) || {}).label || '—')}`, `已选 ${d.clearTxt.match(/\d+/)?.[0] || '0'} 项`] : [], '勾选场景，实时预估总评变化。')}
      ${trainTabs('plan')}
      ${plate('dark train-dark plan-summary', `
        <div class="panel-head">
          <div><span class="p-kicker ink">PLAN / 提升计划</span><h2 class="panel-title">目标档位与预估</h2></div>
          <div class="plan-tools">
            <div class="plan-target" role="group" aria-label="目标档位">${targets}</div>
            <button class="plan-clear" type="button" data-mv-plan-clear ${d.clearDisabled ? 'disabled' : ''}>${esc(d.clearTxt)}</button>
          </div>
        </div>
        ${projs}
      `)}
      <div class="plan-lists">${lists}</div>
    </div>`;
  }

  /* ============================================================
   * 场记：样板结构（平面电青核心读数 + 今日基准 NODE INDEX + 纸灰选中项）
   * 数据/选中/事件都从隐藏的旧 live 页镜像，不碰 live.js 逻辑
   * ========================================================== */
  /* v1.34.42 · 最近 20 场（B 记分纸 + A 明细）：跨天、始终显示。
     数据源 = state.localRuns（本机 KovaaK stats 逐局，Rust 侧已按时间倒序、最多 120 条）。
     只读，不改 state、不写盘；未归属当前账号（或多账号未认领）时返回空 → 整块不渲染。 */
  function recentRunsForLive(limit) {
    const st = appState();
    const local = st.local || null;
    const owner = local && local.ownerId ? String(local.ownerId) : '';
    const curId = st.cfg && st.cfg.playerId ? String(st.cfg.playerId) : '';
    const owned = !!(local && local.ok && (!owner || !curId || owner === curId));
    if (!owned) return { items: [], summary: null };
    const runs = Array.isArray(st.localRuns) ? st.localRuns : [];
    const bestBy = {};
    const scenes = Array.isArray(st.localScenes) ? st.localScenes : [];
    for (let i = 0; i < scenes.length; i++) {
      const s = scenes[i];
      if (!s || !s.name) continue;
      const b = Number(s.best);
      if (Number.isFinite(b) && b > 0) bestBy[String(s.name).trim().toLowerCase()] = b;
    }
    const sorted = runs
      .filter((r) => r && r.scene && Number.isFinite(Number(r.score)) && Number(r.score) > 0)
      .slice()
      .sort((a, b) => {
        const x = String(a.at || ''), y = String(b.at || '');
        return x < y ? 1 : (x > y ? -1 : 0);   /* 同格式 "YYYY-MM-DD HH:MM:SS"，字典序即时间序；不 Date.parse 免得时区偏移 */
      });
    const top = sorted.slice(0, limit);
    const items = [];
    const sceneSet = {};
    let pbCount = 0;
    let unfinCount = 0;
    for (let i = 0; i < top.length; i++) {
      const r = top[i];
      const scene = String(r.scene || '');
      const key = scene.trim().toLowerCase();
      const score = Number(r.score);
      const at = String(r.at || '');
      const best = bestBy[key];
      const pb = best != null && score >= best - 1e-6;
      const ratio = best > 0 ? score / best : null;
      const near = !pb && ratio != null && ratio >= 0.95;
      const fin = r.done !== false;
      const today = !!r.today;
      let delta = null;
      for (let j = i + 1; j < top.length; j++) {
        if (String(top[j].scene || '').trim().toLowerCase() === key) { delta = score - Number(top[j].score); break; }
      }
      const scoreTxt = fmt(score, 2).replace(/\.00$/, '');
      const accN = Number(r.accuracy);
      const accTxt = Number.isFinite(accN) && accN > 0 ? accN.toFixed(1) + '%' : '';
      const ttkN = Number(r.ttk);
      const ttkTxt = Number.isFinite(ttkN) && ttkN > 0 ? ttkN.toFixed(2) : '';
      const shortAt = today ? at.slice(11, 16) : at.slice(5, 16);
      const deltaTxt = delta == null ? '' : (delta > 0 ? '+' : (delta < 0 ? '-' : '±')) + fmt(Math.abs(delta), 2).replace(/\.00$/, '');
      const info = [
        at, scene, scoreTxt + ' PTS',
        accTxt ? 'ACC ' + accTxt : '',
        ttkTxt ? 'TTK ' + ttkTxt : '',
        pb ? '刷新 PB' : (near && ratio != null ? 'PB 的 ' + Math.round(ratio * 100) + '%' : ''),
        fin ? '' : '未完'
      ].filter(Boolean).join(' · ');
      if (pb) pbCount++;
      if (!fin) unfinCount++;
      sceneSet[key] = 1;
      items.push({
        idx: i, id: String(r.id || ('r' + i + at)), scene, at, shortAt, score, scoreTxt, accTxt, ttkTxt,
        pb, near, fin, today, delta, deltaTxt,
        deltaDir: delta == null || delta === 0 ? '' : (delta > 0 ? 'is-up' : 'is-down'),
        info
      });
    }
    const summary = {
      n: items.length,
      scenes: Object.keys(sceneSet).length,
      pb: pbCount,
      unfin: unfinCount,
      latestAt: items.length ? items[0].shortAt : '—'
    };
    return { items, summary };
  }
  function readLive() {
    const scr = document.getElementById('scr-live');
    if (!scr) return null;
    const page = scr.querySelector('.lv-page');
    if (!page) return null;

    const emptyEl = scr.querySelector('#lv-empty');
    const isEmpty = !emptyEl || !emptyEl.hidden;
    const rows = Array.from(scr.querySelectorAll('#lv-list .lv-row')).map((b) => ({
      id: b.getAttribute('data-id') || '',
      code: txt(b, '.c') || '—',
      name: txt(b, '.n') || '',
      pct: txt(b, '.p') || '—',
      runs: txt(b, '.r') || '0',
      sel: b.classList.contains('is-on')
    }));
    const sel = rows.find((r) => r.sel) || rows[0] || null;
    const idTxt = (id) => clean((scr.querySelector('#' + id) || {}).textContent || '');
    const sync = idTxt('lv-sync') || '—';
    const syncVal = parseFloat(String(sync).replace(/[^\d.]/g, ''));
    const totalRuns = idTxt('lv-rail-runs') || '0';
    const nodesLabel = idTxt('lv-rail-nodes') || '';
    const kovaak = idTxt('lv-kovaak') || '';
    const stateTxt = idTxt('lv-rail-state') || '';
    const detail = sel ? {
      name: idTxt('lv-sel-name') || sel.name,
      score: idTxt('lv-score') || '—',
      pb: idTxt('lv-gauge-pct') || sel.pct,
      acc: idTxt('lv-acc') || '—',
      ttk: idTxt('lv-ttk') || '—',
      sens: idTxt('lv-sens') || '—',
      dpi: idTxt('lv-dpi') || '—',
      runs: idTxt('lv-delta') || `${sel.runs} 局`
    } : null;
    const emptyTitle = idTxt('lv-empty-title') || '还没有今日记录';
    const emptyBodyEl = scr.querySelector('#lv-empty-body');
    const emptyBody = emptyBodyEl ? emptyBodyEl.innerHTML : '先在本机 Kovaak stats 里打一局，<br>或在设置里选择 stats 文件夹。';
    const demo = /DEMO/.test(stateTxt) || (/^(1|true)$/.test(String(new URLSearchParams(location.search).get('live-demo') || '')));
    const simVisible = (() => { const b = scr.querySelector('#lv-sim'); return !!(b && !b.hidden); })();

    /* v1.34.43 · 实时页只留 KvK 实时数据与最近战绩：训练队列/回执已整体搬到「训练 → 按技能领域」底部 */
    /* v1.34.42 · 最近 20 场：数据派生 + 三态默认展开（今日 0 条且跨天有数据 → 首次自动展开明细） */
    const runData = recentRunsForLive(20);
    if (state.liveRunsOpen == null && runData.items.length) state.liveRunsOpen = rows.length === 0;
    if (state.liveRunSel >= runData.items.length) state.liveRunSel = -1;
    const idsKey = runData.items.map((x) => x.id).join('~');
    if (state.liveRunIds == null) state.liveRunIds = idsKey;
    if (idsKey !== state.liveRunIds) {
      const prevSet = {};
      String(state.liveRunIds || '').split('~').forEach((x) => { if (x) prevSet[x] = 1; });
      const hit = runData.items.find((x) => !prevSet[x.id]);
      state.liveRunIds = idsKey;
      state.liveNewId = hit ? hit.id : '';
      if (hit) {
        const nid = hit.id;
        setTimeout(() => {
          try {
            if (state.liveNewId === nid) { state.liveNewId = ''; state.sig.live = ''; schedule(); }
          } catch (err) {}
        }, 900);
      }
    }
    const runs = {
      items: runData.items, summary: runData.summary,
      open: state.liveRunsOpen === true, sel: state.liveRunSel, newId: state.liveNewId || ''
    };
    const runsKey = runs.items.map((x) => [x.id, x.scoreTxt, x.pb ? 1 : 0, x.fin ? 1 : 0, x.deltaTxt, x.today ? 1 : 0].join('~')).join('|')
      + '|o' + (runs.open ? 1 : 0) + '|s' + runs.sel + '|n' + runs.newId;
    const sig = JSON.stringify({ isEmpty, rows, sel: sel && sel.id, sync, totalRuns, nodesLabel, detail, emptyTitle, emptyBody, demo, stateTxt, simVisible, runsKey });
    return { sig, data: { isEmpty, rows, sel, sync, syncVal: Number.isFinite(syncVal) ? syncVal : 0, totalRuns, nodesLabel, detail, emptyTitle, emptyBody, demo, stateTxt, simVisible, runs } };
  }

  function renderLive(d) {
    const coreNum = d.sync && d.sync !== '—' ? String(d.sync).replace(/%$/, '') : '—';
    const coreOn = Math.max(0, Math.min(9, Math.round(d.syncVal / 10)));
    const gapTo90 = Math.max(0, +(90 - d.syncVal).toFixed(1));
    const countStr = d.rows.length ? pad2(d.rows.length) : '00';
    const list = d.rows.map((n, i) => `
      <button class="live-row ${d.sel && n.id === d.sel.id ? 'is-sel' : ''}" type="button" data-mv-live-id="${esc(n.id)}" aria-pressed="${d.sel && n.id === d.sel.id ? 'true' : 'false'}">
        <span class="lr-code">${esc(n.code || ('N' + pad2(i + 1)))}</span>
        <span class="lr-main"><b>${esc(n.name)}</b><small>${esc(n.runs)} 局 · 今日最佳</small></span>
        <span class="lr-pct">${esc(n.pct)}</span>
      </button>`).join('');

    const nodesInner = d.isEmpty || !d.rows.length
      ? `<div class="mv-empty-note"><b style="color:var(--ice);display:block;margin-bottom:4px">${esc(d.emptyTitle)}</b>${d.emptyBody}</div>
         <div class="btn-shadow is-full"><button class="btn btn-cyan btn-wide" type="button" data-mv-go="settings">打开设置</button></div>`
      : list;

    let detailHtml = '';
    if (!d.isEmpty && d.sel && d.detail) {
      const idx = Math.max(1, d.rows.findIndex((r) => r.id === d.sel.id) + 1);
      const actions = [];
      if (d.simVisible) actions.push('<div class="btn-shadow"><button class="btn btn-cyan" type="button" data-mv-live-sim>+ 模拟新一局</button></div>');
      actions.push(`<button class="btn btn-${d.simVisible ? 'ink' : 'cyan'}" type="button" data-mv-go="settings">打开设置</button>`);
      detailHtml = plate('light live-detail', `
        <div class="ld-id"><span>SELECTED</span><b>${esc(d.sel.code)}</b><small>NODE ${pad2(idx)}/${pad2(d.rows.length)}</small></div>
        <div class="ld-main">
          <span class="p-kicker ink">选中项目 / SELECTED NODE</span>
          <h2>${esc(d.detail.name)}</h2>
          <div class="ld-score"><b>${esc(d.detail.score)}</b><span>PTS</span><em>${esc(d.detail.runs)}</em></div>
        </div>
        <div class="ld-stats">
          <div><span>PB</span><b>${esc(d.detail.pb)}</b></div>
          <div><span>ACC</span><b>${esc(d.detail.acc)}</b></div>
          <div><span>TTK</span><b>${esc(d.detail.ttk)}</b></div>
          <div><span>SENS</span><b>${esc(d.detail.sens)}</b></div>
          <div><span>DPI</span><b>${esc(d.detail.dpi)}</b></div>
        </div>
        <div class="ld-actions">${actions.join('')}</div>
      `);
    }

    /* v1.34.43 · 训练队列/回执已从实时页移出 → queuePlateHtml() 挂在训练页底部；实时页不再渲染队列 */

    /* v1.34.42 · 最近 20 场：B 记分纸（常驻 20 格）+ 悬停浮条 + A 两列明细（点开） */
    const rs = d.runs || { items: [], summary: null, open: false, sel: -1, newId: '' };
    let runsPlate = '';
    if (rs.items && rs.items.length) {
      const sm = rs.summary || {};
      const n = rs.items.length;
      const titleN = n >= 20 ? '最近 20 场' : ('最近 ' + n + ' 场');
      const cellsHtml = rs.items.map((it, i) => {
        const cls = 'rs-cell'
          + (it.pb ? ' is-pb' : (it.near ? ' is-near' : ''))
          + (it.fin ? '' : ' is-unfin')
          + (it.today ? ' is-today' : '')
          + (rs.sel === i ? ' is-sel' : '')
          + (rs.newId && it.id === rs.newId ? ' is-new' : '');
        return `<button type="button" class="${cls}" data-mv-run-cell="${i}" data-rs-info="${esc(it.info)}" aria-pressed="${rs.sel === i ? 'true' : 'false'}" aria-label="第 ${i + 1} 场 ${esc(it.scene)} ${esc(it.scoreTxt)} 分${it.pb ? '，刷新 PB' : ''}${it.fin ? '' : '，未完'}"><span class="rs-idx">${pad2(i + 1)}</span><span class="rs-score">${esc(it.scoreTxt)}</span></button>`;
      }).join('');
      const rowHtml = (it, i) => {
        const flag = (it.pb ? '<b class="rs-flag is-pb">PB</b>' : '') + (it.fin ? '' : '<b class="rs-flag is-unfin">未完</b>');
        return `<button type="button" class="rs-row${rs.sel === i ? ' is-sel' : ''}" data-mv-run-row="${i}" data-mv-inspect="scenario" data-mv-scen-name="${esc(it.scene)}" title="查看 ${esc(it.scene)} 场景详情"><span class="rs-r-no">${pad2(i + 1)}</span><span class="rs-r-time">${esc(it.shortAt)}</span><span class="rs-r-name">${esc(it.scene)}</span><span class="rs-r-score">${esc(it.scoreTxt)}</span><span class="rs-r-delta${it.deltaDir ? ' ' + it.deltaDir : ''}">${esc(it.deltaTxt || '—')}</span><span class="rs-r-flag">${flag}</span></button>`;
      };
      const colA = rs.items.slice(0, 10).map((it, i) => rowHtml(it, i)).join('');
      const colB = rs.items.slice(10).map((it, k) => rowHtml(it, k + 10)).join('');
      const stripDef = rs.items[rs.sel >= 0 && rs.sel < n ? rs.sel : 0].info;
      runsPlate = plate('dark rs-plate' + (rs.open ? ' is-open' : ''), `
        <div class="panel-head rs-head">
          <div>
            <span class="p-kicker">RECENT RUNS / 跨天 · 逐局</span>
            <h2 class="panel-title">${titleN}</h2>
          </div>
          <div class="rs-sum">
            <span class="p-tag">${n} 场</span>
            <span class="p-tag">${sm.scenes || 0} 场景</span>
            <span class="p-tag is-pb">PB ×${sm.pb || 0}</span>
            ${sm.unfin ? `<span class="p-tag">未完 ×${sm.unfin}</span>` : ''}
            <span class="p-tag">最新 ${esc(sm.latestAt || '—')}</span>
          </div>
          <button type="button" class="bm-btn is-sm rs-toggle" data-mv-runs-toggle="1" aria-expanded="${rs.open ? 'true' : 'false'}" aria-controls="rs-list">${rs.open ? '收起明细 ▴' : '展开明细 ▾'}</button>
        </div>
        <div class="rs-grid" role="group" aria-label="${titleN} 记分纸">${cellsHtml}</div>
        <div class="rs-strip"><i class="rs-strip-dot" aria-hidden="true"></i><span class="rs-strip-txt" data-rs-def="${esc(stripDef)}">${esc(stripDef)}</span></div>
        ${rs.open ? `<div class="rs-list${colB ? '' : ' is-one'}" id="rs-list"><div class="rs-col">${colA}</div>${colB ? `<div class="rs-col">${colB}</div>` : ''}</div>` : ''}
      `);
    }

    return `<div class="mv-screen">
      ${head("KOVAAK'S // LIVE", "KovaaK's 实时数据", 'LIVE', [`今日 ${d.rows.length} 项`, `核心 ${d.sync || '—'}`], "本机 KovaaK's 的今日成绩，打完一局自动刷新；只有出分了才会记一局。")}

      <div class="live-grid">
        ${plate('hero cyan live-hero', `
          <div class="hero-in">
            <div class="hero-top">
              <span class="tag-black"><i></i>核心读数 / CORE SYNC</span>
              <span class="hero-idx">LOCAL STATS · S·06</span>
            </div>
            <div class="live-core-row">
              ${coreNum === '—'
                ? '<div class="hero-num live-num" style="font-family:var(--mono);font-size:clamp(44px,5vw,76px);align-items:center;line-height:1">—</div>'
                : `<div class="hero-num live-num">${esc(coreNum)}<small>%</small></div>`}
              <div class="live-core-meta"><b>今日均值</b><span title="只有出分了才会记一局">${esc(d.nodesLabel || (d.rows.length + ' 项基准'))} · ${esc(d.totalRuns)} 局</span><small>${d.isEmpty ? 'NO LOCAL STATS' : 'LAST SYNC 刚刚'}</small></div>
            </div>
            <div class="hero-prog">
              <div class="prog-head"><span>目标 <b>90.0%</b></span><span>${d.isEmpty ? '—' : (d.syncVal >= 90 ? '已达标' : `还差 <b>${gapTo90}%</b>`)}</span></div>
              ${seg9(coreOn)}
            </div>
            <div class="hero-foot"><span>CLICK TO SWITCH // DATA IN SYNC</span><span class="barcode" aria-hidden="true"></span></div>
          </div>
        `)}

        ${plate('dark live-nodes', `
          <div class="panel-head">
            <div><span class="p-kicker">NODE INDEX / ${countStr}</span><h2 class="panel-title">今日基准</h2></div>
            <span class="p-tag">SELECT</span>
          </div>
          <div class="live-list">${nodesInner}</div>
        `)}
      </div>

      ${detailHtml}
      ${runsPlate}
    </div>`;
  }

  /* ============================================================
   * 能力：样板结构（纸灰七领域表 + 深色概览/画像/细分标签）
   * ========================================================== */
  const SK_SORT_LABEL = { top: 'TOP%', rank: '名次', strength: '强度' };

  function readSkills() {
    const scr = document.getElementById('scr-skills');
    if (!scr) return null;
    const domains = domainsFromState();
    if (!domains.length) return null;
    const axes = Array.from(scr.querySelectorAll('.st-axis')).slice(0, 4).map((el) => {
      const t = clean(el.textContent);
      const m = t.match(/^(.+?)(\d+(?:\.\d+)?)$/);
      if (!m) return null;
      const v = Math.max(0, Math.min(100, Math.round(parseFloat(m[2]) * 100)));
      return { name: m[1], v };
    }).filter(Boolean);
    const labRows = Array.from(scr.querySelectorAll('.lab-tbl tbody tr'));
    const allTags = labRows.map((tr) => {
      const c = tr.children;
      return {
        name: clean(c[0] ? c[0].textContent : ''),
        skill: clean(c[1] ? c[1].textContent : ''),
        top: clean(c[3] ? c[3].textContent : ''),
        rank: clean(c[4] ? c[4].textContent : ''),
        scenes: clean(c[7] ? c[7].textContent : ''),
        id: tr.getAttribute('data-label') || '',
        kind: tr.getAttribute('data-kind') || ''
      };
    }).filter((x) => x.name);
    const labelCount = labRows.length || (((window.EVXL_APP && EVXL_APP.state && EVXL_APP.state.player && EVXL_APP.state.player.labels) || []).length);
    const spotTxt = clean((scr.querySelector('.fx-spot') || {}).textContent || '');
    const compM = spotTxt.match(/全面性\s*([\d.]+)/);
    const minM = spotTxt.match(/至少\s*(\d+)\s*领域/);
    const ov = state.ovData || {};
    const comp = compM ? compM[1] : ((ov.metrics && ov.metrics[0] && ov.metrics[0].value) || '—');
    const ovTop = (ov.metrics && ov.metrics[0] && ov.metrics[0].top) || '';
    const compSub = ovTop ? '前 ' + ovTop.replace(/^Top\s*/i, '') : (minM ? `至少 ${minM[1]} 领域` : '');
    const sig = JSON.stringify({ domains, axes, allTags, labelCount, comp, compSub, dom: state.skDomain, tag: state.skTag, style: state.skStyle, sort: state.skSort });
    return { sig, data: { domains, axes, allTags, labelCount, comp, compSub } };
  }

  function renderSkills(d) {
    const strongest = d.domains[0];
    const weakest = d.domains[d.domains.length - 1];
    const sk = state.skSort || { key: 'top', dir: 1 };
    const sorted = d.domains.slice().sort((a, b) => {
      const av = sk.key === 'top' ? a.top : sk.key === 'rank' ? (a.rank || 1e9) : a.strength;
      const bv = sk.key === 'top' ? b.top : sk.key === 'rank' ? (b.rank || 1e9) : b.strength;
      return (av - bv) * (sk.dir || 1);
    });
    const rows = sorted.map((s) => `
      <button type="button" class="dt-row cols-skills${state.skDomain === s.name ? ' is-sel' : ''}" data-mv-skills-domain="${esc(s.name)}" data-mv-kind="${esc(s.id)}" data-mv-domain-top="${esc(s.topStr)}" aria-pressed="${state.skDomain === s.name ? 'true' : 'false'}" title="查看 ${esc(s.name)} 的领域诊断与训练入口">
        <div class="cell-name"><b>${esc(s.name)}</b><small>${esc(s.en)}</small></div>
        <span class="cell-mono cell-top">${esc(s.topStr)}</span>
        <span class="cell-mono c-rank">#${esc(fmt(s.rank, 0))}</span>
        <div class="cell-strength c-str"><b>${esc(s.strength)}</b><i><span style="width:${s.strength}%"></span></i></div>
        <span class="c-tag ${esc(s.level)}">${esc(s.tag)}</span>
      </button>`).join('');
    const arrow = (key) => sk.key === key ? (sk.dir === 1 ? '▲' : '▼') : '';
    const headBtn = (key, label) => `<button type="button" class="sort-btn${sk.key === key ? ' is-on' : ''}" data-mv-skills-sort="${key}" aria-label="按${SK_SORT_LABEL[key]}排序">${label}<b>${arrow(key)}</b></button>`;
    const maxAxis = Math.max.apply(null, d.axes.map((a) => a.v).concat([0]));
    const style = state.skStyle || '';
    const profile = d.axes.map((p) => {
      const isAll = p.name === '综合';
      const on = isAll ? !style : style === p.name;
      const inner = `<span>${esc(p.name)}</span><span class="pbar" aria-hidden="true"><i style="width:${p.v}%;${p.v === maxAxis ? '' : 'background:#9FB3B9'}"></i></span><b>${(p.v / 100).toFixed(2)}</b>`;
      if (isAll || SK_STYLE_DOMAINS[p.name]) {
        return `<button type="button" class="profile-row is-link${on ? ' is-on' : ''}" data-mv-skstyle="${esc(p.name)}" aria-pressed="${on ? 'true' : 'false'}" title="${isAll ? '清除打法过滤，显示全部标签' : `只看与「${esc(p.name)}」相关的领域标签`}">${inner}</button>`;
      }
      return `<div class="profile-row is-static">${inner}</div>`;
    }).join('');
    const styleChip = style ? `<button type="button" class="tag-filter style-filter" data-mv-skstyle-clear="1" title="清除打法过滤">打法：${esc(style)} ✕</button>` : '';

    const rawLabelByName = {};
    ((appState().player && appState().player.labels) || []).forEach((l) => { if (l && l.name) rawLabelByName[l.name] = l; });
    const parentDomain = { tracking: 'Reactive tracking', switching: 'Precise switching' };
    const orphanSkill = { 'Infinite health targets': 'Reactive tracking', 'Regenerating targets': 'Precise switching' };
    const skillFor = (t) => {
      if (orphanSkill[t.name]) return orphanSkill[t.name];
      if (t.skill && t.skill !== '—' && t.skill !== '其它') return t.skill;
      const raw = rawLabelByName[t.name];
      return (raw && parentDomain[raw.parent]) || '其它';
    };
    const domainOfTag = (t) => {
      const raw = rawLabelByName[t.name] || {};
      const sf = skillFor(t);
      const pdom = parentDomain[raw.parent] || '';
      return d.domains.find((x) => x.id === t.kind || x.id === raw.parent)
        || d.domains.find((x) => x.name === sf || x.en === sf || (pdom && (x.name === pdom || x.en === pdom)))
        || null;
    };
    const selDom = state.skDomain ? d.domains.find((x) => x.name === state.skDomain) : null;
    const styleDoms = SK_STYLE_DOMAINS[style] || null;
    let pool = selDom
      ? d.allTags.filter((t) => { const sf = skillFor(t); return sf === selDom.name || sf === selDom.en; })
      : d.allTags;
    if (styleDoms) {
      pool = pool.filter((t) => { const dm = domainOfTag(t); return dm && styleDoms.indexOf(dm.name) >= 0; });
    }
    const selTag = state.skTag ? d.allTags.find((t) => t.name === state.skTag) : null;
    const tagBtn = (t) => {
      const dom = domainOfTag(t);
      const kindId = (dom && dom.id) || t.kind || '';
      const domName = (dom && dom.name) || skillFor(t);
      return `<button type="button" class="tag-row${selTag && selTag.name === t.name ? ' is-sel' : ''}" data-mv-skills-tag="${esc(t.name)}" data-mv-tag-id="${esc(t.id || '')}" data-mv-tag-kind="${esc(kindId)}" data-mv-tag-name="${esc(t.name)}" data-mv-tag-domain="${esc(domName)}" data-mv-tag-top="${esc(t.top)}" aria-pressed="${selTag && selTag.name === t.name ? 'true' : 'false'}" title="查看 ${esc(t.name)} 的单项诊断与训练入口"><b>${esc(t.name)}</b><em>${esc(t.skill)}</em><dfn>${esc(t.top)}</dfn></button>`;
    };
    let tags = '';
    if (selDom) {
      tags = pool.map(tagBtn).join('');
    } else {
      /* 完整技能树：7 个领域 × 全部 31 个细分标签；skill 为空的两项按 API parent 归到对应领域 */
      const order = d.domains.slice();
      const groups = order.map((dom) => ({
        label: dom.name,
        en: dom.en,
        list: pool.filter((t) => { const sf = skillFor(t); return sf === dom.name || sf === dom.en; })
      })).filter((g) => g.list.length);
      const used = new Set();
      groups.forEach((g) => g.list.forEach((t) => used.add(t.name)));
      const rest = pool.filter((t) => !used.has(t.name));
      if (rest.length) groups.push({ label: '其它', en: 'OTHER', list: rest });
      tags = groups.map((g) => `<div class="tag-group">
        <div class="tag-group-head"><span>${esc(g.label)}</span><em>${esc(g.en)} · ${g.list.length}</em></div>
        ${g.list.map(tagBtn).join('')}
      </div>`).join('');
      if (!tags) tags = '<p class="screen-lead">当前打法筛选下没有匹配标签，点上方清除或换一个打法。</p>';
    }
    const selTagDom = selTag ? domainOfTag(selTag) : null;
    const selTagKind = selTag ? ((selTagDom && selTagDom.id) || selTag.kind || '') : '';
    const selTagDomain = selTag ? ((selTagDom && selTagDom.name) || skillFor(selTag)) : '';
    const tagCanDrill = !!(selTag && selTag.id && selTagKind);
    const tagDetail = selTag ? (tagCanDrill
      ? `<button type="button" class="tag-detail is-link" data-mv-skills-train="1" data-kind="${esc(selTagKind)}" data-label="${esc(selTag.id)}" data-name="${esc(selTag.name)}" data-domain="${esc(selTagDomain)}" data-top="${esc(selTag.top)}" title="进入训练：查看 ${esc(selTag.name)} 的训练场景"><span>已选标签</span><b>${esc(selTag.name)}</b><em>${esc(selTagDomain)}${selTag.rank ? ' · ' + esc(selTag.rank) : ''}</em><dfn>TOP ${esc(selTag.top)} <i>训练 →</i></dfn></button>`
      : `<div class="tag-detail"><span>已选标签</span><b>${esc(selTag.name)}</b><em>${esc(selTagDomain)}${selTag.rank ? ' · ' + esc(selTag.rank) : ''}</em><dfn>TOP ${esc(selTag.top)}</dfn></div>`) : '';
    const tagTitle = selDom
      ? `<button type="button" class="tag-filter" data-mv-skills-clear="1" title="清除领域筛选">${esc(selDom.name)} ✕</button>`
      : `<span>全部 ${d.allTags.length}</span>`;
    const domDrillBtn = (selDom && !selTag)
      ? `<button type="button" class="skill-train-btn" data-mv-skills-train="1" data-kind="${esc(selDom.id)}" data-label="" data-name="${esc(selDom.name)}" data-domain="${esc(selDom.name)}" data-top="${esc(selDom.topStr)}" title="进入训练：查看 ${esc(selDom.name)} 的场景清单"><span>训练「${esc(selDom.name)}」全部场景</span><i>→</i></button>`
      : '';
    const sideTags = selDom ? `
            <div class="side-block">
              <p class="side-block-title"><span>细分标签 / SUB-TAGS</span><span class="side-filters">${styleChip}${tagTitle}</span></p>
              ${tags || '<p class="screen-lead">当前打法筛选下该领域暂无匹配标签</p>'}
              ${domDrillBtn}
              ${tagDetail}
            </div>` : '';
    const fullTree = !selDom ? plate('dark skills-tree-plate', `
      <div class="result-head-meta">
        <div><span class="p-kicker">SKILL TREE / 完整技能树</span><h2 class="panel-title">${style ? '匹配' : '全部'} ${pool.length} 个细分标签 · ${style ? '按打法过滤' : '按 7 大领域分组'}</h2></div>
        <div class="tree-head-tags">${styleChip}<span class="p-tag">${style ? 'FILTERED' : '7 DOMAINS'} · ${pool.length} TAGS</span></div>
      </div>
      ${tagDetail}
      <div class="tag-tree-grid">${tags}</div>
    `) : '';
    const lead = `${strongest.name} TOP ${strongest.topStr} 为最强领域；${weakest.name} TOP ${weakest.topStr} 是当前短板。点领域或标签查看详情，穿过详情可直接训练；点右侧打法可过滤相关领域标签。`;
    const chips = ['7 领域', `${d.labelCount} 细分标签`, `全面性 ${d.comp}%`];
    return `
      ${head('EVXL // SKILLS', '能力', 'SKILLS', chips, lead)}
      <div class="skills-layout">
        ${plate('light skills-table', `
          <div class="result-head-meta">
            <div><span class="p-kicker ink">领域明细 / DOMAIN TABLE</span><h2 class="panel-title">七项能力 · 按 ${esc(SK_SORT_LABEL[sk.key] || 'TOP%')}${sk.dir === 1 ? '升序' : '降序'}</h2></div>
            <span class="chip is-ink">最强 ${esc(strongest.topStr)}</span>
          </div>
          <div class="table-wrap"><div class="dtable">
            <div class="dt-head cols-skills"><span>领域 / 技能</span>${headBtn('top', 'TOP%')}${headBtn('rank', '名次').replace('class="sort-btn', 'class="sort-btn c-rank')}${headBtn('strength', '强度')}<span class="c-tag">熟练度</span></div>
            ${rows}
          </div></div>
          <p class="skills-hint">点领域或标签打开详情与训练入口 · 点右侧打法过滤标签 · 点表头重排</p>
        `)}
        <div class="skills-side">
          ${plate('dark summary-plate', `
            <span class="p-kicker">结构概览 / SNAPSHOT</span>
            <div class="sum-grid">
              <button type="button" class="sum-cell" data-mv-snap="strong" data-mv-snap-domain="${esc(strongest.name)}" title="查看最强领域 ${esc(strongest.name)} 的诊断"><span>最强领域</span><b>${esc(strongest.name)}</b><small>TOP ${esc(strongest.topStr)}</small></button>
              <button type="button" class="sum-cell" data-mv-snap="weak" data-mv-snap-domain="${esc(weakest.name)}" title="查看最弱领域 ${esc(weakest.name)} 的训练入口"><span>最弱领域</span><b>${esc(weakest.name)}</b><small>TOP ${esc(weakest.topStr)}</small></button>
              <button type="button" class="sum-cell" data-mv-snap="vers" title="打开总览的全面性拆解"><span>全面性</span><b><em>${esc(d.comp)}</em>%</b><small>${esc(d.compSub || '—')}</small></button>
            </div>
          `)}
          ${plate('dark', `
            <div class="side-block" style="margin-top:0;padding-top:0;border-top:0">
              <p class="side-block-title"><span>打法画像 / PLAYSTYLE</span><span>0 — 1</span></p>
              ${profile || '<p class="screen-lead">暂无画像数据</p>'}
            </div>
            ${sideTags}
          `)}
        </div>
      </div>
      ${fullTree}
    `;
  }

  /* ============================================================
   * 跨页骨架：统一 Inspector / 上下文返回 / 训练队列
   * ========================================================== */
  const TAB_CN = { overview: '总览', skills: '能力', results: '成绩', history: '历史轨迹', rankings: '榜单', train: '训练', live: '实时', settings: '设置' };
  const SK_STYLE_DOMAINS = { '追踪': ['精准追踪', '反应追踪'], '点击': ['静态点击', '动态点击'], '转火': ['速度转火', '精确转火'] };
  const SK_PARENT_DOMAIN = { tracking: 'Reactive tracking', switching: 'Precise switching' };
  const SK_ORPHAN_SKILL = { 'Infinite health targets': 'Reactive tracking', 'Regenerating targets': 'Precise switching' };
  const QUEUE_KEY = 'evxl.marathon.queue.v1';

  function ensureQueue() {
    if (state.queueLoaded) return;
    state.queueLoaded = true;
    try {
      const raw = JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
      if (Array.isArray(raw)) {
        state.queue = raw.filter((x) => x && typeof x.name === 'string' && x.name.trim()).map((x) => ({
          name: x.name.trim(), done: !!x.done,
          base: (x.base != null && Number.isFinite(Number(x.base))) ? Number(x.base) : null,
          addedAt: Number(x.addedAt) || Date.now()
        })).slice(0, 40);
      }
    } catch (e) { state.queue = []; }
  }
  function saveQueue() {
    try { localStorage.setItem(QUEUE_KEY, JSON.stringify(state.queue)); } catch (e) {}
  }
  function findResultByName(name) {
    const q = clean(name).toLowerCase();
    if (!q) return null;
    const app = appState();
    const rows = (app.results && app.results.rows) || state.results || [];
    let hit = null;
    for (const r of rows) {
      if (!r || String(r.name || '').trim().toLowerCase() !== q) continue;
      if (!hit || Number(r.score || 0) > Number(hit.score || 0)) hit = r;
    }
    return hit;
  }
  function queueHas(name) {
    ensureQueue();
    const q = clean(name).toLowerCase();
    return !!q && state.queue.some((it) => it.name.toLowerCase() === q);
  }
  /** 队列行的进出场标记：新增向右擦入、标记完成向左回收，只在 1.2s 内的一次渲染里生效。 */
  function flashQueue(name, kind) {
    const q = clean(name).toLowerCase();
    if (!q) return;
    state.qFlash = state.qFlash || {};
    state.qFlash[q] = { kind, t: Date.now() };
  }
  function addQueue(name) {
    const nm = clean(name);
    if (!nm || queueHas(nm)) return;
    const r = findResultByName(nm);
    state.queue.push({ name: nm, done: false, base: r && Number.isFinite(Number(r.score)) ? Number(r.score) : null, addedAt: Date.now() });
    flashQueue(nm, 'new');
    saveQueue();
    queueChanged();
  }
  function removeQueue(name) {
    ensureQueue();
    const q = clean(name).toLowerCase();
    const before = state.queue.length;
    state.queue = state.queue.filter((it) => it.name.toLowerCase() !== q);
    if (state.queue.length !== before) { saveQueue(); queueChanged(); }
  }
  function toggleQueueDone(name) {
    ensureQueue();
    const q = clean(name).toLowerCase();
    const it = state.queue.find((x) => x.name.toLowerCase() === q);
    if (!it) return;
    it.done = !it.done;
    flashQueue(it.name, it.done ? 'done' : 'undo');
    state.receiptStamp = it.done ? Date.now() : 0;
    const cur = findResultByName(it.name);
    if (it.base == null && cur && Number.isFinite(Number(cur.score))) it.base = Number(cur.score);
    saveQueue();
    queueChanged();
  }
  function clearQueue() {
    ensureQueue();
    if (!state.queue.length) return;
    state.queue = [];
    saveQueue();
    queueChanged();
  }
  function toggleQueue(name) {
    ensureQueue();
    if (!clean(name)) return;
    if (queueHas(name)) removeQueue(name); else addQueue(name);
  }
  function queueChanged() {
    /* v1.34.43 · 队列/回执只挂在训练页 → 只失效 train；Inspector 的「已在队列」状态仍要跟着刷新 */
    state.sig.train = '';
    renderInspector();
    schedule();
  }
  function queueReceipt() {
    ensureQueue();
    const items = state.queue.map((it) => {
      const cur = findResultByName(it.name);
      const curScore = cur && Number.isFinite(Number(cur.score)) ? Number(cur.score) : null;
      const base = it.base != null && Number.isFinite(Number(it.base)) ? Number(it.base) : null;
      const delta = (curScore != null && base != null) ? curScore - base : null;
      return {
        name: it.name, done: !!it.done, base, cur: curScore, delta,
        improved: delta != null && delta > 0.0001,
        deltaTxt: delta != null && Math.abs(delta) > 0.0001 ? (delta > 0 ? '+' : '') + fmt(delta, 2) : ''
      };
    });
    const done = items.filter((x) => x.done).length;
    const improved = items.filter((x) => x.done && x.improved).length;
    const deltaSum = items.reduce((s, x) => s + (x.done && x.improved ? x.delta : 0), 0);
    const cur = items.find((x) => !x.done) || null;
    return {
      items, total: items.length, done, improved,
      deltaSum: deltaSum > 0.0001 ? deltaSum : 0,
      deltaSumTxt: deltaSum > 0.0001 ? '+' + fmt(deltaSum, 2) : '—',
      current: cur
    };
  }
  function queueReceiptText() {
    const q = queueReceipt();
    const lines = [`EVXL 训练回执 · 完成 ${q.done}/${q.total} · 刷新 ${q.improved} 项 · 总分变化 ${q.deltaSumTxt}`];
    q.items.forEach((it) => {
      const mark = it.done ? '✓' : '○';
      const val = it.done
        ? (it.improved ? `刷新 ${it.base != null ? fmt(it.base, 2) : '—'} → ${fmt(it.cur, 2)} (${it.deltaTxt})` : (it.cur != null ? `当前 ${fmt(it.cur, 2)}` : '待同步成绩'))
        : (it.base != null ? `基准 ${fmt(it.base, 2)}` : '待练');
      lines.push(`${mark} ${it.name} · ${val}`);
    });
    return lines.join('\n');
  }
  /* v1.34.43 · 训练队列 + 训练回执整块：从实时页搬到「训练 → 按技能领域」底部（queuePlateHtml 供训练页调用）。
     q 来自 queueReceipt()；receiptStamp 用于标记完成那一刻的 .is-stamp 动效；inTrain 时空队列按钮改成「↑ 看今日训练单」。 */
  function queuePlateHtml(q, receiptStamp, inTrain) {
    const qq = q || { items: [], total: 0, done: 0, improved: 0, deltaSumTxt: '—', current: null };
    const qRows = qq.items.map((it) => {
      const cur = qq.current && qq.current.name === it.name;
      const fq = state.qFlash && state.qFlash[it.name.toLowerCase()];
      const fcls = fq && (Date.now() - fq.t) < 1200 ? (fq.kind === 'new' ? ' is-new' : (fq.kind === 'done' ? ' is-just-done' : '')) : '';
      let status = '';
      if (it.done) {
        if (it.improved) status = `完成 · 刷新 ${it.base != null ? fmt(it.base, 2) : '—'} → ${fmt(it.cur, 2)}`;
        else if (it.cur != null && it.base != null) status = `完成 · 当前 ${fmt(it.cur, 2)}（基准 ${fmt(it.base, 2)}）`;
        else if (it.cur != null) status = `完成 · 当前 ${fmt(it.cur, 2)}`;
        else status = '完成 · 待成绩同步';
      } else {
        status = it.base != null ? `待练 · 基准 ${fmt(it.base, 2)}` : '待练 · 暂无历史成绩';
      }
      return `<div class="lq-row${it.done ? ' is-done' : ''}${cur ? ' is-cur' : ''}${fcls}">
        <button type="button" class="lq-chk" data-mv-queue-done="${esc(it.name)}" aria-pressed="${it.done ? 'true' : 'false'}" title="${it.done ? '标记为未完成' : '标记完成'}">${it.done ? '✓' : ''}</button>
        <span class="lq-main"><b title="${esc(it.name)}">${esc(it.name)}</b><small>${cur ? '当前 · ' : ''}${esc(status)}</small></span>
        <span class="lq-delta${it.improved ? ' is-up' : ''}">${it.done && it.deltaTxt ? esc(it.deltaTxt) : ''}</span>
        <button type="button" class="lq-x" data-mv-queue-remove="${esc(it.name)}" title="移出队列" aria-label="移出队列 ${esc(it.name)}">✕</button>
      </div>`;
    }).join('');
    const curUrl = qq.current ? scenarioUrl(qq.current.name) : '';
    return plate('dark train-dark live-queue', `
      <div class="panel-head">
        <div><span class="p-kicker ink">SESSION QUEUE / 训练队列</span><h2 class="panel-title">${qq.total ? `队列 ${qq.done}/${qq.total} · ${qq.current ? '下一项 ' + esc(qq.current.name) : '全部完成'}` : '训练队列'}</h2></div>
        <div class="lq-head-act">
          ${curUrl ? `<a class="bm-btn is-primary is-sm" href="${esc(curUrl)}" title="在 KovaaK's 中启动当前场景">启动当前 ▶</a>` : ''}
          ${qq.total
            ? `<button type="button" class="bm-btn is-sm" data-mv-queue-clear="1">清空</button>`
            : (inTrain
              ? `<button type="button" class="bm-btn is-sm" data-mv-queue-jump-plan="1">↑ 看今日训练单</button>`
              : `<button type="button" class="bm-btn is-sm" data-mv-go="train">去训练清单 →</button>`)}
        </div>
      </div>
      ${qq.total ? `<div class="lq-grid">
        <div class="lq-list">${qRows}</div>
        <div class="lq-receipt${receiptStamp ? ' is-stamp' : ''}">
          <div class="lq-rhead"><span class="p-tag">SESSION RECEIPT / 训练回执</span><button type="button" class="bm-dcopy" data-mv-queue-copy="1">复制回执</button></div>
          <div class="lq-rsum">
            <div><span>已完成</span><b>${qq.done}<small>/${qq.total}</small></b></div>
            <div><span>刷新 PB</span><b>${qq.improved}<small> 项</small></b></div>
            <div><span>总分变化</span><b>${esc(qq.deltaSumTxt)}</b></div>
          </div>
          <p class="lq-note">标记完成时按成绩页最新分数对比入队基准；刷新项会在回执里计分。</p>
        </div>
      </div>` : `<p class="lq-empty">从训练专项或右侧 Inspector 点「＋ 加入队列」把场景排到这里；练完标记完成，即按成绩页最新分数生成回执。</p>`}
    `);
  }
  /** 复用现有 #toasts 容器与 .toast 样式（不改 app.js 的 toast 底层）。 */
  function mvToast(msg) {
    try {
      const wrap = document.getElementById('toasts');
      if (!wrap) return;
      const t = document.createElement('div');
      t.className = 'toast';
      t.textContent = msg;
      wrap.appendChild(t);
      setTimeout(() => {
        t.style.transition = 'opacity .3s ease, transform .3s ease';
        t.style.opacity = '0';
        t.style.transform = 'translateY(8px)';
        setTimeout(() => { t.remove(); }, 320);
      }, 3200);
    } catch (e) { /* 忽略 */ }
  }

  function queueSigNow() {
    ensureQueue();
    const cur = {};
    state.queue.forEach((it) => {
      const r = findResultByName(it.name);
      cur[it.name] = r && Number.isFinite(Number(r.score)) ? Number(r.score) : null;
    });
    return JSON.stringify({ q: state.queue.map((x) => [x.name, x.done, x.base]), c: cur });
  }
  function scenarioUrl(name) {
    try { if (window.EVXL_BENCH && EVXL_BENCH.scenarioUrl) return EVXL_BENCH.scenarioUrl(name) || ''; } catch (e) {}
    return '';
  }
  function ensureScenarioMap() {
    const p0 = state.p0;
    if (!p0.scenarios) return null;
    if (p0.scenMap && p0.scenMapFor === p0.scenarios) return p0.scenMap;
    const map = {};
    try {
      for (const row of p0.scenarios.rows) {
        const r = sceneRowFields(p0.scenarios.col, row);
        if (r && r.name) map[String(r.name).trim().toLowerCase()] = r;
      }
    } catch (e) {}
    p0.scenMap = map;
    p0.scenMapFor = p0.scenarios;
    return map;
  }
  function findScenarioInfo(name) {
    const map = ensureScenarioMap();
    return map ? map[String(name || '').trim().toLowerCase()] || null : null;
  }
  function findBenchScenario(name) {
    const t = appState().benchTree;
    const q = String(name || '').trim().toLowerCase();
    if (!t) return null;
    for (const c of (t.categories || [])) {
      for (const s of (c.subs || [])) {
        for (const sc of (s.scenarios || [])) {
          if (String(sc.name || '').trim().toLowerCase() === q) return { sc, category: c, sub: s };
        }
      }
    }
    return null;
  }
  function tagDomainInfo(d) {
    const domains = domainsFromState();
    const hit = domains.find((x) => x.id === d.skill)
      || domains.find((x) => x.name === d.skill || x.en === d.skill);
    if (hit) return hit;
    const orphan = SK_ORPHAN_SKILL[d.name];
    if (orphan) {
      const x = domains.find((z) => z.en === orphan || z.name === orphan);
      if (x) return x;
    }
    const pd = SK_PARENT_DOMAIN[d.parent];
    if (pd) {
      const x = domains.find((z) => z.en === pd || z.name === pd);
      if (x) return x;
    }
    return null;
  }
  function labelCatalog() {
    const app = appState();
    const raw = (app.meta && app.meta.labels) || [];
    const defs = {};
    if (Array.isArray(raw)) raw.forEach((d) => { if (d && d.id) defs[d.id] = d; });
    else if (raw && typeof raw === 'object') Object.assign(defs, raw);
    const mine = {};
    ((app.player && app.player.labels) || []).forEach((l) => { if (l && l.id) mine[l.id] = l; });
    return Object.keys(defs).map((id) => {
      const d = defs[id] || {};
      const p = mine[id] || {};
      let tp = p.topPercent != null ? Number(p.topPercent) : null;
      if (tp == null && p.rank > 0 && p.population > 0) tp = p.rank / p.population * 100;
      const dom = tagDomainInfo(d);
      const top = Number.isFinite(tp) ? tp : null;
      return {
        id, name: d.name || id, def: d, my: p, top,
        topStr: top == null ? '—' : ((top < 1 ? top.toFixed(2) : top.toFixed(1)) + '%'),
        rank: p.rank || null, pop: p.population || null,
        scenarios: d.scenarios != null ? Number(d.scenarios) : null,
        players: d.players != null ? Number(d.players) : null,
        parent: d.parent || '',
        domain: dom ? dom.name : '', domainEn: dom ? dom.en : '',
        domainId: dom ? dom.id : (d.skill || '')
      };
    }).filter((x) => x.name);
  }

  function captureOrigin() {
    const app = appState();
    const main = document.getElementById('main');
    return {
      tab: app.tab || '', scrollTop: main ? main.scrollTop : 0,
      skDomain: state.skDomain, skTag: state.skTag, skStyle: state.skStyle,
      histMonth: state.p0.histMonth, breakTab: state.p0.breakTab,
      p0tab: state.p0.tab, p0page: state.p0.page, p0scenQ: state.p0.scenQ, p0scenPage: state.p0.scenPage,
      bmFocus: state.bmFocus, bmTier: state.bmTier
    };
  }
  function switchTabNative(tab) {
    if (window.EVXL_APP && EVXL_APP.switchTab) EVXL_APP.switchTab(tab);
    else { const b = document.getElementById('tab-' + tab); if (b) b.click(); }
  }
  function scrollMainTo(sel, offset) {
    const main = document.getElementById('main');
    const el = document.querySelector(sel);
    if (!main || !el) return;
    const top = el.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop - (offset == null ? 72 : offset);
    main.scrollTop = Math.max(0, top);
  }
  function navWithCtx(target, path, opts) {
    opts = opts || {};
    const app = appState();
    const cur = app.tab || '';
    if (cur === target) {
      if (opts.apply) opts.apply();
      closeInspector();
      if (opts.after) setTimeout(opts.after, 30);
      if (state.sig && Object.prototype.hasOwnProperty.call(state.sig, target)) state.sig[target] = '';
      schedule();
      return;
    }
    const origin = captureOrigin();
    if (opts.apply) opts.apply();
    state.ctx = {
      target, path: path || TAB_CN[target] || target,
      originLabel: TAB_CN[origin.tab] || origin.tab || '上一页',
      origin, cleanup: opts.cleanup || null
    };
    closeInspector();
    if (state.sig && Object.prototype.hasOwnProperty.call(state.sig, target)) state.sig[target] = '';
    switchTabNative(target);
    schedule();
    requestAnimationFrame(() => {
      const m = document.getElementById('main');
      if (m) m.scrollTop = 0;
      if (opts.after) opts.after();
    });
    setTimeout(() => { if (state.ctx && state.ctx.target === target) schedule(); }, 140);
  }
  function restoreCtx() {
    const ctx = state.ctx;
    if (!ctx) return;
    const o = ctx.origin || {};
    state.ctx = null;
    closeInspector();
    if (ctx.target === 'train' && state.drill) {
      state.drill = null;
      const st0 = appState();
      if (st0 && st0.ui && st0.ui.train) { st0.ui.train.kind = ''; st0.ui.train.label = ''; }
      const oldTv = document.querySelector('#scr-train .tv[data-view="skills"]');
      if (oldTv) oldTv.click();
    }
    if (ctx.cleanup) { try { ctx.cleanup(); } catch (e) {} }
    const tab = o.tab || 'overview';
    switchTabNative(tab);
    state.skDomain = o.skDomain || '';
    state.skTag = o.skTag || '';
    state.skStyle = o.skStyle || '';
    state.p0.histMonth = o.histMonth || state.p0.histMonth;
    state.p0.breakTab = o.breakTab || 'peak';
    state.p0.tab = o.p0tab || 'ratings';
    state.p0.page = o.p0page || 0;
    state.p0.scenQ = o.p0scenQ || '';
    state.p0.scenPage = o.p0scenPage || 0;
    state.bmFocus = o.bmFocus || '';
    state.bmTier = o.bmTier || '';
    Object.keys(state.sig).forEach((k) => { state.sig[k] = ''; });
    syncChrome();
    const restore = () => {
      const m = document.getElementById('main');
      if (m) m.scrollTop = o.scrollTop || 0;
      schedule();
    };
    requestAnimationFrame(restore);
    setTimeout(restore, 100);
    setTimeout(restore, 280);
  }

  /* ---------- 统一 Inspector 抽屉 ---------- */
  function ensureChrome() {
    if (!document.getElementById('mv-ctxbar')) {
      const bar = document.createElement('div');
      bar.id = 'mv-ctxbar';
      bar.className = 'm-ctxbar';
      bar.setAttribute('role', 'navigation');
      bar.setAttribute('aria-label', '上下文返回');
      bar.innerHTML = '<button type="button" class="m-ctx-back" data-mv-ctx-back>← 返回 <span class="m-ctx-origin"></span></button><span class="m-ctx-div" aria-hidden="true"></span><span class="m-ctx-path"></span>';
      document.body.appendChild(bar);
      window.addEventListener('resize', () => {
        const b = document.getElementById('mv-ctxbar');
        if (b && !b.hidden) syncCtxBarPos(b);
      }, { passive: true });
    }
    if (!document.getElementById('mv-insp')) {
      const host = document.createElement('div');
      host.id = 'mv-insp';
      host.className = 'm-insp';
      host.hidden = true;
      host.innerHTML = '<div class="m-insp-scrim" data-mv-insp-close></div><aside class="m-insp-drawer" tabindex="-1" role="dialog" aria-modal="true" aria-labelledby="mv-insp-title"><div class="m-insp-in"></div></aside>';
      document.body.appendChild(host);
    }
  }
  /* 上下文返回条定位：贴在侧栏/标题栏下沿，并用 --m-ctx-bottom 把 #main 视口顶到它下面，不叠压也不留内边距空白 */
  function syncCtxBarPos(bar) {
    if (!bar || bar.hidden || !bar.isConnected) return;
    if (document.documentElement.getAttribute('data-evxl-skin') !== 'marathon') return;
    let top = 0;
    if (window.innerWidth <= 900) {
      const sb = document.getElementById('sidebar');
      top = sb ? Math.round(sb.getBoundingClientRect().bottom) : 99;
    } else if (document.body.classList.contains('is-desktop')) {
      top = 34;
    }
    top = Math.max(0, Math.round(top));
    bar.style.top = top + 'px';
    const h = bar.offsetHeight || 38;
    document.body.style.setProperty('--m-ctx-bottom', (top + h) + 'px');
  }

  function syncChrome() {
    ensureChrome();
    const app = appState();
    const active = app.tab || '';
    const ctx = state.ctx;
    const bar = document.getElementById('mv-ctxbar');
    if (bar) {
      if (ctx && active === ctx.target) {
        const originEl = bar.querySelector('.m-ctx-origin');
        const pathEl = bar.querySelector('.m-ctx-path');
        const oTxt = ctx.originLabel || '上一页';
        const pTxt = '当前 / ' + (ctx.path || TAB_CN[ctx.target] || ctx.target);
        if (originEl && originEl.textContent !== oTxt) originEl.textContent = oTxt;
        if (pathEl && pathEl.textContent !== pTxt) pathEl.textContent = pTxt;
        addCls(document.body, 'm-has-ctx');
        if (bar.hidden) bar.hidden = false;
        syncCtxBarPos(bar);
      } else {
        document.body.classList.remove('m-has-ctx');
        if (!bar.hidden) bar.hidden = true;
      }
    }
    renderInspector();
  }
  function openInspector(obj) {
    if (!obj) return;
    if (!state.inspector) state.inspectorPrevFocus = document.activeElement;
    state.inspector = obj;
    state.inspectorHtml = '';
    renderInspector();
    const c = document.querySelector('#mv-insp .m-insp-close');
    if (c) { try { c.focus({ preventScroll: true }); } catch (e) {} }
  }
  function closeInspector() {
    if (!state.inspector) return;
    state.inspector = null;
    state.inspectorHtml = '';
    renderInspector();
    const prev = state.inspectorPrevFocus;
    state.inspectorPrevFocus = null;
    if (prev && prev.focus) { try { prev.focus({ preventScroll: true }); } catch (e) {} }
  }
  const insMetric = (label, val, sub) => `<div class="insp-m"><span>${esc(label)}</span><b>${esc(val)}</b><small>${esc(sub || '')}</small></div>`;
  const insKv = (rows) => `<div class="insp-kv">${rows.map(([k, v]) => `<div><span>${esc(k)}</span><b title="${esc(v)}">${esc(v)}</b></div>`).join('')}</div>`;
  const insShell = (old, kicker, title, sub, body) => `<header class="m-insp-head">
      <div class="insp-top">
        ${old && old.from ? `<button type="button" class="insp-back" data-mv-inspect="domain" data-mv-domain-name="${esc(old.from)}">← ${esc(old.from)}</button>` : `<span class="m-insp-kicker">${esc(kicker)}</span>`}
        <button type="button" class="m-insp-close" data-mv-insp-close aria-label="关闭详情">✕</button>
      </div>
      <h2 id="mv-insp-title">${esc(title)}</h2>
      <p class="m-insp-sub">${esc(sub || '')}</p>
    </header><div class="m-insp-body">${body}</div>`;

  function inspectorDomainHtml(ins) {
    const dom = domainsFromState().find((x) => x.name === ins.name || x.id === ins.name || x.en === ins.name);
    if (!dom) return insShell({}, 'DOMAIN / 领域', ins.name || '领域', '', '<p class="insp-note">领域数据暂不可用。</p>');
    const tags = labelCatalog().filter((t) => t.domain === dom.name || t.domainId === dom.id)
      .sort((a, b) => (a.top == null ? 999 : a.top) - (b.top == null ? 999 : b.top));
    const rows = tags.map((t) => `<button type="button" class="insp-row" data-mv-inspect="tag" data-mv-tag-id="${esc(t.id)}" data-mv-tag-name="${esc(t.name)}">
      <span class="ir-main"><b>${esc(t.name)}</b><small>${esc(t.domain || dom.name)}</small></span>
      <span class="ir-val">${esc(t.topStr)}</span><span class="ir-go" aria-hidden="true">›</span>
    </button>`).join('');
    const body = `
      <div class="insp-quick">
        ${insMetric('TOP%', dom.topStr, '全球百分位')}
        ${insMetric('全球名次', dom.rank ? '#' + fmt(dom.rank, 0) : '—', dom.en || 'DOMAIN')}
        ${insMetric('强度', String(dom.strength), '相对基准')}
        ${insMetric('熟练度', dom.tag, '等级')}
      </div>
      <section class="insp-sec">
        <div class="insp-st"><span>细分标签</span><em>SUB-TAGS · ${tags.length}</em></div>
        <div class="insp-list">${rows || '<p class="insp-note">该领域暂无细分标签。</p>'}</div>
      </section>
      <div class="insp-actions">
        <button type="button" class="insp-btn is-primary" data-mv-skills-train="1" data-kind="${esc(dom.id)}" data-label="" data-name="${esc(dom.name)}" data-domain="${esc(dom.name)}" data-top="${esc(dom.topStr)}">训练「${esc(dom.name)}」全部场景 →</button>
        <button type="button" class="insp-btn" data-mv-insp-nav="skills-domain" data-mv-domain-name="${esc(dom.name)}">在能力页筛选该领域</button>
      </div>
      <p class="insp-note">点细分标签继续下钻；训练入口会在顶部保留返回条。</p>`;
    return insShell(ins, 'DOMAIN / 领域', dom.name, `${dom.en} · 能力诊断与训练入口`, body);
  }

  function inspectorTagHtml(ins) {
    const cat = labelCatalog().find((t) => (ins.id && t.id === ins.id) || t.name === ins.name);
    if (!cat) return insShell(ins, 'TAG / 细分标签', ins.name || '细分标签', '', '<p class="insp-note">该标签暂无目录数据，可直接从能力页进入训练。</p>');
    const sibs = labelCatalog().filter((t) => t.domain === cat.domain && t.id !== cat.id && t.name !== cat.name)
      .sort((a, b) => (a.top == null ? 999 : a.top) - (b.top == null ? 999 : b.top)).slice(0, 4);
    const sibHtml = sibs.map((t) => `<button type="button" class="insp-chip" data-mv-inspect="tag" data-mv-tag-id="${esc(t.id)}" data-mv-tag-name="${esc(t.name)}"><b>${esc(t.name)}</b><span>${esc(t.topStr)}</span></button>`).join('');
    const body = `
      <div class="insp-quick">
        ${insMetric('TOP%', cat.topStr, '全球百分位')}
        ${insMetric('全球名次', cat.rank ? '#' + fmt(cat.rank, 0) : '—', cat.pop ? '/ ' + fmt(cat.pop, 0) : '—')}
        ${insMetric('覆盖场景', cat.scenarios != null ? fmt(cat.scenarios, 0) : '—', '场景映射')}
        ${insMetric('覆盖玩家', cat.players != null ? fmt(cat.players, 0) : '—', '榜单人数')}
      </div>
      ${cat.domain ? `<section class="insp-sec">
        <div class="insp-st"><span>所属领域</span><em>DOMAIN</em></div>
        <button type="button" class="insp-row" data-mv-inspect="domain" data-mv-domain-name="${esc(cat.domain)}"><span class="ir-main"><b>${esc(cat.domain)}</b><small>${esc(cat.domainEn || '')}</small></span><span class="ir-val">查看</span><span class="ir-go" aria-hidden="true">›</span></button>
      </section>` : ''}
      ${sibHtml ? `<section class="insp-sec"><div class="insp-st"><span>同领域其他标签</span><em>RELATED</em></div><div class="insp-chips">${sibHtml}</div></section>` : ''}
      <div class="insp-actions">
        <button type="button" class="insp-btn is-primary" data-mv-skills-train="1" data-kind="${esc(cat.domainId || '')}" data-label="${esc(cat.id || '')}" data-name="${esc(cat.name)}" data-domain="${esc(cat.domain || '')}" data-top="${esc(cat.topStr)}">训练该标签的场景 →</button>
        <button type="button" class="insp-btn" data-mv-insp-nav="skills-tag" data-label-name="${esc(cat.name)}" data-label-domain="${esc(cat.domain || '')}">在能力页筛选该标签</button>
      </div>
      <p class="insp-note">训练清单只保留该标签映射到的场景，可直接启动或加入队列。</p>`;
    return insShell(ins, 'TAG / 细分标签', cat.name, `${cat.domain || '—'} · 单项诊断`, body);
  }

  function inspectorScenarioHtml(ins) {
    const name = clean(ins.name);
    if (!name) return insShell({}, 'SCENARIO / 场景', '场景', '', '<p class="insp-note">缺少场景名。</p>');
    const app = appState();
    if (!findScenarioInfo(name) && !state.p0.scenarios && !state.p0.scenLoading && !state.p0.scenErr) {
      ensureScenariosData();
    }
    const res = findResultByName(name);
    const info = findScenarioInfo(name);
    const bench = findBenchScenario(name);
    const queued = queueHas(name);
    const topStr = res && res.topPercent != null
      ? ((Number(res.topPercent) < 0.1 ? Number(res.topPercent).toFixed(3) : Number(res.topPercent) < 1 ? Number(res.topPercent).toFixed(2) : Number(res.topPercent).toFixed(1)) + '%')
      : '—';
    const ptsVal = ins.monthPts != null ? fmt(ins.monthPts, 2) : (res && res.skillPoints != null ? fmt(res.skillPoints, 1) : '—');
    const ptsLab = ins.monthPts != null ? `${ins.month || '当月'} 月贡献` : (res ? 'Peak 技能分' : 'Peak 贡献');
    const skills = ((info && info.skills) || (res && res.skills) || []).map((id) => (P0_SKILLS.find((s) => s[0] === id) || [id, id])[1]).filter(Boolean);
    const url = (bench && bench.sc && bench.sc.playUrl) || scenarioUrl(name);

    let dataSec = '';
    if (info) {
      dataSec = `<section class="insp-sec"><div class="insp-st"><span>场景全局数据</span><em>SCENARIO DATA</em></div>${insKv([
        ['全站玩家', fmt(info.players, 0)], ['场景价值', fmt(info.value, 2)],
        ['中位分', fmt(info.medianPoints, 1)], ['Top 1% 分', fmt(info.top1Points, 2)],
        ['首位分', fmt(info.pointsForFirst, 2)], ['上榜人数', fmt(info.players, 0)]
      ])}</section>`;
    } else if (!state.p0.scenarios) {
      dataSec = `<section class="insp-sec"><div class="insp-st"><span>场景全局数据</span><em>SCENARIO DATA</em></div><p class="insp-note">${state.p0.scenErr ? '场景库加载失败：' + esc(state.p0.scenErr) : '正在补全该场景的全站数据…'}</p></section>`;
    }
    let benchSec = '';
    if (bench && bench.sc) {
      const sc = bench.sc, t = sc.tier || {};
      benchSec = `<section class="insp-sec"><div class="insp-st"><span>Benchmark 档位</span><em>BENCHMARK</em></div>${insKv([
        ['所属子分类', `${bench.category.name} / ${bench.sub.name}`],
        ['当前档位', sc.played ? (t.name || '—') : '未打'],
        ['当前分数', sc.played ? fmt(sc.score, 2) : '—'],
        ['下一档阈值', t.next != null ? fmt(t.next, 2) : (t.isMax ? '已达最高档' : '—')],
        ['距下一档', sc.played ? (t.isMax ? 'MAX' : (t.gap != null ? fmt(t.gap, 2) : '—')) : '—']
      ])}</section>`;
    }
    const summary = res
      ? `#${fmt(res.position, 0)} / ${fmt(res.players, 0)}${res.careerPoints != null ? ' · 生涯分 ' + fmt(res.careerPoints, 2) : ''}`
      : (ins.month ? `${ins.month} 月 Peak 贡献 +${fmt(ins.monthPts, 2)}` : '成绩页暂无该场景记录');
    const body = `
      <div class="insp-quick">
        ${insMetric('我的最佳', res && res.score != null ? fmt(res.score, 2) : '—', res ? `#${fmt(res.position, 0)} / ${fmt(res.players, 0)}` : '成绩页暂无记录')}
        ${insMetric('我的 Top%', topStr, res ? '全站排名' : '—')}
        ${insMetric('Peak 贡献', ptsVal, ptsLab)}
        ${insMetric('场景玩家数', info ? fmt(info.players, 0) : (state.p0.scenLoading ? '加载中…' : '—'), info ? '全站玩家' : '公开场景库')}
      </div>
      ${skills.length ? `<div class="insp-tags"><span>技能映射</span>${skills.map((s) => `<i>${esc(s)}</i>`).join('')}</div>` : ''}
      <p class="insp-note insp-summary">${esc(summary)}</p>
      ${benchSec}${dataSec}
      <div class="insp-actions">
        ${url ? `<a class="insp-btn is-primary" href="${esc(url)}" title="在 KovaaK's 中启动该场景">启动场景 ▶</a>` : ''}
        <button type="button" class="insp-btn${queued ? ' is-on' : ''}" data-mv-queue-toggle="${esc(name)}">${queued ? '✓ 已在队列 · 点击移出' : '＋ 加入训练队列'}</button>
        <button type="button" class="insp-btn" data-mv-insp-nav="rankings" data-mv-scen-name="${esc(name)}">看场景排行</button>
        ${res ? `<button type="button" class="insp-btn" data-mv-insp-nav="results" data-mv-scen-name="${esc(name)}">在成绩页查看</button>` : ''}
      </div>
      <p class="insp-note">跨页跳转会保留返回条，可回到原来的筛选和滚动位置。</p>`;
    return insShell({}, 'SCENARIO / 场景', name, `个人成绩、Benchmark 档位与全站数据`, body);
  }

  function inspectorPlayerHtml(ins) {
    const kind = ins.kind || 'skill';
    const km = P0_KINDS.find((k) => k[0] === kind) || P0_KINDS[0];
    const app = appState();
    const mine = app.player && app.player.ratings && app.player.ratings[kind];
    const isMe = ins.steamId && app.player && String(ins.steamId) === String(app.player.playerId || app.player.steamId || (app.cfg && app.cfg.playerId));
    const rows = [
      ['名次', '#' + (ins.pos || '—')],
      ['场景数', ins.scen || '—'],
      ['地区', ins.country ? String(ins.country).toUpperCase() : '—'],
      ['榜单口径', kind === 'skill' || kind === 'career' || kind === 'consistency' || kind === 'versatility' ? TAB_CN.rankings + ' / ' + km[2] : TAB_CN.rankings]
    ];
    const mineTxt = mine ? `${p0FmtVal(kind, mine.value)} · ${mine.rank ? '#' + fmt(mine.rank, 0) : '—'}` : '—';
    const body = `
      <div class="insp-quick">
        ${insMetric('榜单名次', '#' + (ins.pos || '—'), km[1])}
        ${insMetric(km[2], ins.val || '—', km[1])}
        ${insMetric('TOP%', ins.top ? ins.top + '%' : '—', '全站百分位')}
        ${insMetric('场景数', ins.scen || '—', '已打场景')}
      </div>
      <section class="insp-sec"><div class="insp-st"><span>${isMe ? '这是你' : '与我对比'}</span><em>COMPARE</em></div>${insKv([
        ['我的同项', mineTxt],
        ['对方数值', `${ins.val || '—'}${ins.top ? ' · TOP ' + ins.top + '%' : ''}`],
        ...(rows.slice(2))
      ])}</section>
      <div class="insp-actions">
        ${mine && mine.rank ? `<button type="button" class="insp-btn is-primary" data-mv-insp-mypos="${esc(kind)}">跳到我的位置 →</button>` : ''}
        <button type="button" class="insp-btn" data-mv-insp-close>关闭</button>
      </div>`;
    return insShell({}, 'PLAYER / 玩家', ins.name || '—', `${km[2]} · ${km[1]}`, body);
  }

  function renderInspector() {
    ensureChrome();
    const host = document.getElementById('mv-insp');
    if (!host) return;
    if (!state.inspector) {
      document.body.classList.remove('m-insp-open');
      state.inspectorHtml = '';
      if (!host.hidden) {
        host.classList.remove('is-open');
        host.classList.add('is-closing');
        clearTimeout(host._mvCloseT);
        host._mvCloseT = setTimeout(() => {
          host.classList.remove('is-closing');
          if (!state.inspector) host.hidden = true;
        }, 200);
      }
      return;
    }
    let html = '';
    try {
      if (state.inspector.type === 'domain') html = inspectorDomainHtml(state.inspector);
      else if (state.inspector.type === 'tag') html = inspectorTagHtml(state.inspector);
      else if (state.inspector.type === 'scenario') html = inspectorScenarioHtml(state.inspector);
      else if (state.inspector.type === 'player') html = inspectorPlayerHtml(state.inspector);
    } catch (e) {
      html = insShell({}, 'INSPECTOR', '详情暂不可用', '', '<p class="insp-note">数据读取异常，请关闭后重试。</p>');
    }
    if (html && html !== state.inspectorHtml) {
      const inner = host.querySelector('.m-insp-in');
      if (inner) inner.innerHTML = html;
      state.inspectorHtml = html;
    }
    if (host.hidden) host.hidden = false;
    clearTimeout(host._mvCloseT);
    host.classList.remove('is-closing');
    if (!host.classList.contains('is-open')) {
      requestAnimationFrame(() => { if (state.inspector) host.classList.add('is-open'); });
    }
    addCls(document.body, 'm-insp-open');
  }
  function openDomainInspector(name) {
    if (!name) return;
    const keepFocus = !!state.inspector;
    state.inspector = { type: 'domain', name: clean(name), from: '' };
    state.inspectorHtml = '';
    renderInspector();
    if (!keepFocus) { const c = document.querySelector('#mv-insp .m-insp-close'); if (c) { try { c.focus({ preventScroll: true }); } catch (e) {} } }
  }
  function openTagInspector(o) {
    if (!o) return;
    const keepFocus = !!state.inspector;
    state.inspector = {
      type: 'tag', id: o.id || '', name: clean(o.name || ''), from: o.fromDomain || ''
    };
    state.inspectorHtml = '';
    renderInspector();
    if (!keepFocus) { const c = document.querySelector('#mv-insp .m-insp-close'); if (c) { try { c.focus({ preventScroll: true }); } catch (e) {} } }
  }
  function openScenarioInspector(o) {
    if (!o || !clean(o.name)) return;
    const keepFocus = !!state.inspector;
    state.inspector = {
      type: 'scenario', name: clean(o.name),
      month: o.month || '', monthPts: (o.monthPts != null && Number.isFinite(Number(o.monthPts))) ? Number(o.monthPts) : null
    };
    state.inspectorHtml = '';
    renderInspector();
    if (!keepFocus) { const c = document.querySelector('#mv-insp .m-insp-close'); if (c) { try { c.focus({ preventScroll: true }); } catch (e) {} } }
  }
  function openPlayerInspector(el) {
    if (!el) return;
    const ds = el.dataset || {};
    openInspector({
      type: 'player', name: ds.mvName || '—', steamId: ds.mvPlayer || '',
      kind: ds.mvKind || state.p0.kind || 'skill', pos: ds.mvPos || '', val: ds.mvVal || '',
      top: ds.mvTop || '', scen: ds.mvScen || '', country: ds.mvCountry || ''
    });
  }
  function inspectFromEl(el) {
    if (!el) return false;
    const kind = el.getAttribute('data-mv-inspect') || '';
    if (kind === 'scenario') {
      const ptsRaw = el.getAttribute('data-mv-scen-pts');
      const pts = (ptsRaw != null && ptsRaw !== '' && Number.isFinite(Number(ptsRaw))) ? Number(ptsRaw) : null;
      openScenarioInspector({ name: el.getAttribute('data-mv-scen-name') || '', month: el.getAttribute('data-mv-scen-month') || '', monthPts: pts });
      return true;
    }
    if (kind === 'tag') {
      openTagInspector({ id: el.getAttribute('data-mv-tag-id') || '', name: el.getAttribute('data-mv-tag-name') || '' });
      return true;
    }
    if (kind === 'domain') {
      openDomainInspector(el.getAttribute('data-mv-domain-name') || '');
      return true;
    }
    if (kind === 'player') {
      openPlayerInspector(el);
      return true;
    }
    return false;
  }
  function gotoMyRating(kind) {
    const app = appState();
    const p0 = state.p0;
    const r = app.player && app.player.ratings && app.player.ratings[kind];
    if (!r) return;
    p0.kind = kind;
    p0.tab = 'ratings';
    const loc = p0.scope === 'cn' && r.inCountry ? r.inCountry : r;
    if (loc && loc.rank) p0.page = Math.max(0, Math.floor((loc.rank - 1) / 50));
    state.sig.rankings = '';
    closeInspector();
    if ((app.tab || '') !== 'rankings') switchTabNative('rankings');
    schedule();
    setTimeout(() => {
      const el = document.querySelector('#scr-rankings .p0-lrow.is-me');
      if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 180);
  }
  function handleInspectorNav(nav) {
    if (!nav) return;
    const action = nav.getAttribute('data-mv-insp-nav') || '';
    if (action === 'skills-domain') {
      const name = nav.getAttribute('data-mv-domain-name') || '';
      if (!name) return;
      const apply = () => { state.skDomain = name; state.skTag = ''; state.skStyle = ''; state.sig.skills = ''; };
      if ((appState().tab || '') === 'skills') { apply(); closeInspector(); schedule(); return; }
      navWithCtx('skills', `能力 / ${name}`, { apply });
      return;
    }
    if (action === 'skills-tag') {
      const name = nav.getAttribute('data-label-name') || '';
      const domain = nav.getAttribute('data-label-domain') || state.skDomain || '';
      if (!name) return;
      const apply = () => { state.skDomain = domain; state.skTag = name; state.skStyle = ''; state.sig.skills = ''; };
      if ((appState().tab || '') === 'skills') { apply(); closeInspector(); schedule(); return; }
      navWithCtx('skills', `能力 / ${domain ? domain + ' › ' : ''}${name}`, { apply });
      return;
    }
    if (action === 'rankings') {
      const nm = nav.getAttribute('data-mv-scen-name') || '';
      if (!nm) return;
      const apply = () => {
        state.p0.tab = 'scenarios'; state.p0.scenQ = nm; state.p0.scenPage = 0;
        state.p0.scenSkill = ''; state.p0.scenSort = 'players'; state.sig.rankings = '';
      };
      if ((appState().tab || '') === 'rankings') { apply(); closeInspector(); schedule(); return; }
      navWithCtx('rankings', `场景榜 / ${nm}`, {
        apply,
        cleanup: () => { state.p0.scenQ = ''; state.p0.scenPage = 0; state.p0.tab = 'ratings'; state.sig.rankings = ''; }
      });
      return;
    }
    if (action === 'results') {
      const nm = nav.getAttribute('data-mv-scen-name') || '';
      if (!nm) return;
      const applyInput = () => {
        const inp = document.querySelector('#res-q');
        if (inp && inp.value !== nm) { inp.value = nm; inp.dispatchEvent(new Event('input', { bubbles: true })); }
      };
      const apply = () => { const st = appState(); if (st.ui && st.ui.results) st.ui.results.q = nm; };
      if ((appState().tab || '') === 'results') { apply(); closeInspector(); applyInput(); schedule(); return; }
      navWithCtx('results', `成绩 / ${nm}`, {
        apply,
        after: () => { applyInput(); setTimeout(applyInput, 180); setTimeout(() => { applyInput(); schedule(); }, 420); schedule(); },
        cleanup: () => {
          const st = appState(); if (st.ui && st.ui.results) st.ui.results.q = '';
          const inp = document.querySelector('#res-q');
          if (inp) { inp.value = ''; inp.dispatchEvent(new Event('input', { bubbles: true })); }
        }
      });
    }
  }
  function bindChromeEvents() {
    const bar = document.getElementById('mv-ctxbar');
    if (bar && !bar.dataset.bound) {
      bar.dataset.bound = '1';
      bar.addEventListener('click', (e) => { if (e.target.closest('[data-mv-ctx-back]')) restoreCtx(); });
    }
    const insp = document.getElementById('mv-insp');
    if (insp && !insp.dataset.bound) {
      insp.dataset.bound = '1';
      insp.addEventListener('click', (e) => {
        if (e.target.closest('[data-mv-insp-close]')) { closeInspector(); return; }
        const dr = e.target.closest('[data-mv-skills-train]');
        if (dr) {
          startSkillDrill({
            kind: dr.getAttribute('data-kind') || '', label: dr.getAttribute('data-label') || '',
            name: dr.getAttribute('data-name') || '', domain: dr.getAttribute('data-domain') || '',
            top: dr.getAttribute('data-top') || ''
          });
          return;
        }
        const qt = e.target.closest('[data-mv-queue-toggle]');
        if (qt) { toggleQueue(qt.getAttribute('data-mv-queue-toggle') || ''); return; }
        const ins = e.target.closest('[data-mv-inspect]');
        if (ins) {
          const kind = ins.getAttribute('data-mv-inspect') || '';
          if (kind === 'tag') {
            const prevFrom = state.inspector && state.inspector.type === 'domain' ? state.inspector.name : (state.inspector && state.inspector.from) || '';
            openTagInspector({ id: ins.getAttribute('data-mv-tag-id') || '', name: ins.getAttribute('data-mv-tag-name') || '', fromDomain: prevFrom });
          } else if (kind === 'domain') openDomainInspector(ins.getAttribute('data-mv-domain-name') || '');
          else if (kind === 'scenario') inspectFromEl(ins);
          return;
        }
        const nav = e.target.closest('[data-mv-insp-nav]');
        if (nav) { handleInspectorNav(nav); return; }
        const my = e.target.closest('[data-mv-insp-mypos]');
        if (my) { gotoMyRating(my.getAttribute('data-mv-insp-mypos') || 'skill'); return; }
      });
    }
    if (!window._mvChromeKey) {
      window._mvChromeKey = true;
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && state.inspector) { e.preventDefault(); closeInspector(); }
      });
    }
  }

  /* ============================================================
   * 挂载 / 事件 / 观察
   * ========================================================== */
  function ensureRoot(scr) {
    let root = scr.querySelector(':scope > .mv-root');
    if (!root) {
      root = document.createElement('div');
      root.className = 'mv-root';
      scr.insertBefore(root, scr.firstChild);
    }
    return root;
  }

  let lastFocusMemo = null;
  function describeFocus(el) {
    if (!el || !el.tagName || !/^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(el.tagName)) return null;
    let key = '';
    let attrValue = '';
    for (const a of el.attributes) if (a.name.indexOf('data-mv-') === 0) { key = a.name; attrValue = a.value; break; }
    if (!key) for (const a of el.attributes) if (a.name.indexOf('data-') === 0) { key = a.name; attrValue = a.value; break; }
    if (!key) return null;
    const rec = { key, attrValue, tag: el.tagName, value: el.value };
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
      rec.start = el.selectionStart;
      rec.end = el.selectionEnd;
    }
    return rec;
  }
  function rememberFocus(el, root) {
    const rec = describeFocus(el);
    if (!rec) return null;
    const host = root || (el.closest && el.closest('.screen'));
    rec.screenId = host ? (host.id || (host.closest && host.closest('.screen') ? host.closest('.screen').id : '')) : '';
    rec.at = Date.now();
    lastFocusMemo = rec;
    return rec;
  }
  function captureFocus(root) {
    const ae = document.activeElement;
    if (ae && root.contains(ae)) {
      const rec = rememberFocus(ae, root);
      if (rec) return rec;
    }
    /* 旧版 app.js 会在 Marathon 挂载前先 innerHTML 重写整屏，焦点此时已掉到 body；
       用失焦前记下的同一屏控件记录恢复，避免复选框/排序 select 丢焦点。 */
    const scr = root.closest && root.closest('.screen');
    const sid = scr ? scr.id : '';
    if (lastFocusMemo && lastFocusMemo.screenId === sid && Date.now() - lastFocusMemo.at < 1500) {
      const rec = lastFocusMemo;
      lastFocusMemo = null;
      return rec;
    }
    return null;
  }
  function restoreFocus(root, keep) {
    if (!keep) return;
    const list = root.querySelectorAll('[' + keep.key + ']');
    let next = null;
    for (const el of list) {
      if ((el.getAttribute(keep.key) || '') === (keep.attrValue || '')) { next = el; break; }
    }
    if (!next || next.tagName !== keep.tag) return;
    const editable = next.tagName === 'INPUT' || next.tagName === 'TEXTAREA';
    if (editable && keep.value != null && next.value !== keep.value) next.value = keep.value;
    try { next.focus({ preventScroll: true }); } catch (e) {}
    if (editable && typeof keep.start === 'number') { try { next.setSelectionRange(keep.start, keep.end); } catch (e) {} }
  }

  /* ---------- 动效层「硬切读数」：训练单进场 / 核心数字翻牌 ----------
     只在「视图身份」变化时播一次（进训练页、切训练子视图、进 drill），
     数据刷新不重播；同一屏只有这一个主运动。 */
  const NUM_SEL = '.hero-num, .live-num, .bm-d-score b, .bm-sscore, .lq-rsum b, .bm-near-idx';
  function snapshotNums(root) {
    const map = {};
    try {
      const list = root.querySelectorAll(NUM_SEL);
      for (let i = 0; i < list.length; i++) map[i + '|' + list[i].className] = (list[i].textContent || '').trim();
    } catch (e) { /* 忽略 */ }
    return map;
  }
  function tickNums(root, prev) {
    if (!prev) return;
    try {
      const list = root.querySelectorAll(NUM_SEL);
      for (let i = 0; i < list.length; i++) {
        const el = list[i];
        const k = i + '|' + el.className;
        const now = (el.textContent || '').trim();
        if (prev[k] != null && prev[k] !== now) el.classList.add('mv-tick');
      }
    } catch (e) { /* 忽略 */ }
  }
  function applyEnter(root, ms, withEdge) {
    const screen = root.querySelector(':scope > .mv-screen');
    if (withEdge) {
      const old = root.querySelector(':scope > .mv-edge');
      if (old) old.remove();
      const edge = document.createElement('i');
      edge.className = 'mv-edge';
      edge.setAttribute('aria-hidden', 'true');
      root.appendChild(edge);
    }
    root.classList.remove('mv-enter');
    if (screen) {
      if (ms < 240) screen.style.animationDuration = Math.max(1, ms) + 'ms';
      else screen.style.animationDuration = '';
    }
    void root.offsetWidth;
    root.classList.add('mv-enter');
    clearTimeout(root._mvEnterT);
    root._mvEnterT = setTimeout(() => {
      root.classList.remove('mv-enter');
      const e = root.querySelector(':scope > .mv-edge');
      if (e) e.remove();
      const sc = root.querySelector(':scope > .mv-screen');
      if (sc) sc.style.animationDuration = '';
    }, ms);
  }
  function playEnter(root) {
    try {
      const scr = root.parentElement;
      if (scr) scr.dataset.mvEnterUntil = String(Date.now() + 320);
      applyEnter(root, 320, true);
    } catch (e) { /* 忽略 */ }
  }
  function syncEnterKey(root, viewKey, mode) {
    const k = viewKey || '';
    const scr = root && root.parentElement;
    /* 视图身份和进场截止时间记在保留不动的 .screen 上：旧版 app.js 的 renderTrain 会重写
       #scr-train.innerHTML，把 .mv-root 连同它身上的 data-mv-key 一起冲掉；
       只要视图 key 没变，新挂的 root 不能再播一次进场（否则每次点训练页内控件都闪一次）。 */
    const prev = scr ? (scr.dataset.mvKey || '') : (root.dataset.mvKey || '');
    root.dataset.mvKey = k;
    if (scr) scr.dataset.mvKey = k;
    /* v1.34.39 · mode: 'none' 只记 key（跨页统一走 section 的 SLATE，内层绝不叠播）；
       'local' 只播训练子页签的 .train-body 局部擦入；缺省保持原 mv-enter 逻辑。 */
    if (mode === 'none') return;
    if (mode === 'local') return; /* 局部擦入与亮块统一由 refreshViews 的 doLocal 触发 */
    if (!k) {
      if (scr) delete scr.dataset.mvEnterUntil;
      return;
    }
    if (prev !== k) { playEnter(root); return; }
    /* 同视图 320ms 内被旧渲染重挂：继承剩余进场时长，不新建切边线、不重播完整 240ms。 */
    if (scr && !root.classList.contains('mv-enter')) {
      const left = Number(scr.dataset.mvEnterUntil || 0) - Date.now();
      if (left > 20) {
        try { applyEnter(root, left, false); } catch (e) { /* 忽略 */ }
      }
    }
  }
  function isPageSwitchWindow(tab) {
    const ps = window.__evxlPageSwitch;
    return !!(ps && ps.tab === tab && (performance.now() - ps.at) < 250);
  }
  /* 把训练页 .mv-sub-tabs 下方的内容统一包进 .p0-body.train-body（DOM 操作，不怕嵌套 div 配平） */
  function wrapTrainBody(root) {
    if (!root) return;
    const scr = root.querySelector(':scope > .mv-screen');
    if (!scr) return;
    const tabs = scr.querySelector(':scope > .mv-sub-tabs');
    if (!tabs || scr.querySelector(':scope > .train-body')) return;
    const wrap = document.createElement('div');
    wrap.className = 'p0-body train-body';
    const nodes = [];
    let n = tabs.nextSibling;
    while (n) { nodes.push(n); n = n.nextSibling; }
    if (!nodes.length) return;
    scr.insertBefore(wrap, nodes[0]);
    for (let i = 0; i < nodes.length; i++) wrap.appendChild(nodes[i]);
  }
  function playTrainLocalIn(root) {
    if (!root) return;
    let reduce = false;
    try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
    if (reduce) return;
    root.classList.remove('train-local-in');
    void root.offsetWidth;
    root.classList.add('train-local-in');
    clearTimeout(root._mvTrainLocalT);
    root._mvTrainLocalT = setTimeout(() => { try { root.classList.remove('train-local-in'); } catch (e) {} }, 260);
  }
  /** 训练页的「视图身份」：直接读 app 的 ui.train.view，不再依赖旧 DOM 的 .tv.is-on。 */
  function trainViewKey(activeTab, scr) {
    if (activeTab !== 'train') return '';
    const st = appState();
    const v = (st && st.ui && st.ui.train && st.ui.train.view) || 'track';
    return 'train/' + ((state.drill && state.drill.active) ? 'drill' : v);
  }
  /** 榜单中心的「视图身份」（v1.34.31）：只有切 4 个主子页签（评级榜/场景榜/场景价值/最有价值成绩）
     才换 key → 触发一次硬切擦入 + 切边线；页内筛选（实力/全球中国/排序/翻页）不改 key，不重播。 */
  function rankingsViewKey(activeTab) {
    if (activeTab !== 'rankings') return '';
    return 'rk/' + (state.p0.tab || 'ratings');
  }
  /* v1.34.32 · 榜单子页签滑动亮块：先把新页签的 is-on 底色藏掉（.is-gliding），
     一块青色切角亮块从旧页签的格子平移到新页签的格子（220ms ease-out），
     到位后撤掉亮块与类 —— 目标按钮自己的 is-on 正好在同一位置接上，看不出接缝。 */
  function playRankingsTabGlide(root, fromTab, toTab) {
    if (!root) return;
    const tabsEl = root.querySelector('.p0-tabs');
    if (!tabsEl) return;
    const btns = Array.from(tabsEl.querySelectorAll('.p0-tab'));
    const fromIdx = btns.findIndex((b) => b.dataset.p0Tab === fromTab);
    const toIdx = btns.findIndex((b) => b.dataset.p0Tab === toTab);
    playTabsGlide(tabsEl, btns, fromIdx, toIdx);
  }
  function playTabsGlide(tabsEl, btns, fromIdx, toIdx) {
    if (!tabsEl || fromIdx < 0 || toIdx < 0 || fromIdx >= btns.length || toIdx >= btns.length || fromIdx === toIdx) return;
    let reduce = false;
    try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
    if (reduce) return;
    const cr = tabsEl.getBoundingClientRect();
    const fr = btns[fromIdx].getBoundingClientRect();
    const tr = btns[toIdx].getBoundingClientRect();
    if (!fr.width || !tr.width) return;
    const ind = document.createElement('i');
    ind.className = 'p0-tab-glide';
    ind.setAttribute('aria-hidden', 'true');
    ind.style.left = (fr.left - cr.left) + 'px';
    ind.style.top = (fr.top - cr.top) + 'px';
    ind.style.width = fr.width + 'px';
    ind.style.height = fr.height + 'px';
    tabsEl.appendChild(ind);
    tabsEl.classList.add('is-gliding');
    const dx = tr.left - fr.left;
    const dy = tr.top - fr.top;
    let timer = 0;
    let litTimer = 0;
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      clearTimeout(litTimer);
      try { ind.remove(); } catch (e) {}
      tabsEl.classList.remove('is-lit');
      tabsEl.classList.add('is-landing');
      tabsEl.classList.remove('is-gliding');
      requestAnimationFrame(() => requestAnimationFrame(() => {
        try { tabsEl.classList.remove('is-landing'); } catch (e) {}
      }));
    };
    /* 95ms 时亮块已垫到目标文字下方：硬切深字（白字贴亮青只有 1.2:1 看不清，深字在亮青上 >9:1） */
    litTimer = setTimeout(() => { if (!finished) tabsEl.classList.add('is-lit'); }, 95);
    try {
      const anim = ind.animate(
        [
          { transform: 'translate(0px, 0px)', width: fr.width + 'px' },
          { transform: 'translate(' + dx + 'px, ' + dy + 'px)', width: tr.width + 'px' }
        ],
        { duration: 220, easing: 'cubic-bezier(.2, .75, .25, 1)', fill: 'forwards' }
      );
      anim.onfinish = done;
      anim.oncancel = done;
    } catch (e) { done(); return; }
    timer = setTimeout(done, 420);
  }
  function mountScreen(scr, html, viewKey, mode) {
    const root = ensureRoot(scr);
    const main = document.getElementById('main');
    const prevKey = scr.dataset.mvKey || root.dataset.mvKey || '';
    const entering = !!viewKey && prevKey !== viewKey;
    if (root.dataset.html !== html) {
      /* v1.34.39 · mv-boot 挂在静态 section 上；若播放中被强制重挂 DOM，收掉 section 上的类防二次触发 */
      if (scr.classList.contains('mv-boot')) {
        clearTimeout(scr._mvBootT);
        scr.classList.remove('mv-boot');
        if (powerOnRoot === scr && powerOnState === 'running') { powerOnRoot = null; powerOnState = 'done'; }
      }
      const keepTop = main && scr.classList.contains('is-active') ? main.scrollTop : 0;
      const keepFocus = captureFocus(root);
      const prevNums = entering ? null : snapshotNums(root);
      root.innerHTML = html;
      root.dataset.html = html;
      if (scr.id === 'scr-train') wrapTrainBody(root);
      if (!entering && keepTop > 0) main.scrollTop = keepTop;
      restoreFocus(root, keepFocus);
      if (!entering) tickNums(root, prevNums);
    }
    syncEnterKey(root, viewKey, mode);
    /* 换视图时回到页首，否则新训练单是在旧滚动位置之外擦入的 */
    if (entering && mode !== 'none' && main) main.scrollTop = 0;
    if (entering && mode === 'none' && main && viewKey && prevKey !== viewKey && main.scrollTop > 0) {
      /* 跨页切入且 mode=none（由 section 播整屏 SLATE）：依然归零滚动位置 */
      main.scrollTop = 0;
    }
    addCls(scr, 'm-has-mount');
  }
  function unmountScreen(scr) {
    scr.classList.remove('m-has-mount');
    const root = scr.querySelector(':scope > .mv-root');
    if (root) root.remove();
  }

  /* ---------- 动效层「上电点检 POWER-ON」：总览首屏一次性点亮 ----------
     只在首次真正看到总览时播一次（欢迎层收起后，或已有账号的首屏），
     后续数据刷新/重渲染不重播；不改业务数据，只加 mv-boot 类和 CSS 延迟变量。 */
  let powerOnState = 'idle'; /* idle | armed | running | done */
  let powerOnRoot = null;
  let powerOnArmTimer = 0;
  let powerOnRetries = 0;
  let powerOnPendingRefresh = false;
  function powerOnAbort() {
    if (powerOnRoot) {
      clearTimeout(powerOnRoot._mvBootT);
      try { powerOnRoot.classList.remove('mv-boot'); } catch (e) {}
    }
    powerOnRoot = null;
    if (powerOnRetries >= 3) { powerOnState = 'done'; return; }
    powerOnRetries++;
    powerOnState = 'idle';
  }
  function powerOnWelcomeUp() {
    if (document.body && document.body.classList.contains('is-welcome')) return true;
    const w = document.getElementById('welcome');
    if (!w || w.hidden) return false;
    try { return getComputedStyle(w).display !== 'none'; } catch (e) { return false; }
  }
  /* powerOnRoot 统一指静态 section#scr-overview（幕布在它上面，innerHTML 重挂冲不掉）。
     delayMs：默认 0（只在首屏等 DOM 时由调用方传短延迟）。 */
  function maybePowerOn(delayMs) {
    if (window.__EVXL_DESKTOP__ && !window.__EVXL_UI_SHOWN__) return;
    const wait = (typeof delayMs === 'number' && isFinite(delayMs)) ? Math.max(0, delayMs) : 0;
    if (powerOnState === 'done' || powerOnState === 'running') return;
    if (powerOnWelcomeUp()) return;
    const ov = document.getElementById('scr-overview');
    if (!ov || !ov.classList.contains('is-active')) return;
    if (!ov.querySelector(':scope > .mv-root .mv-screen')) return;
    if (powerOnState === 'armed' && powerOnRoot === ov) return;
    powerOnState = 'armed';
    powerOnRoot = ov;
    clearTimeout(powerOnArmTimer);
    powerOnArmTimer = setTimeout(() => {
      if (powerOnState !== 'armed' || !powerOnRoot) return;
      const cur = document.getElementById('scr-overview');
      if (cur !== powerOnRoot || !cur.classList.contains('is-active') || !cur.querySelector(':scope > .mv-root .mv-screen') || powerOnWelcomeUp()) {
        powerOnAbort();
        if (powerOnState === 'idle') setTimeout(() => { try { maybePowerOn(0); } catch (e) {} }, 100);
        return;
      }
      startPowerOn(cur);
    }, wait);
  }
  /* ---------- v1.34.25 · 上电数字：从 0 滚到目标值（ease-out 720ms） ----------
     只改文本节点的数字部分，前缀（#）、后缀（% / PTS 在 <small> 里）、
     千分位与小数位原样保留；结束把原字符串写回，不丢格式。
     只认总览里的 4 类读数：hero 峰值 / 名次大字 / 3 张指标卡 / 阶梯两格。 */
  function powerOnCountUp(root, delayOf) {
    let reduce = false;
    try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
    if (reduce) return 0;
    let endMax = 0;
    const els = root.querySelectorAll('.hero-num, .hero-rank-big, .m-value, .ls-cell b');
    for (let i = 0; i < els.length; i++) {
      const el = els[i];
      const node = el.firstChild;
      if (!node || node.nodeType !== 3) continue;
      /* 原值记在元素上：中途被打断/重播时，下次仍从真值起滚，不会拿半截数字当目标 */
      const raw = el._mvNumRaw || (el._mvNumRaw = node.nodeValue || '');
      const gen = (el._mvNumGen = (el._mvNumGen || 0) + 1);
      const m = /^(\D*?)(\d[\d,]*(?:\.\d+)?)(\D*)$/.exec(raw);
      if (!m) continue;
      const prefix = m[1], numTxt = m[2], suffix = m[3];
      const grouped = numTxt.indexOf(',') >= 0;
      const dot = numTxt.indexOf('.');
      const dec = dot >= 0 ? numTxt.length - dot - 1 : 0;
      const target = parseFloat(numTxt.replace(/,/g, ''));
      if (!isFinite(target) || target <= 0) continue;
      const fmtNum = (v) => {
        let s = v.toFixed(dec);
        if (grouped) {
          const p = s.split('.');
          p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
          s = p.join('.');
        }
        return s;
      };
      /* v1.34.39 · 不再从 0 假归零：起点 = 真值的 65%（整数最小为 1，永不露 0），
         提前 80ms 在幕布后起跑，露出时正处于 65%→100% 的快速冲刺段，末段干净停在真值。 */
      let startVal = dec === 0 ? Math.max(1, Math.round(target * 0.65)) : (target * 0.65);
      if (startVal > target) startVal = target;
      const rawD = typeof delayOf === 'function' ? delayOf(el, i) : 120;
      const d0 = Math.max(0, rawD - 80);
      const t0 = performance.now() + d0;
      const dur = 380;
      if (d0 + dur > endMax) endMax = d0 + dur;
      node.nodeValue = prefix + fmtNum(startVal) + suffix;
      const step = (now) => {
        if (el._mvNumGen !== gen || !node.isConnected) return;
        const p = (now - t0) / dur;
        if (p < 0) { requestAnimationFrame(step); return; }
        if (p >= 1) { node.nodeValue = raw; return; }
        const e = 1 - Math.pow(1 - p, 3);
        node.nodeValue = prefix + fmtNum(startVal + (target - startVal) * e) + suffix;
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
    return endMax;
  }
  function startPowerOn(root) {
    clearTimeout(powerOnArmTimer);
    powerOnState = 'running';
    powerOnRoot = root;
    try {
      let maxEnd = 0;
      const rr = root.getBoundingClientRect();
      const rootTop = rr.top;
      /* 幕布高 = min(section 高, 100vh)（与 CSS height: min(100%, 100vh) 一致），
         顶部元素在 p = f 时露出，亮线底边也在 p*veilH 处，三者同一条直线。 */
      const H = Math.max(1, Math.min(rr.height || window.innerHeight || 1000, window.innerHeight || 1000));
      const VEIL = 340; /* 与 CSS mv-power-veil / mv-power-scan 的 340ms 对齐 */
      const revealAt = (el, extra) => {
        const r2 = el.getBoundingClientRect();
        const f = Math.max(0, Math.min(1, (r2.top - rootTop) / H));
        return Math.round(f * VEIL + 15 + (extra || 0));
      };
      const setD = (el, d) => { el.style.setProperty('--mv-d', d + 'ms'); };
      const rails = root.querySelectorAll('.seg9');
      for (let r3 = 0; r3 < rails.length; r3++) {
        const railCells = rails[r3].querySelectorAll('i.on');
        for (let i = 0; i < railCells.length; i++) {
          const d = revealAt(rails[r3], i * 28);
          setD(railCells[i], d);
          maxEnd = Math.max(maxEnd, d + 110);
        }
      }
      const lf = root.querySelector('.ladder-fill');
      let lfD = 0;
      if (lf) { lfD = revealAt(lf, 15); setD(lf, lfD); maxEnd = Math.max(maxEnd, lfD + 380); }
      const lm = root.querySelector('.ladder-mark');
      if (lm) {
        const d = (lf ? lfD + 380 : revealAt(lm, 120));
        setD(lm, d);
        maxEnd = Math.max(maxEnd, d + 140);
      }
      const bars = root.querySelectorAll('.sk-bar i');
      for (let i = 0; i < bars.length; i++) {
        const d = revealAt(bars[i], i * 16);
        setD(bars[i], d);
        maxEnd = Math.max(maxEnd, d + 240);
      }
      const cards = root.querySelectorAll('.metric');
      for (let i = 0; i < cards.length; i++) {
        const d = revealAt(cards[i], i * 35);
        setD(cards[i], d);
        maxEnd = Math.max(maxEnd, d + 180);
      }
      const plates = root.querySelectorAll('.plate:not(.metric)');
      for (let i = 0; i < plates.length; i++) {
        const d = revealAt(plates[i], 0);
        setD(plates[i], d);
        maxEnd = Math.max(maxEnd, d + 180);
      }
      const cuEnd = powerOnCountUp(root, (el, i) => revealAt(el, i * 22));
      if (cuEnd > maxEnd) maxEnd = cuEnd;
      void root.offsetWidth;
      root.classList.add('mv-boot');
      /* hold：全部子动画落定的基础上留约 120ms 余量，控制在 820–940ms（<950ms 验收线） */
      const hold = Math.min(940, Math.max(820, Math.round(maxEnd + 120)));
      requestAnimationFrame(() => {
        if (powerOnRoot !== root) return;
        clearTimeout(root._mvBootT);
        root._mvBootT = setTimeout(() => {
          root.classList.remove('mv-boot');
          if (powerOnRoot !== root) return;
          /* v1.34.37 · 播完就记 done，不再区分 root 是否还在文档里：
             以前 root 被数据刷新换掉会走 abort→重播，导致切回总览后约 1.3s 又闪第二轮上电。 */
          powerOnRoot = null;
          powerOnState = 'done';
          if (powerOnPendingRefresh) {
            powerOnPendingRefresh = false;
            try { refreshViews(); } catch (e) {}
          }
        }, hold);
      });
    } catch (e) { powerOnState = 'done'; }
  }

  /* ---------- 动效层「仪表刻度 DIAL」：趋势页折线首绘 ----------
     每次进入趋势页（#scr-history 激活）折线 400ms 从左画到右，面积与节点随后淡入；
     切走立刻清掉，回来重新播；停留在页内时的数据刷新/重渲染不重播。
     只认可见的 .hist-svg 折线（不是旧版隐藏的 .chart.has-demo）。 */
  function syncHistoryDraw(root, active) {
    if (!root) return;
    const scr = root.parentElement;
    const marker = scr || root;
    if (!active) {
      clearTimeout(root._mvDrawT);
      root.classList.remove('mv-draw');
      delete root.dataset.mvDrawActive;
      if (scr) scr.dataset.mvDrawActive = '0';
      return;
    }
    if (marker.dataset.mvDrawActive === '1') return;
    const charts = root.querySelectorAll('.hist-chart');
    if (!charts.length || !root.querySelector('.hist-svg .hist-line')) return;
    marker.dataset.mvDrawActive = '1';
    delete root.dataset.mvDrawActive;
    try {
      for (let ci = 0; ci < charts.length; ci++) {
        const chart = charts[ci];
        const line = chart.querySelector('.hist-line');
        if (line) {
          let len = 900;
          try { len = line.getTotalLength(); } catch (e2) {}
          if (!Number.isFinite(len) || len <= 0) len = 900;
          line.style.setProperty('--mv-len', len.toFixed(1));
          line.style.setProperty('--mv-d', (ci * 90) + 'ms');
        }
        const area = chart.querySelector('.hist-area');
        if (area) area.style.setProperty('--mv-d', (140 + ci * 90) + 'ms');
        const dots = chart.querySelectorAll('.hist-dot');
        for (let i = 0; i < dots.length; i++) dots[i].style.setProperty('--mv-d', (220 + ci * 80 + i * 12) + 'ms');
      }
      root.classList.remove('mv-draw');
      void root.offsetWidth;
      root.classList.add('mv-draw');
      clearTimeout(root._mvDrawT);
      requestAnimationFrame(() => {
        clearTimeout(root._mvDrawT);
        root._mvDrawT = setTimeout(() => { root.classList.remove('mv-draw'); }, 700);
      });
    } catch (e) { root.classList.remove('mv-draw'); }
  }

  function clickLegacySkillRow(kind, label) {
    const act = label ? 'goto-train-label' : 'train-kind';
    const rows = document.querySelectorAll('#scr-skills tr[data-act="' + act + '"]');
    for (const r of rows) {
      if (label) {
        if (r.getAttribute('data-label') === label) { r.click(); return true; }
      } else if (r.getAttribute('data-kind') === kind) { r.click(); return true; }
    }
    return false;
  }
  function forceLegacyTrainSkills(kind, label) {
    const st = appState();
    if (!st || !st.ui || !st.ui.train) return;
    st.ui.train.view = 'skills';
    st.ui.train.kind = kind || '';
    st.ui.train.label = label || '';
    st.ui.train.q = '';
    if (window.EVXL_APP && EVXL_APP.switchTab) EVXL_APP.switchTab('train');
    const tv = document.querySelector('#scr-train .tv[data-view="skills"]');
    if (tv) tv.click();
  }
  /* 切到训练页时旧版会异步拉场景库（首次约 4s）；等库回来再按标签重筛一次，拿不到再退回所属领域清单 */
  function settleSkillDrill(delay, step, token) {
    const attempt = step || 0;
    setTimeout(() => {
      const dr = state.drill;
      if (!dr || !dr.active || dr.token !== token) return;
      const app = appState();
      const hasScen = !!(app.scenarios && app.scenarios.length);
      if (!hasScen && !dr.timedOut && attempt < 45) {
        state.sig.train = '';
        schedule();
        settleSkillDrill(180, attempt + 1, token);
        return;
      }
      if (!hasScen && attempt >= 45) dr.timedOut = true;
      if (hasScen && !dr.refreshed) {
        dr.refreshed = true;
        const ok = clickLegacySkillRow(dr.kind, dr.fallback ? '' : dr.label);
        if (!ok) forceLegacyTrainSkills(dr.kind, dr.fallback ? '' : dr.label);
        state.sig.train = '';
        schedule();
        settleSkillDrill(200, attempt + 1, token);
        return;
      }
      const wb = document.querySelector('#scr-train .wb-train');
      if (!wb) {
        if (attempt < 60) settleSkillDrill(140, attempt + 1, token);
        return;
      }
      const rows = wb.querySelectorAll('.tr-list .tr-row');
      if (!rows.length) {
        const btns = Array.from(wb.querySelectorAll('[data-act="train-list"]'));
        const other = btns.find((b) => !b.classList.contains('is-on') && /[1-9]\d*/.test(clean(b.textContent)));
        if (other) {
          other.click();
          state.sig.train = '';
          schedule();
          settleSkillDrill(180, attempt + 1, token);
          return;
        }
      }
      if (!rows.length && !dr.fallback && dr.label) {
        dr.fallback = true;
        const ok = clickLegacySkillRow(dr.kind, '');
        if (!ok) forceLegacyTrainSkills(dr.kind, '');
        state.sig.train = '';
        schedule();
        settleSkillDrill(180, attempt + 1, token);
        return;
      }
      state.sig.train = '';
      schedule();
    }, delay);
  }
  function startSkillDrill(o) {
    if (!o || !o.kind) return;
    const st = appState();
    const originTab = st.tab || '';
    state.drillSeq = (state.drillSeq || 0) + 1;
    const token = state.drillSeq;
    state.drill = {
      active: true, kind: o.kind, label: o.label || '',
      labelName: o.label ? (o.name || '') : '',
      domainName: o.domain || (o.label ? '' : (o.name || '')),
      top: o.top || '', fallback: false, token,
      timedOut: false, refreshed: !!(st.scenarios && st.scenarios.length)
    };
    if (originTab !== 'train') {
      const path = o.label
        ? `训练 / 标签专项 / ${o.domain ? o.domain + ' › ' : ''}${o.name || ''}`
        : `训练 / 领域专项 / ${o.domain || o.name || ''}`;
      state.ctx = {
        target: 'train', path,
        originLabel: TAB_CN[originTab] || originTab || '上一页',
        origin: captureOrigin(), cleanup: null
      };
    } else {
      state.ctx = null;
    }
    closeInspector();
    let ok = false;
    if (st.tab === 'skills') ok = clickLegacySkillRow(o.kind, o.label || '');
    if (!ok) forceLegacyTrainSkills(o.kind, o.label || '');
    state.sig.train = '';
    schedule();
    syncChrome();
    settleSkillDrill(140, 0, token);
  }
  function clearSkillDrill() {
    const dr = state.drill;
    if (!dr || !dr.active) return;
    state.drill = null;
    if (state.ctx && state.ctx.target === 'train') state.ctx = null;
    const st = appState();
    if (st && st.ui && st.ui.train) { st.ui.train.kind = ''; st.ui.train.label = ''; }
    state.sig.train = '';
    syncChrome();
    schedule();
    setTimeout(schedule, 90);
  }

  function bindRootEvents() {
    const main = document.getElementById('main');
    if (!main) return;
    bindP0Events(main);
    main.addEventListener('focusin', (e) => { rememberFocus(e.target); });
    /* v1.34.42 · 最近 20 场：悬停/聚焦格子 → 下方浮条换成那一场的信息；移出 → 回默认（选中项或 01） */
    /* v1.34.44 · 悬停/聚焦格子时，展开明细里对应的那一行同步淡色高亮（.is-lite），同一时刻只亮一行；明细收起时无行可亮，自动跳过 */
    const rsLiteRow = (idx) => {
      const scr = document.querySelector('#scr-live');
      if (!scr) return;
      const cur = scr.querySelector('.rs-row.is-lite');
      const want = (idx == null || idx === '') ? null : scr.querySelector('.rs-row[data-mv-run-row="' + idx + '"]');
      if (cur === want) return;
      if (cur) cur.classList.remove('is-lite');
      if (want) want.classList.add('is-lite');
    };
    main.addEventListener('mouseover', (e) => {
      const c = e.target.closest ? e.target.closest('.rs-cell') : null;
      rsLiteRow(c ? c.getAttribute('data-mv-run-cell') : null);
      const strip = document.querySelector('#scr-live .rs-strip-txt');
      if (!strip) return;
      const info = c ? (c.getAttribute('data-rs-info') || '') : '';
      const next = info || strip.getAttribute('data-rs-def') || '';
      if (next && strip.textContent !== next) strip.textContent = next;
    });
    /* 指针离开主区（如回到侧栏/顶栏/底栏）时 mouseover 不再触发，单独用 mouseleave 兜底复位 */
    main.addEventListener('mouseleave', () => {
      rsLiteRow(null);
      cmpRadarHot(null);
      const strip = document.querySelector('#scr-live .rs-strip-txt');
      if (!strip) return;
      const def = strip.getAttribute('data-rs-def') || '';
      if (def && strip.textContent !== def) strip.textContent = def;
    });
    main.addEventListener('focusin', (e) => {
      const c = e.target.closest ? e.target.closest('.rs-cell') : null;
      rsLiteRow(c ? c.getAttribute('data-mv-run-cell') : null);
      const strip = document.querySelector('#scr-live .rs-strip-txt');
      if (!strip) return;
      const info = c ? (c.getAttribute('data-rs-info') || '') : '';
      if (info && strip.textContent !== info) strip.textContent = info;
    });
    /* 键盘焦点离开格子（去了别的控件/侧栏）时清掉淡高亮，避免残留 */
    main.addEventListener('focusout', (e) => {
      const to = e.relatedTarget;
      if (!to || !to.closest || !to.closest('.rs-cell')) rsLiteRow(null);
    });
    /* v1.34.56 · 玩家对比 · 七维雷达：悬停/聚焦明细行 → 同步高亮对应轴与两个玩家顶点 */
    const cmpRadarHot = (idx) => {
      const card = document.querySelector('#scr-train .cmp-radar');
      if (!card) return;
      card.querySelectorAll('.is-hot').forEach((el) => el.classList.remove('is-hot'));
      if (idx == null || idx === '') return;
      const k = String(idx);
      const row = card.querySelector('.cmp-drow[data-cmp-drow="' + k + '"]');
      if (row) row.classList.add('is-hot');
      card.querySelectorAll('[data-cmp-daxis="' + k + '"]').forEach((el) => el.classList.add('is-hot'));
    };
    main.addEventListener('mouseover', (e) => {
      const row = e.target.closest ? e.target.closest('[data-cmp-drow]') : null;
      cmpRadarHot(row ? row.getAttribute('data-cmp-drow') : null);
    });
    main.addEventListener('focusin', (e) => {
      const row = e.target.closest ? e.target.closest('[data-cmp-drow]') : null;
      cmpRadarHot(row ? row.getAttribute('data-cmp-drow') : null);
    });
    main.addEventListener('focusout', (e) => {
      const to = e.relatedTarget;
      if (!to || !to.closest || !to.closest('[data-cmp-drow]')) cmpRadarHot(null);
    });
    main.addEventListener('click', (e) => {
      const root = e.target.closest('.mv-root');
      if (!root) return;
      const scr = root.closest('.screen');
      const ins = e.target.closest('[data-mv-inspect]');
      if (ins) { if (inspectFromEl(ins)) return; }
      const qToggle = e.target.closest('[data-mv-queue-toggle]');
      if (qToggle) { toggleQueue(qToggle.getAttribute('data-mv-queue-toggle') || ''); return; }
      if (e.target.closest('[data-mv-queue-clear]')) { clearQueue(); return; }
      const qDone = e.target.closest('[data-mv-queue-done]');
      if (qDone) { toggleQueueDone(qDone.getAttribute('data-mv-queue-done') || ''); return; }
      const qRem = e.target.closest('[data-mv-queue-remove]');
      if (qRem) { removeQueue(qRem.getAttribute('data-mv-queue-remove') || ''); return; }
      const qCopy = e.target.closest('[data-mv-queue-copy]');
      if (qCopy) { p0Copy(queueReceiptText(), qCopy); return; }
      const go = e.target.closest('[data-mv-go]');
      if (go) {
        const tab = go.getAttribute('data-mv-go');
        if (tab === 'settings') {
          if (window.EVXL_APP && EVXL_APP.switchTab) EVXL_APP.switchTab('settings');
          else { const b = document.getElementById('btn-settings'); if (b) b.click(); }
        } else {
          const btn = document.getElementById('tab-' + tab);
          if (btn) btn.click();
        }
        return;
      }
      const drillBtn = e.target.closest('[data-mv-skills-train]');
      if (drillBtn) {
        startSkillDrill({
          kind: drillBtn.getAttribute('data-kind') || '',
          label: drillBtn.getAttribute('data-label') || '',
          name: drillBtn.getAttribute('data-name') || '',
          domain: drillBtn.getAttribute('data-domain') || '',
          top: drillBtn.getAttribute('data-top') || ''
        });
        return;
      }
      if (e.target.closest('[data-mv-drill-clear]')) {
        clearSkillDrill();
        return;
      }
      const drillList = e.target.closest('[data-mv-drill-list]');
      if (drillList) {
        const mode = drillList.getAttribute('data-mv-drill-list') || '';
        const b = Array.from(document.querySelectorAll('#scr-train .wb-train [data-act="train-list"]')).find((x) => x.getAttribute('data-list') === mode);
        if (b) b.click();
        state.sig.train = '';
        setTimeout(schedule, 60); setTimeout(schedule, 240);
        return;
      }
      const drillSort = e.target.closest('[data-mv-drill-sort]');
      if (drillSort) {
        const key = drillSort.getAttribute('data-mv-drill-sort') || '';
        const b = document.querySelector('#scr-train .wb-train .tr-head [data-act="sort"][data-key="' + key + '"]');
        if (b) b.click();
        state.sig.train = '';
        setTimeout(schedule, 60); setTimeout(schedule, 240);
        return;
      }
      const skill = e.target.closest('[data-mv-skill]');
      if (skill) {
        const sid = skill.getAttribute('data-mv-skill') || 'movement';
        const nm = skill.getAttribute('data-mv-skill-name') || '';
        state.selSkill = sid;
        state.sig.overview = '';
        schedule();
        if (nm) openDomainInspector(nm);
        return;
      }
      const skDom = e.target.closest('[data-mv-skills-domain]');
      if (skDom) {
        const name = skDom.getAttribute('data-mv-skills-domain') || '';
        state.skDomain = name;
        state.skTag = '';
        if (state.skStyle && SK_STYLE_DOMAINS[state.skStyle] && SK_STYLE_DOMAINS[state.skStyle].indexOf(name) < 0) state.skStyle = '';
        state.sig.skills = '';
        schedule();
        openDomainInspector(name);
        return;
      }
      const skStyle = e.target.closest('[data-mv-skstyle]');
      if (skStyle) {
        const nm = skStyle.getAttribute('data-mv-skstyle') || '';
        if (nm === '综合' || state.skStyle === nm) state.skStyle = '';
        else {
          state.skStyle = nm;
          if (state.skDomain && SK_STYLE_DOMAINS[nm] && SK_STYLE_DOMAINS[nm].indexOf(state.skDomain) < 0) state.skDomain = '';
          state.skTag = '';
        }
        state.sig.skills = '';
        schedule();
        return;
      }
      if (e.target.closest('[data-mv-skstyle-clear]')) {
        state.skStyle = '';
        state.sig.skills = '';
        schedule();
        return;
      }
      const snap = e.target.closest('[data-mv-snap]');
      if (snap) {
        const kind = snap.getAttribute('data-mv-snap') || '';
        if (kind === 'vers') {
          navWithCtx('overview', '评分档案 / 全面性', {
            apply: () => { state.p0.breakTab = 'versatility'; state.sig.overview = ''; },
            after: () => { setTimeout(() => { scrollMainTo('#scr-overview .rating-panel', 86); schedule(); }, 100); }
          });
          return;
        }
        const name = snap.getAttribute('data-mv-snap-domain') || '';
        if (name) {
          state.skDomain = name;
          state.skTag = '';
          if (state.skStyle && SK_STYLE_DOMAINS[state.skStyle] && SK_STYLE_DOMAINS[state.skStyle].indexOf(name) < 0) state.skStyle = '';
          state.sig.skills = '';
          schedule();
          openDomainInspector(name);
        }
        return;
      }
      const skSort = e.target.closest('[data-mv-skills-sort]');
      if (skSort) {
        const key = skSort.getAttribute('data-mv-skills-sort') || 'top';
        if (state.skSort.key === key) state.skSort = { key, dir: state.skSort.dir === 1 ? -1 : 1 };
        else state.skSort = { key, dir: key === 'strength' ? -1 : 1 };
        state.sig.skills = '';
        schedule();
        return;
      }
      const skTag = e.target.closest('[data-mv-skills-tag]');
      if (skTag) {
        const name = skTag.getAttribute('data-mv-skills-tag') || '';
        state.skTag = name;
        if (name) {
          const d = domainsFromState().find((x) => x.name === (skTag.getAttribute('data-mv-tag-domain') || ''));
          if (!state.skDomain && d) state.skDomain = d.name;
        }
        state.sig.skills = '';
        schedule();
        openTagInspector({
          id: skTag.getAttribute('data-mv-tag-id') || '',
          name: skTag.getAttribute('data-mv-tag-name') || name
        });
        return;
      }
      const skClear = e.target.closest('[data-mv-skills-clear]');
      if (skClear) {
        state.skDomain = '';
        state.skTag = '';
        state.sig.skills = '';
        schedule();
        return;
      }
      const rx = e.target.closest('[data-mv-rx]');
      if (rx) {
        const old = document.querySelectorAll('#scr-overview .panel.rx .rx-row')[Number(rx.getAttribute('data-mv-rx'))];
        if (old) old.click();
        return;
      }
      /* v1.34.43 · 训练枢纽：⋯ 在所属行上派发 contextmenu 复用 app.js 现有右键菜单；▶ 走默认 steam:// 链接；只有点行本体才转发旧 dp-row 打勾 */
      const pmenu = e.target.closest('[data-mv-plan-menu]');
      if (pmenu) {
        const prow = pmenu.closest('.plan-row[data-mv-plan-row]');
        if (prow) {
          const pr = pmenu.getBoundingClientRect();
          prow.dispatchEvent(new MouseEvent('contextmenu', {
            bubbles: true, cancelable: true, view: window,
            clientX: Math.round(pr.left), clientY: Math.round(pr.bottom)
          }));
        }
        return;
      }
      if (e.target.closest('[data-mv-plan-play]')) return;
      const row = e.target.closest('[data-mv-plan-row]');
      if (row) {
        const old = document.querySelectorAll('#scr-train .daily-plan .dp-row')[Number(row.getAttribute('data-mv-plan-row'))];
        if (old) old.click();
        setTimeout(schedule, 40);
        return;
      }
      if (e.target.closest('[data-mv-queue-jump]')) {
        const tq = document.getElementById('train-queue');
        if (tq) { try { tq.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (err) { try { tq.scrollIntoView(); } catch (e2) {} } }
        return;
      }
      if (e.target.closest('[data-mv-queue-jump-plan]')) {
        const tp = root.querySelector('.train-plan') || root.querySelector('.plan-list');
        if (tp) { try { tp.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (err) { try { tp.scrollIntoView(); } catch (e2) {} } }
        return;
      }
      const qall = e.target.closest('[data-mv-plan-queue-all]');
      if (qall) {
        if (qall.disabled) return;
        if (state.planQAllFlash && state.planQAllFlash.until > Date.now()) return;
        const names = [];
        const seen = new Set();
        Array.from(root.querySelectorAll('.plan-row[data-mv-plan-name]')).forEach((el2) => {
          const nm = clean(el2.getAttribute('data-mv-plan-name') || '');
          const k = nm.toLowerCase();
          if (!k || seen.has(k)) return;
          seen.add(k);
          names.push(nm);
        });
        ensureQueue();
        if (state.queue.length >= 40) {
          mvToast('队列已满（40 项），先移除部分后再加入');
          return;
        }
        let added = 0, skipped = 0;
        names.forEach((nm) => {
          if (queueHas(nm) || state.queue.length >= 40) { skipped++; return; }
          const r = findResultByName(nm);
          state.queue.push({ name: nm, done: false, base: r && Number.isFinite(Number(r.score)) ? Number(r.score) : null, addedAt: Date.now() });
          flashQueue(nm, 'new');
          added++;
        });
        if (added) { saveQueue(); queueChanged(); }
        state.sig.train = '';
        state.planQAllFlash = added ? { txt: '已加入 ' + added + ' 项', until: Date.now() + 170 } : null;
        schedule();
        setTimeout(() => { state.planQAllFlash = null; state.sig.train = ''; schedule(); }, 200);
        mvToast('已加入 ' + added + ' 项，跳过 ' + skipped + ' 项');
        return;
      }
      const bmReload = e.target.closest('[data-mv-bm-reload]');
      if (bmReload) {
        const b = document.querySelector('#scr-train [data-act="bm-reload"]');
        if (b) b.click();
        setTimeout(schedule, 80); setTimeout(schedule, 320);
        return;
      }
      const bmWeak = e.target.closest('[data-mv-bm-weak]');
      if (bmWeak) {
        const nm = bmWeak.getAttribute('data-mv-bm-weak') || '';
        state.bmFocus = state.bmFocus === nm ? '' : nm;
        state.sig.train = '';
        schedule();
        return;
      }
      if (e.target.closest('[data-mv-bm-weak-clear]')) {
        state.bmFocus = '';
        state.sig.train = '';
        schedule();
        return;
      }
      const bmTier = e.target.closest('[data-mv-bm-tier]');
      if (bmTier) {
        const nm = bmTier.getAttribute('data-mv-bm-tier') || '';
        if (nm) {
          state.bmTier = state.bmTier === nm ? '' : nm;
          state.sig.train = '';
          schedule();
        }
        return;
      }
      if (e.target.closest('[data-mv-bm-tier-clear]')) {
        state.bmTier = '';
        state.sig.train = '';
        schedule();
        return;
      }
      const bmMode = e.target.closest('[data-mv-bm-mode]');
      if (bmMode) {
        const mode = bmMode.getAttribute('data-mv-bm-mode') || '';
        const b = Array.from(document.querySelectorAll('#scr-train [data-act="bm-mode"]')).find((x) => x.getAttribute('data-mode') === mode);
        if (b) b.click();
        state.sig.train = '';
        setTimeout(schedule, 60);
        return;
      }
      const planTarget = e.target.closest('[data-mv-plan-target]');
      if (planTarget) {
        const id = planTarget.getAttribute('data-mv-plan-target') || '';
        const b = document.querySelector('#scr-train #plan-target [data-id="' + id + '"]');
        if (b) b.click();
        state.sig.train = '';
        setTimeout(schedule, 80); setTimeout(schedule, 320);
        return;
      }
      if (e.target.closest('[data-mv-plan-clear]')) {
        const b = document.querySelector('#scr-train [data-act="clear-plan"]');
        if (b) b.click();
        state.sig.train = '';
        setTimeout(schedule, 80); setTimeout(schedule, 320);
        return;
      }
      const planMore = e.target.closest('[data-mv-plan-more]');
      if (planMore) {
        const k = planMore.getAttribute('data-mv-plan-more');
        state.planMore[k] = !state.planMore[k];
        state.sig.train = '';
        schedule();
        return;
      }
      const planPick = e.target.closest('[data-mv-plan-chk]');
      if (planPick) {
        rememberFocus(planPick);
        const parts = String(planPick.getAttribute('data-mv-plan-chk') || '').split(':');
        const pi = Number(parts[0]) || 0, ii = Number(parts[1]) || 0;
        const oldPanel = Array.from(document.querySelectorAll('#scr-train > .grid > .panel')).slice(0, 2)[pi];
        const oldItem = oldPanel ? Array.from(oldPanel.querySelectorAll('.plan-item'))[ii] : null;
        const pickBtn = oldItem ? oldItem.querySelector('[data-act="pick"]') : null;
        if (pickBtn) pickBtn.click();
        state.sig.train = '';
        setTimeout(schedule, 80); setTimeout(schedule, 320);
        return;
      }
      const planDir = e.target.closest('[data-mv-plan-dir]');
      if (planDir) {
        const pi = Number(planDir.getAttribute('data-mv-plan-dir')) || 0;
        const oldPanel = Array.from(document.querySelectorAll('#scr-train > .grid > .panel')).slice(0, 2)[pi];
        const dirBtn = oldPanel ? oldPanel.querySelector('[data-act="sort-dir"]') : null;
        if (dirBtn) dirBtn.click();
        state.sig.train = '';
        setTimeout(schedule, 80); setTimeout(schedule, 320);
        return;
      }
      const tv = e.target.closest('[data-mv-trainview]');
      if (tv) {
        const v = tv.getAttribute('data-mv-trainview');
        if (tv.classList.contains('is-on') && !(state.drill && state.drill.active)) return;
        if (v === 'compare') {
          state.cmpPick = false;
          state.cmpFilter = state.cmpFilter || 'all';
        }
        /* v1.34.39 · 记下从哪个训练子页签切过来，渲染后播局部擦入 + 滑块；去掉 60ms setTimeout 延迟 */
        const curOn = document.querySelector('#scr-train .mv-sub-tab.is-on');
        const curV = curOn ? (curOn.getAttribute('data-mv-trainview') || '') : '';
        state.trainTabFrom = (curV && curV !== v) ? curV : '';
        state.drill = null;
        if (state.ctx && state.ctx.target === 'train') state.ctx = null;
        const st = appState();
        if (st && st.ui && st.ui.train) { st.ui.train.kind = ''; st.ui.train.label = ''; }
        const old = document.querySelector('#scr-train .tv[data-view="' + v + '"]');
        if (old) old.click();
        if (st && st.ui && st.ui.train && st.ui.train.view !== v) st.ui.train.view = v;
        state.planMore = { 0: false, 1: false };
        state.sig.train = '';
        schedule();
        return;
      }
      /* v1.34.42 · 最近 20 场：点格子 → 展开明细并定位/高亮那一行；点「展开/收起明细」→ 翻折 */
      const runCell = e.target.closest('[data-mv-run-cell]');
      if (runCell) {
        const ri = Number(runCell.getAttribute('data-mv-run-cell'));
        if (Number.isFinite(ri) && ri >= 0) {
          state.liveRunSel = ri;
          state.liveRunsOpen = true;
          schedule();
          setTimeout(() => {
            const row = document.querySelector('#scr-live .rs-row[data-mv-run-row="' + ri + '"]');
            if (!row) return;
            try { row.scrollIntoView({ block: 'nearest' }); } catch (err) {}
            row.classList.add('is-hit');
            setTimeout(() => { try { row.classList.remove('is-hit'); } catch (err) {} }, 1300);
          }, 90);
        }
        return;
      }
      if (e.target.closest('[data-mv-runs-toggle]')) {
        state.liveRunsOpen = !(state.liveRunsOpen === true);
        schedule();
        return;
      }
      const liveRow = e.target.closest('[data-mv-live-id]');
      if (liveRow) {
        const id = liveRow.getAttribute('data-mv-live-id');
        const old = Array.from(document.querySelectorAll('#scr-live #lv-list .lv-row')).find((b) => b.getAttribute('data-id') === id);
        if (old) old.click();
        setTimeout(schedule, 50);
        return;
      }
      if (e.target.closest('[data-mv-live-sim]')) {
        const b = document.querySelector('#scr-live #lv-sim');
        if (b) b.click();
        setTimeout(schedule, 50);
        return;
      }
    });
    // 训练单右键菜单统一由 app.js 的站内菜单处理（新 DOM，无需再转发旧行）
    main.addEventListener('change', (e) => {
      const cmpBm = e.target.closest('[data-mv-cmp-bm]');
      if (cmpBm) {
        state.cmpFilter = 'all';
        state.sig.train = '';
        if (window.EVXL_APP && EVXL_APP.compareSetBench) { try { EVXL_APP.compareSetBench(cmpBm.value, null); } catch (err) {} }
        schedule();
        return;
      }
      const bm = e.target.closest('[data-mv-bm-select]');
      if (bm) {
        const old = document.querySelector('#scr-train #bm-select');
        if (old) {
          old.value = bm.value;
          old.dispatchEvent(new Event('change', { bubbles: true }));
        }
        state.bmFocus = ''; state.bmTier = '';
        state.sig.train = '';
        setTimeout(schedule, 80); setTimeout(schedule, 320);
        return;
      }
      const ps = e.target.closest('[data-mv-plan-sort]');
      if (ps) {
        rememberFocus(ps);
        const pi = Number(ps.getAttribute('data-mv-plan-sort')) || 0;
        const oldPanel = Array.from(document.querySelectorAll('#scr-train > .grid > .panel')).slice(0, 2)[pi];
        const oldSel = oldPanel ? oldPanel.querySelector('select') : null;
        if (oldSel) {
          oldSel.value = ps.value;
          oldSel.dispatchEvent(new Event('change', { bubbles: true }));
        }
        state.sig.train = '';
        setTimeout(schedule, 80); setTimeout(schedule, 320);
      }
    });
  }

  /* 场景表输入搜索时就地更新列表，不重建 input，避免丢焦点 */
  function buildScenBody() {
    const p0 = state.p0;
    const data = p0.scenarios;
    if (!data) return null;
    const isVal = p0.tab === 'values';
    const sortKey = isVal ? 'value' : (p0.scenSort || 'players');
    const col = data.col;
    const q = (p0.scenQ || '').trim().toLowerCase();
    let rows = data.rows.map((r) => sceneRowFields(col, r));
    if (p0.scenSkill) rows = rows.filter((r) => (r.skills || []).indexOf(p0.scenSkill) >= 0);
    if (q) rows = rows.filter((r) => String(r.name).toLowerCase().includes(q) || (r.benchmarks || []).some((b) => String(b).toLowerCase().includes(q)));
    rows.sort((a, b) => (b[sortKey] || 0) - (a[sortKey] || 0) || String(a.name).localeCompare(String(b.name)));
    const pageSize = 20;
    const pages = Math.max(1, Math.ceil(rows.length / pageSize));
    const page = Math.max(0, Math.min(pages - 1, p0.scenPage || 0));
    p0.scenPage = page;
    const start = page * pageSize;
    const slice = rows.slice(start, start + pageSize);
    const list = slice.map((r, i) => {
      const rank = start + i + 1;
      const skillTxt = (r.skills || []).map((id) => (P0_SKILLS.find((s) => s[0] === id) || [id, id])[1]).join(' · ');
      return `<div class="p0-scrow">
        <span class="p0-pos">${rank}</span>
        <button type="button" class="p0-scname is-link" data-mv-inspect="scenario" data-mv-scen-name="${esc(r.name)}" title="查看 ${esc(r.name)} 的场景详情"><b title="${esc(r.name)}">${esc(r.name)}</b><small>${esc(skillTxt || '—')}${r.benchmarks && r.benchmarks.length ? ' · ' + esc(r.benchmarks.length) + ' 个基准' : ''}</small></button>
        <span class="p0-v-main"><b>${esc(isVal ? fmt(r.value, 2) : fmt(r.players, 0))}</b><small>${isVal ? '价值' : '玩家'}</small></span>
        <span class="p0-v-sub"><b>${isVal ? fmt(r.pointsForFirst, 2) : fmt(r.medianPoints, 1)}</b><small>${isVal ? '首位分' : '中位分'}</small></span>
        <span class="p0-v-sub"><b>${fmt(r.top1Points, 2)}</b><small>Top 1%</small></span>
        <span class="p0-scact"><button type="button" class="bm-iact" data-p0-copy="${esc(r.name)}" title="复制场景名" aria-label="复制场景名 ${esc(r.name)}">复</button><button type="button" class="bm-iact" data-mv-inspect="scenario" data-mv-scen-name="${esc(r.name)}" title="查看场景详情" aria-label="查看 ${esc(r.name)} 详情">详</button></span>
      </div>`;
    }).join('');
    return {
      list: list || '<div class="rating-empty">没有匹配的场景。</div>',
      meta: `<span>筛选后 <b>${esc(fmt(rows.length, 0))}</b> / ${esc(fmt(data.rows.length, 0))} 个场景</span><span>${isVal ? '按 EVXL 场景价值排序' : '按' + (sortKey === 'players' ? '玩家数' : sortKey === 'medianPoints' ? '中位分' : 'Top1% 分') + '排序'}</span>`,
      pager: `<span>第 ${esc(fmt(page + 1, 0))} / ${esc(fmt(pages, 0))} 页 · 共 ${esc(fmt(rows.length, 0))} 条</span><div><button type="button" class="bm-dcopy" data-p0-scenpage="${page - 1}" ${page <= 0 ? 'disabled' : ''}>上一页</button><button type="button" class="bm-dcopy" data-p0-scenpage="${page + 1}" ${page >= pages - 1 ? 'disabled' : ''}>下一页</button></div>`
    };
  }

  function p0Copy(text, btn) {
    const done = () => {
      if (!btn) return;
      const old = btn.dataset.oldTxt || btn.textContent;
      btn.dataset.oldTxt = old;
      if (/^[⧉复]$/.test(old)) { btn.textContent = '✓'; btn.classList.add('is-copied'); }
      else btn.textContent = '已复制 ✓';
      clearTimeout(btn._p0T);
      btn._p0T = setTimeout(() => {
        btn.classList.remove('is-copied');
        btn.textContent = old;
      }, 1100);
    };
    const fallback = () => {
      try {
        const ta = document.createElement('textarea');
        ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
        done();
      } catch (e) {}
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(fallback);
    } else fallback();
  }

  function bindP0Events(main) {
    main.addEventListener('click', (e) => {
      const root = e.target.closest('.mv-root');
      if (!root) return;
      const t = (sel) => e.target.closest(sel);
      const copy = t('[data-p0-copy]');
      if (copy) {
        const text = copy.getAttribute('data-p0-copy') || '';
        if (text) p0Copy(text, copy);
        return;
      }
      /* v1.34.52 · 玩家对比事件 */
      const cmpOpen = t('[data-mv-cmp-open]');
      if (cmpOpen) {
        const curOn = document.querySelector('#scr-train .mv-sub-tab.is-on');
        const curV = curOn ? (curOn.getAttribute('data-mv-trainview') || '') : '';
        state.trainTabFrom = (curV && curV !== 'compare') ? curV : '';
        state.drill = null;
        if (state.ctx && state.ctx.target === 'train') state.ctx = null;
        state.cmpPick = !(appState().compare && appState().compare.player);
        if (window.EVXL_APP && EVXL_APP.openTrainCompare) { try { EVXL_APP.openTrainCompare(); } catch (e) {} }
        state.sig.train = '';
        schedule();
        return;
      }
      const cmpChange = t('[data-mv-cmp-change]');
      if (cmpChange) { state.cmpPick = true; state.sig.train = ''; schedule(); return; }
      if (t('[data-mv-cmp-cancel-pick]')) { state.cmpPick = false; state.sig.train = ''; schedule(); return; }
      const cmpRemove = t('[data-mv-cmp-remove]');
      if (cmpRemove) {
        if (window.EVXL_APP && EVXL_APP.compareRemove) { try { EVXL_APP.compareRemove(); } catch (e) {} }
        state.cmpPick = false; state.cmpFilter = 'all'; state.sig.train = ''; schedule();
        return;
      }
      const cmpRetry = t('[data-mv-cmp-retry]');
      if (cmpRetry) {
        if (window.EVXL_APP && EVXL_APP.compareRetry) { try { EVXL_APP.compareRetry(); } catch (e) {} }
        state.sig.train = ''; schedule();
        return;
      }
      const cmpShare = t('[data-mv-cmp-share]');
      if (cmpShare) {
        if (window.EVXL_APP && EVXL_APP.exportCompareShare) {
          Promise.resolve(EVXL_APP.exportCompareShare()).catch((err) => mvToast('分享图生成失败：' + ((err && err.message) || err)));
        }
        return;
      }
      const cmpAcc = t('[data-mv-cmp-account]');
      if (cmpAcc) {
        if (state.cmpBusy) return;
        const id = cmpAcc.getAttribute('data-mv-cmp-account') || '';
        const acc = (appState().accounts || []).find((a) => String(a.playerId) === id);
        if (acc && window.EVXL_APP && EVXL_APP.compareAddKnown) {
          state.cmpBusy = true;
          Promise.resolve(EVXL_APP.compareAddKnown({ playerId: acc.playerId, name: acc.name, source: 'account' }))
            .catch((err) => mvToast('没加上：' + ((err && err.message) || err)))
            .then(() => { state.cmpBusy = false; state.cmpPick = false; state.cmpFilter = 'all'; state.sig.train = ''; schedule(); });
        }
        return;
      }
      const cmpLbAdd = t('[data-mv-cmp-lb-add]');
      if (cmpLbAdd) {
        if (state.cmpBusy) return;
        const sel = document.querySelector('#scr-train .mv-root [data-mv-cmp-lb-select]');
        const rawIdx = sel ? sel.value : '';
        const lb = window.EVXL_LEADERBOARD;
        const lbRows = (lb && Array.isArray(lb.rows)) ? lb.rows : [];
        const idx = rawIdx === '' ? -1 : Number(rawIdx);
        if (!Number.isFinite(idx) || idx < 0 || !lbRows[idx]) { mvToast('先在列表里选一名玩家'); return; }
        const r = lbRows[idx];
        if (r && window.EVXL_APP && EVXL_APP.compareAddKnown) {
          state.cmpBusy = true;
          Promise.resolve(EVXL_APP.compareAddKnown({ playerId: r.id, name: r.n, source: 'rank', rank: r.p }))
            .catch((err) => mvToast('没加上：' + ((err && err.message) || err)))
            .then(() => { state.cmpBusy = false; state.cmpPick = false; state.cmpFilter = 'all'; state.sig.train = ''; schedule(); });
        }
        return;
      }
      const cmpManualAdd = t('[data-mv-cmp-manual-add]');
      if (cmpManualAdd) {
        if (state.cmpBusy) return;
        const inp = document.querySelector('#scr-train .mv-root [data-mv-cmp-manual-input]');
        const raw = inp ? String(inp.value || '').trim() : '';
        if (!raw) { mvToast('先填 SteamID64、昵称或主页链接'); return; }
        if (!window.EVXL_APP || !EVXL_APP.compareAddManual) return;
        state.cmpBusy = true;
        cmpManualAdd.disabled = true;
        cmpManualAdd.textContent = '查询中…';
        Promise.resolve(EVXL_APP.compareAddManual(raw))
          .catch((err) => mvToast('没加上：' + ((err && err.message) || err)))
          .then((res) => {
            state.cmpBusy = false;
            if (res && res.ok) { state.cmpPick = false; state.cmpFilter = 'all'; }
            state.sig.train = '';
            schedule();
          });
        return;
      }
      const cmpFilter = t('[data-mv-cmp-filter]');
      if (cmpFilter) {
        state.cmpFilter = cmpFilter.getAttribute('data-mv-cmp-filter') || 'all';
        state.sig.train = '';
        schedule();
        return;
      }
      const cmpDiff = t('[data-mv-cmp-diff]');
      if (cmpDiff) {
        const name = cmpDiff.getAttribute('data-mv-cmp-diff') || '';
        state.cmpFilter = 'all';
        state.sig.train = '';
        if (window.EVXL_APP && EVXL_APP.compareSetBench) { try { EVXL_APP.compareSetBench(null, name); } catch (e) {} }
        schedule();
        return;
      }
      if (t('[data-p0-hist-retry]')) {
        if (!state.p0.histLoading) {
          state.p0.history = null; state.p0.histErr = '';
          ensureHistory();
        }
        state.sig.history = ''; state.sig.overview = ''; schedule();
        return;
      }
      const hm = t('[data-p0-hmonth]');
      if (hm) {
        state.p0.histMonth = hm.getAttribute('data-p0-hmonth') || '';
        state.sig.history = '';
        schedule();
        return;
      }
      const hp = t('[data-p0-hpoint]');
      if (hp) {
        const mm = hp.getAttribute('data-p0-hpoint') || '';
        if (mm) {
          state.p0.histMonth = mm;
          state.sig.history = '';
          schedule();
        }
        return;
      }
      const brk = t('[data-p0-break]');
      if (brk) {
        state.p0.breakTab = brk.getAttribute('data-p0-break') || 'peak';
        state.sig.overview = '';
        schedule();
        return;
      }
      const bmDiff = t('[data-mv-bmdiff]');
      if (bmDiff) {
        const name = bmDiff.getAttribute('data-mv-bmdiff') || '';
        const oldB = Array.from(document.querySelectorAll('#scr-train [data-act="bm-diff"]')).find((b) => b.getAttribute('data-name') === name);
        if (oldB) oldB.click();
        state.bmFocus = ''; state.bmTier = '';
        state.sig.train = '';
        setTimeout(schedule, 80); setTimeout(schedule, 360);
        return;
      }
      const bmFilter = t('[data-mv-bmfilter]');
      if (bmFilter) {
        state.p0.bmFilter = bmFilter.getAttribute('data-mv-bmfilter') || 'all';
        state.sig.train = '';
        schedule();
        return;
      }
      const tab = t('[data-p0-tab]');
      if (tab) {
        const next = tab.getAttribute('data-p0-tab') || 'ratings';
        if (next !== state.p0.tab) {
          /* v1.34.32 · 记下从哪个页签点过来，渲染后让亮块从它滑到新页签 */
          state.p0.tabFrom = state.p0.tab;
          if (next === 'scenarios' || next === 'values') state.p0.scenPage = 0;
          if (next === 'top') state.p0.topPage = 0;
        } else {
          state.p0.tabFrom = '';
        }
        state.p0.tab = next;
        state.sig.rankings = '';
        schedule();
        return;
      }
      const kind = t('[data-p0-kind]');
      if (kind) {
        state.p0.kind = kind.getAttribute('data-p0-kind') || 'skill';
        state.p0.page = 0;
        state.sig.rankings = '';
        schedule();
        return;
      }
      const scope = t('[data-p0-scope]');
      if (scope) {
        state.p0.scope = scope.getAttribute('data-p0-scope') || '';
        state.p0.page = 0;
        state.sig.rankings = '';
        schedule();
        return;
      }
      const pageBtn = t('[data-p0-page]');
      if (pageBtn) {
        const n = Number(pageBtn.getAttribute('data-p0-page'));
        if (Number.isFinite(n) && n >= 0) { state.p0.page = n; state.sig.rankings = ''; schedule(); }
        return;
      }
      if (t('[data-p0-locate]')) {
        const p0 = state.p0;
        const pr = (appState().player && appState().player.ratings && appState().player.ratings[p0.kind]) || null;
        const loc = pr && p0.scope === 'cn' && pr.inCountry ? pr.inCountry : pr;
        if (loc && loc.rank) {
          p0.page = Math.max(0, Math.floor((loc.rank - 1) / 50));
          state.sig.rankings = '';
          schedule();
        }
        return;
      }
      if (t('[data-p0-retry]')) {
        const p0 = state.p0;
        p0.scenErr = ''; p0.topErr = ''; p0.topErrKey = ''; p0.lbErr = {}; p0.top = null;
        state.sig.rankings = '';
        schedule();
        return;
      }
      const sk = t('[data-p0-scenskill]');
      if (sk) { state.p0.scenSkill = sk.getAttribute('data-p0-scenskill') || ''; state.p0.scenPage = 0; state.sig.rankings = ''; schedule(); return; }
      const ss = t('[data-p0-scensort]');
      if (ss) { state.p0.scenSort = ss.getAttribute('data-p0-scensort') || 'players'; state.p0.scenPage = 0; state.sig.rankings = ''; schedule(); return; }
      const sp = t('[data-p0-scenpage]');
      if (sp) { state.p0.scenPage = Math.max(0, Number(sp.getAttribute('data-p0-scenpage')) || 0); state.sig.rankings = ''; schedule(); return; }
      const tp = t('[data-p0-toppage]');
      if (tp) { state.p0.topPage = Math.max(0, Number(tp.getAttribute('data-p0-toppage')) || 0); state.sig.rankings = ''; schedule(); return; }
      if (t('[data-p0-topgo]')) {
        const u = main.querySelector('#scr-rankings [data-p0-topuser]');
        const s = main.querySelector('#scr-rankings [data-p0-topscen]');
        state.p0.topQ = u ? u.value.trim() : '';
        state.p0.topScenQ = s ? s.value.trim() : '';
        state.p0.topPage = 0; state.p0.topErr = ''; state.sig.rankings = '';
        schedule();
        return;
      }
      if (t('[data-p0-topclear]')) {
        state.p0.topQ = ''; state.p0.topScenQ = ''; state.p0.topPage = 0; state.p0.topErr = ''; state.sig.rankings = '';
        schedule();
        return;
      }
    });
    main.addEventListener('input', (e) => {
      const q = e.target.closest('[data-p0-scenq]');
      if (!q || !q.closest('#scr-rankings .mv-root')) return;
      state.p0.scenQ = q.value || '';
      state.p0.scenPage = 0;
      const upd = buildScenBody();
      if (upd) {
        const body = document.getElementById('p0-scen-body');
        const pager = document.getElementById('p0-scen-pager');
        const meta = document.querySelector('#scr-rankings .p0-sc-meta');
        if (body) body.innerHTML = upd.list;
        if (pager) pager.innerHTML = upd.pager;
        if (meta) meta.innerHTML = upd.meta;
        state.sig.rankings = rankingsSig();
      }
    });
    main.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      if (e.target && e.target.closest && e.target.closest('#scr-rankings [data-p0-topuser], #scr-rankings [data-p0-topscen]')) {
        e.preventDefault();
        const go = main.querySelector('#scr-rankings [data-p0-topgo]');
        if (go) go.click();
      }
    });
    /* v1.34.43 · 今日训练单行改 div[role=button] 后补键盘：行本体上的 Enter / Space 等价于单击（行内 ▶、⋯ 自己的键行为不动） */
    main.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return;
      const t = e.target;
      if (!t || !t.closest) return;
      const pr = t.closest('.plan-row[data-mv-plan-row]');
      if (!pr || t !== pr) return;
      e.preventDefault();
      pr.click();
    });
    /* v1.34.52 · 玩家对比：手动输入框里按 Enter 等同点「加入对比」 */
    main.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const t = e.target;
      if (!t || !t.closest || !t.closest('#scr-train .mv-root [data-mv-cmp-manual-input]')) return;
      e.preventDefault();
      const btn = document.querySelector('#scr-train .mv-root [data-mv-cmp-manual-add]');
      if (btn && !btn.disabled) btn.click();
    });
  }

  /* ============================================================
   * 底部滚动条（样板 ticker）：真实数据拼接，桌面端显示
   * ========================================================== */
  function updateTicker(d) {
    if (!d) return;
    let bar = document.getElementById('m-ticker');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'm-ticker';
      bar.className = 'm-ticker';
      bar.setAttribute('aria-hidden', 'true');
      document.body.appendChild(bar);
    }
    const domTop = (d.domains || [])[0];
    const domLast = (d.domains || [])[(d.domains || []).length - 1];
    const parts = [
      `${d.rankB} GLOBAL · TOP ${d.topPct || '—'}`,
      `PEAK ${d.peak}`,
      `NEXT ${d.nextTier} · 差 ${d.gap} 分`,
      domTop ? `${domTop.name} TOP ${domTop.topStr}` : '',
      domLast ? `${domLast.name} TOP ${domLast.topStr}` : '',
      'AIM HIGHER / STAY SHARP',
      `${String(d.name || '').toUpperCase()} / ${String(d.tag || '').toUpperCase()}`
    ].filter(Boolean);
    const seq = parts.join('  ◆  ') + '  ◆  ';
    if (bar.dataset.seq !== seq) {
      bar.dataset.seq = seq;
      bar.innerHTML = `<div class="m-ticker-track"><span class="m-ticker-seq">${esc(seq + seq)}</span><span class="m-ticker-seq">${esc(seq + seq)}</span></div>`;
    }
  }

  function rankingsSig() {
    const p0 = state.p0;
    const lbKey = p0.kind + '|' + (p0.scope || '') + '|' + (p0.page || 0);
    const tk = topKeyNow();
    const meP = appState().player || {};
    /* scenQ 不进签名：搜索框输入由 input 事件就地刷新列表/分页/计数，
       整屏重挂会替换输入框并吞掉焦点（逐键输入只剩第一个字符）。 */
    return JSON.stringify({
      tab: p0.tab, kind: p0.kind, scope: p0.scope, page: p0.page,
      meSig: (meP.playerId || '') + '|' + JSON.stringify(meP.ratings || null),
      lbLoaded: !!(p0.lbCache && p0.lbCache[lbKey]),
      lbLoading: !!(p0.lbLoading && p0.lbLoading[lbKey]),
      lbErr: (p0.lbErr && p0.lbErr[lbKey]) || '',
      scenLoaded: !!p0.scenarios, scenLoading: !!p0.scenLoading, scenErr: p0.scenErr,
      scenSort: p0.scenSort, scenSkill: p0.scenSkill, scenPage: p0.scenPage,
      topKey: tk, topLoaded: !!(p0.top && p0.top.key === tk && p0.top.data),
      topLoading: !!p0.topLoading, topErr: p0.topErr
    });
  }

  /* ---------- 总览重进 / 窗口回到前台 → 重播一次 POWER-ON（v1.34.24） ----------
     老逻辑只在每次页面加载的首屏播一次，之后点「总览」页签进来是静的；
     现在改成：每次从别的页签切回总览、或窗口从托盘 / 最小化被叫回来时重播，
     停留在总览时的数据刷新、重渲染依旧不重播（powerOnState 仍是 done）。 */
  let lastActiveTabForPowerOn = '';
  function powerOnCountStop(root) {
    if (!root) return;
    const els = root.querySelectorAll('.hero-num, .hero-rank-big, .m-value, .ls-cell b');
    for (let i = 0; i < els.length; i++) {
      const el = els[i];
      el._mvNumGen = (el._mvNumGen || 0) + 1;   // 停掉还在跑的 rAF
      if (el._mvNumRaw != null && el.firstChild && el.firstChild.nodeType === 3) el.firstChild.nodeValue = el._mvNumRaw;
    }
  }
  function armPowerOnReplay() {
    clearTimeout(powerOnArmTimer);
    if (powerOnRoot) {
      clearTimeout(powerOnRoot._mvBootT);
      try { powerOnRoot.classList.remove('mv-boot'); } catch (e) {}
      powerOnCountStop(powerOnRoot);
    }
    const ovBoot = document.getElementById('scr-overview');
    if (ovBoot && ovBoot.classList.contains('mv-boot')) ovBoot.classList.remove('mv-boot');
    powerOnPendingRefresh = false;
    powerOnState = 'idle';
    powerOnRoot = null;
    powerOnRetries = 0;
  }
  function replayOverviewPowerOn() {
    const a = appState();
    if (!a || a.tab !== 'overview') return;
    if (powerOnWelcomeUp()) return;
    armPowerOnReplay();
    lastActiveTabForPowerOn = 'overview';
    maybePowerOn(0);
  }
  let syncTabSwitchTo = '';
  /* v1.34.39 · 供 app.js switchTab 在首帧 paint 前同步调用：
     直接同步完成一次 refreshViews（总览立即 startPowerOn，不等 rAF/setTimeout），
     确保浏览器画出的第一帧就是幕布遮盖态，绝不裸奔。 */
  window.EVXLBeforeTabPaint = function (tab) {
    const a = appState();
    if (!a || (a.tab || '') !== tab) return;
    syncTabSwitchTo = tab;
    try {
      refreshViews();
    } catch (e) {
    } finally {
      syncTabSwitchTo = '';
    }
    try { schedule(); } catch (e) {}
  };
  function syncSideNavGlide() {
    const wrap = document.getElementById('tabs');
    if (!wrap) return;
    const active = wrap.querySelector('.tab.is-active');
    if (!active) { wrap.style.setProperty('--mv-nav-o', '0'); return; }
    wrap.style.setProperty('--mv-nav-x', Math.round(active.offsetLeft) + 'px');
    wrap.style.setProperty('--mv-nav-y', Math.round(active.offsetTop) + 'px');
    wrap.style.setProperty('--mv-nav-w', Math.round(active.offsetWidth) + 'px');
    wrap.style.setProperty('--mv-nav-h', Math.round(active.offsetHeight) + 'px');
    wrap.style.setProperty('--mv-nav-o', '1');
    if (!wrap.classList.contains('mv-nav-init')) {
      wrap.classList.add('mv-nav-init');
      requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.add('mv-nav-anim')));
    }
  }

  function refreshViews() {
    ensureQueue();
    const app = appState();
    const activeTab = app.tab || '';
    let powerOnFast = false;
    if (activeTab === 'overview' && (lastActiveTabForPowerOn !== 'overview' || syncTabSwitchTo === 'overview')) {
      armPowerOnReplay(); powerOnFast = true;
    }
    lastActiveTabForPowerOn = activeTab;
    if (activeTab === 'overview') ensureHistory();
    // overview
    const ov = document.getElementById('scr-overview');
    if (ov) {
      const r = readOverview();
      if (r && r.data) {
        state.ovData = r.data;
        if (r.sig !== state.sig.overview || !ov.querySelector(':scope > .mv-root')) {
          /* v1.34.38 · 上电动画正在播时先不换内容：数据在这个空档刷新会把 .mv-root 里的 DOM 换掉，
             动画要么被掐断、要么在同一个 mv-boot 类下重触发第二轮。先挂起，播完立刻补刷一次。 */
          if (activeTab === 'overview' && powerOnState === 'running' && powerOnRoot && powerOnRoot.isConnected) {
            powerOnPendingRefresh = true;
          } else {
            state.sig.overview = r.sig;
            mountScreen(ov, renderOverview(r.data));
          }
        } else {
          addCls(ov, 'm-has-mount');
        }
        updateTicker(r.data);
      }
    }
    // skills
    const sk = document.getElementById('scr-skills');
    if (sk) {
      const r = readSkills();
      if (r && r.data) {
        if (r.sig !== state.sig.skills || !sk.querySelector(':scope > .mv-root')) {
          state.sig.skills = r.sig;
          mountScreen(sk, renderSkills(r.data));
        } else {
          addCls(sk, 'm-has-mount');
        }
      }
    }
    // train（v1.34.39：跨页进入由 section SLATE 统一播，不叠内层；页内切 4 子页签只动 .train-body + 滑块）
    const tr = document.getElementById('scr-train');
    if (tr) {
      const r = readTrain();
      if (r && r.data) {
        const tk = trainViewKey(activeTab, tr);
        const curSub = (tk.split('/')[1] || 'track');
        const crossIn = activeTab === 'train' && isPageSwitchWindow('train');
        const fromSub = (!crossIn && activeTab === 'train') ? (state.trainTabFrom || '') : '';
        const isLocalSub = !!fromSub && fromSub !== curSub && curSub !== 'drill' && fromSub !== 'drill';
        const doLocal = isLocalSub ? () => {
          const trRoot = tr.querySelector(':scope > .mv-root');
          if (!trRoot) return;
          wrapTrainBody(trRoot);
          playTrainLocalIn(trRoot);
          const tabsEl = trRoot.querySelector('.mv-sub-tabs');
          if (tabsEl) {
            const btns = Array.from(tabsEl.querySelectorAll('.mv-sub-tab'));
            const fromIdx = btns.findIndex((b) => b.dataset.mvTrainview === fromSub);
            const toIdx = btns.findIndex((b) => b.dataset.mvTrainview === curSub);
            try { playTabsGlide(tabsEl, btns, fromIdx, toIdx); } catch (e) {}
          }
        } : null;
        if (r.sig !== state.sig.train || !tr.querySelector(':scope > .mv-root')) {
          state.sig.train = r.sig;
          mountScreen(tr, renderTrain(r.data), tk, isLocalSub ? 'local' : 'none');
          if (doLocal) doLocal();
        } else {
          addCls(tr, 'm-has-mount');
          const trRoot = tr.querySelector(':scope > .mv-root');
          if (trRoot) {
            wrapTrainBody(trRoot);
            syncEnterKey(trRoot, tk, 'none');
            if (doLocal) doLocal();
          }
        }
        state.trainTabFrom = '';
      }
    }
    // live
    const lv = document.getElementById('scr-live');
    if (lv) {
      const r = readLive();
      if (r && r.data) {
        if (r.sig !== state.sig.live || !lv.querySelector(':scope > .mv-root')) {
          state.sig.live = r.sig;
          mountScreen(lv, renderLive(r.data));
        } else {
          addCls(lv, 'm-has-mount');
        }
      }
    }
    // history（P0：公开历史接口的月度轨迹）
    const hs = document.getElementById('scr-history');
    if (hs && activeTab === 'history') {
      ensureHistory();
      const p0 = state.p0;
      const hsig = JSON.stringify({ h: !!p0.history, m: p0.histMonth, e: p0.histErr, l: !!p0.histLoading });
      if (hsig !== state.sig.history || !hs.querySelector(':scope > .mv-root')) {
        state.sig.history = hsig;
        mountScreen(hs, renderHistory());
      } else {
        addCls(hs, 'm-has-mount');
      }
    }
    const hsRoot = hs ? hs.querySelector(':scope > .mv-root') : null;
    if (hsRoot) syncHistoryDraw(hsRoot, activeTab === 'history');
    // rankings（P0：评级榜 / 场景榜 / 场景价值 / 最有价值成绩）
    const rk = document.getElementById('scr-rankings');
    if (rk && activeTab === 'rankings') {
      ensureRankingsData();
      const rsig = rankingsSig();
      /* v1.34.39 · 只有「页内点了 4 个子页签」（tabFrom 有值）才播内层 .p0-body 局部擦入；
         跨页进入或页内筛选/排序一律 mode='none'，不再与整屏 SLATE 叠播。 */
      const rkLocalSwitch = !!(state.p0.tabFrom && state.p0.tabFrom !== state.p0.tab);
      const rkMode = rkLocalSwitch ? undefined : 'none';
      if (rsig !== state.sig.rankings || !rk.querySelector(':scope > .mv-root')) {
        state.sig.rankings = rsig;
        mountScreen(rk, renderRankings(), rankingsViewKey(activeTab), rkMode);
        const rkRoot = rk.querySelector(':scope > .mv-root');
        if (rkRoot && rkLocalSwitch) {
          try { playRankingsTabGlide(rkRoot, state.p0.tabFrom, state.p0.tab); } catch (e) {}
        }
        state.p0.tabFrom = '';
      } else {
        addCls(rk, 'm-has-mount');
        const rkRoot = rk.querySelector(':scope > .mv-root');
        if (rkRoot) syncEnterKey(rkRoot, rankingsViewKey(activeTab), 'none');
      }
    }
    /* 切回总览：在同步钩子（首帧绘制前）里直接 startPowerOn，零 setTimeout 裸奔帧 */
    if (powerOnFast && activeTab === 'overview') {
      const ovNow = document.getElementById('scr-overview');
      if (ovNow && ovNow.classList.contains('is-active') && !powerOnWelcomeUp() && ovNow.querySelector(':scope > .mv-root .mv-screen') && (!window.__EVXL_DESKTOP__ || window.__EVXL_UI_SHOWN__)) {
        startPowerOn(ovNow);
      } else {
        maybePowerOn(0);
      }
    } else {
      maybePowerOn(0);
    }
    enhanceSidebar();
    syncSideNavGlide();
    syncChrome();
  }

  /* ============================================================
   * Paper panels / shell
   * ========================================================== */
  function markShell() {
    if (!document.body) return;
    addCls(document.body, 'm-ready');
  }
  function markPaperPanels() {
    for (const sel of PAPER_SELECTORS) {
      document.querySelectorAll(sel).forEach((el) => addCls(el, 'm-paper'));
    }
  }

  let queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      markPaperPanels();
      refreshViews();
    });
  }

  function init() {
    ensureQueue();
    ensureChrome();
    bindChromeEvents();
    markShell();
    markPaperPanels();
    bindRootEvents();
    refreshViews();
    /* 导航顺序固定为推荐顺序（拖动排序已取消） */
    const main = document.getElementById('main');
    if (main && typeof MutationObserver === 'function') {
      new MutationObserver((muts) => {
        // 只由我们的挂载点内部引发的变化，忽略，避免自触发循环
        if (muts.every((m) => m.target && m.target.closest && m.target.closest('.mv-root'))) return;
        schedule();
      }).observe(main, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden', 'style'] });
    }
    window.addEventListener('evxl:local', () => { state.sig.live = ''; schedule(); });
    /* 欢迎层收起（body.is-welcome 移除 / #welcome hidden 变化）时，总览若已挂载就补播一次上电点检 */
    try {
      if (document.body && typeof MutationObserver === 'function') {
        new MutationObserver(() => maybePowerOn()).observe(document.body, { attributes: true, attributeFilter: ['class'] });
      }
      const wl = document.getElementById('welcome');
      if (wl && typeof MutationObserver === 'function') {
        new MutationObserver(() => maybePowerOn()).observe(wl, { attributes: true, attributeFilter: ['hidden', 'style', 'class'] });
      }
    } catch (e) { /* 忽略 */ }
  }

  window.EVXLMarathon = { refreshNow: refreshViews, replayOverviewPowerOn };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
