/* ==================================================================
   EVXL fx pass · js/effects.js · v1.29
   ------------------------------------------------------------------
   配合 css/fx.css 的全站视觉增强层：
   1. WebGL 流体环境背景（受设置里的「背景动效」与 prefers-reduced-motion 约束）
   2. 全局指针辉光
   3. 卡片鼠标跟随聚光层 / 主按钮与主卡片流光描边层（自动注入）
   4. 统计数字缓动
   5. 切页顶部流光条
   全部是展示层，不读写业务数据、不改任何配置；失败时静默降级。
   ================================================================== */
(function () {
  'use strict';

  var win = window;
  var doc = document;
  var body = doc.body;
  if (!body) return;

  var reduceMq = win.matchMedia ? win.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  var finePointer = win.matchMedia ? win.matchMedia('(hover: hover) and (pointer: fine)').matches : false;

  function safe(fn, label) {
    try { return fn(); } catch (e) {
      if (win.console && console.warn) console.warn('[evxl-fx] ' + label + ' skipped:', e && e.message);
      return null;
    }
  }

  /* ================================================================
     1. WebGL 流体环境背景
     ================================================================ */
  var ambient = (function () {
    var canvas = doc.getElementById('fx-ambient');
    if (!canvas) return { refresh: function () {} };

    var gl = null;
    try {
      gl = canvas.getContext('webgl', {
        antialias: false,
        alpha: false,
        premultipliedAlpha: false,
        powerPreference: 'low-power',
        preserveDrawingBuffer: false
      }) || canvas.getContext('experimental-webgl', { antialias: false, alpha: false });
    } catch (e) { gl = null; }

    if (!gl) {
      canvas.style.display = 'none';
      return { refresh: function () {} };
    }

    var VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.0,1.0);}';
    var FRAG = [
      'precision mediump float;',
      'uniform vec2 r;uniform float t;uniform float motion;',
      'float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}',
      'float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);',
      'return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),f.x),mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),f.x),f.y);}',
      'float fbm(vec2 p){float v=0.0,a=0.5;for(int i=0;i<4;i++){v+=a*noise(p);p=p*2.03+vec2(3.1,1.7);a*=0.5;}return v;}',
      'void main(){',
      'vec2 uv=gl_FragCoord.xy/r;',
      'float aspect=r.x/max(r.y,1.0);',
      'vec2 p=vec2(uv.x*aspect,uv.y);',
      'float T=t*0.055*mix(0.22,1.0,motion);',
      'vec2 warp=vec2(fbm(p*1.25+vec2(0.0,T)),fbm(p*1.25+vec2(4.7,1.3)-vec2(T*0.7,0.0)));',
      'float n=fbm(p*1.75+warp*1.5+vec2(T*0.55,-T*0.38));',
      'float ribbon=sin((p.x*1.5+warp.x*2.4+p.y*0.7-T*0.9)*3.14159265);',
      'ribbon=smoothstep(0.45,1.0,ribbon*0.5+0.5);',
      'float glow1=exp(-length((uv-vec2(0.95,1.05))*vec2(1.0,1.5))*2.9);',
      'float glow2=exp(-length((uv-vec2(-0.04,-0.08))*vec2(1.1,1.6))*3.1);',
      'vec3 col=vec3(0.018,0.021,0.028);',
      'col+=vec3(0.16,0.62,0.98)*(n*0.72+ribbon*0.28)*glow1*(0.55+0.25*motion);',
      'col+=vec3(0.14,0.32,0.90)*(n*0.65+0.18)*glow2*(0.38+0.14*motion);',
      'float veil=smoothstep(0.86,1.0,sin((uv.x*1.4+uv.y*0.5-T*1.8)*6.28318));',
      'col+=vec3(0.35,0.82,1.0)*veil*0.018;',
      'vec2 q=(uv-0.5)*vec2(1.0,1.15);',
      'col*=1.0-0.32*smoothstep(0.35,1.05,length(q));',
      'gl_FragColor=vec4(col,1.0);',
      '}'
    ].join('\n');

    function compile(type, src) {
      var sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    }

    var vs = compile(gl.VERTEX_SHADER, VERT);
    var fs = compile(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) {
      canvas.style.display = 'none';
      return { refresh: function () {} };
    }

    var prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      canvas.style.display = 'none';
      return { refresh: function () {} };
    }
    gl.useProgram(prog);

    var buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var posLoc = gl.getAttribLocation(prog, 'a');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    var locR = gl.getUniformLocation(prog, 'r');
    var locT = gl.getUniformLocation(prog, 't');
    var locMotion = gl.getUniformLocation(prog, 'motion');

    var raf = 0;
    var last = 0;
    var start = performance.now();
    var visible = !doc.hidden;

    function shouldAnimate() {
      return !reduceMq.matches &&
        visible &&
        body.dataset.ambient !== 'off' &&
        body.dataset.theme === 'v2';
    }

    function resize() {
      var cw = canvas.clientWidth || win.innerWidth || 1;
      var ch = canvas.clientHeight || win.innerHeight || 1;
      var dpr = Math.min(win.devicePixelRatio || 1, 1.5) * 0.8;
      var w = Math.max(1, Math.round(cw * dpr));
      var h = Math.max(1, Math.round(ch * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
    }

    function draw(now) {
      var animate = shouldAnimate();
      var t = animate ? (now - start) / 1000 : 11.0;
      gl.uniform2f(locR, canvas.width, canvas.height);
      gl.uniform1f(locT, t);
      gl.uniform1f(locMotion, animate ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    function loop(now) {
      raf = 0;
      if (!shouldAnimate()) {
        draw(now || performance.now());
        return;
      }
      if (now - last >= 32) {
        last = now;
        draw(now);
      }
      raf = win.requestAnimationFrame(loop);
    }

    function refresh() {
      resize();
      if (raf) { win.cancelAnimationFrame(raf); raf = 0; }
      if (shouldAnimate()) {
        raf = win.requestAnimationFrame(loop);
      } else {
        draw(performance.now());
      }
    }

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    resize();
    draw(performance.now());

    win.addEventListener('resize', refresh, { passive: true });
    if (win.ResizeObserver) {
      var ro = new ResizeObserver(refresh);
      ro.observe(canvas);
    }
    doc.addEventListener('visibilitychange', function () {
      visible = !doc.hidden;
      refresh();
    });
    if (reduceMq.addEventListener) reduceMq.addEventListener('change', refresh);
    else if (reduceMq.addListener) reduceMq.addListener(refresh);

    try {
      var mo = new MutationObserver(refresh);
      mo.observe(body, { attributes: true, attributeFilter: ['data-ambient', 'data-theme'] });
    } catch (e) {}

    refresh();
    return { refresh: refresh };
  })();

  /* ================================================================
     2. 全局指针辉光
     ================================================================ */
  safe(function () {
    if (!finePointer || reduceMq.matches) return;
    var el = doc.createElement('div');
    el.className = 'fx-cursor';
    el.setAttribute('aria-hidden', 'true');
    body.appendChild(el);
    var tx = -999, ty = -999, x = -999, y = -999, raf = 0;
    function tick() {
      raf = 0;
      x += (tx - x) * 0.14;
      y += (ty - y) * 0.14;
      el.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)';
      if (Math.abs(tx - x) > 0.6 || Math.abs(ty - y) > 0.6) raf = win.requestAnimationFrame(tick);
    }
    doc.addEventListener('pointermove', function (e) {
      if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      tx = e.clientX; ty = e.clientY;
      if (!el.classList.contains('is-on')) {
        x = tx; y = ty;
        el.classList.add('is-on');
        el.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
      }
      if (!raf) raf = win.requestAnimationFrame(tick);
    }, { passive: true });
    doc.addEventListener('pointerleave', function () { el.classList.remove('is-on'); });
    win.addEventListener('blur', function () { el.classList.remove('is-on'); });
  }, 'cursor-glow');

  /* ================================================================
     3. 切页顶部流光条
     ================================================================ */
  var runRouteBar = safe(function () {
    var bar = doc.getElementById('fx-route-bar');
    if (!bar) {
      bar = doc.createElement('div');
      bar.id = 'fx-route-bar';
      bar.className = 'fx-route-bar';
      bar.setAttribute('aria-hidden', 'true');
      body.appendChild(bar);
    }
    bar.classList.remove('is-run');
    void bar.offsetWidth;
    bar.classList.add('is-run');
    return function () {
      bar.classList.remove('is-run');
    };
  }, 'route-bar') || function () {};

  /* ================================================================
     4. 卡片聚光 / 流光描边 / 数字缓动
     ================================================================ */
  var SPOT_SELECTOR = [
    '#main .panel',
    '#main .rx-row',
    '#main .am-row',
    '#main .ord-tile',
    '#main .exp',
    '#main .set-grp',
    '#main .set-sum',
    '#main .lv-side',
    '#main .lv-records',
    '#sidebar .side-acts',
    '.sheet-card:not(.is-shot)',
    '.welcome .wl-card'
  ].join(',');

  var RING_SELECTOR = [
    '#scr-overview .hero-card.is-lead',
    '#scr-overview [data-act="train-weak"]',
    '#scr-train .daily-plan',
    '.chip.is-primary',
    '#wl-go',
    '.sheet-card:not(.is-shot)',
    '.welcome .wl-card',
    '.lv-stage'
  ].join(',');

  var COUNT_SELECTOR = [
    '#main .stat .v',
    '#main .hc-val',
    '#main .sum-v',
    '#main .hero-value .num:not([data-count-to])'
  ].join(',');

  var NUM_RE = /^(\s*[+\-−]?\s*)(#?)(\s*)(\d[\d,]*(?:\.\d+)?)(.*)$/;

  function addLayer(el, cls, attr) {
    if (!el || el.nodeType !== 1) return;
    var cs = win.getComputedStyle(el);
    if (cs.display === 'inline' || cs.display === 'contents') return;
    el.setAttribute(attr, '1');
    if (cls === 'fx-spot-layer') el.classList.add('fx-spot');
    if (cls === 'fx-ring-layer') el.classList.add('fx-ring');
    /* 不因 data-fx-* 已存在就提前 return：局部重绘可能冲掉层节点，缺了要补回来 */
    if (el.querySelector(':scope > .' + cls)) return;
    var layer = doc.createElement('i');
    layer.className = cls;
    layer.setAttribute('aria-hidden', 'true');
    el.appendChild(layer);
  }

  function animateCounter(el) {
    if (!el || !el.isConnected) return;
    if (el.hasAttribute('data-fx-counting') || el.hasAttribute('data-fx-counted')) return;
    if (reduceMq.matches) return;
    if (el.children.length > 0) return;
    if (el.offsetParent === null) return; // 隐藏页面等激活后再动
    var raw = (el.textContent || '').trim();
    var m = NUM_RE.exec(raw);
    if (!m) return;
    var numText = m[4];
    if (!/[0-9]/.test(numText)) return;
    var target = parseFloat(numText.replace(/,/g, ''));
    if (!isFinite(target) || target === 0) return;
    var decimals = (numText.split('.')[1] || '').length;
    var commas = numText.indexOf(',') >= 0;
    var prefix = m[1] + m[2] + m[3];
    var suffix = m[5] || '';
    var finalText = prefix + numText + suffix;
    var dur = 520;
    var t0 = performance.now();
    el.setAttribute('data-fx-counting', '1');

    function fmt(v) {
      var s = v.toFixed(decimals);
      if (commas) {
        var parts = s.split('.');
        parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
        s = parts.join('.');
      }
      return prefix + s + suffix;
    }
    function tick(now) {
      var p = Math.min(1, (now - t0) / dur);
      var e = 1 - Math.pow(1 - p, 3);
      if (p < 1) {
        el.textContent = fmt(target * e);
        win.requestAnimationFrame(tick);
      } else {
        el.textContent = finalText;
        el.removeAttribute('data-fx-counting');
        el.setAttribute('data-fx-counted', '1');
      }
    }
    win.requestAnimationFrame(tick);
  }

  function enhance(root) {
    if (!root || root.nodeType !== 1) return;
    if (root.closest && root.closest('.lb-list, .tbl, .toast-wrap')) return;

    var spots = [];
    if (root.matches && root.matches(SPOT_SELECTOR)) spots.push(root);
    if (root.querySelectorAll) spots = spots.concat(Array.prototype.slice.call(root.querySelectorAll(SPOT_SELECTOR), 0, 40));
    spots.forEach(function (el) { addLayer(el, 'fx-spot-layer', 'data-fx-spot'); });

    var rings = [];
    if (root.matches && root.matches(RING_SELECTOR)) rings.push(root);
    if (root.querySelectorAll) rings = rings.concat(Array.prototype.slice.call(root.querySelectorAll(RING_SELECTOR), 0, 24));
    rings.forEach(function (el) { addLayer(el, 'fx-ring-layer', 'data-fx-ring'); });

    var counters = [];
    if (root.matches && root.matches(COUNT_SELECTOR)) counters.push(root);
    if (root.querySelectorAll) counters = counters.concat(Array.prototype.slice.call(root.querySelectorAll(COUNT_SELECTOR), 0, 80));
    counters.forEach(animateCounter);
  }

  function enhanceActive() {
    var sel = '#main .screen.is-active';
    var scr = doc.querySelector(sel);
    if (!scr) return;
    safe(function () { enhance(scr); }, 'enhance-active');
  }

  // 鼠标在卡片内移动：写入 --fx-mx / --fx-my（只对带 fx-spot 的卡片）
  safe(function () {
    var lastEl = null;
    doc.addEventListener('pointermove', function (e) {
      if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      var t = e.target;
      var card = t && t.closest ? t.closest('.fx-spot') : null;
      if (!card) return;
      if (card !== lastEl) lastEl = card;
      var r = card.getBoundingClientRect();
      card.style.setProperty('--fx-mx', (e.clientX - r.left).toFixed(1) + 'px');
      card.style.setProperty('--fx-my', (e.clientY - r.top).toFixed(1) + 'px');
    }, { passive: true });
  }, 'spot-pointer');

  // 监听 DOM 变化（app.js 大量 innerHTML 重绘）
  var pending = [];
  var scheduled = false;
  function flush() {
    scheduled = false;
    var nodes = pending.splice(0, pending.length);
    for (var i = 0; i < nodes.length; i++) {
      safe((function (n) { return function () { enhance(n); }; })(nodes[i]), 'enhance-node');
    }
  }
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    win.requestAnimationFrame(flush);
  }
  try {
    var mo = new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        var added = muts[i].addedNodes;
        for (var j = 0; j < added.length; j++) {
          var n = added[j];
          if (n.nodeType !== 1) continue;
          if (n.classList && (n.classList.contains('fx-spot-layer') || n.classList.contains('fx-ring-layer') || n.classList.contains('fx-cursor') || n.classList.contains('fx-route-bar'))) continue;
          pending.push(n);
        }
      }
      if (pending.length) {
        if (pending.length > 60) pending = pending.slice(-60);
        schedule();
      }
    });
    mo.observe(body, { childList: true, subtree: true });
  } catch (e) {}

  // 切页 / 切子视图：重新增强 + 顶部流光
  function onNavChange() {
    runRouteBar();
    win.setTimeout(function () { safe(enhanceActive, 'active-1'); }, 50);
    win.setTimeout(function () { safe(enhanceActive, 'active-2'); }, 240);
  }
  doc.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('[data-tab], .set-nav-i, .tv, .seg button, #btn-settings')) onNavChange();
  }, true);
  win.addEventListener('hashchange', onNavChange);

  // 初始增强
  function boot() {
    safe(function () { enhance(doc.body); }, 'boot-enhance');
    safe(enhanceActive, 'boot-active');
    // 首屏数据稍后落盘（同步完成后 app.js 还会再渲染），补一次
    win.setTimeout(function () { safe(function () { enhance(doc.body); enhanceActive(); }, 'boot-late'); }, 650);
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot);
  else win.setTimeout(boot, 0);

  win.EVXL_FX = {
    version: '1.29',
    refreshAmbient: ambient.refresh,
    runRouteBar: runRouteBar,
    enhance: enhance
  };
})();