/* ==================================================================
   自定义光标：玻璃半透明辉光三角形
   ------------------------------------------------------------------
   为什么不用一张 png：SVG + backdrop-filter 可以吃到当前强调色
   （--accent-rgb 会随色调滑块变），贴图做不到。
   实现要点：
   1) 只在 pointer:fine 的指针设备启用；触摸、reduced-motion 直接跳过。
   2) 只有 transform / opacity 变化，不触发重排。
   3) 原生指针用 html.has-cur3 隐藏，但输入框仍保留 I 型光标 ——
      否则打字时看不见插入点。
   4) 逃生口：localStorage['evxl.cursor']='0' 或 URL 带 ?nocursor，
      万一渲染层出问题，改一个开关就能退回系统光标。
   ================================================================== */
(function () {
  'use strict';

  var mq = window.matchMedia ? window.matchMedia.bind(window) : null;
  if (!mq) return;
  if (!mq('(pointer: fine)').matches) return;
  if (mq('(prefers-reduced-motion: reduce)').matches) return;
  if (/[?&]nocursor\b/.test(location.search)) return;
  try {
    if (localStorage.getItem('evxl.cursor') === '0') return;
  } catch (e) {}

  var NS = 'http://www.w3.org/2000/svg';
  var HOT = 'a,button,.tab,.chip,.set-nav-i,.ar-row,.am-row,.tr-row,.dp-row,tr,[role="tab"],[role="button"]';
  var TEXT = 'input,textarea,select,[contenteditable="true"]';

  var wrap = document.createElement('div');
  wrap.id = 'cur3';
  wrap.setAttribute('aria-hidden', 'true');

  var glass = document.createElement('div');
  glass.className = 'cur-glass';
  wrap.appendChild(glass);

  var svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'cur-line');
  svg.setAttribute('viewBox', '0 0 26 26');

  var path = document.createElementNS(NS, 'path');
  path.setAttribute('d', 'M2.6 2.6 L2.6 18.6 L18.6 2.6 Z');
  svg.appendChild(path);

  var dot = document.createElementNS(NS, 'circle');
  dot.setAttribute('cx', '2.6');
  dot.setAttribute('cy', '2.6');
  dot.setAttribute('r', '1.05');
  svg.appendChild(dot);

  wrap.appendChild(svg);
  document.body.appendChild(wrap);

  /* 光标尖角在 (3.2, 3.2)（26 单位的画布），换算到实际像素盒 */
  var TIP = 2.6 / 26 * wrap.offsetWidth;
  var tx = -200, ty = -200;   // 目标
  var cx = -200, cy = -200;   // 当前
  var tilt = 0, tiltT = 0;
  var hot = false, down = false, shown = false, textMode = false;
  var raf = 0;

  function paint() {
    wrap.style.transform =
      'translate3d(' + (cx - TIP).toFixed(2) + 'px,' + (cy - TIP).toFixed(2) + 'px,0)' +
      ' rotate(' + tilt.toFixed(2) + 'deg) scale(' + (down ? 0.88 : hot ? 1.12 : 1) + ')';
  }

  function loop() {
    raf = 0;
    var k = 0.45;
    var dx = tx - cx, dy = ty - cy;
    cx += dx * k;
    cy += dy * k;
    tilt += (tiltT - tilt) * 0.2;
    paint();
    if (Math.abs(dx) > 0.15 || Math.abs(dy) > 0.15 || Math.abs(tiltT - tilt) > 0.15) {
      raf = requestAnimationFrame(loop);
    }
  }

  function kick() { if (!raf) raf = requestAnimationFrame(loop); }

  document.addEventListener('mousemove', function (e) {
    if (!shown) {
      shown = true;
      cx = e.clientX; cy = e.clientY;
      wrap.classList.add('is-on');
    }
    /* 按位移方向给一点倾角，最多 ±9°，避免看起来像贴纸 */
    tiltT = Math.max(-5, Math.min(5, (e.clientX - tx) * 0.35));
    tx = e.clientX;
    ty = e.clientY;
    kick();
  }, { passive: true });

  document.addEventListener('pointerdown', function () { down = true; paint(); }, true);
  document.addEventListener('pointerup', function () { down = false; paint(); }, true);

  document.addEventListener('pointerover', function (e) {
    var t = e.target;
    if (!t || t.nodeType !== 1) return;
    var isText = !!(t.closest && t.closest(TEXT));
    if (isText !== textMode) {
      textMode = isText;
      wrap.classList.toggle('is-text', isText);
      document.documentElement.classList.toggle('cur3-text', isText);
    }
    var h = !!(t.closest && t.closest(HOT));
    if (h !== hot) {
      hot = h;
      wrap.classList.toggle('is-hot', h);
      paint();
    }
  }, { passive: true });

  document.addEventListener('mouseleave', function () {
    shown = false;
    wrap.classList.remove('is-on');
  });

  window.addEventListener('blur', function () {
    shown = false;
    wrap.classList.remove('is-on');
  });

  /* 光标类最后才挂，JS 半途出错也不会把系统指针一并吞掉 */
  document.documentElement.classList.add('has-cur3');
  paint();
})();