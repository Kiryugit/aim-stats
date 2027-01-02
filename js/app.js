/* EVXL 个人数据台 · 主程序
 * 打开即自动拉取 https://api.evxl.app/ratings/kovaaks/*（与 beta.evxl.app 同一数据源），
 * 缓存到本地做秒开，自动定时刷新，并把每次快照存成历史用于趋势。
 */
(function () {
  'use strict';

  const C = window.EVXL_CORE;
  const CH = window.EVXL_CHARTS;
  const B = window.EVXL_BENCH;
  const S = window.EVXL_SKILLS;
  const G = window.EVXL_GOALS;
  const SHARE = window.EVXL_SHARE;
  const esc = CH.esc;

  const CFG_KEY = 'evxl.cfg.v1';
  const CACHE_KEY = 'evxl.cache.v1';
  const HIST_KEY = 'evxl.history.v1';
  const PLAN_KEY = 'evxl.plan.v1';
  const BM_KEY = 'evxl.bm.v1';
  const CMP_KEY = 'evxl.compare.v1';
  const ACCOUNTS_KEY = 'evxl.accounts.v1';
  const GOALS_KEY = 'evxl.goals.v1';
  const UI_KEY = 'evxl.ui.v1';
  const HERO_KEY = 'evxl.hero.v1';
  const FOLLOW_KEY = 'evxl.lb.follows.v1';
  const SNAP_URL = 'data/snapshot.js';
/**
 * 排行榜快照：tools/leaderboard.mjs 抓 evxl 的 Peak 榜前 1000 名写出来的。
 * 和 snapshot.js 一样用 <script> 加载 —— file:// 下 fetch 会被拦，script 不会。
 */
const LB_URL = 'data/leaderboard.js';
  const DIRECT_BASE = 'https://api.evxl.app';
  const KVK_DIRECT = 'https://kovaaks.com/webapp-backend/benchmarks';
  const GAMES = [{ id: 'kovaaks', name: "KovaaK's" }];

  /* 站长自己的 SteamID64：只给「关于」里的专属按钮和快照兜底用，绝不写进默认配置。
     默认 playerId 留空 —— 第一次打开站的人看到的是引导页，而不是站长的数据。 */
  const OWNER_ID = '76561198204010675';
  const OWNER_NAME = 'KiryuZ';
  /* 公共代理：站长自己部署的 Cloudflare Worker（免费额度 10 万次/天）。
     有了它，任何人在 GitHub Pages 上填自己的 SteamID64 都能取到实时数据，
     不用再自己去搭代理。国内网络会按 SNI 掐断 *.workers.dev，所以探测给 1.6s、
     结果记进 sessionStorage，探不通就静默回落到静态快照，不拖首屏。 */
  const PUBLIC_PROXY = 'https://evxl-proxy.kiryuzzz.workers.dev';
  const PUBLIC_PROXY_KEY = 'evxl.pubproxy.v1';
  /* 注意：不要再往这里塞 *.workers.dev 之类的「公用解析通道」。
     国内网络会按 SNI 直接掐断这些域名（DNS 还是假 IP），探测只会白等 3~5 秒 + 留一条控制台报错。
     实时取数只有两种正经通道：① 同源 /api 转发（Netlify、自建 Nginx）② 本地 server.js。 */

  const NAV_ORDER_DEFAULT = ['overview', 'skills', 'train', 'results', 'history', 'rankings', 'live'];
  /* 侧栏 7 个主页面池与固定推荐顺序（与 Marathon 默认一致）：不含 settings / method */
  const NAV_SORT_BASE = ['overview', 'skills', 'results', 'history', 'rankings', 'train', 'live'];
  const NAV_CLICKS_KEY = 'evxl.navClicks.v1';
  const TRAIN_VIEW_IDS = ['track', 'bench', 'skills', 'plan', 'compare'];

  const DEFAULT_CFG = {
    playerId: '',
    game: 'kovaaks',
    proxyUrl: '',
    accent: 'ice',
    hue: 199,
    density: 'compact',
    /* 外观 → 启动与导航：
         startupTab      启动首页（冷启动落地页，同时固定为侧栏第 1 位）
         trainDefaultView 训练页冷启动首次打开的子视图（track/bench/skills/plan/last）
         navAutoSort     非置顶页是否按点击频率在下次启动时自动排序（默认关）
         pinnedTabs      额外置顶页（启动首页之后固定位置，不参与频率重排） */
    startupTab: 'overview',
    trainDefaultView: 'track',
    navAutoSort: false,
    pinnedTabs: [],
    /* 场景名的操作方式：
         both  —— 单击复制、长按搜 B 站，右键也有（默认，老用户不用改）
         press —— 只要单击/长按，右键不做拦截
         menu  —— 只要右键，点一下不再复制、按住也不再跳 B 站
       存的是使用习惯，不是排版，所以挂在 cfg 里跟账号一起走 */
    press: 'both',
    /* 右键菜单顺序：{ 菜单id: { blocks:[块id...], items:{ 块id:[项id...] } } }
       只存用户改过的菜单；空对象 = 全部按默认顺序 */
    ctxOrder: {},
    /* 左侧看板顺序：只存用户拖过的顺序；空数组 = 默认顺序 */
    navOrder: NAV_ORDER_DEFAULT.slice(),
    /* 背景动效：默认开；关掉只留现在的静态顶光。sweep 永久关闭，不再启用。 */
    fx: { ambient: true, grain: true, sweep: false, orbs: true, grid: true, scan: true, frame: true, vertical: true, letterbox: true }
  };

  /**
   * 同步策略：不让用户选。
   * - 通道固定走"自动"（自定义代理 → 本地代理 → 直连 → 内置快照），哪条通走哪条，最快且最稳。
   * - 间隔固定 5 分钟：evxl 本身每天才发布一次新版本，5 分钟轮询既不会漏数据，
   *   也不会给上游造成压力（一次同步只有几个请求）。
   */
  const SYNC_INTERVAL_MIN = 5;

  const SKILL_CN = {
    static_clicking: '静态点击', dynamic_clicking: '动态点击', reactive_tracking: '反应追踪',
    precise_tracking: '精准追踪', speed_switching: '速度转火', evasive_switching: '精确转火',
    movement: '移动', control_tracking: '控制追踪', smooth_tracking: '平滑追踪', stability_switching: '稳定转火',
    /* 泛类：部分标签只挂在大类下（switching / tracking），没有细分技能，
       以前查不到就走 fallback，表格里露出 SWITCHING / TRACKING 全大写英文。 */
    clicking: '点击', tracking: '追踪', switching: '转火'
  };
  const ACTION_CLASS = { clicking: 'is-click', tracking: 'is-track', switching: 'is-switch', movement: 'is-move' };
  const ACTION_CN = { clicking: '点击', tracking: '追踪', switching: '转火', movement: '移动' };

  /* 场景名辉光配色：每个技能一个颜色，图例里一一对应。
     第 33 轮（D22）：原来按色相铺开 10 个颜色（红/橙/黄/蓝/青/紫/粉…），
     在 THEME v2 里同时出现 10 个色相 = 每一处都不再是信号。
     雷达只有一条折线、图例也带文字，色相不承担识别任务 ——
     改成「青 → 冰蓝 → 白 → 灰」的单色相明度阶梯，强弱仍能分。 */
  const SKILL_GLOW = {
    static_clicking:     { c: '#4DE3FF', cn: '静态点击' },
    dynamic_clicking:    { c: '#7FEBFF', cn: '动态点击' },
    reactive_tracking:   { c: '#A9F0FF', cn: '反应追踪' },
    precise_tracking:    { c: '#D2F6FF', cn: '精准追踪' },
    smooth_tracking:     { c: '#F4F7FA', cn: '平滑追踪' },
    control_tracking:    { c: '#C4CDD6', cn: '控制追踪' },
    speed_switching:     { c: '#9BA6B1', cn: '速度转火' },
    evasive_switching:   { c: '#7A8590', cn: '精确转火' },
    stability_switching: { c: '#5C666F', cn: '稳定转火' },
    movement:            { c: '#454E57', cn: '移动' }
  };
  const SKILL_GLOW_ORDER = ['static_clicking', 'dynamic_clicking', 'reactive_tracking', 'precise_tracking', 'smooth_tracking',
    'control_tracking', 'speed_switching', 'evasive_switching', 'stability_switching', 'movement'];
  /* 场景 → 技能 id（取第一个技能；没有技能就用 action 兜底） */
  function skillOf(r) {
    if (r && r.skills && r.skills.length) return r.skills[0];
    const a = r && r.actions && r.actions[0];
    if (a === 'clicking') return 'static_clicking';
    if (a === 'tracking') return 'reactive_tracking';
    if (a === 'switching') return 'speed_switching';
    if (a === 'movement') return 'movement';
    return null;
  }
  /* 场景名的悬停说明跟着「操作」设置走，不然改成只右键了还挂着「单击复制」，等于骗人 */
  function nameTip(name) {
    const p = (state.cfg && state.cfg.press) || 'both';
    if (p === 'press') return '单击复制 · 长按搜 B 站：' + name;
    if (p === 'menu') return '右键：复制 / 在 B 站搜索：' + name;
    return '单击复制 · 长按搜 B 站 · 右键更多：' + name;
  }

  /* 场景名 + 辉光。技能未知时保持默认字色，不加辉光。 */
  function glowName(name, r, extraCls, suffixHtml, tag) {
    const sid = skillOf(r);
    const g = sid ? SKILL_GLOW[sid] : null;
    const cls = 'name is-copy' + (extraCls ? ' ' + extraCls : '') + (g ? ' is-glow' : '');
    const style = g ? ` style="--glow:${g.c}"` : '';
    const tip = esc(nameTip(name)) + (g ? ` · ${g.cn}` : '');
    const t = tag || 'td';
    // 名称与后缀（如「末位」徽标）分开：只有名称本身可点复制
    return `<${t} class="${cls}" title="${tip}"${style}><span data-act="copy" data-copy="${esc(name)}">${esc(name)}</span>${suffixHtml || ''}</${t}>`;
  }

  /* ------------------------------------------------------------------ 状态 */
  const state = {
    cfg: loadCfg(),
    accounts: loadAccounts(),
    api: { base: null, mode: 'unknown', note: '' },
    meta: null,
    player: null,
    results: null,
    /* 官网新数据：榜单段位+XP（/profile-ranks）、外设设置（/kovaaks/profile-details） */
    ranks: null,
    ranksRaw: null,
    details: null,
    detailsRaw: null,
    scenarios: null,
    scenById: new Map(),
    cal: { k: 1, samples: 0 },
    upside: [],
    upsideById: new Map(),
    unplayed: [],
    history: [],
    plan: loadPlan(),
    goals: loadGoals(),
    planDone: loadPlanDone(),
    /* 训练清单的每日配置：是否锁定、每项目标轮数、手动模式下的起始基线 */
    planMeta: loadPlanMeta(),
    /* 手动 +1 的轮数（自动计数拿不到时的兜底），键 = 账号|日期|场景 */
    planManual: loadPlanManual(),
    /* 本地 stats 的原始场景数组：轮数要从这里读 today / plays，不能只看摘要 */
    localScenes: [],
    /* 本地 stats 的逐局记录：场记页只认这一份，不从前端反推 */
    localRuns: [],
    hero: loadHero(),
    follows: loadFollows(),
    tab: 'overview',
    uiPhone: window.innerWidth <= 560,
    loading: false,
    /* 同步序号：切号时 +1，让还在飞行中的上一轮结果作废，不许写进新账号的界面。
       syncQueued 记录"同步正忙时又来的那一次"，结束后补跑，不再像以前那样直接被丢掉。 */
    syncGen: 0,
    syncQueued: null,
    scoresPending: null,
    error: null,
    lastSync: null,
    nextSyncAt: null,
    stale: false,
    ui: {
      results: { q: '', skill: 'all', action: 'all', sort: 'careerPoints', dir: 'desc', limit: 24 },
      labels: { q: '', sort: 'topPercent', dir: 'asc' },
      areas: { sort: 'topPercent', dir: 'asc' },
      hist: { sort: 't', dir: 'desc' },
      top: { sort: 'points', dir: 'desc' },
      planPlayed: { sort: 'gain', dir: 'desc' },
      planUnplayed: { sort: 'est', dir: 'desc' },
      planner: { target: 'top1', view: 'played' },
      bench: { name: 'Viscose Benchmarks S2', diff: 'Medium', mode: 'weak', q: '' },
      train: { view: 'skills', kind: '', label: '', q: '', list: 'played', sort: 'gain', dir: 'desc' },
      /* 设置页「右键菜单」当前正在编辑哪个菜单；只存在于本次会话 */
      ctxMenu: 'plan',
      /* 排行榜：搜索词 / 筛选 / 是否展开完整榜；关注列表单独走 localStorage */
      rank: { q: '', filter: 'all', expanded: false, card: null },
      niche: { mode: 'a' },
      /* 表头拖拽后的列顺序，按表名存；空对象 = 全部用默认顺序 */
      cols: {}
    },
    benchDefs: null,
    benchTree: null,
    benchLoading: false,
    benchError: null,
    benchCache: {},
    /* 玩家对比：先支持 1 名玩家，数据用 kvkProgress(diff.id, playerId) 单独拉，不覆盖我的 benchTree；
       profile 是该玩家的 EVXL 全站资料（七项能力 kinds），只用于七维雷达，与当前 Benchmark 无关 */
    compare: {
      player: loadComparePlayer(), tree: null, key: '', loading: false, error: '', failedKey: '', gen: 0,
      profile: null, profileKey: '', profileLoading: false, profileError: '', profileFailedKey: '', profileGen: 0
    },
    /* 本地 stats 只对齐「本人」那个号：localOwner 存 SteamID64。
       localOverlay 记录被本地分数盖掉的原值，切号/关开关时按它原路退回。 */
    localOwner: loadLocalOwner(),
    localOverlay: null
  };

  /* ------------------------------------------------------------------ 托盘状态
     原生菜单不做双行/灰色小标题：把「同步状态」并进第一项，训练进度并进第二项；
     详细数字走 tooltip。这里只负责拼文案和把状态推给 Rust，不碰菜单布局。 */
  const TRAY_MON_KEY = 'evxl.tray.monitor.v1';
  let trayLastPayload = '';
  let trayNotifyAt = 0;

  function trayAgo(iso) {
    const t = Date.parse(iso);
    if (!Number.isFinite(t)) return '';
    const s = Math.max(0, (Date.now() - t) / 1000);
    if (s < 45) return '刚刚';
    if (s < 3600) return Math.max(1, Math.round(s / 60)) + ' 分钟前';
    if (s < 86400) return Math.round(s / 3600) + ' 小时前';
    return Math.round(s / 86400) + ' 天前';
  }

  function traySyncText() {
    if (state.loading) return '同步中…';
    if (state.error) return '同步失败';
    if (state.ui.bg) return '后台采集中';
    if (state.lastSync) return '已同步 ' + trayAgo(state.lastSync);
    return '尚未同步';
  }

  function trayTodayStats() {
    const list = Array.isArray(state.localScenes) ? state.localScenes : [];
    let plays = 0, best = 0;
    for (const s of list) {
      const n = Number(s && s.today) || 0;
      if (n <= 0) continue;
      plays += n;
      const v = Number(s.last) || 0;
      if (v > best) best = v;
    }
    return { plays, best };
  }

  function trayPlanLabel() {
    if (!state.player) return '今日训练';
    const list = (state.planItems && state.planItems.length)
      ? state.planItems
      : (typeof planCurrentList === 'function' ? planCurrentList() : []);
    if (!list.length) return '今日训练';
    const doneList = planDoneList();
    let done = 0;
    for (const name of list) {
      const rd = planRoundsOf(name);
      if (doneList.indexOf(name) >= 0 || (rd && rd.done >= rd.target)) done++;
    }
    return `今日训练 · ${done} / ${list.length}`;
  }

  function trayTooltip() {
    const bits = ['EVXL'];
    const st = traySyncText();
    if (st) bits.push(st);
    const { plays, best } = trayTodayStats();
    if (plays) bits.push('今日 ' + plays + ' 局');
    if (best) bits.push('最佳 ' + C.fmtNum(best));
    return bits.join(' · ');
  }

  function trayInvoke(cmd, args) {
    if (!window.__EVXL_DESKTOP__) return null;
    const core = window.__TAURI__ && window.__TAURI__.core;
    if (!core || !core.invoke) return null;
    try { return core.invoke(cmd, args || {}); } catch (e) { return null; }
  }

  function trayMonitorEnabled() {
    /* 默认关：托盘通知是主动打扰，尤其玩无畏契约时。
       想收 PB 提醒再去右键「监视」里勾上，勾选状态会记住。 */
    try { return localStorage.getItem(TRAY_MON_KEY) === '1'; } catch (e) { return false; }
  }

  function trayUpdate() {
    if (!window.__EVXL_DESKTOP__) return;
    const payload = {
      open: '打开面板 · ' + traySyncText(),
      today: trayPlanLabel(),
      tooltip: trayTooltip(),
      syncing: !!state.loading
    };
    const key = JSON.stringify(payload);
    if (key === trayLastPayload) return;
    trayLastPayload = key;
    const p = trayInvoke('tray_update', payload);
    if (p && p.catch) p.catch(() => { trayLastPayload = ''; });
  }

  /* 只在后台/托盘里提示；窗口就在眼前时页面已经跳数，不再叠一条系统通知。
     也只在同一场景真的刷新 PB 时提示，普通局不吵。 */
  function trayNotifyNewLocal(prevScenes, nextScenes, hadLocal) {
    if (!hadLocal || !trayMonitorEnabled()) return;
    if (!state.ui.bg && !document.hidden) return;
    const prev = new Map();
    for (const s of prevScenes || []) {
      if (s && s.name) prev.set(normSceneName(s.name), s);
    }
    const hits = [];
    for (const s of nextScenes || []) {
      if (!s || !s.name) continue;
      const p = prev.get(normSceneName(s.name));
      if (!p) continue;
      const before = Number(p.best) || 0;
      const now = Number(s.best) || 0;
      if (now > before + 0.0005) hits.push({ name: s.name, best: now });
    }
    if (!hits.length) return;
    const now = Date.now();
    if (now - trayNotifyAt < 10000) return;
    trayNotifyAt = now;
    const title = hits.length === 1 ? 'EVXL · 新 PB' : `EVXL · ${hits.length} 个新 PB`;
    const body = hits.slice(0, 2).map((h) => `${h.name} · ${C.fmtNum(h.best)}`).join('；');
    const p = trayInvoke('tray_notify', { title, body });
    if (p && p.catch) p.catch(() => {});
  }

  /* ------------------------------------------------------------------ 工具 */
  function loadCfg() {
    try {
      const raw = localStorage.getItem(CFG_KEY);
      if (!raw) return JSON.parse(JSON.stringify(DEFAULT_CFG));
      const o = JSON.parse(raw);
      return Object.assign({}, JSON.parse(JSON.stringify(DEFAULT_CFG)), o, { fx: Object.assign({}, DEFAULT_CFG.fx, o.fx || {}) });
    } catch (e) { return JSON.parse(JSON.stringify(DEFAULT_CFG)); }
  }
  function saveCfg() { try { localStorage.setItem(CFG_KEY, JSON.stringify(state.cfg)); } catch (e) {} }

  function loadPlan() {
    try { const raw = localStorage.getItem(PLAN_KEY); return raw ? JSON.parse(raw) : []; } catch (e) { return []; }
  }
  function savePlan() { try { localStorage.setItem(PLAN_KEY, JSON.stringify(state.plan)); } catch (e) {} }

  /* ------------------------------------------------------------------ 排序
   * 所有列表共用一套：点表头 / 点方向按钮 → 改 state.ui[表名].sort / .dir → 重渲染该表。
   * 选择和方向都存进 localStorage，刷新、换账号都不丢。 */
  const UI_SORT_KEYS = ['results', 'labels', 'areas', 'hist', 'top', 'planPlayed', 'planUnplayed', 'train'];

  /** 每张表每个字段的"默认方向"：名次 / Top% / 名称这类小的在前，分数 / 人数大的在前 */
  const SORT_DEFAULTS = {
    train: { gain: 'desc', points: 'desc', position: 'asc', score: 'desc', name: 'asc', est: 'desc', players: 'desc', first: 'desc' },
    top: { points: 'desc', position: 'asc', topPercent: 'asc', name: 'asc' },
    hist: { t: 'desc', scenarios: 'desc', skill: 'asc', versatility: 'asc', career: 'desc', consistency: 'desc', goals: 'desc' },
    planPlayed: { gain: 'desc', points: 'desc', position: 'asc', name: 'asc' },
    planUnplayed: { est: 'desc', players: 'desc', first: 'desc', name: 'asc' },
    labels: { name: 'asc', parent: 'asc', value: 'desc', topPercent: 'asc', rank: 'asc', population: 'desc', pctOfLeader: 'desc', scenarios: 'desc' },
    areas: { name: 'asc', topPercent: 'asc', rank: 'asc', population: 'desc', score: 'desc' },
    results: { name: 'asc', position: 'asc', players: 'desc', topPercent: 'asc', careerPoints: 'desc', skillWeight: 'desc', skillPoints: 'desc', score: 'desc' }
  };
  function defaultDir(tbl, key) {
    const m = SORT_DEFAULTS[tbl];
    if (m && m[key]) return m[key];
    return ['topPercent', 'rank', 'position', 'name', 't'].includes(key) ? 'asc' : 'desc';
  }
  /** 点表头：同一列再点一次就反向；换列则用该列的默认方向 */
  function setSort(tbl, key) {
    const ui = state.ui[tbl];
    if (!ui) return;
    if (ui.sort === key) ui.dir = ui.dir === 'asc' ? 'desc' : 'asc';
    else { ui.sort = key; ui.dir = defaultDir(tbl, key); }
    saveUi();
  }
  function toggleDir(tbl) {
    const ui = state.ui[tbl];
    if (!ui) return;
    ui.dir = ui.dir === 'asc' ? 'desc' : 'asc';
    saveUi();
  }
  /** 空值永远排最后，不参与方向比较 */
  function cmpVal(va, vb, dir) {
    const na = va == null || (typeof va === 'number' && !isFinite(va));
    const nb = vb == null || (typeof vb === 'number' && !isFinite(vb));
    if (na && nb) return 0;
    if (na) return 1;
    if (nb) return -1;
    return dir === 'asc' ? (va > vb ? 1 : va < vb ? -1 : 0) : (va < vb ? 1 : va > vb ? -1 : 0);
  }
  function sortRows(list, key, dir, get) {
    return list.slice().sort((x, y) => cmpVal(get ? get(x, key) : x[key], get ? get(y, key) : y[key], dir));
  }
  /** 表头单元格（<table> 用）
      aria-sort 只标在当前排序那一列（none / ascending / descending），
      读屏软件念表头时会带出「已按此列升序」，比只看箭头可靠。
      tabindex=0 + 下面的 Enter/Space 处理，让键盘也能排序，不必依赖鼠标。 */
  function th(tbl, key, label, numeric) {
    const ui = state.ui[tbl] || {};
    const on = ui.sort === key;
    const arrow = on ? (ui.dir === 'asc' ? '▲' : '▼') : '';
    const ariaSort = on ? (ui.dir === 'asc' ? 'ascending' : 'descending') : 'none';
    /* 可拖的列：有列定义的表的非首列。首列（场景名）是锚点，不让拖，避免整张表左右乱跳。
       v1.21.62：不再用 HTML5 draggable —— Tauri/WebView2 会把原生拖放接管成文件投放，
       桌面版里 dragstart 根本不派发，表现就是"拖不动、鼠标变禁止符"。改走 pointer 事件。 */
    const drag = COL_DEFAULTS[tbl] && key !== 'name' ? ' data-drag="1"' : '';
    const tip = drag ? '单击或按 Enter 排序 · 左右拖动换位置 · 双击恢复默认顺序' : '点击或按 Enter 切换正序 / 倒序';
    return `<th scope="col" data-act="sort" data-tbl="${tbl}" data-key="${key}"${drag} class="${on ? 'is-sorted' : ''}${drag ? ' is-draggable' : ''}" aria-sort="${ariaSort}" tabindex="0"${numeric ? ' style="text-align:right"' : ''} title="${tip}">${esc(label)}<span class="arrow" aria-hidden="true">${arrow}</span></th>`;
  }
  /** 表头单元格（训练列表的 div 网格用） */
  function thSpan(tbl, key, label) {
    const ui = state.ui[tbl] || {};
    const on = ui.sort === key;
    const arrow = on ? (ui.dir === 'asc' ? '▲' : '▼') : '';
    return `<span data-act="sort" data-tbl="${tbl}" data-key="${key}" class="${on ? 'is-sorted' : ''}" title="点击切换正序 / 倒序">${esc(label)}<span class="arrow">${arrow}</span></span>`;
  }
  /** 方向按钮：跟在下拉旁边 */
  function dirBtn(tbl) {
    const ui = state.ui[tbl] || {};
    return `<button class="dir-btn" data-act="sort-dir" data-tbl="${tbl}" title="切换升序 / 降序">${ui.dir === 'asc' ? '↑ 升序' : '↓ 降序'}</button>`;
  }
  function renderTable(tbl) {
    if (tbl === 'results') renderResults();
    else if (tbl === 'labels' || tbl === 'areas') renderSkills();
    else if (tbl === 'train') renderTrain();
    else if (tbl === 'hist') renderHistory();
    else if (tbl === 'top') renderOverview();
    else if (tbl === 'planPlayed' || tbl === 'planUnplayed') renderPlanner();
  }

  /* ------------------------------------------------------------------ 列顺序
   * 表头可以左右拖着换位置：拖动的只是「可排序的数字列」，第一列（播放键）和场景名锁死在前。
   * 顺序按表名存进 state.ui.cols，随 saveUi 一起进 localStorage；双击表头回到默认顺序。 */
  const COL_DEFAULTS = {
    top: ['name', 'position', 'topPercent', 'points', 'score'],
    results: ['name', 'position', 'players', 'topPercent', 'careerPoints', 'skillWeight', 'skillPoints', 'score']
  };
  /** 当前顺序：以存下来的为准，滤掉不认识的 key、补齐新加的列，场景名永远第一 */
  function colOrder(tbl) {
    const def = COL_DEFAULTS[tbl];
    if (!def) return null;
    const saved = (state.ui.cols && state.ui.cols[tbl]) || [];
    const seen = new Set();
    const out = [];
    for (const k of saved) if (def.includes(k) && !seen.has(k)) { seen.add(k); out.push(k); }
    for (const k of def) if (!seen.has(k)) out.push(k);
    const ni = out.indexOf('name');
    if (ni > 0) { out.splice(ni, 1); out.unshift('name'); }
    return out;
  }
  function setColOrder(tbl, order) {
    if (!state.ui.cols) state.ui.cols = {};
    state.ui.cols[tbl] = order;
    saveUi();
  }

  /** 排序选择持久化：存 sort / dir，搜索词和筛选不存（刷新后应该回到"全部"）；
      另外存 __trainView 供「训练页打开到 = 记住上次停留」跨会话恢复 */
  function saveUi() {
    try {
      const o = {};
      for (const k of UI_SORT_KEYS) {
        const ui = state.ui[k];
        if (ui) o[k] = { sort: ui.sort, dir: ui.dir };
      }
      if (state.ui.train && TRAIN_VIEW_IDS.includes(state.ui.train.view)) o.__trainView = state.ui.train.view;
      o.__cols = state.ui.cols || {};
      localStorage.setItem(UI_KEY, JSON.stringify(o));
    } catch (e) {}
  }
  function loadUi() {
    try {
      const raw = localStorage.getItem(UI_KEY);
      if (!raw) return;
      const o = JSON.parse(raw) || {};
      for (const k of UI_SORT_KEYS) {
        const s = o[k], ui = state.ui[k];
        if (!s || !ui) continue;
        if (typeof s.sort === 'string') ui.sort = s.sort;
        if (s.dir === 'asc' || s.dir === 'desc') ui.dir = s.dir;
      }
      if (o.__cols && typeof o.__cols === 'object') state.ui.cols = o.__cols;
    } catch (e) {}
  }

  /* 总评卡的目标名次 + 趋势范围：按账号存，换账号不会串。
     注意 HERO_KEY 必须和上面的其它 KEY 放一起 —— state 初始化时就会调 loadHero()，
     常量声明在后面会落进 TDZ，被 catch 吞掉后表现为「目标永远读不出来」。 */
  function loadHero() {
    try {
      const o = JSON.parse(localStorage.getItem(HERO_KEY) || '{}') || {};
      return {
        goals: (o.goals && typeof o.goals === 'object') ? o.goals : {},
        range: o.range === '7' || o.range === '30' ? o.range : 'all'
      };
    } catch (e) { return { goals: {}, range: 'all' }; }
  }
  function saveHero() { try { localStorage.setItem(HERO_KEY, JSON.stringify(state.hero)); } catch (e) {} }

  /* 账号列表：本地保存，切换后自动重新拉数据 */
  /**
   * 把用户填的东西认出来。
   * 支持：
   *   · 纯数字 76561190000000000
   *   · evxl 链接 https://beta.evxl.app/u/76561190000000000（以及任意含 /u/<数字> 的变体）
   *   · Steam 数字资料 https://steamcommunity.com/profiles/76561198…
   *   · Steam 自定义链接 https://steamcommunity.com/id/exampleplayer、evxl 昵称页 beta.evxl.app/u/exampleplayer
   * 返回 { id } 或 { vanity }，都认不出来返回 null。纯函数，不发请求。
   */
  function parsePlayerRefEx(raw) {
    const s = String(raw || '').trim();
    if (!s) return null;
    const num = (x) => (/^\d{5,20}$/.test(x) ? { id: x } : null);

    const direct = num(s);
    if (direct) return direct;

    // 数字 ID：链接里任意位置的 17 位数字（/u/、/profiles/、查询参数都覆盖）
    const m = s.match(/\/u\/(\d{5,20})/) || s.match(/[?&](?:playerId|steamId|steamid|id)=(\d{5,20})/i) ||
      s.match(/\/profiles\/(\d{5,20})/i);
    if (m) return { id: m[1] };

    // 名字：steamcommunity.com/id/<vanity>、beta.evxl.app/u/<vanity>、或直接一个名字（昵称可能带空格/中文/符号）
    const van = s.match(/steamcommunity\.com\/id\/([A-Za-z0-9_.-]+)/i) ||
      s.match(/evxl\.app\/u\/([A-Za-z0-9_.%-]+)/i) ||
      (s.length <= 64 && !/[/\\]/.test(s) ? [null, s] : null);
    if (van) return { vanity: van[1] };

    const loose = s.match(/(\d{17})/);   // 兜底：整段文字里只要有一串 17 位数字
    return loose ? { id: loose[1] } : null;
  }

  /** 昵称 → SteamID64。依次试：自定义代理 → 同源 /api（本地或带转发的静态托管）。
      都拿不到就抛错，由调用方把话说清楚（别让人以为是网络卡了）。 */
  async function resolveVanity(vanity) {
    const name = String(vanity || '').trim();
    if (!name) return '';
    const bases = [];
    const push = (b) => { if (b && bases.indexOf(b) < 0) bases.push(b.replace(/\/$/, '')); };
    /* 桌面端：本地反代是确定可用的，排第一，免得先去等已经挂掉的公共代理 */
    if (window.__EVXL_DESKTOP__ && window.__EVXL_DESKTOP__.direct) push('/api');
    push(state.cfg.proxyUrl);
    push(PUBLIC_PROXY);
    push(location.protocol.startsWith('http') ? '/api' : 'http://localhost:8787/api');

    for (const base of bases) {
      try {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 5000);
        const res = await fetch(base + '/steam/id/' + encodeURIComponent(name), { headers: { accept: 'application/json, text/xml' }, signal: ctl.signal });
        clearTimeout(timer);
        if (!res.ok) continue;
        const body = await res.text();
        // 两种上游：自建/Worker 返回 {"steamid":"…"}，纯转发（Netlify 的 _redirects）原样返回 Steam 的 XML
        let id = '';
        try { const j = JSON.parse(body); id = (j && (j.steamid || j.steamId || j.id)) || ''; } catch (e) { /* 不是 JSON */ }
        if (!/^\d{17}$/.test(String(id))) {
          const m = body.match(/<steamID64>\s*(\d{17})\s*<\/steamID64>/) || body.match(/<steamID>\s*(\d{17})\s*<\/steamID>/);
          id = m ? m[1] : '';
        }
        if (/^\d{17}$/.test(String(id))) return String(id);
      } catch (e) { /* 换下一条通道 */ }
    }
    throw new Error('没查到「' + name + '」：evxl 榜单和 Steam 自定义链接都没返回结果。可以直接填 17 位 SteamID64，或在「排行」里打开玩家卡片点「复制 ID」。');
  }

  /** 按昵称搜人：走 evxl 自己的 player-search（榜单里名字旁边那个搜索框用的就是它）。
      返回 [{ steamId, displayName, steamAccountName, webappUsername }]，拿不到就抛错。 */
  async function playerSearch(name) {
    const q = String(name || '').trim();
    if (!q) return [];
    const bases = [];
    const push = (b) => { if (b && bases.indexOf(b) < 0) bases.push(b.replace(/\/$/, '')); };
    /* 同上：桌面端先打本地反代 */
    if (window.__EVXL_DESKTOP__ && window.__EVXL_DESKTOP__.direct) push('/api');
    push(state.cfg.proxyUrl);
    push(PUBLIC_PROXY);
    if (state.api.mode === 'proxy' && state.api.base && state.api.base !== PUBLIC_PROXY) push(state.api.base);
    if (!location.protocol.startsWith('http') || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) push('http://localhost:8787/api');

    let lastErr = null;
    for (const base of bases) {
      try {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 6000);
        const res = await fetch(base + '/player-search?q=' + encodeURIComponent(q) + '&limit=10', { signal: ctl.signal, headers: { accept: 'application/json' } });
        clearTimeout(timer);
        if (res.status === 404) { lastErr = new Error('代理还没开通昵称查找'); continue; }
        if (!res.ok) { lastErr = new Error('HTTP ' + res.status); continue; }
        const j = await res.json();
        const rows = (j && (j.data || j.players || j)) || [];
        return Array.isArray(rows) ? rows.filter((x) => x && /^\d{17}$/.test(String(x.steamId || x.steamid || ''))) : [];
      } catch (e) { lastErr = e; }
    }
    throw lastErr || new Error('昵称查询未连通');
  }

  /* 昵称搜到人之后先让人自己挑：头像 + 名字 + SteamID64 + 资料页跳转。
     返回 SteamID64；用户关掉弹层就返回 ''，调用方按「取消」处理，不动任何状态。 */
  /* 弹层里点中的那个人的 steam 自定义链接，用来取真头像（17 位 ID 反查不到 vanity） */
  let lastPickVanity = '';
  /* resolvePlayerRef 本次解析到的 vanity，addAndOpen 读它写进账号 */
  let pendingVanity = '';

  function loadPickAvatar(box) {
    const id = box.getAttribute('data-ava');
    const vanity = box.getAttribute('data-vanity') || '';
    if (!vanity && !/^\d{17}$/.test(String(id || ''))) return;
    /* 两端统一走 avatarFor：桌面端直接给本地反代地址，网页端先解析再取图 */
    avatarFor(id, vanity).then((src) => {
      if (!src) return;
      const img = document.createElement('img');
      img.alt = '';
      img.style.display = 'none';
      img.onload = () => {
        /* 拿不到 Steam 时后端回 1×1 占位图，这里按失败处理，保留字母缩写 */
        if (img.naturalWidth <= 1) { img.remove(); return; }
        img.style.display = 'block';
        const ini = box.querySelector('span');
        if (ini) ini.style.opacity = '0';
      };
      img.onerror = () => img.remove();
      img.src = src;
      box.appendChild(img);
    });
  }

  function pickCandidate(raw, cands) {
    const sheet = $('pick');
    const list = $('pick-list');
    const rows = Array.isArray(cands) ? cands : [];
    if (!sheet || !list) return Promise.resolve(rows.length ? String(rows[0].steamId || rows[0].steamid || '') : '');

    list.innerHTML = rows.map((c, i) => {
      const id = String(c.steamId || c.steamid || '');
      const nm = c.displayName || c.webappUsername || c.steamAccountName || id;
      const sub = [
        c.webappUsername ? '@' + c.webappUsername : '',
        c.steamAccountName ? 'steam: ' + c.steamAccountName : '',
      ].filter(Boolean).join(' · ');
      const ini = acctInitials(nm, id);
      const vn = String(c.steamAccountName || '');
      return `<div class="pick-item" role="button" tabindex="0" data-i="${i}" data-id="${esc(id)}" data-vanity="${esc(vn)}">
        <span class="pick-ava" data-ava="${esc(id)}" data-vanity="${esc(vn)}"><span>${esc(ini)}</span></span>
        <span class="pick-meta"><b>${esc(nm)}</b>${sub ? `<i>${esc(sub)}</i>` : ''}<em>${esc(id)}</em></span>
        <span class="pick-act">
          <a class="pick-go pick-link" href="https://steamcommunity.com/profiles/${esc(id)}" target="_blank" rel="noopener">资料 ↗</a>
          <span class="pick-go">用这个 ›</span>
        </span>
      </div>`;
    }).join('') || '<p class="pick-empty">未找到玩家</p>';

    const lead = $('pick-lead');
    if (lead) {
      lead.textContent = rows.length
        ? `「${raw}」在 evxl 中匹配到 ${rows.length} 个候选，点击一行选定；可先通过右侧「资料 ↗」核对身份。`
        : `「${raw}」未匹配到玩家，请更换名称或填写 17 位 SteamID64。`;
    }

    sheet.hidden = false;
    list.querySelectorAll('.pick-ava').forEach(loadPickAvatar);

    return new Promise((resolve) => {
      let done = false;
      const settle = (v, vanity) => {
        if (done) return;
        done = true;
        lastPickVanity = String(vanity || '');
        sheet.hidden = true;
        list.innerHTML = '';
        document.removeEventListener('keydown', onKey, true);
        resolve(v);
      };
      const onKey = (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); settle(''); } };
      document.addEventListener('keydown', onKey, true);
      $('pick-mask').addEventListener('click', () => settle(''), { once: true });
      $('pick-x').addEventListener('click', () => settle(''), { once: true });
      list.addEventListener('click', (ev) => {
        /* 点「资料 ↗」只开资料页，不选中 */
        if (ev.target.closest('.pick-link')) return;
        const row = ev.target.closest('.pick-item');
        if (!row) return;
        settle(row.getAttribute('data-id') || '', row.getAttribute('data-vanity') || '');
      });
      list.addEventListener('keydown', (ev) => {
        const row = ev.target.closest('.pick-item');
        if (!row) return;
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          settle(row.getAttribute('data-id') || '', row.getAttribute('data-vanity') || '');
        }
      });
    });
  }

  /** 统一入口：填什么都不用管，返回 SteamID64；失败抛错（带人话） */
  async function resolvePlayerRef(raw) {
    const r = parsePlayerRefEx(raw);
    if (!r) throw new Error('无法识别此输入 —— 请填写 17 位 SteamID64、昵称，或粘贴完整的 Steam / evxl 个人资料链接。');
    pendingVanity = '';
    if (r.id) return r.id;

    // 先按昵称在 evxl 库里搜：这个号打过榜、名字对得上就能一步定位
    let hits = [];
    try { hits = await playerSearch(r.vanity); } catch (e) { hits = []; }
    if (hits.length) {
      const norm = (x) => String(x || '').trim().toLowerCase();
      /* 完全同名的排前面，剩下的按接口顺序，最终仍由用户在弹层里点选 */
      const ordered = hits.slice().sort((a, b) => {
        const rank = (h) => (norm(h.displayName) === norm(r.vanity) || norm(h.webappUsername) === norm(r.vanity) || norm(h.steamAccountName) === norm(r.vanity)) ? 0 : 1;
        return rank(a) - rank(b);
      });
      const id = await pickCandidate(r.vanity, ordered);
      if (!id) return '';
      const hit = ordered.find((h) => String(h.steamId || h.steamid) === id) || ordered[0];
      pendingVanity = String((hit && hit.steamAccountName) || lastPickVanity || '');
      const nm = hit.displayName || hit.webappUsername || r.vanity;
      toast('已选中 ' + nm + ' · ' + id, '');
      return id;
    }
    // 兜底：当成 Steam 自定义链接去查（有人 nickname 就是自己的 vanity）
    const resolved = await resolveVanity(r.vanity);
    const picked = await pickCandidate(r.vanity, [{ steamId: resolved, displayName: r.vanity }]);
    pendingVanity = picked ? r.vanity : '';
    return picked || '';
  }

  function loadAccounts() {
    // 没有 fallback：第一次打开就是空列表 → 引导页。站长的号只在「关于」里手动加。
    try {
      const raw = localStorage.getItem(ACCOUNTS_KEY);
      if (!raw) return [];
      const list = JSON.parse(raw);
      if (!Array.isArray(list) || !list.length) return [];
      return list.filter((a) => a && /^\d{5,20}$/.test(String(a.playerId)))
        .map((a) => ({ playerId: String(a.playerId), name: String(a.name || ''), game: a.game || 'kovaaks', vanity: String(a.vanity || '') }));
    } catch (e) { return []; }
  }
  function saveAccounts() { try { localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(state.accounts)); } catch (e) {} }

  /* 玩家对比：记住上次选的 1 名对比玩家（独立 key，不动其它本地存储） */
  function loadComparePlayer() {
    try {
      const raw = localStorage.getItem(CMP_KEY);
      if (!raw) return null;
      const o = JSON.parse(raw);
      const p = o && o.player ? o.player : o;
      if (!p || !/^\d{5,20}$/.test(String(p.playerId || ''))) return null;
      return {
        playerId: String(p.playerId),
        name: String(p.name || p.playerId),
        source: String(p.source || 'manual'),
        rank: (p.rank == null || !Number.isFinite(Number(p.rank))) ? null : Number(p.rank)
      };
    } catch (e) { return null; }
  }
  function saveComparePlayer() {
    try {
      if (state.compare && state.compare.player) localStorage.setItem(CMP_KEY, JSON.stringify({ v: 1, player: state.compare.player }));
      else localStorage.removeItem(CMP_KEY);
    } catch (e) {}
  }

  /* 老账号存的时候没有 vanity：拿名字在 evxl 库里反查一次，命中就写回去，头像才有真图。
     只查没 vanity 的前 5 个，失败静默 —— 头像不是主功能，绝不能挡住启动。 */
  async function backfillVanity() {
    const todo = (state.accounts || []).filter((a) => !a.vanity && a.name).slice(0, 5);
    let changed = false;
    for (const a of todo) {
      try {
        const hits = await playerSearch(a.name);
        const hit = (hits || []).find((h) => String(h.steamId || h.steamid) === String(a.playerId));
        if (hit && hit.steamAccountName) { a.vanity = String(hit.steamAccountName); changed = true; }
      } catch (e) {}
    }
    if (changed) { saveAccounts(); renderAccountMenu(); renderAccountsPanel(); }
  }
  /** 静态快照里已经预置的账号（GitHub Pages 下只有这些能离线看） */
  function snapshotAccounts() {
    const snap = window.EVXL_SNAPSHOT;
    return snap && Array.isArray(snap.accounts) ? snap.accounts : [];
  }

  /* 目标档位：{ key: { bench, diff, diffId, cat, sub, tier } } */
  function loadGoals() {
    try { const raw = localStorage.getItem(GOALS_KEY); const o = raw ? JSON.parse(raw) : {}; return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; }
  }
  function saveGoals() { try { localStorage.setItem(GOALS_KEY, JSON.stringify(state.goals)); } catch (e) {} }
  function goalsForPlayer() {
    const pid = state.cfg.playerId;
    const out = {};
    for (const k of Object.keys(state.goals)) {
      const g = state.goals[k];
      if (!g) continue;
      if (!g.playerId || g.playerId === pid) out[k] = g;
    }
    return out;
  }

  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

  function toast(msg, kind) {
    const wrap = $('toasts');
    const t = el('div', 'toast' + (kind ? ' is-' + kind : ''), esc(msg));
    wrap.appendChild(t);
    setTimeout(() => { t.style.transition = 'opacity .3s ease, transform .3s ease'; t.style.opacity = '0'; t.style.transform = 'translateY(8px)'; setTimeout(() => t.remove(), 320); }, kind === 'err' ? 6500 : 3200);
  }

  /** 复制文本到剪贴板。
      优先用 async Clipboard API；非安全上下文（http / file://）下它不可用，
      回退到隐藏 textarea + execCommand('copy')。 */
  async function copyText(text) {
    if (!text) return false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) { /* 落到下面的兜底 */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }

  /* ------------------------------------------------------------------ 右键菜单
     一套壳，三种上下文：排行榜行（/ 实时结果行）、成绩明细行、场景榜展开里的玩家行。
     桌面版是 WebView，右键本来什么都不弹；网页版弹的是浏览器默认菜单，
     在表格上一堆「查看源代码 / 检查」都是废项。这里把「这一行能干什么」摆成菜单。
     输入框、可选中文本处一律放行默认菜单 —— 那些地方用户要的是粘贴和复制。 */

  let ctxEl = null;

  /* 右键菜单的「结构表」：设置页拿它画顺序编辑器，openCtx 拿它把实际菜单重排。
     只列可调整的块；块内的 fixed 项（例如「目标轮数」小标题）永远留在块首，不参与排序。 */
  const CTX_MENUS = {
    plan: {
      name: '今日清单', desc: '训练页 · 清单行',
      blocks: [
        { id: 'status', name: '状态', items: [{ id: 'done', label: '标记 / 取消今日完成' }] },
        { id: 'roundTarget', name: '目标轮数', items: [
          { id: 'r1', label: '1 轮' }, { id: 'r3', label: '3 轮' }, { id: 'r5', label: '5 轮' },
          { id: 'r10', label: '10 轮' }, { id: 'custom', label: '自定义轮数…' }
        ] },
        { id: 'roundNow', name: '本轮计数', items: [
          { id: 'bump', label: '+1 轮（手动记一次）' }, { id: 'reset', label: '重置本轮计数' }
        ] },
        { id: 'plan', name: '清单', items: [
          { id: 'remove', label: '从今日清单移除' }, { id: 'add', label: '添加项目…' },
          { id: 'regen', label: '重新生成清单' }
        ] },
        { id: 'copy', name: '复制与打开', items: [
          { id: 'copyName', label: '复制场景名' }, { id: 'copyLink', label: '复制场景链接' },
          { id: 'open', label: "在 KovaaK's 打开" }
        ] }
      ]
    },
    scene: {
      name: '场景名', desc: '训练页 · 场景名',
      blocks: [
        { id: 'status', name: '完成与清单', items: [{ id: 'status', label: '完成 / 清单标记' }] },
        { id: 'copy', name: '复制', items: [
          { id: 'copyName', label: '复制场景名' }, { id: 'copyLink', label: '复制场景链接' }
        ] },
        { id: 'open', name: '打开', items: [
          { id: 'bili', label: '在 B 站搜索此场景' }, { id: 'open', label: "在 KovaaK's 打开" }
        ] }
      ]
    },
    player: {
      name: '玩家行', desc: '排行榜 · 玩家行',
      blocks: [
        { id: 'watch', name: '关注', items: [{ id: 'follow', label: '关注 / 取消关注' }] },
        { id: 'who', name: '账号', items: [{ id: 'who', label: '切换 / 加入账号' }] },
        { id: 'copy', name: '复制与打开', items: [
          { id: 'copyId', label: '复制 SteamID64' }, { id: 'copyName', label: '复制名字' },
          { id: 'copyProfile', label: '复制主页链接' }, { id: 'openProfile', label: '打开 Steam 主页' }
        ] },
        { id: 'manage', name: '账号列表', items: [{ id: 'remove', label: '从账号列表移除' }] }
      ]
    },
    planItem: {
      name: '训练建议', desc: '训练页 · 建议行',
      blocks: [
        { id: 'manage', name: '清单', items: [{ id: 'pick', label: '加入 / 移出训练清单' }] },
        { id: 'copy', name: '复制与打开', items: [
          { id: 'copyName', label: '复制场景名' }, { id: 'copyLink', label: '复制场景链接' },
          { id: 'open', label: "在 KovaaK's 打开" }
        ] }
      ]
    },
    results: {
      name: '成绩明细', desc: '成绩页 · 场景行',
      blocks: [
        { id: 'expand', name: '场景榜', items: [{ id: 'expand', label: '展开 / 收起场景榜' }] },
        { id: 'copy', name: '复制与打开', items: [
          { id: 'copyName', label: '复制场景名' }, { id: 'copyLink', label: '复制场景链接' },
          { id: 'open', label: "在 KovaaK's 打开" }
        ] },
        { id: 'plan', name: '训练清单', items: [{ id: 'addPlan', label: '加入训练清单' }] }
      ]
    },
    niche: {
      name: '场景胶囊', desc: '总览 · NICHE 场景',
      blocks: [
        { id: 'acts', name: '动作', items: [
          { id: 'addPlan', label: '加入今日训练清单' }, { id: 'gotoTrain', label: '在训练页查看' },
          { id: 'copyName', label: '复制场景名' }, { id: 'open', label: "在 KovaaK's 打开" }
        ] }
      ]
    },
    planMode: {
      name: '轮数口径', desc: '训练页 · 归零方式',
      blocks: [
        { id: 'acts', name: '选项', items: [
          { id: 'daily', label: '每日 0 点归零' }, { id: 'manual', label: '不自动归零' }
        ] }
      ]
    }
  };

  function ctxSpecOf(menu) { return CTX_MENUS[menu] || null; }
  function ctxOrderOf(menu) {
    const all = state.cfg && state.cfg.ctxOrder;
    const one = all && all[menu];
    return one && typeof one === 'object' && !Array.isArray(one) ? one : {};
  }
  function ctxBlockOrder(menu) {
    const spec = ctxSpecOf(menu);
    if (!spec) return [];
    const saved = Array.isArray(ctxOrderOf(menu).blocks) ? ctxOrderOf(menu).blocks : [];
    const valid = [];
    saved.forEach((id) => {
      if (spec.blocks.some((b) => b.id === id) && !valid.includes(id)) valid.push(id);
    });
    spec.blocks.forEach((b) => { if (!valid.includes(b.id)) valid.push(b.id); });
    return valid;
  }
  function ctxItemOrder(menu, blockId) {
    const spec = ctxSpecOf(menu);
    const block = spec && spec.blocks.find((b) => b.id === blockId);
    if (!block) return [];
    const map = ctxOrderOf(menu).items;
    const saved = map && Array.isArray(map[blockId]) ? map[blockId] : [];
    const valid = [];
    saved.forEach((id) => {
      if (block.items.some((it) => it.id === id) && !valid.includes(id)) valid.push(id);
    });
    block.items.forEach((it) => { if (!valid.includes(it.id)) valid.push(it.id); });
    return valid;
  }
  function ctxIsCustom(menu) {
    const o = ctxOrderOf(menu);
    if (Array.isArray(o.blocks) && o.blocks.length) return true;
    return !!(o.items && Object.keys(o.items).some((k) => Array.isArray(o.items[k]) && o.items[k].length));
  }
  function saveCtxOrder(menu, mutate) {
    const all = state.cfg.ctxOrder && typeof state.cfg.ctxOrder === 'object' ? state.cfg.ctxOrder : {};
    const one = all[menu] && typeof all[menu] === 'object' ? all[menu] : {};
    mutate(one);
    all[menu] = one;
    state.cfg.ctxOrder = all;
    saveCfg();
  }
  function resetCtxOrder(menu) {
    if (!state.cfg.ctxOrder || !state.cfg.ctxOrder[menu]) return false;
    delete state.cfg.ctxOrder[menu];
    saveCfg();
    return true;
  }
  function moveCtxBlock(menu, blockId, dir) {
    const order = ctxBlockOrder(menu);
    const i = order.indexOf(blockId);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= order.length) return false;
    [order[i], order[j]] = [order[j], order[i]];
    saveCtxOrder(menu, (one) => { one.blocks = order; });
    return true;
  }
  function moveCtxItem(menu, blockId, itemId, dir) {
    const order = ctxItemOrder(menu, blockId);
    const i = order.indexOf(itemId);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= order.length) return false;
    [order[i], order[j]] = [order[j], order[i]];
    saveCtxOrder(menu, (one) => {
      const items = one.items && typeof one.items === 'object' && !Array.isArray(one.items) ? one.items : {};
      one.items = Object.assign(items, { [blockId]: order });
    });
    return true;
  }
  /** 把实际拿到的块按保存的顺序排好，块之间自动补分隔线。
      块内 fixed 项始终在块首；未在结构表里的块按传入顺序补在末尾。 */
  function layoutCtx(menu, blocks) {
    const spec = ctxSpecOf(menu);
    const list = Array.isArray(blocks) ? blocks : [];
    if (!spec) {
      return list.reduce((out, b, i) => out.concat((i ? [{ sep: true }] : []), b.items || []), []);
    }
    const byId = new Map(list.map((b) => [b.id, b]));
    const order = ctxBlockOrder(menu);
    const out = [];
    order.forEach((id) => {
      const b = byId.get(id);
      if (!b || !Array.isArray(b.items) || !b.items.length) return;
      const rank = new Map(ctxItemOrder(menu, id).map((x, i) => [x, i]));
      const fixed = b.items.filter((it) => it.fixed);
      const movable = b.items.filter((it) => !it.fixed);
      movable.sort((a, c) => {
        const ra = rank.has(a.id) ? rank.get(a.id) : 9999;
        const rc = rank.has(c.id) ? rank.get(c.id) : 9999;
        return ra - rc;
      });
      if (out.length) out.push({ sep: true });
      fixed.forEach((it) => out.push(it));
      movable.forEach((it) => out.push(it));
    });
    list.forEach((b) => {
      if (!b || !b.items || !b.items.length || order.includes(b.id)) return;
      if (out.length) out.push({ sep: true });
      b.items.forEach((it) => out.push(it));
    });
    return out;
  }

  function closeCtx() {
    if (!ctxEl) return;
    ctxEl.remove();
    ctxEl = null;
  }

  function openCtx(x, y, menu, blocks, title) {
    const items = Array.isArray(menu) ? menu : layoutCtx(menu, blocks);
    const ttl = Array.isArray(menu) ? blocks : title;
    if (!items.length) return;
    closeCtx();
    const box = el('div', 'ctx');
    box.setAttribute('role', 'menu');
    if (ttl) box.insertAdjacentHTML('beforeend', `<div class="ctx-t">${esc(ttl)}</div>`);
    box.insertAdjacentHTML('beforeend', items.map((it, i) => {
      if (it.sep) return '<div class="ctx-sep" role="separator"></div>';
      const cls = 'ctx-i' + (it.danger ? ' is-danger' : '') + (it.checked ? ' is-checked' : '');
      const attr = `class="${cls}" role="menuitem" data-i="${i}"${it.disabled ? ' disabled' : ''}`;
      const inner = `<span>${it.checked ? '✓ ' : ''}${esc(it.label)}</span>${it.hint ? `<i>${esc(it.hint)}</i>` : ''}`;
      return it.href
        ? `<a ${attr} href="${esc(it.href)}" target="_blank" rel="noopener">${inner}</a>`
        : `<button ${attr} type="button">${inner}</button>`;
    }).join(''));
    document.body.appendChild(box);

    // 先量再放：贴到右/下边时翻到反方向，别让菜单被裁掉
    const r = box.getBoundingClientRect();
    const left = Math.max(8, Math.min(x, window.innerWidth - r.width - 8));
    const top = y + r.height > window.innerHeight - 8 ? Math.max(8, y - r.height) : y;
    box.style.left = left + 'px';
    box.style.top = top + 'px';

    box.addEventListener('click', (ev) => {
      const b = ev.target.closest('.ctx-i');
      if (!b || b.hasAttribute('disabled')) return;
      const it = items[Number(b.dataset.i)];
      closeCtx();
      if (it && it.run) it.run();
    });

    ctxEl = box;
    /* 不抢焦点：抢了第一项会一直高亮，看着像"已经选中了"。
       键盘用户按第一下方向键时再落到首/末项。 */
  }

  /* 菜单里的键盘：上下走、Esc 关。Enter 由 button 自己认。 */
  document.addEventListener('keydown', (e) => {
    if (!ctxEl) return;
    if (e.key === 'Escape') { e.preventDefault(); closeCtx(); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const list = [...ctxEl.querySelectorAll('.ctx-i:not([disabled])')];
    if (!list.length) return;
    e.preventDefault();
    const i = list.indexOf(document.activeElement);
    let n;
    if (i < 0) n = e.key === 'ArrowDown' ? 0 : list.length - 1;
    else n = e.key === 'ArrowDown' ? (i + 1) % list.length : (i <= 0 ? list.length - 1 : i - 1);
    list[n].focus();
  });
  document.addEventListener('pointerdown', (e) => {
    if (ctxEl && !e.target.closest('.ctx')) closeCtx();
  }, true);
  window.addEventListener('resize', closeCtx);
  window.addEventListener('scroll', closeCtx, true);

  const steamUrl = (id) => 'https://steamcommunity.com/profiles/' + id;

  function copyToast(text, what) {
    copyText(text).then((ok) => toast(ok ? '已复制' + (what || '') : '复制失败，请手动复制', ok ? '' : 'err'));
  }

  /* 「这个人」能用的一组动作，排行榜行和场景榜里的玩家行共用。
     返回的是「块」结构：设置页按块调顺序，块之间自动补分隔线。 */
  function playerCtxBlocks(id, nm) {
    const acc = (state.accounts || []).find((a) => String(a.playerId) === String(id));
    const isMe = String(id) === String(state.cfg.playerId);
    let who;
    if (isMe) who = { id: 'who', label: '这就是当前账号', disabled: true, hint: '在看的' };
    else if (acc) who = { id: 'who', label: '切换到此账号', hint: nm || '', run: () => switchAccount(id) };
    else who = {
      id: 'who', label: '加入账号列表并切换', hint: '',
      run: () => addAndOpen(id, nm).then(() => toast('已加入 · ' + (nm || id), 'ok')).catch((err) => toast((err && err.message) || '无法添加此账号', 'err'))
    };
    const followed = isFollowed(id);
    const copy = [
      { id: 'copyId', label: '复制 SteamID64', run: () => copyToast(id, ' ID') },
      ...(nm ? [{ id: 'copyName', label: '复制名字', run: () => copyToast(nm, '名字') }] : []),
      { id: 'copyProfile', label: '复制主页链接', run: () => copyToast(steamUrl(id), '主页链接') },
      { id: 'openProfile', label: '打开 Steam 主页', href: steamUrl(id) }
    ];
    const out = [
      { id: 'watch', items: [{ id: 'follow', label: followed ? '取消关注' : '关注玩家', hint: followed ? '已关注' : '', run: () => toggleFollow(id, nm) }] },
      { id: 'who', items: [who] },
      { id: 'copy', items: copy }
    ];
    if (acc && !isMe) {
      out.push({
        id: 'manage',
        items: [{
          id: 'remove', label: '从账号列表移除', danger: true,
          run: () => {
            const gone = state.accounts.find((a) => a.playerId === id);
            state.accounts = state.accounts.filter((a) => a.playerId !== id);
            saveAccounts();
            toast('已移除 ' + ((gone && gone.name) || id), '');
            if (!state.accounts.length) { resetToWelcome(); return; }
            if (String(state.cfg.playerId) === String(id)) switchAccount(state.accounts[0].playerId);
            else syncDebugPanel();
          }
        }]
      });
    }
    return out;
  }

  document.addEventListener('contextmenu', (e) => {
    const t = e.target;
    if (!t || !t.closest) return;
    /* 输入框 / 可编辑区：留给系统菜单，粘贴要用 */
    if (t.closest('input, textarea, [contenteditable="true"]')) return;
    if (window.getSelection && String(window.getSelection()) ) return;   // 划了字想复制，别抢

    /* Marathon 视图：新 DOM 没有旧站的 data-act 标记，按行类型映射到同一套站内菜单 */
    const mvRoot = t.closest('.mv-root');
    if (mvRoot) {
      const sceneBlocks = (nm) => ([
        { id: 'copy', items: [
          { id: 'copyName', label: '复制场景名', run: () => copyToast(nm, '场景名') },
          { id: 'copyLink', label: '复制场景链接', run: () => copyToast(B.scenarioUrl(nm), '链接') }
        ] },
        { id: 'open', items: [
          { id: 'bili', label: '在 B 站搜索此场景', href: biliSearchUrl(nm) },
          { id: 'open', label: '在 KovaaK\'s 打开', href: B.scenarioUrl(nm) }
        ] }
      ]);
      const topRow = t.closest('.p0-toprow');
      const playerHit = t.closest('.p0-lrow') || (topRow && t.closest('.p0-player') ? topRow : null);
      if (playerHit && playerHit.dataset.mvPlayer) {
        e.preventDefault();
        const nm = playerHit.dataset.mvName || '';
        openCtx(e.clientX, e.clientY, 'player', playerCtxBlocks(playerHit.dataset.mvPlayer, nm), nm);
        return;
      }
      let nm = '';
      const scRow = t.closest('.p0-scrow');
      const bmRow = t.closest('.bm-srow:not(.is-head)');
      const nearRow = t.closest('.bm-near-row');
      const trainRow = t.closest('.train-row');
      if (scRow) nm = scRow.querySelector('.p0-scname b')?.getAttribute('title') || scRow.querySelector('.p0-scname b')?.textContent || '';
      else if (topRow) nm = topRow.querySelector('.p0-scname b')?.getAttribute('title') || topRow.querySelector('.p0-scname b')?.textContent || '';
      else if (bmRow) nm = bmRow.querySelector('.bm-snm')?.getAttribute('title') || bmRow.querySelector('.bm-snm')?.textContent || '';
      else if (nearRow) nm = nearRow.querySelector('.bm-near-main b')?.getAttribute('title') || nearRow.querySelector('.bm-near-main b')?.textContent || '';
      else if (trainRow) nm = (trainRow.querySelector('.tr-main b')?.firstChild?.textContent || '').trim();
      nm = String(nm || '').replace(/\s+/g, ' ').trim();
      if (nm) {
        if ((state.cfg.press || 'both') === 'press') return;
        e.preventDefault();
        openCtx(e.clientX, e.clientY, 'scene', sceneBlocks(nm), nm);
        return;
      }
      const planRow = t.closest('.plan-row[data-mv-plan-row]');
      if (planRow) {
        e.preventDefault();
        const mainNm = (planRow.querySelector('.plan-main b .plan-sc-name')?.textContent || planRow.querySelector('.plan-main b')?.firstChild?.textContent || '').replace(/^\s*\d+\s*[·.]\s*/, '').trim();
        const done = planRow.classList.contains('is-done');
        const rd = planRoundsOf(mainNm);
        openCtx(e.clientX, e.clientY, 'plan', [
          { id: 'status', items: [{ id: 'done', label: done ? '取消「已完成」标记' : '标记今日已完成', run: () => planRow.click() }] },
          { id: 'roundTarget', items: [
            { id: 'roundsLabel', label: '目标轮数', hint: rd.target + ' 轮', disabled: true, fixed: true },
            { id: 'r1', label: '1 轮', checked: rd.target === 1, run: () => setPlanRounds(mainNm, 1) },
            { id: 'r3', label: '3 轮', checked: rd.target === 3, run: () => setPlanRounds(mainNm, 3) },
            { id: 'r5', label: '5 轮', checked: rd.target === 5, run: () => setPlanRounds(mainNm, 5) },
            { id: 'r10', label: '10 轮', checked: rd.target === 10, run: () => setPlanRounds(mainNm, 10) },
            { id: 'custom', label: '自定义轮数…', run: () => promptPlanRounds(mainNm) }
          ] },
          { id: 'roundNow', items: [
            { id: 'bump', label: '+1 轮（手动记一次）', hint: rd.done + '/' + rd.target, run: () => bumpPlanRound(mainNm) },
            { id: 'reset', label: '重置本轮计数', danger: true, run: () => resetPlanRound(mainNm) }
          ] },
          { id: 'plan', items: [
            { id: 'remove', label: '从今日清单移除', danger: true, run: () => removeFromDailyPlan(mainNm) },
            { id: 'add', label: '添加项目…', run: () => openPlanPicker() },
            { id: 'regen', label: '重新生成清单', hint: '按当前短板重挑', run: () => {
              const d = planDay();
              d.locked = false;
              d.list = [];
              d.rounds = {};
              savePlanMeta();
              renderTrain();
              toast('已按当前短板重新生成今天这份清单', 'ok');
            } }
          ] },
          { id: 'copy', items: [
            { id: 'copyName', label: '复制场景名', run: () => copyToast(mainNm, '场景名') },
            { id: 'copyLink', label: '复制场景链接', run: () => copyToast(B.scenarioUrl(mainNm), '链接') },
            { id: 'open', label: '在 KovaaK\'s 打开', href: B.scenarioUrl(mainNm) }
          ] }
        ], mainNm);
        return;
      }
      const ptRow = t.closest('.plan-trow:not(.is-head)');
      if (ptRow) {
        e.preventDefault();
        const name = ptRow.querySelector('.pt-name b')?.getAttribute('title') || ptRow.querySelector('.pt-name b')?.textContent || '';
        const picked = ptRow.classList.contains('is-picked');
        openCtx(e.clientX, e.clientY, 'planItem', [
          { id: 'manage', items: [{
            id: 'pick', label: picked ? '从训练清单移除' : '加入训练清单', danger: picked,
            run: () => { const chk = ptRow.querySelector('.plan-chk'); if (chk) chk.click(); toast(picked ? '已移出训练清单 · ' + name : '已加入训练清单 · ' + name, ''); }
          }] },
          { id: 'copy', items: [
            { id: 'copyName', label: '复制场景名', run: () => copyToast(name, '场景名') },
            { id: 'copyLink', label: '复制场景链接', run: () => copyToast(B.scenarioUrl(name), '链接') },
            { id: 'open', label: '在 KovaaK\'s 打开', href: B.scenarioUrl(name) }
          ] }
        ], name);
        return;
      }
    }

    const scenePlayer = t.closest('.rlb-i');
    if (scenePlayer && scenePlayer.dataset.id) {
      e.preventDefault();
      openCtx(e.clientX, e.clientY, 'player', playerCtxBlocks(scenePlayer.dataset.id, scenePlayer.dataset.name || ''), scenePlayer.dataset.name || '');
      return;
    }

    /* 场景名：右键给「复制 + 去 B 站搜」。
       设成「只要单击/长按」时这里不拦，交回系统菜单 —— 有人习惯用系统的「复制链接/搜索」。
       名字落在训练页的行里时，顺手把那一行自己的动作放到最上面，别让人为了勾清单去点空白处。 */
    const sceneName = t.closest('[data-act="copy"][data-copy]');
    if (sceneName && !t.closest('.sid-btn')) {
      /* 选「只单击长按」就是想让右键回到系统菜单：连行菜单也不弹，否则等于没关 */
      if ((state.cfg.press || 'both') === 'press') return;
      e.preventDefault();
      const nm = sceneName.dataset.copy || '';
      const status = [];
      const doneBtn = t.closest('#scr-train [data-act="plan-done"]');
      const pItem = t.closest('#scr-train .plan-item');
      if (doneBtn) {
        const done = doneBtn.classList.contains('is-done');
        status.push({ id: 'status', label: done ? '取消「已完成」标记' : '标记今日已完成', run: () => doneBtn.click() });
      } else if (pItem) {
        const inPlan = pItem.classList.contains('is-picked');
        status.push({
          id: 'status',
          label: inPlan ? '从训练清单移除' : '加入训练清单',
          danger: inPlan,
          run: () => {
            const b2 = pItem.querySelector('[data-act="pick"]');
            if (b2) b2.click();
            toast(inPlan ? '已移出训练清单 · ' + nm : '已加入训练清单 · ' + nm, '');
          }
        });
      }
      const blocks = [];
      if (status.length) blocks.push({ id: 'status', items: status });
      blocks.push({ id: 'copy', items: [
        { id: 'copyName', label: '复制场景名', run: () => copyToast(nm, '场景名') },
        { id: 'copyLink', label: '复制场景链接', run: () => copyToast(B.scenarioUrl(nm), '链接') }
      ] });
      blocks.push({ id: 'open', items: [
        { id: 'bili', label: '在 B 站搜索此场景', href: biliSearchUrl(nm) },
        { id: 'open', label: '在 KovaaK\'s 打开', href: B.scenarioUrl(nm) }
      ] });
      openCtx(e.clientX, e.clientY, 'scene', blocks, nm);
      return;
    }

    const lbRow = t.closest('.lb-row, .rk-row');
    if (lbRow && lbRow.dataset.id) {
      e.preventDefault();
      openCtx(e.clientX, e.clientY, 'player', playerCtxBlocks(lbRow.dataset.id, lbRow.dataset.name || ''), lbRow.dataset.name || '');
      return;
    }

    /* 今日训练清单的行：勾选 / 改轮数 / 增删都在这里 */
    const doneRow = t.closest('#scr-train [data-act="plan-done"]');
    if (doneRow && doneRow.dataset.name) {
      e.preventDefault();
      const nm = doneRow.dataset.name;
      const done = doneRow.classList.contains('is-done');
      const rd = planRoundsOf(nm);
      const blocks = [
        { id: 'status', items: [
          { id: 'done', label: done ? '取消「已完成」标记' : '标记今日已完成', run: () => doneRow.click() }
        ] },
        { id: 'roundTarget', items: [
          { id: 'roundsLabel', label: '目标轮数', hint: rd.target + ' 轮', disabled: true, fixed: true },
          { id: 'r1', label: '1 轮', checked: rd.target === 1, run: () => setPlanRounds(nm, 1) },
          { id: 'r3', label: '3 轮', checked: rd.target === 3, run: () => setPlanRounds(nm, 3) },
          { id: 'r5', label: '5 轮', checked: rd.target === 5, run: () => setPlanRounds(nm, 5) },
          { id: 'r10', label: '10 轮', checked: rd.target === 10, run: () => setPlanRounds(nm, 10) },
          { id: 'custom', label: '自定义轮数…', run: () => promptPlanRounds(nm) }
        ] },
        { id: 'roundNow', items: [
          { id: 'bump', label: '+1 轮（手动记一次）', hint: rd.done + '/' + rd.target, run: () => bumpPlanRound(nm) },
          { id: 'reset', label: '重置本轮计数', danger: true, run: () => resetPlanRound(nm) }
        ] },
        { id: 'plan', items: [
          { id: 'remove', label: '从今日清单移除', danger: true, run: () => removeFromDailyPlan(nm) },
          { id: 'add', label: '添加项目…', run: () => openPlanPicker() },
          {
            id: 'regen',
            label: '重新生成清单',
            hint: '按当前短板重挑',
            run: () => {
              const d = planDay();
              d.locked = false;
              d.list = [];
              d.rounds = {};
              savePlanMeta();
              renderTrain();
              toast('已按当前短板重新生成今天这份清单', 'ok');
            }
          }
        ] },
        { id: 'copy', items: [
          { id: 'copyName', label: '复制场景名', run: () => copyToast(nm, '场景名') },
          { id: 'copyLink', label: '复制场景链接', run: () => copyToast(B.scenarioUrl(nm), '链接') },
          { id: 'open', label: '在 KovaaK\'s 打开', href: B.scenarioUrl(nm) }
        ] }
      ];
      openCtx(e.clientX, e.clientY, 'plan', blocks, nm);
      return;
    }

    /* 提升计划里的行：这里没有榜单，能做的就三件 —— 移出清单、复制、去 KovaaK's */
    const planRow = t.closest('#scr-train .plan-item');
    if (planRow && planRow.dataset.name) {
      e.preventDefault();
      const name = planRow.dataset.name;
      const inPlan = planRow.classList.contains('is-picked');
      const blocks = [
        { id: 'manage', items: [
          {
            id: 'pick',
            label: inPlan ? '从训练清单移除' : '加入训练清单',
            danger: inPlan,
            run: () => {
              const btn = planRow.querySelector('[data-act="pick"]');
              if (btn) btn.click();
              toast(inPlan ? '已移出训练清单 · ' + name : '已加入训练清单 · ' + name, '');
            }
          }
        ] },
        { id: 'copy', items: [
          { id: 'copyName', label: '复制场景名', run: () => copyToast(name, '场景名') },
          { id: 'copyLink', label: '复制场景链接', run: () => copyToast(B.scenarioUrl(name), '链接') },
          { id: 'open', label: '在 KovaaK\'s 打开', href: B.scenarioUrl(name) }
        ] }
      ];
      openCtx(e.clientX, e.clientY, 'planItem', blocks, name);
      return;
    }

    const resRow = t.closest('#scr-results tr.is-expandable');
    if (resRow && resRow.dataset.name) {
      e.preventDefault();
      const lid = resRow.dataset.lb || '';
      const name = resRow.dataset.name;
      const pos = Number(resRow.dataset.pos) || 0;
      const score = resRow.dataset.score === '' ? null : Number(resRow.dataset.score);
      const opened = state.ui.results.lbOpen && state.ui.results.lbOpen.lid === lid;
      const inPlanSrc = (state.upside || []).some((u) => u.leaderboardId === lid) || (state.unplayed || []).some((u) => u.leaderboardId === lid);
      const blocks = [
        { id: 'expand', items: [
          {
            id: 'expand',
            label: opened ? '收起场景榜' : '展开此场景的全球榜',
            run: () => {
              if (state.ui.results.lbOpen && state.ui.results.lbOpen.lid === lid) { closeResLb(); renderResults(); return; }
              state.ui.results.lbOpen = { lid, name, pos, score };
              renderResults();
            }
          }
        ] },
        { id: 'copy', items: [
          { id: 'copyName', label: '复制场景名', run: () => copyToast(name, '场景名') },
          { id: 'copyLink', label: '复制场景链接', run: () => copyToast(B.scenarioUrl(name), '链接') },
          { id: 'open', label: '在 KovaaK\'s 打开', href: B.scenarioUrl(name) }
        ] },
        { id: 'plan', items: [
          {
            id: 'addPlan',
            label: state.plan.indexOf(lid) >= 0 ? '已在训练清单' : '加入训练清单',
            disabled: !inPlanSrc || state.plan.indexOf(lid) >= 0,
            hint: !inPlanSrc ? '只收低于榜首的场景' : (state.plan.indexOf(lid) >= 0 ? '已加' : ''),
            run: () => {
              if (state.plan.indexOf(lid) >= 0) { toast('该场景已在训练清单中'); return; }
              state.plan.push(lid); savePlan(); renderPlanner();
              toast('已加入训练清单 · ' + name, 'ok');
            }
          }
        ] }
      ];
      openCtx(e.clientX, e.clientY, 'results', blocks, name);
    }
  });

  /* ------------------------------------------------------------------ 顶栏：滑动的页签指示片 */

  /* 身份条上的 STEAMID：单击复制，按住 550ms 开 Steam 资料页。
     和场景名的长按（复制 + 搜 B 站）是两套手势：这里不弹提示条，按住时只给一条高亮，
     松手那一下如果已经跳走了，就把紧随其后的 click 吞掉，别既开网页又弹「已复制」。 */
  function bindSidPress() {
    let holdT = 0, held = false, downEl = null, x0 = 0, y0 = 0;
    const stop = () => {
      if (holdT) { clearTimeout(holdT); holdT = 0; }
      if (downEl) { downEl.classList.remove('is-press'); downEl = null; }
    };
    document.addEventListener('pointerdown', (e) => {
      const t = e.target && e.target.closest ? e.target.closest('.sid-btn') : null;
      if (!t || (e.button != null && e.button > 0)) return;
      held = false; downEl = t; x0 = e.clientX; y0 = e.clientY;
      t.classList.add('is-press');
      holdT = setTimeout(() => {
        held = true; holdT = 0;
        if (downEl) downEl.classList.remove('is-press');
        const url = t.dataset.profile;
        if (url) window.open(url, '_blank', 'noopener');
      }, 550);
    });
    document.addEventListener('pointermove', (e) => {
      if (!downEl) return;
      if (Math.abs(e.clientX - x0) > 10 || Math.abs(e.clientY - y0) > 10) stop();
    });
    document.addEventListener('pointerup', stop);
    document.addEventListener('pointercancel', stop);
    document.addEventListener('click', (e) => {
      const t = e.target && e.target.closest ? e.target.closest('.sid-btn') : null;
      if (!t) return;
      if (held) { held = false; return; }               // 长按已经开了资料页，这次不算复制
      const id = t.dataset.copy || '';
      copyText(id).then((ok) => toast(ok ? '已复制 SteamID64' : '复制失败，请手动复制', ok ? '' : 'err'));
    });
  }

  /** 选中片滑到当前页签上。宽屏侧栏是竖排（量 offsetHeight/offsetTop），窄屏转回横条（量 offsetWidth/offsetLeft）。
      方向不写死，按实测 flex-direction 判断 —— CSS 断点一改这里自动跟着走。 */
  function syncNavGlide(wrap, active) {
    if (!wrap) return;
    if (!active) { wrap.style.setProperty('--mv-nav-o', '0'); return; }
    const x = active.offsetLeft, y = active.offsetTop, w = active.offsetWidth, h = active.offsetHeight;
    const apply = () => {
      wrap.style.setProperty('--mv-nav-x', Math.round(x) + 'px');
      wrap.style.setProperty('--mv-nav-y', Math.round(y) + 'px');
      wrap.style.setProperty('--mv-nav-w', Math.round(w) + 'px');
      wrap.style.setProperty('--mv-nav-h', Math.round(h) + 'px');
      wrap.style.setProperty('--mv-nav-o', '1');
    };
    if (!wrap.classList.contains('mv-nav-init')) {
      wrap.classList.add('mv-nav-init');
      apply();
      requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.add('mv-nav-anim')));
      return;
    }
    apply();
  }
  function syncTabInd() {
    const wrap = $('tabs');
    if (!wrap) return;
    /* v1.34.39 · 侧栏青色亮块（nav#tabs::before）位置：与 is-active 同帧计算，CSS transform 滑过去，
       按钮自身 background 恒透明，旧页签不再残留 120ms 青底。 */
    const activeTabBtn = wrap.querySelector('.tab.is-active');
    syncNavGlide(wrap, activeTabBtn);
    const ind = $('tab-ind');
    if (!ind) return;
    try { if (getComputedStyle(ind).display === 'none') return; } catch (e) {}
    const active = activeTabBtn;
    if (!active) { ind.style.opacity = '0'; return; }
    const vertical = getComputedStyle(wrap).flexDirection === 'column';
    wrap.setAttribute('aria-orientation', vertical ? 'vertical' : 'horizontal');
    if (vertical) {
      ind.style.width = Math.round(active.offsetWidth) + 'px';
      ind.style.height = Math.round(active.offsetHeight) + 'px';
      ind.style.transform = 'translate(' + Math.round(active.offsetLeft) + 'px,' + Math.round(active.offsetTop) + 'px)';
    } else {
      ind.style.height = '';                 // 交还给 CSS 的 calc(100% - 6px)
      ind.style.width = Math.round(active.offsetWidth) + 'px';
      ind.style.transform = 'translateX(' + Math.round(active.offsetLeft) + 'px)';
    }
    ind.style.opacity = '1';
    /* 页签条溢出时把激活项滚进视野正中，别让它半藏在渐隐里。
       只在确实溢出时滚，避免宽屏无谓抖动；reduced-motion 下不smooth。 */
    const overflow = vertical
      ? wrap.scrollHeight > wrap.clientHeight + 4
      : wrap.scrollWidth > wrap.clientWidth + 4;
    if (overflow) {
      const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      try {
        active.scrollIntoView({
          inline: vertical ? 'nearest' : 'center',
          block: vertical ? 'center' : 'nearest',
          behavior: smooth ? 'smooth' : 'auto'
        });
      } catch (e) {}
    }
  }

  /* ------------------------------------------------------------ 页签排序
     看板顺序是高频入口，默认按“先看结论 → 诊断 → 去练 → 回看结果”排：
     总览 → 能力 → 训练 → 成绩 → 趋势 → 排行。
     拖动用 Pointer Events，不引第三方库；横向窄屏也按实测 flex-direction 走。 */
  let navDragEndedAt = 0;

  function navTabId(b) {
    return b.dataset.tab || String(b.id || '').replace(/^tab-/, '');
  }

  /** 按 order 重排页签；未知 id 丢掉，缺的页签补到末尾。 */
  function applyNavOrder(order) {
    const wrap = $('tabs');
    if (!wrap) return;
    const tabs = Array.from(wrap.querySelectorAll('.tab'));
    const byId = new Map(tabs.map((b) => [navTabId(b), b]));
    const next = [];
    const seen = new Set();
    (Array.isArray(order) ? order : []).forEach((id) => {
      const key = String(id || '');
      const b = byId.get(key);
      if (b && !seen.has(key)) { next.push(b); seen.add(key); }
    });
    tabs.forEach((b) => {
      const id = navTabId(b);
      if (!seen.has(id)) { next.push(b); seen.add(id); }
    });
    next.forEach((b) => wrap.appendChild(b));
    state.cfg.navOrder = next.map(navTabId);
  }

  /* ======================= 启动首页 / 训练默认视图 / 频率排序 ======================= */
  function validStartupTab(v) { return NAV_SORT_BASE.includes(v) ? v : 'overview'; }
  function validTrainView(v) { return TRAIN_VIEW_IDS.includes(v) ? v : 'track'; }

  function loadNavClicks() {
    try {
      const raw = JSON.parse(localStorage.getItem(NAV_CLICKS_KEY) || '{}') || {};
      const src = raw && typeof raw.counts === 'object' && raw.counts ? raw.counts : raw;
      const out = {};
      NAV_SORT_BASE.forEach((id) => {
        const n = Number(src && src[id]);
        if (Number.isFinite(n) && n > 0) out[id] = Math.min(Math.floor(n), 1000000);
      });
      return out;
    } catch (e) { return {}; }
  }
  function saveNavClicks(counts) {
    try {
      const clean = {};
      NAV_SORT_BASE.forEach((id) => { if (counts && counts[id] > 0) clean[id] = counts[id]; });
      localStorage.setItem(NAV_CLICKS_KEY, JSON.stringify({ v: 1, counts: clean }));
    } catch (e) {}
  }
  /* 只在 switchTab 真正换页时记一次数；绝不在这里重排侧栏 DOM（防止鼠标下按钮移位） */
  function bumpNavClick(tab) {
    if (!NAV_SORT_BASE.includes(tab)) return;
    const c = loadNavClicks();
    c[tab] = (c[tab] || 0) + 1;
    saveNavClicks(c);
  }

  /** 纯函数：给定配置、点击计数与当前 DOM 顺序，算出侧栏顺序与是否自定义模式。
      - 首位永远是 startupTab，随后是 pinnedTabs（按给定顺序固定，不受频率影响）；
      - 其余页签：navAutoSort 开启且未冻结时按点击次数降序，次数相同回退 NAV_SORT_BASE 稳定顺序；
        冻结时（用户在设置里改开关 / 改启动页）保持当前相对顺序，不在会话中途乱搬家。 */
  function computeNavOrder(cfg, counts, currentOrder, opts) {
    const c = cfg || {};
    const start = validStartupTab(c.startupTab);
    const pins = [];
    (Array.isArray(c.pinnedTabs) ? c.pinnedTabs : []).forEach((id) => {
      if (NAV_SORT_BASE.includes(id) && id !== start && !pins.includes(id)) pins.push(id);
    });
    const custom = start !== 'overview' || !!c.navAutoSort || pins.length > 0;
    if (!custom) return { order: NAV_SORT_BASE.slice(), custom: false };
    const head = [start].concat(pins);
    const pool = NAV_SORT_BASE.filter((id) => !head.includes(id));
    const cur = Array.isArray(currentOrder) ? currentOrder : [];
    const rankInCur = (id) => {
      const i = cur.indexOf(id);
      return i >= 0 ? i : (cur.length + NAV_SORT_BASE.indexOf(id));
    };
    const useFreq = !!c.navAutoSort && !(opts && opts.freezeRest);
    if (useFreq) {
      const cnt = counts || {};
      pool.sort((a, b) => ((cnt[b] || 0) - (cnt[a] || 0)) || (NAV_SORT_BASE.indexOf(a) - NAV_SORT_BASE.indexOf(b)));
    } else if (opts && opts.resetRest) {
      /* pool 本来就按 NAV_SORT_BASE 顺序 */
    } else {
      pool.sort((a, b) => rankInCur(a) - rankInCur(b));
    }
    return { order: head.concat(pool), custom: true };
  }

  function applyStartupNav(opts) {
    const o = opts || {};
    const wrap = $('tabs');
    const cur = wrap ? Array.from(wrap.querySelectorAll('.tab')).map(navTabId) : NAV_SORT_BASE.slice();
    const r = computeNavOrder(state.cfg, loadNavClicks(), cur, o);
    if (wrap) {
      if (r.custom) {
        wrap.dataset.mvUserOrder = '1';
        wrap.querySelectorAll('.m-nav-cap').forEach((e) => e.remove());
      } else {
        delete wrap.dataset.mvUserOrder;
      }
    }
    applyNavOrder(r.order);
    /* Marathon 的 enhanceSidebar 负责把 .en 刷成 01–07 并维护分组标题；立即同步一次避免闪旧编号 */
    if (!o.boot && window.EVXLMarathon && typeof window.EVXLMarathon.refreshNow === 'function') {
      try { window.EVXLMarathon.refreshNow(); } catch (e) {}
    }
    syncTabInd();
  }

  function resolveInitialTrainView() {
    const m = state.cfg.trainDefaultView;
    if (TRAIN_VIEW_IDS.includes(m)) return m;
    if (m === 'last') {
      try {
        const o = JSON.parse(localStorage.getItem(UI_KEY) || '{}') || {};
        if (TRAIN_VIEW_IDS.includes(o.__trainView)) return o.__trainView;
      } catch (e) {}
    }
    return 'track';
  }

  function bindNavDrag() {
    /* v1.30.7：页签排序固定为推荐顺序，取消拖动排序 */
    return;
    const wrap = $('tabs');
    if (!wrap) return;
    let drag = null;

    const clear = (d) => {
      if (!d) return;
      if (d.line) d.line.remove();
      d.tab.classList.remove('is-dragging');
      wrap.classList.remove('is-reordering');
      document.body.classList.remove('is-nav-drag');
    };

    const placeLine = (target, vertical) => {
      if (!drag || !drag.line) return;
      const tabs = Array.from(wrap.querySelectorAll('.tab:not(.is-dragging)'));
      const last = tabs[tabs.length - 1];
      if (vertical) {
        const y = target ? target.offsetTop - 2 : (last ? last.offsetTop + last.offsetHeight + 1 : 0);
        drag.line.style.left = '8px';
        drag.line.style.top = Math.max(0, Math.round(y)) + 'px';
        drag.line.style.width = Math.max(0, wrap.clientWidth - 16) + 'px';
        drag.line.style.height = '2px';
      } else {
        const x = target ? target.offsetLeft - 2 : (last ? last.offsetLeft + last.offsetWidth + 1 : 0);
        drag.line.style.top = '3px';
        drag.line.style.left = Math.max(0, Math.round(x)) + 'px';
        drag.line.style.height = Math.max(0, wrap.clientHeight - 6) + 'px';
        drag.line.style.width = '2px';
      }
    };

    wrap.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.pointerType === 'touch') return;
      const tab = e.target.closest('.tab');
      if (!tab || !wrap.contains(tab)) return;
      drag = {
        tab,
        pointerId: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        started: false,
        target: null,
        line: null,
        before: Array.from(wrap.querySelectorAll('.tab')).map(navTabId)
      };
      /* 先把指针锁在页签上：拖出侧栏、拖到窗口外也不会丢 pointerup。 */
      try { tab.setPointerCapture(e.pointerId); } catch (err) {}
    });

    wrap.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.pointerId) return;
      if (!drag.started) {
        if (Math.abs(e.clientX - drag.x) < 5 && Math.abs(e.clientY - drag.y) < 5) return;
        drag.started = true;
        drag.tab.classList.add('is-dragging');
        wrap.classList.add('is-reordering');
        document.body.classList.add('is-nav-drag');
        drag.line = document.createElement('span');
        drag.line.className = 'nav-drop-line';
        drag.line.setAttribute('aria-hidden', 'true');
        wrap.appendChild(drag.line);
      }
      e.preventDefault();
      const vertical = getComputedStyle(wrap).flexDirection === 'column';
      const pos = vertical ? e.clientY : e.clientX;
      const others = Array.from(wrap.querySelectorAll('.tab:not(.is-dragging)'));
      drag.target = null;
      for (const t of others) {
        const r = t.getBoundingClientRect();
        const mid = vertical ? r.top + r.height / 2 : r.left + r.width / 2;
        if (pos < mid) { drag.target = t; break; }
      }
      placeLine(drag.target, vertical);
    });

    const end = (e) => {
      if (!drag || e.pointerId !== drag.pointerId) return;
      const d = drag;
      drag = null;
      if (!d.started) return;
      if (d.target) {
        if (d.target !== d.tab) wrap.insertBefore(d.tab, d.target);
      } else {
        wrap.appendChild(d.tab);
      }
      clear(d);
      navDragEndedAt = performance.now();
      const after = Array.from(wrap.querySelectorAll('.tab')).map(navTabId);
      if (after.join('|') !== d.before.join('|')) {
        state.cfg.navOrder = after;
        saveCfg();
      }
      requestAnimationFrame(syncTabInd);
    };

    wrap.addEventListener('pointerup', end);
    wrap.addEventListener('pointercancel', (e) => {
      if (!drag || e.pointerId !== drag.pointerId) return;
      const d = drag;
      drag = null;
      if (d.started) { clear(d); navDragEndedAt = performance.now(); }
    });
  }

  /* ------------------------------------------------------------------ 长按跳转 B 站搜索
     场景名的两种手势：
       · 单击（按下 → 松开 < 600ms）  → 复制场景名（原有行为）
       · 长按：按住 60ms 弹出悬浮提示 + 粉色辉光进度条从左往右叠满，
               提示里同步显示 0.6s 倒数；按满 600ms 打开 B 站搜索
     长按一旦触发，紧随其后的 click 会被吞掉，避免既跳转又复制。 */
  const LP_TIP_MS = 60;
  const LP_GO_MS = 600;
  const LP_MOVE_TOL = 8;
  /* 长按触发跳转后，松手那一下的 click 不能再当复制用。
     click 是紧跟着 pointerup 来的，正常在几毫秒内到达；留 700ms 兜底是因为
     新标签页会抢焦点，click 有时直接落到 B 站那边，我们收不到 —— 那也不能让它
     一直挂着把下一次真心的点击吃掉。 */
  const LP_BLOCK_MS = 700;
  /* 一次"单击"最多能按多久。真人点一下通常 80–150ms，400ms 已经是很慢的点法；
     超过就当不是点击 —— 宁可少复制一次，也不能在长按松手时冒出「已复制」。 */
  const LP_CLICK_MAX = 400;

  function biliSearchUrl(name) {
    return 'https://search.bilibili.com/all?keyword=' + encodeURIComponent(name) +
      '&from_source=web_search&spm_id_from=333.1007&search_source=5';
  }

  let lp = null;              // 进行中的长按 { el, name, x, y, t0, moved, fired, tipTimer, goTimer, raf }
  let lpSuppressClick = false; // 松手后那一次 click 要吞掉（长按已经跳转了，别再复制一遍）
  let lpFiredAt = 0;
  let lpBlockTimer = 0;

  /** 长按刚触发过 → 现在这次 click 不该被当成复制 */
  function lpBlockedClick() {
    if (!lpSuppressClick) return false;
    if (Date.now() - lpFiredAt > LP_BLOCK_MS) { lpSuppressClick = false; return false; }
    lpSuppressClick = false;          // 一次性，用完就清，绝不留给下一次点击
    clearTimeout(lpBlockTimer);
    return true;
  }

  /* ── 复制只由「松手的那一下」决定 ────────────────────────────────────────
     以前是靠 click 来复制的：长按跳走之后再回来、或浏览器把 click 派得晚一点，
     700ms 的拦截窗一过就照样复制。现在反过来——
       pointerup 当场判定：短按 → 立刻复制；长按已触发 / 拖拽 → 一个字都不复制；
       随后紧跟的 click 一律忽略（只留给键盘 Enter 和辅助技术）。
     最后 setTimeout 才动手，是因为 copyText 是异步的，直接用 .then 会和 click 抢时序。 */
  let lastPointerCopyAt = -1e9;
  /* 这一页刚才有没有长按触发过。真实设备上见过两种怪事：
     一次按住里被派了两次 pointerdown（后一次把 lp 重置成"刚开始"）、
     以及新标签页抢焦点后 click 延迟补派。只要 fire 过，接下来 1.5s 内谁也别想复制。 */
  let lpLastFireAt = -1e9;

  function copyScene(node, txt) {
    if (!txt) return;
    copyText(txt).then((ok) => {
      if (ok) {
        toast('已复制：' + txt, 'ok');
        if (node) {
          node.classList.add('is-copied');
          setTimeout(() => node.classList.remove('is-copied'), 900);
        }
      } else {
        toast('复制失败，浏览器不允许访问剪贴板', 'err');
      }
    });
  }

  /** 倒数：按 0.1s 一档向上取整显示，触发瞬间正好落到 0.0s */
  function lpCountdown() {
    if (!lp || lp.fired) return;
    const tip = $('lp-tip');
    const cd = tip && tip.querySelector('.lp-cd');
    if (cd) {
      const remain = Math.max(0, LP_GO_MS - (performance.now() - lp.t0));
      cd.textContent = (Math.ceil(remain / 100) / 10).toFixed(1) + 's';
    }
    lp.raf = requestAnimationFrame(lpCountdown);
  }

  function showLpTip(target, text) {
    let tip = $('lp-tip');
    if (!tip) {
      tip = el('div', 'lp-tip');
      tip.id = 'lp-tip';
      tip.innerHTML = '<div class="lp-row"><span class="lp-tip-text"></span><span class="lp-cd"></span></div><i class="lp-bar"><b></b></i>';
      document.body.appendChild(tip);
    }
    tip.querySelector('.lp-tip-text').textContent = text;
    tip.querySelector('.lp-cd').textContent = (LP_GO_MS / 1000).toFixed(1) + 's';
    tip.classList.remove('is-full');
    tip.classList.add('is-on');
    // 进度条从左往右叠满，正好在 LP_GO_MS 那一刻走完
    const dur = (LP_GO_MS - LP_TIP_MS) + 'ms';
    const bar = tip.querySelector('.lp-bar > b');
    bar.style.animation = 'none';
    void bar.offsetWidth;                       // 强制回流，保证每次按下都重播
    bar.style.animation = 'lpFill ' + dur + ' linear forwards';
    target.style.setProperty('--lp-dur', dur);   // 名称下方的同步细条
    const r = target.getBoundingClientRect();
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let x = r.left + r.width / 2 - tw / 2;
    x = Math.max(8, Math.min(x, window.innerWidth - tw - 8));
    let y = r.top - th - 8;
    if (y < 8) y = r.bottom + 8;
    tip.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
  }

  function hideLpTip() {
    const tip = $('lp-tip');
    if (tip) tip.classList.remove('is-on');
  }

  function lpClearTimers() {
    if (!lp) return;
    clearTimeout(lp.tipTimer); clearTimeout(lp.goTimer); clearTimeout(lp.doneTimer);
    if (lp.raf) cancelAnimationFrame(lp.raf);
    lp.tipTimer = lp.goTimer = lp.doneTimer = lp.raf = 0;
  }

  function lpEnd() {
    if (!lp) return;
    const fired = lp.fired;
    lpClearTimers();
    hideLpTip();
    if (lp.el) lp.el.classList.remove('is-pressing');
    lp = null;
    /* 计时从「松手」开始算，而不是从触发那一刻：按住不放的人和立刻松手的人，
       要吞的都是同一次 click。 */
    if (fired) {
      lpSuppressClick = true;
      lpFiredAt = Date.now();
      clearTimeout(lpBlockTimer);
      lpBlockTimer = setTimeout(() => { lpSuppressClick = false; }, LP_BLOCK_MS + 200);
    }
  }

  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    /* 只留右键的人：点一下不该复制，按住更不该跳 B 站 */
    if ((state.cfg.press || 'both') === 'menu') return;
    const t = e.target && e.target.closest ? e.target.closest('[data-act="copy"]') : null;
    if (!t) return;
    const name = t.dataset.copy || '';
    if (!name) return;
    /* 同一次按住里偶尔会被派两次 pointerdown（触屏 + 合成鼠标那类）。
       第二次如果照常重置计时，长按就变成"刚开始"，松手时才 100ms —— 于是又被判成单击。
       所以只要还按着（lp 在、没触发、也没超过 3s 的僵尸态）就无视重复的按下。 */
    if (lp && !lp.fired && performance.now() - lp.t0 < 3000) return;
    lpEnd();
    // 新的按下 = 新的意图：上一次长按留下的「吞 click」状态在这里作废
    lpSuppressClick = false;
    clearTimeout(lpBlockTimer);
    lp = { el: t, name, x: e.clientX, y: e.clientY, t0: performance.now(), moved: false, fired: false, tipTimer: 0, goTimer: 0, doneTimer: 0, raf: 0 };
    lp.tipTimer = setTimeout(() => {
      if (!lp || lp.moved || lp.fired) return;
      lp.el.classList.add('is-pressing');
      showLpTip(lp.el, '点击可跳转B站搜索该项目');
      lp.raf = requestAnimationFrame(lpCountdown);   // 0.6s → 0.0s 倒数
    }, LP_TIP_MS);
    lp.goTimer = setTimeout(() => {
      if (!lp || lp.moved || lp.fired) return;
      lp.fired = true;
      lpSuppressClick = true;
      lpFiredAt = Date.now();
      lpLastFireAt = performance.now();
      /* 倒数已到 0：立刻停掉 rAF，按住不放时不再空转 */
      if (lp.raf) { cancelAnimationFrame(lp.raf); lp.raf = 0; }
      const tip = $('lp-tip');
      if (tip) {
        tip.classList.add('is-full');                // 进度条叠满 → 整框亮起
        const cd = tip.querySelector('.lp-cd');
        if (cd) cd.textContent = '0.0s';
      }
      // 提示留到松手（或 1.5s 兜底）再收，不然一闪根本看不见。
      // 注意这里只收提示、不结束手势：lp 要留到 pointerup，否则按住超过 1.5s 的人
      // 松手时已经没人记得「这次是长按」，复制又冒出来了。
      lp.doneTimer = setTimeout(() => {
        if (!lp || !lp.fired) return;
        hideLpTip();
        if (lp.el) lp.el.classList.remove('is-pressing');
      }, 1500);
      const url = biliSearchUrl(lp.name);
      const win = window.open(url, '_blank', 'noopener');
      if (win) {
        toast('已打开 B 站搜索：' + lp.name, 'ok');
      } else {
        toast('浏览器拦截了新窗口，请允许弹窗后重试', 'err');
      }
    }, LP_GO_MS);
  });

  document.addEventListener('pointermove', (e) => {
    if (!lp || lp.moved) return;
    if (Math.abs(e.clientX - lp.x) > LP_MOVE_TOL || Math.abs(e.clientY - lp.y) > LP_MOVE_TOL) {
      lp.moved = true;           // 手指/鼠标移走 → 当作拖拽或滑动，取消长按
      lpClearTimers();
      hideLpTip();
      lp.el.classList.remove('is-pressing');
    }
  });
  document.addEventListener('pointerup', (e) => {
    if (!lp) return;
    const fired = lp.fired, moved = lp.moved, node = lp.el, name = lp.name;
    const alive = performance.now() - lp.t0;
    lpEnd();
    lastPointerCopyAt = performance.now();   // 松手这一下已经由我们处理，之后的 click 一律不认
    if (fired || moved) return;              // 长按已跳 B 站 / 拖拽 → 这次松手不复制
    if (alive > LP_CLICK_MAX) return;        // 400ms 以上就不算"单击"了，宁可不复制
    if (performance.now() - lpLastFireAt < 1500) return;  // 刚长按过，这页暂时禁止复制
    copyScene(node, name);
  });
  document.addEventListener('pointercancel', lpEnd);

  /* 长按跳转后紧跟的那一下 click：在捕获阶段就掐掉，不进 #main 的 data-act 分发。
     放在捕获阶段是为了赶在复制 / 排序 / 跳转任何分支之前。 */
  document.addEventListener('click', (e) => {
    if (!lpSuppressClick) return;
    if (!lpBlockedClick()) return;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  // 长按已触发后新标签页会抢走焦点，这时不要把提示收掉
  window.addEventListener('blur', () => { if (lp && !lp.fired) lpEnd(); });
  // 触屏长按默认会弹系统菜单，长按已触发时顺手拦掉
  document.addEventListener('contextmenu', (e) => {
    if (lpSuppressClick || Date.now() - lpFiredAt < 600) e.preventDefault();
  });

  function skillTags(skills, actions) {
    const out = [];
    (skills || []).forEach((s) => {
      /* 后端偶尔给全大写（SWITCHING / TRACKING），SKILL_CN 的键是小写，
         不统一下大小写会既翻不出中文、也匹配不到彩色左边线 */
      const k = String(s).toLowerCase();
      const cls = k.startsWith('clicking') ? 'is-click' : k.includes('tracking') ? 'is-track' : k.includes('switching') ? 'is-switch' : k === 'movement' ? 'is-move' : '';
      out.push(`<span class="tag ${cls}">${esc(SKILL_CN[k] || SKILL_CN[s] || s)}</span>`);
    });
    if (!out.length) (actions || []).forEach((a) => out.push(`<span class="tag ${ACTION_CLASS[a] || ''}">${esc(ACTION_CN[a] || a)}</span>`));
    return out.join('');
  }

  function deltaBadge(dRank, dValue, lowerIsBetter) {
    if (dRank == null && dValue == null) return '<span class="delta is-flat">—</span>';
    const good = dRank != null ? (lowerIsBetter ? dRank < 0 : dRank < 0) : (lowerIsBetter ? dValue < 0 : dValue > 0);
    const cls = dRank === 0 && (!dValue || Math.abs(dValue) < 1e-9) ? 'is-flat' : good ? 'is-up' : 'is-down';
    const parts = [];
    if (dRank != null && dRank !== 0) parts.push(`${dRank < 0 ? '▲' : '▼'} ${Math.abs(dRank)} 名`);
    if (dValue != null && Math.abs(dValue) > 1e-9) parts.push(`${dValue > 0 ? '+' : '−'}${C.fmtNum(Math.abs(dValue))}`);
    return `<span class="delta ${cls}">${parts.length ? parts.join(' · ') : '持平'}</span>`;
  }

  /* ------------------------------------------------------------- API 层 */
  /** evxl 只放行 localhost 与 evxl.app 两种来源，其它来源（GitHub Pages、file://）直连必被 403 */
  function canDirect() {
    if (!location.protocol.startsWith('http')) return false;
    const h = location.hostname;
    return h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === 'beta.evxl.app' || h === 'evxl.app' || h === 'www.evxl.app';
  }

  /** 静态快照：用 <script> 加载，file:// 下也能读 */
  let snapshotPromise = null;
  function loadSnapshot() {
    if (window.EVXL_SNAPSHOT) return Promise.resolve(window.EVXL_SNAPSHOT);
    if (snapshotPromise) return snapshotPromise;
    snapshotPromise = new Promise((resolve) => {
      const s = document.createElement('script');
      s.src = SNAP_URL + (location.protocol.startsWith('http') ? '?t=' + Date.now() : '');
      s.onload = () => resolve(window.EVXL_SNAPSHOT || null);
      s.onerror = () => { snapshotPromise = null; resolve(null); };
      document.head.appendChild(s);
    });
    return snapshotPromise;
  }

  function snapGet(path) {
    const snap = window.EVXL_SNAPSHOT;
    if (!snap || !snap.games) return null;
    const g = state.cfg.game, pid = state.cfg.playerId;
    const G0 = snap.games[g];
    if (!G0) return null;
    if (path === `/ratings/${g}/meta`) return G0.meta || null;
    if (path === `/ratings/${g}/scenarios`) return G0.scenarios || null;
    const pl = G0.players && G0.players[pid];
    if (path === `/ratings/${g}/player`) return pl ? pl.player : null;
    if (path === `/ratings/${g}/player/results`) return pl ? pl.results : null;
    if (path === `/ratings/${g}/player/scores`) return pl ? { scores: pl.scores || {} } : null;
    if (path === '/profile-ranks') return pl ? (pl.ranks || null) : null;
    if (path === '/kovaaks/profile-details') return pl ? (pl.details || null) : null;
    return null;
  }

  async function resolveApi() {
    // 桌面端（Tauri）由原生层起了本地反代，通道已经确定，不再探测：
    // 探测带 2s 超时，冷启动第一发上游请求常常来不及，探失败就会掉进快照分支，
    // 表现是「明明有网却只能看旧快照」。
    if (window.__EVXL_DESKTOP__ && window.__EVXL_DESKTOP__.direct) {
      state.api = { base: '/api', mode: 'proxy', note: '桌面端直连（本地反代）' };
      return state.api;
    }
    const want = 'auto'; // 固定自动：自定义代理 → 本地代理 → 直连 → 静态快照
    const probe = async (base, ms) => {
      try {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), ms || 4000);
        const res = await fetch(base.replace(/\/$/, '') + '/ratings/' + state.cfg.game + '/meta', { signal: ctl.signal, headers: { accept: 'application/json' } });
        clearTimeout(timer);
        return res.ok;
      } catch (e) { return false; }
    };

    // 公共代理：只决定「静态托管上要不要自动挂」，用户自填的代理在上面已经试过了
    const publicProxyOk = async () => {
      if (state.cfg.proxyUrl) return false;
      let memo = null;
      try { memo = sessionStorage.getItem(PUBLIC_PROXY_KEY); } catch (e) {}
      if (memo === '0') return false;
      if (memo === '1') return true;
      const ok = await probe(PUBLIC_PROXY, 1600);
      try { sessionStorage.setItem(PUBLIC_PROXY_KEY, ok ? '1' : '0'); } catch (e) {}
      return ok;
    };

    // 自定义代理（Cloudflare Worker / Vercel 等），优先级最高
    if (state.cfg.proxyUrl && want !== 'direct') {
      const base = state.cfg.proxyUrl.replace(/\/$/, '');
      if (await probe(base)) {
        state.api = { base, mode: 'proxy', note: '自定义代理 ' + base };
        return state.api;
      }
    }
    if (want === 'direct') {
      state.api = { base: DIRECT_BASE, mode: 'direct', note: '直连 api.evxl.app（需要对方 CORS 放行你的来源）' };
      return state.api;
    }
    if (want === 'proxy') {
      state.api = { base: '/api', mode: 'proxy', note: '本地代理 /api → api.evxl.app' };
      return state.api;
    }
    // 同源 /api：任何带服务端转发规则的静态托管（Netlify 的 _redirects、Vercel rewrite、自建 Nginx）都能用，
    // 这是国内网络下唯一稳定的通道 —— Cloudflare 的 *.workers.dev 会被按 SNI 直接掐断。
    // 探测失败就是一次 404，代价很小，所以静态站也照试。
    const isStatic = location.protocol.startsWith('http') &&
      location.hostname !== 'localhost' && location.hostname !== '127.0.0.1' && location.hostname !== '[::1]';
    if (isStatic && await probe(location.origin + '/api', 2000)) {
      state.api = { base: '/api', mode: 'proxy', note: '同源 /api 转发（实时）' };
      return state.api;
    }
    // 纯静态托管（GitHub Pages 这类没配转发规则的）：直连也是白试 —— api.evxl.app 会把
    // Origin: https://xxx.github.io 直接 403 掉，等 3 秒再报 CORS 错只是让人干等。
    // 这里直接认命走快照，页面秒开；号不在快照里时由 emptyState() 给出出口。
    if (isStatic) {
      // 公共代理与快照并行探：通了就走实时（任何人输入 ID 都能查），
      // 探不通（国内 SNI 被掐 / 代理挂了）就静默用快照，页面照常秒开。
      const [pubOk, snap0] = await Promise.all([publicProxyOk(), loadSnapshot()]);
      if (pubOk) {
        state.api = { base: PUBLIC_PROXY, mode: 'proxy', note: '实时' };
        return state.api;
      }
      state.api = snap0
        ? { base: null, mode: 'snapshot', note: '静态快照 data/snapshot.js · 生成于 ' + (snap0.generatedAt || '').slice(0, 16).replace('T', ' ') }
        : { base: DIRECT_BASE, mode: 'direct', note: '无快照，仅尝试直连 api.evxl.app' };
      return state.api;
    }

    // auto：同源代理 → 本地 8787 → 直连 → 静态快照
    // 只在 localhost 上探测代理：GitHub Pages 等静态托管对不存在的路径一律 404，
    // 探测会白白在控制台留下一条报错，而静态模式下本来也不需要代理。
    const isLocal = location.hostname === 'localhost' || location.hostname === '127.0.0.1' || location.hostname === '[::1]';
    if (location.protocol.startsWith('http') && isLocal) {
      try {
        const res = await fetch('/__evxl_ping', { cache: 'no-store' });
        if (res.ok) {
          const j = await res.json();
          if (j && j.mode === 'proxy') {
            state.api = { base: '/api', mode: 'proxy', note: '本地代理 /api → api.evxl.app（无 CORS 限制）' };
            return state.api;
          }
        }
      } catch (e) {}
    } else if (!location.protocol.startsWith('http')) {
      const local = 'http://localhost:8787/api';
      if (await probe(local)) {
        state.api = { base: local, mode: 'proxy', note: '本地代理 localhost:8787 → api.evxl.app' };
        return state.api;
      }
    }
    if (canDirect()) {
      // 直连不代表一定通（浏览器可能仍被 CORS 挡），先悄悄把快照预载好作为保险，
      // 这样 apiGet 失败时能立刻回退，而不是整页报错。
      await loadSnapshot();
      state.api = { base: DIRECT_BASE, mode: 'direct', note: '直连 api.evxl.app' };
      return state.api;
    }
    const snap = await loadSnapshot();
    state.api = snap
      ? { base: null, mode: 'snapshot', note: '静态快照 data/snapshot.js · 生成于 ' + (snap.generatedAt || '').slice(0, 16).replace('T', ' ') }
      : { base: DIRECT_BASE, mode: 'direct', note: '无可用数据源（既无法直连，也无快照）' };
    return state.api;
  }

  async function apiGet(path, params) {
    if (!state.api.base && state.api.mode === 'unknown') await resolveApi();
    const qs = new URLSearchParams();
    for (const k in params || {}) if (params[k] != null && params[k] !== '') qs.set(k, String(params[k]));
    const url = (state.api.base || '').replace(/\/$/, '') + path + (qs.toString() ? '?' + qs.toString() : '');

    if (state.api.mode === 'snapshot' || !state.api.base) {
      const s = snapGet(path);
      if (s) return s;
      if (!state.api.base) {
        throw new Error('实时接口连不上，快照里也没找到这个账号。换个网络重试，或去「设置 → 数据 → 高级排查」检查自定义代理。');
      }
    }
    try {
      const res = await fetch(url, { headers: { accept: 'application/json' }, cache: 'no-store' });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status} · ${path}`);
      return res.json();
    } catch (e) {
      // 实时接口挂了（比如被 CORS 挡）→ 回退快照。
      // 注意：快照是懒加载的，这里必须先 await loadSnapshot()，否则 snapGet 一定落空。
      await loadSnapshot();
      const s = snapGet(path);
      if (s) {
        state.api = { base: null, mode: 'snapshot', note: '实时接口不可用，已回退到静态快照' };
        return s;
      }
      // 直连失败（CORS / 403）且快照里也没这个号 → 切到快照模式，让 emptyState 给出口面板
      const onStaticHost = location.protocol.startsWith('http') &&
        !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
      if (onStaticHost) {
        state.api = { base: null, mode: 'snapshot', note: '实时接口不可用，快照中亦无该账号' };
        throw new Error('实时接口连不上，快照里也没找到这个账号。换个网络重试，或去「设置 → 数据 → 高级排查」检查自定义代理。');
      }
      throw e;
    }
  }

  /** 可选增强数据（榜单段位 / 外设设置）：拿不到就返回 null，不触发快照回退、不弹错误 */
  async function apiGetSoft(path, params) {
    if (state.api.mode === 'snapshot' || !state.api.base) return snapGet(path);
    const qs = new URLSearchParams();
    for (const k in params || {}) if (params[k] != null && params[k] !== '') qs.set(k, String(params[k]));
    const url = (state.api.base || '').replace(/\/$/, '') + path + (qs.toString() ? '?' + qs.toString() : '');
    try {
      const res = await fetch(url, { headers: { accept: 'application/json' }, cache: 'no-store' });
      if (!res.ok) return null;
      return await res.json();
    } catch (e) { return null; }
  }

  /* ------------------------------------------------------------- 缓存 */
  function saveCache() {
    try {
      const payload = {
        ts: Date.now(),
        meta: state.meta ? state.metaRaw : null,
        player: state.player ? state.playerRaw : null,
        results: state.results ? state.resultsRaw : null,
        scenarios: state.scenariosRaw || null,
        ranks: state.ranksRaw || null,
        details: state.detailsRaw || null
      };
      localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
    } catch (e) { /* 超出配额时忽略 */ }
  }

  function loadCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return false;
      const p = JSON.parse(raw);
      if (!p || !p.player) return false;
      if (p.player.playerId && String(p.player.playerId) !== String(state.cfg.playerId)) return false;
      if (p.player.game && p.player.game !== state.cfg.game) return false;
      applyPayload(p, true);
      state.stale = true;
      return true;
    } catch (e) { return false; }
  }

  function applyPayload(p, fromCache) {
    if (p.meta) { state.metaRaw = p.meta; state.meta = C.normalizeMeta(p.meta); }
    if (p.player) { state.playerRaw = p.player; state.player = C.normalizePlayer(p.player); }
    // results 重建后分数会被清空 → 标记为未加载，下一次 ensureScores 才会重新补
    if (p.results) { state.resultsRaw = p.results; state.results = C.normalizeResults(p.results); state.scoresLoaded = false; state.scoresError = false; }
    if (p.scenarios) { state.scenariosRaw = p.scenarios; state.scenarios = C.normalizeScenarios(p.scenarios); }
    if ('ranks' in p) { state.ranksRaw = p.ranks || null; state.ranks = C.normalizeProfileRanks(p.ranks); }
    if ('details' in p) { state.detailsRaw = p.details || null; state.details = C.normalizeProfileDetails(p.details); }
    rebuildDerived();
    if (!fromCache) state.stale = false;
  }

  function rebuildDerived() {
    if (state.scenarios) {
      state.scenById = new Map(state.scenarios.map((s) => [s.leaderboardId, s]));
    } else {
      state.scenById = new Map();
    }
    if (state.results && state.scenById.size) {
      state.cal = C.calibrate(state.results, state.scenById);
      state.upside = C.upsidePlayed(state.results, state.scenById, state.cal);
      state.upsideById = new Map(state.upside.map((u) => [u.leaderboardId, u]));
      state.unplayed = state.player ? C.upsideUnplayed(state.results, state.scenarios, state.player, { limit: 80, minPlayers: 1000 }) : [];
    } else {
      state.cal = { k: 1, samples: 0 };
      state.upside = [];
      state.upsideById = new Map();
      state.unplayed = [];
    }
  }

  /* ------------------------------------------------------------- 历史 */
  function historyUrl() {
    const b = state.api.base || '';
    if (b.startsWith('http')) return b.replace(/\/api\/?$/, '') + '/history';
    return '/history';
  }

  async function loadHistory() {
    let list = null;
    if (state.api.mode === 'proxy') {
      try {
        const res = await fetch(historyUrl(), { cache: 'no-store' });
        if (res.ok) { const j = await res.json(); if (j && Array.isArray(j.history)) list = j.history; }
      } catch (e) {}
    }
    if (!list) {
      try { const raw = localStorage.getItem(HIST_KEY); list = raw ? JSON.parse(raw) : []; } catch (e) { list = []; }
    }
    const all = Array.isArray(list) ? list : [];
    // 每个账号只看自己的历史（旧快照没有 playerId，按默认账号算）
    state.historyAll = all;
    state.history = all.filter((h) => !h.playerId || String(h.playerId) === String(state.cfg.playerId));
    return state.history;
  }

  function persistHistory() {
    const all = state.historyAll && state.historyAll.length ? state.historyAll : state.history;
    try { localStorage.setItem(HIST_KEY, JSON.stringify(all.slice(-600))); } catch (e) {}
  }

  async function pushHistory(snap, force) {
    if (!snap) return false;
    const day = snap.day || C.dayKey(new Date());
    snap.day = day;
    const last = state.history[state.history.length - 1];
    const lastDay = last ? (last.day || C.dayKey(new Date(last.t))) : null;
    const sameDay = !!last && lastDay === day;
    const identical = sameDay &&
      JSON.stringify(last.ratings) === JSON.stringify(snap.ratings) &&
      JSON.stringify(last.perScenario || null) === JSON.stringify(snap.perScenario || null) &&
      (last.scenarios || 0) === (snap.scenarios || 0) &&
      JSON.stringify(last.goals || null) === JSON.stringify(snap.goals || null);
    if (identical && !force) return false;

    // 同一天只留最后一条：原地替换，历史才有"天"的粒度。以前按时间戳追加，
    // 连点几次同步就堆一堆同分钟的记录，趋势图全是毛刺。
    if (sameDay && !force) {
      state.history[state.history.length - 1] = snap;
      const allIdx = (state.historyAll || []).indexOf(last);
      if (allIdx >= 0) state.historyAll[allIdx] = snap;
    } else {
      state.history.push(snap);
      if (state.history.length > 400) state.history = state.history.slice(-400);
      if (!state.historyAll) state.historyAll = [];
      state.historyAll.push(snap);
      if (state.historyAll.length > 600) state.historyAll = state.historyAll.slice(-600);
    }

    if (state.api.mode === 'proxy') {
      try {
        await fetch(historyUrl(), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(snap) });
      } catch (e) {}
    }
    persistHistory();
    return !sameDay || force;
  }

  /* ------------------------------------------------------------- 同步 */
  function buildSnapshot() {
    if (!state.player) return null;
    const snap = C.snapshotOf(state.player, state.results);
    snap.playerId = state.player.playerId;
    snap.game = state.player.game || state.cfg.game;
    // 分数已经拉到过就顺手带上逐场景分数 —— 否则同一天覆盖记录时会把已补的 perScenario 冲掉
    const ps = C.perScenarioOf(state.results);
    if (Object.keys(ps).length) snap.perScenario = ps;
    const goals = goalsForPlayer();
    if (state.benchTree && Object.keys(goals).length) snap.goals = G.snapshot(state.benchTree, goals);
    return snap;
  }

  async function sync(opts) {
    const manual = opts && opts.manual;
    /* quiet：切号这类"由别的动作顺带触发"的同步，不要自己再发一条「同步完成」，
       那个动作的调用方已经给了一句提示了。 */
    const quiet = !!(opts && opts.quiet);
    if (state.loading) {
      /* 同步正忙时又来一次（切号 / 点排行榜行 / 定时同时撞上）：
         以前这里直接 return，结果是新账号的那次请求被静默丢掉，
         界面停在"数据没拉到，稍后点同步再试"上。改成排队，本轮结束立刻补跑一次。 */
      state.syncQueued = { manual, quiet };
      return;
    }
    const gen = ++state.syncGen;
    state.loading = true;
    state.error = null;
    setStatus('loading', '同步中');
    $('loadingbar').classList.add('is-on');
    trayUpdate();

    try {
      if (!state.api.base && state.api.mode === 'unknown') await resolveApi();
      const g = state.cfg.game, pid = state.cfg.playerId;
      const [metaRaw, playerRaw, resultsRaw, ranksRaw, detailsRaw] = await Promise.all([
        apiGet(`/ratings/${g}/meta`),
        apiGet(`/ratings/${g}/player`, { playerId: pid }),
        apiGet(`/ratings/${g}/player/results`, { playerId: pid }),
        apiGetSoft('/profile-ranks', { steamId: pid, mode: g, best: 1 }),
        g === 'kovaaks' ? apiGetSoft('/kovaaks/profile-details', { steamId: pid }) : Promise.resolve(null)
      ]);
      if (!playerRaw) throw new Error('找不到这个玩家（404）· 检查 SteamID64 是否正确');
      /* 等这一批请求的工夫里切了号 → 这批数据属于上一个号，扔掉，别写进新号的界面 */
      if (gen !== state.syncGen) return;

      const prevPub = state.player && state.player.publication;
      applyPayload({ meta: metaRaw, player: playerRaw, results: resultsRaw, ranks: ranksRaw, details: detailsRaw });
      state.lastSync = new Date().toISOString();
      saveCache();
      trayUpdate();

      // 有目标档位时，先把 benchmark 分类拉下来，这样快照里能带上目标进度
      if (Object.keys(goalsForPlayer()).length) { try { await loadBench(false); } catch (e) {} }

      // 先把逐场景分数补齐再写快照 —— 否则同一天覆盖记录时会写进一条没有场景分数的快照，
      // 趋势页的场景矩阵就会显示"只有 1 天"，等异步回填又赶不上这次渲染。
      // 但最多等 6 秒：接口慢的时候（切号、冷启动）不该让整屏一直停在"同步中"，
      // 没补完的分数由下面那次后台 ensureScores 回来再 attach 一次。
      try { await Promise.race([ensureScores(), new Promise((r) => setTimeout(r, 6000))]); } catch (e) {}

      const snap = buildSnapshot();
      const recorded = await pushHistory(snap, manual && opts.forceSnapshot);
      // 刚写进去的那条如果还没带场景分数，这里补一次，别让趋势页等到下次同步
      attachScenarioScores();

      renderAll();
      const snapMode = state.api.mode === 'snapshot';
      setStatus(snapMode ? 'warn' : 'ok', snapMode ? '快照数据' : '实时数据',
        snapMode
          ? '读的是每 6 小时更新一次的静态快照（国内网络下 workers.dev 常被掐，会自动退到这里）'
          : '直连 evxl 接口，每次打开均为最新；可点击右侧「同步」手动刷新');
      const nowPub = state.player && state.player.publication;
      if (prevPub && nowPub && prevPub !== nowPub) toast('数据版本已更新到 ' + C.fmtBuild(nowPub), 'ok');
      if (recorded && state.history.length > 1 && !quiet) toast('已记录新快照 · 趋势已更新', 'ok');
      if (manual && !quiet) toast('同步完成 · ' + C.fmtDate(state.lastSync, true), 'ok');

      // 后台补齐：场景表（提升计划要用）+ 实际分数
      ensureScenarios();
      ensureScores().then(() => { attachScenarioScores(); loadLocalScores(); }, () => { loadLocalScores(); });
    } catch (e) {
      state.error = e;
      try { console.warn('[sync] ' + ((e && e.stack) || e)); } catch (e0) {}
      /* 原因挂到状态灯 title：toast 几秒就没了，悬停状态灯还能看到为什么失败；
         去掉 `HTTP 403 · /ratings/...` 这类内部路径，只留人能看懂的那半句 */
      const why = String((e && e.message) || e).replace(/\s*·\s*\/.*$/, '');
      setStatus('error', '同步失败', '同步失败：' + why);
      trayUpdate();
      /* 只有手动同步、或者首屏一个字都没有的时候才弹错误条。
         后台同步（切号 / 定时 / 点排行榜行触发的）失败上百次也只该安静地改状态灯 ——
         否则点一下行会收到「已加入列表·数据没拉到」+「同步失败」两条，定时重试还要再弹一遍。 */
      if (!quiet || !state.player) toast('同步失败 · ' + why, 'err');
      if (!state.player) renderAll();
      /* 在线挂了更该用本地兜底：把 stats 目录扫一遍，至少设置页和分数覆盖有东西可用 */
      loadLocalScores();
    } finally {
      state.loading = false;
      $('loadingbar').classList.remove('is-on');
      trayUpdate();
      scheduleNext();
      /* 期间被挤掉的那次同步（通常是切号）在这里补上，保证最终显示的是当前号 */
      const q = state.syncQueued;
      if (q) { state.syncQueued = null; sync(q); }
    }
  }

  /**
   * 分数是同步之后才异步补齐的（ensureScores），所以场景级历史要在补完之后回填一次。
   * 服务端按「账号+日期」去重，同一个 day 再 POST 一次就是原地更新，不会多出记录。
   */
  function hydrateLastScenario() {
    if (!state.results || !state.history || !state.history.length) return false;
    const ps = C.perScenarioOf(state.results);
    if (!Object.keys(ps).length) return false;
    const last = state.history[state.history.length - 1];
    if (!last) return false;
    if (JSON.stringify(last.perScenario || {}) === JSON.stringify(ps)) return false;
    last.perScenario = ps;
    const i = (state.historyAll || []).indexOf(last);
    if (i >= 0) state.historyAll[i] = last;
    persistHistory();
    return true;
  }

  function attachScenarioScores() {
    // 趋势页自己渲染前也会调 hydrateLastScenario，这里只在真补上了东西时才需要重画
    if (!hydrateLastScenario()) return;
    if (state.tab === 'hist') renderHistory();
    if (state.api.mode === 'proxy') {
      try {
        const last = state.history[state.history.length - 1];
        fetch(historyUrl(), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(last) }).catch(() => {});
      } catch (e) {}
    }
  }

  /** 切换账号 / 游戏：清掉上一个账号的派生数据再重新拉 */
  async function switchAccount(playerId, game) {
    const pid = String(playerId || '').trim();
    if (!/^\d{5,20}$/.test(pid)) { toast('SteamID64 应为 17 位数字', 'err'); return; }
    const g = game || state.cfg.game || 'kovaaks';
    if (pid === state.cfg.playerId && g === state.cfg.game) { toast('已经是当前账号'); return; }
    state.cfg.playerId = pid;
    state.cfg.game = g;
    saveCfg();
    state.player = null; state.playerRaw = null;
    state.results = null; state.resultsRaw = null;
    state.meta = null; state.metaRaw = null;
    state.scenarios = null; state.scenariosRaw = null;
    state.ranks = null; state.ranksRaw = null;
    state.details = null; state.detailsRaw = null;
    state.benchTree = null; state.benchCache = {};
    if (state.compare) {
      state.compare.gen = (state.compare.gen || 0) + 1;
      state.compare.tree = null; state.compare.key = ''; state.compare.loading = false; state.compare.error = ''; state.compare.failedKey = '';
    }
    state.scoresLoaded = false;
    state.scoresError = false;
    state.scoreById = new Map();
    state.plan = [];
    savePlan();
    state.history = [];
    state.api = { base: null, mode: 'unknown', note: '' };
    /* 让飞行中的上一轮同步作废（它的结果属于上一个号），再等它收尾。
       以前不等，那一轮结束时会拿 null 的 state.player 去读 publication，
       于是切号后只看到「数据没拉到」和一条 TypeError。 */
    state.syncGen = (state.syncGen || 0) + 1;
    renderAll();
    while (state.loading) await new Promise((r) => setTimeout(r, 100));
    await resolveApi();
    await loadHistory();
    await sync({ manual: true, quiet: true });
    if (state.tab === 'train') loadBench(true);
    /* 切号收尾：本地 stats 只跟本人走。切到别人的号 → 停轮询 + 退回本地覆盖；
       切回本人 → 立刻读一次，不用等下一个 4 秒。(放在最后，避免和上面的重画抢状态) */
    resetLocalForAccount();
    syncDebugPanel();
  }

  async function ensureScenarios() {
    if (state.scenarios && state.scenarios.length) return;
    try {
      const raw = await apiGet(`/ratings/${state.cfg.game}/scenarios`);
      if (!raw) return;
      state.scenariosRaw = raw;
      state.scenarios = C.normalizeScenarios(raw);
      rebuildDerived();
      saveCache();
      if (state.tab === 'planner' || state.tab === 'overview') renderAll();
      else if (state.tab === 'results') renderResults();
    } catch (e) { /* 场景表失败不影响主数据 */ }
  }

  /**
   * 补齐每条成绩的实际分数（player/scores 接口，按 leaderboardId 批量拉）。
   * 之前的问题：scoresLoaded 在请求发出前就置 true，任何一次失败都会让分数永远停在「同步中」；
   * 而且每次同步会重建 state.results（分数被清空），却因为 scoresLoaded 还是 true 而不再补。
   * 现在：只拉还缺分数的行、失败不锁死、results 重建后自动重拉。
   */
  async function ensureScores(force) {
    if (!state.results) return;
    const rows = state.results.rows;
    if (!force && state.scoresLoaded && !rows.some((r) => r.score == null)) return;
    /* 同一时刻只跑一轮：sync 里 await 一次、结尾又 fire-and-forget 一次，
       不挡的话两轮并发发同一批请求，切号要等双倍时间。 */
    if (state.scoresPending) return state.scoresPending;
    const ids = [...new Set(rows.filter((r) => r.score == null).map((r) => r.leaderboardId))];
    if (!ids.length) { state.scoresLoaded = true; state.scoresError = false; return; }
    const batches = [];
    for (let i = 0; i < ids.length; i += 50) batches.push(ids.slice(i, i + 50));
    let ok = 0, fail = 0, next = 0;
    const runBatch = async () => {
      while (next < batches.length) {
        const batch = batches[next++];
        try {
          const j = await apiGet(`/ratings/${state.cfg.game}/player/scores`, { playerId: state.cfg.playerId, leaderboardIds: batch.join(',') });
          const scores = (j && j.scores) || {};
          for (const r of rows) if (scores[r.leaderboardId] != null) r.score = C.num(scores[r.leaderboardId]);
          ok++;
        } catch (e) { fail++; }
      }
    };
    /* 4 路并发：13 批串行要 20 秒以上，切一次号界面就"同步中"卡住；并发后 4 秒内完 */
    state.scoresPending = Promise.all(Array.from({ length: Math.min(4, batches.length) }, runBatch)).then(() => {
      // 训练页的列表是另外拼出来的行，不直接引用 results.rows —— 用一张 id → 分数的表补过去
      if (!state.scoreById) state.scoreById = new Map();
      for (const r of rows) if (r.score != null) state.scoreById.set(r.leaderboardId, r.score);
      state.scoresLoaded = ok > 0;
      state.scoresError = ok === 0 && fail > 0;
      // 成绩页和训练页都带「分数」列：两个页面都要重画（页面是预渲染的，不重画就一直是空的）
      if (ok > 0) { renderResults(); renderTrain(); }
    }).finally(() => { state.scoresPending = null; });
    return state.scoresPending;
  }

  /* --------------------------------------------------------- 本地成绩（Kovaak stats） */
  /* 本地服务可以直读 <Steam 库>\...\FPSAimTrainer\stats\*.csv，每局一个文件。
     只做一件事：把本地最高分覆盖进 scoreById / results.rows（只升不降），
     名次、百分位仍然保留在线值 —— 那两列本地算不出来。 */
  const LOCAL_KEY = 'evxl.local.off';
  /* 用户亲手确认过的 stats 路径。没有这个键就说明还没确认过 —— 不自动读。 */
  const LOCAL_DIR_KEY = 'evxl.local.dir';
  /* 本地 stats 归属哪个号。Kovaak 的 stats 文件夹是「这台机器」的，
     但账号列表可以有好几个号（自己的、朋友的、小号），不标清楚就会把本机成绩
     套到别人头上 —— 分数偏高、训练清单全错。所以必须显式认领。 */
  const LOCAL_OWNER_KEY = 'evxl.local.owner';

  function loadLocalOwner() {
    try { return String(localStorage.getItem(LOCAL_OWNER_KEY) || ''); } catch (e) { return ''; }
  }
  function saveLocalOwner(id) {
    try { if (id) localStorage.setItem(LOCAL_OWNER_KEY, String(id)); else localStorage.removeItem(LOCAL_OWNER_KEY); } catch (e) {}
  }
  /** 谁是本人：显式标记 > 只有一个账号时就是它 > 未认领（多账号且没标） */
  function localOwnerId() {
    const saved = loadLocalOwner();
    if (saved) return saved;
    const list = state.accounts || [];
    return list.length === 1 ? String(list[0].playerId) : '';
  }
  function isOwnerAccount() {
    const o = localOwnerId();
    return !!o && String(state.cfg.playerId) === o;
  }
  /* 用户亲手选了 stats 文件夹，就等于声明“这份本地数据是当前账号的”。
     多账号且没标 ★ 时，旧逻辑会静默不读，看起来像选择没生效。 */
  function claimLocalOwnerForPick() {
    const id = String((state.cfg && state.cfg.playerId) || '');
    if (!id) return false;
    const o = localOwnerId();
    if (o === id) return false;
    if (o) return false; /* 已明确归属别人，不抢 */
    saveLocalOwner(id);
    state.localOwner = id;
    try { renderAccountsPanel(); } catch (e) {}
    try { renderAccountMenu(); } catch (e) {}
    try { paintLocalSettings(); } catch (e) {}
    try { paintLocalPick(); } catch (e) {}
    toast('已把当前账号设为本地成绩归属', 'ok');
    return true;
  }
  /** 账号显示名（面板、提示里统一用这个，别再裸奔一串 17 位数字） */
  function acctName(id) {
    const hit = (state.accounts || []).find((a) => String(a.playerId) === String(id));
    return (hit && hit.name) || (String(id) === String(state.cfg.playerId) && state.player && state.player.name) || String(id || '');
  }
  function setLocalOwner(id) {
    const pid = String(id || '');
    saveLocalOwner(pid);
    state.localOwner = pid;
    toast('本地成绩已归属：' + acctName(pid) + '（只对齐这个号）', 'ok');
    renderAccountsPanel();
    renderAccountMenu();
    paintLocalSettings();
    paintLocalPick();
    resetLocalForAccount();
  }
  /** 切号后的收尾：该读的读、该停的停，并且把上一次的本地覆盖原样退回 */
  function resetLocalForAccount() {
    if (isOwnerAccount()) {
      if (localAvailable() && localConfirmed()) loadLocalScores(false);
    } else {
      stopLocalWatch();
      clearLocalOverlay();
    }
    paintLocalSettings();
    paintLocalPick();
  }
  function stopLocalWatch() {
    if (state.localTimer) { clearInterval(state.localTimer); state.localTimer = null; }
  }
  /** 撤回本地分数覆盖，回到远端原始值。每次重新套用本地数据前都会先撤一次，
      保证"本地值"永远是相对远端原始值算出来的，不会一轮轮自己叠自己。 */
  function clearLocalOverlay(silent) {
    const ov = state.localOverlay;
    if (!ov) return;
    state.localOverlay = null;
    if (ov.ids) {
      if (!state.scoreById) state.scoreById = new Map();
      for (const [id, v] of ov.ids) {
        if (v.had) state.scoreById.set(id, v.score);
        else state.scoreById.delete(id);
      }
    }
    if (ov.rows && state.results && Array.isArray(state.results.rows)) {
      for (const [id, v] of ov.rows) {
        const r = state.results.rows.find((x) => String(x.leaderboardId) === String(id));
        if (!r) continue;
        r.score = v.score;
        if (v.localAt == null) delete r.localAt;
        else r.localAt = v.localAt;
      }
    }
    try { if (!silent) { renderResults(); renderTrain(); } } catch (e) {}
  }

  /* 本地成绩有两套后端：
     desktop —— Rust 主进程读盘，经本地反代 /local/* 给页面；
     web     —— 浏览器 File System Access API，用户授权一个目录后由页面自己读。
     两条路的产物同构，后面的聚合与套用逻辑完全共用。 */
  function localBackend() {
    if (typeof window !== 'undefined' && window.__EVXL_DESKTOP__) return 'desktop';
    if (location.protocol === 'file:') return 'none';
    return 'web';
  }

  function localAvailable() {
    if (localBackend() === 'none') return false;
    try { if (localStorage.getItem(LOCAL_KEY) === '1') return false; } catch (e) {}
    return true;
  }

  /* 每 4 秒轻量比对一次：练完一局回桌面，界面自己跳数，不用手动同步。
     收进托盘之后（state.ui.bg）仍然要记，只是降到 60 秒一次：
     4s 的节奏对隐藏窗口没意义，但完全停下会把「后台保护」变成假的。 */
  const LOCAL_POLL_MS = 4000;
  const LOCAL_BG_EVERY = 15; // 4s × 15 ≈ 60s
  function startLocalWatch() {
    if (state.localTimer) return;
    if (!isOwnerAccount()) return;
    /* 网页端每次刷新要重新列目录 + 读 800 个文件（实测约 0.5 秒，机械盘会更慢），
       间隔放宽到 10 秒；这条通道没有后台概念，标签页不可见就直接停。 */
    const ms = localBackend() === 'web' ? 10000 : LOCAL_POLL_MS;
    let tick = 0;
    state.localTimer = setInterval(() => {
      tick++;
      const bg = !!state.ui.bg;
      if (watchIdle(bg)) return;
      if (bg && tick % LOCAL_BG_EVERY !== 0) return;
      loadLocalScores().catch(() => {});
    }, ms);
  }
  function watchIdle(bg) {
    if (bg) return false;          // 托盘后台：按低频继续读
    return !!document.hidden;      // 前台但窗口被别的窗口盖住时不要抢磁盘
  }

  /* ── 先确认、再读取 ──────────────────────────────────────────────────
     自动探测只在「用户点过使用/手动选过」之后才允许读盘：
     打开应用不等于允许它去翻我的硬盘，尤其这台机器上可能还开着别的程序。 */
  async function probeLocal() {
    if (!localAvailable()) return;
    if (localBackend() === 'web') return probeLocalWeb();
    let j = null;
    try {
      const res = await fetch('/local/probe', { cache: 'no-store' });
      j = await res.json().catch(() => null);
    } catch (e) {
      state.localPick = { dir: '', confirmed: false, missing: true };
      paintLocalPick();
      return;
    }
    if (!j || !j.ok) {
      state.localPick = { dir: '', confirmed: false, missing: true };
      paintLocalPick();
      return;
    }
    let saved = '';
    try { saved = localStorage.getItem(LOCAL_DIR_KEY) || ''; } catch (e) {}
    const same = saved && normPath(saved) === normPath(j.dir);
    state.localPick = { dir: j.dir, confirmed: !!same, total: j.total, newest: j.newest };
    paintLocalPick();
    /* 已确认过就静默读一次，不再走一遍进度条 —— 进设置页不该每次都闪 */
    if (same) loadLocalScores(false);
  }

  /* ── 网页端：浏览器自己读 ─────────────────────────────────────────────
     Chrome/Edge/Safari 走 File System Access（选一次、记住句柄）；
     没有这个 API（如 Firefox）就退回 <input webkitdirectory> 一次性导入。 */
  async function probeLocalWeb() {
    const W = window.EVXLLocalWeb;
    if (!W) {
      state.localPick = { dir: '', confirmed: false, missing: true, web: true };
      paintLocalPick();
      return;
    }
    const saved = await W.restoreDir();
    if (saved && saved.granted) {
      state.localHandle = saved.handle;
      state.localPick = { dir: saved.handle.name, confirmed: true, web: true, total: 0 };
      paintLocalPick();
      loadLocalScores(false);
      return;
    }
    /* 没授权也把句柄留在内存里：用户点「继续使用」时不必再走一次 await，
       保住那次点击的 user activation，requestPermission 才不会被浏览器拒。 */
    if (saved) state.localHandle = saved.handle;
    state.localPick = {
      dir: saved ? saved.handle.name : '',
      confirmed: false,
      missing: !saved,
      web: true,
      needPerm: !!(saved && !saved.granted),
      fsApi: W.hasFsApi(),
    };
    paintLocalPick();
  }

  function normPath(p) {
    return String(p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  }

  async function confirmLocalDir(dir) {
    const d = String(dir || '').trim();
    if (!d) return;
    try {
      const res = await fetch('/local/dir?path=' + encodeURIComponent(d), { cache: 'no-store' });
      const j = await res.json().catch(() => null);
      if (!res.ok || !j || !j.ok) { toast((j && j.hint) || '这个文件夹不可用', 'warn'); return; }
      try { localStorage.setItem(LOCAL_DIR_KEY, j.dir); } catch (e) {}
      state.localPick = { dir: j.dir, confirmed: true, total: j.total };
      claimLocalOwnerForPick();
      paintLocalPick();
      loadLocalScores(true);
    } catch (e) { toast('保存文件夹失败', 'warn'); }
  }

  /* 网页端：用户点「选择 stats 文件夹」—— 必须在这次点击的同一个手势里开选择框 */
  async function pickWebDir() {
    const W = window.EVXLLocalWeb;
    if (!W || !W.hasFsApi()) { importWebDir(); return; }
    try {
      const handle = await W.pickDir();
      state.localHandle = handle;
      state.localPick = { dir: handle.name, confirmed: true, web: true, total: 0 };
      try { localStorage.setItem(LOCAL_DIR_KEY, handle.name); } catch (e) {}
      claimLocalOwnerForPick();
      paintLocalPick();
      loadLocalScores(true);
    } catch (e) {
      if (e && e.name === 'AbortError') return; /* 用户自己取消的 */
      toast('没有拿到文件夹读取权限', 'warn');
    }
  }

  /* 已授权过的目录，浏览器要求再点一次确认（不能静默恢复） */
  async function useWebDir() {
    const W = window.EVXLLocalWeb;
    if (!W) return;
    let handle = state.localHandle;
    if (!handle) {
      const saved = await W.restoreDir();
      handle = saved && saved.handle;
    }
    if (!handle) { toast('没有记录，请重新选择文件夹', 'warn'); return; }
    const ok = await W.requestPermission(handle);
    if (!ok) { toast('没有拿到文件夹读取权限', 'warn'); return; }
    state.localHandle = handle;
    state.localPick = { dir: handle.name, confirmed: true, web: true, total: 0 };
    try { localStorage.setItem(LOCAL_DIR_KEY, handle.name); } catch (e) {}
    claimLocalOwnerForPick();
    paintLocalPick();
    loadLocalScores(true);
  }

  /* Firefox 等没有 showDirectoryPicker 的浏览器：一次性导入 */
  function importWebDir() {
    const input = $('local-dir-input');
    if (!input) { toast('这个浏览器不支持直接读取文件夹，请用 Chrome / Edge 或桌面版', 'warn'); return; }
    input.value = '';
    input.click();
  }

  async function browseLocalDir() {
    if (localBackend() === 'web') { pickWebDir(); return; }
    const t = window.__TAURI__;
    if (!t || !t.core || typeof t.core.invoke !== 'function') {
      toast('只有桌面版支持手动选择文件夹', 'warn');
      return;
    }
    try {
      const p = await t.core.invoke('pick_stats_dir');
      if (p) confirmLocalDir(p);
    } catch (e) { toast('打开选择框失败', 'warn'); }
  }

  function paintLocalPick() {
    const dirEl = $('kv-local-dir');
    const useBtn = $('local-use');
    const browseBtn = $('local-browse');
    const tag = $('kv-local-n');
    const P = state.localPick || {};
    const L = state.local;
    const web = P.web || localBackend() === 'web';
    if (dirEl) {
      let txt;
      if (L && L.ok) txt = (web ? '浏览器读取 · ' : '') + (L.dir || P.dir || '');
      else if (P.dir) txt = (web ? '浏览器读取 · ' : '') + P.dir;
      else if (P.missing) txt = web ? '还没选择 stats 文件夹' : '没有找到 Kovaak 的 stats 目录，请手动选择';
      else txt = '正在检测…';
      dirEl.textContent = txt;
      dirEl.title = txt;
    }
    if (useBtn) {
      useBtn.hidden = !(P.dir && !P.confirmed);
      useBtn.textContent = web ? '继续使用上次的文件夹' : '使用这个文件夹';
    }
    if (browseBtn) browseBtn.textContent = web ? '选择 stats 文件夹' : '手动选择…';
    if (tag && !(L && L.ok)) tag.textContent = P.dir ? (P.confirmed ? '已启用' : '待授权') : '未选择';
  }

  /* ── 进度条 ──────────────────────────────────────────────────────────
     只在本区域画一条细线：不弹窗、不抢焦点、不挡住设置页的其他操作。 */
  let localProgTimer = null;

  function startLocalProgress() {
    const box = $('local-prog');
    if (!box) return;
    box.hidden = false;
    if (localProgTimer) clearInterval(localProgTimer);
    /* 网页端没有 Rust 侧的进度快照，直接在扫描回调里喂 paintLocalProgress */
    if (localBackend() === 'web') {
      localProgTimer = null;
      paintLocalProgress({ phase: 'list', done: 0, total: 0 });
      return;
    }
    const tick = async () => {
      try {
        const res = await fetch('/local/progress', { cache: 'no-store' });
        paintLocalProgress(await res.json());
      } catch (e) {}
    };
    tick();
    localProgTimer = setInterval(tick, 220);
  }

  function stopLocalProgress(finish) {
    if (localProgTimer) { clearInterval(localProgTimer); localProgTimer = null; }
    const box = $('local-prog');
    if (!box) return;
    if (finish) {
      const fill = $('local-prog-fill');
      const tx = $('local-prog-tx');
      if (fill) fill.style.width = '100%';
      if (tx) tx.textContent = '已更新';
      setTimeout(() => { if (box) box.hidden = true; }, 500);
    } else {
      box.hidden = true;
    }
  }

  function paintLocalProgress(j) {
    const fill = $('local-prog-fill');
    const tx = $('local-prog-tx');
    if (!fill || !tx) return;
    const phase = (j && j.phase) || 'idle';
    const done = (j && j.done) || 0;
    const total = (j && j.total) || 0;
    const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
    const label = {
      idle: '准备中…',
      list: '扫描文件夹…',
      parse: '解析成绩 ' + done + '/' + total,
      merge: '汇总…',
      done: '已更新',
    }[phase] || '读取中…';
    /* scan 阶段没有总数，给一段短推进，避免条子一直贴在 0 看起来像卡住 */
    fill.style.width = phase === 'list' ? '8%' : (phase === 'done' ? '100%' : pct + '%');
    tx.textContent = label;
  }

  /* 只有「用户确认过」才允许读盘。别的地方（同步收尾、4 秒轮询）仍会调
     loadLocalScores，这里统一把住门 —— 没确认就一个字节都不读。 */
  function localConfirmed() {
    const P = state.localPick;
    if (P && P.confirmed) return true;
    try { return !!localStorage.getItem(LOCAL_DIR_KEY); } catch (e) { return false; }
  }

  async function fetchLocalStats(onProg) {
    if (localBackend() === 'web') {
      const W = window.EVXLLocalWeb;
      if (!W) return { ok: false, hint: '这个浏览器不支持直接读取文件夹' };
      let handle = state.localHandle;
      if (!handle) {
        const saved = await W.restoreDir();
        if (!saved || !saved.granted) {
          return { ok: false, hint: '需要你点一下「继续使用上次的文件夹」重新授权' };
        }
        handle = saved.handle;
        state.localHandle = handle;
      }
      try {
        const out = await W.scanHandle(handle, onProg || null);
        out.dir = handle.name || '';
        return out;
      } catch (e) {
        state.localHandle = null;
        return { ok: false, hint: '浏览器拒绝了文件夹读取权限，请重新选择' };
      }
    }
    try {
      const res = await fetch('/local/stats', { cache: 'no-store' });
      const j = await res.json().catch(() => null);
      if (!res.ok || !j || !j.ok) {
        return { ok: false, hint: (j && (j.hint || j.error)) || ('HTTP ' + res.status) };
      }
      return j;
    } catch (e) { return null; }
  }

  /* 读盘失败统一收口：清空场景 + 退回本地覆盖，避免实时页/表格继续显示上一轮 */
  function markLocalReadFailed(reason) {
    state.localScenes = [];
    state.localRuns = [];
    try { clearLocalOverlay(true); } catch (e) {}
    state.local = { ok: false, reason: reason || '读取失败' };
    try { paintLocalSettings(); } catch (e) {}
    try { paintLocalPick(); } catch (e) {}
    try { paintRecLight(); } catch (e) {}
    emitLiveLocal();
  }

  async function loadLocalScores(showProgress) {
    if (!localAvailable()) return;
    /* 隔离门放在最前面：不管这次读盘会不会真发生，只要当前不是本人，
       就必须停掉轮询并把上一次的本地覆盖退回去。放在路径确认之后会漏 ——
       没确认过路径时提前 return，overlay 就永远留在别人的号上。 */
    if (!isOwnerAccount()) {
      stopLocalWatch();
      const owner = localOwnerId();
      markLocalReadFailed(owner
        ? '本地成绩归属于 ' + (acctName(owner) || '其他账号')
        : '还没有标记本地成绩归属账号');
      if (showProgress) {
        toast(owner
          ? '本地成绩归属于 ' + acctName(owner) + '，先把当前账号标为 ★ 再读'
          : '还没有标记本地成绩归属账号', 'warn');
      }
      return;
    }
    if (!localConfirmed()) return;
    const web = localBackend() === 'web';
    if (showProgress) startLocalProgress();
    try {
      const onProg = (web && showProgress)
        ? (done, total) => paintLocalProgress({ phase: 'parse', done, total })
        : null;
      const j = await fetchLocalStats(onProg);
      if (j === null) {
        /* 连读取结果都拿不到时，上一轮场景不能继续挂着 */
        markLocalReadFailed('没有读到本地 stats');
        if (showProgress) toast('没有读到本地 stats，请检查文件夹权限', 'warn');
        return;
      }
      if (showProgress && j.ok === false) {
        toast(j.hint || '本地 stats 读取失败', 'warn');
      } else if (showProgress && j.ok && Array.isArray(j.scenes) && !j.scenes.length) {
        toast('已读取文件夹，但没有找到 Kovaak 的 * Stats.csv；请选择 stats 子文件夹', 'warn');
      }
      await applyLocalPayload(j);
    } catch (e) {
      /* 读盘失败不该影响页面其它部分 */
      markLocalReadFailed('读取本地 stats 失败');
    } finally {
      if (showProgress) stopLocalProgress(true);
    }
  }

  /* 场记页只监听这个事件取本地 stats 快照；不让它自己去重复扫盘。 */
  function emitLiveLocal() {
    try {
      window.dispatchEvent(new CustomEvent('evxl:local', {
        detail: {
          ok: !!(state.local && state.local.ok),
          kovaak: !!(state.local && state.local.kovaak),
          newest: (state.local && state.local.newest) || '',
          bestScope: (state.local && state.local.bestScope) || 'recent',
          scanLimit: (state.local && state.local.scanLimit) || 800,
          scenes: Array.isArray(state.localScenes) ? state.localScenes : [],
          runs: Array.isArray(state.localRuns) ? state.localRuns : []
        }
      }));
    } catch (e) {}
  }

  /* 把「一份 stats 结果」套到页面状态上。桌面端和网页端产物同构，走同一个出口。 */
  async function applyLocalPayload(j) {
    if (!j || !j.ok) {
      /* 读失败/换到无效目录时，旧场景不能继续挂在实时页上冒充当前数据 */
      state.localScenes = [];
      state.localRuns = [];
      try { clearLocalOverlay(true); } catch (e) {}
      state.local = { ok: false, reason: (j && j.hint) || '读取失败' };
      paintLocalSettings();
      paintLocalPick();
      paintRecLight();
      emitLiveLocal();
      return;
    }
    if (!Array.isArray(j.scenes)) {
      markLocalReadFailed('读取结果不完整');
      return;
    }
    /* 读盘是异步的：扫描过程中切了账号，旧号的结果不能落到新号上 */
    const ownerNow = localOwnerId();
    const currentNow = String((state.cfg && state.cfg.playerId) || '');
    if (ownerNow && currentNow && String(ownerNow) !== currentNow) {
      state.localScenes = [];
      state.localRuns = [];
      try { clearLocalOverlay(true); } catch (e) {}
      state.local = { ok: false, reason: '扫描期间已切换账号' };
      emitLiveLocal();
      return;
    }
    const prevScenes = Array.isArray(state.localScenes) ? state.localScenes : [];
    const ownerId = localOwnerId();
    const hadLocal = !!(state.local && state.local.ok && state.local.ownerId === ownerId);
    if (!j.scenes.length) {
      /* 目录里一局都没有（刚清过 stats）：把上一轮盖上去的本地分也退掉 */
      clearLocalOverlay();
      state.localScenes = [];
      state.localRuns = [];
      state.local = {
        ok: true, dir: j.dir, total: j.total, scanned: j.scanned,
        bestScope: j.bestScope || 'recent', scanLimit: j.scanLimit || 800,
        scenes: 0, hit: 0, changed: 0, newest: j.newest, kovaak: !!j.kovaak, at: new Date().toISOString(),
        ownerId
      };
      paintLocalSettings();
      paintLocalPick();
      paintRecLight();
      startLocalWatch();
      trayUpdate();
      emitLiveLocal();
      return;
    }
    if (!state.scenarios || !state.scenarios.length) { try { await ensureScenarios(); } catch (e) {} }

    /* 从干净基线开始算：上一轮的本地覆盖先退回远端原值，
       否则每 4 秒轮询一次，本地分会被当成"远端分"反复叠加，overlay 也越记越错。 */
    clearLocalOverlay(true);

    const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const idByName = new Map();
    for (const s of state.scenarios || []) idByName.set(norm(s.name), s.leaderboardId);
    if (!state.scoreById) state.scoreById = new Map();

    let hit = 0, changed = 0;
    const touched = new Map();
    /* 记下被本地分数盖掉的原值（远端分数），切号/重读时按这张表退回 */
    const overlay = { ids: new Map(), rows: new Map() };
    for (const it of j.scenes) {
      const id = idByName.get(norm(it.name));
      if (!id) continue;
      hit++;
      const cur = state.scoreById.get(id);
      if (it.best != null && (cur == null || it.best > cur)) {
        overlay.ids.set(id, { had: cur != null, score: cur });
        state.scoreById.set(id, it.best);
        touched.set(id, it);
        changed++;
      }
    }
    if (state.results) {
      for (const r of state.results.rows) {
        const v = state.scoreById.get(r.leaderboardId);
        if (v != null && (r.score == null || v > r.score)) {
          overlay.rows.set(r.leaderboardId, { score: r.score, localAt: r.localAt });
          r.score = v;
        }
        if (touched.has(r.leaderboardId)) r.localAt = touched.get(r.leaderboardId).lastAt;
      }
    }
    state.localOverlay = overlay;
    /* 同一天的快照也把本地分并进去：趋势页的场景曲线于是能当晚就看到今天这一局，
       不用等 evxl 明天发版。名次/评分仍来自在线，本地只贡献"每个场景的分数"。 */
    const dayMerged = mergeLocalIntoToday(j);
    /* 训练清单的轮数要逐场景的 today / plays，摘要里没有，得把原始数组留住 */
    state.localScenes = Array.isArray(j.scenes) ? j.scenes : [];
    state.localRuns = Array.isArray(j.runs) ? j.runs : [];
    state.local = {
      ok: true, dir: j.dir, total: j.total, scanned: j.scanned,
      bestScope: j.bestScope || 'recent', scanLimit: j.scanLimit || 800,
      scenes: j.scenes.length, hit, changed, dayMerged, newest: j.newest, kovaak: !!j.kovaak, at: new Date().toISOString(),
      ownerId
    };
    trayNotifyNewLocal(prevScenes, state.localScenes, hadLocal);
    trayUpdate();
    paintLocalSettings();
    paintLocalPick();
    paintRecLight();
    if (changed > 0 || dayMerged > 0) {
      try { renderResults(); renderTrain(); } catch (e) {}
      if (dayMerged > 0 && state.tab === 'hist') { try { renderHistory(); } catch (e) {} }
    }
    /* 打了一局没破 PB 也算一轮，所以轮数必须无条件刷，不能跟着 changed 走 */
    try { paintPlanRounds(); } catch (e) {}
    startLocalWatch();
    emitLiveLocal();
  }

  /** 这一轮读盘里「plays 比上次多的总局数」，用来决定要不要提示一声 */
  /** 把本地场景分数并进「今天」那条历史快照（只并 perScenario，不碰评分与名次）。
      没有今天的条目就跳过 —— 硬造一条 ratings 全空的记录会把趋势线打断。 */
  function mergeLocalIntoToday(j) {
    if (!j || !Array.isArray(j.scenes) || !j.scenes.length) return 0;
    if (!state.history || !state.history.length) return 0;
    const last = state.history[state.history.length - 1];
    const today = C.dayKey(new Date());
    if ((last.day || C.dayKey(new Date(last.t))) !== today) return 0;
    const ps = Object.assign({}, last.perScenario || {});
    let n = 0;
    for (const it of j.scenes) {
      if (it.best == null || !it.name) continue;
      const v = Math.round(it.best * 100) / 100;
      if (ps[it.name] == null || v > ps[it.name]) { ps[it.name] = v; n++; }
    }
    if (!n) return 0;
    last.perScenario = ps;
    last.localAt = j.newest || new Date().toISOString();
    const i = (state.historyAll || []).indexOf(last);
    if (i >= 0) state.historyAll[i] = last;
    persistHistory();
    return n;
  }

  /* 设置页「数据」分组里的本地成绩信息。设置页没渲染时元素不存在，直接跳过。 */
  function paintLocalSettings() {
    const n = $('kv-local-n');
    if (!n) return;
    const L = state.local;
    const P = state.localPick || {};
    if (L && L.ok) n.textContent = L.scenes + ' 个场景 · 命中 ' + L.hit;
    else n.textContent = P.dir ? (P.confirmed ? '已启用' : '待确认') : '未检测到';
    const dir = $('kv-local-dir');
    if (dir) {
      const web = localBackend() === 'web';
      const pre = web ? '浏览器读取 · ' : '';
      dir.textContent = L && L.ok
        ? pre + (L.dir || '')
        : (P.dir ? pre + P.dir : (L && L.reason) || (web ? '还没选择 stats 文件夹' : '没有找到 Kovaak 的 stats 目录'));
      dir.title = dir.textContent;
    }
    const at = $('kv-local-at');
    if (at) at.textContent = L && L.ok && L.newest ? String(L.newest).replace('T', ' ').slice(0, 16) : '—';
    const on = $('local-on');
    if (on) { try { on.checked = localStorage.getItem(LOCAL_KEY) !== '1'; } catch (e) {} }
    const useBtn = $('local-use');
    if (useBtn) useBtn.hidden = !(P.dir && !P.confirmed);
    const note = $('local-note-auto');
    if (note) {
      note.textContent = localBackend() === 'web'
        ? '只读你在浏览器里选中的 stats 文件夹，不上传任何文件；练完一局约 10 秒内自动跳数'
        : '只读 Kovaak 的 stats 文件夹，不改动游戏文件；练完一局约 4 秒内自动跳数';
    }
    /* 归属：本机 stats 属于哪个号。没认领时明确说「未指定」，不假装已对齐。 */
    const own = $('kv-local-owner');
    if (own) {
      const oid = localOwnerId();
      if (oid) {
        own.textContent = acctName(oid);
        own.title = 'SteamID64 ' + oid;
      } else {
        own.textContent = '未指定（多账号需在下方标记）';
        own.title = '';
      }
    }
    /* 隔离提示：正在看别人的号时，把"为什么没在跳数"说清楚，别让人以为坏了 */
    const iso = $('kv-local-iso');
    if (iso) {
      const blocked = localAvailable() && !isOwnerAccount();
      iso.hidden = !blocked;
      if (blocked) {
        const cur = acctName(state.cfg.playerId);
        const owner = localOwnerId();
        iso.textContent = owner
          ? '当前查看的是「' + cur + '」，本地成绩只对齐「' + acctName(owner) + '」。为避免把本机成绩算到别人头上，读盘已自动暂停；切回本人即恢复。'
          : '当前有 ' + (state.accounts || []).length + ' 个账号，还没指定哪一个是「我」。在下方账号列表点 ★ 标记本人后，才会读取本地 stats。';
      }
    }
  }

  function scheduleNext() {
    state.nextSyncAt = Date.now() + SYNC_INTERVAL_MIN * 60000;
    updateFoot();
  }

  /* 探针钩子：只在本地起服务时挂出来，线上（GitHub Pages / Netlify）不挂。
     本地成绩的归属与隔离要靠点十几个账号才能看出来，自动化得有入口。 */
  if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) {
    window.__EVXL_TEST__ = {
      state, applyLocalPayload, clearLocalOverlay, isOwnerAccount, setLocalOwner,
      localOwnerId, mergeLocalIntoToday, renderResults, renderTrain, renderHistory,
      loadLocalScores, paintLocalSettings, paintPlanRounds, setPlanRounds, setPlanMode, planRoundsOf,
      paintRecLight, gotoTrainScene, addToDailyPlan,
      closeMode, setCloseMode, paintCloseMode, setBgMode
    };
  }

  /* ------------------------------------------------------------- Benchmark 分类 */
  function loadBenchPref() {
    try {
      const raw = localStorage.getItem(BM_KEY);
      if (!raw) return;
      const o = JSON.parse(raw);
      if (o && o.name) state.ui.bench.name = o.name;
      if (o && o.diff) state.ui.bench.diff = o.diff;
      if (o && o.mode) state.ui.bench.mode = o.mode;
    } catch (e) {}
  }
  function saveBenchPref() {
    try { localStorage.setItem(BM_KEY, JSON.stringify({ name: state.ui.bench.name, diff: state.ui.bench.diff, mode: state.ui.bench.mode })); } catch (e) {}
  }

  async function ensureBenchDefs() {
    if (state.benchDefs) return state.benchDefs;
    // file:// 下浏览器禁止 fetch 本地 JSON（必然报 CORS），所以直接从 localhost 服务读，别先撞一次
    const tries = [];
    if (location.protocol.startsWith('http')) tries.push('/data/benchmarks.json', 'data/benchmarks.json');
    else tries.push('http://localhost:8787/data/benchmarks.json');
    let lastErr = null;
    for (const u of tries) {
      try {
        const res = await fetch(u, { cache: 'no-cache' });
        if (!res.ok) { lastErr = new Error('HTTP ' + res.status); continue; }
        state.benchDefs = B.normalizeDefs(await res.json());
        state.benchError = null;
        return state.benchDefs;
      } catch (e) { lastErr = e; }
    }
    // 最后兜底：快照里烤好的定义表（file:// 且本地服务没开时也能用）
    // 注意 normalizeDefs 吃的是 { benchmarks: [...] } 这种带键对象，不是裸数组。
    // 这里早先直接传 snap.benchDefs（数组），raw.benchmarks 恒为 undefined，
    // 归一化结果永远是 []，于是 benchmark 视图一点就崩（defs[0] 为 undefined）。
    const snap = await loadSnapshot();
    if (snap && Array.isArray(snap.benchDefs) && snap.benchDefs.length) {
      state.benchDefs = B.normalizeDefs({ benchmarks: snap.benchDefs });
      if (state.benchDefs.length) {
        state.benchError = null;
        return state.benchDefs;
      }
    }
    state.benchError = '读取 benchmark 定义失败：' + (lastErr && lastErr.message ? lastErr.message : lastErr)
      + (location.protocol === 'file:' ? '（file:// 下浏览器禁止读取本地 JSON，请用 启动.bat 打开）' : '');
    return null;
  }

  /** KovaaK 官方 benchmark 接口：自定义代理 → 本地代理 → 直连 → 静态快照 */
  async function kvkProgress(benchmarkId, steamId) {
    const q = `benchmarkId=${encodeURIComponent(benchmarkId)}&steamId=${encodeURIComponent(steamId)}`;
    const snap = await loadSnapshot();
    const mine = snap && snap.bench && snap.bench[steamId];
    const fromSnap = () => {
      if (mine && mine[String(benchmarkId)]) return mine[String(benchmarkId)];
      if (mine) { const err = new Error('SNAPSHOT_MISS'); err.snapshotMiss = true; throw err; }
      return undefined;
    };
    // 已经是快照模式（静态托管 / file://）：直接读快照，不要再去撞 KovaaK 的 CORS
    if (state.api.mode === 'snapshot') {
      const hit = fromSnap();
      if (hit !== undefined) return hit;
    }

    const tries = [];
    const isLocal = location.hostname === 'localhost' || location.hostname === '127.0.0.1' || location.hostname === '[::1]';
    if (state.cfg.proxyUrl) tries.push(state.cfg.proxyUrl.replace(/\/$/, '') + '/kvk/player-progress-rank-benchmark?' + q);
    if (state.api.mode === 'proxy') tries.push((state.api.base || '/api').replace(/\/api$/, '') + '/kvk/player-progress-rank-benchmark?' + q);
    // 同源 / 本地路径只在本地服务上才存在，静态托管上试了只会留一条 404
    if (location.protocol.startsWith('http') && isLocal) tries.push('/kvk/player-progress-rank-benchmark?' + q);
    if (isLocal || !location.protocol.startsWith('http')) tries.push('http://localhost:8787/kvk/player-progress-rank-benchmark?' + q);
    tries.push(KVK_DIRECT + '/player-progress-rank-benchmark?' + q + '&page=0&max=100');
    let lastErr = null;
    let sawNotFound = false;
    for (const u of tries) {
      try {
        const res = await fetch(u, { headers: { accept: 'application/json' }, cache: 'no-store' });
        // 404 有两种可能：这个 benchmark 真的不存在 / 玩家没打过；或者只是这条路径不通。
        // 所以不急着 return，先记下来，试完所有来源再回退快照。
        if (res.status === 404) { sawNotFound = true; continue; }
        if (!res.ok) { lastErr = new Error('HTTP ' + res.status); continue; }
        return await res.json();
      } catch (e) { lastErr = e; }
    }
    // 兜底：静态快照里烤好的档位进度（离线 / GitHub Pages）
    const hit = fromSnap();
    if (hit !== undefined) return hit;
    if (sawNotFound) return null;
    throw lastErr || new Error('无法连接 KovaaK 接口');
  }

  /** 快照里烤了哪些 benchmark（离线模式下用来标注"可用/需代理"） */
  function bakedBenchNames() {
    const snap = window.EVXL_SNAPSHOT;
    if (!snap || !Array.isArray(snap.benchmarks)) return new Set();
    const pid = state.cfg.playerId;
    const mine = snap.bench && snap.bench[pid];
    if (!mine) return new Set();
    const ok = new Set(Object.keys(mine));
    return new Set(snap.benchmarks.filter((b) => (b.difficulties || []).some((d) => ok.has(String(d.id)))).map((b) => b.name));
  }

  async function loadBench(force) {
    const ui = state.ui.bench;
    // ensureBenchDefs 内部全程自吞异常，理论上不抛；但这条 await 一旦 reject，
    // 视图状态已经改成 bench 而 DOM 没重绘，用户看到的就是"点了毫无反应"。
    // 所以在这里兜住，宁可显示一句错误，也不能静默卡死。
    let defs = null;
    try { defs = await ensureBenchDefs(); } catch (e) {
      state.benchError = '读取 benchmark 定义失败：' + (e && e.message ? e.message : e);
    }
    // 空数组也要拦：`!defs` 放行 [] 时，下面 defs[0] 会是 undefined，
    // 渲染时读 .difficulties 直接抛错，视图页签点了就毫无反应。
    if (!defs || !defs.length) { renderTrain(); return; }
    const bench = B.findBenchmark(defs, ui.name) || defs[0];
    if (!bench) { renderTrain(); return; }
    const diff = B.findDifficulty(bench, ui.diff);
    if (!diff) { renderTrain(); return; }
    ui.name = bench.name;
    ui.diff = diff.name;

    const key = `${diff.id}:${state.cfg.playerId}`;
    if (!force && state.benchCache[key]) {
      state.benchTree = state.benchCache[key];
      renderTrain();
      return;
    }
    state.benchLoading = true;
    state.benchError = null;
    renderTrain();
    try {
      const raw = await kvkProgress(diff.id, state.cfg.playerId);
      if (!raw) { state.benchError = `KovaaK 中不存在此 benchmark（ID ${diff.id}）`; state.benchTree = null; }
      else {
        state.benchTree = B.normalizeProgress(raw, diff);
        state.benchCache[key] = state.benchTree;
      }
    } catch (e) {
      state.benchTree = null;
      if (e && e.snapshotMiss) {
        state.benchError = `离线快照中无「${bench.name} · ${diff.name}」的档位数据。`
          + 'KovaaK 的接口只允许它自己的网站调用，浏览器直接访问会被拦。'
          + '想看全部 153 个 benchmark：双击 start.bat 用本地服务打开，或在「设置 → 数据 → 高级排查」里填一个 Cloudflare Worker（见 README）。';
      } else {
        state.benchError = '拉取 KovaaK 数据失败：' + (e && e.message ? e.message : e);
      }
    } finally {
      state.benchLoading = false;
      renderTrain();
    }
  }

  /* ---------------------------------------------------------- 玩家对比（训练页第 5 个子页签） */
  function compareBenchNow() {
    const defs = state.benchDefs || [];
    if (!defs.length) return { bench: null, diff: null };
    const bench = (B && B.findBenchmark && B.findBenchmark(defs, state.ui.bench.name)) || defs[0];
    const diff = bench ? ((B && B.findDifficulty && B.findDifficulty(bench, state.ui.bench.diff)) || (bench.difficulties && bench.difficulties[0]) || null) : null;
    return { bench, diff };
  }

  let cmpEnsureT = 0;
  function kickCompareEnsure() {
    if (state.ui.train.view !== 'compare') return;
    if (cmpEnsureT) return;
    cmpEnsureT = setTimeout(async () => {
      cmpEnsureT = 0;
      if (state.ui.train.view !== 'compare') return;
      let defs = state.benchDefs;
      if ((!defs || !defs.length) && !state.benchError) {
        try { defs = await ensureBenchDefs(); } catch (e) {}
      }
      if (state.ui.train.view !== 'compare') return;
      if (!defs || !defs.length) {
        if (!state.benchError) state.benchError = '读取 benchmark 定义失败';
        renderTrain();
        return;
      }
      const now = compareBenchNow();
      if (now.bench && now.diff) {
        let changed = false;
        if (state.ui.bench.name !== now.bench.name) { state.ui.bench.name = now.bench.name; changed = true; }
        if (state.ui.bench.diff !== now.diff.name) { state.ui.bench.diff = now.diff.name; changed = true; }
        if (changed) saveBenchPref();
      }
      if (!state.benchTree && !state.benchLoading && !state.benchError) loadBench(false);
      const c = state.compare;
      if (c && c.player && !c.tree && !c.loading && !c.error) loadCompareBench(false);
      if (c && c.player && !c.profile && !c.profileLoading && !c.profileError) loadCompareProfile(false);
      if (c && !c.player && (c.tree || c.error || c.loading || c.key)) {
        c.gen = (c.gen || 0) + 1;
        c.tree = null; c.key = ''; c.loading = false; c.error = ''; c.failedKey = '';
        resetCompareProfileState(c);
        renderTrain();
      }
    }, 0);
  }

  /** 对比子页签的旧版壳：只提供 .tv[data-view="compare"] 桥与隐藏宿主；可见内容由 marathon.js 读 state 渲染 */
  function renderTrainCompareShell() {
    const host = $('scr-train');
    if (!host) return;
    host.innerHTML = `${trainHead('训练 · 玩家对比', 'TRAINING', '同一套 Benchmark 档位，逐场景对比你与另一名玩家')}
      <div class="panel"><div class="empty">正在准备玩家对比…</div></div>`;
    if (!window.EVXL_LEADERBOARD) {
      loadLeaderboard().then((d) => {
        if (d && state.ui.train.view === 'compare' && state.tab === 'train') renderTrain();
      });
    }
    kickCompareEnsure();
  }

  async function loadCompareBench(force) {
    const c = state.compare;
    if (!c) return;
    const p = c.player;
    if (!p || !p.playerId) {
      c.gen = (c.gen || 0) + 1;
      c.tree = null; c.key = ''; c.loading = false; c.error = ''; c.failedKey = '';
      if (state.ui.train.view === 'compare') renderTrain();
      return;
    }
    let defs = state.benchDefs;
    if ((!defs || !defs.length) && !state.benchError) {
      try { defs = await ensureBenchDefs(); } catch (e) {}
    }
    if (state.ui.train.view !== 'compare') return;
    const now = compareBenchNow();
    const bench = now.bench, diff = now.diff;
    if (!bench || !diff) {
      c.loading = false; c.tree = null;
      renderTrain();
      return;
    }
    const key = `${diff.id}:${p.playerId}`;
    if (!force && c.key === key && c.tree) return;
    if (!force && c.key === key && c.loading) return;
    if (!force && c.failedKey === key && c.error) return;
    if (!force && state.benchCache[key]) {
      c.tree = state.benchCache[key]; c.key = key; c.loading = false; c.error = ''; c.failedKey = '';
      renderTrain();
      return;
    }
    const seq = (c.gen = (c.gen || 0) + 1);
    c.key = key; c.loading = true; c.error = ''; c.tree = null;
    renderTrain();
    try {
      const raw = await kvkProgress(diff.id, p.playerId);
      if (seq !== c.gen) return;
      if (!raw) {
        c.tree = null; c.failedKey = key;
        if (state.api.mode === 'snapshot') {
          c.error = `离线快照里只保存了你自己账号的进度，读不到「${p.name || p.playerId}」的 Benchmark 数据。连上在线接口，或在「设置 → 数据」里配置代理后再试。`;
        } else {
          c.error = `KovaaK 里查不到「${p.name || p.playerId}」在 ${bench.name} · ${diff.name} 的成绩。确认对方打过这个 Benchmark，或稍后重试。`;
        }
      } else {
        c.tree = B.normalizeProgress(raw, diff);
        state.benchCache[key] = c.tree;
        c.failedKey = '';
      }
    } catch (e) {
      if (seq !== c.gen) return;
      c.tree = null; c.failedKey = key;
      if ((e && e.snapshotMiss) || state.api.mode === 'snapshot') {
        c.error = `离线快照里只保存了你自己账号的进度，读不到「${p.name || p.playerId}」的 Benchmark 数据。连上在线接口，或在「设置 → 数据」里配置代理后再试。`;
      } else {
        c.error = `读取对方 Benchmark 数据失败：${(e && e.message) ? e.message : e}`;
      }
    } finally {
      if (seq === c.gen) {
        c.loading = false;
        if (state.ui.train.view === 'compare') renderTrain();
      }
    }
  }

  function resetCompareProfileState(c) {
    if (!c) return;
    c.profileGen = (c.profileGen || 0) + 1;
    c.profile = null; c.profileKey = ''; c.profileLoading = false; c.profileError = ''; c.profileFailedKey = '';
  }

  /** 读取对比玩家的 EVXL 全站资料（7 项能力 kinds）；与 Benchmark 独立，失败不伪造数据。
      注意：apiGetSoft 在快照模式会按当前账号的 playerId 取值，不能用来读对方，必须先挡掉 snapshot。 */
  async function loadCompareProfile(force) {
    const c = state.compare;
    if (!c) return;
    const p = c.player;
    if (!p || !p.playerId) {
      resetCompareProfileState(c);
      if (state.ui.train.view === 'compare') renderTrain();
      return;
    }
    const key = String(p.playerId);
    if (!force && c.profileKey === key && c.profile) return;
    if (!force && c.profileKey === key && c.profileLoading) return;
    if (!force && c.profileFailedKey === key && c.profileError) return;
    const seq = (c.profileGen = (c.profileGen || 0) + 1);
    c.profileKey = key; c.profileLoading = true; c.profileError = ''; c.profile = null; c.profileFailedKey = '';
    if (state.ui.train.view === 'compare') renderTrain();
    try {
      if (!state.api || !state.api.base || state.api.mode === 'snapshot') {
        c.profileFailedKey = key;
        c.profileError = '离线快照里只有你自己的 EVXL 资料，读不到对方的七项能力。连上在线接口，或在「设置 → 数据」里配置代理后再试。';
      } else {
        const raw = await Promise.race([
          apiGetSoft(`/ratings/${state.cfg.game || 'kovaaks'}/player`, { playerId: key }),
          new Promise((resolve) => setTimeout(() => resolve(null), 5000))
        ]);
        if (seq !== c.profileGen) return;
        if (!raw) {
          c.profileFailedKey = key;
          c.profileError = '没读到对方的 EVXL 玩家资料（可能还没被 EVXL 评分收录，或接口暂时不可用）。';
        } else {
          const np = C.normalizePlayer(raw);
          const kinds = (np && Array.isArray(np.kinds)) ? np.kinds.filter((k) => k && k.name) : [];
          if (!kinds.length) {
            c.profileFailedKey = key;
            c.profileError = '对方的 EVXL 资料里还没有七项能力数据（可能还没被评分收录）。';
          } else {
            c.profile = { playerId: key, name: (np && np.name) || p.name || '', kinds };
            c.profileFailedKey = ''; c.profileError = '';
          }
        }
      }
    } catch (e) {
      if (seq !== c.profileGen) return;
      c.profileFailedKey = key;
      c.profileError = '读取对方 EVXL 七项能力失败：' + ((e && e.message) ? e.message : e);
    } finally {
      if (seq === c.profileGen) {
        c.profileLoading = false;
        if (state.ui.train.view === 'compare') renderTrain();
      }
    }
  }

  async function compareAddKnown(input) {
    const p = input || {};
    const id = String(p.playerId || p.id || '').trim();
    if (!/^\d{5,20}$/.test(id)) throw new Error('不是有效的 SteamID64');
    if (String(id) === String(state.cfg.playerId)) {
      toast('这就是你当前账号，换一名玩家');
      return { ok: false, error: 'self' };
    }
    const name = String(p.name || '').trim() || ('玩家 ' + id.slice(-6));
    state.compare.gen = (state.compare.gen || 0) + 1;
    state.compare.player = {
      playerId: id, name,
      source: String(p.source || 'manual'),
      rank: (p.rank == null || !Number.isFinite(Number(p.rank))) ? null : Number(p.rank)
    };
    saveComparePlayer();
    state.compare.tree = null; state.compare.key = ''; state.compare.loading = false; state.compare.error = ''; state.compare.failedKey = '';
    resetCompareProfileState(state.compare);
    if (state.ui.train.view !== 'compare') { state.ui.train.view = 'compare'; saveUi(); }
    renderTrain();
    loadCompareBench(false);
    loadCompareProfile(false);
    return { ok: true, player: state.compare.player };
  }

  async function compareAddManual(raw) {
    const text = String(raw == null ? '' : raw).trim();
    if (!text) { toast('先填 SteamID64、昵称或主页链接'); return { ok: false, error: 'empty' }; }
    let id = '';
    try { id = await resolvePlayerRef(text); }
    catch (e) { toast('没查到：' + ((e && e.message) || e)); return { ok: false, error: (e && e.message) || String(e) }; }
    if (!id) return { ok: false, canceled: true };
    let nm = '';
    const isId = /^\d{17}$/.test(text);
    const isLink = /^https?:\/\//i.test(text) || text.indexOf('/') >= 0;
    if (!isId && !isLink && !/^\d+$/.test(text)) nm = text;
    if (state.api && state.api.base && state.api.mode !== 'snapshot') {
      try {
        const pr = await Promise.race([
          apiGetSoft(`/ratings/${state.cfg.game}/player`, { playerId: id }).catch(() => null),
          new Promise((r) => setTimeout(() => r(null), 1200))
        ]);
        const wrong = pr && pr.playerId && String(pr.playerId) !== String(id);
        const found = !wrong && pr && (pr.name || (pr.player && pr.player.name));
        if (found) nm = String(found);
      } catch (e) {}
    }
    const res = await compareAddKnown({ playerId: id, name: nm || ('玩家 ' + String(id).slice(-6)), source: 'manual' });
    if (res && res.ok) toast('已加入对比 · ' + state.compare.player.name);
    return res;
  }

  function compareRemove() {
    const c = state.compare;
    if (!c) return;
    c.gen = (c.gen || 0) + 1;
    c.player = null; c.tree = null; c.key = ''; c.loading = false; c.error = ''; c.failedKey = '';
    resetCompareProfileState(c);
    saveComparePlayer();
    renderTrain();
  }

  function compareRetry() {
    state.ui.train.view = 'compare'; saveUi();
    state.benchTree = null; state.benchError = null; state.benchLoading = false;
    const c = state.compare;
    c.gen = (c.gen || 0) + 1;
    c.tree = null; c.key = ''; c.error = ''; c.failedKey = ''; c.loading = false;
    resetCompareProfileState(c);
    renderTrain();
    loadBench(true);
    loadCompareBench(true);
    loadCompareProfile(true);
  }

  async function compareSetBench(name, diffName) {
    let defs = state.benchDefs;
    if ((!defs || !defs.length) && !state.benchError) {
      try { defs = await ensureBenchDefs(); } catch (e) {}
    }
    const ui = state.ui.bench;
    if (name) ui.name = name;
    if (diffName) ui.diff = diffName;
    const now = compareBenchNow();
    if (now.bench) ui.name = now.bench.name;
    if (now.diff) ui.diff = now.diff.name;
    saveBenchPref();
    state.benchTree = null; state.benchError = null; state.benchLoading = false;
    const c = state.compare;
    c.gen = (c.gen || 0) + 1;
    c.tree = null; c.key = ''; c.error = ''; c.failedKey = ''; c.loading = false;
    if (state.ui.train.view !== 'compare') { state.ui.train.view = 'compare'; saveUi(); }
    renderTrain();
    loadCompareBench(false);
    loadBench(false);
  }

  function openTrainCompare() {
    state.ui.train.view = 'compare';
    saveUi();
    if (!state.benchTree && !state.benchLoading && !state.benchError) loadBench(false);
    if (state.compare && state.compare.player && !state.compare.profile && !state.compare.profileLoading && !state.compare.profileError) loadCompareProfile(false);
    renderTrain();
    return true;
  }

  const PLAY_SVG = '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 1l7 4-7 4z"/></svg>';

  function playBtn(url, label, large) {
    if (!url) return '';
    return `<a class="play${large ? ' is-lg' : ''}" href="${esc(url)}" title="${esc(label)}" aria-label="${esc(label)}">${PLAY_SVG}${large ? `<span>${esc(label)}</span>` : ''}</a>`;
  }

  function tierBar(sc, names, diff) {
    const maxes = sc.maxes || [];
    if (!maxes.length) return '<div class="tierbar is-idle"></div>';
    const n = maxes.length;
    const idx = Math.max(0, Math.min(n, Number(sc.tier && sc.tier.idx) || 0));
    const prog = Math.max(0, Math.min(1, Number(sc.tier && sc.tier.progress) || 0));
    const p = ((Math.max(0, idx - 1) + prog) / n) * 100;
    const hc = B.rankColor(diff, names, idx > 0 ? idx : 1);
    const idle = sc.played === false || sc.score == null;
    const full = !idle && (!!(sc.tier && sc.tier.isMax) || p >= 99.9);
    const t = Math.max(0, Math.min(1, p / 100));
    const cells = Array.from({ length: n }, (_, i) => {
      const f = full ? 1 : Math.max(0, Math.min(1, (t - i / n) * n));
      const cur = !full && f > 0 && f < 1;
      return `<i class="cell${cur ? ' is-cur' : ''}" style="--c:${esc(B.rankColor(diff, names, i + 1))};--f:${f.toFixed(4)}"><b></b></i>`;
    }).join('');
    const tierName = (sc.tier && sc.tier.name) || 'No Rank';
    const next = sc.tier ? sc.tier.next : null;
    const title = `${tierName} · ${fmtScore(sc.tier && sc.tier.cur)}` + (next == null ? ' · MAX' : ` → ${fmtScore(next)}`);
    return `<div class="tierbar${idle ? ' is-idle' : ''}${full ? ' is-full' : ''}" style="--p:${p.toFixed(2)}%;--hc:${esc(hc)}" title="${esc(title)}">
      <span class="rail">${cells}</span>
      <span class="head"></span>
    </div>`;
  }

  function scenarioRow(sc, names, diff) {
    const gap = sc.tier.gap != null && sc.tier.gap > 0
      ? `差 <b>${fmtScore(sc.tier.gap)}</b> → ${esc(sc.tier.name === 'No Rank' ? names[1] || '下一档' : names[sc.tier.idx + 1] || '下一档')}`
      : (sc.tier.isMax ? '<span style="color:var(--up)">已到顶</span>' : '—');
    return `<div class="sc-row${sc.played ? '' : ' is-unplayed'}">
      ${playBtn(sc.playUrl, '在 KovaaK\'s 中打开 ' + sc.name)}
      <div class="nm is-copy" data-act="copy" data-copy="${esc(sc.name)}" title="${esc(nameTip(sc.name))}">${esc(sc.name)}</div>
      <div class="sc">${sc.played ? fmtScore(sc.score) : '未打'}</div>
      ${tierBar(sc, names, diff)}
      <div class="gap">${gap}</div>
    </div>`;
  }

  function fmtScore(v) {
    if (v == null) return '—';
    const n = Number(v);
    if (!isFinite(n)) return '—';
    if (Math.abs(n) >= 1000) return Math.round(n).toLocaleString();
    return n.toLocaleString(undefined, { maximumFractionDigits: 2 });
  }

  /* ---------------------------------------------------------- 训练页：技能领域 */
  /* 训练页三种视图的切换：原来是右上角三个灰字小板，第一眼完全看不出这是页级切换。
     改成标题下的整条三栏标签，当前项实心冰蓝、深色字，一眼“我在这、能切”。 */
  function trainViewBar() {
    const v = state.ui.train.view === 'bench' ? 'bench' : state.ui.train.view === 'track' ? 'track' : state.ui.train.view === 'plan' ? 'plan' : state.ui.train.view === 'compare' ? 'compare' : 'skills';
    const tab = (id, k, s) => `<button data-act="train-view" data-view="${id}" class="tv${v === id ? ' is-on' : ''}" role="tab" aria-selected="${v === id}">
        <span class="tv-k">${k}</span><span class="tv-s">${s}</span>
      </button>`;
    return `<div class="train-views" role="tablist" aria-label="训练视图">
      ${tab('track', 'Benchmark', 'BENCH')}
      ${tab('bench', '档位诊断', 'DIAG')}
      ${tab('skills', '按技能领域', 'AREA')}
      ${tab('plan', '按提升计划', 'PLAN')}
      ${tab('compare', '玩家对比', 'COMPARE')}
    </div>`;
  }

  /* 标题与视图页签原来是上下两行（页签还居中），白白吃掉 91px。
     合并成一行：标题左、页签右，窄屏再堆叠。三种视图共用。 */
  function trainHead(title, en, note) {
    return `<div class="train-head">
      <div class="section-head">
        <div class="section-title"><h2>${title}</h2><span class="en">${en}</span></div>
        ${note ? `<div class="section-note">${note}</div>` : ''}
      </div>
      ${trainViewBar()}
    </div>`;
  }

  /* -------------------------------------------------- 今日训练清单 */
  const PLAN_DONE_KEY = 'evxl.planDone.v1';
  const PLAN_META_KEY = 'evxl.planMeta.v1';
  const PLAN_MANUAL_KEY = 'evxl.planManual.v1';

  function loadPlanDone() {
    try { const o = JSON.parse(localStorage.getItem(PLAN_DONE_KEY) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; }
  }
  function savePlanDone() {
    try { localStorage.setItem(PLAN_DONE_KEY, JSON.stringify(state.planDone)); } catch (e) {}
  }
  function planDoneKey() {
    const p = state.player;
    const id = p ? (p.playerId || p.id || 'anon') : 'anon';
    return id + '|' + (C.dayKey(new Date()) || '');
  }
  function planDoneList() {
    const v = state.planDone[planDoneKey()];
    return Array.isArray(v) ? v : [];
  }

  /* ── 每日清单配置 ──────────────────────────────────────────────────
     清单原本完全由 dailyPlan() 每天重算，用户删一个明天又回来。所以这里加「锁定」：
     只要对今天这份清单做过任何手动编辑（增、删、改轮数、调顺序），locked = true，
     当天就按 list 原样渲染，不再重算；次日 key 换了，自然回到自动。
     归零口径 global mode：
       daily  —— 按自然日算，today 字段直接来自 stats 文件名日期
       manual —— 不自动归零，从设定基线那一刻的 plays 起算差值 */
  function loadPlanMeta() {
    try {
      const o = JSON.parse(localStorage.getItem(PLAN_META_KEY) || '{}');
      return {
        mode: o.mode === 'manual' ? 'manual' : 'daily',
        days: (o.days && typeof o.days === 'object') ? o.days : {}
      };
    } catch (e) { return { mode: 'daily', days: {} }; }
  }
  function savePlanMeta() {
    try {
      /* 只留最近 10 天，别让本地存储无限长 */
      const keys = Object.keys(state.planMeta.days);
      if (keys.length > 10) keys.sort().slice(0, keys.length - 10).forEach((k) => delete state.planMeta.days[k]);
      localStorage.setItem(PLAN_META_KEY, JSON.stringify(state.planMeta));
    } catch (e) {}
  }
  function loadPlanManual() {
    try { const o = JSON.parse(localStorage.getItem(PLAN_MANUAL_KEY) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; }
  }
  function savePlanManual() {
    try { localStorage.setItem(PLAN_MANUAL_KEY, JSON.stringify(state.planManual)); } catch (e) {}
  }
  function planDay() {
    const k = planDoneKey();
    const d = state.planMeta.days[k];
    if (!d || typeof d !== 'object') {
      state.planMeta.days[k] = { locked: false, list: [], rounds: {}, base: {} };
      return state.planMeta.days[k];
    }
    if (!Array.isArray(d.list)) d.list = [];
    if (!d.rounds || typeof d.rounds !== 'object') d.rounds = {};
    if (!d.base || typeof d.base !== 'object') d.base = {};
    return d;
  }
  function planLock() {
    const d = planDay();
    d.locked = true;
    return d;
  }
  const normSceneName = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
  /** 本地 stats 里同一个场景（名字大小写/空白可能有差异） */
  function localSceneOf(name) {
    const list = state.localScenes;
    if (!Array.isArray(list) || !list.length) return null;
    const k = normSceneName(name);
    return list.find((s) => normSceneName(s.name) === k) || null;
  }
  const PLAN_ROUND_DEFAULT = 3;
  function planTargetOf(name) {
    const d = planDay();
    const v = Number(d.rounds[name]);
    return v >= 1 && v <= 99 ? Math.round(v) : PLAN_ROUND_DEFAULT;
  }
  /** 某个场景今天（或本轮）打了几局 + 目标几局 */
  function planRoundsOf(name) {
    const d = planDay();
    const target = planTargetOf(name);
    const sc = localSceneOf(name);
    let auto = 0;
    if (sc) {
      if (state.planMeta.mode === 'manual') {
        const base = Number(d.base[name]);
        auto = Number.isFinite(base) ? Math.max(0, (Number(sc.plays) || 0) - base) : 0;
      } else {
        auto = Number(sc.today) || 0;
      }
    }
    const manual = Number(state.planManual[planDoneKey() + '|' + name]) || 0;
    return { done: auto + manual, target, auto, manual, hasLocal: !!sc };
  }
  /** manual 模式下给还没设过基线的场景补一条，从「现在」开始数 */
  function planEnsureBase(names) {
    if (state.planMeta.mode !== 'manual') return;
    const d = planDay();
    let dirty = false;
    for (const n of names || []) {
      const sc = localSceneOf(n);
      if (sc && d.base[n] == null) { d.base[n] = Number(sc.plays) || 0; dirty = true; }
    }
    if (dirty) savePlanMeta();
  }

  /* ── 清单编辑动作 ─────────────────────────────────────────────────── */
  function planCurrentList() {
    const d = planDay();
    return (d.list.length ? d.list : (state.planItems || [])).slice();
  }
  function setPlanRounds(name, n) {
    const d = planLock();
    d.rounds[name] = Math.max(1, Math.min(99, Math.round(Number(n)) || PLAN_ROUND_DEFAULT));
    if (state.planMeta.mode === 'manual') {
      const sc = localSceneOf(name);
      if (sc && d.base[name] == null) d.base[name] = Number(sc.plays) || 0;
    }
    savePlanMeta();
    renderTrain();
    toast('目标轮数已设为 ' + d.rounds[name] + ' 轮', 'ok');
  }
  function bumpPlanRound(name) {
    const k = planDoneKey() + '|' + name;
    state.planManual[k] = (Number(state.planManual[k]) || 0) + 1;
    savePlanManual();
    paintPlanRounds();
    toast('+1 轮 · ' + name, 'ok');
  }
  function resetPlanRound(name) {
    const k = planDoneKey() + '|' + name;
    delete state.planManual[k];
    const d = planDay();
    const sc = localSceneOf(name);
    if (sc) d.base[name] = Number(sc.plays) || 0;
    savePlanManual();
    savePlanMeta();
    renderTrain();
    toast('已重置本轮计数 · ' + name, '');
  }
  function removeFromDailyPlan(name) {
    const d = planLock();
    d.list = planCurrentList().filter((n) => n !== name);
    if (!d.list.length) {
      /* 删空就等于放弃今天这份人工清单，回到自动生成 */
      d.locked = false;
      savePlanMeta();
      renderTrain();
      toast('清单已清空，已恢复自动生成', '');
      return;
    }
    savePlanMeta();
    renderTrain();
    toast('已从今日清单移除 · ' + name, '');
  }
  function addToDailyPlan(name) {
    const d = planLock();
    const list = planCurrentList();
    if (list.indexOf(name) >= 0) { toast('已经在今日清单里了'); return; }
    if (list.length >= 12) { toast('今日清单最多 12 个', 'warn'); return; }
    list.push(name);
    d.list = list;
    savePlanMeta();
    renderTrain();
    toast('已加入今日清单 · ' + name, 'ok');
  }
  function setPlanMode(mode) {
    state.planMeta.mode = mode === 'manual' ? 'manual' : 'daily';
    if (state.planMeta.mode === 'manual') {
      /* 切过来的这一刻就是基线：以后只数 plays 的增量 */
      const d = planDay();
      for (const n of (state.planItems || [])) {
        const sc = localSceneOf(n);
        if (sc) d.base[n] = Number(sc.plays) || 0;
      }
    }
    savePlanMeta();
    renderTrain();
    toast(state.planMeta.mode === 'manual' ? '轮数不再自动归零 · 从此刻开始累计' : '轮数按自然日归零', 'ok');
  }

  /** 只改轮数那几个格子，不整页重渲染 —— 本地 stats 每 4 秒来一次，不能把滚动位置和点选打断 */
  function paintPlanRounds() {
    trayUpdate();
    const rows = document.querySelectorAll('#scr-train .dp-row[data-name]');
    if (!rows.length) return;
    rows.forEach((row) => {
      const name = row.dataset.name;
      const box = row.querySelector('.dp-rounds');
      if (!box) return;
      const rd = planRoundsOf(name);
      const pct = Math.min(100, Math.round((rd.done / rd.target) * 100));
      const bar = box.querySelector('.dp-bar > i');
      if (bar) bar.style.width = pct + '%';
      const b = box.querySelector('b');
      if (b) b.textContent = String(rd.done);
      const em = box.querySelector('em');
      if (em) em.textContent = '/' + rd.target;
      const full = rd.done >= rd.target;
      box.classList.toggle('is-full', full);
      row.classList.toggle('is-round-full', full);
      if (full && !row.classList.contains('is-done')) {
        row.classList.add('is-done');
        const bx = row.querySelector('.dp-box');
        if (bx) bx.textContent = '✓';
      }
    });
    /* 头部总数 */
    const items = state.planItems || [];
    const doneList = planDoneList();
    let doneN = 0, rdDone = 0, rdAll = 0;
    for (const n of items) {
      const rd = planRoundsOf(n);
      const isDone = doneList.indexOf(n) >= 0 || rd.done >= rd.target;
      if (isDone) doneN++;
      rdDone += Math.min(rd.done, rd.target);
      rdAll += rd.target;
    }
    const host = document.querySelector('#scr-train .dp-prog');
    if (host) {
      const bar = host.querySelector('.dp-prog-bar > i');
      if (bar) bar.style.width = (items.length ? Math.round((doneN / items.length) * 100) : 0) + '%';
      const tt = host.querySelector('.dp-prog-t');
      if (tt) tt.innerHTML = `${doneN}/${items.length} 项 · <b>${rdDone}</b>/${rdAll} 轮`;
      host.title = `练完 ${doneN}/${items.length} 项 · ${rdDone}/${rdAll} 轮`;
    }
  }

  /* ── 添加项目：一个带搜索的浮层 ──────────────────────────────────── */
  function planPickerClose() {
    const b = document.querySelector('.plan-pick');
    if (b) b.remove();
  }
  function openPlanPicker() {
    planPickerClose();
    const all = (state.results && state.results.rows) || [];
    if (!all.length) { toast('还没有成绩数据', 'warn'); return; }
    const inList = new Set(planCurrentList());
    const box = el('div', 'plan-pick');
    box.innerHTML = `
      <div class="pp-head"><b>添加项目</b><button type="button" class="pp-x" data-pp="close" aria-label="关闭">✕</button></div>
      <input class="pp-in" type="search" placeholder="搜索场景名…" autocomplete="off" />
      <div class="pp-list"></div>`;
    document.body.appendChild(box);
    box.style.left = Math.max(12, Math.round((window.innerWidth - 400) / 2)) + 'px';
    box.style.top = Math.max(12, Math.round(window.innerHeight * 0.1)) + 'px';
    const listEl = box.querySelector('.pp-list');
    const paint = (q) => {
      const k = normSceneName(q);
      const rows = all
        .filter((r) => r && r.name && (!k || normSceneName(r.name).indexOf(k) >= 0))
        .slice(0, 60);
      listEl.innerHTML = rows.length
        ? rows.map((r) => {
            const has = inList.has(r.name);
            return `<button type="button" class="pp-i${has ? ' is-in' : ''}" data-name="${esc(r.name)}"${has ? ' disabled' : ''}>
              <span class="pp-nm">${esc(r.name)}</span>
              <span class="pp-tp">${r.topPercent != null ? 'Top ' + C.fmtPct(r.topPercent) : ''}</span>
            </button>`;
          }).join('')
        : '<div class="pp-empty">没有匹配的场景</div>';
    };
    paint('');
    box.querySelector('.pp-in').addEventListener('input', (ev) => paint(ev.target.value));
    box.addEventListener('click', (ev) => {
      if (ev.target.closest('[data-pp="close"]')) { planPickerClose(); return; }
      const it = ev.target.closest('.pp-i');
      if (!it || it.hasAttribute('disabled')) return;
      addToDailyPlan(it.dataset.name);
      planPickerClose();
    });
    /* 点空白关掉；Esc 也关 */
    setTimeout(() => {
      const away = (ev) => {
        if (!document.querySelector('.plan-pick')) { document.removeEventListener('pointerdown', away, true); return; }
        if (box.contains(ev.target)) return;
        planPickerClose();
        document.removeEventListener('pointerdown', away, true);
      };
      document.addEventListener('pointerdown', away, true);
    }, 0);
    document.addEventListener('keydown', function esc(ev) {
      if (ev.key === 'Escape') { planPickerClose(); document.removeEventListener('keydown', esc); }
    });
    setTimeout(() => { try { box.querySelector('.pp-in').focus(); } catch (e) {} }, 30);
  }

  /** 自定义轮数：不用 window.prompt（Tauri/WebView2 里可能直接返回 null） */
  function promptPlanRounds(name) {
    planPickerClose();
    const cur = planTargetOf(name);
    const box = el('div', 'plan-pick is-narrow');
    box.innerHTML = `
      <div class="pp-head"><b>目标轮数</b><button type="button" class="pp-x" data-pp="close" aria-label="关闭">✕</button></div>
      <div class="pp-body">
        <input class="pp-num" type="number" min="1" max="99" step="1" value="${cur}" />
        <span class="pp-unit">轮</span>
        <button type="button" class="pp-ok" data-pp="ok">确定</button>
      </div>
      <div class="pp-tip">${esc(name)}</div>`;
    document.body.appendChild(box);
    box.style.left = Math.max(12, Math.round((window.innerWidth - 320) / 2)) + 'px';
    box.style.top = Math.max(12, Math.round(window.innerHeight * 0.18)) + 'px';
    const input = box.querySelector('.pp-num');
    const commit = () => {
      const v = Number(input.value);
      if (!(v >= 1 && v <= 99)) { toast('轮数要在 1–99 之间', 'warn'); return; }
      planPickerClose();
      setPlanRounds(name, v);
    };
    box.addEventListener('click', (ev) => {
      if (ev.target.closest('[data-pp="close"]')) { planPickerClose(); return; }
      if (ev.target.closest('[data-pp="ok"]')) commit();
    });
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') { ev.preventDefault(); commit(); }
      if (ev.key === 'Escape') planPickerClose();
    });
    setTimeout(() => { try { input.focus(); input.select(); } catch (e) {} }, 30);
  }

  function dailyPlanHtml() {
    const p = state.player;
    if (!p) return '';
    const areas = S.areas(p);
    const day = planDay();
    const plan = C.dailyPlan(
      (state.results.rows || []).map((r) => ({
        name: r.name,
        score: r.score != null ? r.score : r.checkedScore,
        topPercent: r.topPercent,
        skills: r.skills
      })),
      areas,
      C.scenarioTrend(state.history),
      { fixed: day.locked && day.list.length ? day.list : null }
    );
    if (!plan.items.length) return '';
    /* 今天的清单第一次算出来后立刻存快照。
       不这么做的话，中途随便哪一局把某个场景的分打高了、权重一变，明天要练的 5 个当场换人 ——
       清单的意义就是"今天练这些"，稳定优先。想重挑就点「重新生成清单」。 */
    if (!day.list.length) {
      day.list = plan.items.map((it) => it.name);
      day.locked = true;
      savePlanMeta();
    }
    state.planItems = plan.items.map((it) => it.name);
    planEnsureBase(state.planItems);
    const done = planDoneList();
    const rowsData = plan.items.map((it) => {
      const rd = planRoundsOf(it.name);
      const marked = done.indexOf(it.name) >= 0;
      const full = rd.done >= rd.target;
      return { it, rd, marked, isDone: marked || full, full };
    });
    const doneN = rowsData.filter((x) => x.isDone).length;
    const roundDone = rowsData.reduce((a, x) => a + Math.min(x.rd.done, x.rd.target), 0);
    const roundAll = rowsData.reduce((a, x) => a + x.rd.target, 0);
    const pctItems = plan.items.length ? Math.round((doneN / plan.items.length) * 100) : 0;

    const cnOf = (id) => {
      const a = areas.find((x) => x.id === id);
      return a ? (a.cn || a.name) : id;
    };

    const rows = rowsData.map(({ it, rd, isDone, full }) => {
      const hasTarget = it.target != null && it.score != null;
      const barPct = Math.min(100, Math.round((rd.done / rd.target) * 100));
      return `
        <button class="dp-row${isDone ? ' is-done' : ''}${full ? ' is-round-full' : ''}" data-act="plan-done" data-name="${esc(it.name)}" title="单击标记为今日已完成 · 右键改轮数 / 移除">
          <span class="dp-box">${isDone ? '✓' : ''}</span>
          <span class="dp-nm" title="${esc(it.name)}">${esc(it.name)}</span>
          <span class="dp-v">${it.score == null ? '—' : C.fmtNum(it.score)}</span>
          <span class="dp-arrow">${hasTarget ? '→' : ''}</span>
          <span class="dp-t">${hasTarget ? C.fmtNum(it.target) : ''}</span>
          <span class="dp-tag is-${it.tag}">${esc(it.reason)}</span>
          <span class="dp-rounds${full ? ' is-full' : ''}" data-scene="${esc(it.name)}">
            <span class="dp-bar" style="--p:${barPct}%"><i style="width:${barPct}%"></i></span>
            <b>${rd.done}</b><em>/${rd.target}</em>
          </span>
        </button>`;
    }).join('');

    const cnt = { weak: 0, flat: 0, pb: 0 };
    for (const it of plan.items) if (cnt[it.tag] != null) cnt[it.tag]++;
    const wk = plan.weakKinds[0];
    const wa = wk ? areas.find((a) => a.id === wk.id) : null;
    const wkCn = wa ? (wa.cn || wa.name) : (wk ? cnOf(wk.id) : '');
    const wkTop = wa && wa.played && wa.topPercent != null ? C.fmtPct(wa.topPercent) : '';
    const modeCn = state.planMeta.mode === 'manual' ? '不自动归零' : '每日归零';

    return `
      <div class="panel daily-plan">
        <div class="dp-wrap">
          <div class="dp-main">
            <div class="panel-head">
              <div class="panel-title">今日训练清单 · ${plan.items.length} 个</div>
              <div class="panel-tools">
                <div class="dp-prog" title="练完 ${doneN}/${plan.items.length} 项 · ${roundDone}/${roundAll} 轮">
                  <span class="dp-prog-bar" style="--p:${pctItems}%"><i style="width:${pctItems}%"></i></span>
                  <span class="dp-prog-t">${doneN}/${plan.items.length} 项 · <b>${roundDone}</b>/${roundAll} 轮</span>
                </div>
                <button type="button" class="dp-mode" data-act="plan-mode" title="轮数什么时候归零">${modeCn}<span class="dp-caret">▾</span></button>
              </div>
            </div>
            <div class="dp-list">${rows}</div>
          </div>
          <aside class="dp-side">
            <div class="dp-side-h">今天怎么练</div>
            <p class="dp-side-lead">先补短板，再清平台期，最后收 PB</p>
            <dl class="dp-kv">
              <div class="dp-kv-row">
                <dt>最弱领域</dt>
                <dd><b>${esc(wkCn || '—')}</b>${wkTop ? `<i>Top ${esc(wkTop)}</i>` : ''}</dd>
              </div>
              <div class="dp-kv-row">
                <dt>目标</dt>
                <dd>个人最好 +3%</dd>
              </div>
            </dl>
            <p class="dp-mix-line"><span>短板 <b>${cnt.weak}</b></span><span>平台期 <b>${cnt.flat}</b></span><span>破 PB <b>${cnt.pb}</b></span></p>
            <p class="dp-side-foot">轮数按 stats 目录计数；右键改轮数、增删项目</p>
          </aside>
        </div>
      </div>`;
  }

  function renderTrain() {
    trayUpdate();
    const host = $('scr-train');
    if (!host) return;
    if (state.ui.train.view === 'compare') { preserveScroll(() => renderTrainCompareShell()); return; }
    if (state.ui.train.view === 'bench' || state.ui.train.view === 'track') { preserveScroll(() => renderBenchView()); return; }
    if (state.ui.train.view === 'plan') { renderPlanner(); return; }
    preserveScroll(() => { host.innerHTML = skillsTrainHtml(); });
    trayUpdate();
  }

  /** 雷达轴：Top% 越小越强，用 log10(100/Top%) 归一化 */
  function trainAxes(areas) {
    const raw = areas.map((a) => {
      const tp = a.played && a.topPercent != null ? C.clamp(a.topPercent, 1e-4, 100) : 100;
      return Object.assign({}, a, { strength: Math.log10(100 / tp) });
    });
    const max = Math.max(...raw.map((a) => a.strength), 1e-4);
    return raw.map((a) => ({
      id: a.id, name: a.name, cn: a.cn, action: a.action, played: a.played,
      topPercent: a.topPercent, rank: a.rank, population: a.population,
      score: a.played ? a.strength / max : 0
    }));
  }

  function labelName(id) {
    const raw = state.meta && state.meta.labels;
    if (!raw) return id;
    // meta.labels 是数组
    const d = Array.isArray(raw) ? raw.find((x) => x && x.id === id) : raw[id];
    return d && d.name ? d.name : id;
  }

  function boardTags(boards, limit) {
    const list = (boards || []).slice(0, limit || 3);
    return list.map((b) => { const n = labelName(b); return `<span class="tag is-ghost" title="${esc(n)}">${esc(n)}</span>`; }).join('');
  }

  function benchTags(list) {
    return (list || []).slice(0, 2).map((b) => `<span class="tag" title="${esc(b)}">${esc(b)}</span>`).join('');
  }

  /**
   * 行内标签：区域 + 排位板 + Benchmark 全部平铺，不再折叠成 +N。
   * 配合 .nm 改成上下两行（名字一行、标签一行），标签拿到整列宽；
   * 极端多标签时靠 flex-wrap 自然换行，不做计数。
   */
  function sceneTags(area, boards, benchmarks) {
    const items = [];
    if (area) items.push({ cls: 'is-area', text: area.cn || area.short || area.name, tip: '属于 ' + (area.cn || area.name) });
    (boards || []).forEach((b) => { const n = labelName(b); items.push({ cls: 'is-ghost', text: n, tip: n }); });
    (benchmarks || []).forEach((b) => items.push({ cls: '', text: b, tip: b }));
    return items.map((t) => `<span class="tag ${t.cls}" title="${esc(t.tip || t.text)}">${esc(t.text)}</span>`).join('');
  }

  /** 标签行的完整文本：列表里标签收成一行后会被省略，悬停 .tags 仍能看全 */
  function sceneTagTitle(area, boards, benchmarks) {
    const parts = [];
    if (area) parts.push(area.cn || area.short || area.name);
    (boards || []).forEach((b) => parts.push(labelName(b)));
    (benchmarks || []).forEach((b) => parts.push(b));
    return parts.join(' · ');
  }

  /** 跨领域搜索时在行首标出这个场景属于哪个领域（当前领域不标，避免噪音） */
  function areaTag(area) {
    if (!area) return '';
    return `<span class="tag is-area" title="属于 ${esc(area.cn || area.name)}">${esc(area.cn || area.short || area.name)}</span>`;
  }

  /**
   * 提升空间分档 —— 按"当前分数水平"判断，而不是按"能多拿多少积分"。
   *
   * 大 = 分数不够，还得加强练          （Top% > 5%）
   * 中 = 分数及格中上，加把劲可以冲分   （1% < Top% ≤ 5%）
   * 小 = 分数足够高，不用花大把时间练   （Top% ≤ 1%）
   *
   * 例外：Top% 已经 ≤1%（分数够高了），但名次还在前 10 之外 —— 这就是"冲前十"，
   * 想进前十仍然要练，所以单独标出来，不算进"小"。
   *
   * 为什么不用"能多拿的积分"：那衡量的是收益，而用户要看的是"我现在练得够不够"。
   * 一个场景分值再高，你已经打到 Top 0.3% 了，就不该再花时间。
   */
  const GAIN_TIERS = {
    big: { id: 'big', cn: '大', tip: '分数不够，还得加强练' },
    mid: { id: 'mid', cn: '中', tip: '分数及格中上，加把劲可以冲分' },
    small: { id: 'small', cn: '小', tip: '分数足够高，不用花大把时间练' },
    top10: { id: 'top10', cn: '冲前十', tip: '分数够了但名次还在前十外，想进前十仍要练' },
    none: { id: 'none', cn: '—', tip: '无数据' }
  };
  /** Top% 分档阈值：> 5% 算不够，≤ 1% 算足够高 */
  const GAIN_TOP_BIG = 5;
  const GAIN_TOP_SMALL = 1;
  const GAIN_TOP10_RANK = 10;

  /**
   * @param topPercent 当前 Top%（越低越强）
   * @param position   当前名次
   * @param played     是否已打过（未打过的场景一律算"大" —— 完全没练过）
   */
  function gainTier(topPercent, position, played) {
    if (played === false) return Object.assign({ w: 1 }, GAIN_TIERS.big);
    const tp = Number(topPercent);
    if (topPercent == null || !isFinite(tp)) return Object.assign({ w: 0 }, GAIN_TIERS.none);
    const pos = Number(position);
    // 分数已经够高：不用花大把时间 —— 除非名次还在前十外（冲前十例外）
    if (tp <= GAIN_TOP_SMALL) {
      if (isFinite(pos) && pos > GAIN_TOP10_RANK) return Object.assign({ w: 1 }, GAIN_TIERS.top10);
      return Object.assign({ w: 0.18 }, GAIN_TIERS.small);
    }
    if (tp <= GAIN_TOP_BIG) {
      // 1%~5%：越接近 1% 条越短
      const w = (tp - GAIN_TOP_SMALL) / (GAIN_TOP_BIG - GAIN_TOP_SMALL);
      return Object.assign({ w: 0.4 + 0.4 * w }, GAIN_TIERS.mid);
    }
    // >5%：越差条越长
    const w = Math.min(1, 0.8 + (tp - GAIN_TOP_BIG) / 20);
    return Object.assign({ w }, GAIN_TIERS.big);
  }

  function gainCell(topPercent, position, played, detail) {
    const t = gainTier(topPercent, position, played);
    const head = played === false
      ? '尚未记录'
      : topPercent == null ? '—' : 'Top ' + C.fmtPct(topPercent);
    return `<div class="c gain is-${t.id}" title="${esc(t.tip)}${detail ? ' · ' + esc(detail) : ''}">
      <span class="gbar"><i style="width:${(t.w * 100).toFixed(1)}%"></i></span><b>${head}</b><em>${t.cn}</em>
    </div>`;
  }

  function trainRowPlayed(r, area) {
    return `<div class="tr-row" data-lb="${esc(r.leaderboardId)}">
      ${playBtn(B.scenarioUrl(r.name), '在 KovaaK\'s 中打开 ' + r.name)}
      <div class="nm"><span class="n" data-act="copy" data-copy="${esc(r.name)}" title="${esc(nameTip(r.name))}">${esc(r.name)}</span><span class="tags" title="${esc(sceneTagTitle(area, r.boards, r.benchmarks))}">${sceneTags(area, r.boards, r.benchmarks)}</span></div>
      <div class="c">#${C.fmtInt(r.position)}<small>/ ${C.fmtInt(r.players)}</small></div>
      <div class="c">${r.score == null ? '—' : C.fmtNum(r.score)}</div>
      <div class="c">${C.fmtNum(r.careerPoints)}</div>
      ${gainCell(r.topPercent, r.position, true, '打到 Top 1% 还能多拿 ' + (r.gainTop1 > 0 ? '+' + C.fmtNum(r.gainTop1) : '0') + ' 分')}
    </div>`;
  }

  function trainRowUnplayed(r, area) {
    return `<div class="tr-row is-unplayed" data-lb="${esc(r.leaderboardId)}">
      ${playBtn(B.scenarioUrl(r.name), '在 KovaaK\'s 中打开 ' + r.name)}
      <div class="nm"><span class="n" data-act="copy" data-copy="${esc(r.name)}" title="${esc(nameTip(r.name))}">${esc(r.name)}</span><span class="tags" title="${esc(sceneTagTitle(area, r.boards, r.benchmarks))}">${sceneTags(area, r.boards, r.benchmarks)}</span></div>
      <div class="c">${C.fmtInt(r.players)}<small>人完成</small></div>
      <div class="c">${C.fmtNum(r.pointsForFirst)}</div>
      ${gainCell(null, null, false, '打进 Top 1% 约得 +' + C.fmtNum(r.estPoints) + ' 分')}
    </div>`;
  }

  function skillsTrainHtml() {
    const p = state.player;
    if (!p) return emptyState();
    const ui = state.ui.train;
    const areas = S.areas(p);
    if (!areas.length) {
      return `${trainHead('训练 · 按技能领域', 'TRAINING')}
        <div class="panel"><div class="empty">该账号暂无领域数据</div></div>`;
    }
    const weakest = S.weakestArea(areas);
    const kindId = ui.kind && areas.some((a) => a.id === ui.kind) ? ui.kind : (weakest ? weakest.id : areas[0].id);
    const area = areas.find((a) => a.id === kindId);
    const labels = S.labelsFor(state.meta, p, kindId);
    const labelId = ui.label && labels.some((l) => l.id === ui.label) ? ui.label : '';
    const sum = S.kindSummary({
      kindId, labelId: labelId || null,
      results: state.results, scenarios: state.scenarios, scenById: state.scenById,
      upsideById: state.upsideById, cal: state.cal, minPlayers: 300
    });
    const q = (ui.q || '').trim().toLowerCase();
    const wantMode = ui.list === 'unplayed' ? 'unplayed' : 'played';
    const sort = ui.sort;

    /* 搜索框一旦有内容，就跨全部领域找 —— 场景名和领域不是一一对应的
       （例：在「移动」里搜 1wall4，它其实是静态点击的场景）。
       命中数按领域记下来，左侧领域排行用绿色标出"这个领域有你要找的东西"。 */
    const summaryOf = (id, lbl) => S.kindSummary({
      kindId: id, labelId: lbl || null,
      results: state.results, scenarios: state.scenarios, scenById: state.scenById,
      upsideById: state.upsideById, cal: state.cal, minPlayers: 300
    });
    /** 领域 id → 该领域里命中搜索词的条数（只有搜索时才有） */
    let hitAreas = null;
    /** 两种清单各自跨领域命中多少条（去重后），给「没打过 / 已打 · 可冲 PB」两个按钮用 */
    let hitTotals = null;
    let list;
    let listMode = wantMode;
    if (q) {
      hitAreas = new Map();
      hitTotals = { played: 0, unplayed: 0 };
      const seen = { played: new Set(), unplayed: new Set() };
      const both = { played: [], unplayed: [] };
      // 当前领域排最前，保证它的行优先占位
      const order = [area].concat(areas.filter((a) => a.id !== kindId));
      for (const a of order) {
        const s2 = summaryOf(a.id, null);
        let n = 0;
        for (const mode of ['played', 'unplayed']) {
          const rows = s2[mode].filter((r) => r.name.toLowerCase().includes(q));
          n += rows.length;
          for (const r of rows) {
            if (seen[mode].has(r.leaderboardId)) continue;   // 一个场景可能挂多个领域，只留一条
            seen[mode].add(r.leaderboardId);
            hitTotals[mode]++;
            both[mode].push(Object.assign({}, r, { __area: a.id === kindId ? null : a }));
          }
        }
        if (n) hitAreas.set(a.id, n);
      }
      /* 当前清单里一条都没有、但另一个清单里有 → 直接显示另一个清单的命中。
         否则用户会看到"搜到了 0 条"而实际上东西就在隔壁。 */
      if (!both[wantMode].length && both[wantMode === 'played' ? 'unplayed' : 'played'].length) {
        listMode = wantMode === 'played' ? 'unplayed' : 'played';
      }
      list = both[listMode];
    } else {
      list = (listMode === 'played' ? sum.played : sum.unplayed).slice();
    }
    const hitCount = (mode) => (hitTotals ? hitTotals[mode] : (mode === 'played' ? sum.playedCount : sum.unplayedCount));
    // 下拉值 → 实际排序字段；方向由 state.ui.train.dir 决定（表头 / 方向按钮都能改）
    const SORT_KEY = listMode === 'played'
      ? { gain: 'topPercent', points: 'careerPoints', position: 'position', score: 'score', name: 'name' }
      : { est: 'estPoints', players: 'players', first: 'pointsForFirst', name: 'name' };
    const sortKey = SORT_KEY[sort] || (listMode === 'played' ? 'topPercent' : 'estPoints');
    // 训练列表的行是另外拼的，分数从 id → 分数表里补
    if (state.scoreById && state.scoreById.size) {
      for (const r of list) if (r.score == null && state.scoreById.has(r.leaderboardId)) r.score = state.scoreById.get(r.leaderboardId);
    }
    list = sortRows(list, sortKey, ui.dir || 'desc');

    const chips = areas.map((a) => `
      <button class="kind-chip${a.id === kindId ? ' is-on' : ''} is-${a.action || 'none'}" data-act="train-kind" data-kind="${esc(a.id)}" title="${esc(a.name)} · Top ${C.fmtPct(a.topPercent)}">
        <i></i>${esc(a.cn || a.short)}<span>${a.played ? 'Top ' + C.fmtPct(a.topPercent) : '未打'}</span>
      </button>`).join('');

    /** 颜色图例：新雷达按动作类型着色，需要说明四种颜色各代表什么 */
    const legend = [['clicking', '点击'], ['tracking', '追踪'], ['switching', '转火'], ['movement', '移动']]
      .map(([k, label]) => `<span class="lg is-${k}"><i></i>${label}</span>`).join('');
    const labelChips = labels.length ? `
      <div class="lab-chips">
        <button class="lab-chip${labelId ? '' : ' is-on'}" data-act="train-label" data-label="">全部细分</button>
        ${labels.map((l) => `
          <button class="lab-chip${l.id === labelId ? ' is-on' : ''}${l.ranked ? '' : ' is-unranked'}" data-act="train-label" data-label="${esc(l.id)}" title="${esc(l.name)} · ${l.scenarios || '—'} 个场景">
            ${esc(l.name)}<span>${l.ranked ? 'Top ' + C.fmtPct(l.topPercent) : '未排名'}</span>
          </button>`).join('')}
      </div>` : '<div class="hint">该领域无细分标签</div>';

    const evxlLink = S.evxlKindUrl(p.name, kindId);

    /* 当前领域场景太少时（例：Movement 只有 4 个高价值场景），清单下面会空出一大片。
       补一块「其它领域最值得练」把空间用起来 —— 顺带回答"那我整体该练什么"。 */
    const needFill = !q && list.length < 14;
    const perGroup = list.length < 5 ? 8 : list.length < 9 ? 6 : 4;
    const otherHtml = needFill ? (() => {
      const blocks = areas.filter((a) => a.id !== kindId).map((a) => {
        const s2 = S.kindSummary({
          kindId: a.id, labelId: null,
          results: state.results, scenarios: state.scenarios, scenById: state.scenById,
          upsideById: state.upsideById, cal: state.cal, minPlayers: 300
        });
        const top = (s2.unplayed || []).slice().sort((x, y) => (y.estPoints || 0) - (x.estPoints || 0)).slice(0, perGroup);
        if (!top.length) return '';
        return `
          <div class="tr-more-grp">
            <div class="tr-more-h"><b>${esc(a.cn || a.short)}</b><span>${a.played ? 'Top ' + C.fmtPct(a.topPercent) : '未打'} · ${s2.unplayedCount} 个未涉及</span></div>
            ${top.map((r) => `
              <div class="tr-more-row">
                ${playBtn(B.scenarioUrl(r.name), '在 KovaaK\'s 中打开 ' + r.name)}
                <span class="n is-copy" data-act="copy" data-copy="${esc(r.name)}" title="${esc(nameTip(r.name))}">${esc(r.name)}</span>
                <span class="c">${C.fmtInt(r.players)}<small>人</small></span>
                <span class="c">+${C.fmtNum(r.estPoints)}</span>
              </div>`).join('')}
          </div>`;
      }).filter(Boolean).join('');
      return blocks ? `
        <div class="tr-more">
          <div class="tr-more-title">这个领域的高分场景只有 ${list.length} 个 · 其它领域最值得练的（各取前 ${perGroup}）</div>
          <div class="tr-more-grid">${blocks}</div>
        </div>` : '';
    })() : '';

    const statRow = `
      <div class="stat-row is-compact">
        <div class="stat"><span class="k">领域评级</span><span class="v">${area.played ? C.fmtPct(area.topPercent) : '未打'}</span><span class="sub">${area.rank ? '#' + C.fmtInt(area.rank) : '—'}</span></div>
        <div class="stat"><span class="k">已打 / 总数</span><span class="v">${sum.playedCount}<small>/ ${sum.totalScenarios}</small></span><span class="sub">覆盖 ${C.fmtNum(sum.coverage * 100, 0)}%</span></div>
        <div class="stat"><span class="k">领域积分</span><span class="v">${C.fmtNum(sum.career)}</span><span class="sub">占 ${C.fmtNum(sum.careerShare, 1)}%</span></div>
        <div class="stat"><span class="k">平均 Top%</span><span class="v">${C.fmtPct(sum.avgTopPercent)}</span><span class="sub">${sum.best ? '最佳 #' + C.fmtInt(sum.best.position) : '—'}</span></div>
      </div>`;

    /** 场景列表的表头：已打/未打分列不同，所以表头跟着变。每一格都能点，正/倒序 */
    const headRow = listMode === 'played'
      ? `<div class="tr-head"><span></span>${thSpan('train', 'name', '场景')}${thSpan('train', 'position', '名次')}${thSpan('train', 'score', '分数')}${thSpan('train', 'points', '积分')}${thSpan('train', 'gain', '提升空间')}</div>`
      : `<div class="tr-head is-unplayed"><span></span>${thSpan('train', 'name', '场景')}${thSpan('train', 'players', '人数')}${thSpan('train', 'first', '第一名分值')}${thSpan('train', 'est', '提升空间')}</div>`;
    /* 第 25 轮：图例（大/中/小/冲前十）原本塞在 panel-tools 里，与排序控件抢位置，
       换行后压在搜索框上。底部 hint 已完整解释四个档位，这里只留底部那一条。 */

    return `
      ${trainHead('训练 · 按技能领域', 'TRAINING')}

      ${dailyPlanHtml()}

      <div class="wb wb-train">
        <div class="wb-top">
          <div class="panel">
            <div class="panel-head">
              <div class="panel-title">实力雷达 · 点顶点切换领域</div>
              <div class="panel-tools">${evxlLink ? `<a class="chip" href="${esc(evxlLink)}" target="_blank" rel="noopener">evxl ↗</a>` : ''}</div>
            </div>
            <div class="radar-wrap is-train">${CH.radar(trainAxes(areas), { width: 600, height: 340, radius: 116, interactive: true, selected: kindId, showValues: true, hits: hitAreas ? new Set(hitAreas.keys()) : null })}</div>
            <div class="radar-legend">${legend}</div>
          </div>
          <div class="panel">
            <div class="panel-head">
              <div class="panel-title">七个领域排行<span class="pt-en">AREAS</span></div>
              <div class="panel-tools"><span class="hint">条长 = 与最强领域的差距 · 色 = Top% 档位</span></div>
            </div>
            <div class="area-rank">
              ${(() => {
                // 条长按"相对最强"的差距画：最强满格，越弱越短。避免 Top 0.13% 和 Top 4% 看起来一样长。
                const st = areas.map((a) => (a.played && a.topPercent != null ? Math.log10(100 / Math.max(a.topPercent, 1e-4)) : 0));
                const mx = Math.max(...st, 1e-4);
                return areas
                  .map((a, i) => ({ a, w: st[i] / mx }))
                  .sort((x, y) => y.w - x.w)
                  .map(({ a, w }, i) => {
                    const hit = hitAreas && hitAreas.get(a.id);
                    const pf = S.proficiency(a.topPercent, a.played);
                    return `
                <button class="ar-row is-${pf.id}${a.id === kindId ? ' is-on' : ''}${hit ? ' is-hit' : ''}" data-act="train-kind" data-kind="${esc(a.id)}" title="${esc(a.name)}${hit ? ' · 搜索命中 ' + hit + ' 个' : ''}">
                  <span class="ix">${i + 1}</span>
                  <span class="nm">${esc(a.cn || a.short)}${hit ? `<em class="hitn">${hit}</em>` : ''}</span>
                  <span class="bar" style="--p:${(a.played ? Math.max(4, w * 100) : 0).toFixed(1)}%"><i style="width:${(a.played ? Math.max(4, w * 100) : 0).toFixed(1)}%"></i></span>
                  <span class="v">${a.played ? 'Top ' + C.fmtPct(a.topPercent) : '未打'}</span>
                </button>`;
                  }).join('');
              })()}
            </div>
          </div>
        </div>

        <div class="wb-side">
          <div class="panel">
            <div class="panel-head">
              <div class="panel-title">${esc(area.en || area.name)} · ${esc(area.cn)}</div>
            </div>
            ${statRow}
            <div class="hint" style="margin:12px 0 8px">细分标签</div>
            ${labelChips}
          </div>
        </div>

        <div class="panel wb-main">
          <div class="panel-head">
            <div class="panel-title">${q ? `搜索「${esc(ui.q.trim())}」· 跨七个领域` : esc(area.cn) + ' · 该练什么'}${labelId && !q ? ' · ' + esc(labelName(labelId)) : ''}</div>
            <div class="panel-tools">
              <div class="seg">
                <button data-act="train-list" data-list="unplayed" class="${listMode === 'unplayed' ? 'is-on' : ''}">未涉及 ${hitCount('unplayed')}</button>
                <button data-act="train-list" data-list="played" class="${listMode === 'played' ? 'is-on' : ''}">可冲 PB ${hitCount('played')}</button>
              </div>
              <select class="select" data-filter="train-sort" style="width:auto">
                ${listMode === 'played'
                  ? `<option value="gain"${sort === 'gain' ? ' selected' : ''}>按提升空间</option><option value="points"${sort === 'points' ? ' selected' : ''}>按积分</option><option value="position"${sort === 'position' ? ' selected' : ''}>按名次</option><option value="score"${sort === 'score' ? ' selected' : ''}>按分数</option><option value="name"${sort === 'name' ? ' selected' : ''}>按名称</option>`
                  : `<option value="est"${sort === 'est' ? ' selected' : ''}>按预估收益</option><option value="players"${sort === 'players' ? ' selected' : ''}>按人数</option><option value="first"${sort === 'first' ? ' selected' : ''}>按第一名分值</option><option value="name"${sort === 'name' ? ' selected' : ''}>按名称</option>`}
              </select>
              ${dirBtn('train')}
              <input class="input" id="train-q" data-filter="train-q" placeholder="搜索场景…" value="${esc(ui.q)}" style="width:132px">
            </div>
          </div>
          ${headRow}
          <div class="tr-list" data-scroll="train-list">
            ${list.slice(0, 200).map((r) => (listMode === 'played' ? trainRowPlayed : trainRowUnplayed)(r, r.__area)).join('') || `<div class="empty">${q ? '七个领域内均未找到名为「' + esc(ui.q.trim()) + '」的场景' : '没有匹配的场景 · 请更换关键词或切换筛选'}</div>`}
          </div>
          <div class="hint" style="margin-top:var(--sp-1)"><b>大</b> = 分数不够还得加强练（Top% &gt; 5%）· <b>中</b> = 及格中上加把劲能冲分（1%–5%）· <b>小</b> = 分数足够高不用花大把时间（≤1%）· <b>冲前十</b> = 分数够了但名次还在前十外</div>
        </div>
      </div>
      ${otherHtml}`;
  }

  function renderBenchView() {
    const host = $('scr-train');
    if (!host) return;
    const ui = state.ui.bench;
    const defs = state.benchDefs;
    const tree = state.benchTree;
    const trackOnly = state.ui.train.view === 'track';
    const viewTitle = trackOnly ? '训练 · Benchmark' : '训练 · 档位诊断';

    // 空数组同样走兜底页：`!defs` 只挡 null，挡不住 []，
    // 而 [] 时 defs[0] 是 undefined，下面读 bench.difficulties 会整块崩掉。
    if (!defs || !defs.length) {
      host.innerHTML = `${trainHead(viewTitle, 'TRAINING')}
        <div class="panel">${state.benchError
          ? `<div class="empty">${esc(state.benchError)}</div>`
          : '<div class="empty">没有取到 benchmark 定义表。请用「启动.bat」以本地服务打开，或在设置里配置代理。</div>'}</div>`;
      return;
    }

    const bench = B.findBenchmark(defs, ui.name) || defs[0];
    const diff = B.findDifficulty(bench, ui.diff);
    const q = (ui.q || '').trim().toLowerCase();

    const baked = bakedBenchNames();
    const offline = state.api.mode !== 'proxy' && !state.cfg.proxyUrl;
    /* 全平铺在一个原生列表里，第一次进来不知道从哪开始看。
       按关注量倒序，再分成「热门 / 其它」两组，optgroup 自带分段视觉。 */
    const sortedDefs = defs.slice().sort((a, b) => (b.views30d || 0) - (a.views30d || 0));
    const optOne = (b) => {
      const has = baked.has(b.name);
      const mark = offline ? (has ? ' ✓ 离线可用' : ' · 需代理') : '';
      return `<option value="${esc(b.name)}"${b.name === bench.name ? ' selected' : ''}>${esc(b.name)}${b.views30d ? ` · ${(b.views30d / 1000).toFixed(1)}k 关注` : ''}${mark}</option>`;
    };
    const hotDefs = sortedDefs.filter((b) => (b.views30d || 0) >= 1000);
    const restDefs = sortedDefs.filter((b) => (b.views30d || 0) < 1000);
    const options =
      (hotDefs.length ? `<optgroup label="热门 · 1k+ 关注">${hotDefs.map(optOne).join('')}</optgroup>` : '') +
      (restDefs.length ? `<optgroup label="其它 Benchmark">${restDefs.map(optOne).join('')}</optgroup>` : '');
    const diffBtns = bench.difficulties.map((d) => `<button data-act="bm-diff" data-name="${esc(d.name)}" class="${d.name === diff.name ? 'is-on' : ''}">${esc(d.name)}</button>`).join('');

    const head = `
      ${trainHead(viewTitle, 'TRAINING', 'KovaaK 官方分类 · 每档位线来自 benchmark 自身')}

      <div class="panel" style="margin-bottom:var(--sp-3)">
        <div class="panel-head">
          <div class="panel-title"><b>01</b> 选择 Benchmark</div>
          <div class="panel-tools">
            ${playBtn(B.playlistUrl(diff.sharecode), '在 KovaaK\'s 中打开整个播放列表', true)}
            <button class="chip" data-act="bm-reload">刷新</button>
          </div>
        </div>
        <div class="bm-picker">
          <div class="bm-pick">
            <label class="bm-pick-lab" for="bm-select">当前</label>
            <select class="select bm-select" id="bm-select" data-filter="bm-select">${options}</select>
          </div>
          <div class="bm-diff">${diffBtns}</div>
        </div>
        <div class="bm-meta">
          <span>BENCHMARK ID <b>${diff.id}</b></span>
          <span>SHARECODE <b>${esc(diff.sharecode || '—')}</b></span>
          ${diff.entries ? `<span>参与成绩 <b>${diff.entries.toLocaleString()}</b></span>` : ''}
          ${bench.sheet ? `<a href="${esc(bench.sheet)}" target="_blank" rel="noopener">官方表格 ↗</a>` : ''}
          ${bench.date ? `<span>发布 <b>${esc(bench.date)}</b></span>` : ''}
        </div>
      </div>`;

    if (state.benchLoading) {
      host.innerHTML = head + '<div class="panel"><div class="empty">正在从 KovaaK 同步分类与成绩…</div></div>';
      return;
    }
    if (state.benchError || !tree) {
      host.innerHTML = head + `<div class="panel"><div class="empty">${esc(state.benchError || '暂无数据')}</div></div>`;
      return;
    }

    const names = tree.rankNames;
    const st = tree.stats;

    /* 定位卡：从总览训练清单点进来的那条场景，放在页首，带 ▶ 开打 */
    const focusScn = state.trainFocus ? (tree.scenarios || []).find((x) => x.name === state.trainFocus) : null;
    const focusHtml = focusScn ? `
      <div class="panel tf" id="train-focus">
        <span class="tf-k">定位</span>
        <div class="tf-nm"><b>${esc(focusScn.name)}</b><i>${esc(focusScn.catName)} · ${esc(focusScn.subName)} · ${esc(focusScn.tier.name)}</i></div>
        <div class="tf-nums">
          <span class="tf-score">${fmtScore(focusScn.score)}</span>
          <span class="tf-arrow" aria-hidden="true">→</span>
          <span class="tf-next">${fmtScore(focusScn.tier.next)}</span>
          <span class="tf-gap">差 ${fmtScore(focusScn.tier.gap)}</span>
        </div>
        <div class="tf-act">
          ${playBtn(focusScn.playUrl, '在 KovaaK\'s 中打开 ' + focusScn.name, true)}
          <button class="chip" data-act="train-focus-clear" title="取消定位" aria-label="取消定位">✕</button>
        </div>
      </div>` : '';

    const overall = `
      <div class="panel" style="margin-bottom:var(--sp-3)">
        <div class="bm-head">
          <div class="bm-rank">
            <div class="gem" style="background:${esc(tree.overall.color)}22;box-shadow:inset 0 0 0 1px ${esc(tree.overall.color)}8c">${tree.overall.idx}</div>
            <div>
              <div class="nm">${esc(tree.overall.name)}</div>
              <div class="sub">${esc(bench.name)} · ${esc(diff.name)} · 总进度 ${fmtScore(tree.overall.score)}</div>
            </div>
          </div>
          <div class="bm-meta">
            <span>场景 <b>${st.played}/${st.total}</b></span>
            <span>到顶 <b>${st.maxed}</b></span>
            <span>平均档位 <b>${Math.round(st.avgTierPct * 100)}%</b></span>
          </div>
        </div>
      </div>`;

    // 强弱排行 + 训练清单
    const mode = ui.mode === 'strong' ? 'strong' : 'weak';
    const ranking = B.subRanking(tree, mode);
    const plan = B.trainingPlan(tree, mode, 2);
    const wins = B.quickWins(tree, 10);

    const powerRows = ranking.slice(0, 14).map((r) => `
      <div class="pw" style="--sub:${esc(r.color)}">
        <div class="nm" title="${esc(r.cat)} / ${esc(r.sub)}">${esc(r.cat)} · ${esc(r.sub)}</div>
        <div class="tr" style="--p:${Math.max(2, Math.round(r.avgTierPct * 100))}%"><i style="width:${Math.max(2, Math.round(r.avgTierPct * 100))}%"></i></div>
        <div class="vl">${Math.round(r.avgTierPct * 100)}%</div>
      </div>`).join('');

    const drillCards = plan.slice(0, 8).map((p) => {
      const items = p.picks.map((s) => `<div class="drill-item">
          ${playBtn(s.playUrl, '在 KovaaK\'s 中打开 ' + s.name)}
          <div class="nm is-copy" data-act="copy" data-copy="${esc(s.name)}" title="${esc(nameTip(s.name))}">${esc(s.name)}</div>
          <div class="meta">${fmtScore(s.score)} · 差 <b>${fmtScore(s.tier.gap)}</b> → ${esc(names[s.tier.idx + 1] || '下一档')}</div>
        </div>`).join('');
      const fresh = p.fresh.map((s) => `<div class="drill-item">
          ${playBtn(s.playUrl, '在 KovaaK\'s 中打开 ' + s.name)}
          <div class="nm is-copy" data-act="copy" data-copy="${esc(s.name)}" title="${esc(nameTip(s.name))}">${esc(s.name)}</div>
          <div class="meta">未打 · 首档 <b>${fmtScore(s.maxes[0])}</b></div>
        </div>`).join('');
      return `<div class="drill-card" style="--sub:${esc(p.color)}">
        <div class="hd"><span class="dot" style="width:6px;height:6px;border-radius:50%;background:${esc(p.color)}"></span>
          ${esc(p.cat)} · ${esc(p.sub)}
          <span class="pct">档位 <b>${Math.round(p.avgTierPct * 100)}%</b> · ${p.played}/${p.total}</span>
        </div>
        ${items || fresh || '<div class="hint">这个子分类全部到顶</div>'}
        ${items && fresh ? fresh : ''}
      </div>`;
    }).join('');

    const winRows = wins.map((w) => {
      return `<div class="sc-row">
        ${playBtn(w.playUrl, '在 KovaaK\'s 中打开 ' + w.name)}
        <div class="nm" title="${esc(w.name)}">${esc(w.name)}<span class="muted" style="font-family:var(--mono);font-size:var(--fs-xs)"> · ${esc(w.sub)}</span></div>
        <div class="sc">${fmtScore(w.score)}</div>
        ${tierBar(w, names, diff)}
        <div class="gap">差 <b>${fmtScore(w.absGap)}</b> (${(w.relGap * 100).toFixed(1)}%)</div>
      </div>`;
    }).join('');

    const modeBar = `
      <div class="panel" style="margin-bottom:var(--sp-3)">
        <div class="panel-head">
          <div class="panel-title"><b>03</b> ${mode === 'weak' ? '最弱分类 · 先补短板' : '最强分类 · 继续巩固'}</div>
          <div class="panel-tools">
            <div class="seg">
              <button data-act="bm-mode" data-mode="weak" class="${mode === 'weak' ? 'is-on' : ''}">补最弱</button>
              <button data-act="bm-mode" data-mode="strong" class="${mode === 'strong' ? 'is-on' : ''}">强最强</button>
            </div>
          </div>
        </div>
        <div class="grid g-7-5 bm-mode">
          <div>
            <div class="hint" style="margin-bottom:8px">各子分类的档位完成度 · 条越短越弱</div>
            ${powerRows || '<div class="empty is-slim">暂无子分类进度 · 已完成的场景将显示于此</div>'}
          </div>
          <div>
            <div class="hint" style="margin-bottom:8px">${mode === 'weak' ? '每个弱项挑 2 个最接近下一档的场景' : '每个强项挑 2 个分值最高的场景冲刺'}</div>
            <div class="drill">${drillCards || '<div class="empty is-slim">暂无可推荐的场景</div>'}</div>
          </div>
        </div>
      </div>`;

    const quickPanel = `
      <div class="panel" style="margin-bottom:var(--sp-3)">
        <div class="panel-head">
          <div class="panel-title"><b>04</b> 离下一档最近 · 优先打</div>
          <div class="panel-tools"><span class="hint">按"还差多少比例"排序</span></div>
        </div>
        ${winRows ? '<div class="cat-grid is-rows">' + winRows + '</div>' : '<div class="empty is-slim">所有已打场景都已到顶</div>'}
      </div>`;

    // 分类树
    const treeHtml = tree.categories.map((c) => {
      const subs = c.subs.map((s) => {
        const rows = s.scenarios
          .filter((sc) => !q || sc.name.toLowerCase().includes(q) || s.name.toLowerCase().includes(q) || c.name.toLowerCase().includes(q))
          .map((sc) => scenarioRow(sc, names, diff)).join('');
        if (q && !rows) return '';
        const tierInk = B.tierInk(s.tierColor);
        return `<div class="sub-block" style="--sub:${esc(s.color)}">
          <div class="sub-head">
            <span class="dot"></span>${esc(s.name)}
            <span class="muted">· ${s.played}/${s.total}</span>
            <span class="tier" style="color:${esc(tierInk)};border-color:${esc(s.tierColor)}55">${esc(s.tierName)}</span>
            ${goalSelect(diff, c.name, s.name, names)}
          </div>
          ${rows || '<div class="hint" style="padding:4px 10px">该子分类下无场景</div>'}
        </div>`;
      }).join('');
      if (q && !subs) return '';
      return `<div class="cat-block">
        <div class="cat-head" style="--cat:${esc(c.color)}">
          <span class="nm">${esc(c.name)}</span>
          <span class="stat">
            <span>场景 <b>${c.played}/${c.total}</b></span>
            <span>档位 <b>${Math.round(c.avgTierPct * 100)}%</b></span>
            ${c.weakestSub ? `<span>最弱 <b>${esc(c.weakestSub.name)}</b></span>` : ''}
          </span>
        </div>
        ${subs}
      </div>`;
    }).join('');

    const treePanel = `
      <div class="panel">
        <div class="panel-head">
          <div class="panel-title"><b>05</b> 全部分类与场景</div>
          <div class="panel-tools">
            <input class="input" id="bm-q" data-filter="bm-q" placeholder="搜索场景 / 分类…" value="${esc(ui.q)}" style="width:200px">
          </div>
        </div>
        <div class="hint" style="margin-bottom:var(--sp-1)">九格刻度 = 档位 · 当前档位色 = 已到达 · 菱形游标 = 精确进度 · 右上角可设目标档位</div>
        ${treeHtml ? '<div class="cat-grid">' + treeHtml + '</div>' : '<div class="empty is-slim">没有匹配的场景 · 请更换关键词或切换筛选</div>'}
      </div>`;

    // 全档位追踪是独立视图：只看完整场景阈值表；原 Benchmark 视图只留最弱分类与优先打。
    host.innerHTML = head + focusHtml + overall + (trackOnly ? treePanel : goalsPanelHtml(tree, diff, bench) + modeBar + quickPanel);
  }

  /* ---------------------------------------------------------- 目标档位 */
  function goalKeyFor(diffId, cat, sub) {
    return state.cfg.playerId + '|' + G.goalKey(diffId, cat, sub);
  }

  function goalSelect(diff, cat, sub, names) {
    const key = goalKeyFor(diff.id, cat, sub);
    const cur = state.goals[key] ? Number(state.goals[key].tier) : 0;
    const opts = [`<option value="0"${cur ? '' : ' selected'}>目标：未设</option>`]
      .concat(names.slice(1).map((n, i) => `<option value="${i + 1}"${cur === i + 1 ? ' selected' : ''}>目标：${esc(n)}</option>`));
    return `<select class="select is-mini" data-act="goal-set" data-cat="${esc(cat)}" data-sub="${esc(sub)}" title="给这个子分类设一个目标档位">${opts.join('')}</select>`;
  }

  function setGoal(diff, bench, cat, sub, tier) {
    const key = goalKeyFor(diff.id, cat, sub);
    if (!tier) { delete state.goals[key]; }
    else {
      state.goals[key] = {
        playerId: state.cfg.playerId,
        bench: bench ? bench.name : '',
        diff: diff.name,
        diffId: diff.id,
        cat, sub, tier
      };
    }
    saveGoals();
  }

  function goalsPanelHtml(tree, diff, bench) {
    const goals = goalsForPlayer();
    const rows = G.rows(tree, goals);
    const sum = G.summary(rows);
    const head = `
      <div class="panel" style="margin-bottom:var(--sp-3)">
        <div class="panel-head">
          <div class="panel-title"><b>02</b> 目标档位 · 还差多少分</div>
          <div class="panel-tools">
            ${sum.total ? `<span class="hint">已达成 <b style="color:var(--up)">${sum.reached}</b> / ${sum.total} · 平均进度 ${Math.round(sum.avgPct * 100)}%</span>` : ''}
            ${rows.length ? `<button class="chip" data-act="snapshot" title="把当前目标进度写进趋势历史">记录进度</button>` : ''}
          </div>
        </div>`;
    if (!rows.length) {
      return head + `<div class="empty is-slim">尚无目标 · 在「全部分类与场景」中通过子分类右上角的下拉框设置档位，此处将显示差距分值 <button class="chip" data-act="goal-jump">设置档位</button></div></div>`;
    }
    const body = rows.map((r) => {
      if (r.missing) {
        return `<div class="goal-row is-missing">
          <div class="nm">${esc(r.goal.cat)} · ${esc(r.goal.sub)}</div>
          <div class="hint">当前 benchmark 里找不到这个子分类（可能换了版本）</div>
          <button class="chip" data-act="goal-del" data-key="${esc(r.key)}">删除</button>
        </div>`;
      }
      const gapTxt = r.reached
        ? '<span style="color:var(--up)">已达成 ✓</span>'
        : (r.hasLine ? `还差 <b>${fmtScore(r.gap)}</b> 分` : '该分类无档位线');
      return `<div class="goal-row${r.reached ? ' is-reached' : ''}" style="--sub:${esc(r.color)}">
        <div class="nm" title="${esc(r.cat)} / ${esc(r.sub)}">${esc(r.cat)} · ${esc(r.sub)}</div>
        <div class="cur">${esc(r.currentName)} <span class="muted">→</span> <b style="color:${esc(r.targetColor)}">${esc(r.targetName)}</b></div>
        <div class="bar" style="--p:${Math.max(2, Math.round(r.pct * 100))}%;--hc:${esc(r.targetColor)}"><i style="width:${Math.max(2, Math.round(r.pct * 100))}%"></i></div>
        <div class="gap">${gapTxt}</div>
        <div class="have">${fmtScore(r.have)} / ${r.need == null ? '—' : fmtScore(r.need)}</div>
        <button class="chip" data-act="goal-del" data-key="${esc(r.key)}" title="删除这个目标">✕</button>
      </div>`;
    }).join('');
    const nearest = sum.nearest
      ? `<div class="hint" style="margin-top:var(--sp-1)">最近的一个：<b>${esc(sum.nearest.cat)} · ${esc(sum.nearest.sub)}</b> 只差 <b style="color:var(--accent)">${fmtScore(sum.nearest.gap)}</b> 分就能到 ${esc(sum.nearest.targetName)}</div>`
      : '';
    return head + body + nearest + '</div>';
  }

  /* 右上角那个小圆点 + 一句话：圆点是「通不通」，文字是「哪条通道」。
     以前只写「实时」，第一次进来的人根本猜不到它指数据来源，现在补成「实时数据 / 快照数据」并挂上 title。
     2026-12-12：kind 以前只映射 loading / error，ok 和 warn 都落成裸 .status ——
     圆点拿不到 is-ok，一直是「灰 + 全局 pulse」，于是「灰点在呼吸」既不表示实时也不表示快照。
     现在四个态各自成类，颜色和动不动都由类决定。 */
  function setStatus(kind, txt, tip) {
    const s = $('status');
    s.className = kind ? 'status is-' + kind : 'status';
    $('status-txt').textContent = txt;
    s.title = tip || '';
    // 同步时左上角标记转一圈，把「正在拉数据」写进品牌区，不用另起一个转圈图标
    const bar = document.querySelector('.topbar');
    if (bar) bar.classList.toggle('is-syncing', kind === 'loading');
  }

  /* ------------------------------------------------------------- 采集灯 */
  /* 侧栏那盏小灯：「KovaaK's 在不在跑」+「最近一局有没有落袋」。
     跟上面 #status（数据来源通不通）是两件事，所以单独一行。
     桌面版能问到进程；网页版拿不到，直接不显示，免得挂一颗永远灰的灯。
     点一下 = 立刻重读一次 stats（比等 4 秒轮询快）。 */
  function paintRecLight() {
    const el = $('live');
    if (!el) return;
    const L = state.local;
    const desktop = localBackend() === 'desktop';
    if (!desktop || !L || !L.ok) { el.hidden = true; return; }
    el.hidden = false;
    const run = !!L.kovaak;
    let ms = NaN;
    if (L.newest) ms = new Date(String(L.newest).replace(' ', 'T')).getTime();
    const fresh = run && Number.isFinite(ms) && Date.now() - ms < 4 * 60 * 1000;
    const hhmm = Number.isFinite(ms)
      ? String(L.newest).slice(11, 16)
      : '';
    el.classList.toggle('is-run', run);
    el.classList.toggle('is-fresh', fresh);
    /* 启动键：游戏没跑的时候亮着，跑起来就退成普通一行，别一直闪 */
    const launch = $('btn-launch');
    if (launch) launch.classList.toggle('is-quiet', run);
    /* 侧栏底部动作卡内宽约 120px：文案控制在一行内，完整时间与说明都放进 title。
       之前写「KovaaK 未运行 · 最近 18:21」直接被硬裁；改成「KovaaK 未运行」后
       仍比可用宽度多几个像素，这次去掉中圆点并收紧内边距，再配省略号兜底。 */
    $('live-txt').textContent = `KovaaK ${fresh ? '刚记录' : run ? '运行中' : '未运行'}`;
    el.title = run
      ? `KovaaK's 正在运行${hhmm ? `，stats 里最近一局 ${hhmm}` : ''}。每 4 秒自动扫一次目录，打完就记上；点一下立刻重读。`
      : `没检测到 KovaaK's 进程${hhmm ? `，stats 里最近一局是 ${hhmm}` : ''}。启动游戏后这里会自己亮。`;
  }

  /* ------------------------------------------------------------- 渲染入口 */
  /** 重渲染时保留各滚动容器的位置（勾选、筛选、排序都不会跳回顶部） */
  /** 同步单个横向滚动区的遮罩类。
      is-start = 停在开头（首字母必须完整可见，绝不能被左侧渐隐吃掉）
      is-end   = 已到末尾 / 内容不溢出（右侧不渐隐）
      is-scrolled = 已向右滚过（左侧出现渐隐，提示左边还有内容） */
  function syncHscroll(el) {
    if (!el || !el.classList) return;
    const max = el.scrollWidth - el.clientWidth;
    const atStart = el.scrollLeft <= 1;
    const atEnd = max <= 1 || el.scrollLeft >= max - 1;
    el.classList.toggle('is-hscroll', max > 1);
    el.classList.toggle('is-start', atStart);
    el.classList.toggle('is-end', atEnd);
    el.classList.toggle('is-scrolled', !atStart);
  }

  function syncAllHscroll() {
    document.querySelectorAll('.tr-row .nm .tags, .hscroll, .table-wrap, .lab-wrap').forEach(syncHscroll);
    syncHistFade();
  }

  /* 趋势页快照表可横滚时，在面板右缘加渐隐提示（首列已 sticky）。
     只有真溢出才挂 is-hscroll，滚到最右再摘掉，避免"以为还有内容"。 */
  function syncHistFade() {
    const side = document.querySelector('#scr-history .wb-side');
    if (!side) return;
    const wrap = side.querySelector('.table-wrap');
    if (!wrap) { side.classList.remove('is-hscroll'); return; }
    const max = wrap.scrollWidth - wrap.clientWidth;
    side.classList.toggle('is-hscroll', max > 1 && wrap.scrollLeft < max - 1);
  }

  let renderAllDepth = 0;

  /* Marathon 的 .mv-root 要跨旧版整屏重写存活：否则旧 renderOverview 会冲掉正在播的
     POWER-ON，旧 renderSkills/renderTrain/renderHistory 也会把已挂载视图一起删掉。
     只替换旧版节点，保留根节点原位，动画不中断。 */
  function setScreenHtml(host, html) {
    if (!host) return;
    const root = host.querySelector(':scope > .mv-root');
    if (!root) { host.innerHTML = html; return; }
    const tpl = document.createElement('template');
    tpl.innerHTML = html;
    let n = host.firstChild;
    while (n) {
      const next = n.nextSibling;
      if (n !== root) host.removeChild(n);
      n = next;
    }
    host.appendChild(tpl.content);
  }

  function preserveScroll(fn) {
    const snap = {};
    document.querySelectorAll('[data-scroll]').forEach((n) => { snap[n.dataset.scroll] = n.scrollTop; });
    const main = $('main');
    const mainTop = main ? main.scrollTop : 0;
    const keepTab = state.tab;
    fn();
    // 旧版渲染会重写屏内容，Marathon 的 .mv-root 也会被冲掉；先同步重挂，
    // 再按完整内容高度恢复主滚动位置，否则定时同步或异步补数后页面会弹回顶部。
    if (!renderAllDepth && window.EVXLMarathon && typeof window.EVXLMarathon.refreshNow === 'function') {
      try { window.EVXLMarathon.refreshNow(); } catch (e) {}
    }
    document.querySelectorAll('[data-scroll]').forEach((n) => {
      const v = snap[n.dataset.scroll];
      if (v != null) n.scrollTop = v;
    });
    if (main && state.tab === keepTab) main.scrollTop = mainTop;
    // 重新渲染后名称区是全新节点，必须重新同步遮罩，否则首字母会被左侧渐隐吃掉
    syncAllHscroll();
    // 字体/图标晚一点就绪会改变宽度，再补一次
    requestAnimationFrame(() => {
      if (main && state.tab === keepTab && Math.abs(main.scrollTop - mainTop) > 1) main.scrollTop = mainTop;
      syncAllHscroll();
    });
  }

  function renderAll() {
    const mainEl = $('main');
    const keepTop = state.player && mainEl ? mainEl.scrollTop : 0;
    const keepTab = state.tab;
    renderAllDepth++;
    try {
      applyFx();
      updateChrome();
      renderOverview();
      renderSkills();
      renderResults();
      renderTrain();
      // 提升计划现在是训练页的第三个视图，不在这页就别白画
      if (state.ui.train.view === 'plan') renderPlanner();
      renderHistory();
      // Marathon 视图自己接管 #scr-rankings；旧版 renderRankings 会把 .mv-root 整块冲掉，
      // 定时同步时页面高度瞬间塌缩，把滚动位置夹回顶部。已有挂载点时不再重写。
      const keepMarathonRankings = document.documentElement.getAttribute('data-evxl-skin') === 'marathon'
        && !!document.querySelector('#scr-rankings > .mv-root');
      if (!keepMarathonRankings) renderRankings();
      renderMethod();
      updateFoot();
      hydrateAvatars();
      watchAvatars();
      syncAllHscroll();
    } finally {
      renderAllDepth--;
    }
    if (window.EVXLMarathon && typeof window.EVXLMarathon.refreshNow === 'function') {
      try { window.EVXLMarathon.refreshNow(); } catch (e) {}
    }
    if (mainEl && keepTop > 0 && state.player && state.tab === keepTab) {
      mainEl.scrollTop = keepTop;
      requestAnimationFrame(() => {
        if (state.player && state.tab === keepTab && Math.abs(mainEl.scrollTop - keepTop) > 1) mainEl.scrollTop = keepTop;
      });
    }
  }

  /* 头像块散落在好几处 innerHTML 里（侧栏账号、账号菜单、挑人弹层、身份条），
     渲染顺序又不固定：先 hydrate 再插 hero 的写法，顶栏那块就永远停在字母缩写上。
     这里用 observer 兜住「之后才插进来的块」，省得每个渲染函数末尾都记得补一次。 */
  function watchAvatars() {
    if (watchAvatars.done || typeof MutationObserver !== 'function') return;
    watchAvatars.done = true;
    let queued = false;
    new MutationObserver(() => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        hydrateAvatars();
      });
    }).observe(document.body, { childList: true, subtree: true });
  }

  function updateChrome() {
    const p = state.player;
    // 副行只留游戏名：顶栏撤掉后这块挪进 172px 宽的侧栏，长句只能截断，不如只留一个词
    $('brand-sub').textContent = p
      ? `${(p.game || 'kovaaks').toUpperCase()}`
      : 'KOVAAK\'S';
    // 左上角品牌区跟随当前账号（切换账号后不再残留上一个人的名字）
    const bn = document.getElementById('brand-name');
    if (bn) bn.textContent = p && p.name ? p.name : 'EVXL';
    const pubEl = $('foot-pub');
    if (pubEl) pubEl.innerHTML = p ? `PUB <b class="pub-id" title="${esc(p.publication || '')}">${esc(C.fmtBuild(p.publication))}</b> · 采集 ${C.fmtDate(p.collectedAt)}` : 'PUB —';
    const src = $('foot-src');
    if (src && p && p.name) {
      src.href = `https://beta.evxl.app/u/${encodeURIComponent(p.name)}`;
      src.textContent = `beta.evxl.app/u/${p.name}`;
    }
    document.title = p ? `${p.name} · EVXL 评分看板` : 'EVXL 评分看板';
  }

  function updateFoot() {
    /* 脚注用中文：SYNC / NEXT 两个英文缩写夹在中文界面里，读者要猜它指什么；
       而 v1.18.24 后面那个构建时间对读者没有意义（内部版本号那行注释也这么说），
       只留在 title 里。 */
    $('foot-sync').innerHTML = state.lastSync ? `上次同步 <b>${C.fmtDate(state.lastSync, true)}</b>${state.stale ? ' · 缓存' : ''}` : '上次同步 —';
    if (state.nextSyncAt) {
      const left = Math.max(0, Math.round((state.nextSyncAt - Date.now()) / 1000));
      const m = String(Math.floor(left / 60)).padStart(2, '0'), s = String(left % 60).padStart(2, '0');
      $('foot-next').innerHTML = left > 0 ? `下次同步 <b>${m}:${s}</b>` : '下次同步 <b>即将开始</b>';
    }
  }

  /* 版本号：值写在 index.html 的 <meta name="evxl-version"> / "evxl-built" 里，
     由 tools/version.mjs 在提交前刷新。读不到就显示「—」，不因为忘了 bump 就报错。 */
  function paintVersion() {
    const el = $('foot-ver');
    if (!el) return;
    const meta = (n) => { const m = document.querySelector(`meta[name="${n}"]`); return m ? String(m.content || '') : ''; };
    const v = meta('evxl-version');
    const built = meta('evxl-built');
    const when = built ? C.fmtDate(built, true) : '—';
    // 标签只留版本号：构建时间对读者没用，放 title 里备查
    el.textContent = v ? `v${v}` : 'v—';
    el.title = `站点版本 v${v || '—'} · 部署于 ${when}`;
  }

  /* --------------------------------------------------------------- 全局色调
   * 只调一个色相（0–360），其余颜色按固定明度/饱和度从它算出来：
   * 明度不变 → 对比度恒定，不会出现某个色相下字看不清；
   * 骨架的饱和度压到 10% 以下 → 底色肉眼看仍是近黑，只是带一点点同向的色温。
   * 默认 199 = 现在的 #38BDF8。 */
  const HUE_DEFAULT = 199;

  function hsl2rgb(h, s, l) {
    h = ((h % 360) + 360) % 360; s /= 100; l /= 100;
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    let r = 0, g = 0, b = 0;
    if (h < 60) [r, g, b] = [c, x, 0];
    else if (h < 120) [r, g, b] = [x, c, 0];
    else if (h < 180) [r, g, b] = [0, c, x];
    else if (h < 240) [r, g, b] = [0, x, c];
    else if (h < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];
    return [r, g, b].map((v) => Math.round((v + m) * 255));
  }
  const rgbCss = (a) => a.join(', ');
  const hexCss = (a) => '#' + a.map((v) => v.toString(16).padStart(2, '0')).join('');

  /** 第 19 轮：全站定调「黑 + 灰 + 白 + 青」。
      色调选择器已从设置页删除，这里把旧皮肤的派生变量一次性钉死在中性黑与电光青上。
      不这么做的话，历史 localStorage 里的 hue 值会让 --bg / --panel 继续带蓝紫，
      而 theme.css 的新底色是纯中性黑，两者一混就出现"外黑内蓝"的脏边。
      参数保留只为兼容既有调用点，不再影响输出。 */
  const NX_INK = {
    bg: '#06070A', bg2: '#0A0B0F', panel: '#101318',
    panel2: '#151A21', raise: '#1A2028', dot: '#0E1116',
    muted: '#8B939E', onAccent: '#04070A',
  };
  function applyHue() {
    const root = document.documentElement.style;
    root.setProperty('--accent-rgb', '77, 227, 255');
    root.setProperty('--ice', '#4DE3FF');
    root.setProperty('--accent-2', '#9FE9FF');
    root.setProperty('--cyan', '#9FE9FF');
    root.setProperty('--bg', NX_INK.bg);
    root.setProperty('--bg-rgb', '6, 7, 10');
    root.setProperty('--bg-2', NX_INK.bg2);
    root.setProperty('--panel', NX_INK.panel);
    root.setProperty('--panel-2', NX_INK.panel2);
    root.setProperty('--raise', NX_INK.raise);
    root.setProperty('--panel-solid', NX_INK.panel);
    root.setProperty('--panel-solid-rgb', '16, 19, 24');
    root.setProperty('--chart-dot', NX_INK.dot);
    root.setProperty('--muted', NX_INK.muted);
    root.setProperty('--on-accent', NX_INK.onAccent);
    root.setProperty('--act-switching', 'rgba(226, 234, 242, .70)');
    root.setProperty('--hue', '196');
    document.body.dataset.hue = '196';
    return 196;
  }

  /* 首帧就定色：脚本跑到这里立刻写进去，别等 applyFx/renderAll，
     否则刷新时会先闪一帧旧的蓝紫底色。 */
  applyHue();

  function applyFx() {
    const fx = state.cfg.fx;
    document.body.dataset.accent = state.cfg.accent || 'ice';
    document.body.dataset.density = state.cfg.density === 'standard' ? 'standard' : 'compact';
    /* 背景动效单独走一条开关：默认开，只有明确 false 才关。 */
    document.body.dataset.ambient = fx.ambient === false ? 'off' : 'on';
    applyHue();
    const map = { grain: 'no-grain', sweep: 'no-sweep', orbs: 'no-orbs', grid: 'no-grid', scan: 'no-scan', frame: 'no-frame', vertical: 'no-vertical', letterbox: 'no-letterbox' };
    for (const k in map) document.body.classList.toggle(map[k], fx[k] === false);
  }

  function emptyState(msg) {
    // 静态快照模式且这个号不在快照里：别甩一串报错，直接给出口
    if (state.error && state.cfg.playerId && state.api && (!state.api.base || state.api.mode === 'snapshot')) {
      const id = state.cfg.playerId;
      const url = 'https://beta.evxl.app/u/' + encodeURIComponent(id);
      /* 桌面壳里别甩「下载桌面版」：用户正在用的就是它 */
      const desk = !!window.__EVXL_DESKTOP__;
      return `<div class="empty">
        这个账号不在内置快照里
        <div class="empty-sub">网页版是只读静态站，快照里只烤了固定几个号（每 6 小时刷新一次）。${desk ? '' : '两条路：'}</div>
        <div class="empty-actions">
          <a class="chip is-primary" href="${url}" target="_blank" rel="noopener">在 evxl 上看他的评分 →</a>
          ${desk ? '' : `<a class="chip" href="https://github.com/Kiryugit/aim-stats/releases/latest/download/EVXL-Dashboard.exe" target="_blank" rel="noopener">下载桌面版</a>`}
        </div>
        <div class="empty-sub">${desk ? '换成 SteamID64 直接查，任意账号都能实时取数。' : '桌面版就一个 exe，下载双击即用、不用安装 —— 任意 SteamID64 都能实时查。'}</div>
      </div>`;
    }
    if (state.error) {
      const tail = '请检查网络，或在「设置 → 数据源」中切换通道。';
      return `<div class="empty">${esc(msg || '取数失败')}<br><br>${esc(String(state.error.message || state.error))}<br><br>${tail}</div>`;
    }
    return `<div class="empty">${esc(msg || '正在连接 evxl 数据…')}</div>`;
  }

  /* ------------------------------------------------------------- 训练清单
     站里最值得做、evxl 也没做的事：不只告诉用户「哪项弱」，而是给出「打哪三个场景、
     每个差多少分上档」。数据全部来自现有两处 —— 技能档位来自 /ratings 的 kinds，
     场景档位来自 KovaaK benchmark 的 rank_maxes，一个数字都不新造。 */
  function recipeRows() {
    const tree = state.benchTree;
    if (!tree || !tree.categories) return [];
    const all = [];
    tree.categories.forEach((c) => (c.subs || []).forEach((s) => (s.scenarios || []).forEach((sc) => {
      all.push(Object.assign({}, sc, { cat: c.name, sub: s.name }));
    })));
    const pool = all
      .filter((s) => s.played && s.tier && s.tier.next != null && s.tier.gap > 0)
      /* 按「还差多少 / 下一档门槛」排序：绝对值小的不一定最容易，比例小才是真容易上的 */
      .map((s) => Object.assign(s, { rel: s.tier.gap / (s.tier.next || 1) }))
      .sort((a, b) => a.rel - b.rel);
    /* 先保证分类不重复 —— 三条全落在同一个分类里，看着像推荐其实是一次练习的三遍 */
    const picked = [];
    const seen = new Set();
    pool.forEach((s) => {
      if (picked.length >= 3 || seen.has(s.cat)) return;
      seen.add(s.cat);
      picked.push(s);
    });
    pool.forEach((s) => { if (picked.length < 3 && picked.indexOf(s) < 0) picked.push(s); });
    return picked;
  }

  function recipePanelHtml(famBlock = '') {
    const p = state.player;
    if (!p) return '';
    const rows = recipeRows();
    /* 第一次进总览时基准档位还没读，顺手拉一次；拉完再刷一遍总览 */
    if (!state.benchTree && !state.benchTried) {
      state.benchTried = true;
      loadBench().then(() => { if (state.tab === 'overview') renderOverview(); }).catch(() => {});
    }

    const body = rows.length
      ? rows.map((s) => {
        /* 档位是离散的，连续百分比会让人以为「95% = 快到了」。
           这里按 benchmark 真实档位数画格子：已过的档实心、当前档按进度半填、后面留空。 */
        const total = Math.max(1, Math.min(8, (s.maxes || []).length || 4));
        const idx = Math.max(0, Math.min(total, s.tier.idx));
        const pct = Math.round(C.clamp(s.tier.progress || 0, 0, 1) * 100);
        let segs = '';
        for (let i = 0; i < total; i++) {
          segs += i < idx ? '<i class="on"></i>'
            : i === idx ? `<i class="cur" style="--p:${pct}%"></i>` : '<i></i>';
        }
        return `
          <button class="rx-row" type="button" data-act="train-focus" data-scn="${esc(s.name)}" title="到训练页定位 ${esc(s.name)}">
            <span class="rx-nm"><b>${esc(s.name)}</b><i>${esc(s.cat)}${s.sub && s.sub !== s.cat ? ' · ' + esc(s.sub) : ''}</i></span>
            <span class="rx-tiers" aria-hidden="true">${segs}</span>
            <span class="rx-nums">
              <span class="rx-score">${C.fmtNum(s.score)}</span>
              <span class="rx-arrow" aria-hidden="true">→</span>
              <span class="rx-target">${C.fmtNum(s.tier.next)}</span>
              <span class="rx-gap">+${C.fmtNum(s.tier.gap)}</span>
            </span>
          </button>`;
      }).join('')
      : '<div class="rx-empty">暂无基准档位数据 —— 在「训练」页选择一个 benchmark 后，此处将给出具体场景建议。</div>';

    const meta = state.benchTree && state.ui.bench
      ? `${esc(state.ui.bench.name)} · ${esc(state.ui.bench.diff)}`
      : '等待基准数据';

    return `
      <div class="panel rx">
        <div class="rx-head">
          <div class="panel-title">离下一档最近的场景<span class="pt-en">NEXT TIER</span></div>
          <div class="rx-tools">
            <span class="rx-src">${meta}</span>
            <button class="rx-go" type="button" data-act="goto-train-skills">查看今日训练清单 →</button>
          </div>
        </div>
        <div class="rx-body">${body}</div>
        ${famBlock}
      </div>`;
  }

  /* ------------------------------------------------------------- 总览 */
  function renderOverview() {
    const host = $('scr-overview');
    // 记下本次用的是雷达还是横条，resize 跨断点时才有可比对的基准
    state.uiBars = narrowRadar();
    const p = state.player, meta = state.meta;
    if (!p) { setScreenHtml(host, emptyState()); return; }

    const cards = C.ratingCards(p, meta);
    // 四张总评卡视觉权重原本完全一样，看不出"该先关注哪个"。
    // 按 topPercent 挑出最弱 / 最强（topPercent 越大越靠后），在视觉上做主次：
    // 最弱项给警示色边框 + 左侧色条 + 角标，最强项给强调色边框 + 角标。
    const ranked = cards.filter((c) => c.ranked && c.topPercent != null);
    let weakest = null, strongest = null;
    if (ranked.length >= 2) {
      ranked.forEach((c) => {
        if (!weakest || c.topPercent > weakest.topPercent) weakest = c;
        if (!strongest || c.topPercent < strongest.topPercent) strongest = c;
      });
      if (weakest === strongest) { weakest = null; strongest = null; }
    }
    // 主次：Peak 是这套模型的招牌指标，单独占一行当"战绩卡"，其余三项压成窄幅。
    // 四张等权卡会让眼睛找不到第一落点，这是"看着成熟"和"看着像仪表盘"的分界。
    const lead = cards.find((c) => c.id === 'skill') || cards[0];
    const subs = cards.filter((c) => c !== lead);
    const focusOf = (c) => (c === weakest ? 'weak' : c === strongest ? 'strong' : '');
    const areas = S.areas(p);
    /* 侧栏「总览」徽章：显示最弱领域。导航六格只回答"你在哪一页"，
       徽章补一句"这一页要解决什么"—— 总览页的答案就是短板在哪。
       无数据时写空串，CSS 的 :not(:empty) 让它不占位。 */
    const wArea = S.weakestArea(areas);
    const tabBadge = $('tab-badge');
    if (tabBadge) {
      tabBadge.textContent = wArea && (wArea.cn || wArea.short) ? (wArea.cn || wArea.short) : '';
      tabBadge.title = wArea && (wArea.cn || wArea.short)
        ? `最弱领域：${wArea.cn || wArea.short}${wArea.topPercent != null ? '（Top ' + C.fmtPct(wArea.topPercent) + '）' : ''}`
        : '';
    }
    const bands = C.bandsData(p);
    const stats = state.results ? C.resultsStats(state.results) : null;
    const hist = C.historySeries(state.history);
    const delta = C.historyDelta(state.history);

    /* 身份条：STEAMID 做成按钮（单击复制 / 长按开 Steam 资料），头像走 Steam 官方图（拿不到就退回字母缩写）。
       「发布 20261206T…」这种内部版本号对读者没有任何用，从正面拿掉，只留在趋势页脚注和算法页。 */
    const sid = String(p.playerId || '');
    const lv = C.levelInfo(p, meta);
    const setup = p.setup || null;
    const cm360 = setup && setup.cm360;
    const fpsSet = setup && setup.fps;
    /* 官网新给的增强数据：最佳榜单段位 + KovaaK's 设置/外设（拿不到就整行隐藏） */
    const bestRanks = state.ranks && state.ranks.best ? state.ranks.best.slice(0, 3) : [];
    const rkChips = bestRanks.map((b) => {
      const tip = [b.benchmarkName, b.difficultyName, b.rankName].filter(Boolean).join(' · ')
        + (b.top != null ? ' · Top ' + C.fmtPct(b.top) : '')
        + (b.position != null ? ' · #' + C.fmtInt(b.position) : '');
      return `<span class="rk-chip" title="${esc(tip)}"><i></i><span>${esc(b.benchmarkName)}</span><b>${esc(b.rankName)}</b></span>`;
    }).join('');
    const det = state.details && !state.details.pending ? state.details : null;
    const setChips = [];
    if (det) {
      const st = det.settings || {}, gear = det.gear || {};
      if (st.dpi) setChips.push(`<span class="set-chip"><em>DPI</em><b>${esc(st.dpi)}</b></span>`);
      if (st.fov) setChips.push(`<span class="set-chip"><em>FOV</em><b>${esc(st.fov)}</b></span>`);
      if (st.rawInput) setChips.push(`<span class="set-chip"><em>原始输入</em><b>${esc(st.rawInput)}</b></span>`);
      if (gear.mouse) setChips.push(`<span class="set-chip" title="鼠标：${esc(gear.mouse)}"><em>鼠标</em><b>${esc(gear.mouse)}</b></span>`);
      if (gear.monitor) setChips.push(`<span class="set-chip" title="显示器：${esc(gear.monitor)}"><em>显示器</em><b>${esc(gear.monitor)}</b></span>`);
      if (gear.keyboard) setChips.push(`<span class="set-chip" title="键盘：${esc(gear.keyboard)}"><em>键盘</em><b>${esc(gear.keyboard)}</b></span>`);
      if (gear.headset) setChips.push(`<span class="set-chip" title="耳机：${esc(gear.headset)}"><em>耳机</em><b>${esc(gear.headset)}</b></span>`);
      if (det.discord) setChips.push(`<span class="set-chip"><em>Discord</em><b>${esc(det.discord)}</b></span>`);
    }
    const idStrip = (rkChips || setChips.length) ? `
        <div class="id-strip">
          ${rkChips ? `<div class="ie-g"><span class="ie-k">最佳榜单</span><span class="ie-chips">${rkChips}</span></div>` : ''}
          ${setChips.length ? `<div class="ie-g is-grow"><span class="ie-k">设置与外设</span><span class="ie-chips">${setChips.join('')}</span></div>` : ''}
        </div>` : '';
    const identity = `
      <div class="panel identity">
        <div class="avatar" data-ava="${esc(sid)}" data-vanity="${esc(acctVanity(sid))}"><span>${esc((p.name || 'KZ').slice(0, 2).toUpperCase())}</span><img alt="" hidden></div>
        <div class="who">
          <div class="name">${esc(p.name || 'UNKNOWN')}${p.country ? `<span class="tag">${esc(p.country.toUpperCase())}</span>` : ''}</div>
          <div class="meta">
            <button type="button" class="sid-btn" data-copy="${esc(sid)}" data-profile="https://steamcommunity.com/profiles/${esc(sid)}" title="单击复制 SteamID64 · 长按打开 Steam 资料页">
              <span class="k">STEAMID</span><b>${esc(sid)}</b>
            </button>
            ${lv ? `<span class="lv-chip" title="等级按 Experience 换算（与 EVXL 官网同公式：第 100 名经验作锚点）· 当前 ${C.fmtNum(lv.experience)} XP · 距 ${lv.level + 1} 级还差 ${C.fmtNum(lv.toNext)} XP">
              <span class="lv-n">Lv <b>${lv.level}</b></span>
            <span class="lv-x">· ${C.fmtNum(lv.toNext)} XP → ${lv.level + 1}</span>
            </span>` : ''}
            ${cm360 ? `<span class="id-stat" title="成绩记录里的灵敏度中位数（${C.fmtInt(cm360.scenarios)} 个场景，范围 ${C.fmtNum(cm360.low)}–${C.fmtNum(cm360.high)} cm/360）">${C.fmtNum(cm360.median)} cm/360</span>` : ''}
            ${fpsSet ? `<span class="id-stat" title="成绩记录里的帧率中位数（${C.fmtInt(fpsSet.scenarios)} 个场景，范围 ${C.fmtInt(fpsSet.low)}–${C.fmtInt(fpsSet.high)} FPS）">${C.fmtInt(fpsSet.median)} FPS</span>` : ''}
          </div>
        </div>
        <div class="facts">
          <div class="fact" title="已打出成绩的场景数 / 进入总评排名至少需要的场景数"><span class="k">已打场景</span><span class="v">${C.fmtInt(p.scenarios)} 场<small>· 满 ${C.fmtInt(p.minScenarios)} 场可评级</small></span></div>
          <div class="fact"><span class="k">数据采集</span><span class="v">${C.fmtDate(p.collectedAt)}<small>${C.timeAgo(p.collectedAt)}</small></span></div>
          <div class="fact" title="全部成绩名次的中位数：一半成绩比它好，一半比它差。它不会被某一张特别强的图拉高，比「最佳名次」更能代表整体水平"><span class="k">中位名次</span><span class="v">#${C.fmtInt(p.highlights && p.highlights.typicalPosition)}<small title="这个名次在全部已评级玩家里的位置：Top 2.3% 即排在前 2.3%">Top ${C.fmtPct(p.highlights && p.highlights.typicalTopPercent)}</small></span></div>
          <div class="fact" title="所有成绩里最好的那一个 Top%"><span class="k">最佳 Top%</span><span class="v">${C.fmtPct(p.highlights && p.highlights.bestTopPercent)}</span></div>
        </div>
        ${idStrip}
      </div>`;

    const hero = `
      ${heroCard(lead, meta, hist, delta, focusOf(lead), true)}
      <div class="grid g-3 hero-subs">${subs.map((c) => heroCard(c, meta, hist, delta, focusOf(c))).join('')}</div>`;

    const radarPanel = `
      <div class="panel is-radar">
        <div class="panel-head">
          <div class="panel-title">领域雷达<span class="pt-en">RADAR</span></div>
          <div class="panel-tools">
            
            <button class="chip" data-act="goto-train-skills">去练这个领域</button>
          </div>
        </div>
        <div class="radar-wrap${narrowRadar() ? ' is-bars' : ''}">${areas.length ? (narrowRadar()
          ? CH.areaBars(trainAxes(areas), { interactive: true, showValues: true })
          : CH.radar(trainAxes(areas), { width: 460, height: 306, radius: 110, interactive: true, showValues: true })) : '<div class="empty">暂无领域数据</div>'}</div>
      </div>`;

    /* 名次门槛：原来是四张小图的 log 阶梯，六档刻度 + 当前值挤在 268px 宽的格子里，
       宽屏也照样压字。改成一张表：一行一个指标，只保留「当前 / 下一档 / 还差」三个数。 */
    const ctryCode = p.country ? String(p.country).toUpperCase() : '';
    const ladderRows = ['skill', 'career', 'consistency', 'versatility'].map((k) => {
      const c = cards.find((x) => x.id === k);
      if (!c) return '';
      const ms2 = c.milestone;
      const gap = c.gapToMilestone;
      const unranked = !(c.rank > 0);
      const cc2 = c.inCountry && c.inCountry.rank > 0 ? c.inCountry : null;
      const rankSub = unranked ? '' : `Top ${C.fmtPct(c.topPercent)}${cc2 ? ` · ${ctryCode ? ctryCode + ' ' : ''}#${C.fmtInt(cc2.rank)}` : ''}`;
      /* 单位随指标走：全面性 = 六领域 Top% 平均，门槛和差值都是百分比，标「分」是错的 */
      const unit = c.id === 'versatility' ? '%' : '分';
      const uSuf = unit === '%' ? '%' : '';
      const gapTxt = (c.id === 'consistency' && gap != null) ? Math.abs(gap).toFixed(2) : C.fmtNum(Math.abs(gap));
      const goalCell = unranked ? '<span class="muted">未进入排名</span>'
        : ms2 ? `<span class="mono">#${C.fmtInt(ms2.rank)}</span> · <span class="mono">${C.fmtNum(ms2.value)}${uSuf}</span>`
          : '<span class="muted">无门槛数据</span>';
      const gapCell = unranked ? '<span class="muted">—</span>'
        : (ms2 && gap != null) ? `<span class="gap"><i>${c.lowerIsBetter ? '↓' : '↑'}</i><b>${gapTxt}</b>${unit === '%' ? '%' : ' 分'}</span>`
          : '<span class="muted">—</span>';
      return `
        <tr>
          <td class="name"><b>${esc(c.cn)}</b><small>${esc(c.short || '')}</small></td>
          <td class="n">${c.value != null ? C.fmtNum(c.value) + uSuf : '—'}</td>
          <td class="n">${unranked ? '—' : `#${C.fmtInt(c.rank)}`}<small>${rankSub}</small></td>
          <td class="n">${goalCell}</td>
          <td class="n is-strong">${gapCell}</td>
        </tr>`;
    }).join('');

    const ladderPanel = `
      <div class="panel">
        <div class="panel-head">
          <div class="panel-title">名次门槛<span class="pt-en">THRESHOLDS</span></div>
        </div>
        <div class="table-wrap">
          <table class="tbl tbl-ladder">
            <thead><tr>
              <th scope="col">指标</th>
              <th scope="col" class="n">当前</th>
              <th scope="col" class="n">名次</th>
              <th scope="col" class="n">下一档门槛</th>
              <th scope="col" class="n">还差</th>
            </tr></thead>
            <tbody>${ladderRows || '<tr><td colspan="5" class="muted">暂无门槛数据</td></tr>'}</tbody>
          </table>
        </div>
      </div>`;

    /* 名次分布：原来柱状图 + 色块条讲的是同一件事，柱状图 y 轴还没刻度（看着像缺数据）。
       现在只留色块条，图例改成「区间 · 数量」两段对齐。 */
    /* 名次分布：色块条回答「整体长什么样」，下面的明细行给出每段条数与占比。
       原来图例是三列小字，撑不满这张卡 —— 右列集中度图更高，左列底下就空出一整块。 */
    const bandMax = bands && bands.share.length ? Math.max(...bands.share.map((b) => b.count), 1) : 1;
    /* 后端原始 label 是英文 "Lower half"；中文界面里显示为「后 50%」，
       既和 Top 50% 对称，也避免窄屏列宽不够被省略号截断。 */
    const bandLabel = (b) => (b.label === 'Lower half' ? '后 50%' : b.label);
    const bandLegend = bands && bands.share.length ? `
      <div class="stack" style="height:18px">${bands.share.map((b, i) => `<i style="width:${b.share.toFixed(2)}%;background:${SHARE_COLORS[i % SHARE_COLORS.length]}" title="${esc(bandLabel(b))} · ${b.count} 条"></i>`).join('')}</div>
      <div class="band-list">${bands.share.map((b, i) => `
        <div class="band-row">
          <i class="sw" style="background:${SHARE_COLORS[i % SHARE_COLORS.length]}"></i>
          <em title="${esc(bandLabel(b))}">${esc(bandLabel(b))}</em>
          <span class="bar" style="--p:${Math.max(2, (b.count / bandMax) * 100).toFixed(1)}%;--hc:${SHARE_COLORS[i % SHARE_COLORS.length]}"><i style="width:${Math.max(2, (b.count / bandMax) * 100).toFixed(1)}%;background:${SHARE_COLORS[i % SHARE_COLORS.length]}"></i></span>
          <b>${b.count}</b>
          <span class="pc">${b.share.toFixed(1)}%</span>
        </div>`).join('')}</div>` : '<div class="empty">暂无分布数据</div>';

    const bandPanel = `
      <div class="panel">
        <div class="panel-head">
          <div class="panel-title">名次分布<span class="pt-en">DISTRIBUTION</span></div>
          <div class="panel-tools"><span class="hint">${C.fmtInt(bands ? bands.total : 0)} 条成绩 · 按 Top% 分段</span></div>
        </div>
        ${bandLegend}
      </div>`;

    const concPanel = `
      <div class="panel">
        <div class="panel-head">
          <div class="panel-title">积分集中度<span class="pt-en">CONCENTRATION</span></div>
          <div class="panel-tools"><span class="hint">${stats ? `前 10 条占 ${C.fmtNum(stats.shareTop10, 1)}% · 横轴=条数(对数) · 虚线=均摊基准` : ''}</span></div>
        </div>
        ${stats ? CH.cumulativeChart(stats.cumulative, { width: 620, height: 190 }) : '<div class="empty">暂无成绩明细</div>'}
        ${stats ? `
          <div class="stat-row is-compact is-5" style="margin-top:var(--sp-1)">
            <div class="stat"><span class="k">前 5 条</span><span class="v">${C.fmtNum(stats.shareTop5, 1)}<small>%</small></span></div>
            <div class="stat"><span class="k">前10条</span><span class="v">${C.fmtNum(stats.shareTop10, 1)}<small>%</small></span></div>
            <div class="stat"><span class="k">前30条</span><span class="v">${C.fmtNum(stats.shareTop30, 1)}<small>%</small></span></div>
            <div class="stat" title="全部成绩名次的中位数：一半成绩比它好，一半比它差"><span class="k">中位名次</span><span class="v">#${C.fmtInt(stats.medianPosition)}</span></div>
            <div class="stat"><span class="k">基尼系数</span><span class="v">${C.fmtNum(stats.gini, 2)}</span></div>
          </div>` : ''}
      </div>`;

    /* 技能配色说明：原来单独占一个面板（还带「场景数」表头），为了解释"场景名为什么是彩色的"。
       现在压成 05 面板底部的一行小图例，颜色跟名字还是同一套。 */
    const allRows = (state.results && state.results.rows) || [];
    const legendRows = SKILL_GLOW_ORDER.map((sid) => {
      const g = SKILL_GLOW[sid];
      const mine = allRows.filter((r) => skillOf(r) === sid);
      return { sid, c: g.c, cn: g.cn, n: mine.length, sample: mine.length ? mine[0].name : '' };
    }).filter((x) => x.n > 0);
    const glowInline = legendRows.length ? `
      <div class="glow-inline">
        <span class="gi-hint">名字配色 = 技能</span>
        ${legendRows.map((x) => `<span class="gi" title="${esc(x.sample ? x.cn + ' · 例如 ' + x.sample : x.cn)}"><i style="--glow:${x.c}"></i>${esc(x.cn)}<b>${C.fmtInt(x.n)}</b></span>`).join('')}
      </div>` : '';

    const topResults = (p.highlights && p.highlights.topResults) || [];
    const tui = state.ui.top;
    const topSorted = sortRows(topResults, tui.sort, tui.dir);
    /* TOP 表按当前列顺序渲染：colgroup 兜住固定宽度，拖完列宽不塌 */
    const topCols = colOrder('top');
    const TOP_LABEL = { name: '场景', position: '名次', topPercent: 'Top%', points: '积分', score: '分数' };
    const TOP_W = { position: 96, topPercent: 76, points: 76, score: 96 };
    const topColGroup = `<colgroup><col style="width:30px">${topCols.map((k) => (k === 'name' ? '<col>' : `<col style="width:${TOP_W[k]}px">`)).join('')}</colgroup>`;
    const topHead = topCols.map((k) => th('top', k, TOP_LABEL[k], k !== 'name')).join('');
    const topCell = (r) => topCols.map((k) => {
      if (k === 'name') return glowName(r.name, r);
      if (k === 'position') return `<td class="n"><span class="pos-badge ${r.position <= 3 ? 'is-podium' : ''}">#${C.fmtInt(r.position)}</span></td>`;
      if (k === 'topPercent') return `<td class="n">${C.fmtPct(r.topPercent)}</td>`;
      if (k === 'points') return `<td class="n">${C.fmtNum(r.points)}</td>`;
      if (k === 'score') return `<td class="n">${r.score == null ? '—' : C.fmtNum(r.score)}</td>`;
      return '<td></td>';
    }).join('');
    const topPanel = `
      <div class="panel">
        <div class="panel-head">
          <div class="panel-title">积分最高成绩<span class="pt-en">TOP SCORES</span></div>
          <div class="panel-tools">
            <span class="hint">按积分贡献排序 · 前 ${Math.min(10, topResults.length)} 条</span>
            <button class="chip" data-act="goto" data-tab="results">全部成绩</button>
          </div>
        </div>
        <div class="table-wrap">
          <table class="tbl is-top">
            ${topColGroup}
            <thead><tr>
              <th scope="col" class="is-pad"></th>
              ${topHead}
            </tr></thead>
            <tbody>
              ${topSorted.slice(0, 10).map((r) => `
                <tr>
                  <td>${playBtn(B.scenarioUrl(r.name), '在 KovaaK\'s 中打开 ' + r.name)}</td>
                  ${topCell(r)}
                </tr>`).join('') || `<tr><td colspan="${topCols.length + 1}" class="muted">暂无</td></tr>`}
            </tbody>
          </table>
        </div>
        ${glowInline}
      </div>`;

    const labels = C.labelRows(p, meta);
    const bestLabel = labels[0], worstLabel = labels[labels.length - 1];
    const family = p.highlights && p.highlights.bestFamily;
    /* v1.21.61：这块整体推翻重做，改成「能力分档带」。
       旧版是「一条可视化带 + 三行对照」：三行只放最强/最弱/家族，中间 28 个标签全丢，
       面板靠 padding 撑高（桌面版一拉就露出上百像素空白），A/B/C 切换也只是换上面那条带子，
       骨架没变 —— 换皮不叫换设计。
       新形态没有「行」这个单位：31 个细分按 Top% 数量级落进 S/A/B/C/D 五档，
       每档一行 chip 流。强弱分布由 chip 的密度和档位直接读出来，不需要再画轴或频谱。 */
    const TIERS = [
      { k: 'S', r: '≤0.2%', max: 0.2, cls: 'is-s' },
      { k: 'A', r: '0.2–1%', max: 1, cls: 'is-a' },
      { k: 'B', r: '1–5%', max: 5, cls: 'is-b' },
      { k: 'C', r: '5–20%', max: 20, cls: 'is-c' },
      { k: 'D', r: '>20%', max: Infinity, cls: 'is-d' }
    ];
    const buckets = TIERS.map(() => []);
    labels.forEach((l) => {
      const v = l && l.topPercent != null ? Number(l.topPercent) : null;
      if (v == null) return;
      let i = 0;
      while (i < TIERS.length - 1 && v > TIERS[i].max) i++;
      buckets[i].push(l);
    });
    const strongCount = buckets[0].length + buckets[1].length;
    /* chip 从 <span> 升成 <button>：每颗都能点开动作菜单（加清单 / 开游戏 / 复制），
       不用再靠"记名字 → 去别的页搜"这一条路。 */
    const tierChip = (l) => `<button type="button" class="tier-chip" data-act="niche-scene" data-scene="${esc(l.name)}" title="${esc(l.name)}${l.parent ? ' · ' + esc(SKILL_CN[l.parent] || l.parent) : ''} · Top ${C.fmtPct(l.topPercent)} · #${C.fmtInt(l.rank)} · 点一下看能做什么"><b>${esc(l.name)}</b><i>${C.fmtPct(l.topPercent)}</i></button>`;
    const tierRowsHtml = TIERS.map((t, i) => {
      const arr = buckets[i];
      if (!arr.length) return '';
      return `<div class="tier-row ${t.cls}">
            <span class="tier-k">${t.k}</span>
            <span class="tier-r">${t.r}</span>
            <span class="tier-chips">${arr.map(tierChip).join('')}</span>
          </div>`;
    }).join('');

    /* 最强场景组：它回答的是“哪一组同源场景最值得继续练”，
       不是“哪些细分强/弱”。所以不做成第二面板，只压成强弱面板底部的一条结论：
       组名 + 已练/总组 + 最好名次 + 最好一局，展开才看变体。
       选择依据写在 why 里：这一组的最好名次最靠前，不是随便挑一个英文名。 */
    const famBlock = (() => {
      if (!family || !family.name) return '';
      const rows = (state.results && state.results.rows) || [];
      /* 不能用 rows[].family 分组：同属 Angelic 的场景在数据里分散在好几个 family id 上
         （Air Angelic 4 Voltaic Easy 与 …Easy 90% 就不是一个 id），按 id 分组只会剩三两条。
         按场景组名做整词匹配反而稳，psalmTS angelic click 这类变体也能一起收进来。 */
      const token = String(family.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp('(^|[^A-Za-z])' + token + '($|[^A-Za-z])', 'i');
      let members = rows.filter((r) => r.name && re.test(r.name));
      members = members.slice().sort((a, b) => (a.topPercent == null ? 1e9 : a.topPercent) - (b.topPercent == null ? 1e9 : b.topPercent));
      const bf = family.bestFinish || {};
      const bestTop = bf.players ? (bf.position / bf.players) * 100 : null;
      const played = family.played != null ? family.played : members.length;
      const total = family.scenarios != null ? family.scenarios : '—';
      const bestRank = family.bestPosition != null ? '#' + C.fmtInt(family.bestPosition) : '—';
      const bestTopTxt = bestTop == null ? '—' : 'Top ' + bestTop.toFixed(2) + '%';
      /* 变体不摊成一整列：先给分布条，再按 S/A/B/C/D 分组、双列排。
         24 条时先看到的是结构，不是 24 行同名场景；单个变体仍然可点开动作菜单。 */
      const famBands = TIERS.concat(members.some((r) => r.topPercent == null)
        ? [{ k: '—', r: '未定级', max: Infinity, cls: 'is-u' }] : []);
      const famBuckets = famBands.map(() => []);
      members.forEach((r) => {
        const v = r.topPercent == null ? null : Number(r.topPercent);
        if (v == null) { famBuckets[famBands.length - 1].push(r); return; }
        let i = 0;
        while (i < TIERS.length - 1 && v > TIERS[i].max) i++;
        famBuckets[i].push(r);
      });
      let rowIdx = 0;
      const memRows = famBands.map((b, bi) => {
        const arr = famBuckets[bi];
        if (!arr.length) return '';
        const buttons = arr.map((r) => {
          const idx = rowIdx++;
          return `<button type="button" class="nf-i" style="--i:${idx}" data-act="niche-scene" data-scene="${esc(r.name)}" title="${esc(r.name)} · #${C.fmtInt(r.position)} / ${C.fmtInt(r.players)} · 点一下看能做什么">
            <span class="nf-i-k ${b.cls}"></span>
            <b>${esc(r.name)}</b>
            <i>Top ${C.fmtPct(r.topPercent)}<span> · #${C.fmtInt(r.position)}</span></i>
          </button>`;
        }).join('');
        return `<section class="nf-band ${b.cls}">
          <div class="nf-band-h">
            <span class="nf-band-k">${esc(b.k)}</span>
            <span class="nf-band-r">${esc(b.r)}</span>
            <span class="nf-band-n">${arr.length} 个</span>
          </div>
          <div class="nf-band-grid">${buttons}</div>
        </section>`;
      }).join('');
      const dist = famBands.map((b, i) => ({ ...b, n: famBuckets[i].length })).filter((b) => b.n > 0);
      const distBar = dist.map((b) => `<i class="nf-dist-seg ${b.cls}" style="--n:${b.n}" title="${esc(b.k)} ${esc(b.r)} · ${b.n} 个"></i>`).join('');
      const distKey = dist.map((b) => `<span><i class="${b.cls}"></i>${esc(b.k)} <b>${b.n}</b></span>`).join('');
      return `<div class="niche-fam">
          <div class="nf-head">
            <span class="nf-kind" title="同一场景的不同难度与变体；这里显示你成绩最靠前的一组">最强场景组</span>
            <span class="nf-name">${esc(family.name)}</span>
            <span class="nf-sum">${played} / ${total} 已练 · 最好 ${bestRank} · ${bestTopTxt}</span>
          </div>
          <p class="nf-why">你在这一组的最好名次最靠前，适合按难度阶梯继续练。</p>
          <div class="nf-bestline">最佳一局 <b>${esc(bf.name || '—')}</b>${bf.players ? `<span>${C.fmtInt(bf.players)} 人</span>` : ''}</div>
          ${members.length ? `<button type="button" class="nf-toggle" data-act="niche-fam" data-open-label="查看 ${members.length} 个变体" data-close-label="收起变体">
            <span class="nf-t-txt">查看 ${members.length} 个变体</span><span class="nf-t-car">▾</span>
          </button>
          <div class="nf-list" hidden>
            <div class="nf-dist">
              <div class="nf-dist-head"><span>变体分布</span><span>${members.length} 个已练</span></div>
              <div class="nf-dist-bar">${distBar}</div>
              <div class="nf-dist-key">${distKey}</div>
            </div>
            ${memRows}
          </div>` : ''}
        </div>`;
    })();

    const specPanel = `
      <div class="panel niche-panel">
        <div class="panel-head">
          <div class="panel-title">强项与短板<span class="pt-en">NICHE</span></div>
          <div class="panel-tools"><span class="hint">${labels.length} 个细分 · 按 Top% 分五档 · 点标签可操作</span></div>
        </div>
        <div class="tier-list">${tierRowsHtml}</div>
        <div class="niche-foot">
          <div class="nf-x is-best">
            <span class="nf-x-k">最强细分</span>
            <b>${esc(bestLabel.name)}</b>
            <span class="nf-x-v">Top ${C.fmtPct(bestLabel.topPercent)}</span>
          </div>
          <div class="nf-x is-worst">
            <span class="nf-x-k">最弱细分</span>
            <b>${esc(worstLabel.name)}</b>
            <span class="nf-x-v">Top ${C.fmtPct(worstLabel.topPercent)}</span>
          </div>
        </div>
      </div>`;

    preserveScroll(() => {
      setScreenHtml(host, `
      <div class="ov-top">
        ${identity}
        ${hero}
      </div>
      ${recipePanelHtml(famBlock)}
      <div class="section-head">
        <div class="section-title"><h2>能力分析</h2><span class="en">SKILLS</span></div>
        ${delta ? `<div class="section-note" title="本地快照时间：每次同步在这里存一条历史，用来算趋势和涨跌">本地快照 ${C.fmtDate(delta.since, true)}</div>` : ''}
      </div>
      <div class="ov-main">
        <div class="ov-col">${radarPanel}${bandPanel}</div>
        <div class="ov-col">${ladderPanel}${concPanel}</div>
      </div>
      <div class="ov-bottom">${specPanel}${topPanel}</div>
    `);
    });
    playIntro(host);
    /* 总览单独重画（目标/趋势范围/数据刷新）时，横向表格遮罩也要跟着重算 */
    requestAnimationFrame(syncAllHscroll);
  }

  /* 第 33 轮（D21/D22）：积分集中度原来是六色相堆叠（青绿/冰蓝/柠檬/琥珀/粉/灰蓝），
     六条竖带并排像一列色卡。同档位是一个"从强到弱"的序数，用单色相明度阶梯即可。 */
  const SHARE_COLORS = ['#4DE3FF', '#8FECFF', '#C6F4FF', '#8A949E', '#5E6872', '#3C444C'];

  /* ---------------------------------------------- 总评卡：目标 / 预测 / 趋势范围 / 明细 */
  const HERO_RANGES = ['7', '30', 'all'];
  const HERO_RANGE_CN = { '7': '近 7 天', '30': '近 30 天', all: '全部' };

  function heroGoalOf(cardId) {
    const pid = state.cfg && state.cfg.playerId;
    const g = state.hero && state.hero.goals ? state.hero.goals[pid] : null;
    const v = g ? Number(g[cardId]) : NaN;
    return isFinite(v) && v > 0 ? Math.round(v) : null;
  }
  function heroSetGoal(cardId, rank) {
    const pid = state.cfg && state.cfg.playerId;
    if (!pid) return;
    const g = state.hero.goals[pid] || (state.hero.goals[pid] = {});
    if (rank == null) delete g[cardId]; else g[cardId] = Math.round(rank);
    saveHero();
  }

  /** 名次提升速度（名次越小越好）：优先看最近 30 天内的快照，点太少再退回全部 */
  function heroVelocity(cardId) {
    const list = (state.history || [])
      .filter((h) => h && h.t && h.ratings && h.ratings[cardId] && h.ratings[cardId].rank > 0)
      .sort((a, b) => new Date(a.t).getTime() - new Date(b.t).getTime());
    if (list.length < 2) return null;
    const last = new Date(list[list.length - 1].t).getTime();
    const win = list.filter((h) => last - new Date(h.t).getTime() <= 30 * 864e5);
    const use = win.length >= 2 ? win : list;
    const a = use[0], b = use[use.length - 1];
    const days = (new Date(b.t).getTime() - new Date(a.t).getTime()) / 864e5;
    if (!(days >= 0.5)) return null;
    const gain = a.ratings[cardId].rank - b.ratings[cardId].rank;   // 正数 = 名次提升
    return { perDay: gain / days, days, gain, n: use.length };
  }

  /** 达成预测文案：速度不够 / 数据不足时如实说明，不硬编一个数字 */
  function heroEta(gap, cardId) {
    const v = heroVelocity(cardId);
    if (!v) return { txt: '数据不足', tip: '至少要两次间隔半天以上的同步快照，才能估出提升速度' };
    const span = `近 ${Math.max(1, Math.round(v.days))} 天（${v.n} 次同步）`;
    if (v.perDay <= 0) {
      return { txt: '速度不足', tip: `${span}名次${v.gain === 0 ? '持平' : '下降 ' + C.fmtInt(Math.abs(v.gain)) + ' 名'}，按这个速度到不了目标` };
    }
    const d = gap / v.perDay;
    const base = `${span}平均每天提升 ${C.fmtNum(v.perDay, 1)} 名`;
    if (d < 1) return { txt: '1 天内', tip: base };
    if (d < 30) return { txt: `约 ${Math.round(d)} 天`, tip: base };
    if (d < 365) return { txt: `约 ${Math.round(d / 30)} 个月`, tip: base };
    return { txt: `约 ${(d / 365).toFixed(1)} 年`, tip: base };
  }

  /** 按范围截取趋势点；范围内点太少就退回全部（宁可范围不准，也不要空白） */
  function heroSeries(cardId, range) {
    const all = ((C.historySeries(state.history).series[cardId]) || []).filter((p) => p && p.value != null);
    if (range === 'all' || all.length < 2) return all;
    const last = new Date(all[all.length - 1].t).getTime();
    const days = range === '7' ? 7 : 30;
    const cut = all.filter((p) => last - new Date(p.t).getTime() <= days * 864e5);
    return cut.length >= 2 ? cut : all;
  }

  /** 变化明细浮层：上次同步以来四项各自的名次 / 分数变化 */
  function heroDeltaHtml() {
    const d = C.historyDelta(state.history);
    const cards = C.ratingCards(state.player, state.meta);
    if (!d) {
      const hasOwn = cards.some((c) => c.deltaRank != null || c.deltaValue != null);
      if (!hasOwn) {
        return `<div class="hp-head">变化明细</div>
          <div class="hp-sub">本地尚无两次同步快照，官方接口亦未提供最近一次变化。可在「设置 → 数据」中点击「记录快照」，此后每次同步都会留下对比。</div>`;
      }
      const rows = cards.map((c) => `<div class="hp-row"><span class="k">${esc(c.label)}</span>${deltaBadge(c.deltaRank, c.deltaValue, c.lowerIsBetter)}</div>`).join('');
      return `<div class="hp-head">最近一次变化</div>
        <div class="hp-sub">本地尚无两次同步快照，暂无法给出对比区间。以下变化来自官方接口的最近一次记录。</div>
        <div class="hp-rows">${rows}</div>`;
    }
    const days = Math.max(0, (new Date(d.to).getTime() - new Date(d.since).getTime()) / 864e5);
    const rows = cards.map((c) => {
      const hd = d.ratings[c.id];
      return `<div class="hp-row"><span class="k">${esc(c.label)}</span>${hd ? deltaBadge(hd.dRank, hd.dValue, c.lowerIsBetter) : '<span class="delta is-flat">—</span>'}</div>`;
    }).join('');
    const scen = d.dScenarios ? ` · 新打场景 ${d.dScenarios > 0 ? '+' : '−'}${Math.abs(d.dScenarios)}` : '';
    return `<div class="hp-head">上次同步以来</div>
      <div class="hp-sub">${esc(C.fmtDate(d.since, true))} → ${esc(C.fmtDate(d.to, true))} · ${C.fmtNum(days, 1)} 天${esc(scen)}</div>
      <div class="hp-rows">${rows}</div>
      <div class="hp-foot"><button class="chip is-mini" data-act="goto" data-tab="history">看趋势页</button></div>`;
  }

  function showHeroPop(anchor, html) {
    let pop = $('hero-pop');
    if (!pop) { pop = el('div', 'hero-pop'); pop.id = 'hero-pop'; document.body.appendChild(pop); }
    pop.innerHTML = html;
    pop.classList.add('is-on');
    const r = anchor.getBoundingClientRect();
    const w = pop.offsetWidth, h = pop.offsetHeight;
    let x = r.right - w;
    x = Math.max(8, Math.min(x, window.innerWidth - w - 8));
    let y = r.bottom + 8;
    if (y + h > window.innerHeight - 8) y = Math.max(8, r.top - h - 8);
    pop.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
  }
  function hideHeroPop() { const p = $('hero-pop'); if (p) p.classList.remove('is-on'); }

  function showHeroTip(x, y, text) {
    let tip = $('hero-tip');
    if (!tip) { tip = el('div', 'hero-tip'); tip.id = 'hero-tip'; document.body.appendChild(tip); }
    tip.textContent = text;
    tip.classList.add('is-on');
    const w = tip.offsetWidth, h = tip.offsetHeight;
    let tx = x + 12, ty = y + 14;
    if (tx + w > window.innerWidth - 8) tx = x - w - 12;
    if (ty + h > window.innerHeight - 8) ty = y - h - 12;
    tip.style.transform = 'translate(' + Math.round(Math.max(8, tx)) + 'px,' + Math.round(Math.max(8, ty)) + 'px)';
  }
  function hideHeroTip() { const t = $('hero-tip'); if (t) t.classList.remove('is-on'); }

  /** 点目标 chip → 就地变输入框；回车/失焦保存，Esc 取消 */
  function startGoalEdit(chip, cardId) {
    const cur = heroGoalOf(cardId);
    const inp = el('input', 'goal-input');
    inp.type = 'number'; inp.min = '1'; inp.step = '1';
    inp.value = cur ? String(cur) : '';
    inp.placeholder = '目标名次';
    inp.setAttribute('aria-label', '目标名次');
    let done = false;
    const finish = (commit) => {
      if (done) return;
      done = true;
      if (commit) {
        const raw = inp.value.trim();
        if (raw === '') { heroSetGoal(cardId, null); toast('已清除目标'); }
        else {
          const v = Number(raw);
          if (isFinite(v) && v > 0) { heroSetGoal(cardId, v); toast('目标已设定：#' + C.fmtInt(Math.round(v)), 'ok'); }
          else { toast('目标名次需为大于 0 的整数', 'err'); }
        }
      }
      renderOverview();
    };
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); finish(true); }
      else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
      e.stopPropagation();          // 别让数字键触发全局切页
    });
    inp.addEventListener('blur', () => finish(true));
    chip.replaceWith(inp);
    inp.focus();
    inp.select();
  }

  function cycleHeroRange() {
    const i = HERO_RANGES.indexOf(state.hero.range);
    state.hero.range = HERO_RANGES[(i + 1) % HERO_RANGES.length];
    saveHero();
    toast('趋势范围：' + HERO_RANGE_CN[state.hero.range]);
    renderOverview();
  }

  /** 「去练」的候选场景：已打的（推到 Top 1% 能多拿多少）+ 未打的高分场景 */
  function cardCandidates() {
    const out = [];
    for (const u of state.upside || []) {
      const t = (u.byId && (u.byId.top1 || u.byId.top10)) || null;
      if (!t || !(t.points > 0)) continue;
      out.push({ id: u.leaderboardId, name: u.name, skills: u.skills || [], played: true, points: t.points, gain: t.gain });
    }
    const k = state.cal ? state.cal.k : 1;
    for (const un of state.unplayed || []) {
      const pts = (un.estPoints || 0) * k;
      if (!(pts > 0)) continue;
      out.push({ id: un.leaderboardId, name: un.name, skills: un.skills || [], played: false, points: pts, gain: pts });
    }
    return out;
  }

  /**
   * 为一张总评卡挑出「最能涨这一项」的具体场景。
   *
   * 之前只是跳到最弱领域 —— 领域弱不代表里面任何一个场景都值得练，
   * 用户要看的是"哪个项目刷了最涨"。这里逐个场景丢进评分模型模拟一次，取增量最大的。
   *
   * 候选池按各卡语义限定，否则四项都会被"新增一条高价值成绩"主导、跳到同一个场景：
   *   Peak       → 只看已打场景（它涨分靠的是刷新自己的最好成绩）
   *   Experience → 只看未打场景（它涨分靠的是多打）
   *   平均表现    → 只看已打场景（它涨分靠的是把拖后腿的成绩补上来）
   *   全面性      → 无法离线模拟，限定在最该补的领域里挑
   */
  function bestPickForCard(cardId) {
    const p = state.player, meta = state.meta;
    if (!p || !state.results || !meta) return null;
    const areas = S.areas(p);
    if (!areas.length) return null;
    const all = cardCandidates();
    if (!all.length) return null;

    let pool, key;
    if (cardId === 'skill') { pool = all.filter((c) => c.played); key = 'skill'; }
    else if (cardId === 'career') { pool = all.filter((c) => !c.played); key = 'career'; }
    else if (cardId === 'consistency') { pool = all.filter((c) => c.played); key = 'consistency'; }
    else if (cardId === 'versatility') {
      const worst = (a) => (a.topPercent == null ? 100 : a.topPercent);
      const area = areas.slice().sort((a, b) => (a.played === b.played ? 0 : a.played ? 1 : -1) || (worst(b) - worst(a)))[0];
      pool = all.filter((c) => (c.skills || []).includes(area.id));
      key = 'career';               // 领域内用积分增量当代理指标
    } else return null;
    if (!pool.length) pool = all;     // 该卡语义下没有候选 → 退回全集，别让按钮失效
    if (!['skill', 'career', 'consistency'].includes(key)) return null;

    const base = C.baseline(state.results, meta, p);
    let best = null;
    for (const c of pool) {
      const sim = C.simulate(state.results, [{ leaderboardId: c.id, name: c.name, careerPoints: c.points, skills: c.skills }], meta, base.calibRanks);
      const d = sim[key].value - base.sim[key].value;
      if (!best || d > best.delta) best = Object.assign({}, c, { delta: d, metric: key });
    }
    return best;
  }

  const CARD_METRIC_CN = { skill: 'Peak 峰值', versatility: '全面性', career: 'Experience 经验', consistency: '平均表现' };

  /** 「去练」：跳到训练页，把它定位并高亮出来 */
  /** 从任意场景名跳训练页：只设搜索词就够 —— 训练页一旦有搜索词就跨全部领域找，
      不用先猜它属于哪个领域（NICHE 里点一颗 chip 走这条路）。 */
  function gotoTrainScene(name) {
    if (!name) return;
    const ui = state.ui.train;
    ui.view = 'skills';
    ui.label = '';
    ui.q = name;
    ui.list = 'played';
    switchTab('train', { keepScroll: false });
    renderTrain();
    const box = document.querySelector('#scr-train .train-q input, #scr-train input[type="search"]');
    if (box) { try { box.focus({ preventScroll: true }); box.select && box.select(); } catch (e) {} }
  }

  function gotoBestScenario(cardId) {
    const p = state.player;
    if (!p) { toast('暂无领域数据', 'err'); return; }
    if (!state.scenarios || !state.scenarios.length) {
      toast('正在载入场景积分表…');
      ensureScenarios().then(() => gotoBestScenario(cardId));
      return;
    }
    const pick = bestPickForCard(cardId);
    if (!pick) { gotoWeakArea(cardId); return; }
    const areas = S.areas(p);
    const areaId = (pick.skills || []).find((s) => areas.some((a) => a.id === s)) || state.ui.train.kind || areas[0].id;
    const ui = state.ui.train;
    ui.view = 'skills';
    ui.kind = areaId;
    ui.label = '';
    ui.q = '';
    ui.list = pick.played ? 'played' : 'unplayed';
    ui.sort = pick.played ? 'gain' : 'est';
    ui.dir = 'desc';
    switchTab('train', { keepScroll: false });
    renderTrain();
    focusTrainRow(pick, cardId);
  }

  /** 渲染完训练页后，把目标行滚到视野中间并高亮；找不到就退回搜索框定位 */
  function focusTrainRow(pick, cardId) {
    const host = $('scr-train');
    if (!host) return;
    const esc2 = (s) => String(s).replace(/"/g, '\\"');
    let row = host.querySelector('.tr-row[data-lb="' + esc2(pick.id) + '"]');
    if (!row) {
      // 列表里没有（被人数门槛 / 排序截断）→ 直接用搜索框把它搜出来
      state.ui.train.q = pick.name;
      renderTrain();
      row = host.querySelector('.tr-row[data-lb="' + esc2(pick.id) + '"]');
    }
    const cn = CARD_METRIC_CN[cardId] || '这一项';
    const gainTxt = pick.delta != null && isFinite(pick.delta) ? '，预计 +' + C.fmtNum(pick.delta) : '';
    if (row) {
      row.classList.add('is-focus');
      try { row.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { row.scrollIntoView(); }
      toast(`已定位到最涨${cn}的场景：${pick.name}${gainTxt}`, 'ok');
    } else {
      toast(`最涨${cn}的场景是 ${pick.name}${gainTxt}`, 'ok');
    }
  }

  /** 「去练」兜底：跳到训练页并选中这个指标最该补的领域 */
  function gotoWeakArea(cardId) {
    const areas = S.areas(state.player);
    if (!areas.length) { toast('暂无领域数据', 'err'); return; }
    const worst = (a) => (a.topPercent == null ? 100 : a.topPercent);
    let target;
    if (cardId === 'versatility') {
      // 全面性看的是覆盖：未涉及领域优先，其次 Top% 最差
      target = areas.slice().sort((a, b) => (a.played === b.played ? 0 : a.played ? 1 : -1) || (worst(b) - worst(a)))[0];
    } else {
      target = S.weakestArea(areas);
    }
    if (!target) { toast('暂无领域数据', 'err'); return; }
    gotoTrainKind(target.id);
    toast('已跳转至训练页 · ' + (cardId === 'versatility' ? '覆盖最少的领域：' : '短板优先：') + (target.cn || target.name), 'ok');
  }

  function heroCard(c, meta, hist, delta, focus, lead) {
    const range = state.hero.range;
    const series = heroSeries(c.id, range);
    const cc = c.inCountry && c.inCountry.rank > 0 ? c.inCountry : null;
    const ccCode = state.player && state.player.country ? String(state.player.country).toUpperCase() : '';
    const ccTxt = cc ? `${ccCode ? ccCode + ' ' : ''}#${C.fmtInt(cc.rank)}` : '';
    const ccTip = cc ? `${ccCode || '国家/地区'}第 ${C.fmtInt(cc.rank)} 名${cc.population ? '（' + C.fmtInt(cc.population) + ' 人中的国家/地区榜）' : ''}` : '';
    const hd = delta && delta.ratings ? delta.ratings[c.id] : null;
    const ms = c.milestone;
    const goal = heroGoalOf(c.id);
    /* 单位跟着指标走：全面性算的是「六领域 Top% 平均」，差值本身是百分点，
       再标「分」就是错的（2956 行那张表早就按这个口径改过，这里漏了）。 */
    const unit = c.lowerIsBetter ? ' 个百分点' : ' 分';
    let prog = 100, note = '已是最高档', noteTip = '';
    /* 三栏重排后，同一句"差多少"要在两个坐标系里各说一次，所以拆成三条文案：
       note     —— 副卡沿用（副卡没有阶梯，必须一句话说清）
       leadNote —— 主区第三栏：分数差 / 剩余时间，落在「进度条」这一套刻度上
       ladderNote — 阶梯脚注：名次差，落在「名次轴」那套刻度上
       第 44 轮之前，两者挤在同一句「距 #1,000 还差 404 分」里，单位互相污染。 */
    let leadNote = '', ladderNote = '', hmKick = '';
    if (ms && c.rank > 0) {
      const anchors = (meta && meta.ratingAtRank && meta.ratingAtRank[c.id]) || {};
      const tiers = [1, 10, 100, 1000, 10000, 100000].filter((r) => anchors[r] != null);
      const worse = tiers.find((r) => r > c.rank);
      const lr = (r) => Math.log10(Math.max(1, r));
      const achieved = !!goal && goal >= c.rank;
      // 进度条终点：有目标就用目标名次，否则用下一档里程碑
      const endRank = goal && goal < c.rank ? goal : ms.rank;
      prog = achieved ? 100 : ((worse && endRank < worse)
        ? Math.max(2, Math.min(100, ((lr(worse) - lr(c.rank)) / (lr(worse) - lr(endRank))) * 100))
        : 100);
      const msNote = `距 #${C.fmtInt(ms.rank)} 还差 ${C.fmtNum(Math.abs(c.gapToMilestone))}${unit}`;
      const msShort = `还差 ${C.fmtNum(Math.abs(c.gapToMilestone))}${unit}`;
      if (goal && goal < c.rank) {
        const gap = c.rank - goal;
        const eta = heroEta(gap, c.id);
        note = `目标 #${C.fmtInt(goal)} · 还差 ${C.fmtInt(gap)} 名 · ${eta.txt}`;
        noteTip = `${eta.tip} · ${msNote}`;
        /* ETA 只有在两次半天以上的快照之后才算得出来。算不出来时不能把
           「数据不足」当结论摆在进度条下面 —— 那是"没信息"，不是"信息"。
           退回分数差，至少让人知道还差多少分。 */
        leadNote = (eta.txt === '数据不足' || eta.txt === '速度不足') ? msShort : eta.txt;
        ladderNote = `差 ${C.fmtInt(gap)} 名`;
        hmKick = `到目标 #${C.fmtInt(goal)}`;
      } else if (achieved) {
        note = `目标 #${C.fmtInt(goal)} · 已达成`;
        noteTip = msNote;
        leadNote = '已达成';
        ladderNote = goal === c.rank ? '目标已达成' : `已达成 · 领先 ${C.fmtInt(goal - c.rank)} 名`;
        hmKick = `目标 #${C.fmtInt(goal)}`;
      } else {
        note = msNote;
        leadNote = msShort;
        /* ms 是"还没达到的那一档"，名次比当前更靠前（数字更小），
           差值的减法方向必须取绝对值，否则会写成「差 -459 名」。 */
        ladderNote = '';   /* 默认状态只在进度条讲一次下一档；阶梯脚注留给用户自设目标 */
        hmKick = `到下一档 #${C.fmtInt(ms.rank)}`;
      }
    } else if (goal) {
      note = `目标 #${C.fmtInt(goal)} · 尚未进入排名`;
      leadNote = '尚未进入排名';
      ladderNote = `目标 #${C.fmtInt(goal)}`;
      hmKick = `目标 #${C.fmtInt(goal)}`;
    }
    /* 只留名次变化：原始分数变化（-0.0209 那种）对一眼扫读没有增量，
       想看完整明细点右上角徽标即可，那边仍是 deltaBadge 的完整版。 */
    const dRankOnly = hd ? hd.dRank : c.deltaRank;
    const badge = dRankOnly == null || dRankOnly === 0
      ? '<span class="delta is-flat">持平</span>'
      : `<span class="delta ${dRankOnly < 0 ? 'is-up' : 'is-down'}">${dRankOnly < 0 ? '▲' : '▼'} ${Math.abs(dRankOnly)}</span>`;
    /* 主次角标：原来挂在卡底、红底红框，和卡片自己的短文案贴在一起，
       被读成"这一项该优先练"；现在并进标题行，只作"四项里排第几"的注脚。 */
    const focusBadge = focus === 'weak'
      ? '<span class="hero-focus is-weak" title="四项总评里排名最靠后的一项">最弱项</span>'
      : focus === 'strong' ? '<span class="hero-focus is-strong" title="四项总评里排名最靠前的一项">最强项</span>' : '';
    const goalChip = goal
      ? `<button class="goal-chip is-set" data-act="hero-goal" data-card="${esc(c.id)}" title="点击修改目标名次">目标 #${C.fmtInt(goal)}</button>`
      : `<button class="goal-chip" data-act="hero-goal" data-card="${esc(c.id)}" title="给这一项设一个目标名次">+ 目标</button>`;
    const spark = series.length > 1
      ? `<span class="hero-spark" data-act="hero-range" data-card="${esc(c.id)}" title="悬停看数值 · 点击切换范围（当前：${HERO_RANGE_CN[range]}）">${CH.sparkline(series, { width: 78, height: 20, invert: c.lowerIsBetter })}</span>`
      : '';
    const topRow = `
        <div class="hero-top">
          <div class="hero-label">
            <span class="en">${esc(c.label)}</span>
            <span class="cn">${esc(c.cn)}</span>
          </div>
          ${focusBadge}
          <button class="delta-btn" data-act="hero-delta" data-card="${esc(c.id)}" title="点击查看变化明细">${badge}</button>
        </div>`;
    /* 副卡不再放「+ 目标」：目标统一收进 lead 卡的名次阶梯头部，一处就够。 */
    const valRow = `
        <div class="hero-valrow">
          <div class="hero-value"><span class="num" data-count-to="${esc(String(c.value))}"${c.id === 'versatility' ? ' data-count-suffix="%"' : ''}>${heroFmt(c.value)}${c.id === 'versatility' ? '%' : ''}</span>${c.lowerIsBetter ? '<small>越低越好</small>' : ''}</div>
        </div>`;
    /* lead 卡的名次块竖排三行：#名次 / 人数 / Top%。横排一句话在 120px 的窄栏里
       会被折成三行且折点不可控，不如直接按三段排。 */
    const rankRow = lead
      ? `<div class="hero-rank is-stack"><b>#${C.fmtInt(c.rank)}</b><span class="hr-meta">${C.fmtInt(c.population)} 人${cc ? ` · <span class="hr-cc" title="${esc(ccTip)}">${esc(ccTxt)}</span>` : ''}</span></div>`
      : `<div class="hero-rank" title="${C.fmtInt(c.population)} 人参与这一项排名${cc ? ' · ' + esc(ccTip) : ''}"><b>#${C.fmtInt(c.rank)}</b><span>Top ${C.fmtPct(c.topPercent)}${cc ? ` <span class="hr-cc">· ${esc(ccTxt)}</span>` : ''}</span></div>`;
    const progRow = `<div class="progress" style="--p:${prog.toFixed(1)}%"><i style="width:${prog.toFixed(1)}%"></i></div>`;
    const noteRow = `<div class="progress-note"><span title="${esc(noteTip)}">${lead ? esc(leadNote) : esc(note)}</span>${spark}</div>`;
    const body = `${topRow}${valRow}${rankRow}${progRow}${noteRow}`;
    /* 主按钮只在 lead 卡保留；三张副卡不再重复「去练」，脚注只留指标口径。 */
    const shortHead = c.id === 'versatility' ? '六领域 Top% 均值' : (c.short || '').split('·')[0].trim();
    const foot = lead
      ? `<div class="hero-foot"><span class="hf-l" aria-hidden="true"></span><span class="hf-r"><button class="chip is-mini" data-act="train-weak" data-card="${esc(c.id)}" title="跳到训练页，直接定位到最能涨这一项的那个场景 · ${c.lowerIsBetter ? 'Top% 越低越强' : '分数越高越强'}">按最弱项开始练</button></span></div>`
      : `<div class="hero-foot"><span class="hf-l" title="${esc(c.short || '')}">${esc(shortHead)}</span></div>`;
    if (lead) {
      const ladder = c.rank > 0
        ? leadLadder({ row: c, goal, chip: goalChip, note: ladderNote })
        : '';
      return `<div class="panel hero-card is-lead${focus ? ' is-' + focus : ''}">
        ${rankRing(c.topPercent, 0)}
        <div class="hero-main">
          ${topRow}
          ${valRow}
          ${rankRow}
          <div class="hm-goal"><span class="hm-k">${esc(hmKick)}</span>${progRow}${noteRow}</div>
        </div>
        ${ladder}
        ${foot}
      </div>`;
    }
    return `<div class="panel hero-card${focus ? ' is-' + focus : ''}">${body}${foot}</div>`;
  }

  /* 名次阶梯：一条对数刻度轴，四档 100 / 1,000 / 10,000 / 100,000。
     第 44 轮重做（方案甲配套），四层几何全部以轴为基准、用 CSS 变量定位：
       --p  点位在轴上的比例（0–1），由 calc(var(--in) + --p * (100% - 2*--in)) 换算成 left
       --p1/--p2 段（档位带 / 目标高亮段）的两个端点
     位置不再由 JS 拼 calc 字符串，所以窄屏只要改 --in 一个变量，整套刻度跟着缩，
     不会像 22/41 轮那样出现"1440 对得上、1280 就叠在一起"。 */
  function leadLadder({ row: c, goal, chip, note }) {
    const pct = (r) => {
      if (!r || !isFinite(r) || r <= 0) return null;
      const v = (Math.log10(r) - 2) / 3;      // 100 → 0，100,000 → 1
      return Math.max(0, Math.min(1, v));
    };
    const TIERS = [100, 1000, 10000, 100000];
    const ABBR = { 100: '100', 1000: '1k', 10000: '10k', 100000: '100k' };
    const at = (p) => `--p:${p.toFixed(4)}`;
    const span = (a, b) => `--p1:${a.toFixed(4)};--p2:${b.toFixed(4)}`;
    const now = pct(c.rank);
    /* 刻度标签备两套文案：≤1280 用 #1k/#10k/#100k（四个完整数字在那个宽度下只剩
       24px 空隙），≥1281 换回完整数字。用 CSS 切而不是重渲染，窗口缩放时不会错位。 */
    const ticks = TIERS.map((r) => {
      const p = pct(r);
      if (p == null) return '';
      return `<span class="ladder-tick" style="${at(p)}"><b><span class="tb-full">#${C.fmtInt(r)}</span><span class="tb-abbr">#${ABBR[r]}</span></b></span>`;
    }).join('');
    /* 三段档位带：面积表达"左强右弱"，不占横向空间（这块只有 ~280px 宽，
       加粗刻度会让四个标签更挤） */
    const bands = TIERS.slice(0, -1).map((r, k) => {
      const a = pct(r), b = pct(TIERS[k + 1]);
      return `<i class="ladder-band" style="${span(a, b)}"></i>`;
    }).join('');
    let tar = '', gapSeg = '';
    if (goal) {
      const gp = pct(goal);
      if (gp != null) {
        const hit = goal >= c.rank;
        tar = `<span class="ladder-tar${hit ? ' is-hit' : ''}" style="${at(gp)}" title="目标 #${C.fmtInt(goal)}"></span>`;
        if (now != null && !hit) {
          const lo = Math.min(now, gp), hi = Math.max(now, gp);
          // 目标与当前点几乎重合时，高亮段会退化成一条 2px 竖线，读作杂点
          if ((hi - lo) * 100 > 2) gapSeg = `<i class="ladder-gap" style="${span(lo, hi)}"></i>`;
        }
      }
    }
    const cur = now == null ? '' : `<span class="ladder-cur" style="${at(now)}" title="当前第 ${C.fmtInt(c.rank)} 名"><b>#${C.fmtInt(c.rank)}</b><i></i></span>`;
    const aria = `名次阶梯：当前第 ${C.fmtInt(c.rank)} 名，共 ${C.fmtInt(c.population)} 人`
      + (goal ? `，目标第 ${C.fmtInt(goal)} 名` : '')
      + (note ? `，${note}` : '');
    return `<div class="hero-side" role="img" aria-label="${esc(aria)}">
      <div class="ladder-head"><span class="ladder-k">名次阶梯</span>${chip}</div>
      <div class="ladder-scale">
        <i class="ladder-axis"></i>
        ${bands}
        ${gapSeg}
        ${ticks}
        ${tar}
        ${cur}
      </div>
      <div class="ladder-foot">
        <i class="ld-l">← 更强</i>
        ${note ? `<span class="ladder-note" title="${esc(note)}">${esc(note)}</span>` : ''}
        <i class="ld-r">更弱 →</i>
      </div>
    </div>`;
  }

  /* 名次光环：对数刻度的百分位表盘。
     线性弧长会把 Top 0.32% 缩成看不见的一道，所以刻度按 log10 排：
     走满四分之一圈 = 前进一个数量级（100% → 10% → 1% → 0.1% → 0.01%）。 */
  function rankRing(topPercent, rank) {
    const SZ = 126, R = 52, c = SZ / 2;
    const circ = 2 * Math.PI * R;
    const raw = Number(topPercent);
    const p = raw > 0 ? Math.min(100, raw) : 100;
    const f = Math.max(0, Math.min(1, (2 - Math.log10(p)) / 4));
    const dash = circ * f;
    const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => {
      const a = (t * 360 - 90) * Math.PI / 180;
      const x1 = c + Math.cos(a) * (R - 7), y1 = c + Math.sin(a) * (R - 7);
      const x2 = c + Math.cos(a) * (R + 1), y2 = c + Math.sin(a) * (R + 1);
      return `<line class="ring-tick" x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`;
    }).join('');
    const label = `名次百分位 Top ${C.fmtPct(p)}（对数刻度：半圈为前 1%，满圈为前 0.01%）`;
    return `<div class="hero-ring" role="img" aria-label="${esc(label)}">
      <svg viewBox="0 0 ${SZ} ${SZ}" aria-hidden="true">
        <circle class="ring-track" cx="${c}" cy="${c}" r="${R}"/>
        <circle class="ring-arc" cx="${c}" cy="${c}" r="${R}"
          stroke-dasharray="${dash.toFixed(1)} ${(circ - dash).toFixed(1)}"
          transform="rotate(-90 ${c} ${c})"/>
        ${ticks}
      </svg>
      <div class="ring-mid">
        <span class="ring-k">TOP</span>
        <b class="ring-v">${esc(C.fmtPct(p))}</b>
        ${rank ? `<span class="ring-r">#${esc(C.fmtInt(rank))}</span>` : ''}
      </div>
    </div>`;
  }

  /* 入场：数字从 0 滚到真值，光环从 0 画到目标弧长。
     只在第一次渲染总览时跑 —— 每 5 分钟自动同步重渲染时再滚一遍会很烦。
     prefers-reduced-motion 下整段跳过。 */
  let introDone = false;
  /* hero 大数字不写千分位：Bahnschrift 的数字是等宽格，逗号本身很窄，
     68px 下去掉数字后两侧各空半个字，`3,892` 看起来像 `3 , 892`。
     四位以内一眼能读，按参考站的写法直接连排。 */
  function heroFmt(v) {
    if (v == null || !isFinite(v)) return '—';
    return Math.abs(v) >= 1000 ? String(Math.round(v)) : C.fmtNum(v);
  }

  function playIntro(root) {
    if (introDone || !root) return;
    introDone = true;
    /* Marathon 已有 POWER-ON 首屏动效；旧版数字补间会每帧改旧 DOM 文本，
       导致 marathon 的 readOverview 签名每帧变化并整块重写 .mv-root。 */
    if (document.documentElement.getAttribute('data-evxl-skin') === 'marathon') return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    root.querySelectorAll('.hero-value .num[data-count-to]').forEach((el) => {
      const to = Number(el.dataset.countTo);
      if (!isFinite(to) || to <= 0) return;
      const sfx = el.dataset.countSuffix || '';
      const dur = 760, t0 = performance.now();
      const tick = (now) => {
        const k = Math.min(1, (now - t0) / dur);
        el.textContent = heroFmt(to * (1 - Math.pow(1 - k, 3))) + sfx;
        if (k < 1) requestAnimationFrame(tick);
        else el.textContent = heroFmt(to) + sfx;
      };
      el.textContent = heroFmt(0) + sfx;
      requestAnimationFrame(tick);
      // 兜底：某些环境（后台标签、省电模式）不跑 rAF，别让数字永远停在 0
      setTimeout(() => { el.textContent = heroFmt(to) + sfx; }, dur + 120);
    });
    const arc = root.querySelector('.ring-arc');
    if (arc) {
      const target = arc.getAttribute('stroke-dasharray');
      const r = Number(arc.getAttribute('r')) || 52;
      arc.setAttribute('stroke-dasharray', `0 ${(2 * Math.PI * r).toFixed(1)}`);
      // 隔两帧再写目标值：起始值必须真的被采纳，否则不会补间
      requestAnimationFrame(() => requestAnimationFrame(() => arc.setAttribute('stroke-dasharray', target)));
      setTimeout(() => arc.setAttribute('stroke-dasharray', target), 1400);
    }
  }

  /** 变化明细浮层的开合状态：记住是哪张卡开的，点同一张卡就收起 */
  let heroPopCard = null;
  function toggleHeroPop(anchor, cardId) {
    const pop = $('hero-pop');
    if (pop && pop.classList.contains('is-on') && heroPopCard === cardId) { hideHeroPop(); heroPopCard = null; return; }
    hideHeroTip();
    showHeroPop(anchor, heroDeltaHtml());
    heroPopCard = cardId;
  }
  function hideHeroPopAll() { hideHeroPop(); hideHeroTip(); heroPopCard = null; }

  // 浮层挂在 body 上，不在 #main 里：它内部的按钮和"点外部关闭"要单独处理
  document.addEventListener('click', (e) => {
    const pop = $('hero-pop');
    if (!pop || !pop.classList.contains('is-on')) return;
    const t = e.target.closest ? e.target.closest('[data-act]') : null;
    if (t && pop.contains(t)) {
      if (t.dataset.act === 'goto') { hideHeroPopAll(); switchTab(t.dataset.tab); }
      return;
    }
    if (t && t.dataset.act === 'hero-delta') return;   // 交给 #main 的开合逻辑
    if (!pop.contains(e.target)) hideHeroPopAll();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideHeroPopAll(); });

  // 迷你趋势线悬停：按鼠标 x 找最近的点，显示日期 / 数值 / 名次
  document.addEventListener('mousemove', (e) => {
    const sp = e.target && e.target.closest ? e.target.closest('.hero-spark') : null;
    if (!sp) { hideHeroTip(); return; }
    const svg = sp.querySelector('svg');
    const pts = heroSeries(sp.dataset.card, state.hero.range);
    if (!svg || pts.length < 2) { hideHeroTip(); return; }
    const r = svg.getBoundingClientRect();
    const vbW = (svg.viewBox && svg.viewBox.baseVal && svg.viewBox.baseVal.width) || 78;
    const rel = ((e.clientX - r.left) / r.width) * vbW;          // 换算回 viewBox 坐标
    const idx = Math.max(0, Math.min(pts.length - 1, Math.round(((rel - 2) / (vbW - 4)) * (pts.length - 1))));
    const p = pts[idx];
    if (!p) { hideHeroTip(); return; }
    showHeroTip(e.clientX, e.clientY, C.fmtDate(p.t, true) + ' · ' + C.fmtNum(p.value) + (p.rank ? ' · #' + C.fmtInt(p.rank) : ''));
  });

  function barRow(title, sub, pct, valHtml, cls) {
    return `
      <div class="bar-row">
        <div class="bar-name"><span class="t" title="${esc(title)}">${esc(title)}</span><span class="s">${esc(sub || '')}</span></div>
        <div class="bar-track" style="--p:${Math.max(1, Math.min(100, pct)).toFixed(1)}%"><i class="${cls || ''}" style="width:${Math.max(1, Math.min(100, pct)).toFixed(1)}%"></i></div>
        <div class="bar-val">${valHtml}</div>
      </div>`;
  }

  function bandCols(bands) {
    const max = Math.max(...bands.bands.map((b) => b.count), 1);
    return `
      <div class="band-cols">
        ${bands.bands.map((b) => `
          <div class="band-col ${b.count ? '' : 'is-zero'}">
            <span class="cnt">${b.count}</span>
            <div class="col" style="--p:${(b.count / max).toFixed(4)}"></div>
            <span class="lb">${esc(b.label)}</span>
          </div>`).join('')}
      </div>`;
  }

  /* ------------------------------------------------------------- 技能 */
  function renderSkills() {
    const host = $('scr-skills');
    const p = state.player, meta = state.meta;
    if (!p) { host.innerHTML = emptyState(); return; }
    preserveScroll(() => { host.innerHTML = skillsHtml(p, meta); });
  }

  function skillsHtml(p, meta) {

    const areas = S.areas(p);
    const axes = trainAxes(areas);
    const radar = axes.length ? { axes, value: p.ratings.versatility ? p.ratings.versatility.value : null, status: p.ratings.versatility ? p.ratings.versatility.status : null, minAreas: p.ratings.versatility ? p.ratings.versatility.minAreas : null } : null;
    const kinds = C.kindsBars(p);
    const skillKinds = kinds.filter((k) => k.type === 'skill');
    const actionKinds = kinds.filter((k) => k.type === 'action');
    const ctryCode = p.country ? String(p.country).toUpperCase() : '';
    const labels = C.labelRows(p, meta);
    const ui = state.ui.labels;
    /* 打法画像：EVXL style 字段（四轴坐标 0–1 + 最像你的玩家） */
    const style = p.style || null;
    const styleAxes = style && style.axes ? [
      ['overall', '综合'], ['tracking', '追踪'], ['clicking', '点击'], ['switching', '转火']
    ].map(([k, cn]) => ({ k, cn, v: style.axes[k] })).filter((a) => a.v != null && isFinite(a.v)) : [];
    const near = style && Array.isArray(style.near) ? style.near : [];
    const stylePanel = (styleAxes.length || near.length) ? `
          <div class="panel style-panel">
            <div class="panel-head">
              <div class="panel-title">打法画像<span class="pt-en">STYLE</span></div>
              <div class="panel-tools"><span class="hint">EVXL 玩法坐标 0–1</span></div>
            </div>
            ${styleAxes.length ? `<div class="st-axes">${styleAxes.map((a) => {
              const v = Math.max(0, Math.min(100, a.v * 100));
              return `<div class="st-axis" title="${esc(a.cn)}倾向 ${a.v.toFixed(2)}（EVXL 玩法坐标 0–1，越高越偏这一项）"><span class="st-k">${esc(a.cn)}</span><span class="bar-track" style="--p:${v.toFixed(1)}%;--hc:var(--accent)"><i style="width:${v.toFixed(1)}%"></i></span><b>${a.v.toFixed(2)}</b></div>`;
            }).join('')}</div>` : ''}
            ${near.length ? `
            <div class="st-near-h"><span>最像你的玩家</span><span>峰值名次</span></div>
            <ul class="st-near">
              ${near.slice(0, 5).map((n) => `<li><a href="https://beta.evxl.app/u/${encodeURIComponent(String(n.playerId || ''))}" target="_blank" rel="noopener" title="打开 ${esc(n.name)} 的 EVXL 主页">${esc(n.name || '—')}</a><span>${n.skillRank ? '#' + C.fmtInt(n.skillRank) : '—'}</span></li>`).join('')}
            </ul>` : ''}
          </div>` : '';

    const areaList = radar ? sortRows(radar.axes, state.ui.areas.sort, state.ui.areas.dir) : [];
    const areaRows = areaList.map((a) => {
      const pf = S.proficiency(a.topPercent, a.played);
      return `
      <tr class="prof-row is-${pf.id}" data-act="train-kind" data-kind="${esc(a.id)}" tabindex="0" style="cursor:pointer" title="单击此行 → 查看该领域的训练建议">
        <td class="name">${esc(SKILL_CN[a.id] || a.name)}</td>
        <td>${skillTags([a.id])}</td>
        <td class="n">${a.played ? C.fmtPct(a.topPercent) : '未涉及'}</td>
        <td class="n">${a.rank ? '#' + C.fmtInt(a.rank) : '—'}</td>
        <td class="n">${C.fmtInt(a.population)}</td>
        <td class="n"><span class="mini-bar is-${pf.id}" style="--p:${(a.score * 100).toFixed(1)}%"><i style="width:${(a.score * 100).toFixed(1)}%"></i></span>${(a.score * 100).toFixed(0)}</td>
        <td class="n"><span class="prof is-${pf.id}">${pf.cn}</span></td>
      </tr>`;
    }).join('');

    const filtered = labels.filter((l) => {
      if (!ui.q) return true;
      const q = ui.q.toLowerCase();
      return l.name.toLowerCase().includes(q) || (l.id || '').toLowerCase().includes(q) || (SKILL_CN[l.parent] || '').includes(q);
    });
    const sorted = sortRows(filtered, ui.sort || 'topPercent', ui.dir || 'asc', (l, k) => (k === 'parent' ? (l.skill || l.parent) : l[k]));

    const best = radar ? radar.axes.reduce((m, a) => (!m || a.topPercent < m.topPercent ? a : m), null) : null;
    const worst = radar ? radar.axes.reduce((m, a) => (!m || a.topPercent > m.topPercent ? a : m), null) : null;
    /* 条长与右侧数字必须同源：都取「占最强者」的百分比，否则读者会拿 24.0 去和 95.6% 的条对照 */
    const sBestTop = Math.min(...skillKinds.map((x) => x.topPercent || 1), 1e9);
    const aBestTop = Math.min(...actionKinds.map((x) => x.topPercent || 1), 1e9);
    /* 条长统一按「相对最强领域的排名差距」：Top% 越小越满，跨 7 项与 3 个大类同一把尺 */
    const rankPct = (top, best) => Math.max(4, Math.min(100, (best / Math.max(top || best, 1e-9)) * 100));

    return `
      <div class="section-head">
        <div class="section-title"><h2>能力 · 技能构成</h2><span class="en">SKILLS · ${labels.length}</span></div>
      </div>

      <div class="wb wb-skills">
        <div class="wb-side">
          <div class="panel">
            <div class="panel-head"><div class="panel-title">领域概览</div></div>
            ${radar ? `
            <div class="stat-row is-compact is-spec">
              <div class="stat"><span class="k">最强领域</span><span class="v">${esc(best ? (SKILL_CN[best.id] || best.name) : '—')}</span><span class="sub">Top ${C.fmtPct(best && best.topPercent)}</span></div>
              <div class="stat"><span class="k">最弱领域</span><span class="v">${esc(worst ? (SKILL_CN[worst.id] || worst.name) : '—')}</span><span class="sub">Top ${C.fmtPct(worst && worst.topPercent)}</span></div>
              <div class="stat"><span class="k">全面性</span><span class="v">${C.fmtNum(radar.value)}</span><span class="sub">至少 ${C.fmtInt(radar.minAreas)} 领域</span></div>
            </div>` : '<div class="empty is-slim">暂无</div>'}
          </div>
          ${stylePanel}
          <div class="panel">
            <div class="panel-head"><div class="panel-title">${skillKinds.length} 个技能</div><div class="panel-tools"><span class="hint">条长 = 相对最强领域的排名位置</span></div></div>
            <div class="bars">
              ${skillKinds.map((k) => { const r = rankPct(k.topPercent, sBestTop); const pf = S.proficiency(k.topPercent, true); return barRow(SKILL_CN[k.id] || k.name, `${C.fmtNum(k.value)} 分 · #${C.fmtInt(k.rank)}`, Math.max(1, Math.min(100, r)), `${r.toFixed(0)}%<small>Top ${C.fmtPct(k.topPercent)}</small>`, `is-${pf.id}`); }).join('')}
            </div>
            <div class="panel-head" style="margin-top:var(--sp-3)"><div class="panel-title">${actionKinds.length} 个大类</div></div>
            <div class="bars">
              ${actionKinds.map((k) => { const r = rankPct(k.topPercent, aBestTop); const pf = S.proficiency(k.topPercent, true); const cc = k.inCountry && k.inCountry.rank ? ` · ${ctryCode ? ctryCode + ' ' : ''}#${C.fmtInt(k.inCountry.rank)}` : ''; return barRow(SKILL_CN[k.id] || k.name, `${C.fmtNum(k.value)} 分 · #${C.fmtInt(k.rank)}${cc}`, Math.max(1, Math.min(100, r)), `${r.toFixed(0)}%<small>Top ${C.fmtPct(k.topPercent)}</small>`, `is-${pf.id}`); }).join('')}
            </div>
          </div>
        </div>

        <div class="wb-main wb-main-skills">
          <div class="panel is-tight">
            <div class="panel-head">
              <div class="panel-title">领域明细</div>
              <div class="panel-tools">
                <span class="prof-legend" title="熟练度按 Top% 分档：Top% 越低越强"><i class="sw is-good"></i>较好 ≤0.5%<i class="sw is-mid"></i>中等 0.5–1.5%<i class="sw is-low"></i>不足 &gt;1.5%</span>
                
              </div>
            </div>
            <div class="table-wrap">
              <table class="tbl tbl-areas">
                <thead><tr>
                ${th('areas', 'name', '领域')}
                <th>技能</th>
                ${th('areas', 'topPercent', 'Top%', true)}
                ${th('areas', 'rank', '名次', true)}
                ${th('areas', 'population', '人数', true)}
                ${th('areas', 'score', '强度', true)}
                <th scope="col" style="text-align:right">熟练度</th>
              </tr></thead>
                <tbody>${areaRows || '<tr><td colspan="7" class="muted">暂无</td></tr>'}</tbody>
              </table>
            </div>
          </div>
          <div class="panel">
            <div class="panel-head">
              <div class="panel-title">细分标签 · ${labels.length}</div>
              <div class="panel-tools">
                <input class="input" type="search" id="label-q" placeholder="搜索标签 / 技能…" value="${esc(ui.q)}" data-filter="labels-q" style="width:170px">
                <select class="select" data-filter="labels-sort" style="width:auto">
                  <option value="topPercent"${ui.sort === 'topPercent' ? ' selected' : ''}>按 Top%（强的在前）</option>
                  <option value="pctOfLeader"${ui.sort === 'pctOfLeader' ? ' selected' : ''}>按榜首占比</option>
                  <option value="value"${ui.sort === 'value' ? ' selected' : ''}>按分数</option>
                  <option value="rank"${ui.sort === 'rank' ? ' selected' : ''}>按名次</option>
                  <option value="population"${ui.sort === 'population' ? ' selected' : ''}>按人数</option>
                  <option value="scenarios"${ui.sort === 'scenarios' ? ' selected' : ''}>按场景数</option>
                  <option value="name"${ui.sort === 'name' ? ' selected' : ''}>按名称</option>
                </select>
                ${dirBtn('labels')}
                <span class="prof-legend" title="按 Top% 分档：较好 ≤0.5% · 中等 0.5–1.5% · 不足 &gt;1.5%"><i class="sw is-good"></i>较好<i class="sw is-mid"></i>中等<i class="sw is-low"></i>不足</span>
              </div>
            </div>
            <div class="lab-wrap" data-scroll="label-table">
              <table class="tbl lab-tbl">
                <thead><tr>
                  ${th('labels', 'name', '标签')}
                  ${th('labels', 'parent', '所属技能')}
                  ${th('labels', 'value', '分数', true)}
                  ${th('labels', 'topPercent', 'Top%', true)}
                  ${th('labels', 'rank', '名次', true)}
                  ${th('labels', 'population', '人数', true)}
                  ${th('labels', 'pctOfLeader', '榜首占比', true)}
                  ${th('labels', 'scenarios', '场景', true)}
                  <th scope="col" style="text-align:right">熟练度</th>
                </tr></thead>
                <tbody>
                  ${sorted.map((l) => {
                    const pf = S.proficiency(l.topPercent, true);
                    const sk = l.skill || l.parent;
                    return `
                    <tr class="is-${pf.id}" data-act="goto-train-label" data-label="${esc(l.id)}" data-kind="${esc(sk || '')}" title="单击此行 → 查看该标签的训练建议">
                      <td class="name">${esc(l.name)}</td>
                      <td>${sk ? skillTags([sk]) : '<span class="tag is-ghost">—</span>'}</td>
                      <td class="n">${C.fmtNum(l.value)}</td>
                      <td class="n">${C.fmtPct(l.topPercent)}</td>
                      <td class="n">#${C.fmtInt(l.rank)}</td>
                      <td class="n">${C.fmtInt(l.population)}</td>
                      <td class="n"><span class="mini-bar is-${pf.id}" style="--p:${Math.min(100, l.pctOfLeader || 0).toFixed(1)}%"><i style="width:${Math.min(100, l.pctOfLeader || 0).toFixed(1)}%"></i></span>${C.fmtNum(l.pctOfLeader, 1)}%</td>
                      <td class="n">${C.fmtInt(l.scenarios)}</td>
                      <td class="n"><span class="prof is-${pf.id}">${pf.cn}</span></td>
                    </tr>`;
                  }).join('') || '<tr><td colspan="9" class="muted">无匹配标签</td></tr>'}
                </tbody>
              </table>
            </div>
            <div class="hint" style="margin-top:var(--sp-1)">左侧色带 = 熟练度（青 较好 / 黄 中等 / 红 不足）</div>
          </div>
        </div>
      </div>`;
  }

  /* ------------------------------------------------------------- 成绩 */
  /* 手机断点：560px 以下换一套壳（成绩表 → 卡片、塔形表 → 横滑）。
     用 innerWidth 而不是 matchMedia.matches 缓存，切窗口时会即时生效。 */
  function isPhone() {
    return window.innerWidth <= 560;
  }

  /* 领域雷达图是 viewBox 等比缩放：窗口一窄，三栏变窄后整张图连标签一起缩到看不清。
     1200 以下改成横条图（宽度吃满卡片、字号固定），和分析卡片的可读宽度对齐。 */
  const RADAR_BARS_BREAK = 1200;
  function narrowRadar() {
    return window.innerWidth < RADAR_BARS_BREAK;
  }

  function renderResults() {
    const host = $('scr-results');
    const p = state.player;
    if (!p || !state.results) { host.innerHTML = emptyState(); return; }
    preserveScroll(() => { host.innerHTML = resultsHtml(p); });
    mountResLb(host);
  }

  /* 第 37 轮（D19）：成绩页空态原来是"整张表头 + 一行 12px 灰字 + 约 500px 黑地"，
     而排行榜的搜索无果态是"边框容器 + 图标 + 标题 + 说明 + 双按钮"——
     同样是"查不到"，两页差了一个档次。这里复用排行榜那套 .lb-empty 版式。 */
  function resEmptyHtml(rows, ui) {
    const bits = [];
    if (ui.q) bits.push(`场景名含「${esc(ui.q)}」`);
    if (ui.skill !== 'all') bits.push(`技能 = ${esc(SKILL_CN[ui.skill] || ui.skill)}`);
    if (ui.action !== 'all') bits.push(`类型 = ${esc(ACTION_CN[ui.action] || ui.action)}`);
    return `
      <div class="lb-empty lb-empty-q is-res">
        <svg class="lbe-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">
          <path d="M4 6h16M4 11h11M4 16h7"></path><circle cx="18" cy="16.5" r="3.2"></circle><path d="m20.4 18.9 1.8 1.8"></path>
        </svg>
        <div class="lbe-title">没有符合条件的成绩</div>
        <div class="lbe-desc">${bits.length ? `当前筛选：<b>${bits.join(' · ')}</b>。` : ''}这个账号共 <b>${C.fmtInt(rows.length)}</b> 条成绩，清空筛选后全部回来。</div>
        <div class="lbe-acts">
          <button class="lbe-btn is-primary" type="button" data-act="res-clear">清空搜索与筛选</button>
          <button class="lbe-btn" type="button" data-act="goto" data-tab="train">去训练页挑场景</button>
        </div>
      </div>`;
  }

  function resultsHtml(p) {
    const ui = state.ui.results;
    const rows = state.results.rows;
    const stats = C.resultsStats(state.results);
    const phone = isPhone();

    const skills = [...new Set(rows.flatMap((r) => r.skills))].sort();
    const actions = [...new Set(rows.flatMap((r) => r.actions))].sort();

    let list = rows.filter((r) => {
      if (ui.skill !== 'all' && !r.skills.includes(ui.skill)) return false;
      if (ui.action !== 'all' && !r.actions.includes(ui.action)) return false;
      if (ui.q) {
        const q = ui.q.toLowerCase();
        if (!r.name.toLowerCase().includes(q)) return false;
      }
      return true;
    });
    list = sortRows(list, ui.sort, ui.dir);

    const RES_PAGE = 24;
    const resLimit = phone ? Math.max(RES_PAGE, Number(ui.limit) || RES_PAGE) : list.length;
    const shownList = phone ? list.slice(0, resLimit) : list;
    const moreHtml = phone && list.length > RES_PAGE
      ? (list.length > shownList.length
        ? `<button type="button" class="res-more" data-act="res-more"><span>加载更多</span><small>还有 ${C.fmtInt(list.length - shownList.length)} 条</small></button>`
        : `<div class="res-done">已显示全部 ${C.fmtInt(list.length)} 条</div>`)
      : '';

    const sumCareer = list.reduce((s, r) => s + r.careerPoints, 0);
    // 分数是后台补齐的一步：一条都还没到就不显示这一列，避免整列 —
    const hasScore = rows.some((r) => r.score != null);
    const scoreNote = hasScore
      ? '分数已同步'
      : state.scoresError ? '分数接口暂时不可用（已隐藏该列）' : '分数同步中…（到齐后自动出现「分数」列）';

    /* 列顺序由表头拖拽决定；分数列没数据时整列先不出，顺序里也剔掉 */
    const rcols = colOrder('results').filter((k) => k !== 'score' || hasScore);
    const R_LABEL = { name: '场景', position: '名次', players: '人数', topPercent: 'Top%', careerPoints: '积分', skillWeight: '权重', skillPoints: 'Peak 分', score: '分数' };
    const resHead = rcols.map((k) => th('results', k, R_LABEL[k], k !== 'name')).join('');
    const resColspan = rcols.length + 1;
    const resCell = (r) => rcols.map((k) => {
      if (k === 'name') return glowName(r.name, r, '', r.lastPlace ? ' <span class="tag is-ghost">末位</span>' : '');
      if (k === 'position') return `<td class="n"><span class="pos-badge ${r.position <= 3 ? 'is-podium' : ''}">#${C.fmtInt(r.position)}</span></td>`;
      if (k === 'players') return `<td class="n">${C.fmtInt(r.players)}</td>`;
      if (k === 'topPercent') return `<td class="n">${C.fmtPct(r.topPercent)}</td>`;
      if (k === 'careerPoints') return `<td class="n">${C.fmtNum(r.careerPoints)}</td>`;
      if (k === 'skillWeight') return `<td class="n">${r.skillWeight ? r.skillWeight.toFixed(3) : '<span class="na" title="该场景暂无权重">—</span>'}</td>`;
      if (k === 'skillPoints') return `<td class="n">${C.fmtNum(r.skillPoints)}</td>`;
      if (k === 'score') return `<td class="n">${r.score == null ? '<span class="na" title="尚未记录成绩">—</span>' : C.fmtNum(r.score) + (r.localAt ? `<i class="src is-local" title="本地 stats · ${esc(String(r.localAt).replace('T', ' ').slice(0, 16))}">本地</i>` : '')}</td>`;
      return '<td></td>';
    }).join('');

    return `
      <div class="section-head">
        <div class="section-title"><h2>成绩明细</h2><span class="en">RESULTS · ${rows.length}</span></div>
        <div class="section-note" title="${esc(state.scenarios ? '已载入场景积分表' : '场景积分表加载中')} · ${esc(scoreNote)}"><b>${C.fmtInt(rows.length)} 个场景</b><span>· ${esc(scoreNote)}</span></div>
      </div>

      <div class="stat-row is-compact is-6" style="margin-bottom:var(--sp-2)">
        <div class="stat"><span class="k">成绩条数</span><span class="v">${C.fmtInt(stats.count)}</span><span class="sub">评级需 ${C.fmtInt(p.minScenarios)} 场</span></div>
        <div class="stat"><span class="k">经验总分</span><span class="v">${heroFmt(stats.totalCareer)}</span><span class="sub">= Experience</span></div>
        <div class="stat"><span class="k">Peak 总分</span><span class="v">${heroFmt(stats.totalSkill)}</span><span class="sub">加权后</span></div>
        <div class="stat"><span class="k">平均每条</span><span class="v">${heroFmt(stats.avgCareer)}</span><span class="sub">积分</span></div>
        <div class="stat" title="全部成绩名次的中位数：一半成绩比它好，一半比它差"><span class="k">中位名次</span><span class="v">#${C.fmtInt(stats.medianPosition)}</span><span class="sub">全部成绩</span></div>
        <div class="stat"><span class="k">最佳名次</span><span class="v">#${C.fmtInt(stats.best ? stats.best.position : null)}</span><span class="sub">${esc(stats.best ? stats.best.name : '')}</span></div>
      </div>

      <div class="panel${list.length ? ' is-fill-panel' : ''}">
        <div class="panel-head">
          <div class="panel-title">按场景 · ${list.length} 条</div>
          <div class="filters">
            <input class="input" type="search" id="res-q" placeholder="搜索场景名…" value="${esc(ui.q)}" data-filter="results-q">
            <select class="select" data-filter="results-skill">
              <option value="all">全部技能</option>
              ${skills.map((s) => `<option value="${esc(s)}" ${ui.skill === s ? 'selected' : ''}>${esc(SKILL_CN[s] || s)}</option>`).join('')}
            </select>
            <select class="select" data-filter="results-action">
              <option value="all">全部类型</option>
              ${actions.map((a) => `<option value="${esc(a)}" ${ui.action === a ? 'selected' : ''}>${esc(ACTION_CN[a] || a)}</option>`).join('')}
            </select>
            ${phone ? `<select class="select is-sort" data-filter="results-sort">
              ${[['position', '按名次'], ['topPercent', '按 Top%'], ['careerPoints', '按积分'], ['skillPoints', '按 Peak 分'], ['name', '按名字'], ['score', '按分数']]
                .map(([v, lb]) => `<option value="${v}" ${ui.sort === v ? 'selected' : ''}>${lb}</option>`).join('')}
            </select>` : ''}
            <span class="hint">合计 ${C.fmtNum(sumCareer)} 分</span>
            ${(ui.q || ui.skill !== 'all' || ui.action !== 'all')
              ? `<button type="button" class="chip is-mini" data-act="res-clear" title="清空搜索与筛选">${list.length}/${rows.length} · 清空</button>`
              : ''}
          </div>
        </div>
        ${!list.length ? resEmptyHtml(rows, ui) : phone ? `${resCardsHtml(shownList, hasScore)}${moreHtml}` : `<div class="table-wrap is-fill" data-scroll="res-table">
          <table class="tbl">
            <colgroup><col style="width:46px">${rcols.map((k) => '<col>').join('')}</colgroup>
            <thead><tr>
              <th scope="col" class="is-pad"></th>
              ${resHead}
            </tr></thead>
            <tbody>
              ${list.map((r) => {
                const opened = state.ui.results.lbOpen && state.ui.results.lbOpen.lid === String(r.leaderboardId || '');
                return `
                <tr class="heat-row is-${S.proficiency(r.topPercent, true).id} is-expandable${opened ? ' is-open' : ''}" data-act="res-lb" data-lb="${esc(r.leaderboardId || '')}" data-name="${esc(r.name)}" data-pos="${r.position || ''}" data-score="${r.score == null ? '' : r.score}" title="点一行 → 展开这个场景的全球榜">
                  <td class="res-open"><span class="res-caret" aria-hidden="true"></span>${playBtn(B.scenarioUrl(r.name), '在 KovaaK\'s 中打开 ' + r.name)}</td>
                  ${resCell(r)}
                </tr>
                ${opened ? `<tr class="res-lb-row"><td colspan="${resColspan}">${rlbShell(String(r.leaderboardId || ''), r.name, r.position || 0)}</td></tr>` : ''}`;
              }).join('') || `<tr><td colspan="${resColspan}" class="muted">无符合条件的成绩 · 清空搜索或筛选后重试</td></tr>`}
            </tbody>
          </table>
        </div>`}
        <div class="hint res-hint" style="margin-top:var(--sp-1)">权重 0.86^名次（名次越靠前，权重越高）· Peak 分 = 积分 × 100 × 权重<br>
          行底色是名次分档：<i class="pf-dot is-good"></i>Top ≤0.5% <i class="pf-dot is-mid"></i>0.5–1.5% <i class="pf-dot is-low"></i>&gt;1.5%</div>
      </div>`;
  }

  /* 手机端成绩表：宽度不够八列，改成一行一张卡 —— 播放键 + 场景名 + 分数 + 名次/Top% 元信息。
     桌面端仍走 <table>，同一份数据两套壳，切断点时靠 renderResults 重画。 */
  function resCardsHtml(list, hasScore) {
    if (!list.length) return '<div class="res-empty">无符合条件的成绩 · 清空搜索或筛选后重试</div>';
    return `<div class="res-list">${list.map((r) => {
      const pf = S.proficiency(r.topPercent, true);
      const main = r.score != null ? C.fmtNum(r.score) : C.fmtNum(r.skillPoints);
      const isScore = r.score != null;
      return `<div class="res-card is-${pf.id}">
        ${playBtn(B.scenarioUrl(r.name), '在 KovaaK\'s 中打开 ' + r.name)}
        ${glowName(r.name, r, 'rc-name', r.lastPlace ? '<span class="tag is-ghost">末位</span>' : '', 'span')}
        <span class="rc-score"><b>${main}</b><em>${isScore ? (r.localAt ? '分数 · 本地' : '分数') : 'Peak'}</em></span>
        <span class="rc-meta"><span class="pos-badge ${r.position <= 3 ? 'is-podium' : ''}">#${C.fmtInt(r.position)}</span><em>Top ${C.fmtPct(r.topPercent)}</em><em>积分 ${C.fmtNum(r.careerPoints)}</em>${hasScore && isScore ? `<em>Peak ${C.fmtNum(r.skillPoints)}</em>` : ''}</span>
      </div>`;
    }).join('')}</div>`;
  }

  /* ------------------------------------------------------------- 成绩行 → 场景榜
     点成绩表任意一行，就地展开该场景的 KovaaK's 全球榜（前 10 + 我的位置）。
     数据来自 kovaaks.com 官方接口，必须经代理（本地 server.js / 桌面反代 / Netlify _redirects），
     三条通道都拿不到时只提示「通道不可用」，不假装没数据。 */
  function rlbAttr(it) {
    const a = it && it.attributes;
    if (!a) return {};
    if (Array.isArray(a)) {
      const o = {};
      for (const x of a) if (x && x.key != null) o[x.key] = x.value;
      return o;
    }
    return a;
  }

  async function rlbFetch(lid, page, max) {
    const res = await fetch(`/kvk/leaderboard/scores/global?leaderboardId=${encodeURIComponent(lid)}&page=${page}&max=${max}`, {
      headers: { accept: 'application/json' }, cache: 'no-store'
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }

  /* 上游偶尔 502（限流/抖动），重试一次就够 —— 连点第二下的是人不是机器 */
  async function rlbFetchRetry(lid, page, max) {
    try { return await rlbFetch(lid, page, max); }
    catch (e) {
      await new Promise((r) => setTimeout(r, 600));
      return rlbFetch(lid, page, max);
    }
  }

  function rlbRowHtml(it, meId) {
    const A = rlbAttr(it);
    const me = meId && String(it.steamId) === String(meId);
    const cm = A.cm360 != null && A.cm360 !== '' && Number(A.cm360) > 0 && Number(A.cm360) < 1000 ? `cm/360 ${Number(A.cm360).toFixed(2)}` : '';
    return `<li class="rlb-i${me ? ' is-me' : ''}" data-id="${esc(it.steamId || '')}" data-name="${esc(it.steamAccountName || '')}">
      <span class="rk">${C.fmtInt(it.rank)}</span>
      <span class="nm" title="${esc(it.steamAccountName || '')}">${esc(it.steamAccountName || '—')}${me ? '<i class="rlb-you">我</i>' : ''}</span>
      <span class="sc">${C.fmtNum(it.score)}</span>
      <span class="cm">${esc(cm)}</span>
    </li>`;
  }

  function rlbShell(lid, name, pos) {
    return `<div class="rlb" data-rlb="${esc(lid)}">
      <div class="rlb-head">
        <span class="rlb-t">${esc(name)}</span>
        <span class="rlb-tag">全球场景榜</span>
        <span class="rlb-meta">${pos ? `我 #${C.fmtInt(pos)}` : ''}</span>
        <button type="button" class="chip is-mini" data-act="res-lb-reload" data-lb="${esc(lid)}">刷新</button>
        <button type="button" class="chip is-mini" data-act="res-lb-close">收起</button>
      </div>
      <div class="rlb-body"><div class="rlb-load">正在读 KovaaK's 官方榜…</div></div>
    </div>`;
  }

  function closeResLb() {
    state.ui.results.lbOpen = null;
    document.querySelectorAll('#scr-results tr.res-lb-row').forEach((w) => w.remove());
    document.querySelectorAll('#scr-results tr.is-open').forEach((r) => r.classList.remove('is-open'));
  }

  async function fillResLb(wrap, lid, name, pos, score, force) {
    const body = wrap.querySelector('.rlb-body');
    const meta = wrap.querySelector('.rlb-meta');
    const meId = (state.player && state.player.playerId) || (state.cfg && state.cfg.playerId) || '';
    const cache = (state.ui.results.lbCache || (state.ui.results.lbCache = {}));
    let data = !force && cache[lid];
    if (!data) {
      body.innerHTML = '<div class="rlb-load">正在读 KovaaK\'s 官方榜…</div>';
      try {
        /* 官方没有「某人在某榜」的接口，只能翻页找人。evxl 快照的 position 可能是几天前的，
           所以取它前后各一页（100 名）当搜索窗口，在窗口里按 steamId 认人。
           请求串行 + 失败重试：三发并发实测会被上游限流打回 502，一旦抓空就会把
           隔壁名次的人当成"我"（曾经真的显示成别人）。 */
        const top = await rlbFetchRetry(lid, 0, 10);
        let win = [], winErr = false;
        const base = pos > 10 ? Math.floor((pos - 1) / 50) : 0;
        const pages = pos > 10 ? [base, base - 1, base + 1].filter((n) => n >= 0) : [];
        for (const pg of pages) {
          try { const d = await rlbFetchRetry(lid, pg, 50); win = win.concat((d && d.data) || []); }
          catch (e) { winErr = true; }
          if (meId && win.some((x) => String(x.steamId) === String(meId))) break;
          await new Promise((r) => setTimeout(r, 160));
        }
        const myItem = meId ? win.find((x) => String(x.steamId) === String(meId)) || null : null;
        data = { top, total: top && top.total, myItem, winErr, base };
        cache[lid] = data;
      } catch (e) {
        body.innerHTML = `<div class="rlb-err">读不到官方榜（${esc(String(e && e.message || e))}）。
          <span class="muted">本地预览与 Netlify 提供 /kvk 代理；GitHub Pages 与未更新内核的旧桌面版不提供。</span></div>`;
        return;
      }
    }
    const list = (data.top && Array.isArray(data.top.data)) ? data.top.data : [];
    if (!list.length) { body.innerHTML = '<div class="rlb-err">这个场景官方榜拿回来是空的。</div>'; return; }
    const myRank = data.myItem ? data.myItem.rank : null;
    if (meta) meta.textContent = `共 ${C.fmtInt(data.total)} 人${myRank ? ` · 我 #${C.fmtInt(myRank)}` : pos ? ` · 快照记我 #${C.fmtInt(pos)}` : ''}`;
    const myInTop = list.some((x) => String(x.steamId) === String(meId));
    const mineRow = !myInTop && data.myItem ? rlbRowHtml(data.myItem, meId) : '';
    const missNote = !myInTop && !data.myItem && pos > 10
      ? `<div class="rlb-miss">${data.winErr ? '翻页读失败，没敢乱认人' : `官方榜 #${C.fmtInt(data.base * 50 + 1)}±100 这一带没找到你`}（快照记的名次 #${C.fmtInt(pos)} 可能已经变了）</div>`
      : '';
    const diffScore = data.myItem && score != null && Math.abs(Number(data.myItem.score) - Number(score)) >= 0.01;
    body.innerHTML = `<ol class="rlb-list">${list.map((x) => rlbRowHtml(x, meId)).join('')}</ol>
      ${mineRow ? `<div class="rlb-sep">… 我的位置</div><ol class="rlb-list is-me">${mineRow}</ol>` : ''}
      ${missNote}
      <div class="rlb-foot">前 10 名来自 KovaaK's 官方榜${myInTop ? ' · 我在前 10 里' : ''}${diffScore ? ` · 榜上我 ${C.fmtNum(data.myItem.score)}，本地快照记的是 ${C.fmtNum(score)}` : ''}</div>`;
  }

  /* 展开面板走「声明式」：开哪一行记在 state.ui.results.lbOpen 里，由 resultsHtml 直接画出来。
     这条不是洁癖 —— 成绩同步回流时会整体重画 tbody，命令式插进去的 <tr> 会被冲掉，
     表现就是「点开了、过两秒自己没了」。 */
  function toggleResLb(tr) {
    if (!tr || !tr.dataset.lb) return;
    const lid = tr.dataset.lb;
    const cur = state.ui.results.lbOpen;
    if (cur && cur.lid === lid) { closeResLb(); return; }
    state.ui.results.lbOpen = {
      lid,
      name: tr.dataset.name || '',
      pos: Number(tr.dataset.pos) || 0,
      score: tr.dataset.score === '' || tr.dataset.score == null ? null : Number(tr.dataset.score)
    };
    renderResults();
  }

  /* 重画完再灌数据：面板壳先出来（高度稳定，不会因为异步返回而跳） */
  function mountResLb(host) {
    const o = state.ui.results.lbOpen;
    if (!o) return;
    const wrap = host.querySelector('#scr-results .rlb');
    if (!wrap) return;
    fillResLb(wrap, o.lid, o.name, o.pos, o.score);
  }

  /* ------------------------------------------------------------- 提升计划 */
  function planMods() {
    const target = state.ui.planner.target;
    const mods = [];
    for (const id of state.plan) {
      const up = state.upside.find((u) => u.leaderboardId === id);
      if (up) {
        const t = up.byId[target] || up.byId.top1;
        if (t && t.points > 0) mods.push({ leaderboardId: id, name: up.name, careerPoints: t.points, skills: up.skills });
        continue;
      }
      const un = state.unplayed.find((u) => u.leaderboardId === id);
      if (un) mods.push({ leaderboardId: id, name: un.name, careerPoints: (un.estPoints || 0) * state.cal.k, skills: un.skills });
    }
    return mods;
  }

  function renderPlanner() {
    const host = $('scr-train');
    const p = state.player, meta = state.meta;
    if (!host) return;
    if (!p) { host.innerHTML = emptyState(); return; }
    if (!state.scenarios) {
      host.innerHTML = `${trainHead('训练 · 提升计划', 'TRAINING · PLAN')}${emptyState('正在载入场景积分表（2307 个场景）…')}`;
      return;
    }
    preserveScroll(() => { host.innerHTML = plannerHtml(p, meta); });
  }

  function plannerHtml(p, meta) {

    const target = state.ui.planner.target;
    const view = state.ui.planner.view;
    const mods = planMods();
    const sim = state.results ? C.simulateDelta(state.results, mods, meta, p) : null;
    const played = C.sortUpside(state.upside, target);
    const unplayed = state.unplayed;
    const picked = new Set(state.plan);
    // 两个列表各自可排序（默认还是按增益 / 预估收益大的在前）
    const pu = state.ui.planPlayed, uu = state.ui.planUnplayed;
    const playedSorted = sortRows(played, pu.sort, pu.dir, (it, k) => {
      const t = it.byId[target] || it.byId.top1;
      if (k === 'gain') return t ? t.gain : null;
      if (k === 'points') return t ? t.points : null;
      if (k === 'position') return it.position;
      if (k === 'name') return it.name;
      return it[k];
    });
    const unplayedSorted = sortRows(unplayed, uu.sort, uu.dir, (it, k) => {
      if (k === 'est') return (it.estPoints || 0) * state.cal.k;
      if (k === 'first') return it.pointsForFirst;
      if (k === 'players') return it.players;
      if (k === 'name') return it.name;
      return it[k];
    });

    const tLabel = (C.TARGET_BY_ID[target] || {}).label || target;

    const projHtml = sim ? `
      <div class="projection">
        ${['skill', 'career', 'consistency'].map((k) => {
          const d = sim.delta[k];
          const label = { skill: 'Peak 峰值', career: 'Experience 经验', consistency: 'Avg Perf 平均' }[k];
          const better = d.rank < 0;
          return `
            <div class="proj">
              <span class="k">${label}</span>
              <div class="arrow"><span class="from">${C.fmtNum(sim.base[k].value)}</span><span class="muted">→</span><span class="to">${C.fmtNum(sim.next[k].value)}</span></div>
              <div class="rnk">
                <span>#${C.fmtInt(sim.base[k].rank)} → <b style="color:${better ? 'var(--up)' : d.rank > 0 ? 'var(--down)' : 'var(--ink)'}">#${C.fmtInt(sim.next[k].rank)}</b></span>
                ${d.rank ? `<span class="delta ${better ? 'is-up' : 'is-down'}">${better ? '▲' : '▼'} ${Math.abs(d.rank)} 名</span>` : '<span class="delta is-flat">名次不变</span>'}
              </div>
              <div class="progress" style="--p:${Math.min(100, Math.max(4, 100 - Math.log10(Math.max(1, sim.next[k].rank)) * 20)).toFixed(1)}%"><i style="width:${Math.min(100, Math.max(4, 100 - Math.log10(Math.max(1, sim.next[k].rank)) * 20)).toFixed(1)}%"></i></div>
            </div>`;
        }).join('')}
      </div>` : '';

    // 按增益做视觉分档：两栏各几十行、每行 4 层信息，原本全是一个亮度，
    // 找"收益最高的几个"得逐行读数字。按增益值本身的分位数划三档
    // （不用「相对最大值」—— 增益分布集中在头部，相对最大值会退化成只有两档）。
    // 基于数值而非行位置，所以用户换排序后分档依然稳定。
    const gainOf = (it, isNew) => (isNew ? (it.estPoints || 0) * state.cal.k : (it.byId[target] ? it.byId[target].gain : null));
    const tiersOf = (arr, isNew) => {
      const vals = arr.map((it) => gainOf(it, isNew)).filter((v) => v != null && v > 0).sort((a, b) => a - b);
      if (!vals.length) return { lo: Infinity, hi: Infinity };
      const q = (p) => vals[Math.min(vals.length - 1, Math.floor(vals.length * p))];
      return { lo: q(0.4), hi: q(0.75) };
    };
    const playedShown = playedSorted.slice(0, 60);
    const unplayedShown = unplayedSorted.slice(0, 60);
    const playedTiers = tiersOf(playedShown, false);
    const unplayedTiers = tiersOf(unplayedShown, true);

    const itemHtml = (it, isNew, cut) => {
      const t = isNew ? null : it.byId[target];
      const pts = isNew ? (it.estPoints || 0) * state.cal.k : t ? t.points : null;
      const gain = isNew ? pts : t ? t.gain : null;
      const on = picked.has(it.leaderboardId);
      // tier 3 = 高收益（≥ 上三分位），2 = 中，1 = 低，0 = 无数据
      const tier = gain == null || !isFinite(cut.hi) ? 0 : gain >= cut.hi ? 3 : gain >= cut.lo ? 2 : 1;
      const posTxt = isNew
        ? `<span class="pfx">未涉及</span> · ${C.fmtInt(it.players)} 人 · <span class="pfx">目标</span> #${C.fmtInt(it.targetPosition)}`
        : `<span class="pfx">现在</span> #${C.fmtInt(it.position)} / ${C.fmtInt(it.players)} · Top ${C.fmtPct(it.topPercent)} → <span class="pfx">目标</span> #${C.fmtInt(t ? t.position : 0)}`;
      return `
        <div class="plan-item ${on ? 'is-picked' : ''}${tier ? ' is-tier-' + tier : ''}" data-id="${esc(it.leaderboardId)}" data-name="${esc(it.name)}">
          <button class="pick" data-act="pick" data-id="${esc(it.leaderboardId)}" title="加入 / 移出计划">✓</button>
          <div class="info">
            <span class="t is-copy" data-act="copy" data-copy="${esc(it.name)}" title="${esc(nameTip(it.name))}">${esc(it.name)}</span>
            <span class="s">${posTxt}${skillTags(it.skills, it.actions)}${isNew && it.benchmarks && it.benchmarks.length ? `<span class="tag is-ghost">${esc(it.benchmarks[0])}</span>` : ''}</span>
          </div>
          <div class="gain">
            <b>${gain == null ? '—' : '+' + C.fmtNum(gain)}</b>
            <small>${isNew ? '新增积分' : '积分增益'} · 约 ${pts == null ? '—' : C.fmtNum(pts)}</small>
          </div>
          ${playBtn(B.scenarioUrl(it.name), '在 KovaaK\'s 中打开 ' + it.name)}
        </div>`;
    };

    return `
      ${trainHead('训练 · 提升计划', 'TRAINING · PLAN', `勾选场景 → 实时预估四项总评变化 · 估算基于场景积分锚点 × 你的校准系数 ${C.fmtNum(state.cal.k, 3)}（${state.cal.samples} 条样本）`)}
      <div class="panel" style="margin-bottom:var(--sp-3)">
        <div class="panel-head">
          <div class="panel-title"><b>01</b> 目标档位</div>
          <div class="panel-tools">
            <div class="seg" id="plan-target">
              ${C.TARGETS.map((t) => `<button data-act="target" data-id="${t.id}" class="${target === t.id ? 'is-on' : ''}">${esc(t.label)}</button>`).join('')}
            </div>
            <button class="chip" data-act="clear-plan" ${state.plan.length ? '' : 'disabled'}>清空计划（${state.plan.length}）</button>
          </div>
        </div>
        ${state.plan.length ? projHtml : `<div class="empty is-slim">尚未选择场景 · 在下方勾选后，此处将预估 Peak / Experience / 平均表现的变化 · 当前目标档位 <b style="color:var(--accent)">${esc(tLabel)}</b></div>`}
        <div class="hint" style="margin-top:var(--sp-2)">算法：用场景自带的四个积分锚点（中位 / Top 10% / Top 1% / 第一名）在对数刻度上插值，估出目标名次对应的积分，再用你自己的成绩校准。全面性由模型按领域重算，本地算不出来。</div>
      </div>

      <div class="grid g-2">
        <div class="panel">
          <div class="panel-head">
            <div class="panel-title"><b>02</b> 已打场景 · 提升空间</div>
            <div class="panel-tools">
              <select class="select" data-filter="plan-played-sort" style="width:auto">
                <option value="gain"${pu.sort === 'gain' ? ' selected' : ''}>按${esc(tLabel)}增益</option>
                <option value="points"${pu.sort === 'points' ? ' selected' : ''}>按目标积分</option>
                <option value="position"${pu.sort === 'position' ? ' selected' : ''}>按当前名次</option>
                <option value="name"${pu.sort === 'name' ? ' selected' : ''}>按名称</option>
              </select>
              ${dirBtn('planPlayed')}
              <span class="hint">${played.length} 条</span>
            </div>
          </div>
          <div class="plan-list is-fill" data-scroll="plan-played">
            ${playedShown.map((it) => itemHtml(it, false, playedTiers)).join('') || '<div class="empty">没有可提升的场景</div>'}
          </div>
        </div>
        <div class="panel">
          <div class="panel-head">
            <div class="panel-title"><b>03</b> 未打的高分场景</div>
            <div class="panel-tools">
              <select class="select" data-filter="plan-unplayed-sort" style="width:auto">
                <option value="est"${uu.sort === 'est' ? ' selected' : ''}>按预估收益</option>
                <option value="players"${uu.sort === 'players' ? ' selected' : ''}>按人数</option>
                <option value="first"${uu.sort === 'first' ? ' selected' : ''}>按第一名分值</option>
                <option value="name"${uu.sort === 'name' ? ' selected' : ''}>按名称</option>
              </select>
              ${dirBtn('planUnplayed')}
              <span class="hint">≥1000 人完成 · ${unplayed.length} 条</span>
            </div>
          </div>
          <div class="plan-list is-fill" data-scroll="plan-unplayed">
            ${unplayedShown.map((it) => itemHtml(it, true, unplayedTiers)).join('') || '<div class="empty">暂无</div>'}
          </div>
        </div>
      </div>`;
  }

  /* ------------------------------------------------------------- 趋势 */
  /* ------------------------------------------------- 趋势：场景矩阵 */
  function scenarioMatrixHtml() {
    hydrateLastScenario(); // 顺手补齐当天记录的场景分数，别让矩阵空着
    const tr = C.scenarioTrend(state.history);
    const head = (extra) => `
      <div class="panel-head">
        <div class="panel-title">场景矩阵 · 逐场景进步</div>
        <div class="panel-tools"><span class="hint">${extra}</span></div>
      </div>`;

    if (!tr.count) {
      return `<div class="panel mx-panel">${head('0 天')}
        <div class="empty">暂无带场景分数的快照。<b>同步一次</b>并等待分数回填后，此处将按天列出各场景变化 —— 当前仅有四项总评的历史记录，缺少逐场景数据。</div>
      </div>`;
    }

    const all = !!state.ui.hist.matrixAll;
    const baseline = tr.count < 2;
    // 全表都是平台期时，「变化」列整列 ±0 与「判断」列重复，收掉以减少噪音
    const allFlat = !baseline && tr.rows.length > 0 && tr.flatCount === tr.rows.length;
    // 只有 1 天时谈不上"变化"，按场景名排更好找；有 ≥2 天才按变化幅度排
    const ordered = baseline ? tr.rows.slice().sort((a, b) => String(a.name).localeCompare(String(b.name))) : tr.rows;
    const list = all ? ordered : ordered.slice(0, 12);
    const body = list.map((r) => {
      const pct = Math.abs(r.pct);
      const judge = baseline ? '<span class="tag is-ghost">基线</span>'
        : r.flat ? '<span class="tag is-flat">平台期</span>'
          : r.pct > 0.5 ? '<span class="tag is-up">进步</span>'
            : r.pct < -0.5 ? '<span class="tag is-down">退步</span>'
              : '<span class="tag is-ghost">持平</span>';
      const spark = r.points >= 2
        ? CH.sparkline(r.series.map((v, i) => ({ t: tr.days[i], value: v })), { width: 96, height: 26 })
        : '<span class="muted">—</span>';
      return `<tr>
        <td class="mx-nm" title="${esc(r.name)}">${esc(r.name)}</td>
        ${baseline ? '' : `<td class="mx-sp">${spark}</td>`}
        <td class="num">${C.fmtNum(r.last)}</td>
        ${baseline ? '' : `<td class="num muted">${C.fmtNum(r.best)}</td>`}
        ${baseline || allFlat ? '' : `<td class="num ${r.pct > 0 ? 'up' : r.pct < 0 ? 'down' : ''}">${pct < 0.05 ? '±0' : C.fmtSigned(r.pct) + '%'}</td>`}
        <td>${judge}</td>
      </tr>`;
    }).join('');

    return `<div class="panel mx-panel">${head(`${tr.count} 天 · ${tr.rows.length} 个场景${tr.flatCount ? ' · 平台期 ' + tr.flatCount : ''}`)}
      ${baseline ? `<div class="hint hist-lead" style="margin-bottom:var(--sp-2)">现在只有 1 天数据，这张表就是<b>基线</b>：等明天再同步，才会出现“变化”和“走势”两列。趋势页上面那四条折线是四项总评，这张表才是逐场景。</div>` : ''}
      <div class="table-wrap">
        <table class="tbl mx ${baseline ? 'is-base' : allFlat ? 'is-flat' : 'is-full'}">
          <thead><tr><th>场景</th>${baseline ? '' : '<th>走势</th>'}<th>${baseline ? '当前分' : '最近'}</th>${baseline ? '' : '<th>个人最好</th>'}${baseline || allFlat ? '' : '<th>变化</th>'}<th>判断</th></tr></thead>
          <tbody>${body}</tbody>
        </table>
      </div>
      <div class="mx-foot">
        <span class="hint">${baseline ? '基线 = 第一天的成绩，暂无对比对象' : '平台期 = 最近 3 次波动 &lt;1% 且未刷新个人最好 · 按「平台期 → 变化幅度」排序'}</span>
        ${ordered.length > 12 ? `<button class="chip" data-act="matrix-all">${all ? '只看前 12 个' : '展开全部 ' + ordered.length + ' 个'}</button>` : ''}
      </div>
    </div>`;
  }

  /* --------------------------------------------------------------- 排行榜
     数据来自 data/leaderboard.js，由 tools/leaderboard.mjs 在 GitHub Actions 里每小时同步一次。
     前端不直连 api.evxl.app —— 那边 CORS 是 Origin 白名单，只有 beta.evxl.app 能过，
     从 github.io / netlify / tauri://localhost 请求一律 403。
     顺带的好处：桌面版把这份数据打进 exe，断网也能翻榜。 */
  let lbPromise = null;
  function loadLeaderboard() {
    if (window.EVXL_LEADERBOARD) return Promise.resolve(window.EVXL_LEADERBOARD);
    if (lbPromise) return lbPromise;
    lbPromise = new Promise((resolve) => {
      const s = document.createElement('script');
      s.src = LB_URL + (location.protocol.startsWith('http') ? '?t=' + Date.now() : '');
      s.onload = () => resolve(window.EVXL_LEADERBOARD || null);
      s.onerror = () => { resolve(null); };   // 失败就停在空态，不再反复重试
      document.head.appendChild(s);
    });
    return lbPromise;
  }

  function lbHit(r, q) {
    if (!q) return true;
    return (r.n || '').toLowerCase().indexOf(q) >= 0 || String(r.id).indexOf(q) >= 0;
  }

  /* ── 搜索时实时查人 ────────────────────────────────────────────────────
     名字搜索做不到实时：官方接口没有 search / q / name 参数（实测都被忽略，
     返回的还是第 1 页那三行），按名字找只能一页一页翻，45 万人 = 4549 页。
     但「按 SteamID64 查单个玩家」有单点接口：/ratings/kovaaks/player?playerId=
     它直接回这个人 skill 的 {value, rank, population}，一次请求，不翻页。
     所以：粘贴 17 位 ID → 实时；打名字 → 快照。

     通道：只有同源 /api 能过（Netlify 的 _redirects、本地 server.js）。
     GitHub Pages 没有转发规则，返回 no-channel，此时退回快照并说明原因。 */
  const LB_ID_RE = /^\d{17}$/;

  /* 输入框不止收 17 位数字：人手上通常只有「Steam 主页链接」「好友代码」「[U:1:x]」。
     这些都能无歧义地换算成 SteamID64，先换算再走单点接口，比让人自己去查 ID 现实。
     换不了的只有 /id/<自定义名> —— 那需要 Steam Web API 才能解析，明确告诉他去拿数字。 */
  const LB_U64_BASE = 76561197960265728n;      // SteamID32 / 好友代码 的固定偏移
  function lbExtractId(raw) {
    const s = String(raw || '').trim().replace(/^[<"'`]+|[>"'`]+$/g, '');
    if (!s) return null;
    if (/^\d{17}$/.test(s)) return { id: s, kind: 'steamid64' };
    const link = s.match(/steamcommunity\.com\/(id|profiles)\/([^/?#\s]+)/i);
    if (link) {
      const kind = link[1].toLowerCase();
      const tail = decodeURIComponent(link[2]);
      if (kind === 'profiles' && LB_ID_RE.test(tail)) return { id: tail, kind: 'link' };
      return { vanity: tail, kind: 'vanity' };
    }
    const id3 = s.match(/(?:\[)?U:1:(\d+)(?:\])?/i);
    if (id3) return { id: String(LB_U64_BASE + BigInt(id3[1])), kind: 'steamid3' };
    const evxl = s.match(/^(?:https?:\/\/)?(?:beta\.)?evxl\.app\/u\/([^/?#\s]+)/i);
    if (evxl) return { name: decodeURIComponent(evxl[1]), kind: 'evxl' };
    const anyId = s.match(/\b(\d{17})\b/);
    if (anyId) return { id: anyId[1], kind: 'text' };
    /* 7~11 位纯数字：好友代码 / SteamID32，同一条换算公式 */
    if (/^\d{7,11}$/.test(s)) return { id: String(LB_U64_BASE + BigInt(s)), kind: 'friendcode' };
    return null;
  }
  async function lbLivePlayer(id) {
    const base = state.api && state.api.base;
    if (!base) return { ok: false, why: 'no-channel' };
    try {
      const r = await fetch(base + '/ratings/kovaaks/player?playerId=' + encodeURIComponent(id), { headers: { accept: 'application/json' } });
      if (r.status === 404) return { ok: false, why: 'notfound' };
      if (!r.ok) return { ok: false, why: 'http-' + r.status };
      const j = await r.json();
      const sk = j.ratings && j.ratings.skill;
      if (!sk || !sk.rank) return { ok: false, why: 'unrated' };
      return {
        ok: true,
        row: {
          p: sk.rank, id: j.playerId || id, n: j.name || '',
          c: j.country || '', v: sk.value, s: j.scenarios || 0,
        },
      };
    } catch (e) {
      return { ok: false, why: 'net' };
    }
  }

  function lbLiveNote(st, id) {
    if (st.ok) return '';
    const M = {
      'no-channel': '当前为纯静态托管（GitHub Pages 无转发规则），此路径仅使用快照。桌面版与 Netlify 版可直接查询。',
      notfound: 'evxl 中无此 ID 的记录。链接与好友代码已转换为 SteamID64；仍无法查询则表示该账号尚未入库。',
      unrated: '该账号已在库中，但尚未达到上榜门槛（评分场景数不足），因此无名次。',
      net: '请求没发出去，可能是网络或代理断了，稍后再试。',
    };
    if (M[st.why]) return M[st.why];
    return '实时查询失败（' + String(st.why || '未知') + '），先使用快照结果。';
  }

  let lbLiveTimer = null;
  let lbLiveSeq = 0;
  function lbTopPct(tp) {
    if (tp == null || !isFinite(tp)) return '—';
    /* #1 的 Top% 是 0.0002%，默认 3 位小数会把前几名都抹成 0.000%，这里补到 4 位 */
    return tp > 0 && tp < 0.001 ? tp.toFixed(4) + '%' : C.fmtPct(tp);
  }

  function lbTopVals(all) {
    const rows = Array.isArray(all) ? all : [];
    let top = 0, min = null;
    for (const r of rows) {
      if (!r || r.v == null) continue;
      if (r.v > top) top = r.v;
      if (min == null || r.v < min) min = r.v;
    }
    return { top, min, span: top > min ? top - min : 0 };
  }
  function lbLiveHeadHtml(label) {
    return `<div class="rk-live-head"><span>${esc(label || '实时查询结果')}</span><button type="button" class="rk-live-x" data-lb-live-close aria-label="关闭实时查询结果">✕</button></div>`;
  }
  /* 实时查询只占搜索框下的一张结果卡，不再把快照榜整张藏掉：
     按 ID 查榜外玩家时上下文还在，清空输入就回到原榜单。 */
  function paintLive(root, q) {
    const box = root && root.querySelector('.rk-live');
    if (!box) return;
    const ex = lbExtractId(q);
    const id = ex && ex.id ? ex.id : '';
    if (!id) {
      box.hidden = true; box.innerHTML = ''; box.classList.remove('is-hit');
      return;
    }
    const all = (window.EVXL_LEADERBOARD && Array.isArray(window.EVXL_LEADERBOARD.rows)) ? window.EVXL_LEADERBOARD.rows : [];
    const tv = lbTopVals(all);
    const meId = String(state.cfg.playerId || '');
    /* 已经查过这个人（60 秒内）就直接画：切号、同步回流、切页回来都会把排行榜重绘一遍，
       每绘一遍就再拉一次同一个人的档案，看着就像"又搜了一次"，也给上游白送请求。 */
    const memo = state.ui.rank.live;
    if (memo && memo.id === id && Date.now() - memo.at < 60000 && memo.row) {
      box.hidden = false; box.classList.add('is-hit');
      box.innerHTML = lbLiveHeadHtml('实时查询结果') + lbRowHTML(memo.row, tv.top, meId, tv.min, { live: true });
      return;
    }
    const seq = ++lbLiveSeq;
    box.hidden = false; box.classList.remove('is-hit');
    const fromLabel = ex.kind === 'friendcode' ? '（好友代码换算）' : ex.kind === 'steamid3' ? '（SteamID3 换算）' : '';
    box.innerHTML = lbLiveHeadHtml('实时查询') + '<div class="rk-live-hint">正在实时查 ' + esc(id) + (fromLabel ? ' ' + fromLabel : '') + '…</div>';
    lbLivePlayer(id).then((st) => {
      /* 输入框每敲一个字符都会重新排一次，回来晚的旧请求直接丢弃 */
      if (seq !== lbLiveSeq || !box.isConnected) return;
      if (!st.ok) {
        box.classList.remove('is-hit');
        box.innerHTML = lbLiveHeadHtml('实时查询') + '<div class="rk-live-hint">' + esc(lbLiveNote(st, id)) + '<span class="rk-live-keep">原榜单保持显示，可继续浏览或清空搜索框。</span></div>';
        return;
      }
      state.ui.rank.live = { id, at: Date.now(), row: st.row };
      box.hidden = false; box.classList.add('is-hit');
      box.innerHTML = lbLiveHeadHtml('实时查询结果') + lbRowHTML(st.row, tv.top, meId, tv.min, { live: true });
    });
  }
  function paintLiveSoon(root, q) {
    clearTimeout(lbLiveTimer);
    const ex = lbExtractId(q);
    const box = root && root.querySelector('.rk-live');
    if (!ex || !ex.id) {
      lbLiveSeq++;
      if (box) { box.hidden = true; box.innerHTML = ''; box.classList.remove('is-hit'); }
      return;
    }
    /* 缓存里已经有这个人：立刻画，不留那 380ms 的空档 —— 重绘时闪着空窗最像「又在搜」 */
    const memo = state.ui.rank.live;
    if (memo && memo.id === ex.id && Date.now() - memo.at < 60000 && memo.row) { paintLive(root, q); return; }
    lbLiveTimer = setTimeout(() => paintLive(root, q), 380);
  }

  function lbRowHTML(r, topVal, me, minVal, opts = {}) {
    const isMe = me && String(r.id) === me;
    const d = window.EVXL_LEADERBOARD || {};
    const tp = r.tp != null ? r.tp
      : (r.p != null && Number(r.p) > 0 && d.total ? C.topPct(Number(r.p), d.total) : null);
    /* 条长 = 在 Top 1,000 区间里的相对位置：榜尾归零、榜首归满 */
    const span = topVal && minVal != null && topVal > minVal ? topVal - minVal : 0;
    const pct = span && r.v != null
      ? ((r.v - minVal) / span) * 100
      : topVal && r.v != null ? (r.v / topVal) * 100 : 0;
    const followed = isFollowed(r.id);
    const inAccounts = (state.accounts || []).some((a) => String(a.playerId) === String(r.id));
    const addBtn = isMe
      ? '<span class="rk-me-tag" title="当前正在查看的账号">当前账号</span>'
      : `<button type="button" class="rk-add${inAccounts ? ' is-added' : ''}" data-lb-add="${esc(r.id)}" data-lb-name="${esc(r.n || '')}" title="${inAccounts ? '切换到这个账号' : '加入账号列表并切换'}">${inAccounts ? '切换' : '加账号'}</button>`;
    return `
        <div class="rk-row${isMe ? ' is-me' : ''}${opts.live ? ' is-live' : ''}${r.__followedOnly ? ' is-cached' : ''}" data-id="${esc(r.id)}" data-name="${esc(r.n || '')}"${isMe ? ' data-lb-me="1"' : ''}>
          <div class="rk-poscell">
            <span class="rk-pos">${r.p == null ? '—' : r.p}</span>
            <span class="rk-tp">${tp == null ? '—' : 'Top ' + lbTopPct(tp)}</span>
          </div>
          <div class="rk-who">
            <button type="button" class="rk-who-btn" data-lb-card="${esc(r.id)}" data-lb-name="${esc(r.n || '')}" title="查看玩家卡">
              <b class="rk-name">${esc(r.n || '未命名')}</b>${isMe ? '<em class="rk-you">我</em>' : ''}${followed && !isMe ? '<em class="rk-followed-dot" title="已关注">★</em>' : ''}
            </button>
            <span class="rk-sub">${esc((r.c || '').toUpperCase())}${r.c ? ' · ' : ''}${C.fmtInt(r.s || 0)} 场景</span>
          </div>
          <div class="rk-valwrap">
            <b class="rk-val">${r.v == null ? '—' : C.fmtInt(Math.round(r.v))}</b>
            <i class="rk-meter"><s style="width:${Math.max(2, Math.min(100, pct)).toFixed(1)}%"></s></i>
          </div>
          <div class="rk-acts">
            ${isMe ? '' : `<button type="button" class="rk-follow${followed ? ' is-on' : ''}" data-lb-follow="${esc(r.id)}" data-lb-name="${esc(r.n || '')}" aria-pressed="${followed ? 'true' : 'false'}">${followed ? '★ 已关注' : '☆ 关注'}</button>`}
            ${addBtn}
            <button type="button" class="rk-more" data-lb-menu="${esc(r.id)}" data-lb-name="${esc(r.n || '')}" aria-label="更多操作：${esc(r.n || '')}" title="更多操作（复制 ID / Steam 主页 / 账号）">⋯</button>
          </div>
        </div>`;
  }

  /* ── 关注列表（本地持久化）：轻量收藏，不依赖任何后端字段 ───────────────── */
  function loadFollows() {
    try {
      const raw = JSON.parse(localStorage.getItem(FOLLOW_KEY) || '{}');
      return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    } catch (e) { return {}; }
  }
  function saveFollows() {
    try { localStorage.setItem(FOLLOW_KEY, JSON.stringify(state.follows || {})); } catch (e) {}
  }
  function isFollowed(id) {
    return !!(state.follows && state.follows[String(id || '')]);
  }
  function lbFollowCount() { return Object.keys(state.follows || {}).length; }
  function lbRowById(id) {
    const sid = String(id || '');
    if (!sid) return null;
    const all = (window.EVXL_LEADERBOARD && Array.isArray(window.EVXL_LEADERBOARD.rows)) ? window.EVXL_LEADERBOARD.rows : [];
    const hit = all.find((r) => String(r.id) === sid);
    if (hit) return hit;
    const memo = state.ui.rank.live;
    if (memo && memo.row && String(memo.row.id) === sid) return memo.row;
    if (state.follows && state.follows[sid]) return state.follows[sid];
    const p = state.player;
    if (p && String(p.playerId) === sid && p.ratings && p.ratings.skill) {
      const sk = p.ratings.skill;
      return { id: sid, n: p.name || '', c: p.country || '', p: sk.rank, v: sk.value, s: p.scenarios };
    }
    return null;
  }
  function updateFollowUi(id) {
    const sid = String(id || '');
    const followed = isFollowed(sid);
    document.querySelectorAll('#scr-rankings [data-lb-follow], #playercard-body [data-pc-follow]').forEach((b) => {
      const bid = String(b.getAttribute('data-lb-follow') || b.getAttribute('data-pc-follow') || '');
      if (bid !== sid) return;
      b.classList.toggle('is-on', followed);
      b.setAttribute('aria-pressed', followed ? 'true' : 'false');
      b.textContent = followed ? '★ 已关注' : '☆ 关注';
    });
    document.querySelectorAll('#scr-rankings .rk-row').forEach((row) => {
      if (String(row.dataset.id || '') !== sid) return;
      const btn = row.querySelector('.rk-who-btn');
      if (!btn) return;
      const dot = btn.querySelector('.rk-followed-dot');
      if (followed && !dot) {
        const em = document.createElement('em');
        em.className = 'rk-followed-dot'; em.title = '已关注'; em.textContent = '★';
        btn.appendChild(em);
      } else if (!followed && dot) dot.remove();
    });
    const chipN = document.querySelector('#scr-rankings .rk-fchip[data-lb-filter="follow"] b');
    if (chipN) chipN.textContent = String(lbFollowCount());
  }
  function toggleFollow(id, name) {
    const sid = String(id || '');
    if (!sid) return;
    if (isFollowed(sid)) {
      delete state.follows[sid];
      toast('已取消关注 · ' + (name || sid), '');
    } else {
      const row = lbRowById(sid);
      state.follows[sid] = row
        ? { id: sid, n: row.n || name || '', p: row.p == null ? null : row.p, v: row.v == null ? null : row.v, c: row.c || '', s: row.s || 0 }
        : { id: sid, n: name || '' };
      toast('已关注 · ' + (name || (row && row.n) || sid), 'ok');
    }
    saveFollows();
    updateFollowUi(sid);
    const host = $('scr-rankings');
    if (host && state.ui.rank.filter === 'follow') lbRedrawRankings(host);
  }

  /* 搜不到时不能只丢一句「没有匹配的名字」——那等于把人晾在这儿。
     要说清三件事：为什么搜不到（只在前 N 名里本地匹配）、能搜什么（17 位 SteamID64 能实时查）、
     下一步点哪（清空 / 改走 ID / 去官网）。
     另外给「最接近」的 3 个名字：榜内拼错一两个字符是最常见的失败原因，
     直接给出可比对的候选，比让人自己盯着空列表猜有用得多。 */
  function lbNearNames(term, rows) {
    const t = String(term || '').trim().toLowerCase();
    if (t.length < 2) return [];
    const scored = [];
    for (const r of rows) {
      const n = String(r.n || '').toLowerCase();
      if (n.length < 2) continue;                 // 名字就叫「1」「x」的不算候选，否则永远排第一
      let s = 0;
      if (n.includes(t)) {
        s = 86 + Math.min(10, t.length * 2) - Math.abs(n.length - t.length) * 2;
      } else if (t.includes(n) && n.length >= 3) {
        s = 66 - (t.length - n.length) * 3;
      } else {
        let pre = 0;
        while (pre < n.length && pre < t.length && n[pre] === t[pre]) pre++;
        if (pre >= 2) s = 40 + pre * 6;
        let hit = 0;
        const pool = n.split('');
        for (const ch of t) {
          const k = pool.indexOf(ch);
          if (k >= 0) { hit++; pool.splice(k, 1); }
        }
        s = Math.max(s, (hit / Math.max(t.length, 1)) * 26);
      }
      if (s >= 36) scored.push({ r, s });
    }
    scored.sort((a, b) => b.s - a.s || (a.r.p || 0) - (b.r.p || 0));
    const out = [];
    const seen = new Set();
    for (const x of scored) {
      const k = String(x.r.n || '').toLowerCase();
      if (!k || seen.has(k)) continue;
      seen.add(k);
      out.push(x.r);
      if (out.length >= 3) break;
    }
    return out;
  }

  /* 榜内没命中时，不把人往官网推 —— 直接拿名字去全服搜一次。
     evxl 的 /player-search 是全库检索（454,851 人），返回 steamId；
     拿到 ID 就等于「贴 SteamID64」，后面实时查评级那条路直接复用。
     千名之外的人，这样在本页就能查到了。 */
  async function lbRemoteSearch(term) {
    const base = state.api && state.api.base;
    if (!base) return { ok: false, why: 'no-channel' };
    try {
      const r = await fetch(base + '/player-search?q=' + encodeURIComponent(term) + '&limit=8', { headers: { accept: 'application/json' }, cache: 'no-store' });
      if (!r.ok) return { ok: false, why: 'http-' + r.status };
      const j = await r.json();
      const list = (j && Array.isArray(j.data) ? j.data : []).map((x) => ({
        id: String(x.steamId || ''),
        name: x.displayName || x.steamAccountName || x.webappUsername || '',
        alt: x.steamAccountName && x.steamAccountName !== x.displayName ? x.steamAccountName : ''
      })).filter((x) => x.id);
      return { ok: true, list, total: j && j.total };
    } catch (e) {
      return { ok: false, why: 'net' };
    }
  }

  let lbRemoteSeq = 0;
  async function fillRemote(host, term) {
    const slot = host.querySelector('.lbe-remote');
    if (!slot || !term) return;
    const cached = state.ui.rank.remote;
    if (cached && cached.q === term.toLowerCase() && cached.state !== 'loading') { paintRemote(slot, cached); return; }
    const seq = ++lbRemoteSeq;
    slot.innerHTML = `<div class="lbe-remote-load">正在全服 ${C.fmtInt((window.EVXL_LEADERBOARD && window.EVXL_LEADERBOARD.total) || 0)} 人里搜「${esc(term)}」…</div>`;
    const st = await lbRemoteSearch(term);
    if (seq !== lbRemoteSeq || !slot.isConnected) return;
    state.ui.rank.remote = { q: term.toLowerCase(), ...st, state: 'done' };
    paintRemote(slot, state.ui.rank.remote);
  }

  function paintRemote(slot, st) {
    if (!st.ok) {
      slot.innerHTML = `<div class="lbe-remote-load">全服搜索未连通（${esc(st.why === 'no-channel' ? '当前无转发通道' : String(st.why))}）。填写 17 位 SteamID64 仍可查询。</div>`;
      return;
    }
    const list = st.list || [];
    if (!list.length) {
      slot.innerHTML = '<div class="lbe-remote-load">全服未找到该名称。请检查拼写，或粘贴对方主页链接。</div>';
      return;
    }
    /* 全服已经有明确命中，「榜里最接近的」就是干扰项了，收起来
       （这里必须动 style：.lbe-near 自己带了 display:flex，会压掉 [hidden]） */
    const near = slot.parentElement && slot.parentElement.querySelector('.lbe-near');
    if (near) near.style.display = 'none';
    const more = st.total && st.total > list.length ? `<em>共 ${C.fmtInt(st.total)} 个，显示前 ${list.length} 个</em>` : '';
    slot.innerHTML = `<div class="lbe-remote-head">全服搜到 ${C.fmtInt(st.total || list.length)} 个${more} <span>点击条目 → 就地查询评级，不跳转</span></div>
      <div class="lbe-hits">${list.map((x) => `<button class="lbe-hit" type="button" data-lb-pick="${esc(x.id)}" title="${esc(x.id)}">
        <b>${esc(x.name || '未命名')}</b>${x.alt ? `<i>${esc(x.alt)}</i>` : ''}
      </button>`).join('')}</div>`;
  }

  function lbEmptyHTML(q, rows, totalN) {
    const all = Array.isArray(rows) ? rows : [];
    const scopeN = all.length;
    const term = String(q || '').trim();
    const ex = lbExtractId(term);
    /* 贴进来的是 evxl 主页链接时，真正有意义的是里面的名字，标题和候选都按名字算 */
    const eff = (ex && ex.name) ? ex.name : term;
    const shown = eff.length > 24 ? eff.slice(0, 24) + '…' : eff;
    let hint = '';
    if (ex && ex.kind === 'vanity') hint = `「${ex.vanity}」是自定义主页地址，名字换不成数字 ID —— 打开主页看地址栏，/profiles/ 后面那 17 位才是。`;
    else if (ex && ex.kind === 'evxl') hint = `evxl 主页链接里只有名字，已按「${eff}」在榜内匹配。名字不能反查 ID，贴 /profiles/ 后那 17 位数字才能查到任意名次。`;
    else if (ex && ex.id) hint = `该 ID 将通过实时接口查询任意名次；无结果通常表示该账号尚未入库。`;
    else if (/^\d+$/.test(term)) hint = `SteamID64 是 17 位纯数字，你这串是 ${term.length} 位。`;
    else if (/\s/.test(term)) hint = '名字里有空格的话，只输其中一段更容易命中。';
    else if (term.length > 12) hint = '名字输长了容易一个字符对不上，试试只留前几个字。';
    else hint = '名字不区分大小写，但符号（. _ 空格）要一致。';
    const near = lbNearNames(eff, all);
    const title = ex && ex.kind === 'vanity'
      ? `自定义主页「${esc(ex.vanity)}」换不出 SteamID64`
      : `前 ${C.fmtInt(scopeN)} 名中未找到「${esc(shown)}」`;
    const nearHTML = near.length
      ? `<div class="lbe-near"><span>榜里最接近的</span>${near
          .map((r) => `<button class="lbe-try" type="button" data-lb-try="${esc(r.n || '')}" title="第 ${r.p} 名 · ${esc(String(r.id || ''))}">${esc(r.n || '未命名')}<i>#${r.p}</i></button>`)
          .join('')}</div>`
      : '';
    return `
      <div class="lb-empty lb-empty-q">
        <svg class="lbe-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">
          <circle cx="10.5" cy="10.5" r="6.2"></circle><path d="M15.2 15.2 20 20"></path><path d="M7.6 10.5h5.8"></path>
        </svg>
        <div class="lbe-title">${title}</div>
        <div class="lbe-desc">
          搜索先在此榜单已加载的 <b>前 ${C.fmtInt(scopeN)} 名</b>内进行本地匹配，全服共 <b>${C.fmtInt(totalN || 0)}</b> 人。
          没命中的话会接着去全服按名字搜一次 —— 一千名以外的人也在这儿查得到，不用跳站。
        </div>
        ${nearHTML}
        <div class="lbe-remote"></div>
        <div class="lbe-acts">
          <button class="lbe-btn is-primary" type="button" data-lb-clear>清空搜索</button>
          <button class="lbe-btn" type="button" data-lb-id>改用 SteamID64 查</button>
        </div>
        <div class="lbe-hint">${esc(hint)}</div>
      </div>`;
  }

  /* ── 排行榜页：定位 + 追分 + 探索 ───────────────────────────────────────
     快照仍只有前 1,000 名；页面先回答「我在哪、差多少、练什么」，
     再给门槛/分布，最后才是可折叠的名单（默认 Top 10）。 */
  function lbMeInfo(all) {
    const p = state.player, sk = p && p.ratings && p.ratings.skill;
    if (!sk || !(sk.rank > 0) || sk.value == null) return null;
    const rank = Math.round(sk.rank), value = sk.value;
    const d = window.EVXL_LEADERBOARD || {};
    const total = d.total || sk.population || 0;
    const topPercent = sk.topPercent != null ? sk.topPercent : (total ? C.topPct(rank, total) : null);
    const lastRow = all.length ? all[all.length - 1] : null;
    const getRow = (n) => all.find((r) => Number(r.p) === n) || (n === 1000 ? lastRow : null);
    let target = null;
    for (const t of [1, 10, 100, 1000]) if (t < rank) target = t;
    const thresholdRow = target ? getRow(target) : null;
    const thresholdV = thresholdRow && thresholdRow.v != null ? thresholdRow.v : null;
    const inRow = all.find((r) => String(r.id) === String(p.playerId)) || null;
    const inTop = !!inRow || (rank > 0 && rank <= all.length);
    const gap = thresholdV != null && target ? Math.max(0, thresholdV - value) : null;
    const tierLabel = target === 1 ? '#1' : target === 10 ? 'Top 10' : target === 100 ? 'Top 100' : target === 1000 ? 'Top 1,000' : '';
    const curTier = rank <= 1 ? '#1' : rank <= 10 ? 'Top 10' : rank <= 100 ? 'Top 100' : 'Top 1,000';
    let floorV = null;
    if (inTop && target) {
      const floorRank = target * 10;
      if (floorRank <= 1000) {
        const fr = getRow(floorRank);
        if (fr && fr.v != null) floorV = fr.v;
      }
    }
    return {
      rank, value, total, topPercent, inTop, inRow, target, tierLabel, curTier,
      thresholdV, gap, floorV, thr1000: getRow(1000)
    };
  }

  function lbPickHintText() {
    if (!state.player || !state.meta || !state.results || !state.scenarios || !state.scenarios.length) return '';
    try {
      const pick = bestPickForCard('skill');
      if (!pick || !pick.name) return '';
      const gain = pick.delta != null && pick.delta > 0 ? ' · 预计 +' + C.fmtNum(pick.delta) + ' 分' : '';
      return '最涨分场景：' + pick.name + gain;
    } catch (e) { return ''; }
  }

  function lbMeHtml(me, all, d, pickHint) {
    if (!me) {
      const hasPlayer = !!state.player;
      return `<div class="rk-me is-empty">
        <div class="rk-me-k">我的位置</div>
        <div class="rk-me-empty">${hasPlayer ? '当前账号暂无 Peak 排名（场景数未达到评级门槛）。' : '载入账号后，这里会显示你的名次、分数和离下一档还差多少分。'}</div>
      </div>`;
    }
    const fmtV = (v) => v == null ? '—' : C.fmtInt(Math.round(v));
    const inTop = me.inTop;
    let gapHtml = '';
    if (!inTop) {
      const gapN = me.thresholdV != null ? Math.ceil(Math.max(0, me.thresholdV - me.value)) : null;
      gapHtml = `<div class="rk-gap">距 <b>${esc(me.tierLabel || 'Top 1,000')}</b> 还差 <b class="rk-gap-n">${gapN == null ? '—' : C.fmtInt(gapN) + ' 分'}</b>${me.thresholdV != null ? `<span class="rk-gap-sub">门槛 ${fmtV(me.thresholdV)} 分</span>` : ''}</div>`;
    } else if (me.target && me.gap != null) {
      gapHtml = `<div class="rk-gap">已在 <b>${esc(me.curTier)}</b> 内 · 距 <b>${esc(me.tierLabel)}</b> 还差 <b class="rk-gap-n">${C.fmtInt(Math.ceil(Math.max(0, me.gap)))} 分</b><span class="rk-gap-sub">门槛 ${fmtV(me.thresholdV)} 分</span></div>`;
    } else {
      gapHtml = `<div class="rk-gap">${me.rank === 1 ? '当前是 <b>Peak 榜第 1</b>' : `已在 <b>${esc(me.curTier)}</b> 内`}</div>`;
    }
    let cutHtml = '';
    if (!inTop && me.thr1000) {
      const r1000 = me.thr1000;
      const tp1000 = d.total ? C.topPct(r1000.p, d.total) : null;
      cutHtml = `<button type="button" class="rk-cut" data-lb-card="${esc(r1000.id)}" data-lb-name="${esc(r1000.n || '')}" title="查看第 1,000 名（门槛行）玩家卡">
        <span class="rk-cut-k">门槛行</span>
        <span class="rk-cut-pos">#${C.fmtInt(r1000.p)}</span>
        <span class="rk-cut-who">${esc(r1000.n || '未命名')}</span>
        <span class="rk-cut-val">${fmtV(r1000.v)} 分</span>
        ${tp1000 != null ? `<span class="rk-cut-tp">Top ${lbTopPct(tp1000)}</span>` : ''}
      </button>`;
    }
    let pct = 100, legL = '', legR = '';
    if (!inTop && me.thresholdV) {
      pct = Math.max(0, Math.min(100, (me.value / me.thresholdV) * 100));
      legL = '当前 ' + fmtV(me.value);
      legR = '门槛 ' + fmtV(me.thresholdV);
    } else if (inTop && me.thresholdV != null) {
      const base = me.floorV != null ? me.floorV : 0;
      const span = me.thresholdV - base;
      pct = span > 0 ? Math.max(0, Math.min(100, ((me.value - base) / span) * 100)) : 100;
      legL = base ? '第 ' + C.fmtInt(me.target * 10) + ' 名门槛 ' + fmtV(base) : '当前 ' + fmtV(me.value);
      legR = (me.tierLabel || '下一档') + ' 门槛 ' + fmtV(me.thresholdV);
    } else {
      pct = 100; legL = '当前 ' + fmtV(me.value); legR = me.rank === 1 ? '榜首' : '已进入 ' + me.curTier;
    }
    return `<div class="rk-me">
      <div class="rk-me-k">我的位置 <span class="rk-me-src" title="来自当前账号的同步数据">Peak · 当前账号</span></div>
      <div class="rk-me-line">
        <span class="rk-me-rank">#${C.fmtInt(me.rank)}</span>
        <span class="rk-me-chip">Top ${lbTopPct(me.topPercent)}</span>
        <span class="rk-me-score">${fmtV(me.value)}<small> 分</small></span>
      </div>
      ${gapHtml}
      <div class="rk-progress" aria-hidden="true"><i style="width:${pct.toFixed(1)}%"></i></div>
      <div class="rk-progress-leg"><span>${esc(legL)}</span><span>${esc(legR)}</span></div>
      ${cutHtml}
      <div class="rk-me-acts">
        <button type="button" class="rk-cta" data-act="train-weak" data-card="skill" title="跳到训练页，定位到最能提升 Peak 分值的场景">看追分场景 →</button>
        ${inTop ? '<button type="button" class="rk-cta is-ghost" data-lb-locate="1">在榜内定位</button>' : ''}
        ${pickHint ? `<span class="rk-pick">${esc(pickHint)}</span>` : ''}
      </div>
    </div>`;
  }

  function lbThresholdsHtml(all, d) {
    const lastRow = all.length ? all[all.length - 1] : null;
    const getRow = (n) => all.find((r) => Number(r.p) === n) || (n === 1000 ? lastRow : null);
    const items = [1, 100, 1000].map((n) => {
      const r = getRow(n);
      if (!r) return '';
      const v = r.v == null ? '—' : C.fmtInt(Math.round(r.v));
      return `<div class="rk-th-i${n === 1000 ? ' is-cut' : ''}">
        <span class="rk-th-k">#${n === 1000 ? '1,000' : n}${n === 1000 ? ' 门槛' : ''}</span>
        <b class="rk-th-v">${v}</b>
        <span class="rk-th-w" title="${esc(r.n || '')}">${esc(r.n || '未命名')}</span>
      </div>`;
    }).join('');
    return `<div class="rk-th">
      <div class="rk-sec-head"><span>分数门槛</span><em>共 ${C.fmtInt((d && d.total) || 0)} 人</em></div>
      <div class="rk-th-list">${items || '<span class="rk-th-w">暂无门槛数据</span>'}</div>
    </div>`;
  }

  function lbDistBlockHtml(all, me) {
    const vals = all.map((r) => r.v).filter((v) => v != null).sort((a, b) => a - b);
    if (!vals.length) return '';
    const lo = vals[0], hi = vals[vals.length - 1];
    const NB = 12;
    const counts = new Array(NB).fill(0);
    for (const v of vals) {
      let k = Math.floor(((v - lo) / ((hi - lo) || 1)) * NB);
      if (k >= NB) k = NB - 1;
      if (k < 0) k = 0;
      counts[k]++;
    }
    const maxC = Math.max(...counts, 1);
    const meVal = me && me.value != null ? me.value : null;
    const domLo = meVal != null ? Math.min(lo, meVal) : lo;
    const domHi = meVal != null ? Math.max(hi, meVal) : hi;
    const span = (domHi - domLo) || 1;
    const regL = ((lo - domLo) / span) * 100;
    const regW = Math.max(1, ((hi - lo) / span) * 100);
    const bars = counts.map((c, i) => {
      const a = lo + (hi - lo) * (i / NB);
      const b = lo + (hi - lo) * ((i + 1) / NB);
      const h = Math.max(4, Math.round((c / maxC) * 100));
      return `<i style="height:${h}%" title="${C.fmtInt(Math.round(a))}–${C.fmtInt(Math.round(b))} 分 · ${c} 人"></i>`;
    }).join('');
    const mePos = meVal != null ? Math.max(0, Math.min(100, ((meVal - domLo) / span) * 100)) : null;
    const meCls = mePos != null ? (mePos < 12 ? ' is-left' : mePos > 88 ? ' is-right' : '') : '';
    const axisL = Math.round(domLo), axisR = Math.round(domHi);
    const leftLbl = meVal != null && meVal < lo ? `${C.fmtInt(axisL)} · 我` : C.fmtInt(axisL);
    const aria = `Top 1,000 分数分布，门槛 ${C.fmtInt(Math.round(lo))} 分，榜首 ${C.fmtInt(Math.round(hi))} 分${meVal != null ? '，我的分数 ' + C.fmtInt(Math.round(meVal)) + ' 分' : ''}`;
    return `<div class="rk-dist">
      <div class="rk-sec-head"><span>Top 1,000 分数分布</span><em>门槛 ${C.fmtInt(Math.round(lo))} 分 · 每柱约 ${C.fmtInt(Math.round(vals.length / NB))} 人</em></div>
      <div class="rk-hist" role="img" aria-label="${esc(aria)}">
        <div class="rk-hist-bars" style="left:${regL.toFixed(2)}%;width:${regW.toFixed(2)}%">${bars}</div>
        ${meVal != null ? `<div class="rk-hist-me${meCls}" style="left:${mePos.toFixed(2)}%"><span>我 ${C.fmtInt(Math.round(meVal))}</span><i></i></div>` : ''}
      </div>
      <div class="rk-hist-axis"><span>${esc(leftLbl)}</span><span class="rk-hist-mid">柱高 = 该分数段人数</span><span>${C.fmtInt(axisR)}</span></div>
    </div>`;
  }

  function lbView(all) {
    const rawQ = String(state.ui.rank.q || '');
    const qEx = lbExtractId(rawQ);
    const idMode = !!(qEx && qEx.id);
    const term = idMode ? '' : ((qEx && qEx.name) || rawQ).trim().toLowerCase();
    const ui = state.ui.rank;
    const filter = ['all', 'top100', 'follow', 'near'].includes(ui.filter) ? ui.filter : 'all';
    const meId = String(state.cfg.playerId || '');
    const me = lbMeInfo(all);
    let base = all;
    if (term) {
      base = all.filter((r) => lbHit(r, term));
    } else if (filter === 'top100') {
      base = all.filter((r) => Number(r.p) <= 100);
    } else if (filter === 'follow') {
      const snapIds = new Set(all.map((r) => String(r.id)));
      base = all.filter((r) => isFollowed(r.id));
      Object.keys(state.follows || {}).forEach((id) => {
        if (snapIds.has(id)) return;
        const f = state.follows[id];
        if (f && f.id) base.push(Object.assign({ __followedOnly: true }, f));
      });
    } else if (filter === 'near') {
      base = me && me.rank <= all.length ? all.filter((r) => Math.abs(Number(r.p) - me.rank) <= 10) : [];
    }
    const canExpand = filter === 'all' && !term;
    const expanded = !!ui.expanded;
    const matched = base.length;
    const limited = canExpand && !expanded && matched > 10;
    const list = limited ? base.slice(0, 10) : base;
    return { rawQ, qEx, idMode, term, filter, meId, me, all, list, matched, canExpand, expanded, limited };
  }

  function lbCountText(v) {
    if (v.term) return C.fmtInt(v.matched) + ' / ' + C.fmtInt(v.all.length);
    if (v.filter === 'top100') return C.fmtInt(v.matched) + ' / ' + C.fmtInt(v.all.length);
    if (v.filter === 'follow') return C.fmtInt(v.matched) + ' 人关注';
    if (v.filter === 'near') return v.matched ? C.fmtInt(v.matched) + ' 人' : '0 人';
    if (v.limited) return C.fmtInt(v.all.length) + ' 人 · 显示前 10';
    return C.fmtInt(v.all.length) + ' 人';
  }

  function lbFilterChipsHtml(v) {
    const f = v.filter;
    const nearOk = !!(v.me && v.all.length && v.me.rank <= v.all.length);
    const nearTitle = nearOk ? '' : (v.me ? '你在 Top 1,000 之外，快照里没有附近玩家' : '载入账号后可用');
    const chip = (id, label, extra) => `<button type="button" class="rk-fchip${f === id ? ' is-on' : ''}" data-lb-filter="${id}" aria-pressed="${f === id ? 'true' : 'false'}"${extra || ''}>${label}</button>`;
    return chip('all', '全部')
      + chip('top100', 'Top 100')
      + chip('follow', `已关注 <b>${lbFollowCount()}</b>`)
      + chip('near', '我的附近', nearOk ? '' : ` disabled title="${esc(nearTitle)}"`);
  }

  function lbListEmptyHtml(v) {
    if (v.filter === 'follow' && !v.term) {
      return `<div class="rk-empty"><b>还没有关注任何玩家</b><span>在玩家行或玩家卡点「☆ 关注」，之后可在这里快速查看。</span><button type="button" class="rk-empty-btn" data-lb-filter="all">看全部榜单</button></div>`;
    }
    if (v.filter === 'near' && !v.term) {
      const why = !v.me
        ? '载入账号后可按名次列出你附近的玩家。'
        : `你目前在 #${C.fmtInt(v.me.rank)}，在 Top 1,000 之外；当前快照只包含前 1,000 名，无法列出附近玩家。顶部已显示你与门槛的差距。`;
      return `<div class="rk-empty"><b>${v.me ? '附近玩家暂不可用' : '尚未载入账号'}</b><span>${esc(why)}</span><button type="button" class="rk-empty-btn" data-lb-filter="all">返回全部榜单</button></div>`;
    }
    if (v.term) return lbEmptyHTML(state.ui.rank.q, v.all, (window.EVXL_LEADERBOARD && window.EVXL_LEADERBOARD.total) || 0);
    return '<div class="rk-empty"><b>没有符合条件的玩家</b></div>';
  }

  function lbListHtml(v, tv) {
    const rows = v.list.map((r) => lbRowHTML(r, tv.top, v.meId, tv.min)).join('');
    return rows || lbListEmptyHtml(v);
  }

  function lbMoreHtml(v) {
    if (!v.canExpand || v.matched <= 10) return '';
    if (v.expanded) {
      return `<button type="button" class="rk-expand" data-lb-expand="1">收起，只看 Top 10<span>当前已展开 ${C.fmtInt(v.matched)} 行</span></button>`;
    }
    const rest = v.matched - 10;
    return `<button type="button" class="rk-expand" data-lb-expand="1">展开完整 Top ${C.fmtInt(v.matched)} 名<span>默认只显示前 10，剩余 ${C.fmtInt(rest)} 条</span></button>`;
  }

  function lbRedrawRankings(host, opts = {}) {
    if (!host) return;
    const d = window.EVXL_LEADERBOARD;
    const all = d && Array.isArray(d.rows) ? d.rows : [];
    const v = lbView(all);
    const tv = lbTopVals(all);
    const listEl = host.querySelector('.rk-list');
    if (listEl) {
      listEl.innerHTML = lbListHtml(v, tv);
      listEl.classList.toggle('is-scroll', !v.limited && v.list.length > 12);
    }
    const more = host.querySelector('.rk-morebar');
    if (more) more.innerHTML = lbMoreHtml(v);
    const cnt = host.querySelector('.rk-count');
    if (cnt) cnt.textContent = lbCountText(v);
    const filters = host.querySelector('.rk-filters');
    if (filters) filters.innerHTML = lbFilterChipsHtml(v);
    const inp = host.querySelector('#lb-q');
    if (inp && opts.syncInput && inp.value !== (state.ui.rank.q || '')) inp.value = state.ui.rank.q || '';
    if (v.term && !v.matched) {
      const term = ((v.qEx && v.qEx.name) || state.ui.rank.q || '').trim();
      if (term.length >= 2) fillRemote(host, term);
    }
  }

  function renderRankings() {
    const host = $('scr-rankings');
    if (!host) return;
    const d = window.EVXL_LEADERBOARD;
    if (!d) {
      host.innerHTML = `<div class="panel rk-panel"><div class="rk-empty"><b>排行榜数据尚未就绪</b><span>正在读取 data/leaderboard.js…</span></div></div>`;
      loadLeaderboard().then((got) => {
        if (!got) { host.innerHTML = `<div class="panel rk-panel"><div class="rk-empty"><b>没读到排行榜数据</b><span>跑一次 <code>node tools/leaderboard.mjs</code> 就有了。</span></div></div>`; return; }
        if (state.tab === 'rankings') renderRankings();
      });
      return;
    }

    const all = Array.isArray(d.rows) ? d.rows : [];
    if (!['all', 'top100', 'follow', 'near'].includes(state.ui.rank.filter)) state.ui.rank.filter = 'all';
    const v = lbView(all);
    const tv = lbTopVals(all);
    const pickHint = lbPickHintText();
    const pub = d.publication ? C.fmtBuild(d.publication) : '—';
    const at = d.fetchedAt ? C.fmtDate(d.fetchedAt) : '—';
    const scrollCls = (!v.limited && v.list.length > 12) ? ' is-scroll' : '';

    host.innerHTML = `
      <div class="section-head">
        <div class="section-title"><h2>排行榜</h2><span class="en">RANKINGS · ${esc(String(d.label || 'PEAK').toUpperCase())}</span></div>
        <div class="section-note" title="数据版本 ${esc(pub)} · 抓取时间 ${esc(at)}">前 ${C.fmtInt(all.length)} 名 · 共 ${C.fmtInt(d.total || 0)} 人 · 更新于 ${esc(at)}</div>
      </div>
      <div class="panel rk-hero">
        <div class="rk-hero-grid">
          ${lbMeHtml(v.me, all, d, pickHint)}
          ${lbThresholdsHtml(all, d)}
        </div>
        ${lbDistBlockHtml(all, v.me)}
      </div>
      <div class="panel rk-panel">
        <div class="rk-toolbar">
          <div class="rk-search">
            <input id="lb-q" type="text" aria-label="搜索玩家名或粘贴 SteamID / 主页链接 / 好友代码" placeholder="搜索玩家 / SteamID64 / 链接" spellcheck="false" autocomplete="off" value="${esc(state.ui.rank.q || '')}">
            <span class="rk-count">${esc(lbCountText(v))}</span>
          </div>
          <div class="rk-filters" role="group" aria-label="榜单筛选">${lbFilterChipsHtml(v)}</div>
        </div>
        <div class="rk-live" hidden></div>
        <div class="rk-head"><span>名次</span><span>玩家</span><span>评分</span><span class="rk-head-act">操作</span></div>
        <div class="rk-list${scrollCls}">${lbListHtml(v, tv)}</div>
        <div class="rk-morebar">${lbMoreHtml(v)}</div>
      </div>`;

    /* 场景表是异步补齐的：刚打开页面就切到排行时先出按钮，补完后把「最涨分场景」填进来 */
    if (!pickHint && state.player && !state.scenarios) {
      ensureScenarios().then(() => {
        if (state.tab !== 'rankings') return;
        const nowHint = lbPickHintText();
        if (!nowHint) return;
        const acts = host.querySelector('.rk-me-acts');
        if (!acts) return;
        const slot = acts.querySelector('.rk-pick');
        if (slot) slot.textContent = nowHint;
        else acts.insertAdjacentHTML('beforeend', `<span class="rk-pick">${esc(nowHint)}</span>`);
      });
    }
    /* 认出 ID（含链接 / 好友代码换算）就实时查，结果卡显示在搜索框下，原榜单保持 */
    if (v.idMode) paintLiveSoon(host, state.ui.rank.q);
    else if (v.term && !v.matched) {
      const term = ((v.qEx && v.qEx.name) || state.ui.rank.q || '').trim();
      if (term.length >= 2) fillRemote(host, term);
    }
  }

  /* ── 玩家卡：点名字/行先看资料，再决定关注或加账号 ───────────────────── */
  let pcLastFocus = null;
  function renderPlayerCard() {
    const body = $('playercard-body');
    const cur = state.ui.rank.card;
    if (!body || !cur) return;
    const row = lbRowById(cur.id) || { id: cur.id, n: cur.name || '', p: null, v: null, s: null, c: '' };
    const all = (window.EVXL_LEADERBOARD && Array.isArray(window.EVXL_LEADERBOARD.rows)) ? window.EVXL_LEADERBOARD.rows : [];
    const tv = lbTopVals(all);
    const d = window.EVXL_LEADERBOARD || {};
    const total = d.total || 0;
    const name = row.n || cur.name || '未命名';
    const isMe = String(state.cfg.playerId || '') === String(row.id);
    const followed = isFollowed(row.id);
    const inAccounts = (state.accounts || []).some((a) => String(a.playerId) === String(row.id));
    const tp = row.p != null && Number(row.p) > 0 && total ? C.topPct(Number(row.p), total) : null;
    const sk = state.player && state.player.ratings && state.player.ratings.skill;
    const myV = sk && sk.value != null ? sk.value : null;
    const diff = !isMe && myV != null && row.v != null ? row.v - myV : null;
    const gapTop = tv.top && row.v != null ? Math.max(0, Math.round(tv.top - row.v)) : null;
    const belowMin = row.v != null && tv.min != null && row.v < tv.min;
    const belowN = belowMin ? Math.ceil(tv.min - row.v) : null;
    const pct = tv.span && row.v != null ? Math.max(2, Math.min(100, ((row.v - tv.min) / tv.span) * 100)) : 0;
    const initials = String(name).trim().slice(0, 2).toUpperCase() || '?';
    const diffLabel = belowMin ? '距门槛' : (diff != null ? '相对我' : '距榜首');
    let diffText = '—';
    if (belowMin) diffText = '−' + C.fmtInt(belowN) + ' 分';
    else if (diff != null) diffText = (diff >= 0 ? '+' : '−') + C.fmtInt(Math.round(Math.abs(diff))) + ' 分';
    else if (gapTop != null) diffText = gapTop === 0 ? '榜首' : '−' + C.fmtInt(gapTop) + ' 分';
    body.innerHTML = `
      <p class="sheet-kicker">PLAYER · 玩家卡</p>
      <h2 id="playercard-title">${esc(name)}</h2>
      <div class="pc-top">
        <span class="pc-ava" aria-hidden="true">${esc(initials)}</span>
        <div class="pc-id"><b>${row.c ? esc(String(row.c).toUpperCase()) + ' · ' : ''}SteamID64</b><span>${esc(row.id)}</span></div>
        <span class="pc-rank" title="Peak 榜名次">#${row.p == null ? '—' : C.fmtInt(row.p)}</span>
      </div>
      <div class="pc-stats">
        <div class="pc-stat"><span>Peak 分数</span><b>${row.v == null ? '—' : C.fmtInt(Math.round(row.v))}</b></div>
        <div class="pc-stat"><span>Top%</span><b>${tp == null ? '—' : 'Top ' + lbTopPct(tp)}</b></div>
        <div class="pc-stat"><span>已打场景</span><b>${row.s == null ? '—' : C.fmtInt(row.s)}</b></div>
        <div class="pc-stat"><span>${diffLabel}</span><b>${diffText}</b></div>
      </div>
      <div class="pc-meter-wrap">
        <div class="pc-meter-head"><span>Top 1,000 区间</span><span>${tv.min != null ? C.fmtInt(Math.round(tv.min)) : '—'} – ${tv.top ? C.fmtInt(Math.round(tv.top)) : '—'}</span></div>
        <div class="pc-meter" aria-hidden="true"><s style="width:${pct.toFixed(1)}%"></s></div>
      </div>
      <div class="pc-acts">
        ${isMe ? '' : `<button type="button" class="pc-btn pc-follow${followed ? ' is-on' : ''}" data-pc-follow="${esc(row.id)}" aria-pressed="${followed ? 'true' : 'false'}">${followed ? '★ 已关注' : '☆ 关注'}</button>`}
        ${isMe ? '<span class="pc-btn is-static">当前账号</span>' : `<button type="button" class="pc-btn is-primary" data-pc-add="${esc(row.id)}" data-pc-name="${esc(name)}">${inAccounts ? '切换账号' : '加账号'}</button>`}
        <a class="pc-btn" href="${steamUrl(row.id)}" target="_blank" rel="noopener">Steam 主页 ↗</a>
        <button type="button" class="pc-btn" data-pc-copy="${esc(row.id)}">复制 ID</button>
      </div>
      <p class="pc-note">快照只提供名次、分数、国家与场景数；更多资料可打开 Steam 主页。${belowMin ? `当前低于 Top 1,000 门槛 ${C.fmtInt(belowN)} 分。` : ''}</p>`;
    body.dataset.pid = String(row.id);
  }
  function openPlayerCard(id, name) {
    const sheet = $('playercard');
    if (!sheet || !id) return;
    const sid = String(id);
    const row = lbRowById(sid);
    state.ui.rank.card = { id: sid, name: (row && row.n) || name || '' };
    pcLastFocus = document.activeElement;
    renderPlayerCard();
    sheet.hidden = false;
    const x = $('playercard-x');
    if (x) { try { x.focus({ preventScroll: true }); } catch (e) {} }
  }
  function closePlayerCard() {
    const sheet = $('playercard');
    if (!sheet || sheet.hidden) return;
    sheet.hidden = true;
    state.ui.rank.card = null;
    if (pcLastFocus && pcLastFocus.focus) { try { pcLastFocus.focus({ preventScroll: true }); } catch (e) {} }
  }

  function renderHistory() {
    const host = $('scr-history');
    const hs = C.historySeries(state.history);
    const delta = C.historyDelta(state.history);
    const single = hs.count < 2;

    const kinds = [
      { id: 'skill', label: 'Peak 峰值实力', cn: '峰值实力', invert: false, what: '按最好成绩加权计算出的上限' },
      { id: 'career', label: 'Experience 经验总量', cn: '经验总量', invert: false, what: '所有成绩积分之和，成绩数量与名次越高则越高' },
      { id: 'consistency', label: 'Average Performance 平均表现', cn: '平均表现', invert: false, what: '全部成绩的平均积分，偏低成绩会拉低该值' },
      { id: 'versatility', label: 'Versatility 全面性', cn: '全面性', invert: true, what: '六个瞄准领域 Top% 的平均，越低越均衡' }
    ];

    // 曲线永远画：只有 1 个快照时用「演示曲线」（虚线 + 斜纹 + 角标），有 ≥2 个快照就换成真实折线
    const cards = kinds.map((k) => {
      const s = hs.series[k.id] || [];
      const last = s[s.length - 1];
      const prev = s.length > 1 ? s[s.length - 2] : null;
      const dV = last && prev && last.value != null && prev.value != null ? last.value - prev.value : null;
      const dR = last && prev && last.rank != null && prev.rank != null ? last.rank - prev.rank : null;
      const demo = s.length < 2;
      const chart = (pts, invert, label) =>
        CH.lineChart(pts, { width: 620, height: 96, invert, label, demo, noEnd: true });
      return `
        <div class="panel hist-card">
          <div class="panel-head">
            <div class="panel-title"><b>${esc(k.cn)}</b></div>
            <div class="panel-tools">${demo ? '<span class="hc-demo">演示</span>' : ''}<span class="hint">${demo ? '1 个快照' : s.length + ' 个快照'}</span></div>
          </div>
          <div class="hc-row">
            <div class="hc-val">${last && last.value != null ? heroFmt(last.value) : '—'}</div>
            <div class="hc-delta">
              <span class="d ${dV == null ? 'is-none' : dV > 0 ? 'is-up' : dV < 0 ? 'is-down' : 'is-flat'}">${dV == null ? (last && last.rank != null ? '#' + C.fmtInt(last.rank) : '—') : dV === 0 ? '持平' : C.fmtSigned(dV)}</span>
              <small>${dR == null ? (last ? C.fmtDate(last.t, true) : '—') : dR === 0 ? '名次持平' : (dR < 0 ? '名次 ▲ ' : '名次 ▼ ') + Math.abs(dR)}</small>
            </div>
          </div>
          <div class="hc-chart">
            <div class="hc-fig"><div class="hint">分数走势${dR == null ? '' : ' · 名次 ' + (dR < 0 ? '▲ ' + Math.abs(dR) : dR > 0 ? '▼ ' + dR : '持平')}</div></div>
            ${chart(s.map((x) => ({ t: x.t, value: x.value })), k.invert, k.label + ' 分数')}
          </div>
          <div class="hc-what">${esc(k.what)}</div>
        </div>`;
    }).join('');

    // 先按时间排好算出"比上一条快照的名次变化"，再按用户选的列排序展示
    const chrono = hs.points.slice();
    const withDelta = chrono.map((h, i) => {
      const gs = h.goals ? Object.values(h.goals) : [];
      const rk = (id) => (h.ratings && h.ratings[id] ? h.ratings[id].rank : null);
      return {
        h,
        older: i > 0 ? chrono[i - 1] : null,
        goals: gs.length ? gs.filter((g) => g && g.r).length : null,
        t: new Date(h.t).getTime(),
        scenarios: h.scenarios,
        skill: rk('skill'), versatility: rk('versatility'), career: rk('career'), consistency: rk('consistency')
      };
    });
    const hui = state.ui.hist;
    const rows = sortRows(withDelta, hui.sort, hui.dir).slice(0, 60).map((row) => {
      const h = row.h, older = row.older;
      const r = (id) => (h.ratings && h.ratings[id] ? `${C.fmtNum(h.ratings[id].value)} / #${C.fmtInt(h.ratings[id].rank)}` : '—');
      const dRank = (id) => {
        const a = older && older.ratings && older.ratings[id], b = h.ratings && h.ratings[id];
        if (!a || !b || a.rank == null || b.rank == null) return '';
        const d = b.rank - a.rank;
        if (d === 0) return '<span class="rk is-flat">—</span>';
        return d < 0 ? `<span class="rk is-up">▲ ${Math.abs(d)}</span>` : `<span class="rk is-down">▼ ${d}</span>`;
      };
      return `
        <tr>
          <td class="n" style="text-align:left">${C.fmtDate(h.t, true)}</td>
          <td class="n">${C.fmtInt(h.scenarios)}</td>
          <td class="n">${r('skill')}${dRank('skill')}</td>
          <td class="n">${r('versatility')}${dRank('versatility')}</td>
          <td class="n">${r('career')}${dRank('career')}</td>
          <td class="n">${r('consistency')}${dRank('consistency')}</td>
          <td class="n">${row.goals == null ? '—' : `${row.goals}/${Object.keys(h.goals || {}).length}`}</td>
        </tr>`;
    }).join('');

    const goalSeries = G.series(state.history, goalsForPlayer());
    const goalCards = goalSeries.map((gs) => {
      const last = gs.latest, first = gs.first;
      const improved = first.gap != null && last.gap != null ? first.gap - last.gap : null;
      return `
        <div class="goal-card">
          <div class="panel-head">
            <div class="panel-title">${esc(gs.goal.cat)} · ${esc(gs.goal.sub)}</div>
            <div class="panel-tools"><span class="hint">${esc(gs.goal.bench || '')} · ${esc(gs.goal.diff || '')} · 目标档位 #${gs.goal.tier}</span></div>
          </div>
          <div class="stat-row" style="margin-bottom:8px">
            <div class="stat"><span class="k">当前进度</span><span class="v">${C.fmtNum(last.have)}</span><span class="sub">${C.fmtDate(last.t, true)}</span></div>
            <div class="stat"><span class="k">还差</span><span class="v">${last.gap == null ? '—' : C.fmtNum(last.gap)}</span><span class="sub">${last.reached ? '已达成' : '未达成'}</span></div>
            <div class="stat"><span class="k">这段时间变化</span><span class="v">${improved == null ? '—' : (improved > 0 ? '+' : '') + C.fmtNum(improved)}</span><span class="sub">${improved > 0 ? '差距缩小' : improved < 0 ? '差距变大' : '持平'}</span></div>
          </div>
          <div class="hint" style="margin-bottom:4px">还差多少分</div>
          ${gs.points.length < 2
            ? `<div class="demo-wrap"><span class="demo-badge">演示曲线 · 非真实数据</span>${CH.lineChart(gs.points.map((x) => ({ t: x.t, value: x.gap })), { width: 620, height: 140, invert: true, label: '目标差距', demo: true })}</div>`
            : CH.lineChart(gs.points.map((x) => ({ t: x.t, value: x.gap })), { width: 620, height: 140, invert: true, label: '目标差距' })}
        </div>`;
    }).join('');

    preserveScroll(() => {
      host.innerHTML = `
      <div class="section-head">
        <div class="section-title"><h2>历史趋势</h2><span class="en">TRENDS · ${hs.count}</span></div>
        <div class="section-note">每次同步自动记一个快照（数值变了或超过 6 小时）· ${state.api.mode === 'proxy' ? '存在本地 data/history.json' : '存在浏览器本地（localStorage）'}</div>
      </div>

      ${single ? `
        <details class="hist-guide is-bar">
          <summary>
            <span class="hg-icon">◷</span>
            <span class="hg-line">只有 <b>1</b> 个快照 · 下面四条是<b class="is-demo">演示曲线</b>，只有最右端的终点是你的真实数值</span>
            <span class="hg-more">说明</span>
          </summary>
          <div class="hg-body">
            <p>前面的虚线是按“稳步进步”假设画出来的示意形状，用来看懂“这条曲线以后会怎么长”。<b>等第 2 个快照进来，演示段会自动换成真实折线。</b></p>
            <p class="hg-tip">趋势需随时间积累：站点每 6 小时自动记录一次，次日即可看到真实曲线。如需立即追加一个数据点，可点击右上角「立即记录快照」——但 evxl 每日仅发布一次新版本，同日重复记录数值不会变化。</p>
          </div>
        </details>` : ''}
      ${delta ? (() => {
        const rows = ['skill', 'versatility', 'career', 'consistency']
          .map((k) => ({ k, d: delta.ratings[k] }))
          .filter((r) => r.d);
        /* 五项数值全平持时，五格「持平」是纯占位：压成一行，只保留有名次变动的那几项 */
        const allFlat = rows.every((r) => r.d.dValue === 0) && delta.dScenarios === 0;
        if (allFlat) {
          const nmOf = { skill: '峰值实力', versatility: '全面性', career: '经验总量', consistency: '平均表现' };
          const moved = rows.filter((r) => r.d.dRank !== 0)
            .map((r) => {
              const d = r.d;
              return nmOf[r.k] + (d.dRank < 0 ? ' ▲' : ' ▼') + Math.abs(d.dRank);
            });
          return `
        <div class="panel hist-flat" style="margin-bottom:var(--sp-3)">
          <div class="hist-flat-row">
            <span class="k">最近一次变化</span>
            <span class="v">数值五项均无变化${moved.length ? '，' + esc(moved.join(' · ')) : ''}</span>
            <span class="hint">${C.fmtDate(delta.since, true)} → ${C.fmtDate(delta.to, true)}</span>
          </div>
        </div>`;
        }
        return `
        <div class="panel" style="margin-bottom:var(--sp-3)">
          <div class="panel-head"><div class="panel-title">最近一次变化</div><div class="panel-tools"><span class="hint">${C.fmtDate(delta.since, true)} → ${C.fmtDate(delta.to, true)}</span></div></div>
          <div class="stat-row is-compact is-5">
            ${rows.map((r) => {
              const d = r.d;
              const nm = { skill: '峰值实力', versatility: '全面性', career: '经验总量', consistency: '平均表现' }[r.k];
              const flat = d.dValue === 0;
              return `<div class="stat"><span class="k">${nm}</span><span class="v${flat ? ' is-flat' : ''}">${flat ? '持平' : C.fmtSigned(d.dValue)}</span><span class="sub">名次 ${d.dRank === 0 ? '持平' : (d.dRank < 0 ? '▲ ' : '▼ ') + Math.abs(d.dRank)}</span></div>`;
            }).join('')}
            <div class="stat"><span class="k">场景数</span><span class="v${delta.dScenarios === 0 ? ' is-flat' : ''}">${delta.dScenarios === 0 ? '持平' : (delta.dScenarios >= 0 ? '+' : '') + delta.dScenarios}</span><span class="sub">新增 / 减少</span></div>
          </div>
        </div>`;
      })() : ''}

      <div class="wb wb-history${hs.count <= 3 ? ' is-sparse' : ''}">
        <div class="wb-main wb-main-hist">
          <div class="grid g-2">${cards}</div>
          ${(() => {
            try { return scenarioMatrixHtml(); } catch (e) { return `<div class="panel mx-panel"><div class="empty">场景矩阵渲染出错：${esc(String((e && e.message) || e))}</div></div>`; }
          })()}
          ${goalCards ? `
          <div class="panel">
            <div class="panel-head">
              <div class="panel-title">目标档位进度 · ${goalSeries.length}</div>
              <div class="panel-tools"><span class="hint">每次同步记录「还差多少分」</span></div>
            </div>
            <div class="grid g-2">${goalCards}</div>
          </div>` : ''}
        </div>

        <div class="panel wb-side">
          <div class="panel-head">
            <div class="panel-title">快照记录 · ${hs.count} 条</div>
            <div class="panel-tools"><button class="chip" data-act="snapshot">立即记录快照</button></div>
          </div>
          <div class="table-wrap is-fill">
            <table class="tbl">
              <thead><tr>
                ${th('hist', 't', '时间')}
                ${th('hist', 'scenarios', '场景数', true)}
                ${th('hist', 'skill', '峰值实力', true)}
                ${th('hist', 'versatility', '全面性', true)}
                ${th('hist', 'career', '经验总量', true)}
                ${th('hist', 'consistency', '平均表现', true)}
                ${th('hist', 'goals', '目标', true)}
              </tr></thead>
              <tbody>${rows || '<tr><td colspan="7" class="muted">暂无快照 · 同步一次即可生成</td></tr>'}</tbody>
            </table>
          </div>
          <div class="hint" style="margin-top:var(--sp-1)"><b>▲ / ▼</b> = 比上一行的名次变化（▲ 变好）· 站点每天只发一次版，曲线呈阶梯状，不是你练得慢。</div>
        </div>
      </div>`;
    });
    /* 历史页单独重画（清空快照/矩阵展开）时，侧栏快照表遮罩也要重算 */
    requestAnimationFrame(syncAllHscroll);
  }

  /* ------------------------------------------------------------- 算法 */
  function renderMethod() {
    const host = $('scr-method');
    const meta = state.meta;
    const notes = C.methodNotes(meta);
    const m = (meta && meta.model) || {};

    host.innerHTML = `
      <div class="section-head">
        <div class="section-title"><h2>评分是怎么算的</h2><span class="en">METHOD</span></div>
        <button class="chip" data-act="goto" data-tab="overview">← 返回总览</button>
      </div>
      <div class="section-note" style="margin:-6px 0 var(--sp-3)">以下参数直接读自 evxl 当前发布版本的 meta 接口 · 数据版本 <span title="${esc(meta ? meta.publication : '')}">${esc(meta ? C.fmtBuild(meta.publication) : '—')}</span></div>

      <div class="panel" style="margin-bottom:var(--sp-3)">
        <div class="panel-head"><div class="panel-title"><b>00</b> 核心公式</div></div>
        <div class="formula">每条成绩积分   careerPoints ≈ pointsForFirst × 名次^(-0.32)   （再叠加玩家/场景强度互相修正）
Experience     = Σ careerPoints
Peak           = Σ careerPoints × 100 × 0.86^(排序序号)      ← 最好的成绩权重最大
Avg Performance= Experience ÷ 已打场景数
Versatility    = 六领域 Top% 的平均                        ← Top% 越低越强，未打领域按 100% 计</div>
        <div class="hint" style="margin-top:var(--sp-1)">名次指数 0.32 是用你 237 条成绩反推拟合出来的（实测 0.314–0.328），官方模型里由迭代评分决定，所以每条会有小幅偏差。</div>
      </div>

      <div class="method">
        ${notes.map((n, i) => `
          <div class="panel method-card">
            <h3>${String(i + 1).padStart(2, '0')} · ${esc(n.title)}</h3>
            <p>${esc(n.body)}</p>
            <div class="method-facts">
              ${n.facts.map((f) => `<div><span>${esc(f[0])}</span><b>${esc(f[1])}</b></div>`).join('')}
            </div>
          </div>`).join('')}
      </div>

      <div class="section-head">
        <div class="section-title"><h2>当前模型参数</h2><span class="en">MODEL PARAMS</span></div>
      </div>
      <div class="panel">
        <div class="table-wrap">
          <table class="tbl">
            <thead><tr><th>参数</th><th>值</th><th>含义</th></tr></thead>
            <tbody>
              ${Object.entries(m).map(([k, v]) => `
                <tr>
                  <td class="mono">${esc(k)}</td>
                  <td class="mono">${esc(typeof v === 'object' ? JSON.stringify(v) : String(v))}</td>
                  <td class="muted">${esc(PARAM_CN[k] || '')}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="section-head">
        <div class="section-title"><h2>关于</h2><span class="en">ABOUT</span></div>
      </div>
      <div class="panel about-card">
        <p class="about-lead">EVXL 评分看板把 <b>beta.evxl.app</b> 的公开评分整理为可直接用于训练的参考：哪项偏弱、哪个场景提分最快、与目标相差多少。纯静态、零依赖、只读 —— 你的账号只存在这台浏览器的 localStorage 里，不上传、不登录、不碰 Steam 密码。</p>
        <div class="about-actions">
          <button class="chip is-primary" id="method-owner">载入预览数据</button>
          <a class="chip" href="https://beta.evxl.app/u/kiryuz" target="_blank" rel="noopener">预览账号的 evxl 主页</a>
          <a class="chip" href="https://github.com/Kiryugit/aim-stats" target="_blank" rel="noopener">源码 · GitHub</a>
        </div>
        <p class="about-note">账号切换、新增与缓存清理均在左下角「设置」中。</p>
      </div>`;

    const ob = $('method-owner');
    if (ob) {
      ob.addEventListener('click', async () => {
        ob.disabled = true;
        try { await addAndOpen(OWNER_ID, OWNER_NAME); toast('已载入预览数据', 'ok'); }
        finally { ob.disabled = false; }
      });
    }
  }

  const PARAM_CN = {
    playerC: '玩家强度系数', scenarioC: '场景强度系数', ratingC: '评分系数', rounds: '迭代轮数',
    skillDecay: 'Peak 权重衰减', skillPerCareerPoint: '每积分换算的 Peak 分', boardsInSkillPoints: '技能分是否按榜计入',
    minScenarios: '评级最低场景数', lastPlaceEarns: '末位是否得分', subtractLastInIteration: '每轮减去末位影响',
    rescale: '最终统一缩放', tiesShare: '并列共享名次', nonPositiveScoresEarn: '非正分是否计分',
    consistencyMinScenarios: '平均表现最低场景数', consistencyScale: '平均表现缩放基准',
    allRoundMinAreas: '全面性最少领域数', nicheFamilies: '专精场景组数', nicheMinFamilies: '专精最少场景组数',
    nicheMinPlayers: '专精最少玩家数', bandEdges: '名次带边界', plays: '场景积分采样设置',
    subcategoryMultipliers: '子类别系数修正'
  };

  /* ------------------------------------------------------------- 交互 */

  /* 深链：页签 ⇄ 地址栏。用 #/train 这种 hash 而不是 /train，
     因为 Pages 是纯静态托管，没有服务端重写，路径式路由一刷新就 404；
     hash 也不受 file:// 双击打开的限制（history.pushState 在 file:// 下会抛 SecurityError）。 */
  const TAB_IDS = ['overview', 'skills', 'results', 'train', 'history', 'rankings', 'live', 'method', 'settings'];
  // 导航栏上真正有按钮的页签（算法页挂在设置面板里，不算一格）
  const NAV_IDS = NAV_ORDER_DEFAULT.slice();

  function tabFromHash() {
    const m = /^#\/?([a-z]+)/i.exec(location.hash || '');
    const t = m ? m[1].toLowerCase() : '';
    // 老链接 #/planner 已经并进训练页的「按提升计划」视图
    if (t === 'planner') { state.ui.train.view = 'plan'; return 'train'; }
    return TAB_IDS.indexOf(t) >= 0 ? t : '';
  }

  /** 把当前页签写进地址栏：换页用 push（返回键能退回上一页），同页重渲染用 replace（不污染历史） */
  function writeHash(tab, push) {
    const h = '#/' + tab;
    if (location.hash === h) return;
    try {
      if (push && location.protocol !== 'file:') history.pushState({ tab }, '', h);
      else history.replaceState({ tab }, '', h);
    } catch (e) {
      try { location.hash = h; } catch (e2) {}
    }
  }

  /** 浏览器前进 / 后退 / 手动改 hash → 跟着切页签（与当前页相同就不动，避免二次渲染） */
  function onHashNav() {
    const t = tabFromHash();
    if (t && t !== state.tab) switchTab(t, { fromHash: true });
  }

  /* SLATE 主页面切页：只给白名单屏配一条 2px 切边线（#main 顶 → 100vh），
     序号 token 防旧定时器提前摘线；训练/总览/趋势不配，避免与各自动效抢屏；
     v1.34.8 起 #scr-live 实测无可见 fixed/sticky 后代，加入白名单。 */
  const SLATE_TABS = { skills: 1, results: 1, rankings: 1, history: 1, train: 1, settings: 1, method: 1, live: 1 };
  let slateSeq = 0;
  function slateCut(tab) {
    const main = $('main');
    if (!main) return;
    slateSeq += 1;
    const seq = slateSeq;
    const old = document.getElementById('mv-slate-rule');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    if (!SLATE_TABS[tab]) return;
    try {
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    } catch (e) {}
    const rule = document.createElement('i');
    rule.id = 'mv-slate-rule';
    rule.setAttribute('aria-hidden', 'true');
    main.appendChild(rule);
    setTimeout(() => {
      if (seq !== slateSeq) return;
      const cur = document.getElementById('mv-slate-rule');
      if (cur && cur.parentNode) cur.parentNode.removeChild(cur);
    }, 180);
  }

  function switchTab(tab, opts) {
    /* 兜底：历史上页签有两套命名（DOM 上是 tab-overview + data-tab="overview"），
       任何调用方误传 id、或在 <span> 上取值取错，都在这里收敛，别整页静默不动。 */
    tab = String(tab == null ? '' : tab).replace(/^tab-/, '').trim();
    if (!tab || TAB_IDS.indexOf(tab) < 0) return;
    hideHeroPopAll();
    const changed = state.tab !== tab;
    // 同一页签再点一次：回到顶部（长页上滚到底再点页签，不动会让人以为点坏了）
    if (!changed) {
      if (opts && (opts.fromHash || opts.keepScroll)) return;
      const m = $('main');
      if (m && m.scrollTop > 8) { m.scrollTop = 0; return; }
    }
    state.tab = tab;
    if (changed) bumpNavClick(tab);
    document.querySelectorAll('#tabs .tab').forEach((b) => {
      const on = b.dataset.tab === tab;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    });
    syncTabInd();
    document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('is-active', s.id === 'scr-' + tab));
    /* v1.34.39 · 标记跨页切换窗口：marathon.js 据此抑制页内子页签的二次入场（防 SLATE 叠播） */
    if (changed) {
      try { window.__evxlPageSwitch = { tab: tab, at: performance.now() }; } catch (e) {}
    }
    /* 场记的 3D/定时器只在本页激活时运行；切走就暂停，不在后台空转。 */
    if (window.EVXLLive) {
      try {
        if (tab === 'live') EVXLLive.enter();
        else EVXLLive.leave();
      } catch (e) {}
    }
    /* 设置不在那一列页签里，它自己的入口是侧栏底部那颗按钮 —— 进设置时把它点亮，
       别的页签时灭掉，否则会留下一颗「看起来还在设置里」的按钮。 */
    const setBtn = $('btn-settings');
    if (setBtn) {
      setBtn.classList.toggle('is-on', tab === 'settings');
      setBtn.setAttribute('aria-pressed', tab === 'settings' ? 'true' : 'false');
    }
    // 算法页没有自己的导航格（入口在设置面板里），高亮「总览」当锚点，不然顶上会一格都不亮
    if (tab === 'method') {
      const b = document.getElementById('tab-overview');
      if (b) { b.classList.add('is-active'); b.setAttribute('aria-selected', 'true'); b.tabIndex = 0; }
    }
    // 工作台页签（训练/技能/成绩/趋势）收掉底部留白，保证一屏
    $("main").classList.toggle("is-tight", ["train", "skills", "results", "history", "live"].includes(tab));
    // 只有真的换页签才回到顶部；同一页内切领域/切视角不该把用户滚动位置清掉
    if (changed && !(opts && opts.keepScroll)) {
      const m = $('main');
      if (m) m.scrollTop = 0;
      // 窄屏 / 未来改布局时页面可能整体滚动，#main 不再是滚动容器，这里一并归零
      if (window.scrollY > 0) { try { window.scrollTo(0, 0); } catch (e) {} }
    }
    if (!(opts && opts.fromHash)) writeHash(tab, changed);
    if (changed) slateCut(tab);
    /* v1.34.39 · 首帧绘制前同步完成目标页 DOM 与入场起点态（总览直接同步上 POWER-ON 幕布），
       杜绝「先把完整终态画出来，下一帧再补幕布/动画」的闪帧。 */
    if (changed && typeof window.EVXLBeforeTabPaint === 'function') {
      try { window.EVXLBeforeTabPaint(tab); } catch (e) {}
    }
    /* 懒加载失败不能让页签停在「高亮切了、内容空着」的半路，兜住异常给个提示 */
    try {
      if (tab === 'results') ensureScores();
      if (tab === 'train') {
        if (!state.scenarios && (state.ui.train.view === 'skills' || state.ui.train.view === 'plan')) ensureScenarios();
        if ((state.ui.train.view === 'bench' || state.ui.train.view === 'track') && !state.benchTree && !state.benchLoading) loadBench(false);
      }
    } catch (e) {
      if (typeof toast === 'function') toast('此页数据未能加载：' + ((e && e.message) || '未知错误'), 'err');
    }
    // 刚显示出来的屏宽表需要等布局落地后再算一次横向遮罩
    requestAnimationFrame(syncAllHscroll);
  }

  /** 训练页：跳到某个领域（雷达顶点 / 领域行 / 快捷按钮都用它） */
  function gotoTrainKind(kindId) {
    if (kindId) { state.ui.train.kind = kindId; state.ui.train.label = ''; }
    state.ui.train.view = 'skills';
    // 从别的页签跳过来 → 回到顶部看全貌；已经在训练页内切领域 → 保持滚动位置
    switchTab('train', { keepScroll: state.tab === 'train' });
    renderTrain();
  }

  /* 总览「训练清单」点一条 → 训练页的 benchmark 视图，并把这条场景顶成一张定位卡。
     原来只是 switchTab('train')，落地在按技能领域那一屏，看完还得自己找，等于没跳。 */
  function focusTrainScenario(name) {
    if (!name) return;
    state.trainFocus = String(name);
    state.ui.train.view = 'bench';
    switchTab('train', { keepScroll: false });
    if (!state.benchTree && !state.benchLoading) loadBench(false);
    else renderTrain();
    setTimeout(() => {
      const el = $('train-focus');
      if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 120);
  }

  /** 从技能页的细分标签格子直接跳到训练页，并带上这个标签 */
  function gotoTrainLabel(kindId, labelId) {
    state.ui.train.view = 'skills';
    state.ui.train.kind = kindId || '';
    state.ui.train.label = labelId || '';
    switchTab('train', { keepScroll: false });
    renderTrain();
  }

  /* 设置 · 整页版。
     以前是右下角 372px 的滑出浮层，压着内容、还要自己管 Esc / 点外面 / 焦点锁。
     现在它就是主区里的一个 screen：外面这层只管排版，左边一列分组导航、右边内容。
     所有 id 与 data-act 原样沿用 —— bindEvents 里那些直接绑定的监听一行都不用改。 */
  /* 设置页「后台与托盘」的回填。设置页没渲染时元素不存在，直接跳过。 */
  function paintCloseMode() {
    const seg = $('dbg-close-seg');
    if (!seg) return;
    const m = closeMode();
    seg.querySelectorAll('[data-closemode]').forEach((b) => {
      const on = b.dataset.closemode === m;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const note = $('close-note');
    if (note && window.__EVXL_DESKTOP__) {
      note.textContent = m === 'ask'
        ? '每次点 X 先问一句，两个按钮都能顺手记住。'
        : m === 'tray' ? 'X 直接收进托盘，采集不中断；要完全退出走托盘菜单里的「退出 EVXL」。'
        : 'X 直接结束进程，本次不再采集。';
    }
    const now = $('bg-now');
    if (now && window.__EVXL_DESKTOP__) now.hidden = m === 'quit';
  }

  function ctxMenuOptions() {
    const order = ['plan', 'scene', 'player', 'planItem', 'results', 'niche', 'planMode'];
    const cur = state.ui.ctxMenu || 'plan';
    return order.filter((k) => CTX_MENUS[k]).map((k) => {
      const m = CTX_MENUS[k];
      const on = k === cur;
      return `<button type="button" class="ord-tile${on ? ' is-on' : ''}" data-menu="${k}" role="tab" aria-selected="${on}">
        <span class="ord-tile-k">${esc(m.name)}</span>
        <span class="ord-tile-s">${esc(m.desc)}</span>
      </button>`;
    }).join('');
  }

  /** 设置页的右键菜单顺序编辑器。只画块和块内的可移动项；
      fixed 项（如「目标轮数」小标题）不属于用户排序对象，不出现。 */
  function renderCtxOrder() {
    const grid = $('dbg-ctx-menu');
    const host = $('ctx-order');
    if (!grid || !host) return;
    let menu = state.ui.ctxMenu || 'plan';
    if (!CTX_MENUS[menu]) menu = 'plan';
    state.ui.ctxMenu = menu;
    /* 方格必须跟着当前菜单走，而不是靠原生 select 的 value */
    grid.querySelectorAll('.ord-tile').forEach((b) => {
      const on = b.dataset.menu === menu;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    const spec = CTX_MENUS[menu];
    const blockOrder = ctxBlockOrder(menu);
    host.innerHTML = blockOrder.map((bid, bi) => {
      const block = spec.blocks.find((b) => b.id === bid);
      if (!block) return '';
      const itemOrder = ctxItemOrder(menu, bid);
      const items = itemOrder.map((iid, ii) => {
        const item = block.items.find((it) => it.id === iid);
        if (!item) return '';
        return `<div class="ord-item">
          <span class="ord-item-l">${esc(item.label)}</span>
          <span class="ord-move">
            <button type="button" data-ctx-item="up" data-block="${esc(bid)}" data-item="${esc(iid)}"
              ${ii === 0 ? 'disabled' : ''} aria-label="上移：${esc(item.label)}" title="上移">↑</button>
            <button type="button" data-ctx-item="down" data-block="${esc(bid)}" data-item="${esc(iid)}"
              ${ii === itemOrder.length - 1 ? 'disabled' : ''} aria-label="下移：${esc(item.label)}" title="下移">↓</button>
          </span>
        </div>`;
      }).join('');
      return `<div class="ord-block" data-block="${esc(bid)}">
        <div class="ord-block-h">
          <b>${esc(block.name)}</b>
          <span class="ord-move">
            <button type="button" data-ctx-block="up" data-block="${esc(bid)}"
              ${bi === 0 ? 'disabled' : ''} aria-label="上移分组：${esc(block.name)}" title="上移分组">↑</button>
            <button type="button" data-ctx-block="down" data-block="${esc(bid)}"
              ${bi === blockOrder.length - 1 ? 'disabled' : ''} aria-label="下移分组：${esc(block.name)}" title="下移分组">↓</button>
          </span>
        </div>
        <div class="ord-items">${items}</div>
      </div>`;
    }).join('');
    const reset = $('dbg-ctx-reset');
    const custom = ctxIsCustom(menu);
    if (reset) reset.disabled = !custom;
    const note = $('ctx-order-note');
    if (note) note.textContent = custom
      ? '已自定义 · 这个菜单会按上面的顺序弹出'
      : '当前是默认顺序 · 用右侧箭头调整';
  }

  function bindCtxOrder() {
    const grid = $('dbg-ctx-menu');
    const host = $('ctx-order');
    const reset = $('dbg-ctx-reset');
    if (!grid || !host) return;
    grid.addEventListener('click', (e) => {
      const b = e.target.closest('.ord-tile');
      if (!b || !b.dataset.menu) return;
      state.ui.ctxMenu = b.dataset.menu;
      renderCtxOrder();
    });
    host.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-ctx-block], button[data-ctx-item]');
      if (!b) return;
      const menu = state.ui.ctxMenu || 'plan';
      let ok = false;
      if (b.dataset.ctxBlock) {
        ok = moveCtxBlock(menu, b.dataset.block, b.dataset.ctxBlock === 'up' ? -1 : 1);
      } else {
        ok = moveCtxItem(menu, b.dataset.block, b.dataset.item, b.dataset.ctxItem === 'up' ? -1 : 1);
      }
      if (ok) renderCtxOrder();
    });
    if (reset) reset.addEventListener('click', () => {
      const menu = state.ui.ctxMenu || 'plan';
      if (!resetCtxOrder(menu)) return;
      renderCtxOrder();
      toast('已恢复默认顺序', 'ok');
    });
  }

  /* ------------------------------------------------------------ 浏览器汉化插件
     插件源码与固定 ID 的 CRX 都打进桌面端 exe；安装由 Rust 写本机应用目录并登记到
     Edge / Chrome 的外部扩展键，状态从浏览器配置里的扩展条目读取。 */
  let pluginState = null;

  function pluginCall(cmd, args) {
    const core = window.__TAURI__ && window.__TAURI__.core;
    if (!core || !core.invoke) return Promise.reject(new Error('仅桌面版可用'));
    return core.invoke(cmd, args || {});
  }

  function renderPluginStatus(st) {
    pluginState = st || null;
    const head = $('pl-head'), status = $('pl-status'), note = $('pl-note');
    const inst = $('pl-install'), open = $('pl-open'), ver = $('pl-ver'), nav = $('set-nav-plugin');
    if (!head || !status) return;
    const state = (st && st.state) || 'none';
    const setPrimary = (el, on) => { if (el) el.classList.toggle('is-primary', !!on); };
    if (ver && st && st.version) ver.textContent = `v${st.version} · Edge / Chrome`;
    const labels = (arr) => (arr && arr.length ? arr.join(' / ') : '浏览器');
    const showNote = (txt) => { if (!note) return; note.hidden = !txt; note.textContent = txt || ''; };
    if (nav) nav.textContent = (state === 'enabled' || state === 'disabled' || state === 'pending') ? '已装' : '';
    const sumP = $('sum-plugin'), sumPS = $('sum-plugin-sub');
    if (sumP) sumP.textContent = (state === 'enabled' || state === 'disabled' || state === 'pending') ? '已安装' : (state === 'unsupported' ? '不可用' : '未安装');
    if (sumPS) sumPS.textContent = state === 'enabled' ? `${labels(st.enabled_labels)} 已启用`
      : state === 'disabled' ? `${labels(st.disabled_labels)} 待启用`
        : state === 'pending' ? '重启浏览器后生效'
          : state === 'files' ? '待写入浏览器' : 'Edge / Chrome';
    if (inst) { inst.hidden = false; inst.disabled = false; inst.classList.add('set-btn'); }
    if (open) { open.hidden = true; setPrimary(open, false); }
    if (state === 'enabled') {
      head.textContent = '已启用';
      status.textContent = `已安装 · ${labels(st.enabled_labels)} 已启用`;
      showNote('');
      if (inst) { inst.hidden = true; }
      if (open) { open.hidden = false; open.textContent = '打开扩展页'; setPrimary(open, true); }
    } else if (state === 'disabled') {
      head.textContent = '待启用';
      status.textContent = `已安装 · ${labels(st.disabled_labels)} 待启用`;
      showNote(`在 ${labels(st.disabled_labels)} 扩展页打开「EVXL 中文化」开关后生效`);
      if (inst) { inst.hidden = false; inst.textContent = '重新安装'; setPrimary(inst, false); }
      if (open) { open.hidden = false; open.textContent = '打开扩展页'; setPrimary(open, true); }
    } else if (state === 'pending') {
      head.textContent = '待生效';
      status.textContent = `已安装到 ${labels(st.pending_labels)} · 重启浏览器后生效`;
      showNote('重启后首次如显示未启用，在扩展页打开开关即可');
      if (inst) { inst.hidden = false; inst.textContent = '重新安装'; setPrimary(inst, false); }
    } else if (state === 'files') {
      head.textContent = '待写入浏览器';
      status.textContent = '插件文件已就绪 · 未完成浏览器安装';
      showNote('点击「一键安装」写入本机 Edge / Chrome');
      if (inst) { inst.hidden = false; inst.textContent = '一键安装'; setPrimary(inst, true); }
    } else if (state === 'unsupported') {
      head.textContent = '不可用';
      status.textContent = '当前系统暂不支持';
      showNote('');
      if (inst) { inst.hidden = true; }
    } else {
      head.textContent = '未安装';
      status.textContent = '未安装';
      showNote('');
      if (inst) { inst.hidden = false; inst.textContent = '一键安装'; setPrimary(inst, true); }
    }
  }

  async function refreshPluginStatus() {
    if (!window.__EVXL_DESKTOP__) return;
    const status = $('pl-status');
    if (!status) return;
    try {
      const st = await pluginCall('plugin_status');
      renderPluginStatus(st);
    } catch (e) {
      const head = $('pl-head');
      status.textContent = '检测失败';
      if (head) head.textContent = '异常';
    }
  }

  async function installPlugin() {
    const btn = $('pl-install');
    if (!btn || btn.dataset.busy === '1') return;
    btn.dataset.busy = '1';
    const old = btn.textContent;
    btn.disabled = true;
    btn.textContent = '安装中…';
    try {
      const st = await pluginCall('plugin_install');
      renderPluginStatus(st);
      if (st && st.state === 'pending') toast('已写入浏览器，重启浏览器后生效', 'ok');
      else if (st && st.state === 'files') toast('插件文件已就绪，但未检测到 Edge / Chrome', 'warn');
      else toast('汉化插件已安装', 'ok');
    } catch (e) {
      toast('安装失败：' + (e && e.message ? e.message : e), 'err');
      btn.textContent = old;
    } finally {
      delete btn.dataset.busy;
      btn.disabled = false;
    }
  }

  async function openPluginExtensions() {
    try {
      await pluginCall('plugin_open_extensions', {
        browser: pluginState && pluginState.open_browser ? pluginState.open_browser : null,
        id: pluginState && pluginState.open_id ? pluginState.open_id : null,
      });
    } catch (e) {
      toast('打开扩展页失败：' + (e && e.message ? e.message : e), 'err');
    }
  }

  function buildSettingsPanel() {
    const box = $('scr-settings');
    if (!box) return;
    const meta = document.querySelector('meta[name="evxl-version"]');
    const ver = (meta && meta.content) || '';
    /* 注意：不能把 .set-page 挂到 #scr-settings 自己身上 ——
       .screen{display:none} 与 .set-page{display:flex} 特异性打平，后定义的那条会赢，
       结果就是设置页永远显示。里面再套一层，各管各的。 */
    box.setAttribute('tabindex', '-1');
    box.innerHTML = `<div class="set-page">
      <header class="set-hd">
        <div class="set-hd-l">
          <h1 class="set-hd-t">设置</h1>
          <p class="set-sub">改动即时生效并自动保存</p>
        </div>
        <button type="button" class="set-back" id="dbg-close" title="回到上一页 (Esc)">
          <span aria-hidden="true">←</span> 返回
        </button>
      </header>

      <div class="set-wrap">
        <nav class="set-nav" id="set-nav" aria-label="设置分组">
          <button type="button" class="set-nav-i is-on" data-goto="acct">账号<i id="set-nav-n">—</i></button>
          <button type="button" class="set-nav-i" data-goto="export">导出</button>
          <button type="button" class="set-nav-i" data-goto="look">外观与操作</button>
          <button type="button" class="set-nav-i" data-goto="ctx">右键菜单</button>
          <button type="button" class="set-nav-i" data-goto="bg">后台与托盘</button>
          <button type="button" class="set-nav-i" data-goto="data">数据</button>
          <button type="button" class="set-nav-i" data-goto="plugin">插件<i id="set-nav-plugin"></i></button>
        </nav>

        <div class="set-cols">
          <div class="set-main">
          <section class="set-grp" id="set-acct" data-sec="acct">
            <h3 class="set-grp-t">账号 <span class="set-fold-n" id="dbg-acct-num"></span></h3>
            <div class="acct-list" id="dbg-accounts"></div>
            <button type="button" class="set-add-main" id="dbg-acct-add"><span aria-hidden="true">＋</span> 添加账号</button>
            <p class="set-note">在此切换、添加、移除账号。</p>
          </section>

          <section class="set-grp" id="set-export" data-sec="export">
            <h3 class="set-grp-t">导出 <em>预览后保存</em></h3>
            <div class="exp-grid">
              <button class="exp" id="dbg-share" type="button" title="预览原图后保存">
                <b>分享图</b><i>横版 16:9 · 带名次与训练清单</i>
              </button>
              <button class="exp" id="dbg-share-portrait" type="button" title="预览原图后保存">
                <b>竖版卡</b><i>9:16 · 适合发群和动态</i>
              </button>
              <button class="exp is-wide" id="dbg-share-compare" type="button" title="预览原图后保存">
                <b>维度对比</b><i>16:9 · 你和当前对比玩家的七项能力雷达</i>
              </button>
              <button class="exp" id="dbg-export" type="button">
                <b>JSON</b><i>完整快照，备份与迁移</i>
              </button>
              <button class="exp" id="dbg-export-csv" type="button">
                <b>成绩 CSV</b><i>场景 × 分数，可直接进表格</i>
              </button>
            </div>
            <p class="set-note">分享图、竖版卡只包含当前账号；维度对比包含你和当前对比玩家的七项能力。都在预览里确认后再保存。</p>
          </section>

          <section class="set-grp" id="set-look" data-sec="look">
            <h3 class="set-grp-t">外观与操作</h3>
            <div class="set-row">
              <span class="set-lb">密度</span>
              <div class="seg" id="dbg-seg" role="group" aria-label="密度">
                <button type="button" data-density="compact">紧凑</button>
                <button type="button" data-density="standard">舒适</button>
              </div>
              <select id="dbg-density" hidden tabindex="-1" aria-hidden="true">
                <option value="compact">紧凑</option>
                <option value="standard">舒适</option>
              </select>
            </div>
            <div class="set-row">
              <span class="set-lb">背景动效</span>
              <div class="seg" id="dbg-ambient-seg" role="group" aria-label="背景动效">
                <button type="button" data-ambient="on">开</button>
                <button type="button" data-ambient="off">关</button>
              </div>
            </div>
            <p class="set-note">开：全站流体环境光 + 指针辉光 + 卡片流光描边。关：停止背景流动，只保留静态深色底与悬停反馈。</p>
            <div class="set-row">
              <span class="set-lb">场景名</span>
              <div class="seg" id="dbg-press-seg" role="group" aria-label="场景名的操作方式">
                <button type="button" data-press="both" title="单击复制 · 长按 0.6s 搜索 B 站 · 支持右键">全部</button>
                <button type="button" data-press="press" title="单击复制 · 长按 0.6s 搜索 B 站，右键使用系统菜单">仅单击与长按</button>
                <button type="button" data-press="menu" title="单击不再复制，仅右键响应">仅右键</button>
              </div>
              <select id="dbg-press" hidden tabindex="-1" aria-hidden="true">
                <option value="both">全部</option>
                <option value="press">仅单击与长按</option>
                <option value="menu">仅右键</option>
              </select>
            </div>
            <p class="set-note">场景名的右键菜单：复制场景名 / 复制链接 / 在 B 站搜索 / 在 KovaaK's 打开</p>

            <div class="set-card" id="startup-nav-card">
              <div class="set-card-h"><b>启动与导航</b><span>启动首页固定第 1 位</span></div>
              <p class="set-line"><span>启动首页</span></p>
              <div class="nav-opt-grid" id="dbg-startup-seg" role="group" aria-label="启动首页">
                <button type="button" data-startup-tab="overview">总览</button>
                <button type="button" data-startup-tab="skills">能力</button>
                <button type="button" data-startup-tab="results">成绩</button>
                <button type="button" data-startup-tab="history">趋势</button>
                <button type="button" data-startup-tab="rankings">排行</button>
                <button type="button" data-startup-tab="train">训练</button>
                <button type="button" data-startup-tab="live">实时</button>
              </div>
              <p class="set-note">冷启动时打开此页，并固定在侧栏第一位，不参与频率排序。显式带页签地址（如 #/train）打开时尊重链接。</p>

              <p class="set-line"><span>训练页打开到</span></p>
              <div class="nav-opt-grid" id="dbg-train-view-seg" role="group" aria-label="训练页默认视图">
                <button type="button" data-train-view="track">Benchmark</button>
                <button type="button" data-train-view="bench">档位诊断</button>
                <button type="button" data-train-view="skills">按技能领域</button>
                <button type="button" data-train-view="plan">按提升计划</button>
                <button type="button" data-train-view="last">记住上次</button>
              </div>
              <p class="set-note">控制重启后第一次进入训练页的子页签（默认 Benchmark）。同一次运行内切走再切回保留你看的视图；从总览/能力带目标跳转时以目标为准。</p>

              <div class="set-row">
                <span class="set-lb">按频率排序</span>
                <div class="seg" id="dbg-nav-auto-seg" role="group" aria-label="按频率自动排序">
                  <button type="button" data-nav-auto="on">开</button>
                  <button type="button" data-nav-auto="off">关</button>
                </div>
              </div>
              <p class="set-note">开启后，除第 1 位启动首页外，其余页签在下次启动时按点击次数从多到少排列（同次数按默认顺序），当前会话中不突然移位。关闭立即恢复推荐顺序。</p>
              <p class="set-note">默认推荐顺序：总览 → 能力 → 成绩 → 趋势 → 排行 → 训练 → 实时。</p>
              <div class="set-tools">
                <button type="button" class="set-btn" id="dbg-nav-reset">恢复默认顺序</button>
              </div>
            </div>
          </section>

          <section class="set-grp" id="set-ctx" data-sec="ctx">
            <h3 class="set-grp-t">右键菜单 <em>按菜单分别调整</em></h3>
            <div class="ord-grid" id="dbg-ctx-menu" role="tablist" aria-label="选择要调整的右键菜单">${ctxMenuOptions()}</div>
            <p class="set-note" id="ctx-order-note" role="status" aria-live="polite">默认顺序。</p>
            <div class="ord-list" id="ctx-order"></div>
            <div class="ord-ft">
              <button type="button" class="set-btn" id="dbg-ctx-reset">恢复此菜单默认顺序</button>
              <span class="ord-hint">只改顺序，不改功能 · 立即生效</span>
            </div>
          </section>

          <section class="set-grp" id="set-bg" data-sec="bg">
            <h3 class="set-grp-t">后台与托盘 <em id="set-bg-n">桌面端</em></h3>
            <p class="set-note">关掉窗口不等于退出：进程留在托盘里，继续记录练完的局；界面本身停止重绘。</p>

            <div class="set-card">
              <div class="set-card-h"><b>关闭窗口时</b><span>右上角 X 与 Alt+F4 都走这一套</span></div>
              <div class="seg is-wide" id="dbg-close-seg" role="group" aria-label="关闭窗口时">
                <button type="button" data-closemode="ask">每次询问</button>
                <button type="button" data-closemode="tray">收进托盘</button>
                <button type="button" data-closemode="quit">直接退出</button>
              </div>
              <p class="set-note" id="close-note">选「收进托盘」后，X 不再打断采集；托盘图标左键打开面板，右键有立即同步与退出。</p>
              <button type="button" class="set-btn" id="bg-now">现在收进托盘</button>
            </div>

            <div class="set-card">
              <div class="set-card-h"><b>重新启动</b><span>清掉旧状态</span></div>
              <p class="set-note">切换端口、更新本地服务或界面状态异常时，重启一次比重开窗口更干净；界面偏好和采集记录都会保留。</p>
              <button type="button" class="set-btn" id="bg-restart" hidden>重新启动 EVXL</button>
            </div>

            <div class="set-card">
              <div class="set-card-h"><b>后台采集</b><span id="bg-rate">前台 4s · 后台 60s</span></div>
              <p class="set-note">在托盘里时只保留低频读盘与轨迹记录，界面一行都不重绘；回到面板会立刻补一次，中止的那几秒不会丢数据。</p>
            </div>
          </section>

          <section class="set-grp" id="set-data" data-sec="data">
            <h3 class="set-grp-t">数据</h3>
            <h4 class="set-sub-t">本地成绩 <em id="kv-local-n">待确认</em></h4>
            <p class="set-line"><span>成绩归属</span><b id="kv-local-owner">—</b></p>
            <p class="set-note is-warn" id="kv-local-iso" hidden>—</p>
            <p class="set-line"><span>最近一局</span><b id="kv-local-at">—</b></p>
            <p class="set-note" id="kv-local-dir" style="word-break:break-all">正在检测 stats 文件夹…</p>
            <div class="set-tools is-pair" id="local-pick-acts">
              <button class="set-btn is-primary" id="local-use" type="button" hidden>使用这个文件夹</button>
              <button class="set-btn" id="local-browse" type="button">手动选择…</button>
            </div>
            <div class="local-prog" id="local-prog" hidden>
              <div class="local-prog-bar"><i id="local-prog-fill"></i></div>
              <em id="local-prog-tx">正在读取…</em>
            </div>
            <input type="file" id="local-dir-input" webkitdirectory directory multiple hidden>
            <label class="nx-sw">
              <span class="nx-sw-l">读取本地成绩<i id="local-note-auto">只读 Kovaak 的 stats 文件夹，不改动游戏文件；练完一局约 4 秒内自动跳数</i></span>
              <input type="checkbox" id="local-on" checked>
            </label>
            <p class="set-note">分数取「本地最高分」与「在线分」的较大值：本地刷了 PB 立刻生效，在线分更高也不会被压下去。</p>
            <p class="set-note">名次与百分位仍来自在线；本机 stats 只对齐你标了 ★ 的账号，看别人的号时自动停读。</p>
            <p class="set-line"><span>上次同步</span><b id="kv-at">—</b><i id="kv-data">—</i></p>
            <p class="set-note" id="dbg-api-note">—</p>
            <p class="set-note is-warn" id="dbg-note" hidden></p>
            <div class="set-tools is-pair">
              <button class="set-btn" id="dbg-sync" type="button">立即同步</button>
            </div>
            <p class="set-note">通常无需手动操作：打开页面即自动同步，此后每 5 分钟一次；每天第一次同步会留下一条当日快照，当天再同步只更新这一条。</p>
            <details class="set-fold">
              <summary>数据明细</summary>
              <dl class="kv">
                <div><dt>成绩</dt><dd id="kv-rows">—</dd></div>
                <div><dt>场景</dt><dd id="kv-scen">—</dd></div>
                <div><dt>历史</dt><dd id="kv-hist">—</dd></div>
                <div><dt>目标</dt><dd id="kv-goals">—</dd></div>
              </dl>
            </details>
            <details class="set-fold">
              <summary>高级排查</summary>
              <div class="set-field">
                <span class="set-lb">自定义代理</span>
                <input class="set-inp" type="text" id="dbg-proxy" placeholder="留空即可，通常无需修改" spellcheck="false" autocomplete="off">
              </div>
              <p class="set-note">只有你自己部署了转发服务（Cloudflare Worker 或 Netlify 镜像）才需要填它的地址。默认留空，走内置通道。</p>
              <div class="set-danger">
                <button class="set-dbtn" id="dbg-clear-cache" type="button">清空缓存</button>
                <button class="set-dbtn" id="dbg-clear-history" type="button">清除本地快照</button>
              </div>
              <p class="set-note">清空缓存只删上次同步的本地副本，重开页面会自动再同步。清除本地快照会删掉本机每日快照（今日训练清单的平台期判断与导出会用到它），删后无法恢复；不影响「历史轨迹」。</p>
            </details>
          </section>

          <section class="set-grp" id="set-plugin" data-sec="plugin">
            <h3 class="set-grp-t">浏览器汉化插件 <em id="pl-head">检测中</em></h3>
            <div class="set-card pl-card">
              <div class="set-card-h"><b>EVXL 中文化</b><span id="pl-ver">v1.0.3 · Edge / Chrome</span></div>
              <p class="set-line"><span>本机状态</span><b id="pl-status">检测中…</b></p>
              <p class="set-note is-warn" id="pl-note" hidden></p>
              <div class="set-tools is-pair">
                <button class="set-btn is-primary" id="pl-install" type="button">一键安装</button>
                <button class="set-btn" id="pl-open" type="button" hidden>打开扩展页</button>
              </div>
            </div>
          </section>

          <footer class="set-ft">
            <a id="dbg-find" href="https://beta.evxl.app/ratings" target="_blank" rel="noopener">获取 SteamID ↗</a>
            <button type="button" id="dbg-method">算法说明</button>
            <span class="set-ver">v${esc(ver)}</span>
          </footer>
          </div>

          <aside class="set-sum" aria-label="当前状态摘要">
            <div>
              <span class="sum-k">当前账号</span>
              <div class="sum-acct">
                <span class="sum-ava" id="sum-ava">—</span>
                <div class="sum-acct-l"><b id="sum-name">未登录</b><span id="sum-id">—</span></div>
              </div>
            </div>
            <div>
              <span class="sum-k">同步</span>
              <b class="sum-v" id="sum-sync">—</b>
              <span class="sum-sub" id="sum-src">—</span>
            </div>
            <div>
              <span class="sum-k">版本</span>
              <b class="sum-v">v${esc(ver)}</b>
            </div>
            <div>
              <span class="sum-k">汉化插件</span>
              <b class="sum-v" id="sum-plugin">检测中</b>
              <span class="sum-sub" id="sum-plugin-sub">Edge / Chrome</span>
            </div>
            <div class="sum-acts">
              <button type="button" class="sum-btn" id="sum-refresh">立即同步</button>
              <button type="button" class="sum-btn" id="sum-share">分享图</button>
            </div>
          </aside>
        </div>
      </div>
      <div class="set-saved" id="dbg-saved" role="status" aria-live="polite">已保存</div>
    </div>`;
    /* 网页版没有托盘：连导航和整组内容一起摘掉，不留下点进去没有作用的分组 */
    if (!window.__EVXL_DESKTOP__) {
      const navBg = box.querySelector('#set-nav [data-goto="bg"]');
      if (navBg) navBg.remove();
      const bgSec = box.querySelector('#set-bg');
      if (bgSec) bgSec.remove();
      const navPl = box.querySelector('#set-nav [data-goto="plugin"]');
      if (navPl) navPl.remove();
      const plSec = box.querySelector('#set-plugin');
      if (plSec) plSec.remove();
    }
    bindSetNav();
    bindCtxOrder();
    renderCtxOrder();
    /* 「＋ 添加账号」走账号菜单里那条现成入口：openAcctAdd 是 bindAccountEvents
       内部的局部函数，设置页取不到，直接转发点击比把函数提到顶层更安全。 */
    const addBtn = $('dbg-acct-add');
    if (addBtn) addBtn.addEventListener('click', () => {
      const b = document.querySelector('.acct-menu [data-act="open-acct-add"]');
      if (b) b.click();
    });
    const sumRefresh = $('sum-refresh');
    if (sumRefresh) sumRefresh.addEventListener('click', () => { const b = $('btn-refresh'); if (b) b.click(); });
    const sumShare = $('sum-share');
    if (sumShare) sumShare.addEventListener('click', () => { const b = $('btn-share'); if (b) b.click(); });
    const plInstall = $('pl-install');
    if (plInstall) plInstall.addEventListener('click', installPlugin);
    const plOpen = $('pl-open');
    if (plOpen) plOpen.addEventListener('click', openPluginExtensions);
    if (window.__EVXL_DESKTOP__) refreshPluginStatus();

    /* 后台与托盘：关闭行为 + 采集频率。网页版没有托盘，整组降级成说明。 */
    paintCloseMode();
    const closeSeg = $('dbg-close-seg');
    if (closeSeg) {
      closeSeg.addEventListener('click', (e) => {
        const b = e.target.closest('[data-closemode]');
        if (!b) return;
        const v = setCloseMode(b.dataset.closemode);
        toast(v === 'ask' ? '关闭窗口时会先问一句' : v === 'tray' ? '关闭窗口时收进托盘' : '关闭窗口时直接退出', 'ok');
      });
    }
    if (!window.__EVXL_DESKTOP__) {
      const bgSec = $('set-bg');
      if (bgSec) bgSec.classList.add('is-web');
      const now = $('bg-now');
      if (now) now.hidden = true;
      const note = $('close-note');
      if (note) note.textContent = '浏览器里没有托盘：关掉页面采集就结束。装上桌面版才有后台保护。';
      const n = $('set-bg-n');
      if (n) n.textContent = '网页版';
    }
  }

  /* 左栏分组导航：点一下滚到对应分组，滚动时反过来高亮当前那一段。
     #main 才是滚动容器（不是 window），所以位置都按它算。 */
  /* 设置页从"长滚动"改成"分页"。
     原来五组内容串在一条滚动流里：左导航跟着内容一起滚走，点一项是平滑滚到某个位置，
     滚动途中高亮还会被路过的分组抢走，内容不够一屏时最后两组根本顶不到页首 ——
     这就是"上下滚动卡手"的来源。
     现在点导航只换显示哪一组，页面本身不滚：左导航永远停在原地，
     组内内容超出视口时滚轮才生效，而且滚的只是这一组。 */
  function bindSetNav() {
    const nav = $('set-nav');
    const main = $('main');
    if (!nav || !main) return;
    const secs = [...document.querySelectorAll('#scr-settings .set-grp')];
    if (!secs.length) return;

    const show = (id, keepScroll) => {
      let hit = null;
      for (const s of secs) {
        const on = s.dataset.sec === id;
        s.classList.toggle('is-on', on);
        if (on) hit = s;
      }
      if (!hit) return;
      state.ui.setSec = id;
      nav.querySelectorAll('[data-goto]').forEach((b) => {
        const on = b.dataset.goto === id;
        b.classList.toggle('is-on', on);
        if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
      });
      if (!keepScroll) { try { main.scrollTop = 0; } catch (e) { main.scrollTop = 0; } }
      hit.classList.remove('is-hit');
      void hit.offsetWidth;
      hit.classList.add('is-hit');
      clearTimeout(hit._hitT);
      hit._hitT = setTimeout(() => hit.classList.remove('is-hit'), 1400);
    };

    nav.addEventListener('click', (e) => {
      const b = e.target.closest('[data-goto]');
      if (!b) return;
      show(b.dataset.goto);
    });

    /* 键盘：页签现在横排在顶部，←→ 才是主方向；↑↓ 保留兼容旧习惯 */
    nav.addEventListener('keydown', (e) => {
      const dirs = ['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp'];
      if (!dirs.includes(e.key)) return;
      const items = [...nav.querySelectorAll('[data-goto]')];
      const i = items.indexOf(document.activeElement);
      if (i < 0) return;
      e.preventDefault();
      const fwd = e.key === 'ArrowRight' || e.key === 'ArrowDown';
      const next = items[(i + (fwd ? 1 : items.length - 1)) % items.length];
      next.focus();
      show(next.dataset.goto);
    });

    /* 立即回填分段按钮选中态（含新增启动首页 / 训练默认视图 / 频率开关），不等异步快照 */
    syncDebugPanel();
    /* 回到设置页时停在上次看的那一组，而不是永远弹回"账号" */
    show(state.ui.setSec && secs.some((s) => s.dataset.sec === state.ui.setSec) ? state.ui.setSec : 'acct', true);
  }

  /* 设置现在是一整页，没有「关掉」这回事 —— 只有「回到进来之前那一页」。
     回来时把焦点还给侧栏那颗按钮，键盘用户不会掉到页面顶部去。 */
  function closeSettings() {
    if (state.tab !== 'settings') return;
    const back = state.ui.setBack && state.ui.setBack !== 'settings' ? state.ui.setBack : 'overview';
    switchTab(back);
    const btn = $('btn-settings');
    if (btn) { try { btn.focus({ preventScroll: true }); } catch (e) {} }
  }

  function toggleSettings() {
    /* 再点一次同一颗按钮 = 回去，和页签的「再点一次回顶」不是一回事 */
    if (state.tab === 'settings') { closeSettings(); return; }
    state.ui.setBack = state.tab || 'overview';
    switchTab('settings', { keepScroll: true });
    const m = $('main'); if (m) m.scrollTop = 0;
    /* 快照已经就位也要刷一次，否则「账号」组会停在空列表、
       「当前：…」停在破折号上 —— 只有首次加载那条路径才刷新过 */
    if (window.EVXL_SNAPSHOT) syncDebugPanel();
    else loadSnapshot().then(() => syncDebugPanel());
    if (window.__EVXL_DESKTOP__) refreshPluginStatus();
    /* 焦点交给页面本身（tabindex=-1），不抢第一个输入框：
       既能马上用 Tab 走内部，也不会让人以为输入框是空的必填项 */
    const box = $('scr-settings');
    if (box) setTimeout(() => { try { box.focus({ preventScroll: true }); } catch (e) {} }, 60);
  }

  /* 输入格式说明（#idhelp）：设置面板的「写法说明」和引导页的「能看到哪几种写法？」共用一层。
     以前这些例子是挤在设置面板里的一行小字，四条长链接被换行 + 省略号吃掉，所以单独拆出来。 */
  function bindIdHelp() {
    const sheet = $('idhelp');
    if (!sheet) return;
    const mask = $('idhelp-mask'), x = $('idhelp-x');
    let lastFocus = null;
    const open = () => {
      lastFocus = document.activeElement;
      sheet.hidden = false;
      if (x) { try { x.focus(); } catch (e) {} }
    };
    const close = () => {
      if (sheet.hidden) return;
      sheet.hidden = true;
      if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) {} }
    };
    [$('acctadd-help'), $('wl-fmt')].forEach((b) => {
      if (b) b.addEventListener('click', (e) => { e.preventDefault(); open(); });
    });
    // 在线查 SteamID64：放在 #wl-hint 外不会被 wlHint 覆盖；输入框已有内容时带进 steamid.io
    const wlInp = $('wl-input'), wlLookup = $('wl-lookup');
    if (wlLookup) {
      const syncLookup = () => {
        const q = wlInp ? String(wlInp.value || '').trim() : '';
        wlLookup.href = q && q.length <= 200
          ? 'https://steamid.io/lookup/' + encodeURIComponent(q)
          : 'https://steamid.io/lookup';
      };
      if (wlInp) wlInp.addEventListener('input', syncLookup);
      wlLookup.addEventListener('click', syncLookup);
    }
    if (mask) mask.addEventListener('click', close);
    if (x) x.addEventListener('click', close);
    // 捕获阶段先关弹层，别让 Esc 顺手把引导页也关了
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !sheet.hidden) { e.stopPropagation(); e.preventDefault(); close(); }
    }, true);
  }

  function bindEvents() {
    $('tabs').addEventListener('click', (e) => {
      /* 拖动排序松手后浏览器还会补一次 click，不能让它顺手切页。 */
      if (performance.now() - navDragEndedAt < 350) { e.preventDefault(); return; }
      const b = e.target.closest('.tab');
      if (!b) return;
      // data-tab 与 id 是两套命名，谁缺就用另一个兜上
      const id = b.dataset.tab || String(b.id || '').replace(/^tab-/, '');
      switchTab(id);
    });

    /* ------------------------------------------------------------ 排行榜
       列表重画只换名单区（.rk-list / 筛选 / 计数），不整页重画，保住搜索框焦点。
       点玩家名/行 = 打开玩家卡；加账号、关注、复制 ID 都是独立按钮或 ⋯ 菜单。 */
    const rankHost = $('scr-rankings');
    if (rankHost) {
      const addAccountFromRank = (id, nm) => {
        if (!id) return;
        if (String(id) === String(state.cfg.playerId)) { toast('当前正在查看此账号'); return; }
        addAndOpen(id, nm)
          .then(() => {
            const ok = !!state.player;
            if (!ok && state.error) return;
            toast((ok ? '已切到 · ' : '已加入列表 · ') + (nm || id) + (ok ? '' : '（数据未获取，请稍后点击同步重试）'), ok ? 'ok' : 'warn');
          })
          .catch((err) => toast((err && err.message) || '无法添加此账号', 'err'));
      };
      rankHost.addEventListener('input', (e) => {
        if (!e.target || e.target.id !== 'lb-q') return;
        const v = e.target.value;
        state.ui.rank.q = v;
        if (v.trim()) {
          state.ui.rank.filter = 'all';
          state.ui.rank.expanded = false;
        }
        lbRedrawRankings(rankHost);
        paintLiveSoon(rankHost, v);
      });
      rankHost.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && e.target && e.target.id === 'lb-q' && (state.ui.rank.q || '')) {
          e.preventDefault(); e.stopPropagation();
          state.ui.rank.q = '';
          e.target.value = '';
          lbRedrawRankings(rankHost, { syncInput: true });
          paintLiveSoon(rankHost, '');
        }
      });
      rankHost.addEventListener('click', (e) => {
        const liveX = e.target.closest('[data-lb-live-close]');
        if (liveX) {
          e.preventDefault(); e.stopPropagation();
          clearTimeout(lbLiveTimer); lbLiveSeq++;
          const box = rankHost.querySelector('.rk-live');
          if (box) { box.hidden = true; box.innerHTML = ''; box.classList.remove('is-hit'); }
          return;
        }
        /* 全服搜索的候选：点一下当 SteamID64 贴进搜索框，实时结果卡显示在榜单上方 */
        const pick = e.target.closest('[data-lb-pick]');
        if (pick) {
          const id = pick.getAttribute('data-lb-pick') || '';
          if (!id) return;
          const inp = rankHost.querySelector('#lb-q');
          if (inp) { inp.value = id; try { inp.focus({ preventScroll: true }); } catch (err) {} }
          state.ui.rank.q = id;
          state.ui.rank.filter = 'all'; state.ui.rank.expanded = false;
          lbRedrawRankings(rankHost, { syncInput: true });
          paintLiveSoon(rankHost, id);
          return;
        }
        const tryBtn = e.target.closest('[data-lb-try]');
        if (tryBtn) {
          const v = tryBtn.getAttribute('data-lb-try') || '';
          const inp = rankHost.querySelector('#lb-q');
          if (inp) { inp.value = v; try { inp.focus({ preventScroll: true }); } catch (err) {} }
          state.ui.rank.q = v;
          state.ui.rank.filter = 'all';
          lbRedrawRankings(rankHost, { syncInput: true });
          paintLiveSoon(rankHost, v);
          return;
        }
        const clr = e.target.closest('[data-lb-clear]');
        if (clr) {
          state.ui.rank.q = '';
          const inp = rankHost.querySelector('#lb-q');
          if (inp) { inp.value = ''; try { inp.focus({ preventScroll: true }); } catch (err) {} }
          lbRedrawRankings(rankHost, { syncInput: true });
          paintLiveSoon(rankHost, '');
          return;
        }
        const idBtn = e.target.closest('[data-lb-id]');
        if (idBtn) {
          const inp = rankHost.querySelector('#lb-q');
          if (inp) { try { inp.focus({ preventScroll: true }); inp.select(); } catch (err) {} }
          toast('填写 SteamID64、Steam 主页链接或好友代码，输入时实时查询；原榜单会保留');
          return;
        }
        const fbtn = e.target.closest('[data-lb-filter]');
        if (fbtn) {
          if (fbtn.disabled) return;
          const f = fbtn.getAttribute('data-lb-filter') || 'all';
          state.ui.rank.filter = ['all', 'top100', 'follow', 'near'].includes(f) ? f : 'all';
          state.ui.rank.expanded = false;
          state.ui.rank.q = '';
          clearTimeout(lbLiveTimer); lbLiveSeq++;
          const inp = rankHost.querySelector('#lb-q');
          if (inp) inp.value = '';
          paintLiveSoon(rankHost, '');
          lbRedrawRankings(rankHost, { syncInput: true });
          return;
        }
        /* 点玩家（名字按钮 / 门槛行 / 行空白处）→ 玩家卡，不直接改账号 */
        const cardBtn = e.target.closest('[data-lb-card]');
        if (cardBtn) {
          e.preventDefault();
          openPlayerCard(cardBtn.getAttribute('data-lb-card'), cardBtn.getAttribute('data-lb-name') || '');
          return;
        }
        const fb = e.target.closest('[data-lb-follow]');
        if (fb) {
          e.preventDefault(); e.stopPropagation();
          toggleFollow(fb.getAttribute('data-lb-follow'), fb.getAttribute('data-lb-name') || '');
          return;
        }
        const ab = e.target.closest('[data-lb-add]');
        if (ab) {
          e.preventDefault(); e.stopPropagation();
          addAccountFromRank(ab.getAttribute('data-lb-add'), ab.getAttribute('data-lb-name') || '');
          return;
        }
        const mb = e.target.closest('[data-lb-menu]');
        if (mb) {
          e.preventDefault(); e.stopPropagation();
          const id = mb.getAttribute('data-lb-menu') || '';
          const nm = mb.getAttribute('data-lb-name') || '';
          const r = mb.getBoundingClientRect();
          openCtx(r.right - 4, r.bottom + 2, 'player', playerCtxBlocks(id, nm), nm || '');
          return;
        }
        const exb = e.target.closest('[data-lb-expand]');
        if (exb) {
          e.preventDefault();
          state.ui.rank.expanded = !state.ui.rank.expanded;
          lbRedrawRankings(rankHost);
          return;
        }
        const loc = e.target.closest('[data-lb-locate]');
        if (loc) {
          e.preventDefault();
          state.ui.rank.filter = 'all';
          state.ui.rank.q = '';
          state.ui.rank.expanded = true;
          const inp = rankHost.querySelector('#lb-q');
          if (inp) inp.value = '';
          paintLiveSoon(rankHost, '');
          lbRedrawRankings(rankHost, { syncInput: true });
          const meRow = rankHost.querySelector('.rk-row[data-lb-me="1"]');
          if (meRow) {
            try { meRow.scrollIntoView({ block: 'center' }); } catch (err) { meRow.scrollIntoView(); }
            meRow.classList.add('is-locate');
            setTimeout(() => meRow.classList.remove('is-locate'), 1800);
          } else {
            toast('当前快照里没有你的行（名次在 Top 1,000 之外）', 'warn');
          }
          return;
        }
        const row = e.target.closest('.rk-row');
        if (row && !e.target.closest('button, a')) {
          openPlayerCard(row.dataset.id, row.dataset.name || '');
          return;
        }
      });
    }

    /* 玩家卡弹层：关闭（遮罩 / ✕ / Esc）与卡内按钮 */
    const pcSheet = $('playercard');
    if (pcSheet) {
      const pm = $('playercard-mask'), px = $('playercard-x');
      if (pm) pm.addEventListener('click', closePlayerCard);
      if (px) px.addEventListener('click', closePlayerCard);
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !pcSheet.hidden) { e.stopPropagation(); e.preventDefault(); closePlayerCard(); }
      }, true);
      const pcBody = $('playercard-body');
      if (pcBody) pcBody.addEventListener('click', (e) => {
        const fb = e.target.closest('[data-pc-follow]');
        if (fb) {
          const id = fb.getAttribute('data-pc-follow') || '';
          const cur = state.ui.rank.card;
          const row = lbRowById(id);
          toggleFollow(id, (cur && cur.id === id && cur.name) || (row && row.n) || '');
          return;
        }
        const ab = e.target.closest('[data-pc-add]');
        if (ab) {
          const id = ab.getAttribute('data-pc-add') || '';
          const nm = ab.getAttribute('data-pc-name') || '';
          if (String(id) === String(state.cfg.playerId)) { toast('当前正在查看此账号'); return; }
          addAndOpen(id, nm)
            .then(() => {
              const ok = !!state.player;
              closePlayerCard();
              if (!ok && state.error) return;
              toast((ok ? '已切到 · ' : '已加入列表 · ') + (nm || id) + (ok ? '' : '（数据未获取，请稍后点击同步重试）'), ok ? 'ok' : 'warn');
            })
            .catch((err) => toast((err && err.message) || '无法添加此账号', 'err'));
          return;
        }
        const cp = e.target.closest('[data-pc-copy]');
        if (cp) {
          const id = cp.getAttribute('data-pc-copy') || '';
          copyText(id).then((ok) => toast(ok ? '已复制 SteamID64' : '复制失败，请手动复制', ok ? '' : 'err'));
          return;
        }
      });
    }

    /* 页签键盘操作（WAI-ARIA Tabs 模式）：方向键循环切换，Home / End 到首尾。
       侧栏竖排时主轴是上下，窄屏横条时是左右 —— 按实测 flex-direction 认，两套都收。
       Tab 键只落在当前页签上，进入内容区用 Tab，回页签用 Shift+Tab。 */
    $('tabs').addEventListener('keydown', (e) => {
      const b = e.target.closest('.tab');
      if (!b) return;
      const list = Array.from(document.querySelectorAll('#tabs .tab'));
      const i = list.indexOf(b);
      const vertical = getComputedStyle($('tabs')).flexDirection === 'column';
      const fwd = vertical ? 'ArrowDown' : 'ArrowRight';
      const back = vertical ? 'ArrowUp' : 'ArrowLeft';
      let n = -1;
      if (e.key === fwd || e.key === 'ArrowRight') n = (i + 1) % list.length;
      else if (e.key === back || e.key === 'ArrowLeft') n = (i - 1 + list.length) % list.length;
      else if (e.key === 'Home') n = 0;
      else if (e.key === 'End') n = list.length - 1;
      if (n < 0) return;
      e.preventDefault();
      const next = list[n];
      switchTab(next.dataset.tab);
      next.focus();
    });

    /* 地址栏 ⇄ 页签：前进 / 后退 / 手动改 hash 都能切页 */
    window.addEventListener('hashchange', onHashNav);
    window.addEventListener('popstate', onHashNav);

    /* 非原生控件上的 [data-act]（表头、雷达顶点、领域行…）：Enter / 空格等同一次点击。
       以前只管 [data-act="sort"]，雷达和表格行补了 tabindex 之后键盘能聚焦、却按了没反应。 */
    $('main').addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return;
      const t = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
      if (!t) return;
      // <button>/<a> 自己会派发 click，再手动触发就重复了
      if (/^(BUTTON|A|INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) return;
      e.preventDefault();
      if (typeof t.click === 'function') t.click();
      else t.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });

    $('btn-refresh').addEventListener('click', () => sync({ manual: true }));
    $('live').addEventListener('click', () => {
      if (localAvailable()) loadLocalScores(true);
      else toast(`桌面版才读得到 KovaaK's 的 stats 目录`, 'warn');
    });
    /* steam:// 协议会直接拉起 Steam；游戏已经在跑的时候没必要再拉一次，改成一句提示 */
    $('btn-launch').addEventListener('click', (ev) => {
      if (state.local && state.local.ok && state.local.kovaak) {
        ev.preventDefault();
        toast('KovaaK\'s 已经在运行了');
      }
    });
    $('btn-share').addEventListener('click', () => exportShare());
    $('btn-settings').addEventListener('click', toggleSettings);
    bindSidPress();
    $('dbg-close').addEventListener('click', () => closeSettings());

    /* 以前这里有一块「点面板外关闭」。设置变成整页之后，点页面其它地方不该把人从设置里踢出去
       （那和普通页签的行为相反），整块拆掉。 */

    /* 输入格式说明弹层：设置面板和引导页各有一个入口，指向同一层 */
    bindIdHelp();
    bindShot();

    /* 横向溢出容器：鼠标滚轮 → 横向滚动。
       按用户要求「名称不要滚动，只要标签滚动」：只有 .tags（和通用 .hscroll）可滚，
       场景名 .n 始终固定。只在内容确实溢出、且没滚到边界时接管，否则交还页面纵向滚动。 */
    const hscrollOf = (t) => (t && t.closest ? t.closest('.tr-row .nm .tags, .hscroll') : null);
    document.addEventListener('wheel', (e) => {
      const el = hscrollOf(e.target);
      if (!el) return;
      if (el.scrollWidth <= el.clientWidth + 1) return;              // 没溢出，不接管
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (!d) return;
      const max = el.scrollWidth - el.clientWidth;
      const atStart = el.scrollLeft <= 0 && d < 0;
      const atEnd = el.scrollLeft >= max - 1 && d > 0;
      if (atStart || atEnd) return;                                   // 到边界了，让页面继续滚
      el.scrollLeft += d;
      e.preventDefault();
    }, { passive: false });

    /* 名称区左右拖拽（滚动条之外的第二种手动方式）：
       按住左键横向拖，拖动中禁用文本选中。 */
    let drag = null;
    let justDragged = false;
    document.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      const el = hscrollOf(e.target);
      if (!el || el.scrollWidth <= el.clientWidth + 1) return;
      if (e.target.closest('button, a, select, input')) return;
      drag = { el, x: e.clientX, left: el.scrollLeft, moved: false };
    });
    document.addEventListener('mousemove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      if (!drag.moved && Math.abs(dx) < 3) return;
      if (!drag.moved) { drag.moved = true; document.body.style.userSelect = 'none'; document.body.style.cursor = 'grabbing'; }
      drag.el.scrollLeft = drag.left - dx;
      e.preventDefault();
    });
    const endDrag = () => {
      if (!drag) return;
      if (drag.moved) {
        document.body.style.userSelect = ''; document.body.style.cursor = '';
        // 拖拽结束的这次 mouseup 会紧跟一个 click，要吞掉它，否则会误触发复制
        justDragged = true;
        setTimeout(() => { justDragged = false; }, 60);
      }
      drag = null;
    };
    document.addEventListener('mouseup', endDrag);
    document.addEventListener('mouseleave', endDrag);
    window.addEventListener('blur', endDrag);

    // 滚到头/尾时切换渐隐遮罩：初始（is-start）首标签完整可见，滚过才出现左侧渐隐
    document.addEventListener('scroll', (e) => {
      const el = e.target;
      if (!el || !el.classList) return;
      if (el.classList.contains('tags') || el.classList.contains('hscroll')
        || el.classList.contains('table-wrap') || el.classList.contains('lab-wrap')) {
        syncHscroll(el);
      }
      if (el.closest && el.closest('#scr-history .wb-side .table-wrap')) syncHistFade();
    }, true);

    // 渲染完成 / 窗口尺寸变化后，同步所有标签区的遮罩状态
    window.addEventListener('resize', () => {
      syncAllHscroll();
      syncTabInd();
      // 跨越 560 断点：当前屏的壳不一样（成绩表 ⇄ 卡片），要重画一次
      const nowPhone = isPhone();
      if (nowPhone !== state.uiPhone) {
        state.uiPhone = nowPhone;
        if (state.tab === 'results' && state.results) renderResults();
      }
      /* 跨越 1200 断点：总览的领域图在雷达与横条之间换形态。
         第一次进入只记基准，不重绘（避免首屏 resize 抖动时白跑一次）。 */
      const nowBars = narrowRadar();
      if (state.uiBars === undefined) state.uiBars = nowBars;
      else if (nowBars !== state.uiBars) {
        state.uiBars = nowBars;
        if (state.tab === 'overview' && state.player) renderOverview();
      }
    });
    syncAllHscroll();

    // Esc 收起成绩行的场景榜（搜索框里按 Esc 交给输入框自己处理）
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (e.target && e.target.closest && e.target.closest('input, textarea, select')) return;
      closeResLb();
    });

    /* 全局快捷键（D 设置 / R 同步 / 1-5 切页签）已按需求整体移除。
       留下的只有控件自身的键盘交互：Esc 关弹层、Enter 确认、Tab 与方向键走页签 —— 那些属于无障碍，
       不是「快捷键」，删掉会让弹层关不掉、键盘用户动不了。 */

    $('main').addEventListener('click', (e) => {
      const t = e.target.closest('[data-act]');
      if (!t) return;
      const act = t.dataset.act;
      // 成绩行展开场景榜：行内的播放按钮 / 收起按钮不参与行的展开
      if (act === 'res-lb') {
        if (e.target.closest('a, button, input, select, label')) return;
        toggleResLb(t);
        return;
      }
      if (act === 'res-lb-close') { closeResLb(); return; }
      if (act === 'res-lb-reload') {
        const wrap = t.closest('.rlb');
        const o = state.ui.results.lbOpen;
        if (wrap && o) fillResLb(wrap, o.lid, o.name, o.pos, o.score, true);
        return;
      }
      if (act === 'hero-delta') { toggleHeroPop(t, t.dataset.card); return; }
      // 成绩表的「N/M · 清空」：一键把搜索和两个筛选都复位
      if (act === 'res-clear') {
        state.ui.results.q = '';
        state.ui.results.skill = 'all';
        state.ui.results.action = 'all';
        state.ui.results.limit = 24;
        renderResults();
        return;
      }
      if (act === 'res-more') {
        state.ui.results.limit = Math.max(24, Number(state.ui.results.limit) || 24) + 24;
        renderResults();
        return;
      }
      if (act === 'hero-goal') { hideHeroPopAll(); startGoalEdit(t, t.dataset.card); return; }
      if (act === 'hero-range') { hideHeroTip(); cycleHeroRange(); return; }
      if (act === 'train-weak') { hideHeroPopAll(); gotoBestScenario(t.dataset.card); return; }
      /* NICHE 里每一颗 chip / 场景组成员都是入口：不再只是"看一眼 Top%"。 */
      if (act === 'niche-scene') {
        hideHeroPopAll();
        const name = t.dataset.scene;
        if (!name) return;
        const r = t.getBoundingClientRect();
        openCtx(r.left, r.bottom + 6, 'niche', [{ id: 'acts', items: [
          { id: 'addPlan', label: '加入今日训练清单', run: () => addToDailyPlan(name) },
          { id: 'gotoTrain', label: '在训练页查看', hint: '按名字搜', run: () => gotoTrainScene(name) },
          { id: 'copyName', label: '复制场景名', run: () => copyText(name) },
          { id: 'open', label: "在 KovaaK's 打开", href: B.scenarioUrl(name) }
        ] }], name);
        return;
      }
      if (act === 'niche-fam') {
        const box = t.closest('.niche-fam');
        const list = box && box.querySelector('.nf-list');
        if (!list) return;
        const open = list.hidden;
        list.hidden = !open;
        box.classList.toggle('is-open', open);
        const lbl = t.querySelector('.nf-t-txt');
        if (lbl) lbl.textContent = open ? (t.dataset.closeLabel || '收起场景清单') : (t.dataset.openLabel || '展开场景清单');
        return;
      }
      if (act === 'copy') {
        /* 复制只在 pointerup 里发生 —— click 这条路彻底关掉。
           原因：长按会把新标签页顶到前台，浏览器可能把这一下 click 拖到很晚才补派回来，
           任何时间窗都会漏。既然指针点击已经由 pointerup 判定，这里就一个字节都不做。 */
        return;
      }
      if (act === 'goto') { switchTab(t.dataset.tab); return; }
      if (act === 'sort') {
        /* 刚拖完列，浏览器偶尔会补派一次 click —— 别让它顺手把排序也改了 */
        if (Date.now() < (state.ui._noSortUntil || 0)) return;
        const tbl = t.dataset.tbl, key = t.dataset.key;
        setSort(tbl, key);
        renderTable(tbl);
        /* 排序会重渲染整张表，旧表头节点被销毁，焦点掉回 body —— 键盘用户按一次就"失位"了。
           把焦点还给同一列；:focus-visible 只在键盘操作时描边，鼠标点击不会闪框。 */
        const again = document.querySelector(`[data-act="sort"][data-tbl="${tbl}"][data-key="${key}"]`);
        if (again) { try { again.focus({ preventScroll: true }); } catch (e) { again.focus(); } }
        return;
      }
      if (act === 'sort-dir') {
        toggleDir(t.dataset.tbl);
        renderTable(t.dataset.tbl);
        return;
      }
      if (act === 'pick') {
        const id = t.dataset.id;
        const i = state.plan.indexOf(id);
        if (i >= 0) state.plan.splice(i, 1); else state.plan.push(id);
        savePlan();
        renderPlanner();
        return;
      }
      if (act === 'target') {
        state.ui.planner.target = t.dataset.id;
        renderPlanner();
        return;
      }
      if (act === 'clear-plan') { state.plan = []; savePlan(); renderPlanner(); return; }
      if (act === 'snapshot') { recordNow(); return; }
      if (act === 'plan-done') {
        const k = planDoneKey();
        const name = t.dataset.name || '';
        const list = planDoneList().slice();
        const at = list.indexOf(name);
        if (at >= 0) list.splice(at, 1); else list.push(name);
        state.planDone[k] = list;
        // 只留最近 10 天，别让 localStorage 无限长（按日期排，不按账号名）
        const keys = Object.keys(state.planDone).sort((a, b) => String(a).slice(-10).localeCompare(String(b).slice(-10)));
        while (keys.length > 10) delete state.planDone[keys.shift()];
        savePlanDone();
        renderTrain();
        return;
      }
      /* 轮数归零口径：每日 0 点 / 不自动归零 */
      if (act === 'plan-mode') {
        const r = t.getBoundingClientRect();
        openCtx(r.left - 120, r.bottom + 4, 'planMode', [{ id: 'acts', items: [
          { id: 'daily', label: '每日 0 点归零', hint: state.planMeta.mode === 'daily' ? '当前' : '', run: () => setPlanMode('daily') },
          { id: 'manual', label: '不自动归零', hint: state.planMeta.mode === 'manual' ? '当前' : '', run: () => setPlanMode('manual') }
        ] }], '轮数归零口径');
        return;
      }
      if (act === 'matrix-all') { state.ui.hist.matrixAll = !state.ui.hist.matrixAll; renderHistory(); return; }
      if (act === 'share') { exportShare(); return; }
      if (act === 'open-settings') { toggleSettings(); return; }
      if (act === 'train-view') {
        const v = t.dataset.view;
        state.ui.train.view = v === 'bench' ? 'bench' : v === 'track' ? 'track' : v === 'plan' ? 'plan' : v === 'compare' ? 'compare' : 'skills';
        saveUi();
        if (state.ui.train.view === 'compare') { renderTrain(); return; }
        if ((state.ui.train.view === 'bench' || state.ui.train.view === 'track') && !state.benchTree && !state.benchLoading) loadBench(false);
        else if (state.ui.train.view === 'plan' && !state.scenarios) { ensureScenarios(); renderTrain(); }
        else renderTrain();
        return;
      }
      if (act === 'train-kind') { gotoTrainKind(t.dataset.kind); return; }
      if (act === 'goto-train-skills') { gotoTrainKind(''); return; }
      if (act === 'train-focus') { focusTrainScenario(t.dataset.scn); return; }
      if (act === 'train-focus-clear') { state.trainFocus = ''; renderTrain(); return; }
      if (act === 'goto-train-label') { gotoTrainLabel(t.dataset.kind, t.dataset.label); return; }
      if (act === 'goto-train-bench') { state.ui.train.view = 'bench'; switchTab('train'); if (!state.benchTree && !state.benchLoading) loadBench(false); else renderTrain(); return; }
      if (act === 'train-label') { state.ui.train.label = t.dataset.label || ''; renderTrain(); return; }
      if (act === 'train-list') {
        state.ui.train.list = t.dataset.list === 'unplayed' ? 'unplayed' : 'played';
        // 两个列表的排序字段不一样，切列表时回到各自的默认排序
        state.ui.train.sort = state.ui.train.list === 'played' ? 'gain' : 'est';
        state.ui.train.dir = defaultDir('train', state.ui.train.sort);
        saveUi();
        renderTrain();
        return;
      }
      if (act === 'goal-del') { delete state.goals[t.dataset.key]; saveGoals(); renderTrain(); return; }
      if (act === 'goal-jump') {
        const sel = document.querySelector('select[data-act="goal-set"]');
        if (sel) {
          sel.scrollIntoView({ behavior: 'smooth', block: 'center' });
          sel.classList.add('pulse');
          window.setTimeout(() => sel.classList.remove('pulse'), 1800);
        }
        return;
      }
      if (act === 'bm-diff') { state.ui.bench.diff = t.dataset.name; saveBenchPref(); loadBench(false); return; }
      if (act === 'bm-mode') { state.ui.bench.mode = t.dataset.mode; saveBenchPref(); renderTrain(); return; }
      if (act === 'bm-reload') { loadBench(true); return; }
      if (act === 'goto-train') {
        if (t.dataset.bench) { state.ui.bench.name = t.dataset.bench; saveBenchPref(); }
        if (t.dataset.diff) { state.ui.bench.diff = t.dataset.diff; saveBenchPref(); }
        switchTab('train');
        loadBench(false);
        return;
      }
    });

    $('main').addEventListener('input', (e) => {
      const f = e.target.dataset && e.target.dataset.filter;
      if (!f) return;
      if (f === 'results-q') {
        state.ui.results.q = e.target.value;
        state.ui.results.limit = 24;
        const pos = e.target.selectionStart;
        renderResults();
        const inp = $('res-q');
        if (inp) { inp.focus(); try { inp.setSelectionRange(pos, pos); } catch (err) {} }
      } else if (f === 'labels-q') {
        state.ui.labels.q = e.target.value;
        const pos = e.target.selectionStart;
        renderSkills();
        const inp = $('label-q');
        if (inp) { inp.focus(); try { inp.setSelectionRange(pos, pos); } catch (err) {} }
      } else if (f === 'bm-q') {
        state.ui.bench.q = e.target.value;
        const pos = e.target.selectionStart;
        renderTrain();
        const inp = $('bm-q');
        if (inp) { inp.focus(); try { inp.setSelectionRange(pos, pos); } catch (err) {} }
      } else if (f === 'train-q') {
        state.ui.train.q = e.target.value;
        const pos = e.target.selectionStart;
        renderTrain();
        const inp = $('train-q');
        if (inp) { inp.focus(); try { inp.setSelectionRange(pos, pos); } catch (err) {} }
      }
    });

    $('main').addEventListener('change', (e) => {
      const f = e.target.dataset && e.target.dataset.filter;
      const act = e.target.dataset && e.target.dataset.act;
      if (act === 'goal-set') {
        const tree = state.benchTree;
        const diff = tree && tree.difficulty;
        const bench = state.benchDefs ? B.findBenchmark(state.benchDefs, state.ui.bench.name) : null;
        if (!diff) { toast('benchmark 数据尚未加载完成', 'err'); return; }
        setGoal({ id: diff.id, name: diff.name }, bench, e.target.dataset.cat, e.target.dataset.sub, Number(e.target.value) || 0);
        renderTrain();
        toast(e.target.value === '0' ? '已取消目标' : '目标已设定 · 进度会写进趋势历史', 'ok');
        return;
      }
      if (f === 'results-skill') { state.ui.results.skill = e.target.value; state.ui.results.limit = 24; renderResults(); }
      if (f === 'results-action') { state.ui.results.action = e.target.value; state.ui.results.limit = 24; renderResults(); }
      if (f === 'results-sort') { state.ui.results.sort = e.target.value; state.ui.results.limit = 24; state.ui.results.dir = defaultDir('results', e.target.value); saveUi(); renderResults(); }
      if (f === 'train-sort') { state.ui.train.sort = e.target.value; state.ui.train.dir = defaultDir('train', e.target.value); saveUi(); renderTrain(); }
      if (f === 'labels-sort') { state.ui.labels.sort = e.target.value; state.ui.labels.dir = defaultDir('labels', e.target.value); saveUi(); renderSkills(); }
      if (f === 'plan-played-sort') { state.ui.planPlayed.sort = e.target.value; state.ui.planPlayed.dir = defaultDir('planPlayed', e.target.value); saveUi(); renderPlanner(); }
      if (f === 'plan-unplayed-sort') { state.ui.planUnplayed.sort = e.target.value; state.ui.planUnplayed.dir = defaultDir('planUnplayed', e.target.value); saveUi(); renderPlanner(); }
      if (f === 'bm-select') { state.ui.bench.name = e.target.value; state.ui.bench.diff = ''; saveBenchPref(); loadBench(false); }
    });

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && state.nextSyncAt && Date.now() > state.nextSyncAt) sync({});
    });

    // 设置页（整页，不再是浮层；容器换成了 #scr-settings，id 全都沿用）
    const dbg = $('scr-settings');

    /* 顶栏账号浮层：悬停展开，点一行就切号。
       切完必须把焦点收回去 —— 浮层是靠 :focus-within 保持可见的，不收就会一直挂着。 */
    const swMenu = $('acct-menu');
    if (swMenu) {
      /* 点击兜底：WebView2 里鼠标划过按钮时 :hover 不一定会落到祖先上
         （尤其窗口刚激活、或者鼠标是从窗口外直接移进来的那一下），
         只挂 hover 会出现"移到名字上什么都不弹"。这里补一套点击开关，
         和 hover 并存：鼠标用户在哪儿松开都能亮，键盘用户也能用 Enter 打开。 */
      const swBtn = $('acct-sw-btn');
      const swWrap = $('acct-switch');
      /* 浮层定位：贴着侧栏右缘往外 10px，垂直对齐账号行。
         以前这条偏移写死在 CSS 里（left: calc(100% + 34px)），那是账号还在顶栏时的
         补丁 —— 100% 指的是按钮宽，搬进 172px 的侧栏后浮层就落在按钮右侧 34px 的空地上，
         与侧栏右缘差 21px，看起来像凭空飘在主区里。这里按侧栏实际右缘算，侧栏宽度变了也不会错位。 */
      const placeSwMenu = () => {
        if (!swMenu || !swWrap) return;
        if (window.innerWidth <= 900) { swMenu.style.left = ''; swMenu.style.top = ''; return; }
        const side = document.getElementById('sidebar');
        if (!side) return;
        const sr = side.getBoundingClientRect();
        const wr = swWrap.getBoundingClientRect();
        swMenu.style.left = Math.round(sr.right - wr.left + 10) + 'px';
        swMenu.style.top = Math.round(wr.top - 2) + 'px';
      };
      window.addEventListener('resize', () => {
        if (swWrap && swWrap.classList.contains('is-open')) placeSwMenu();
      });
      const setSwOpen = (on) => {
        if (!swWrap) return;
        if (on) {
          /* 再次打开时先摘掉「点关后的悬停/焦点抑制」，否则快速连点
             开了又关、再点开时 is-open 已置上，但 is-suppress 还留着，
             CSS 的 :hover/:focus-within 规则会把浮层继续压成不可见。 */
          swWrap.classList.remove('is-suppress');
          placeSwMenu();
        }
        swWrap.classList.toggle('is-open', on);
        /* 鼠标还停在按钮上时 :hover 会把浮层撑住，点了关不掉。
           关闭时挂一个抑制标记，等鼠标移开或下次点击打开时再摘掉。 */
        if (!on) swWrap.classList.add('is-suppress');
        if (swBtn) swBtn.setAttribute('aria-expanded', on ? 'true' : 'false');
      };
      if (swWrap) {
        swWrap.addEventListener('mouseenter', () => swWrap.classList.remove('is-suppress'));
        swWrap.addEventListener('mouseleave', () => swWrap.classList.remove('is-suppress'));
      }
      if (swBtn) {
        swBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          setSwOpen(!swWrap.classList.contains('is-open'));
        });
      }
      document.addEventListener('click', (e) => {
        if (!swWrap || !swWrap.classList.contains('is-open')) return;
        if (!e.target.closest('#acct-switch')) setSwOpen(false);
      });
      swMenu.addEventListener('click', (e) => {
        const t = e.target.closest('[data-act]');
        if (!t) return;
        if (t.dataset.act === 'acct-use') {
          if (t.dataset.id !== state.cfg.playerId) switchAccount(t.dataset.id);
        } else if (t.dataset.act === 'acct-copy') {
          /* 行里的 SteamID 单独可点：复制完整 17 位，别再靠肉眼对着一串数字选
             —— 这串字平时是 10px，手选必然漏位。 */
          copyText(t.dataset.id).then((ok) => toast(ok ? '已复制 SteamID64' : '复制失败，请手动复制', ok ? '' : 'err'));
        } else if (t.dataset.act === 'open-acct-add') {
          /* 不再绕进左下角设置面板：直接开居中的添加卡片，和引导页入口同一形态。
             先收浮层再开卡片，两个浮层不同时挂着。 */
          setSwOpen(false);
          openAcctAdd();
          return;   /* 不落到下面那条统一 blur 上 */
        }
        setSwOpen(false);
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      });
      swMenu.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          setSwOpen(false);
          if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        }
      });
      /* Esc 在任何位置都能收起浮层 */
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && swWrap && swWrap.classList.contains('is-open')) setSwOpen(false);
      });
    }

    /* 色调滑块已于第 19 轮移除：整站定调 黑 / 灰 / 白 / 青，不再允许换色相。
       历史配置里的 cfg.hue 保留字段但不再参与渲染（见 applyHue）。 */

    dbg.addEventListener('change', (e) => {
      const id = e.target.id;
      if (id === 'dbg-proxy') {
        state.cfg.proxyUrl = e.target.value.trim();
        saveCfg();
        state.api = { base: null, mode: 'unknown', note: '' };
        sync({ manual: true });
      }
      if (id === 'dbg-game') { switchAccount(state.cfg.playerId, e.target.value); }
      if (id === 'dbg-density') {
        state.cfg.density = e.target.value === 'standard' ? 'standard' : 'compact';
        saveCfg();
        applyFx();
        syncDebugPanel();
        savedPing();
      }
      if (id === 'dbg-press') {
        const v = e.target.value;
        state.cfg.press = v === 'press' || v === 'menu' ? v : 'both';
        saveCfg();
        syncDebugPanel();
        savedPing();
        renderAll();                 // 场景名的 title 要跟着换，不然还写着「单击复制」
        toast(state.cfg.press === 'both' ? '场景名：单击/长按与右键均已启用' : state.cfg.press === 'press' ? '场景名：仅保留单击与长按' : '场景名：仅保留右键', '');
      }

    });
    var armDelTimer = 0;
    dbg.addEventListener('click', (e) => {
      const t = e.target.closest('[data-act]');
      if (!t) return;
      const act = t.dataset.act;
      if (act === 'acct-owner') {
        /* 标本人：只换归属，不切号。多账号时这是唯一允许读盘的依据。 */
        if (String(t.dataset.id) === String(localOwnerId())) return;
        setLocalOwner(t.dataset.id);
        return;
      }
      if (act === 'acct-use') {
        if (t.dataset.id === state.cfg.playerId) return;
        switchAccount(t.dataset.id);
        return;
      }
      if (act === 'acct-copy') {
        copyText(t.dataset.id).then((ok) => toast(ok ? '已复制 SteamID64' : '复制失败，请手动复制', ok ? '' : 'err'));
        return;
      }
      if (act === 'acct-del') {
        // 两次点击才算数：第一次只把 ✕ 变成「删除？」，2.4 秒内再点才真删
        if (t.dataset.armed !== '1') {
          t.dataset.armed = '1';
          t.textContent = '删除？';
          t.classList.add('is-armed');
          clearTimeout(armDelTimer);
          armDelTimer = setTimeout(() => {
            t.dataset.armed = ''; t.textContent = '✕'; t.classList.remove('is-armed');
          }, 2400);
          return;
        }
        clearTimeout(armDelTimer);
        const id = t.dataset.id;
        /* 先把 armed 摘掉再动数据。syncDebugPanel 里有一道
           「有按钮处于待确认状态就别重画」的护栏，靠 .del.is-armed 判断；
           这里不清掉的话，护栏会把删除后的重画挡回去 ——
           数组删了、toast 弹了、界面还是原来那一行（v1.18.11 的真实 bug）。 */
        t.classList.remove('is-armed');
        t.dataset.armed = '';
        const gone = state.accounts.find((a) => a.playerId === id);
        const goneName = (gone && gone.name) || id;
        state.accounts = state.accounts.filter((a) => a.playerId !== id);
        saveAccounts();
        // 删到最后一个也放行：没有账号就退回引导页，而不是留在空面板上
        if (!state.accounts.length) {
          resetToWelcome();
          toast('已移除 ' + goneName + ' · 当前已无账号', '');
          return;
        }
        toast('已从列表移除', '');
        if (state.cfg.playerId === id) switchAccount(state.accounts[0].playerId);
        else syncDebugPanel();
        return;
      }
    });
    /* -------------------------------------------------- 添加账号（居中卡片）
       入口只有顶栏名字旁下拉里的「添加账号」；它和引导页的输入框最终都落到
       resolvePlayerRef → addAndOpen，差别只在外面那层壳子。 */
    function openAcctAdd() {
      const sheet = $('acctadd');
      if (!sheet) return;
      sheet.hidden = false;
      acctAddHint('');
      const inp = $('acctadd-id');
      setTimeout(() => { try { inp.focus(); } catch (e) {} }, 60);
    }
    function closeAcctAdd() {
      const sheet = $('acctadd');
      if (!sheet || sheet.hidden) return;
      sheet.hidden = true;
      const inp = $('acctadd-id'), nm = $('acctadd-name');
      if (inp) inp.value = '';
      if (nm) nm.value = '';
      acctAddHint('');
      const btn = $('acct-sw-btn');
      if (btn) {
        try { btn.focus({ preventScroll: true }); } catch (e) {}
        /* 焦点回到按钮会触发 :focus-within 把浮层展开 —— 用户按 Esc 是想关掉一切，
           不是想再开一个浮层，所以顺手压一下，等鼠标移开再解除。 */
        const wrap = $('acct-switch');
        if (wrap) wrap.classList.add('is-suppress');
      }
    }
    function acctAddHint(msg, kind) {
      const h = $('acctadd-hint');
      if (!h) return;
      h.textContent = msg || '';
      h.className = 'acctadd-hint' + (kind ? ' is-' + kind : '');
    }
    async function submitAcctAdd() {
      const inp = $('acctadd-id');
      const nameEl = $('acctadd-name');
      const btn = $('acctadd-go');
      if (!inp) return;
      const raw = inp.value.trim();
      const name = (nameEl && nameEl.value.trim()) || '';
      if (!raw) { acctAddHint('请填写 SteamID64，或粘贴个人资料链接', 'warn'); inp.focus(); return; }
      /* 解析自定义链接 + 拉一次评分要 1–3 秒，只置灰看不出在动，得给个转动指示 */
      if (btn) { btn.disabled = true; btn.classList.add('is-busy'); btn.setAttribute('aria-busy', 'true'); }
      let looksVanity = false;
      try { const p = parsePlayerRefEx(raw); looksVanity = !!p && !p.id; } catch (e) {}
      acctAddHint(looksVanity ? '正在将自定义链接转换为 SteamID64…' : '正在拉取评分…');
      try {
        const id = await resolvePlayerRef(raw);
        if (!id) { acctAddHint('已取消，账号未加入列表', 'warn'); return; }
        acctAddHint('SteamID64 · ' + id, 'ok');
        await addAndOpen(id, name);
        closeAcctAdd();
        toast('已添加 · ' + (name || id), 'ok');
      } catch (e) {
        acctAddHint((e && e.message) || '无法识别此输入，请更换 ID 重试', 'warn');
      } finally {
        if (btn) { btn.disabled = false; btn.classList.remove('is-busy'); btn.removeAttribute('aria-busy'); }
      }
    }
    const addForm = $('acctadd-form');
    if (addForm) addForm.addEventListener('submit', (e) => { e.preventDefault(); submitAcctAdd(); });
    const addMask = $('acctadd-mask'), addX = $('acctadd-x');
    if (addMask) addMask.addEventListener('click', closeAcctAdd);
    if (addX) addX.addEventListener('click', closeAcctAdd);
    document.addEventListener('keydown', (e) => {
      const sheet = $('acctadd');
      if (e.key === 'Escape' && sheet && !sheet.hidden) {
        e.stopPropagation(); e.preventDefault(); closeAcctAdd();
      }
    }, true);
    /* 设置页刚插进 DOM，把上一轮已扫到的本地状态补画上去（同步可能比它更早完成） */
    paintLocalSettings();
    /* 还没探测过就探一次：显示「检测到的路径 + 使用这个文件夹」。
       注意这里只探测、不读盘 —— 读不读由用户点那一下决定。 */
    if (!state.localPick) probeLocal();
    else paintLocalPick();
    const useBtn = $('local-use');
    if (useBtn) useBtn.addEventListener('click', () => {
      if (localBackend() === 'web') { useWebDir(); return; }
      const P = state.localPick || {};
      if (P.dir) confirmLocalDir(P.dir);
    });
    const browseBtn = $('local-browse');
    if (browseBtn) browseBtn.addEventListener('click', browseLocalDir);
    /* 没有 File System Access 的浏览器（Firefox）：整目录一次性导入，不能记住 */
    const dirInput = $('local-dir-input');
    if (dirInput) dirInput.addEventListener('change', async (ev) => {
      const files = ev.target.files;
      if (!files || !files.length || !window.EVXLLocalWeb) return;
      const folder = (files[0].webkitRelativePath || '').split('/')[0] || 'stats';
      claimLocalOwnerForPick();
      if (!isOwnerAccount()) {
        toast('本地成绩归属于 ' + (acctName(localOwnerId()) || '其他账号') + '，先把当前账号标为 ★', 'warn');
        return;
      }
      state.localPick = { dir: folder, confirmed: true, web: true, total: 0 };
      paintLocalPick();
      startLocalProgress();
      try {
        const out = await window.EVXLLocalWeb.scanFiles(
          files,
          (done, total) => paintLocalProgress({ phase: 'parse', done, total })
        );
        out.dir = folder;
        await applyLocalPayload(out);
      } catch (e) {
        markLocalReadFailed('导入文件夹失败');
        toast('读取失败，换个浏览器或用桌面版试试', 'warn');
      } finally {
        stopLocalProgress(true);
      }
    });
    $('dbg-sync').addEventListener('click', () => sync({ manual: true }));
    $('local-on').addEventListener('change', (ev) => {
      const on = ev.target.checked;
      try { localStorage.setItem(LOCAL_KEY, on ? '0' : '1'); } catch (e) {}
      if (on) { loadLocalScores(true); toast('已重新读取本地成绩', 'ok'); }
      else {
        /* 关掉就当场退干净：停轮询、把本地分数退回在线值。
           原来写"刷新后完全生效"，结果关了半天页面还在跳本地分，等于没关。 */
        stopLocalWatch();
        clearLocalOverlay();
        state.localScenes = [];
        state.localRuns = [];
        state.local = { ok: false, reason: '已手动关闭本地读取' };
        paintLocalSettings();
        paintRecLight();
        emitLiveLocal();
        toast('本地成绩读取已关闭 · 分数已退回在线值', 'ok');
      }
    });
    $('dbg-export').addEventListener('click', exportJson);
    $('dbg-export-csv').addEventListener('click', exportCsv);
    $('dbg-share').addEventListener('click', exportShare);
    const spBtn = $('dbg-share-portrait');
    if (spBtn) spBtn.addEventListener('click', exportSharePortrait);
    const scBtn = $('dbg-share-compare');
    if (scBtn) scBtn.addEventListener('click', exportCompareShare);
    const methodBtn = $('dbg-method');
    if (methodBtn) methodBtn.addEventListener('click', () => {
      switchTab('method');
      renderMethod();
    });
    $('dbg-clear-cache').addEventListener('click', () => {
      if (!armDanger($('dbg-clear-cache'), '清空缓存')) return;
      try { localStorage.removeItem(CACHE_KEY); } catch (e) {}
      toast('缓存已清空');
    });
    $('dbg-clear-history').addEventListener('click', async () => {
      if (!armDanger($('dbg-clear-history'), '清除本地快照')) return;
      state.history = [];
      try { localStorage.removeItem(HIST_KEY); } catch (e) {}
      if (state.api.mode === 'proxy') { try { await fetch(historyUrl(), { method: 'DELETE' }); } catch (e) {} }
      renderHistory(); toast('本地快照已清除');
    });

    // 密度分段控件：点一下写回隐藏的 select 再派 change，老的分支逻辑不用动
    const seg = $('dbg-seg');
    if (seg) seg.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-density]');
      if (!b) return;
      const sel = $('dbg-density');
      if (!sel || sel.value === b.dataset.density) return;
      sel.value = b.dataset.density;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    });
    // 场景名手势：同理，走隐藏 select 的 change
    const prSeg = $('dbg-press-seg');
    if (prSeg) prSeg.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-press]');
      if (!b) return;
      const sel = $('dbg-press');
      if (!sel || sel.value === b.dataset.press) return;
      sel.value = b.dataset.press;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    });

    // 背景动效：默认开，关掉只留静态顶光；不经过隐藏 select。
    const ambSeg = $('dbg-ambient-seg');
    if (ambSeg) ambSeg.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-ambient]');
      if (!b) return;
      const on = b.dataset.ambient !== 'off';
      if ((state.cfg.fx.ambient !== false) === on) return;
      state.cfg.fx.ambient = on;
      saveCfg();
      applyFx();
      syncDebugPanel();
      savedPing();
    });

    // 启动首页：立即移到侧栏第 1 位（其余页签保持当前相对顺序，不在会话中途按频率重洗）
    const startSeg = $('dbg-startup-seg');
    if (startSeg) startSeg.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-startup-tab]');
      if (!b) return;
      const v = validStartupTab(b.dataset.startupTab);
      if (state.cfg.startupTab === v) return;
      state.cfg.startupTab = v;
      saveCfg();
      applyStartupNav({ freezeRest: true });
      syncDebugPanel();
      savedPing();
    });
    // 训练页冷启动默认子视图
    const tvSeg = $('dbg-train-view-seg');
    if (tvSeg) tvSeg.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-train-view]');
      if (!b) return;
      const v = b.dataset.trainView === 'last' ? 'last' : validTrainView(b.dataset.trainView);
      if (state.cfg.trainDefaultView === v) return;
      state.cfg.trainDefaultView = v;
      saveCfg();
      saveUi();
      syncDebugPanel();
      savedPing();
    });
    // 频率自动排序：开启时下次冷启动才重排其余页签；关闭时立即恢复推荐顺序
    const naSeg = $('dbg-nav-auto-seg');
    if (naSeg) naSeg.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-nav-auto]');
      if (!b) return;
      const on = b.dataset.navAuto === 'on';
      if (!!state.cfg.navAutoSort === on) return;
      state.cfg.navAutoSort = on;
      saveCfg();
      applyStartupNav(on ? { freezeRest: true } : { resetRest: true });
      syncDebugPanel();
      savedPing();
    });

    // 恢复默认导航顺序、频率计数与训练默认视图
    const navReset = $('dbg-nav-reset');
    if (navReset) navReset.addEventListener('click', () => {
      state.cfg.startupTab = 'overview';
      state.cfg.trainDefaultView = 'track';
      state.cfg.navAutoSort = false;
      state.cfg.pinnedTabs = [];
      saveNavClicks({});
      state.ui.train.view = 'track';
      saveUi();
      applyStartupNav({ resetRest: true });
      saveCfg();
      syncTabInd();
      syncDebugPanel();
      toast('已恢复默认导航与训练视图');
    });


    /* 设置页里的键盘：Esc 回上一页。
       原来还有一层「Tab 锁在面板内」—— 那是 dialog 才需要的东西，
       现在是普通页签，锁住反而出不去，一并去掉。 */
    document.addEventListener('keydown', (e) => {
      if (state.tab !== 'settings') return;
      const shotOpen = $('shot') && !$('shot').hidden;
      const helpOpen = $('idhelp') && !$('idhelp').hidden;
      if (shotOpen || helpOpen) return;              // 让弹层自己先吃这一下
      if (e.key !== 'Escape') return;
      e.stopPropagation(); e.preventDefault();
      closeSettings();
    }, true);
  }

  /* 破坏性按钮点两次才生效：第一次变成「再点一次」，3 秒没跟上就复原 */
  function armDanger(btn, label) {
    if (!btn) return true;
    if (btn.dataset.armed === '1') {
      delete btn.dataset.armed;
      clearTimeout(+btn.dataset.timer || 0);
      btn.classList.remove('is-armed');
      btn.textContent = label;
      return true;
    }
    if (btn.dataset.timer) clearTimeout(+btn.dataset.timer);
    btn.dataset.armed = '1';
    btn.classList.add('is-armed');
    btn.textContent = '再次点击确认';
    btn.dataset.timer = String(setTimeout(() => {
      delete btn.dataset.armed; delete btn.dataset.timer;
      btn.classList.remove('is-armed');
      btn.textContent = label;
    }, 3000));
    return false;
  }

  async function recordNow() {
    if (!state.player) { toast('暂无数据，请先点击同步', 'err'); return; }
    if (Object.keys(goalsForPlayer()).length && !state.benchTree) { try { await loadBench(false); } catch (e) {} }
    const snap = buildSnapshot();
    /* 同日只覆盖最后一条，不再 force 追加：旧版这里会硬塞重复点，把一天凑成多个点 */
    await pushHistory(snap);
    renderHistory();
    toast('已记录快照 · ' + C.fmtDate(snap.t, true), 'ok');
  }

  /* ---------------------------------------------------------- 分享图 */
  function shareData() {
    const p = state.player;
    if (!p) return null;
    const meta = state.meta;
    const cards = C.ratingCards(p, meta).map((c) => {
      let prog = 1;
      const ms = c.milestone;
      if (ms && c.rank > 0) {
        const anchors = (meta && meta.ratingAtRank && meta.ratingAtRank[c.id]) || {};
        const tiers = [1, 10, 100, 1000, 10000, 100000].filter((r) => anchors[r] != null);
        const worse = tiers.find((r) => r > c.rank);
        const lr = (r) => Math.log10(Math.max(1, r));
        prog = worse ? Math.max(0.05, Math.min(1, ((lr(worse) - lr(c.rank)) / (lr(worse) - lr(ms.rank))))) : 1;
      }
      return { label: c.label, cn: c.cn, value: c.value, rank: c.rank, population: c.population, topPercent: c.topPercent, progress: prog };
    });
    const areas = S.areas(p);
    const best = S.strongestArea(areas), worst = S.weakestArea(areas);
    const summary = best && worst
      ? `最强 ${best.cn || best.short}（Top ${C.fmtPct(best.topPercent)}）· 最弱 ${worst.cn || worst.short}（Top ${C.fmtPct(worst.topPercent)}）· ${C.fmtInt(p.scenarios)} 个场景`
      : '';
    return {
      player: p,
      cards,
      radarAxes: trainAxes(areas),
      accent: state.cfg.accent || 'ice',
      summary,
      stamp: '生成于 ' + C.fmtDate(new Date().toISOString(), true)
    };
  }

  function shareCanvas() {
    const d = shareData();
    return d ? SHARE.render(d) : null;
  }

  /** 竖版卡：横版的全部信息 + 今日训练清单，给小红书 / 视频号封面用 */
  function sharePortraitCanvas() {
    const d = shareData();
    if (!d) return null;
    const plan = C.dailyPlan(
      (state.results.rows || []).map((r) => ({
        name: r.name,
        score: r.score != null ? r.score : r.checkedScore,
        topPercent: r.topPercent,
        skills: r.skills
      })),
      S.areas(state.player),
      C.scenarioTrend(state.history)
    );
    return SHARE.renderPortrait(Object.assign({}, d, { plan: plan.items, site: 'kiryugit.github.io/aim-stats' }));
  }

  /* 预览层：分享图 / 竖版卡 / JSON / CSV 共用。
     点按钮不再直接把文件塞进下载文件夹，先给一份能看的，想存再存。 */
  const shot = { url: '', name: '', kind: 'img' };

  function openShot() {
    const s = $('shot');
    if (!s) return;
    s.hidden = false;
    const x = $('shot-x');
    if (x) { try { x.focus(); } catch (e) {} }
  }

  /* kind: 'img' | 'code' | 'table' —— 三种预览体互斥显示 */
  function showShotBody(kind) {
    shot.kind = kind;
    $('shot-stage').hidden = kind !== 'img';
    $('shot-code').hidden = kind !== 'code';
    $('shot-table').hidden = kind !== 'table';
  }

  function closeShot() {
    const s = $('shot');
    if (!s || s.hidden) return;
    s.hidden = true;
    const img = $('shot-img');
    if (img) img.removeAttribute('src');       // 别让已撤销的 blob 留在 DOM 里
    const code = $('shot-code');
    if (code) code.textContent = '';
    const tbl = $('shot-table');
    if (tbl) tbl.innerHTML = '';
    if (shot.url) { try { URL.revokeObjectURL(shot.url); } catch (e) {} shot.url = ''; }
  }

  async function showShot(canvas, name, label) {
    const out = await SHARE.toUrl(canvas);
    if (!out) { toast('生成失败，浏览器没给出图片', 'err'); return; }
    closeShot();                                // 先清掉上一张的 blob
    shot.url = out.url;
    shot.name = name;
    showShotBody('img');
    $('shot-img').src = shot.url;
    $('shot-kicker').textContent = '预览 · 原图';
    $('shot-title').textContent = label + '预览';
    $('shot-meta').textContent = `${label} · ${canvas.width}×${canvas.height} · ${name}`;
    $('shot-foot').innerHTML = '想要自己选位置：在图片上右键 →「图片另存为」。<b>在新标签打开</b> 拿到的是原图，地址栏里那条 blob 链接关掉页面就失效。';
    openShot();
  }

  /* 文本类预览：JSON 走等宽原文（只渲染前 200 行，剩下的靠新标签 / 保存），
     CSV 额外摊成一张只读表 —— 一列列对齐才看得出哪行不对。 */
  function csvCells(line) {
    const out = [];
    let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) {
        if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; }
        else cur += ch;
      } else if (ch === '"') q = true;
      else if (ch === ',') { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  }

  function showTextShot(text, name, label, mime, asTable) {
    closeShot();
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });  // 纯文本 → 新标签直接显示
    shot.url = URL.createObjectURL(blob);
    shot.name = name;
    shot.kind = asTable ? 'table' : 'code';
    const bytes = blob.size;
    const size = bytes > 1024 * 1024 ? (bytes / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB';

    if (asTable) {
      const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.length);
      const head = csvCells(lines[0] || '');
      const MAX = 40;
      const body = lines.slice(1, 1 + MAX).map((l) => csvCells(l));
      const th = head.map((h) => `<th>${esc(h)}</th>`).join('');
      const tr = body.map((cells) => '<tr>' + head.map((h, i) => {
        const v = cells[i] == null ? '' : cells[i];
        const num = /^-?\d+(\.\d+)?$/.test(v);
        return `<td${num ? ' class="is-num"' : ''}>${esc(v)}</td>`;
      }).join('') + '</tr>').join('');
      $('shot-table').innerHTML = `<table><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table>`;
      showShotBody('table');
      $('shot-meta').textContent = `${label} · ${lines.length - 1} 行 × ${head.length} 列 · ${size} · 表里只显示前 ${Math.min(MAX, lines.length - 1)} 行`;
      $('shot-foot').innerHTML = '表格只读，方便先扫一眼列对不对。<b>在新标签打开</b> 看完整原文，或直接保存成 CSV 用表格软件打开。';
    } else {
      const all = text.split(/\r?\n/);
      const MAXL = 200;
      const shown = all.slice(0, MAXL).join('\n');
      $('shot-code').textContent = all.length > MAXL ? shown + `\n\n… 后面还有 ${all.length - MAXL} 行，完整内容看「在新标签打开」或保存` : shown;
      showShotBody('code');
      $('shot-meta').textContent = `${label} · ${all.length} 行 · ${size}${all.length > MAXL ? ` · 只显示前 ${MAXL} 行` : ''} · ${name}`;
      $('shot-foot').innerHTML = '这里只是预览。<b>在新标签打开</b> 看全文（浏览器里可直接 Ctrl+F），或点保存拿到完整文件。';
    }
    $('shot-kicker').textContent = '预览 · 原文';
    $('shot-title').textContent = label + '预览';
    openShot();
  }

  function bindShot() {
    const s = $('shot');
    if (!s) return;
    const mask = $('shot-mask'), x = $('shot-x');
    if (mask) mask.addEventListener('click', closeShot);
    if (x) x.addEventListener('click', closeShot);
    $('shot-open').addEventListener('click', () => {
      if (!shot.url) return;
      const w = window.open(shot.url, '_blank', 'noopener');
      if (!w) toast('浏览器拦截了新窗口，请允许弹窗', 'err');
    });
    $('shot-save').addEventListener('click', () => {
      if (!shot.url) return;
      const a = document.createElement('a');
      a.href = shot.url;
      a.download = shot.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      toast('已存到下载文件夹：' + shot.name, 'ok');
    });
    // 捕获阶段先关弹层，别让 Esc 顺手关掉别的
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !s.hidden) { e.stopPropagation(); e.preventDefault(); closeShot(); }
    }, true);
  }

  async function exportShare() {
    // 等字体就绪再绘制：Canvas 用的是系统字体，但页面若加载了 web font，
    // 没就绪就画会用回退字体，文字宽度算错导致重叠 / 溢出
    try { if (document.fonts && document.fonts.ready) await document.fonts.ready; } catch (e) {}
    const canvas = shareCanvas();
    if (!canvas) { toast('暂无数据，请先点击同步', 'err'); return; }
    await showShot(canvas, SHARE.fileName(state.player), '分享图');
  }

  async function exportSharePortrait() {
    try { if (document.fonts && document.fonts.ready) await document.fonts.ready; } catch (e) {}
    const canvas = sharePortraitCanvas();
    if (!canvas) { toast('暂无数据，请先点击同步', 'err'); return; }
    await showShot(canvas, SHARE.fileName(state.player).replace('.png', '-竖版.png'), '竖版卡');
  }

  /* 维度对比分享图：当前账号 vs 已选对比玩家的 EVXL 七项能力 Top%（与 Benchmark 逐场景对比独立）。
     对方资料未就绪时先尝试按现有 compare 状态读取；仍失败就明确提示，不画半张假图。 */
  async function exportCompareShare() {
    try { if (document.fonts && document.fonts.ready) await document.fonts.ready; } catch (e) {}
    const c = state.compare;
    if (!c || !c.player || !c.player.playerId) {
      toast('还没有对比玩家。先去「训练 → 玩家对比」选一名对手', 'err');
      return;
    }
    let prof = c.profile;
    if (!prof || !Array.isArray(prof.kinds) || !prof.kinds.length) {
      if (c.profileLoading) { toast('对方的七项能力还在读取，稍等再点', 'err'); return; }
      try { await loadCompareProfile(false); } catch (e) {}
      prof = c.profile;
    }
    if (!prof || !Array.isArray(prof.kinds) || !prof.kinds.length) {
      toast(c.profileError || '对方的 EVXL 七项能力还没读到，先在玩家对比页刷新', 'err');
      return;
    }
    const myKinds = (state.player && Array.isArray(state.player.kinds)) ? state.player.kinds : [];
    if (!myKinds.length) { toast('当前账号的 EVXL 七项能力还没同步，稍后再试', 'err'); return; }
    const B = window.EVXL_BENCH;
    if (!B || typeof B.compareDimensions !== 'function') { toast('七维对比模块未就绪', 'err'); return; }
    const radar = B.compareDimensions(myKinds, prof.kinds);
    if (!radar || !Array.isArray(radar.axes) || !radar.axes.some((a) => (a.mine && a.mine.played) || (a.other && a.other.played))) {
      toast('没有可用的七维能力数据', 'err');
      return;
    }
    const meName = (state.player && state.player.name) || '我';
    const otherName = (c.player && c.player.name) || prof.name || ('玩家 ' + String(c.player.playerId).slice(-6));
    const canvas = SHARE.renderCompare({
      me: { name: meName },
      other: { name: otherName },
      axes: radar.axes,
      summary: radar.summary,
      stamp: '生成于 ' + C.fmtDate(new Date().toISOString(), true)
    });
    if (!canvas) { toast('维度对比图生成失败', 'err'); return; }
    await showShot(canvas, SHARE.fileNameCompare(meName, otherName), '维度对比图');
  }

  /* 头像缩写：优先取名字首两个字母，中文取首字，都没有就用 ID 末两位 */
  function acctInitials(nm, id) {
    const s = String(nm || '').trim();
    const latin = s.replace(/[^A-Za-z0-9]/g, '');
    if (latin) return latin.slice(0, 2).toUpperCase();
    if (s) return s.slice(0, 1);
    return String(id || '').slice(-2);
  }

  /* ---------------------------------------------------------- Steam 头像
     渠道：<代理>/avatar/<17 位 ID>（Worker 或本地服务去 Steam 抓 XML，再把图整条转回来）。
     拿不到（没代理、被墙、号被删）就什么都不做，保留字母缩写那一格 —— 绝不出现破图。
     成功过的地址按账号缓存，重渲染时不会重复打接口。 */
  const avatarCache = new Map();
  /* 失败过的账号记下来，避免每次重渲染都对同一个拿不到的地址再打一次 */
  const avatarFailed = new Set();

  /* 已存账号里查这个 ID 的自定义链接，供各处头像复用 */
  function acctVanity(id) {
    const a = (state.accounts || []).find((x) => String(x.playerId) === String(id));
    return (a && a.vanity) || '';
  }

  /* 头像的 base 必须是「绝对地址」：桌面端注入脚本只改写 fetch，<img> 会老老实实按页面源
     去请求 tauri.localhost/api/... 然后 404。所以这里直接指向本地反代端口。 */
  /* 头像能不能取到，先看渠道是否还活着。
     现状（2026-12）：公网 Worker 已下线，访问 /avatar/* 一定 400；
     网页端的 <img> 又压不住浏览器那条红色资源错误，于是每打开一次首页
     就往控制台扔两条 Error，而头像本来就只是装饰（失败即退化成字母缩写）。
     所以只在桌面端本地反代可用时才请求；哪天 Worker 恢复了，把这里放开即可。 */
  /* 网页端的头像出口：公网 Worker 的 /avatar/<17 位 ID>。
     由 Worker 出境去 Steam 抓 XML、再把图片字节整条转回来，浏览器全程只连这一个域，
     所以用户开不开 UU 结果一样。实测带 Access-Control-Allow-Origin: * 与 24h 缓存。
     注意它只吃 17 位 ID（传 vanity 会 400），所以宁可少一次 vanity 尝试，直接给 ID。 */
  function avatarChannel() {
    const d = window.__EVXL_DESKTOP__;
    if (d && d.direct) return null; /* null = 桌面端，走本地反代 */
    const b = String((state.cfg && state.cfg.proxyUrl) || PUBLIC_PROXY || '').replace(/\/+$/, '');
    return b;
  }

  function avatarBase() {
    const d = window.__EVXL_DESKTOP__;
    if (d && d.direct && d.port) return 'http://127.0.0.1:' + d.port + '/api';
    const b = (state.api && state.api.base) || PUBLIC_PROXY || '';
    return String(b).replace(/\/+$/, '');
  }

  /* 桌面端一步到位：本地反代自己去 Steam 抓 XML，再把图整条转回来。
     网页端不走这里（返回空串），交给下面的 avatarFor 走 Worker。 */
  function avatarSrc(id, vanity) {
    if (avatarChannel() !== null) return '';
    const base = avatarBase();
    if (!base) return '';
    const v = String(vanity || '').trim();
    if (v && /^[A-Za-z0-9_.-]{1,64}$/.test(v)) {
      return base + '/avatar/' + encodeURIComponent(v);
    }
    if (!/^\d{17}$/.test(String(id || ''))) return '';
    return base + '/avatar/' + id;
  }

  /* 两端统一出口：永远返回 Promise<图片地址>，拿不到就是空串。
     网页端只发一次请求；失败由 img.onerror 兜住，退化成字母缩写，绝不出现破图。 */
  function avatarFor(id, vanity) {
    const direct = avatarSrc(id, vanity);
    if (direct) return Promise.resolve(direct);
    const ch = avatarChannel();
    if (!ch || !/^\d{17}$/.test(String(id || ''))) return Promise.resolve('');
    return Promise.resolve(ch + '/avatar/' + id);
  }

  /* 头像块必须自己兜住样式：宽度、定位、裁切全写成内联，
     不赌样式表里那条 .am-row .ava img 一定命中。命不中时图会掉进
     grid 的第二行、和字母缩写上下并排 —— 就是「KI 上面一半、头像下面一半」那种破相。
     overflow 用 visible：圆形裁切已交给 img 自己的 border-radius:50%（见 style.css 第 7 轮块），
     容器若继续 hidden，右下角那个「当前账号」状态点会被裁掉一半。 */
  function styleAvaBox(box) {
    const cs = getComputedStyle(box);
    if (cs.position === 'static') box.style.position = 'relative';
    box.style.overflow = 'visible';
    box.style.display = 'flex';
    box.style.alignItems = 'center';
    box.style.justifyContent = 'center';
  }
  function styleAvaImg(img) {
    img.style.position = 'absolute';
    img.style.left = '0';
    img.style.top = '0';
    img.style.width = '100%';
    img.style.height = '100%';
    img.style.objectFit = 'cover';
    img.style.borderRadius = 'inherit';
    img.style.zIndex = '1';
  }
  /* 图盖上去以后字母底衬必须让位，否则字会从图里透出来 */
  function setAvaIni(box, on) {
    const ini = box.querySelector('span');
    if (ini) ini.style.opacity = on ? '0' : '1';
  }

  /* 把一张头像真正挂上去：load 成功才显形；1×1 占位图也算失败（后端拿不到时回的就是它）。
     用 onload/onerror 赋值而不是 addEventListener，重设 src 时自动顶掉旧回调，不会叠监听。 */
  function applyAvaSrc(box, img, key, src) {
    img.dataset.done = key;
    img.onload = () => {
      if (img.naturalWidth <= 1) { failAva(box, img, key); return; }
      img.style.display = 'block';
      box.classList.add('has-img');
      setAvaIni(box, true);
      avatarCache.set(key, src);
    };
    img.onerror = () => failAva(box, img, key);
    img.src = src;
  }

  function failAva(box, img, key) {
    avatarFailed.add(key);
    img.onload = null;
    img.onerror = null;
    img.remove();
    box.classList.remove('has-img');
    setAvaIni(box, false);
  }

  function hydrateAvatars() {
    document.querySelectorAll('[data-ava]').forEach((box) => {
      const id = box.getAttribute('data-ava');
      const vanity = box.getAttribute('data-vanity') || '';
      if (!id) return;
      /* 缓存键带上 vanity：先按 ID 失败过、后来补上自定义链接的人，还能再试一次 */
      const key = id + '|' + vanity;
      if (avatarFailed.has(key)) return;
      styleAvaBox(box);
      let img = box.querySelector('img');
      /* 上一轮加载失败时 img 已被移除，换了账号（或网络恢复）要能重新长回来 */
      if (!img) {
        img = document.createElement('img');
        img.alt = '';
        img.style.display = 'none';
        box.appendChild(img);
      }
      styleAvaImg(img);
      if (img.dataset.done === key) return;
      const cached = avatarCache.get(key);
      if (cached) { applyAvaSrc(box, img, key, cached); return; }
      /* 网页端要多走一次 fetch 才拿到地址，同一账号别让重渲染打出并发请求 */
      if (img.dataset.pending === key) return;
      img.dataset.pending = key;
      avatarFor(id, vanity).then((src) => {
        if (img.dataset.pending === key) img.dataset.pending = '';
        if (!src) { avatarFailed.add(key); return; }
        if (img.dataset.done === key) return;
        applyAvaSrc(box, img, key, src);
      });
    });
  }

  /** 顶栏那个浮层：一列账号 + 添加账号。切号、看当前是谁，都不用再开设置面板 */
  function renderAccountMenu() {
    const box = $('acct-menu');
    if (!box) return;
    const cur = state.cfg.playerId;
    const snapAccs = snapshotAccounts();
    const list = state.accounts || [];
    const rows = list.map((a) => {
      const id = String(a.playerId);
      const on = id === cur;
      const isOwn = id === String(localOwnerId());
      const snapAcc = snapAccs.find((x) => String(x.playerId) === id);
      const nm = a.name || (on && state.player ? state.player.name : '') || (snapAcc && snapAcc.name) || '未命名';
      return `<button class="am-row${on ? ' is-on' : ''}" type="button" role="menuitem" data-act="acct-use" data-id="${esc(id)}"${on ? ' aria-current="true"' : ''}>
        <span class="ava" data-ava="${esc(id)}" data-vanity="${esc(a.vanity || '')}"><span>${esc(acctInitials(nm, id))}</span><img alt="" hidden></span>
        <span class="am-tx"><b>${esc(nm)}</b><i data-act="acct-copy" data-id="${esc(id)}" title="点击复制 SteamID64">${esc(id)}</i></span>
        ${isOwn ? '<em class="am-own" title="本机 stats 归属这个号">本人</em>' : ''}
        ${on ? '<em class="am-cur">当前</em>' : '<span class="am-go" aria-hidden="true">切换</span>'}
      </button>`;
    }).join('');
    const curAcc = list.find((a) => String(a.playerId) === String(cur));
    const curName = (curAcc && curAcc.name) || (state.player && state.player.name) || '';
    box.innerHTML = `
      <div class="am-head"><span>切换账号</span><em>${list.length} 个</em></div>
      <div class="am-list">${rows}</div>
      <button class="am-add" type="button" role="menuitem" data-act="open-acct-add">
        <span class="am-plus" aria-hidden="true">＋</span><span>添加账号</span><em>SteamID64 / 资料链接</em>
      </button>`;
    /* 顶栏那颗小头像跟着当前账号走，切完号不用开面板就知道自己是谁 */
    const swAva = $('sw-ava');
    if (swAva) {
      swAva.dataset.ava = cur ? String(cur) : '';
      swAva.dataset.vanity = (curAcc && curAcc.vanity) || '';
      const ini = swAva.firstElementChild;
      if (ini) ini.textContent = acctInitials(curName, cur);
      const img = swAva.querySelector('img');
      if (img) { img.style.display = 'none'; img.dataset.done = ''; swAva.classList.remove('has-img'); setAvaIni(swAva, false); }
    }
    hydrateAvatars();
  }

  function renderAccountsPanel() {
    const host = $('dbg-accounts');
    if (!host) return;
    const snapIds = new Set(snapshotAccounts().map((a) => String(a.playerId)));
    const canLive = state.api.mode === 'direct' || state.api.mode === 'proxy';
    const num = $('dbg-acct-num');
    if (num) num.textContent = state.accounts.length > 1 ? state.accounts.length + ' 个' : '';
    const navN = $('set-nav-n');
    if (navN) navN.textContent = state.accounts.length ? String(state.accounts.length) : '';
    if (!state.accounts.length) {
      host.innerHTML = '<div class="acct-empty">暂无账号。点击下方「添加账号」，填写 SteamID64，或直接粘贴昵称 / 资料链接。</div>';
      return;
    }
    host.innerHTML = state.accounts.map((a) => {
      const on = a.playerId === state.cfg.playerId;
      // 名字优先级：用户备注 > 当前已加载的玩家名 > 快照里的名字 > 未命名
      const snapAcc = snapshotAccounts().find((x) => String(x.playerId) === String(a.playerId));
      const nm = a.name || (on && state.player ? state.player.name : '') || (snapAcc && snapAcc.name) || '未命名';
      const inSnap = snapIds.has(String(a.playerId));
      // 这个账号现在能不能读到数据：实时通道可用 → 都能读；否则只有快照里的账号能读
      const ok = canLive || inSnap;
      const id = String(a.playerId);
      const tail = ok ? '' : ' title="快照中暂无此账号，切换后为空"';
      /* ★ = 本机 stats 归属这个号。只有一个账号时自动算本人，不额外占一列。
         多账号必须显式标，否则不读盘 —— 宁愿不跳数，也别把本机成绩算到别人头上。 */
      const isOwn = String(id) === String(localOwnerId());
      const multi = state.accounts.length > 1;
      const ownBtn = multi
        ? `<button class="own${isOwn ? ' is-on' : ''}" data-act="acct-owner" data-id="${esc(id)}" title="${isOwn ? '这就是我 · 本地成绩对齐这个号' : '标记为我的账号（本地成绩只对齐这个号）'}" aria-label="把 ${esc(nm)} 标记为我的账号">★</button>`
        : '';
      return `<div class="acct${on ? ' is-on' : ''}${isOwn && multi ? ' is-owner' : ''}${ok ? '' : ' is-dim'}${state.accounts.length === 1 ? ' is-solo' : ''}" data-act="acct-use" data-id="${esc(id)}" role="button" tabindex="${on ? -1 : 0}"${on ? '' : ' title="点一下切到这个账号"'}${tail}>
        <span class="ava" data-ava="${esc(id)}" data-vanity="${esc(a.vanity || '')}"><span>${esc(acctInitials(nm, id))}</span><img alt="" hidden></span>
        <div class="info">
          <b>${esc(nm)}</b>
          <span class="sid" data-act="acct-copy" data-id="${esc(id)}" title="点击复制 SteamID64">${esc(id)}</span>
        </div>
        ${ownBtn}
        ${on ? '<span class="st">当前</span>' : '<span class="st is-switch">切换</span>'}
        <button class="del" data-act="acct-del" data-id="${esc(id)}" title="从列表移除" aria-label="移除 ${esc(nm)}">✕</button>
      </div>`;
    }).join('');
    hydrateAvatars();
  }

  /* 面板底部的「已保存」：改完选项亮 1.4 秒，不用全局 toast 打断视线 */
  var savedTimer = 0;
  function savedPing() {
    const el = $('dbg-saved');
    if (!el) return;
    el.classList.add('is-on');
    clearTimeout(savedTimer);
    savedTimer = setTimeout(() => el.classList.remove('is-on'), 1400);
  }

  function syncDebugPanel() {
    const px = $('dbg-proxy'); if (px && document.activeElement !== px) px.value = state.cfg.proxyUrl || '';
    const gm = $('dbg-game'); if (gm) gm.value = state.cfg.game;
    const dn = $('dbg-density'); if (dn) dn.value = state.cfg.density === 'standard' ? 'standard' : 'compact';
    const seg = $('dbg-seg');
    if (seg) {
      const cur = state.cfg.density === 'standard' ? 'standard' : 'compact';
      seg.querySelectorAll('button[data-density]').forEach((b) => b.classList.toggle('is-on', b.dataset.density === cur));
    }
    const ambSeg = $('dbg-ambient-seg');
    if (ambSeg) {
      const cur = state.cfg.fx && state.cfg.fx.ambient === false ? 'off' : 'on';
      ambSeg.querySelectorAll('button[data-ambient]').forEach((b) => b.classList.toggle('is-on', b.dataset.ambient === cur));
    }
    const prSel = $('dbg-press');
    const prCur = (state.cfg.press === 'press' || state.cfg.press === 'menu') ? state.cfg.press : 'both';
    if (prSel) prSel.value = prCur;
    const prSeg = $('dbg-press-seg');
    if (prSeg) prSeg.querySelectorAll('button[data-press]').forEach((b) => b.classList.toggle('is-on', b.dataset.press === prCur));
    const stCur = validStartupTab(state.cfg.startupTab);
    const stSeg = $('dbg-startup-seg');
    if (stSeg) stSeg.querySelectorAll('button[data-startup-tab]').forEach((b) => {
      const on = b.dataset.startupTab === stCur;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const tvCur = state.cfg.trainDefaultView === 'last' ? 'last' : validTrainView(state.cfg.trainDefaultView);
    const tvSeg = $('dbg-train-view-seg');
    if (tvSeg) tvSeg.querySelectorAll('button[data-train-view]').forEach((b) => {
      const on = b.dataset.trainView === tvCur;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const naOn = !!state.cfg.navAutoSort;
    const naSeg = $('dbg-nav-auto-seg');
    if (naSeg) naSeg.querySelectorAll('button[data-nav-auto]').forEach((b) => {
      const on = (b.dataset.navAuto === 'on') === naOn;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const note = $('dbg-api-note'); if (note) note.textContent = '当前：' + (state.api.note || '未连接');

    /* 主色切换已移除：主题锁死单色霓虹，cfg.accent 只作为旧存储兼容字段保留 */
    /* 有 ✕ 正处在「删除？」的待确认状态时别重画账号列表：
       下面两个 render 会重建 DOM，把 armed 状态冲掉，用户第二次点击就落空了 */
    const arming = document.querySelector('#dbg-accounts .del.is-armed');
    if (!arming) renderAccountsPanel();
    renderAccountMenu();

    /* B2 右栏摘要：当前账号 / 同步 / 数据源，一处看全 */
    const sumName = $('sum-name');
    if (sumName) {
      const cur = (state.accounts || []).find((a) => String(a.playerId) === String(state.cfg.playerId));
      const nm = (cur && cur.name) || '';
      sumName.textContent = nm || '未登录';
      const sumId = $('sum-id');
      if (sumId) sumId.textContent = state.cfg.playerId ? String(state.cfg.playerId) : '—';
      const sumAva = $('sum-ava');
      if (sumAva) sumAva.textContent = nm ? nm.slice(0, 2).toUpperCase() : '—';
      const t = (state.meta && state.meta.collectedAt) || (state.player && state.player.collectedAt);
      const sumSync = $('sum-sync');
      if (sumSync) sumSync.textContent = t ? '已同步 · ' + String(t).slice(0, 16).replace('T', ' ') : '尚未同步';
      const sumSrc = $('sum-src');
      /* 摘要卡只有 250px 宽：把「（无 CORS 限制）」用不换行空格连成一块，
         避免排成「（无 / CORS 限制）」这种半截括号的孤行。 */
      if (sumSrc) sumSrc.textContent = '数据源：' + (state.api.note || '未连接').replace(/（无 CORS 限制）/, '（无\u00A0CORS\u00A0限制）');
    }

    // 数字用键值对摊开，别再塞成一句长句
    const p = state.player;
    const kv = (id, v) => { const el = $(id); if (el) el.textContent = v; };
    if (p) {
      const at = (state.meta && state.meta.collectedAt) || p.collectedAt;
      /* 原来 slice(5) 砍掉年份，缩成「12.05 00:33」，与底栏、趋势页的「2026.12.10 16:39」不同源。
         跨年时一串月日根本分不清是哪一年，设置页这一列有足够宽度，保留年份。 */
      kv('kv-at', at ? C.fmtDate(at, true) : '—');
      kv('kv-data', state.stale ? '本地缓存' : '最新');
      kv('kv-rows', (state.results ? state.results.rows.length : 0) + ' 条');
      kv('kv-scen', (state.scenarios ? state.scenarios.length : 0) + ' 个');
      kv('kv-hist', state.history.length + ' 条');
      kv('kv-goals', Object.keys(goalsForPlayer()).length + ' 个');
    } else {
      ['kv-at', 'kv-data', 'kv-rows', 'kv-scen', 'kv-hist', 'kv-goals'].forEach((id) => kv(id, '—'));
    }
    const dn2 = $('dbg-note');
    if (dn2) {
      dn2.hidden = !state.stale;
      dn2.textContent = state.stale ? '显示的是本地缓存，实时通道可能连不上。' : '';
    }
  }

  function download(name, text, mime) {
    const blob = new Blob([text], { type: mime || 'application/json;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function exportJson() {
    if (!state.player) { toast('无可导出的数据', 'err'); return; }
    const text = JSON.stringify({
      exportedAt: new Date().toISOString(),
      source: `https://beta.evxl.app/u/${state.player.name || ''}`,
      player: state.playerRaw, meta: state.metaRaw, results: state.resultsRaw, history: state.history, goals: goalsForPlayer()
    }, null, 2);
    const dNow = new Date();
    const ymdLocal = dNow.getFullYear() + '-' + String(dNow.getMonth() + 1).padStart(2, '0') + '-' + String(dNow.getDate()).padStart(2, '0');
    const name = `evxl-${state.player.name || 'player'}-${ymdLocal}.json`;
    showTextShot(text, name, 'JSON', 'application/json', false);
  }

  function exportCsv() {
    if (!state.results) { toast('无可导出的成绩', 'err'); return; }
    const head = ['scenario', 'leaderboardId', 'name', 'position', 'players', 'topPercent', 'careerPoints', 'skillWeight', 'skillPoints', 'score', 'skills', 'actions'];
    const lines = [head.join(',')];
    for (const r of state.results.rows) {
      lines.push([
        r.scenario, r.leaderboardId, `"${String(r.name).replace(/"/g, '""')}"`, r.position, r.players,
        r.topPercent == null ? '' : r.topPercent.toFixed(4), r.careerPoints, r.skillWeight, r.skillPoints,
        r.score == null ? '' : r.score, `"${r.skills.join('|')}"`, `"${r.actions.join('|')}"`
      ].join(','));
    }
    // 开头的 \uFEFF 是给 Excel 认 UTF-8 用的，预览表格时会先剥掉
    const text = '\uFEFF' + lines.join('\n');
    const dNow = new Date();
    const ymdLocal = dNow.getFullYear() + '-' + String(dNow.getMonth() + 1).padStart(2, '0') + '-' + String(dNow.getDate()).padStart(2, '0');
    const name = `evxl-results-${ymdLocal}.csv`;
    showTextShot(text, name, '成绩 CSV', 'text/csv;charset=utf-8', true);
  }

  /* ------------------------------------------------------------- 第一次进入
     没有任何账号 → 铺满全屏的引导页。站长的数据不进默认列表，只能从「关于」里手动加。 */
  function showWelcome() {
    const w = $('welcome');
    if (!w) return;
    w.hidden = false;
    document.body.classList.add('is-welcome');
    setTimeout(() => { const i = $('wl-input'); if (i) i.focus(); }, 80);
  }
  function hideWelcome() {
    const w = $('welcome');
    if (w) w.hidden = true;
    document.body.classList.remove('is-welcome');
  }
  function firstScreenReady() {
    const scr = document.querySelector('.screen.is-active') || $('scr-overview');
    if (!scr) return false;
    /* 成绩页由 app.js 直接渲染（不挂 .mv-root），其余主页在 Marathon 下挂 .mv-root */
    if (scr.id === 'scr-results' && !scr.querySelector(':scope > .mv-root')) {
      return !!(scr.childElementCount > 0 && scr.textContent && scr.textContent.trim().length > 10);
    }
    if (document.documentElement.getAttribute('data-evxl-skin') === 'marathon') {
      const root = scr.querySelector(':scope > .mv-root');
      return !!(root && root.childElementCount > 0);
    }
    return !!scr.querySelector('.identity, .hero-card, .empty') || scr.childElementCount > 0;
  }
  /* 首次进页：数据落地 + 首屏挂载期间先让欢迎层盖住，避免用户直接看到空屏和同步渲染卡顿。 */
  function waitFirstScreen(maxMs) {
    return new Promise((resolve) => {
      const t0 = performance.now();
      const tick = () => {
        if (firstScreenReady()) { resolve(true); return; }
        if (performance.now() - t0 >= maxMs) { resolve(false); return; }
        requestAnimationFrame(tick);
      };
      tick();
    });
  }
  function nextPaint() {
    return new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    });
  }

  /** 账号被删空：当前账号和它派生出来的一切都清掉，离开设置页、退回引导页。
      和 boot() 里 hasAcct=false 的那条路保持同一套重置，别让上一个号的数据挂在页面上。 */
  function resetToWelcome() {
    if (state.tab === 'settings') switchTab('overview');
    state.cfg.playerId = '';
    saveCfg();
    state.player = null; state.playerRaw = null;
    state.results = null; state.resultsRaw = null;
    state.meta = null; state.metaRaw = null;
    state.scenarios = null; state.scenariosRaw = null;
    state.ranks = null; state.ranksRaw = null;
    state.details = null; state.detailsRaw = null;
    state.benchTree = null; state.benchCache = {};
    if (state.compare) {
      state.compare.gen = (state.compare.gen || 0) + 1;
      state.compare.tree = null; state.compare.key = ''; state.compare.loading = false; state.compare.error = ''; state.compare.failedKey = '';
    }
    state.scoresLoaded = false; state.scoresError = false;
    state.scoreById = new Map();
    state.plan = [];
    savePlan();
    state.history = [];
    state.nextSyncAt = 0;
    renderAll();
    renderAccountsPanel();
    showWelcome();
    setStatus('', '待添加账号');
    syncDebugPanel();
  }
  function wlHint(msg, kind) {
    const h = $('wl-hint');
    if (!h) return;
    h.className = 'wl-hint' + (kind ? ' is-' + kind : '');
    h.textContent = msg;
  }

  /** 加号 → 切过去（引导页 / 设置面板 / 关于页共用一条路） */
  async function addAndOpen(playerId, name) {
    const pid = String(playerId || '').trim();
    if (!/^\d{17}$/.test(pid)) { toast('SteamID64 应为 17 位数字', 'err'); return false; }
    const acc = state.accounts.find((a) => a.playerId === pid);
    if (acc) {
      if (name && !acc.name) acc.name = name;
      if (pendingVanity && !acc.vanity) acc.vanity = pendingVanity;
    }
    else state.accounts.push({ playerId: pid, name: name || '', game: state.cfg.game || 'kovaaks', vanity: pendingVanity || '' });
    pendingVanity = '';
    saveAccounts();
    const welcomeUp = document.body.classList.contains('is-welcome');
    state.cfg.game = state.cfg.game || 'kovaaks';
    await switchAccount(pid);
    // 备注名留空 → 用 evxl 上的显示名回填，账号列表和标题才不会是一片数字
    const cur = state.accounts.find((a) => a.playerId === pid);
    if (cur && !cur.name && state.player) {
      cur.name = state.player.name || '';
      saveAccounts();
      renderAccountsPanel();
      updateChrome();
    }
    /* switchAccount → sync 已经 renderAll 并让 Marathon 挂好首屏；这里只兜底无数据场景，
       不再重复整站 renderAll（首次启动 6 次 renderAll 是冷启动长任务的主要来源之一）。 */
    if (!state.player) renderAll();
    if (welcomeUp) {
      try { await waitFirstScreen(2500); await nextPaint(); } catch (e) {}
      hideWelcome();
    }
    return true;
  }

  function initWelcome() {
    const form = $('wl-form');
    if (!form) return;
    const input = $('wl-input');
    const go = $('wl-go');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const raw = (input.value || '').trim();
      if (!raw) { wlHint('先填 SteamID64 或粘贴个人资料链接', 'warn'); input.focus(); return; }
      go.disabled = true;
      const label = go.textContent;
      go.textContent = '取数中';
      const looksVanity = !!parsePlayerRefEx(raw) && !parsePlayerRefEx(raw).id;
      wlHint(looksVanity ? '正在将自定义链接转换为 SteamID64…' : '正在拉取你的评分…');
      try {
        const id = await resolvePlayerRef(raw);
        if (!id) { wlHint('已取消，账号没切换', 'warn'); return; }
        wlHint('SteamID64 · ' + id, 'ok');
        await addAndOpen(id, '');
        toast('已载入 · 可以开始看了', 'ok');
      } catch (err) {
        wlHint((err && err.message) || '未获取到数据，请更换 ID 重试', 'warn');
      } finally {
        go.disabled = false;
        go.textContent = label;
      }
    });
    const owner = $('wl-owner');
    if (owner) owner.addEventListener('click', async () => {
      if (owner.disabled) return;
      const label = owner.textContent;
      owner.disabled = true;
      owner.textContent = '载入预览数据…';
      try {
        await addAndOpen(OWNER_ID, OWNER_NAME);
        toast('已载入预览数据', 'ok');
      } catch (err) {
        toast('预览数据载入失败：' + ((err && err.message) || err || '请重试'), 'err');
      } finally {
        owner.disabled = false;
        owner.textContent = label;
      }
    });
  }

  /* ------------------------------------------------------------- 启动 */
  let timersStarted = false;
  function startTimers() {
    if (timersStarted) return;
    timersStarted = true;
    setInterval(() => {
      updateFoot();
      if (state.nextSyncAt && Date.now() >= state.nextSyncAt && !document.hidden && state.cfg.playerId) sync({});
    }, 1000);
    // 定期把面板里的连接方式同步出来
    setInterval(() => { if (state.cfg.playerId) syncDebugPanel(); }, 5000);
  }

  /* 桌面端无边框窗口：顶栏当标题栏用。三键走自定义命令，不给页面开放通用窗口 API。 */
  function bindWindowChrome() {
    if (!window.__EVXL_DESKTOP__) return;
    const core = window.__TAURI__ && window.__TAURI__.core;
    if (!core || !core.invoke) return;
    const call = (cmd) => { try { core.invoke(cmd).catch(() => {}); } catch (e) {} };
    const ctrl = $('win-ctrl');
    if (ctrl) {
      ctrl.addEventListener('click', (e) => {
        const b = e.target.closest('[data-win]');
        if (!b) return;
        e.preventDefault(); e.stopPropagation();
        const act = b.getAttribute('data-win');
        call(act === 'min' ? 'win_minimize' : act === 'max' ? 'win_toggle_max' : 'win_close');
      });
    }
    /* 拖拽面：优先 #drag-strip。v2 把 .topbar 整条撤掉后它是 display:none、0×0，
       绑在上面等于没绑 —— 窗口因此完全没有可拖区域。退路保留 .topbar，
       给还没换成 v2 的旧结构用。 */
    const bar = $('drag-strip') || document.querySelector('.topbar');
    if (!bar) return;
    /* 拖拽面空白处按住 = 拖窗口；落在按钮/链接/输入框上不接管 */
    const actionable = (t) => !!(t && t.closest && t.closest('button, a, input, select, textarea, .win-ctrl'));
    bar.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || actionable(e.target)) return;
      e.preventDefault();
      call('win_drag');
    });
    /* 双击标题条 = 最大化 / 还原，和系统标题栏的手感对齐 */
    bar.addEventListener('dblclick', (e) => {
      if (actionable(e.target)) return;
      call('win_toggle_max');
    });
  }

  /* 桌面端剥掉「浏览器味」。WebView2 默认把 Edge 那套行为全开着：右键弹刷新/打印/另存为、     图片能拖出半透明幽灵图、双击能选词、选中一片文字——原生控件根本没有这些能力，
     所以软件里一出现就露馅。这里只在 is-desktop 下关掉，网页版保留右键（新标签打开 / 检查是正常需求）。 */
  function bindDesktopChrome() {
    if (!window.__EVXL_DESKTOP__) return;
    /* 右键菜单：输入框里放行，那里需要系统的粘贴 / 拼写菜单 */
    document.addEventListener('contextmenu', (e) => {
      const t = e.target;
      if (t && t.closest && t.closest('input, textarea, [contenteditable="true"]')) return;
      e.preventDefault();
    });
    /* 图片拖拽：不拦的话按住头像一拖，会跟着鼠标飘一张半透明副本 */
    document.addEventListener('dragstart', (e) => {
      const t = e.target;
      if (t && (t.tagName === 'IMG' || t.tagName === 'A')) e.preventDefault();
    }, true);
    /* 拖文件进窗口：WebView 默认会「导航到那个文件」，整页变成文件内容且回不来 */
    document.addEventListener('dragover', (e) => e.preventDefault());
    document.addEventListener('drop', (e) => e.preventDefault());
  }

  /* ── 托盘 / 后台保护 ────────────────────────────────────────────────
     X 不再等于退出：Rust 拦下 CloseRequested 发 evxl:close-ask，这里决定藏还是退。
     三种记忆：ask（每次问）/ tray（藏）/ quit（退）。写在 localStorage，
     Rust 不掺和策略，只负责执行 win_hide / win_quit。 */
  const CLOSE_KEY = 'evxl.closeMode.v1';
  function closeMode() {
    try { return localStorage.getItem(CLOSE_KEY) || 'ask'; } catch (e) { return 'ask'; }
  }
  function setCloseMode(m) {
    const v = m === 'tray' || m === 'quit' ? m : 'ask';
    try { localStorage.setItem(CLOSE_KEY, v); } catch (e) {}
    paintCloseMode();
    return v;
  }
  /** 后台模式：不算「关闭」，只是把界面停掉重绘、把轮询降频 */
  function setBgMode(on) {
    on = !!on;
    if (!!state.ui.bg === on) return;
    state.ui.bg = on;
    document.body.classList.toggle('is-bg', on);
    try { paintRecLight(); } catch (e) {}
    trayUpdate();
    /* 回到前台先补一次读盘，别让人盯着 60 秒前的分数 */
    if (!on) { try { loadLocalScores(); } catch (e) {} }
  }

  function bindDesktopTray() {
    if (!window.__EVXL_DESKTOP__) return;
    const T = window.__TAURI__;
    const core = T && T.core;
    if (!core || !core.invoke) return;
    const invoke = (cmd) => { try { core.invoke(cmd).catch(() => {}); } catch (e) {} };

    const sheet = $('close-ask');
    const rem = $('close-remember');
    const restartSheet = $('restart-ask');
    /* 关闭窗口收束断电：Marathon 下先在 200ms 内合上上下闸门、九格反序熄灭，
       再调用 win_hide / win_quit；reduced-motion 或非 Marathon 直接执行。
       busy 标志防连点重复 invoke；窗口重新获得焦点时清理残留遮罩。 */
    let closeFxBusy = false;
    let closeFxTimer = 0;
    let closeFxCleanup = 0;
    let closeFxCmd = '';
    let closeFxPendingQuit = false;
    let closeFxHadFocus = false;
    let closeFxLostFocus = false;
    const removeShutter = () => {
      const el = document.getElementById('mv-close-shutter');
      if (el && el.parentNode) el.parentNode.removeChild(el);
    };
    const resetCloseFxState = () => {
      closeFxCmd = '';
      closeFxPendingQuit = false;
      closeFxHadFocus = false;
      closeFxLostFocus = false;
      closeFxBusy = false;
    };
    const closeFx = (cmd) => {
      if (closeFxBusy) {
        if (cmd === 'win_quit' && closeFxCmd !== 'win_quit') closeFxPendingQuit = true;
        return;
      }
      let reduce = false;
      try { reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) {}
      const marathon = document.documentElement.getAttribute('data-evxl-skin') === 'marathon';
      if (reduce || !marathon || !document.body) { invoke(cmd); return; }
      closeFxBusy = true;
      closeFxCmd = cmd;
      closeFxPendingQuit = false;
      closeFxHadFocus = !!document.hasFocus();
      closeFxLostFocus = false;
      try {
        removeShutter();
        const el = document.createElement('div');
        el.id = 'mv-close-shutter';
        el.setAttribute('aria-hidden', 'true');
        el.innerHTML = '<i class="mc-half mc-top"></i><i class="mc-half mc-bot"></i><span class="mc-seam"></span>'
          + '<div class="mc-core"><span class="mc-mark">EVXL</span>'
          + '<div class="mc-cells" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div></div>';
        document.body.appendChild(el);
        closeFxTimer = setTimeout(() => {
          invoke(cmd);
          clearTimeout(closeFxCleanup);
          closeFxCleanup = setTimeout(() => {
            removeShutter();
            const pending = closeFxPendingQuit && closeFxCmd !== 'win_quit';
            resetCloseFxState();
            if (pending) invoke('win_quit');
          }, 320);
        }, 200);
      } catch (e) { resetCloseFxState(); removeShutter(); invoke(cmd); }
    };
    const hide = () => closeFx('win_hide');
    const quit = () => closeFx('win_quit');
    window.addEventListener('blur', () => {
      if (closeFxBusy) closeFxLostFocus = true;
    });
    window.addEventListener('focus', () => {
      if (!closeFxBusy) return;
      /* 只有关闭期间先真正失焦、再重新获焦才取消；托盘菜单开合等瞬时 focus 不打断关闭。 */
      if (!closeFxHadFocus || !closeFxLostFocus || !document.hasFocus()) return;
      clearTimeout(closeFxTimer);
      clearTimeout(closeFxCleanup);
      removeShutter();
      resetCloseFxState();
    });
    const dismiss = () => { if (sheet) sheet.hidden = true; };
    const dismissRestart = () => { if (restartSheet) restartSheet.hidden = true; };

    const askRestart = () => {
      if (!restartSheet) { invoke('app_restart'); return; }
      restartSheet.hidden = false;
      setTimeout(() => {
        const b = restartSheet.querySelector('[data-restart="now"]');
        if (b) { try { b.focus(); } catch (e) {} }
      }, 50);
    };

    const ask = () => {
      const m = closeMode();
      if (m === 'tray') return hide();
      if (m === 'quit') return quit();
      if (!sheet) return hide();
      sheet.hidden = false;
      if (rem) rem.checked = false;
      setTimeout(() => {
        const b = sheet.querySelector('[data-close]');
        if (b) { try { b.focus(); } catch (e) {} }
      }, 50);
    };

    if (restartSheet) {
      restartSheet.addEventListener('click', (e) => {
        const b = e.target.closest('[data-restart]');
        if (b) {
          const act = b.dataset.restart;
          dismissRestart();
          if (act === 'now') invoke('app_restart');
          return;
        }
        if (e.target.id === 'restart-mask' || e.target.closest('#restart-x')) dismissRestart();
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !restartSheet.hidden) {
          e.stopPropagation();
          e.preventDefault();
          dismissRestart();
        }
      }, true);
    }

    if (sheet) {
      sheet.addEventListener('click', (e) => {
        const b = e.target.closest('[data-close]');
        if (b) {
          const act = b.dataset.close;
          if (rem && rem.checked) setCloseMode(act);
          dismiss();
          if (act === 'tray') hide(); else quit();
          return;
        }
        if (e.target.id === 'close-mask' || e.target.closest('#close-x')) dismiss();
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !sheet.hidden) { e.stopPropagation(); e.preventDefault(); dismiss(); }
      }, true);
    }

    const ev = T.event;
    if (ev && ev.listen) {
      ev.listen('evxl:close-ask', ask).catch(() => {});
      ev.listen('evxl:restart-ask', askRestart).catch(() => {});
      ev.listen('evxl:bg', (e) => setBgMode(e && e.payload)).catch(() => {});
      ev.listen('evxl:sync-now', () => { sync({ manual: true }).catch(() => {}); }).catch(() => {});
      ev.listen('evxl:goto', (e) => { const tab = e && e.payload; if (tab) switchTab(tab); }).catch(() => {});
      ev.listen('evxl:tray-monitor', (e) => {
        try { localStorage.setItem(TRAY_MON_KEY, e && e.payload ? '1' : '0'); } catch (e0) {}
      }).catch(() => {});
      /* 窗口从托盘 / 最小化被叫回前台，或桌面端启动时第一次 ui_ready → show：
         若停在总览就重播一次上电点检（启动时这是唯一一次，不会先空播再重播）。 */
      ev.listen('evxl:shown', () => {
        try {
          window.__EVXL_UI_SHOWN__ = true;
          if (window.EVXLMarathon && typeof window.EVXLMarathon.replayOverviewPowerOn === 'function') window.EVXLMarathon.replayOverviewPowerOn();
        } catch (e0) {}
      }).catch(() => {});
    }

    /* 托盘菜单的勾选状态跟着 localStorage 走；启动时回填一次，
       否则上次关掉提醒，重启后原生菜单又显示为开。 */
    const mp = trayInvoke('tray_monitor_set', { checked: trayMonitorEnabled() });
    if (mp && mp.catch) mp.catch(() => {});
    trayUpdate();
    setInterval(trayUpdate, 30000);

    /* 设置页里「现在收进托盘」用；网页版没有这些元素，直接不绑 */
    const now = $('bg-now');
    if (now) now.addEventListener('click', () => { toast('已收进托盘 · 点托盘图标回来', 'ok'); hide(); });

    /* 设置页里的重新启动入口：桌面端才显示，点击后先开确认层。 */
    const restartBtn = $('bg-restart');
    if (restartBtn) {
      restartBtn.hidden = false;
      restartBtn.addEventListener('click', askRestart);
    }

    window.EVXL_TRAY = { closeMode, setCloseMode, hide, quit, restart: askRestart };
  }

  /* ------------------------------------------------------------------ 表头拖拽换列序
     只认带 data-drag 的 th（场景名锁死第一列，不当拖动对象）；拖完写 state.ui.cols
     并重渲染该表。拖动中源列 .is-dragging，目标列 .is-drop-l / .is-drop-r 画插入线。
     双击任意表头恢复默认顺序。

     v1.21.62：整段从 HTML5 drag/drop 改成 pointer 事件。
     原因：桌面版（Tauri / WebView2）默认把原生拖放接管为文件投放，网页里的 dragstart
     和 drop 不按预期派发 —— 鼠标拖动只会得到禁止符，拖多少次都不动。pointer 事件不走
     那套机制，网页版和桌面版同一份代码都能用。
     拖动阈值 4px：小于它按单击处理（照常排序），超过才进入拖动态并抑制那次 click 的排序。 */
  function bindColDrag() {
    let src = null;
    const clearDropMark = () => document.querySelectorAll('th.is-drop-l, th.is-drop-r').forEach((x) => x.classList.remove('is-drop-l', 'is-drop-r'));
    /* 落点判定不看鼠标压着谁，而是看「离哪一列最近」——
       用户按住表头往左拖，手一抖滑到表体行上，如果只认 th 就会判成无落点。 */
    const pickCell = (tbl, x) => {
      const ths = [...document.querySelectorAll(`th[data-key][data-tbl="${tbl}"]`)];
      let best = null, bestD = Infinity;
      for (const t of ths) {
        const r = t.getBoundingClientRect();
        const d = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
        if (d < bestD) { bestD = d; best = t; }
      }
      return best;
    };

    const onMove = (e) => {
      if (!src) return;
      if (!src.moved) {
        if (Math.abs(e.clientX - src.startX) < 4) return;
        src.moved = true;
        src.el.classList.add('is-dragging');
        document.body.classList.add('is-coldrag');
        /* 进入拖动态才抑制排序 —— 纯单击不能被误吞 */
        state.ui._noSortUntil = Date.now() + 600;
      }
      const cell = pickCell(src.tbl, e.clientX);
      if (!cell) return;
      const r = cell.getBoundingClientRect();
      clearDropMark();
      cell.classList.add(e.clientX < r.left + r.width / 2 ? 'is-drop-l' : 'is-drop-r');
    };

    const finish = (e) => {
      if (!src) return;
      const s = src;
      src = null;
      document.body.classList.remove('is-coldrag');
      clearDropMark();
      if (s.el) {
        s.el.classList.remove('is-dragging');
        try { s.el.releasePointerCapture(s.pid); } catch (_) {}
      }
      if (!s.moved || !e || e.type === 'pointercancel') return;
      const cell = pickCell(s.tbl, e.clientX);
      if (!cell || cell.dataset.key === s.key) return;
      const r = cell.getBoundingClientRect();
      const before = e.clientX < r.left + r.width / 2;
      /* 场景名是锚点：前面不许插，拖到它左半边就当「放到第一位后面」 */
      const moves = colOrder(s.tbl).filter((k) => k !== 'name' && k !== s.key);
      let at = moves.indexOf(cell.dataset.key);
      if (at < 0) at = moves.length;
      else if (!before) at += 1;
      moves.splice(at, 0, s.key);
      setColOrder(s.tbl, ['name', ...moves]);
      renderTable(s.tbl);
      toast('列顺序已保存', 'ok');
    };

    document.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.pointerType === 'touch') return;
      const t = e.target;
      const cell = t && t.closest ? t.closest('th[data-drag="1"]') : null;
      if (!cell || src) return;
      e.preventDefault();   /* 掐掉原生拖放与文本选区，后面的 click 交给 _noSortUntil 兜 */
      src = { tbl: cell.dataset.tbl, key: cell.dataset.key, el: cell, startX: e.clientX, moved: false, pid: e.pointerId };
      try { cell.setPointerCapture(e.pointerId); } catch (_) {}
    });
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', finish);
    document.addEventListener('pointercancel', finish);
    /* 双击表头回到默认列顺序；双击产生的两次 click 只来回切一次排序，等于没变 */
    document.addEventListener('dblclick', (e) => {
      const t = e.target;
      const cell = t && t.closest ? t.closest('th[data-key]') : null;
      if (!cell || !COL_DEFAULTS[cell.dataset.tbl]) return;
      e.preventDefault();
      if (state.ui.cols) delete state.ui.cols[cell.dataset.tbl];
      saveUi();
      renderTable(cell.dataset.tbl);
      toast('列顺序已恢复默认', 'ok');
    });
  }

  /* 顶栏 / 底栏的真实高度量出来写进 CSS 变量。
   --bar-h 是个常量（40/44/46px 按断点切），但底栏在窄窗口、系统字号放大、
   桌面壳里条目变多时会换行成两行，实际高度比常量高十几像素；
   主区还按常量让位的话，页面最后一行（比如「名字配色 = 技能」那条图例）
   就会被压在底栏下面，看着像排版漏出来的脏东西。 */
  function syncChromeH() {
    const root = document.documentElement;
    const top = document.querySelector('.topbar');
    const bot = document.querySelector('.bottombar');
    if (top && top.offsetHeight) root.style.setProperty('--bar-h-top', top.offsetHeight + 'px');
    if (bot && bot.offsetHeight) root.style.setProperty('--bar-h-bot', bot.offsetHeight + 'px');
  }

  /* 首次启动定位页签：直接设置 state 与 DOM 激活态，不走 switchTab 的 SLATE 切边线动画、不播页面跳变 */
  function setInitialTabDom(tab) {
    if (TAB_IDS.indexOf(tab) < 0) tab = 'overview';
    state.tab = tab;
    document.querySelectorAll('#tabs .tab').forEach((b) => {
      const on = b.dataset.tab === tab;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    });
    document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('is-active', s.id === 'scr-' + tab));
    try {
      if (window.EVXLLive) {
        if (tab === 'live') EVXLLive.enter();
        else EVXLLive.leave();
      }
    } catch (e) {}
    const setBtn = $('btn-settings');
    if (setBtn) {
      setBtn.classList.toggle('is-on', tab === 'settings');
      setBtn.setAttribute('aria-pressed', tab === 'settings' ? 'true' : 'false');
    }
    const m = $('main');
    if (m) {
      m.classList.toggle('is-tight', ['train', 'skills', 'results', 'history', 'live'].includes(tab));
      m.scrollTop = 0;
    }
    syncTabInd();
  }
  function ensureInitialTabData() {
    try {
      if (state.tab === 'results') ensureScores();
      if (state.tab === 'train') {
        if (!state.scenarios && (state.ui.train.view === 'skills' || state.ui.train.view === 'plan')) ensureScenarios();
        if ((state.ui.train.view === 'bench' || state.ui.train.view === 'track') && !state.benchTree && !state.benchLoading) loadBench(false);
      }
    } catch (e) {}
  }
  /* 是否属于“用户显式带链接打开”：网页端非刷新导航且 URL 自带 #/xxx 算显式链接；
     桌面版冷启动 / 普通刷新一律视为冷启动，落在用户配置的启动首页。 */
  function isExplicitLinkOpen() {
    if (window.__EVXL_DESKTOP__) return false;
    try {
      const navs = performance.getEntriesByType && performance.getEntriesByType('navigation');
      if (navs && navs.length && navs[0].type !== 'navigate') return false;
    } catch (e) {}
    return true;
  }

  async function boot() {
    /* 桌面端不需要「下载桌面版」这颗按钮，标记一下让 CSS 摘掉 */
    if (window.__EVXL_DESKTOP__) document.body.classList.add('is-desktop');
    else document.body.classList.add('is-web');
    applyFx();
    applyStartupNav({ boot: true });
    loadUi();
    state.ui.train.view = resolveInitialTrainView();
    loadBenchPref();
    // 保证当前账号在账号列表里（老版本 localStorage 只存了 playerId 的情况）
    if (state.cfg.playerId && !state.accounts.some((a) => a.playerId === state.cfg.playerId)) {
      state.accounts.unshift({ playerId: state.cfg.playerId, name: '', game: state.cfg.game });
      saveAccounts();
    }
    buildSettingsPanel();
    /* 账号浮层先画一遍：它的数据（state.accounts）此刻已经在手，
       没理由等到下面的 await 走完才出现 —— 否则开头几秒悬停上去是个空框。 */
    renderAccountMenu();
    bindEvents();
    bindNavDrag();
    bindWindowChrome();
    bindDesktopChrome();
    bindDesktopTray();
    bindColDrag();
    syncChromeH();
    /* 字体落地、窗口缩放、底栏文案变长都可能改变两条栏的高度 —— 量到变了就再写一次 */
    window.addEventListener('resize', syncChromeH);
    window.addEventListener('focus', () => {
      if (window.__EVXL_DESKTOP__ && state.tab === 'settings') refreshPluginStatus();
    });
    try {
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(syncChromeH);
      const bot = document.querySelector('.bottombar');
      if (bot && window.ResizeObserver) new ResizeObserver(syncChromeH).observe(bot);
    } catch (e) {}
    paintVersion();
    initWelcome();
    /* 本地成绩：只探测、不读盘。确认过的用户（localStorage 里有路径）会在这里静默读一次，
       没确认过的就在设置页等他点「使用这个文件夹」。 */
    probeLocal();

    const hasAcct = state.accounts.length > 0;
    if (!hasAcct) {
      // 谁的数据都不留：连 playerId 也清空，避免渲染阶段请求到上一个人的号
      state.cfg.playerId = '';
      state.player = null; state.results = null; state.history = []; state.meta = null; state.scenarios = null;
    }
    // 没账号时不读缓存（缓存里是别人的数据，先闪一下再被引导页盖住很难看）
    const cached = hasAcct ? loadCache() : false;
    /* 启动页在首次 renderAll 前就定好：不闪总览、不触发 SLATE 切页线，POWER-ON 只在总览真正激活时播一次。
       tabFromHash() 同时负责 #/planner 旧链接映射到训练页 plan 视图（覆盖默认子视图）。 */
    const t0 = tabFromHash();
    const startTab = validStartupTab(state.cfg.startupTab);
    const initTab = (t0 && isExplicitLinkOpen()) ? t0 : startTab;
    setInitialTabDom(initTab);
    renderAll();
    ensureInitialTabData();
    writeHash(state.tab, false);
    // 选中片要等字体落地才量得准（首屏字体未就绪时中文宽度会偏窄）
    syncTabInd();
    try { if (document.fonts && document.fonts.ready) document.fonts.ready.then(syncTabInd); } catch (e) {}
    startTimers();

    /* v1.34.27 · 桌面端窗口是 visible(false) 创建、底色黑青：首屏（renderAll 之后）已经画好，
       这里通知后端把窗口亮出来；show() 之后总览的 POWER-ON 从幕布第一帧重播。
       v1.34.30 修复：不再依赖 evxl:shown 事件来置位__EVXL_UI_SHOWN__ —— event.listen 是异步注册，
       启动时 ui_ready 可能先到、事件丢失，导致桌面端 never 播过 POWER-ON（切回总览也没动画）。
       现在以 invoke 的 Promise resolve 为准：若事件已抢先置位就跳过，避免重播两次。 */
    if (window.__EVXL_DESKTOP__) {
      try {
        const readyP = trayInvoke('ui_ready');
        if (readyP && readyP.then) {
          readyP.then(() => {
            try {
              if (window.__EVXL_UI_SHOWN__) return;
              window.__EVXL_UI_SHOWN__ = true;
              if (window.EVXLMarathon && typeof window.EVXLMarathon.replayOverviewPowerOn === 'function') window.EVXLMarathon.replayOverviewPowerOn();
            } catch (e0) {}
          }).catch(() => {});
        }
      } catch (e) {}
    }

    /* v1.34.30 · 底栏「上次同步」点一下 = 立即同步（跟侧栏「同步」同一入口） */
    try {
      const fs = $('foot-sync');
      if (fs && !fs._mvSync) {
        fs._mvSync = true;
        fs.addEventListener('click', () => { sync({ manual: true }).catch(() => {}); });
      }
    } catch (e) {}

    if (!hasAcct) { showWelcome(); setStatus('', '待添加账号'); syncDebugPanel(); return; }

    // 后台补齐老账号缺的自定义链接（决定了头像能不能取到），不阻塞首屏
    backfillVanity();

    ensureScores().then(attachScenarioScores, () => {});
    await resolveApi();
    await loadHistory();
    attachScenarioScores();
    // 历史是 await 之后才到的，上面那次 renderAll 画的还是空的趋势页。
    // cached 路径先让 POWER-ON 播完再补历史，避免 80ms 级重画卡在首屏动画中段；
    // 若同步已完成并渲染过更新数据，就跳过这次补画。
    if (cached) {
      const syncMark = state.lastSync;
      setStatus('loading', '更新中');
      const applyHistory = () => {
        if (state.lastSync !== syncMark) return;
        renderOverview();
        renderHistory();
        if (window.EVXLMarathon && typeof window.EVXLMarathon.refreshNow === 'function') {
          try { window.EVXLMarathon.refreshNow(); } catch (e) {}
        }
      };
      const waitBoot = (tries) => {
        const booting = !!document.querySelector('#scr-overview.mv-boot, #scr-overview > .mv-root.mv-boot');
        if (booting && tries < 15) { setTimeout(() => waitBoot(tries + 1), 100); return; }
        requestAnimationFrame(() => setTimeout(applyHistory, 80));
      };
      waitBoot(0);
    } else {
      renderHistory();
    }
    await sync({});
    // 预热 benchmark 分类定义（很小，218KB），切到训练页时就不用等
    ensureBenchDefs();
    syncDebugPanel();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.EVXL_APP = {
    state, sync, switchTab, shareCanvas,
    exportShare, exportSharePortrait, exportCompareShare,
    openTrainCompare, compareAddKnown, compareAddManual, compareRemove, compareRetry, compareSetBench,
    loadCompareBench, loadCompareProfile
  };
})();
