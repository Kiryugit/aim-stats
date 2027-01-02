/* 场记 / Live — 3D Core
   数据来自 EVXL_APP.state.localScenes（本地 stats 聚合结果）。
   没有本地 stats 时显示空状态，不伪造“正在游玩”。
   3D 只是视图；精确数字全部在 DOM 的右侧卡和记录表里。 */
(() => {
  'use strict';

  /* 正式页不展示演示数据。支持 ?live-demo=1 与 #/live?live-demo=1 ——
     后者是为了让深链路由在切页时不会被 writeHash 吃掉查询串。 */
  const DEMO = new URLSearchParams(location.search).get('live-demo') === '1'
    || /[?&]live-demo=1(?:&|$)/.test(location.hash);
  /* 节点横向排布：不看角度，按槽位分；窄舞台也能把 6 个标签拉开。
     单节点放左侧，避免和中央 Core / 右侧选中卡叠在一起。 */
  const COLUMN_SPAN = 3.3;
  function columnX(i, total) {
    if (total <= 1) return -2.0;
    return -COLUMN_SPAN + (COLUMN_SPAN * 2) * (i / (total - 1));
  }
  const MOTION = window.matchMedia('(prefers-reduced-motion: reduce)');
  const root = () => document.getElementById('scr-live');
  const $ = (id) => document.getElementById(id);

  const state = {
    built: false,
    active: false,
    view: 'core',
    selectedId: null,
    latestId: null,
    data: null,
    signature: '',
    rendered: false,
    three: null,
    raf: 0,
    interval: 0,
    labels: new Map(),
    columns: [],
    columnById: new Map(),
    codeById: new Map(),
    hitTargets: [],
    energy: null,
    energyTarget: null,
    selectedAngle: 0,
    yaw: 0.08,
    pitch: 0.04,
    pulse: 0,
    dragging: null,
    intro: 0
  };

  /* ── 演示数据：只在 ?live-demo=1 出现，正式页永远不展示 ────────── */
  const DEMO_ROWS = [
    { id:'popcorn', code:'N01', name:'Popcorn MV Medium', todayRuns:5, todayBest:462, localBest:500, lastScore:462, lastAt:'2026-12-14 21:08', acc:64.3, sens:0.32, dpi:1600 },
    { id:'aether', code:'N02', name:'VT Aether Advanced S5', todayRuns:2, todayBest:2947, localBest:3200, lastScore:2947, lastAt:'2026-12-14 20:54', acc:50.5, sens:0.2334, dpi:1600 },
    { id:'close', code:'N03', name:'Close Long Strafes 5s', todayRuns:1, todayBest:1284, localBest:1410, lastScore:1284, lastAt:'2026-12-14 20:41', acc:66.1, sens:0.32, dpi:1600 },
    { id:'wall', code:'N04', name:'1wall 6targets small', todayRuns:1, todayBest:1320, localBest:1520, lastScore:1320, lastAt:'2026-12-14 20:33', acc:58.2, sens:0.30, dpi:1600 },
    { id:'smooth', code:'N05', name:'Smoothbot Voltaic', todayRuns:1, todayBest:1150, localBest:1600, lastScore:1150, lastAt:'2026-12-14 20:22', acc:61.0, sens:0.30, dpi:1600 },
    { id:'ground', code:'N06', name:'VT Ground Plaza Novice', todayRuns:1, todayBest:860, localBest:1000, lastScore:860, lastAt:'2026-12-14 20:11', acc:57.4, sens:0.30, dpi:1600 }
  ];

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const num = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  function timeValue(v) {
    if (!v) return 0;
    const s = String(v).replace(' ', 'T');
    const n = Date.parse(s);
    return Number.isFinite(n) ? n : 0;
  }

  function prettyTime(v) {
    if (!v) return '—';
    return String(v).replace('T', ' ').slice(0, 16);
  }

  /** 逐局表保留秒；日期在 title 里保留全年。 */
  function fullTime(v) {
    if (!v) return '';
    return String(v).replace('T', ' ').slice(0, 19);
  }

  function shortTime(v) {
    const s = fullTime(v);
    return s ? s.slice(5) : '—';
  }

  function scopeLabel(data) {
    if (!data) return '本地最佳';
    if (data.demo) return '演示基准';
    return data.bestScope === 'all'
      ? '本地最佳'
      : `近 ${data.scanLimit || 800} 局最佳`;
  }

  function stampOf(ts) {
    const d = new Date(ts);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function pct(v) {
    if (v == null || !Number.isFinite(Number(v))) return '—';
    return `${Number(v).toFixed(1).replace(/\.0$/, '')}%`;
  }

  function ratioOf(node) {
    const best = num(node.localBest);
    const current = num(node.todayBest) ?? num(node.lastScore);
    if (!best || best <= 0 || current == null) return null;
    return clamp(current / best * 100, 0, 100);
  }

  function coreSyncOf(nodes) {
    const vals = nodes.map(ratioOf).filter((v) => v != null);
    if (!vals.length) return null;
    return vals.reduce((a, b) => a + b, 0) / vals.length;
  }

  function sensLabel(sens) {
    if (sens == null) return '—';
    if (typeof sens === 'number') return sens.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
    const v = num(sens.h != null ? sens.h : (sens.value != null ? sens.value : sens.sens));
    if (v == null) return '—';
    return v.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
  }

  function dpiLabel(sens) {
    if (!sens || typeof sens !== 'object') return '—';
    const v = num(sens.dpi);
    return v == null ? '—' : String(Math.round(v));
  }

  function nodeFromScene(s, i) {
    const todayRuns = Math.max(0, Math.round(num(s.today) || 0));
    const todayBest = num(s.todayBest) ?? num(s.last) ?? num(s.best);
    const localBest = num(s.best);
    const rawAcc = num(s.accuracy);
    const ttk = num(s.ttk);
    return {
      id: String(s.name || `scene-${i}`),
      code: `N${String(i + 1).padStart(2, '0')}`,
      name: String(s.name || '未命名场景'),
      todayRuns,
      todayBest,
      localBest,
      lastScore: num(s.last) ?? todayBest,
      lastAt: s.lastAt || s.at || '',
      /* Rust 给 0–100，网页 File System Access 给 0–1；这里统一成百分数。 */
      acc: rawAcc == null ? null : (rawAcc <= 1 ? rawAcc * 100 : rawAcc),
      sens: s.sens || null,
      dpi: s.sens && s.sens.dpi != null ? s.sens.dpi : null,
      ttk: ttk && ttk > 0 ? ttk : null,
      hasTodayBest: num(s.todayBest) != null
    };
  }

  function runFrom(r, i) {
    const score = num(r && (r.score != null ? r.score : r.lastScore));
    if (score == null) return null;
    const rawAcc = num(r.accuracy != null ? r.accuracy : r.acc);
    const ttk = num(r.ttk);
    const scene = String((r && (r.scene || r.sceneName || r.name)) || '');
    return {
      id: String((r && r.id) || `run-${i}-${r && r.at ? r.at : ''}`),
      scene,
      sceneId: String((r && (r.sceneId || r.scene || r.sceneName || r.name)) || ''),
      sceneName: scene,
      score,
      acc: rawAcc == null ? null : (rawAcc <= 1 ? rawAcc * 100 : rawAcc),
      ttk: ttk && ttk > 0 ? ttk : null,
      done: r && r.done === false ? false : (r && r.done === true ? true : null),
      today: !!(r && r.today),
      at: (r && (r.at || r.lastAt)) || '',
      sens: (r && r.sens) || null
    };
  }

  function codeNum(code) {
    const n = parseInt(String(code || '').replace(/[^0-9]/g, ''), 10);
    return Number.isFinite(n) ? n : 9999;
  }

  /** 页面会话内编号只发一次：新图出现才追加，旧图不因为多打两局就换号。 */
  function ensureCodes(nodes) {
    const used = new Set();
    nodes.forEach((n) => {
      const c = state.codeById.get(n.id) || n.code;
      if (c && !used.has(c)) {
        n.code = c;
        used.add(c);
        state.codeById.set(n.id, c);
      } else {
        n.code = null;
      }
    });
    let seq = 1;
    nodes.forEach((n) => {
      if (n.code) return;
      while (used.has(`N${String(seq).padStart(2, '0')}`)) seq++;
      n.code = `N${String(seq).padStart(2, '0')}`;
      used.add(n.code);
      state.codeById.set(n.id, n.code);
      seq++;
    });
  }

  function demoData() {
    const nodes = DEMO_ROWS.map((d, i) => ({
      id: d.id,
      code: d.code,
      name: d.name,
      todayRuns: d.todayRuns,
      todayBest: d.todayBest,
      localBest: d.localBest,
      lastScore: d.lastScore,
      lastAt: d.lastAt,
      acc: d.acc,
      sens: { h: d.sens, dpi: d.dpi },
      dpi: d.dpi,
      ttk: [0.42, 0.31, 0.38, 0.29, 0.46, 0.51][i] || null,
      hasTodayBest: true
    }));
    const runs = DEMO_ROWS.map((d, i) => ({
      id: `demo-${d.id}`,
      scene: d.name,
      sceneId: d.id,
      score: d.lastScore,
      acc: d.acc,
      ttk: [0.42, 0.31, 0.38, 0.29, 0.46, 0.51][i] || null,
      done: i !== 4,
      today: true,
      at: `${d.lastAt}:${String(48 - i * 7).padStart(2, '0')}`,
      sens: { h: d.sens, dpi: d.dpi }
    }));
    const data = assemble(nodes, {
      demo: true,
      kovaak: true,
      localOk: true,
      bestScope: 'all',
      scanLimit: 800,
      totalFiles: 800,
      runs,
      newest: '2026-12-14 21:08:12'
    });
    data.demoSim = true;
    return data;
  }

  function assemble(nodes, meta) {
    const sorted = nodes.slice().sort((a, b) => (
      (b.todayRuns - a.todayRuns) ||
      (timeValue(b.lastAt) - timeValue(a.lastAt)) ||
      ((ratioOf(b) || 0) - (ratioOf(a) || 0))
    ));
    ensureCodes(sorted);
    let list = sorted.slice(0, 6);
    const latest = sorted.slice().sort((a, b) => timeValue(b.lastAt) - timeValue(a.lastAt))[0] || null;
    /* 最近一局如果没挤进前 6，也让它占一个 3D 槽位；侧栏和节点不能对不上 */
    if (latest && !list.some((n) => n.id === latest.id)) {
      list = sorted.slice(0, 5).concat(latest);
    }
    /* 3D 槽位按编号排，数据更新时不整排换位；新项目追加到后面。 */
    list.sort((a, b) => codeNum(a.code) - codeNum(b.code));
    /* 3D 只容纳最多 6 根柱子，但 RUNS / 记录表 / 图表要算今天所有项目 */
    const totalRuns = sorted.reduce((s, n) => s + (Number(n.todayRuns) || 0), 0);
    const peak = sorted.reduce((m, n) => Math.max(m, Number(n.todayBest) || Number(n.lastScore) || 0), 0);
    const runs = (Array.isArray(meta.runs) ? meta.runs : [])
      .slice()
      .sort((a, b) => timeValue(b.at) - timeValue(a.at));
    const latestRun = runs[0] || null;
    return {
      nodes: list,
      allNodes: sorted,
      totalProjects: sorted.length,
      latestId: latest ? latest.id : (latestRun ? latestRun.scene : null),
      latest,
      latestRun,
      runs,
      totalRuns,
      peak,
      /* 今日所有有成绩项目的平均，不是 3D 里最多 6 根柱子的平均 */
      coreSync: coreSyncOf(sorted),
      bestScope: meta.bestScope || 'recent',
      scanLimit: Number(meta.scanLimit) || 800,
      totalFiles: Number(meta.totalFiles) || 0,
      demo: !!meta.demo,
      kovaak: !!meta.kovaak,
      localOk: !!meta.localOk,
      localMismatch: !!meta.localMismatch,
      localProjects: Number(meta.localProjects) || 0,
      newest: meta.newest || ''
    };
  }

  function readData() {
    if (DEMO) return state.data && state.data.demoSim ? state.data : demoData();

    const app = window.EVXL_APP;
    const s = app && app.state ? app.state : {};
    const local = s.local || null;
    /* 本地成绩有归属账号：切到别的账号时，上一号的 scenes 不能继续显示 */
    const owner = local && local.ownerId ? String(local.ownerId) : '';
    const currentId = s.cfg && s.cfg.playerId ? String(s.cfg.playerId) : '';
    const owned = !!(local && local.ok && (!owner || !currentId || owner === currentId));
    const mismatch = !!(local && local.ok && owner && currentId && owner !== currentId);
    const scenes = owned && Array.isArray(s.localScenes) ? s.localScenes : [];
    const todayScenes = scenes
      .filter((x) => (Number(x && x.today) || 0) > 0)
      .map(nodeFromScene);
    const runs = owned && Array.isArray(s.localRuns)
      ? s.localRuns.map(runFrom).filter(Boolean)
      : [];

    return assemble(todayScenes, {
      demo: false,
      kovaak: !!(local && local.kovaak),
      localOk: owned,
      localMismatch: mismatch,
      localProjects: scenes.length,
      bestScope: local && local.bestScope ? local.bestScope : 'recent',
      scanLimit: local && local.scanLimit ? local.scanLimit : 800,
      totalFiles: local && local.total ? local.total : 0,
      runs,
      newest: owned && local && local.newest ? local.newest : ''
    });
  }

  /* ── 页面骨架 ─────────────────────────────────────────── */

  function shell() {
    return `
<div class="lv-page" data-view="core">
  <header class="lv-head">
    <div>
      <div class="lv-brandline">EVXL / CORE SYSTEM</div>
      <div class="lv-title"><h1>实时</h1><span>LIVE / TELEMETRY</span></div>
      <p class="lv-sub">今日游玩 · 最近一局 · 项目维度 · 只有出分了才会记一局</p>
    </div>
    <div class="lv-status">
      <div class="lv-status-block">
        <div class="lv-status-k">KOVAAK</div>
        <div class="lv-status-v is-idle" id="lv-kovaak"><i class="lv-live-dot"></i>NO STATS</div>
      </div>
      <div class="lv-status-block">
        <div class="lv-status-k">LOCAL STATS</div>
        <div class="lv-status-v" id="lv-last">—</div>
      </div>
      <div class="lv-status-block">
        <div class="lv-status-k">CORE SYNC</div>
        <div class="lv-status-v" id="lv-sync">—</div>
      </div>
    </div>
  </header>

  <div class="lv-grid">
    <aside class="lv-rail" aria-label="核心指标">
      <div class="lv-rail-item"><span>SELECT PB</span><b id="lv-rail-pb">—</b></div>
      <div class="lv-rail-bar"><i id="lv-rail-pb-bar"></i></div>
      <div class="lv-rail-item"><span>RUNS</span><b id="lv-rail-runs">0</b></div>
      <div class="lv-rail-bar"><i id="lv-rail-runs-bar"></i></div>
      <div class="lv-rail-item"><span>NODES</span><b id="lv-rail-nodes">0 / 0</b></div>
      <div class="lv-rail-bar"><i id="lv-rail-nodes-bar"></i></div>
      <div class="lv-rail-item"><span>STATE</span><b id="lv-rail-state">WAIT</b></div>
    </aside>

    <div class="lv-viewwrap">
      <section class="lv-stage" id="lv-stage" aria-label="3D 核心视图">
        <span class="lv-stage-corner tl"></span><span class="lv-stage-corner tr"></span>
        <span class="lv-stage-corner bl"></span><span class="lv-stage-corner br"></span>
        <div class="lv-stage-tag"><b>CORE // LIVE</b>今日核心</div>
        <div class="lv-stage-sync"><span>CORE SYNC</span><b id="lv-stage-sync">—</b></div>
        <div class="lv-canvas" id="lv-canvas"></div>
        <div class="lv-labels" id="lv-labels" aria-hidden="true"></div>
        <div class="lv-empty" id="lv-empty" hidden>
          <strong id="lv-empty-title">还没有今日记录</strong>
          <span id="lv-empty-body">先在本机 Kovaak stats 里打一局，出分后才会记一局，<br>或在设置里选择 stats 文件夹。</span>
          <a href="#/settings" data-lv="settings">打开设置</a>
        </div>
        <div class="lv-demo-flag" id="lv-demo-flag" hidden>DEMO DATA</div>
        <div class="lv-stage-foot">
          <span class="lv-hint"><span class="lh-mouse">拖拽旋转 · 点击节点</span><span class="lh-touch">单指拖动旋转 · 点按节点</span></span>
          <div class="lv-actions">
            <button class="lv-btn is-on" type="button" data-lv="view-core">核心</button>
            <button class="lv-btn" type="button" data-lv="view-chart">图表</button>
            <button class="lv-btn" type="button" data-lv="reset">重置视角</button>
            <button class="lv-btn" type="button" data-lv="simulate" id="lv-sim" hidden>模拟新一局</button>
          </div>
        </div>
      </section>

      <div class="lv-chart" id="lv-chart" aria-label="项目维度图">
        <div class="lv-chart-head">
          <b>项目维度 / SCENE RATIO</b>
          <div class="lv-chart-tools">
            <span id="lv-chart-scope">今日最佳 / 本地最佳</span>
            <button class="lv-btn" type="button" data-lv="view-core">核心</button>
            <button class="lv-btn is-on" type="button" data-lv="view-chart">图表</button>
          </div>
        </div>
        <div class="lv-bars" id="lv-bars"></div>
      </div>
    </div>

    <aside class="lv-side">
      <div class="lv-side-kicker"><span>SELECTED NODE</span><b id="lv-node-code">—</b></div>
      <div class="lv-sel-head">
        <div style="min-width:0">
          <h2 id="lv-sel-name">未选择</h2>
          <small id="lv-sel-time">—</small>
        </div>
        <div class="lv-gauge" id="lv-gauge" style="--pct:0"><div><b id="lv-gauge-pct">—</b><small>PB</small></div></div>
      </div>
      <div class="lv-score"><strong id="lv-score">—</strong><em>分</em><span class="delta" id="lv-delta"></span></div>
      <div class="lv-meta">
        <span>ACC <b id="lv-acc">—</b></span>
        <span>TTK <b id="lv-ttk">—</b></span>
        <span>SENS <b id="lv-sens">—</b></span>
        <span>DPI <b id="lv-dpi">—</b></span>
      </div>
      <div class="lv-recent" id="lv-recent" hidden>
        <div class="lv-side-kicker"><span>RECENT RUN</span><b id="lv-recent-at">—</b></div>
        <div class="lv-recent-row">
          <div><small>最近一局</small><b id="lv-recent-name">—</b></div>
          <strong id="lv-recent-score">—</strong>
        </div>
        <div class="lv-meta"><span>ACC <b id="lv-recent-acc">—</b></span><span>TTK <b id="lv-recent-ttk">—</b></span><span>SENS <b id="lv-recent-sens">—</b></span></div>
      </div>
      <div class="lv-list" id="lv-list" role="list"></div>
      <div class="lv-side-note" id="lv-side-note">高度 = 今日最佳 / 本地最佳 · 环径 = 今日局数 · 青色节点 = 最近一局</div>
    </aside>
  </div>

  <section class="lv-records">
    <div class="lv-records-head"><b>RECORDS / 逐局记录</b><span id="lv-records-meta">最近 50 局 · 按时间倒序</span></div>
    <div class="lv-table-wrap">
      <table class="lv-table">
        <thead><tr><th>项目</th><th>分数</th><th>准确率</th><th>灵敏度</th><th>状态</th><th>时间</th></tr></thead>
        <tbody id="lv-records-body"></tbody>
      </table>
      <div class="lv-table-empty" id="lv-records-empty" hidden>还没有逐局记录。Kovaak 每局结束后才会写入 Stats.csv。</div>
    </div>
  </section>
</div>`;
  }

  function mount() {
    const host = root();
    if (!host) return;
    if (!state.built) {
      host.innerHTML = shell();
      state.built = true;
      bindShell();
    }
    state.active = true;
    refresh();
    if (state.view === 'core' && document.documentElement.getAttribute('data-evxl-skin') !== 'marathon') {
      ensureThree().then((ok) => {
        /* 等待 three.js 加载期间用户可能已经切走：别再给隐藏页面初始化 WebGL 场景 */
        if (!state.active || state.view !== 'core') return;
        if (!ok) { setView('chart'); return; }
        if (!state.three) initThree();
        else if (state.active) { resizeThree(); startThree(); }
      }).catch(() => setView('chart'));
    }
    clearInterval(state.interval);
    state.interval = window.setInterval(() => {
      if (state.active && !document.hidden) refresh();
    }, 2500);
  }

  function leave() {
    state.active = false;
    clearInterval(state.interval);
    state.interval = 0;
    stopThree();
  }

  function bindShell() {
    root().addEventListener('click', (e) => {
      const btn = e.target.closest('[data-lv]');
      if (!btn) return;
      const act = btn.getAttribute('data-lv');
      if (act === 'view-core') setView('core');
      else if (act === 'view-chart') setView('chart');
      else if (act === 'reset') resetCamera();
      else if (act === 'simulate') simulate();
      else if (act === 'select-scene') selectScene(btn.getAttribute('data-scene-id'));
      else if (act === 'settings') { e.preventDefault(); if (window.EVXL_APP) EVXL_APP.switchTab('settings'); }
    });
    window.addEventListener('evxl:local', () => { if (state.active) refresh(); });
    document.addEventListener('visibilitychange', () => {
      if (state.active && !document.hidden) refresh();
    });
  }

  /* ── 数据 → DOM ─────────────────────────────────────── */

  function refresh() {
    if (!state.active) return;
    const data = readData();
    /* 数据签名必须包含 runs：新打一局但前 6 个项目顺序没变时，
       记录表也要更新；反过来说，签名没变就不重写 DOM，避免 2.5 秒一次闪动。 */
    const sig = JSON.stringify({
      nodes: data.nodes.map((n) => [n.id, n.code, n.todayRuns, n.todayBest, n.lastAt]),
      all: data.allNodes.map((n) => [n.id, n.todayRuns, n.todayBest, n.lastAt]),
      runs: data.runs.map((r) => [r.id, r.score, r.acc, r.ttk, r.done, r.at]),
      latest: data.latestRun ? data.latestRun.id : '',
      local: [data.localOk, data.localMismatch, data.kovaak, data.bestScope, data.scanLimit, data.newest, data.localProjects],
      demo: data.demo
    });
    const changed = sig !== state.signature;
    state.data = data;
    state.signature = sig;
    if (!data.nodes.some((n) => n.id === state.selectedId)) {
      state.selectedId = data.latestId || (data.nodes[0] && data.nodes[0].id) || null;
    }
    state.latestId = data.latestId;
    if (!changed && state.rendered) return;
    state.rendered = true;
    renderStatus(data);
    renderRail(data);
    renderChart(data);
    renderRecords(data);
    renderSide(data);
    renderList(data);
    renderEmpty(data);
    if (changed && state.three) {
      state.pulse = 0.9;
      rebuildColumns();
      updateEnergy();
      if (MOTION.matches) renderOnce();
    }
  }

  function renderStatus(data) {
    const k = $('lv-kovaak');
    if (k) {
      const label = data.demo ? 'DEMO'
        : data.localMismatch ? 'OTHER'
        : (data.kovaak ? 'RUNNING' : (data.localOk ? 'IDLE' : 'NO STATS'));
      k.innerHTML = `<i class="lv-live-dot${data.demo ? '' : (data.kovaak && !data.localMismatch ? ' is-on' : '')}"></i>${label}`;
      k.className = `lv-status-v ${data.demo ? 'is-demo' : (data.kovaak && !data.localMismatch ? 'is-live' : 'is-idle')}`;
    }
    const last = $('lv-last');
    if (last) {
      last.textContent = data.newest ? prettyTime(data.newest) : '—';
      last.title = data.localOk
        ? `本地记录范围：${scopeLabel(data)}${data.totalFiles ? ` · 目录共 ${data.totalFiles} 个文件` : ''}`
        : '还没有读取本地 stats';
    }
    const sync = data.coreSync == null ? '—' : pct(data.coreSync);
    const s1 = $('lv-sync'); if (s1) s1.textContent = sync;
    const s2 = $('lv-stage-sync'); if (s2) s2.textContent = sync;
    const demo = $('lv-demo-flag'); if (demo) demo.hidden = !DEMO;
    const sim = $('lv-sim'); if (sim) sim.hidden = !DEMO;
  }

  function renderRail(data) {
    const selected = data.nodes.find((n) => n.id === state.selectedId) || data.nodes[0] || null;
    const pb = selected ? ratioOf(selected) : null;
    const pbEl = $('lv-rail-pb'); if (pbEl) pbEl.textContent = pb == null ? '—' : pct(pb);
    const pbBar = $('lv-rail-pb-bar'); if (pbBar) pbBar.style.width = `${pb == null ? 0 : clamp(pb, 0, 100)}%`;
    const runsEl = $('lv-rail-runs'); if (runsEl) runsEl.textContent = String(data.totalRuns || 0);
    const runsBar = $('lv-rail-runs-bar'); if (runsBar) runsBar.style.width = `${clamp((data.totalRuns || 0) / 20 * 100, 0, 100)}%`;
    const projectCount = Number(data.totalProjects) || data.nodes.length;
    const nodesEl = $('lv-rail-nodes'); if (nodesEl) {
      nodesEl.textContent = `${String(data.nodes.length).padStart(2, '0')} / ${String(projectCount).padStart(2, '0')}`;
      nodesEl.title = projectCount > data.nodes.length
        ? `今日共 ${projectCount} 个项目；3D 显示 ${data.nodes.length} 个槽位`
        : `今日 ${projectCount} 个项目全部显示`;
    }
    const nodesBar = $('lv-rail-nodes-bar'); if (nodesBar) nodesBar.style.width = `${projectCount ? 100 : 0}%`;
    const st = $('lv-rail-state'); if (st) st.textContent = data.demo ? 'DEMO' : (data.localMismatch ? 'OTHER' : (data.kovaak ? 'LIVE' : (data.nodes.length ? 'IDLE' : 'WAIT')));
  }

  function renderChart(data) {
    const host = $('lv-bars');
    if (!host) return;
    const scope = $('lv-chart-scope');
    if (scope) scope.textContent = `今日最佳 / ${scopeLabel(data)}`;
    const chartNodes = data.allNodes || data.nodes;
    if (!chartNodes.length) {
      let title = '今天还没有可绘制的记录';
      let sub = '先打一局 Kovaak，图表会按今日最佳自动长出来。';
      if (data.demo) sub = '演示数据为空：先打一局，或点「模拟一局」。';
      else if (data.localMismatch) sub = '本地 stats 归属于其他账号，先切到那个账号，或把当前账号标为 ★。';
      else if (!data.localOk) sub = '还没有连接本地 stats。到设置页选择 Kovaak 的 stats 文件夹。';
      else if (!data.localProjects) sub = '这个 stats 文件夹里没有 * Stats.csv，换一个目录试试。';
      else sub = `stats 已读取 ${data.localProjects} 个项目，今天还没有记录。`;
      host.innerHTML = `<div class="lv-chart-empty"><b>${title}</b><span>${sub}</span></div>`;
      return;
    }
    host.innerHTML = chartNodes.map((n) => {
      const r = ratioOf(n);
      const tip = `${n.name} · 今日 ${fmtNum(n.todayBest)} / ${scopeLabel(data)} ${fmtNum(n.localBest)} · ${n.todayRuns || 0} 局`;
      return `<div class="lv-bar-row" title="${esc(tip)}">
        <div class="lv-bar-head">
          <span class="lv-bar-name">${esc(n.name)}${n.todayRuns ? `<em>${n.todayRuns} 局</em>` : ''}</span>
          <span class="lv-bar-score">${fmtNum(n.todayBest)}<em>${r == null ? '—' : pct(r)}</em></span>
        </div>
        <span class="lv-bar-track" style="--p:${r == null ? 0 : clamp(r, 0, 100)}%"><i style="width:${r == null ? 0 : clamp(r, 0, 100)}%"></i></span>
      </div>`;
    }).join('');
  }

  function renderRecords(data) {
    const body = $('lv-records-body');
    const empty = $('lv-records-empty');
    const meta = $('lv-records-meta');
    if (!body) return;
    const rows = (data.runs || []).slice(0, 50);
    if (meta) meta.textContent = rows.length ? `最近 ${rows.length} 局 · 按时间倒序` : '逐局 · 按时间倒序';
    if (empty) {
      empty.hidden = rows.length > 0;
      if (!rows.length) {
        if (data.localMismatch) empty.textContent = '本地 stats 属于其他账号，切换账号后再看逐局记录。';
        else if (!data.localOk) empty.textContent = '还没有连接本地 stats。先到设置里选择 Kovaak 的 stats 文件夹。';
        else if (!data.localProjects) empty.textContent = '这个 stats 文件夹里没有 * Stats.csv，换一个目录试试。';
        else empty.textContent = '还没有逐局记录。Kovaak 每局结束后才会写入 Stats.csv。';
      }
    }
    body.innerHTML = rows.map((r) => {
      const latest = data.latestRun && r.id === data.latestRun.id;
      const node = (data.allNodes || []).find((n) => n.id === (r.sceneId || r.scene));
      const canSelect = !!node;
      const status = r.done === false ? '<span class="lv-cut">中断</span>' : (r.done === true ? '完成' : '—');
      return `<tr class="${latest ? 'is-latest' : ''}${canSelect ? ' is-link' : ''}"${canSelect ? ` data-lv="select-scene" data-scene-id="${esc(r.sceneId || r.scene)}"` : ''}>
        <td class="strong" data-label="项目">${esc(r.scene)}</td>
        <td class="mono accent" data-label="分数">${fmtNum(r.score)}</td>
        <td class="mono" data-label="准确率">${r.acc == null ? '—' : pct(r.acc)}</td>
        <td class="mono" data-label="灵敏度">${sensLabel(r.sens)}</td>
        <td class="mono" data-label="状态">${status}</td>
        <td class="mono" data-label="时间"><span title="${esc(fullTime(r.at))}">${fullTime(r.at)}</span></td>
      </tr>`;
    }).join('');
  }

  function renderRecent(data) {
    const box = $('lv-recent');
    if (!box) return;
    const latest = data.latestRun || null;
    /* 当前选中的就是最近一局时，侧栏已经有大卡，别把同一局重复两遍 */
    if (!latest || latest.sceneId === state.selectedId) { box.hidden = true; return; }
    box.hidden = false;
    const at = $('lv-recent-at');
    if (at) {
      at.textContent = latest.at ? shortTime(latest.at) : '—';
      at.title = latest.at ? fullTime(latest.at) : '';
    }
    $('lv-recent-name').textContent = latest.scene || '—';
    $('lv-recent-score').textContent = latest.score == null ? '—' : fmtNum(latest.score);
    $('lv-recent-acc').textContent = latest.acc == null ? '—' : pct(latest.acc);
    $('lv-recent-ttk').textContent = latest.ttk == null ? '—' : `${latest.ttk.toFixed(3)}s`;
    $('lv-recent-sens').textContent = sensLabel(latest.sens);
  }

  function renderSide(data) {
    renderRecent(data);
    const n = data.nodes.find((x) => x.id === state.selectedId) || data.nodes[0] || null;
    if (!n) {
      $('lv-node-code').textContent = '—';
      $('lv-sel-name').textContent = data.localMismatch
        ? '本地 stats 属于其他账号'
        : (data.localOk ? '今日还没有记录' : '未连接本地 stats');
      $('lv-sel-time').textContent = data.localMismatch
        ? '切换账号或标 ★'
        : (data.localOk
          ? `已读 ${data.localProjects || 0} 个项目${data.newest ? ` · 最近 ${prettyTime(data.newest)}` : ''}`
          : '等待今日记录');
      $('lv-score').textContent = '—';
      $('lv-score').classList.add('is-empty');
      $('lv-delta').textContent = '';
      $('lv-gauge').style.setProperty('--pct', 0);
      $('lv-gauge-pct').textContent = '—';
      $('lv-acc').textContent = '—';
      $('lv-ttk').textContent = '—';
      $('lv-sens').textContent = '—';
      $('lv-dpi').textContent = '—';
      const note = $('lv-side-note');
      if (note) note.textContent = data.localMismatch
        ? '本地成绩归属于其他账号：切换账号，或把当前账号标为 ★。'
        : (data.localOk
          ? `stats 已读取 ${data.localProjects || 0} 个项目；今天还没有节点。最近一局仍保留在下方逐局表。`
          : `高度 = 今日最佳 / ${scopeLabel(data)} · 环径 = 今日局数 · 青色节点 = 最近一局`);
      return;
    }
    const r = ratioOf(n);
    $('lv-node-code').textContent = n.code;
    $('lv-sel-name').textContent = n.name;
    $('lv-sel-time').textContent = n.lastAt ? `LAST SYNC ${prettyTime(n.lastAt)}` : '—';
    $('lv-score').textContent = n.lastScore == null ? '—' : fmtNum(n.lastScore);
    $('lv-score').classList.toggle('is-empty', n.lastScore == null);
    $('lv-delta').textContent = `${n.todayRuns || 0} 局`;
    $('lv-gauge').style.setProperty('--pct', r == null ? 0 : r);
    $('lv-gauge-pct').textContent = r == null ? '—' : pct(r);
    $('lv-acc').textContent = n.acc == null ? '—' : pct(n.acc);
    $('lv-ttk').textContent = n.ttk == null ? '—' : `${n.ttk.toFixed(3)}s`;
    $('lv-sens').textContent = sensLabel(n.sens);
    $('lv-dpi').textContent = dpiLabel(n.sens) || (n.dpi == null ? '—' : String(n.dpi));
    const note = $('lv-side-note');
    if (note) {
      note.textContent = `高度 = 今日最佳 / ${scopeLabel(data)} · 环径 = 今日局数 · 青色节点 = 最近一局`;
    }
  }

  function renderList(data) {
    const host = $('lv-list');
    if (!host) return;
    if (!data.nodes.length) {
      host.innerHTML = '<div class="lv-table-empty">今天没有节点；最近一局仍保留在下方逐局表。</div>';
      return;
    }
    host.innerHTML = data.nodes.map((n) => `<button class="lv-row${n.id === state.selectedId ? ' is-on' : ''}" type="button" data-lv="select" data-id="${esc(n.id)}" role="listitem">
      <span class="c">${n.code}</span><span class="n" title="${esc(n.name)}">${esc(n.name)}</span>
      <span class="p">${ratioOf(n) == null ? '—' : pct(ratioOf(n))}</span><span class="r">${n.todayRuns || 0}</span>
    </button>`).join('');
    host.querySelectorAll('[data-lv="select"]').forEach((btn) => {
      btn.addEventListener('click', () => selectNode(btn.dataset.id));
    });
  }

  function renderEmpty(data) {
    const el = $('lv-empty');
    if (!el) return;
    el.hidden = data.nodes.length > 0;
    if (el.hidden) return;
    const title = $('lv-empty-title');
    const body = $('lv-empty-body');
    if (!title || !body) return;
    if (data.demo) {
      title.textContent = '演示数据为空';
      body.innerHTML = '演示数据已经被清空，点「模拟一局」再生成一组。';
      return;
    }
    if (data.localMismatch) {
      title.textContent = '本地 stats 属于其他账号';
      body.innerHTML = '先切到该账号，或把当前账号标为 ★，<br>避免把别人的本地成绩挂在这个号上。';
      return;
    }
    if (!data.localOk) {
      title.textContent = '还没有连接本地 stats';
      body.innerHTML = '先在本机 Kovaak 的 stats 文件夹里打一局，出分后才会记一局，<br>或在设置里选择 stats 文件夹。';
      return;
    }
    if (!data.localProjects) {
      title.textContent = '文件夹里没有找到成绩';
      body.innerHTML = '请选择 Kovaak 的 <b>stats</b> 子文件夹，<br>里面应该有成对的 “* Stats.csv” 文件。';
      return;
    }
    title.textContent = 'stats 已读取，今天还没有记录';
    body.innerHTML = `已读取 ${data.localProjects} 个项目${data.newest ? `，本机最近一局 ${prettyTime(data.newest)}` : ''}。<br>今天打一局、出分后这里才会出现节点（只有出分了才会记一局）；最近一局仍保留在下方逐局表。`;
  }

  function fmtNum(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) return '—';
    return Math.round(v).toLocaleString('en-US');
  }

  function selectNode(id) {
    if (!state.data || !state.data.nodes.some((n) => n.id === id)) return;
    state.selectedId = id;
    renderRail(state.data);
    renderSide(state.data);
    renderList(state.data);
    renderTags();
    updateEnergy();
  }

  function selectScene(id) {
    if (!id) return;
    selectNode(id);
    if (state.view === 'chart') setView('core');
  }

  /* ── Three.js ────────────────────────────────────────── */

  function ensureThree() {
    if (window.THREE) return Promise.resolve(true);
    if (window.__evxlThreePromise) return window.__evxlThreePromise;
    window.__evxlThreePromise = new Promise((resolve) => {
      const s = document.createElement('script');
      s.src = 'assets/vendor/three.min.js?v=1.24.1';
      s.onload = () => resolve(!!window.THREE);
      s.onerror = () => resolve(false);
      document.head.appendChild(s);
    });
    return window.__evxlThreePromise;
  }

  function initThree() {
    const host = $('lv-canvas');
    if (!host || !window.THREE) { setView('chart'); return; }
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch (e) {
      setView('chart');
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x03070a, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.85;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x03070a, 0.027);
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 80);
    const coreLight = new THREE.PointLight(0x4de3ff, 15, 12, 2);
    coreLight.position.set(0, 1.55, 0);
    scene.add(coreLight);
    scene.add(new THREE.AmbientLight(0x31505a, 1.2));
    const key = new THREE.DirectionalLight(0x9bd7e1, 1.8);
    key.position.set(-4, 7, 5);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x2d9db2, 1.0);
    rim.position.set(5, 2, -4);
    scene.add(rim);

    const T = {
      renderer, scene, camera, coreLight,
      coreGroup: null, coreInner: null, coreWire: null, coreHalo: null, coreHaloSmall: null,
      rings: [], particles: null, innerDust: null, hexGrid: null,
      energy: null, labels: $('lv-labels'), clock: new THREE.Clock(),
      raycaster: new THREE.Raycaster(), pointer: new THREE.Vector2(),
      resizeObs: null, boundHost: null
    };
    state.three = T;

    makeFloor(T);
    makeCore(T);
    makeParticles(T);
    makeEnergy(T);
    rebuildColumns();
    bindThreeEvents(T);
    resizeThree();
    if (window.ResizeObserver) {
      T.resizeObs = new ResizeObserver(() => resizeThree());
      T.resizeObs.observe(host);
    }
    state.selectedAngle = 0;
    updateCamera(T);
    startThree();
  }

  function glowTexture() {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(.25, 'rgba(160,250,255,.8)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  function makeFloor(T) {
    const size = 0.58;
    const pos = [];
    for (let q = -8; q <= 8; q++) {
      for (let r = -8; r <= 8; r++) {
        const cx = size * 1.5 * q;
        const cz = size * Math.sqrt(3) * (r + q / 2);
        if (Math.hypot(cx, cz) > 8.2) continue;
        const pts = [];
        for (let k = 0; k < 6; k++) {
          const a = Math.PI / 3 * k + Math.PI / 6;
          pts.push([cx + size * Math.cos(a), 0, cz + size * Math.sin(a)]);
        }
        for (let k = 0; k < 6; k++) {
          const a = pts[k], b = pts[(k + 1) % 6];
          pos.push(a[0], a[1], a[2], b[0], b[1], b[2]);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    T.hexGrid = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({
      color: 0x1b5966, transparent: true, opacity: 0.30, depthWrite: false
    }));
    T.hexGrid.position.y = -0.02;
    T.scene.add(T.hexGrid);

    const ringPts = Array.from({ length: 129 }, (_, i) => {
      const a = i / 128 * Math.PI * 2;
      return new THREE.Vector3(Math.cos(a) * 3.2, 0.012, Math.sin(a) * 3.2);
    });
    const ring = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(ringPts),
      new THREE.LineBasicMaterial({ color: 0x2a7b8b, transparent: true, opacity: 0.45 })
    );
    T.scene.add(ring);
  }

  function makeCore(T) {
    const group = new THREE.Group();
    group.position.set(0, 1.55, 0);
    T.scene.add(group);
    T.coreGroup = group;

    const innerMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(0x4de3ff) },
        uHot: { value: new THREE.Color(0xc9fbff) }
      },
      vertexShader: `
        varying vec3 vNormal; varying vec3 vView;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vView = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform vec3 uColor; uniform vec3 uHot;
        varying vec3 vNormal; varying vec3 vView;
        void main(){
          float fres = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 2.4);
          vec3 col = mix(uColor * 0.18, uHot, fres);
          gl_FragColor = vec4(col, 0.38 + fres * 0.3);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide
    });
    T.coreInner = new THREE.Mesh(new THREE.IcosahedronGeometry(0.74, 3), innerMat);
    group.add(T.coreInner);

    const solid = new THREE.Mesh(new THREE.SphereGeometry(0.22, 32, 32), new THREE.MeshBasicMaterial({ color: 0x9ff7ff }));
    group.add(solid);

    T.coreWire = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.05, 1),
      new THREE.MeshBasicMaterial({ color: 0x5edbea, wireframe: true, transparent: true, opacity: 0.24, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    group.add(T.coreWire);

    const ringMat = new THREE.MeshBasicMaterial({ color: 0x4de3ff, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false });
    const ringA = new THREE.Mesh(new THREE.TorusGeometry(1.34, 0.006, 4, 180), ringMat);
    ringA.rotation.x = Math.PI / 2.6; ringA.rotation.y = 0.25;
    group.add(ringA); T.rings.push(ringA);
    const ringB = new THREE.Mesh(new THREE.TorusGeometry(1.58, 0.005, 4, 180), ringMat.clone());
    ringB.rotation.x = -Math.PI / 3.2; ringB.rotation.y = -0.4;
    group.add(ringB); T.rings.push(ringB);

    const hexPts = [];
    for (let k = 0; k < 6; k++) {
      const a = Math.PI / 3 * k + Math.PI / 6;
      hexPts.push(new THREE.Vector3(Math.cos(a) * 1.92, Math.sin(a) * 1.92, 0));
    }
    const coreHex = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(hexPts),
      new THREE.LineBasicMaterial({ color: 0x4de3ff, transparent: true, opacity: 0.24, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    coreHex.rotation.z = 0.18;
    group.add(coreHex); T.rings.push(coreHex);

    const tex = glowTexture();
    T.coreHalo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: tex, color: 0x4de3ff, transparent: true, opacity: 0.20,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true
    }));
    T.coreHalo.scale.set(6.4, 6.4, 1);
    group.add(T.coreHalo);
    T.coreHaloSmall = new THREE.Sprite(new THREE.SpriteMaterial({
      map: tex, color: 0xc4ffff, transparent: true, opacity: 0.30,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true
    }));
    T.coreHaloSmall.scale.set(1.9, 1.9, 1);
    group.add(T.coreHaloSmall);
  }

  function makeParticles(T) {
    const tex = glowTexture();
    const count = 700;
    const pos = new Float32Array(count * 3);
    let seed = 7643;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    for (let i = 0; i < count; i++) {
      const a = rnd() * Math.PI * 2;
      const rad = 1.6 + rnd() * 6.4;
      pos[i * 3] = Math.cos(a) * rad;
      pos[i * 3 + 1] = 0.15 + rnd() * 5.4;
      pos[i * 3 + 2] = Math.sin(a) * rad;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0x9feeff, size: 0.055, map: tex, transparent: true, opacity: 0.55,
      blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
    });
    T.particles = new THREE.Points(geo, mat);
    T.scene.add(T.particles);

    const inner = 220;
    const p2 = new Float32Array(inner * 3);
    for (let i = 0; i < inner; i++) {
      const a = rnd() * Math.PI * 2;
      const rad = 1.6 + rnd() * 1.6;
      p2[i * 3] = Math.cos(a) * rad;
      p2[i * 3 + 1] = 0.9 + rnd() * 1.8;
      p2[i * 3 + 2] = Math.sin(a) * rad;
    }
    const g2 = new THREE.BufferGeometry();
    g2.setAttribute('position', new THREE.BufferAttribute(p2, 3));
    T.innerDust = new THREE.Points(g2, new THREE.PointsMaterial({
      color: 0xc5fdff, size: 0.075, map: tex, transparent: true, opacity: 0.72,
      blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
    }));
    T.scene.add(T.innerDust);
  }

  function makeEnergy(T) {
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 1.55, 0),
      new THREE.Vector3(0, 1.55, 0)
    ]);
    T.energy = new THREE.Line(geo, new THREE.LineBasicMaterial({
      color: 0x4de3ff, transparent: true, opacity: 0.0,
      blending: THREE.AdditiveBlending, depthWrite: false
    }));
    T.scene.add(T.energy);
  }

  function clearNodeObjects() {
    const T = state.three;
    if (!T) return;
    for (const col of state.columns) {
      T.scene.remove(col.group);
      col.group.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => {
            if (m.map) m.map.dispose();
            m.dispose();
          });
        }
      });
    }
    state.columns = [];
    state.columnById.clear();
    state.hitTargets = [];
    state.labels.clear();
    const labels = $('lv-labels');
    if (labels) labels.innerHTML = '';
  }

  function rebuildColumns() {
    const T = state.three;
    if (!T) return;
    clearNodeObjects();
    const nodes = state.data && state.data.nodes ? state.data.nodes : [];
    nodes.forEach((n, i) => makeColumn(T, n, i, nodes.length));
    renderTags();
    updateEnergy();
  }

  function makeColumn(T, node, i, total) {
    const ratio = ratioOf(node) || 0;
    const h = 0.55 + ratio / 100 * 2.0;
    const r = 0.3 + Math.sqrt(Math.max(1, node.todayRuns || 1)) * 0.025;
    const x = columnX(i, total);
    /* 小六边形只做节点，不再画整根柱子；高度仍按今日最佳抬升，
       下面留一根很淡的垂直光丝，保留“分数高低”的纵向比较。
       节点面片始终朝向相机，保证任何角度都能看出是六边形，不是一根薄片。 */
    const z = -1.8 - ((total % 2 && Math.abs(x) < 0.5) ? 0.55 : 0);
    const angle = Math.atan2(x, z);
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    T.scene.add(group);

    const nodeGroup = new THREE.Group();
    nodeGroup.position.y = h;
    group.add(nodeGroup);

    const hexGeo = new THREE.CircleGeometry(r, 6);
    const core = new THREE.Mesh(
      hexGeo,
      new THREE.MeshBasicMaterial({
        color: 0x0d6573, transparent: true, opacity: 0.58,
        side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false
      })
    );
    nodeGroup.add(core);

    const inner = new THREE.Mesh(
      new THREE.CircleGeometry(r * 0.62, 6),
      new THREE.MeshBasicMaterial({
        color: 0x9ff7ff, transparent: true, opacity: 0.26,
        side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false
      })
    );
    inner.position.z = 0.003;
    nodeGroup.add(inner);

    const edgePts = [];
    for (let k = 0; k < 6; k++) {
      const a = Math.PI / 3 * k + Math.PI / 6;
      edgePts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0));
    }
    const edges = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(edgePts),
      new THREE.LineBasicMaterial({
        color: 0x6ce7f3, transparent: true, opacity: 0.95,
        blending: THREE.AdditiveBlending, depthWrite: false
      })
    );
    edges.position.z = 0.005;
    nodeGroup.add(edges);

    const topGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(), color: 0x4de3ff, transparent: true, opacity: 0.28,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false
    }));
    topGlow.scale.set(1.8, 1.8, 1);
    topGlow.position.z = -0.01;
    nodeGroup.add(topGlow);

    /* 半透明的外圈六边形，给节点一个“HUD 锁定”的轮廓。 */
    const ringPts = [];
    for (let k = 0; k < 6; k++) {
      const a = Math.PI / 3 * k + Math.PI / 6;
      ringPts.push(new THREE.Vector3(Math.cos(a) * r * 1.55, Math.sin(a) * r * 1.55, 0));
    }
    const ring = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(ringPts),
      new THREE.LineBasicMaterial({
        color: 0x4de3ff, transparent: true, opacity: 0.32,
        blending: THREE.AdditiveBlending, depthWrite: false
      })
    );
    ring.position.z = 0.004;
    nodeGroup.add(ring);

    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.008, 0.008, h, 4),
      new THREE.MeshBasicMaterial({
        color: 0x4de3ff, transparent: true, opacity: 0.16,
        blending: THREE.AdditiveBlending, depthWrite: false
      })
    );
    beam.position.y = h / 2;
    group.add(beam);

    const beamLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0.01, 0),
        new THREE.Vector3(0, h, 0)
      ]),
      new THREE.LineDashedMaterial({
        color: 0x4de3ff, transparent: true, opacity: 0.24,
        dashSize: 0.08, gapSize: 0.12,
        blending: THREE.AdditiveBlending, depthWrite: false
      })
    );
    beamLine.computeLineDistances();
    group.add(beamLine);

    const padPts = [];
    for (let k = 0; k < 6; k++) {
      const a = Math.PI / 3 * k + Math.PI / 6;
      padPts.push(new THREE.Vector3(Math.cos(a) * r * 1.2, 0.012, Math.sin(a) * r * 1.2));
    }
    const pad = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(padPts),
      new THREE.LineBasicMaterial({
        color: 0x2a8f9e, transparent: true, opacity: 0.16,
        blending: THREE.AdditiveBlending, depthWrite: false
      })
    );
    group.add(pad);

    const hit = new THREE.Mesh(
      new THREE.CircleGeometry(r * 2.1, 6),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
    );
    hit.userData.id = node.id;
    nodeGroup.add(hit);
    state.hitTargets.push(hit);

    const col = {
      node, group, nodeGroup, h, r, x, z, angle, index: i,
      core, inner, edges, topGlow, ring, beam, beamLine, pad, hit,
      labelY: h + 0.48, glowBase: 0.28, glowScale: 1.8
    };
    state.columns.push(col);
    state.columnById.set(node.id, col);
    styleColumn(col, node.id === state.selectedId, node.id === state.latestId);

    const tag = document.createElement('div');
    tag.className = 'lv-node-tag';
    tag.dataset.id = node.id;
    tag.innerHTML = `<b>${node.code}</b><span>${pct(ratioOf(node))}</span>`;
    tag.addEventListener('click', () => selectNode(node.id));
    $('lv-labels').appendChild(tag);
    state.labels.set(node.id, tag);
  }

  function styleColumn(col, active, latest) {
    col.core.material.opacity = active ? 0.82 : 0.52;
    col.inner.material.opacity = active ? 0.52 : 0.22;
    col.edges.material.color.setHex(active ? 0xe2ffff : 0x6ce7f3);
    col.edges.material.opacity = active ? 1 : 0.86;
    col.ring.material.color.setHex(active ? 0xd6ffff : 0x4de3ff);
    col.ring.material.opacity = active ? 0.9 : 0.28;
    col.ring.scale.setScalar(active ? 1.18 : 1);
    col.beam.material.opacity = active ? 0.4 : 0.14;
    col.beamLine.material.opacity = active ? 0.55 : 0.22;
    col.pad.material.opacity = active ? 0.55 : 0.22;
    col.topGlow.material.opacity = active ? 0.62 : (latest ? 0.38 : 0.24);
    col.glowBase = active ? 0.56 : (latest ? 0.34 : 0.22);
    col.glowScale = active ? 2.7 : (latest ? 2.2 : 1.8);
    col.topGlow.scale.setScalar(col.glowScale);
    col.nodeGroup.scale.setScalar(active ? 1.16 : (latest ? 1.06 : 1));
  }

  function renderTags() {
    const labels = $('lv-labels');
    if (!labels) return;
    state.labels.forEach((tag, id) => {
      const col = state.columnById.get(id);
      if (!col) return;
      tag.classList.toggle('is-selected', id === state.selectedId);
      tag.classList.toggle('is-latest', id === state.latestId);
      const n = state.data && state.data.nodes.find((x) => x.id === id);
      if (n) tag.innerHTML = `<b>${n.code}</b><span>${pct(ratioOf(n))}</span>`;
    });
  }

  function updateEnergy() {
    const T = state.three;
    if (!T || !T.energy) return;
    const col = state.columnById.get(state.selectedId);
    if (!col) {
      T.energy.material.opacity = 0;
      return;
    }
    const points = [
      new THREE.Vector3(0, 1.55, 0),
      new THREE.Vector3(col.x, col.h + 0.13, col.z)
    ];
    T.energy.geometry.setFromPoints(points);
    T.energy.material.opacity = 0.38;
    state.selectedAngle = col.angle;
  }

  function updateCamera(T) {
    if (!T || !T.camera) return;
    const aspect = T.camera.aspect || 1;
    const narrow = aspect < 1.1;
    T.camera.fov = narrow ? 60 : 42;
    T.camera.updateProjectionMatrix();
    const dist = narrow ? 13.2 : 10.8;
    T.camera.position.x = Math.sin(state.yaw) * dist;
    T.camera.position.z = Math.cos(state.yaw) * dist;
    T.camera.position.y = (narrow ? 4.0 : 3.3) + state.pitch * 3.4;
    T.camera.lookAt(0, narrow ? 1.2 : 1.45, 0);
  }

  function resizeThree() {
    const T = state.three;
    const host = $('lv-canvas');
    if (!T || !host) return;
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (!w || !h) return;
    if (T.lastW === w && T.lastH === h) return;
    T.lastW = w; T.lastH = h;
    T.renderer.setSize(w, h, false);
    T.camera.aspect = w / h;
    updateCamera(T);
    renderOnce();
  }

  function startThree() {
    const T = state.three;
    if (!T || !state.active || state.view !== 'core') return;
    stopThree();
    if (MOTION.matches) { renderOnce(); return; }
    T.clock.start();
    const loop = () => {
      if (!state.active || state.view !== 'core' || !state.three) return;
      state.raf = requestAnimationFrame(loop);
      animateThree();
    };
    state.raf = requestAnimationFrame(loop);
  }

  function stopThree() {
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = 0;
  }

  function animateThree() {
    const T = state.three;
    if (!T) return;
    const t = T.clock.getElapsedTime();
    if (T.coreInner) {
      T.coreInner.material.uniforms.uTime.value = t;
      T.coreInner.rotation.y = t * 0.18;
      T.coreInner.rotation.x = Math.sin(t * 0.22) * 0.08;
    }
    if (T.coreWire) { T.coreWire.rotation.y = -t * 0.11; T.coreWire.rotation.z = t * 0.05; }
    if (T.coreGroup) {
      T.coreGroup.rotation.y = t * 0.035;
      const s = 1 + state.pulse * 0.08;
      T.coreGroup.scale.setScalar(s);
      T.coreHalo.material.opacity = 0.20 + state.pulse * 0.22;
      T.coreHaloSmall.material.opacity = 0.30 + state.pulse * 0.28;
    }
    T.rings.forEach((r, i) => {
      r.rotation.z += (i === 0 ? 0.0016 : -0.0011);
      if (i === 2) r.rotation.y += 0.0008;
    });
    state.columns.forEach((col) => {
      if (!col.topGlow) return;
      const pulse = 0.5 + 0.5 * Math.sin(t * 1.55 + col.index * 1.2);
      col.topGlow.material.opacity = col.glowBase * (0.86 + pulse * 0.22);
      col.topGlow.scale.setScalar(col.glowScale * (0.94 + pulse * 0.08));
    });
    if (T.particles) T.particles.rotation.y = t * 0.012;
    if (T.innerDust) T.innerDust.rotation.y = -t * 0.02;
    if (state.pulse > 0) state.pulse = Math.max(0, state.pulse - 0.022);
    renderOnce();
  }

  function renderOnce() {
    const T = state.three;
    if (!T) return;
    /* 六边形节点是 HUD 面片：始终朝向相机，从任意角度都能看清轮廓。 */
    state.columns.forEach((col) => {
      if (col.nodeGroup) col.nodeGroup.quaternion.copy(T.camera.quaternion);
    });
    T.renderer.render(T.scene, T.camera);
    positionLabels();
  }

  function positionLabels() {
    const T = state.three;
    if (!T) return;
    const host = $('lv-canvas');
    if (!host) return;
    const rect = host.getBoundingClientRect();
    const v = new THREE.Vector3();
    const labels = $('lv-labels');
    if (!labels) return;
    const items = [];
    state.labels.forEach((tag, id) => {
      const col = state.columnById.get(id);
      if (!col) { tag.classList.add('is-hidden'); return; }
      v.set(col.x, col.labelY, col.z);
      v.project(T.camera);
      const x = (v.x * 0.5 + 0.5) * rect.width;
      const y = (-v.y * 0.5 + 0.5) * rect.height;
      const show = v.z < 1 && v.z > -1 && x > 30 && x < rect.width - 30 && y > 42 && y < rect.height - 30;
      tag.classList.toggle('is-hidden', !show);
      if (show) items.push({ tag, x, y });
    });
    if (!items.length) return;

    /* 透视会把远处的柱子和标签压在一起：先按屏幕 x 排开，
       再把整排限制在舞台内。窄屏再交错半行，避免两块标签贴住。 */
    items.sort((a, b) => a.x - b.x);
    const gap = rect.width < 520 ? 32 : 64;
    const narrow = rect.width < 520;
    let cursor = 42;
    items.forEach((it, i) => {
      it.x = Math.max(it.x, cursor);
      if (narrow && i % 2) it.y -= 13;
      cursor = it.x + gap;
    });
    const overflow = cursor - gap - (rect.width - 42);
    if (overflow > 0) items.forEach((it) => { it.x -= overflow; });
    items.forEach((it) => {
      it.tag.style.left = `${clamp(it.x, 42, rect.width - 42)}px`;
      it.tag.style.top = `${clamp(it.y, 48, rect.height - 30)}px`;
    });
  }

  function bindThreeEvents(T) {
    const host = $('lv-canvas');
    if (!host) return;
    const down = (e) => {
      if (e.button != null && e.button !== 0) return;
      state.dragging = { x: e.clientX, y: e.clientY, yaw: state.yaw, pitch: state.pitch, moved: 0 };
      host.setPointerCapture && host.setPointerCapture(e.pointerId);
    };
    const move = (e) => {
      if (!state.dragging) return;
      const dx = e.clientX - state.dragging.x;
      const dy = e.clientY - state.dragging.y;
      state.dragging.moved += Math.abs(dx) + Math.abs(dy);
      state.yaw = clamp(state.dragging.yaw + dx * 0.004, -0.8, 0.8);
      state.pitch = clamp(state.dragging.pitch + dy * 0.002, -0.18, 0.22);
      updateCamera(T);
      if (!state.raf && MOTION.matches) renderOnce();
    };
    const up = (e) => {
      const d = state.dragging;
      state.dragging = null;
      if (!d || d.moved > 6) return;
      const rect = host.getBoundingClientRect();
      T.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      T.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      T.raycaster.setFromCamera(T.pointer, T.camera);
      const hits = T.raycaster.intersectObjects(state.hitTargets, false);
      if (hits && hits[0] && hits[0].object.userData.id) selectNode(hits[0].object.userData.id);
    };
    host.addEventListener('pointerdown', down);
    host.addEventListener('pointermove', move);
    host.addEventListener('pointerup', up);
    host.addEventListener('pointercancel', () => { state.dragging = null; });
    host.addEventListener('pointerleave', () => { if (state.dragging && !state.dragging.moved) state.dragging = null; });
  }

  function resetCamera() {
    state.yaw = 0.08;
    state.pitch = 0.04;
    if (state.three) { updateCamera(state.three); renderOnce(); }
  }

  function setView(view) {
    state.view = view === 'chart' ? 'chart' : 'core';
    const page = root() && root().querySelector('.lv-page');
    if (page) page.dataset.view = state.view;
    root().querySelectorAll('[data-lv="view-core"],[data-lv="view-chart"]').forEach((b) => {
      b.classList.toggle('is-on', b.dataset.lv === (state.view === 'core' ? 'view-core' : 'view-chart'));
    });
    if (state.view === 'chart') {
      stopThree();
      renderChart(state.data || readData());
    } else {
      ensureThree().then((ok) => {
        if (!ok) { setView('chart'); return; }
        if (!state.three) initThree();
        else if (state.active) { resizeThree(); startThree(); }
      });
    }
  }

  function simulate() {
    if (!DEMO || !state.data || !state.data.nodes.length) return;
    const n = state.data.nodes.find((x) => x.id === state.selectedId) || state.data.nodes[0];
    n.todayBest = Math.min(n.localBest || 999999, (n.todayBest || 0) + 13);
    n.lastScore = n.todayBest;
    n.todayRuns = (n.todayRuns || 0) + 1;
    /* 演示数据固定在 21:08，系统时钟可能还早；模拟局必须晚于当前最新一局，
       否则按时间排序时它会沉到列表下面，看起来像没生效。 */
    const maxAt = Math.max(0, ...state.data.nodes.map((x) => timeValue(x.lastAt)));
    const at = `${stampOf(DEMO ? maxAt + 60000 : Date.now())}:00`;
    n.lastAt = at;
    const nextRun = {
      id: `demo-sim-${Date.now()}`,
      scene: n.name,
      sceneId: n.id,
      score: n.todayBest,
      acc: n.acc,
      ttk: n.ttk,
      done: true,
      today: true,
      at,
      sens: n.sens
    };
    const runs = [nextRun, ...(state.data.runs || [])].slice(0, 120);
    state.data = assemble(state.data.nodes, {
      demo: true, kovaak: true, localOk: true,
      bestScope: 'all', scanLimit: 800, totalFiles: 800,
      runs, newest: at
    });
    state.data.demoSim = true;
    state.signature = '';
    refresh();
  }

  window.EVXLLive = { enter: mount, leave, refresh, setView };

  // 页面可能通过 #/live 直接打开；等 app.js 初始化完再挂载。
  function boot() {
    const app = window.EVXL_APP;
    if (app && app.state && app.state.tab === 'live') mount();
    else {
      let n = 0;
      const timer = setInterval(() => {
        n++;
        const a = window.EVXL_APP;
        if (a && a.state && a.state.tab === 'live') { clearInterval(timer); mount(); }
        else if (n > 40) clearInterval(timer);
      }, 100);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
