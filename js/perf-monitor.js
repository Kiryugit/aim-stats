/**
 * 桌面端性能自检面板 —— 只服务于调试，不进 release。
 *
 * 两件事一起做：
 *   1. 把 Rust 侧 monitor.rs 每秒 emit 的 CPU / 常驻内存画成右下角一条小面板；
 *   2. 窗口被切到后台时主动停采，切回来再续上 —— 否则「挂机测内存」这个动作
 *      本身就在污染观测对象。
 *
 * 开关：Ctrl+Shift+P。可用性：window.__EVXL_DESKTOP__ 存在且后端带 perf-monitor feature。
 * 网页版永远不会进入这里（没有 __EVXL_DESKTOP__，也没有 __TAURI__）。
 */
(() => {
  'use strict';

  const T = window.__TAURI__;
  if (!window.__EVXL_DESKTOP__ || !T || !T.core || !T.event) return;

  const invoke = T.core.invoke;
  const listen = T.event.listen;

  const KEY = 'evxl.perf:on';
  const ACCENT = '#38BDF8';
  const DIM = 'rgba(226,232,240,.44)';

  let panel = null;
  let node = { cpu: null, rss: null, peak: null };
  let unlisten = null;
  let live = false;
  let peakCpu = 0;
  let peakRss = 0;

  const byteText = (b) => {
    if (!b) return '—';
    if (b >= 1073741824) return (b / 1073741824).toFixed(2) + ' GB';
    if (b >= 1048576) return (b / 1048576).toFixed(1) + ' MB';
    return Math.round(b / 1024) + ' KB';
  };

  function build() {
    const box = document.createElement('div');
    box.id = 'evxl-perf';
    box.setAttribute('role', 'status');
    box.style.cssText = [
      'position:fixed', 'right:14px', 'bottom:14px', 'z-index:2147483000',
      'display:flex', 'gap:16px', 'align-items:baseline',
      'padding:8px 13px', 'border-radius:10px',
      'background:rgba(10,10,12,.88)',
      'box-shadow:inset 0 0 0 1px rgba(255,255,255,.09)',
      'font:600 11px/1 ui-monospace,SFMono-Regular,Consolas,monospace',
      'color:#F2F2F3', 'pointer-events:none', 'user-select:none',
      'opacity:0', 'transition:opacity .16s ease'
    ].join(';');

    const item = (label) => {
      const wrap = document.createElement('span');
      wrap.style.cssText = 'display:flex;gap:6px;align-items:baseline';
      const i = document.createElement('i');
      i.textContent = label;
      i.style.cssText = `font-style:normal;font-size:var(--fs-micro);letter-spacing:.06em;color:${DIM}`;
      const b = document.createElement('b');
      b.textContent = '—';
      b.style.cssText = `font-weight:600;color:${ACCENT};font-variant-numeric:tabular-nums`;
      wrap.append(i, b);
      box.appendChild(wrap);
      return b;
    };

    node.cpu = item('CPU');
    node.rss = item('MEM');
    node.peak = item('PEAK');
    document.body.appendChild(box);
    requestAnimationFrame(() => { box.style.opacity = '1'; });
    return box;
  }

  function paint(s) {
    const cpu = Math.max(0, Math.min(100, Number(s.cpu) || 0));
    const rss = Number(s.rss) || 0;
    if (cpu > peakCpu) peakCpu = cpu;
    if (rss > peakRss) peakRss = rss;
    node.cpu.textContent = cpu.toFixed(1) + '%';
    node.rss.textContent = byteText(rss);
    node.peak.textContent = peakCpu.toFixed(1) + '% / ' + byteText(peakRss);
  }

  async function ensureListen() {
    if (unlisten) return;
    unlisten = await listen('perf:sample', (ev) => paint(ev.payload || {}));
  }

  async function start() {
    if (live) return;
    try {
      await ensureListen();
      await invoke('perf_start');
      live = true;
    } catch (e) {
      /* 后端没带 perf-monitor feature：静默退场，不留半截面板 */
      dispose();
    }
  }

  async function stop() {
    if (!live) return;
    live = false;
    try { await invoke('perf_stop'); } catch (e) { /* ignore */ }
  }

  function dispose() {
    stop();
    if (unlisten) { try { unlisten(); } catch (e) {} unlisten = null; }
    if (panel) { panel.remove(); panel = null; }
    document.removeEventListener('visibilitychange', onVis);
  }

  function onVis() {
    if (!panel) return;
    if (document.hidden) stop();
    else start();
  }

  async function show() {
    if (panel) return;
    panel = build();
    document.addEventListener('visibilitychange', onVis);
    try { await invoke('perf_ready'); } catch (e) { dispose(); return; }
    await start();
  }

  async function hide() {
    await stop();
    if (panel) { panel.style.opacity = '0'; }
    setTimeout(() => { if (panel) { panel.remove(); panel = null; } }, 160);
    localStorage.setItem(KEY, '0');
  }

  async function toggle() {
    if (panel) await hide();
    else { localStorage.removeItem(KEY); await show(); }
  }

  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.shiftKey && (e.key === 'P' || e.key === 'p')) {
      e.preventDefault();
      toggle();
    }
  }, true);

  window.EVXLPerf = { start: show, stop: hide, toggle, dispose, get on() { return !!panel; } };

  if (localStorage.getItem(KEY) === '1') show();
})();