/* ==================================================================
   自绘光标：实心圆角箭头 + 一圈辉光（对标豆包虚拟电脑里那颗）
   ------------------------------------------------------------------
   形状用一条闭合路径画尖 + 尾巴，再靠 stroke-linejoin: round 加粗描边
   把转角磨圆——比手写贝塞尔更好调，改一个 stroke-width 就能从"刀片"
   到"圆头"之间滑动。

   颜色只读 CSS 变量 --cur-color（由 app.js 的 applyCursor() 写入），
   开关读 documentElement.dataset.cur。绘制端不认识任何业务字段，
   换色、开关都不需要重建元素。

   逃生口：localStorage['evxl.cursor']='0' 或 URL 加 ?nocursor。
   ================================================================== */
(function () {
  'use strict';

  var mq = window.matchMedia ? window.matchMedia.bind(window) : null;
  if (!mq) return;
  if (!mq('(pointer: fine)').matches) return;
  if (/[?&]nocursor\b/.test(location.search)) return;
  try {
    if (localStorage.getItem('evxl.cursor') === '0') return;
  } catch (e) {}

  var HOT = 'a,button,.tab,.chip,.set-nav-i,.set-tool,.ar-row,.am-row,.tr-row,.dp-row,tr,[role="tab"],[role="button"]';
  var TEXT = 'input,textarea,select,[contenteditable="true"]';

  var NS = 'http://www.w3.org/2000/svg';
  var wrap = document.createElement('div');
  wrap.id = 'cur3';
  wrap.setAttribute('aria-hidden', 'true');

  var svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'cur-line');
  svg.setAttribute('viewBox', '0 0 32 32');

  var path = document.createElementNS(NS, 'path');
  path.setAttribute('d', 'M2.2 2.2 L2.2 24.4 L8.9 18.9 L12.3 27.1 L16 25.5 L12.8 17.4 L21.3 16.3 Z');
  svg.appendChild(path);

  wrap.appendChild(svg);
  document.body.appendChild(wrap);

  /* 尖角在 (2.2, 2.2)，位移要减掉这个偏移 */
  var TIP = 2.2 / 32 * wrap.offsetWidth;
  var tx = -200, ty = -200, cx = -200, cy = -200;
  var tilt = 0, tiltT = 0;
  var hot = false, down = false, shown = false, textMode = false;
  var raf = 0;

  function scale() { return down ? 0.92 : hot ? 1.1 : 1; }
  function paint() {
    wrap.style.transform =
      'translate3d(' + (cx - TIP).toFixed(2) + 'px,' + (cy - TIP).toFixed(2) + 'px,0)' +
      ' rotate(' + tilt.toFixed(2) + 'deg) scale(' + scale() + ')';
  }

  function loop() {
    raf = 0;
    var dx = tx - cx, dy = ty - cy;
    cx += dx * 0.55;
    cy += dy * 0.55;
    tilt += (tiltT - tilt) * 0.22;
    paint();
    if (Math.abs(dx) > 0.12 || Math.abs(dy) > 0.12 || Math.abs(tiltT - tilt) > 0.12) {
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
    /* 按横向速度给一点倾角，最多 ±6°，让快速甩动时有一点"跟随"的实感 */
    tiltT = Math.max(-6, Math.min(6, (e.clientX - tx) * 0.32));
    tx = e.clientX; ty = e.clientY;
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

  /* 光标类最后才挂：JS 半途出错也不会把系统指针一起吞掉 */
  document.documentElement.classList.add('has-cur3');
  paint();
})();