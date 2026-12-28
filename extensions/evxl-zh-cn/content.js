/* EVXL 中文化 —— DOM 翻译引擎（MV3 Content Script） */
(function () {
  'use strict';

  if (window.__EVXL_ZH_LOADED__) return;
  window.__EVXL_ZH_LOADED__ = true;

  var translateRaw = window.EVXL_ZH_TRANSLATE;
  if (typeof translateRaw !== 'function') return;
  var translateBlock = window.EVXL_ZH_TRANSLATE_BLOCK;

  var SKIP_TAGS = {
    SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, CODE: 1, PRE: 1, TEXTAREA: 1,
    KBD: 1, SAMP: 1, VAR: 1, IFRAME: 1, CANVAS: 1, OBJECT: 1, EMBED: 1
  };
  var ATTRS = ['placeholder', 'title', 'aria-label'];
  var XHTML = 'http://www.w3.org/1999/xhtml';
  var SVG_NS = 'http://www.w3.org/2000/svg';

  var enabled = true;
  var observer = null;
  var pendingRoots = new Set();
  var flushTimer = 0;
  var translatedCount = 0;

  // 文本节点记录：node -> { o: 原文, t: 译文 }
  var textRecords = new Map();
  // 属性记录：el -> { attr -> { o: 原文, t: 译文 } }
  var attrRecords = new Map();

  function isSvgContainer(el) {
    if (!el || el.nodeType !== 1 || el.namespaceURI !== SVG_NS) return false;
    var t = (el.tagName || '').toLowerCase();
    return t === 'svg' || t === 'g';
  }

  function isSkipped(el) {
    if (!el) return true;
    var ns = el.namespaceURI || '';
    if (ns === SVG_NS) {
      // SVG 图表里的 <text>/<tspan> 文案允许翻译，其余图形与定义节点保持原样
      var svgTag = (el.tagName || '').toLowerCase();
      if (svgTag !== 'text' && svgTag !== 'tspan') return true;
      var svgTr = el.getAttribute && el.getAttribute('translate');
      if (svgTr === 'no') return true;
      if (el.classList && el.classList.contains('notranslate')) return true;
      return false;
    }
    if (ns && ns !== XHTML) return true;
    if (SKIP_TAGS[el.tagName]) return true;
    if (el.isContentEditable) return true;
    var tr = el.getAttribute && el.getAttribute('translate');
    if (tr === 'no') return true;
    if (el.classList && el.classList.contains('notranslate')) return true;
    var lower = el.tagName.toLowerCase();
    if (lower === 'svg' || lower === 'math') return true;
    return false;
  }

  function inSkippedContext(el) {
    // 玩家用户名 / 头像字母等数据保持原样，避免把碰巧是英文单词的用户名翻译掉
    try {
      if (el && el.closest) {
        if (el.closest('.player-name, a[href^="/u/"] .name, a[href^="/u/"] .letters, .avatar .letters')) return true;
      }
    } catch (e) { /* ignore */ }
    // SVG 文本：只认它自己/祖先的 translate="no" 与 .notranslate，不把 <svg>/<g> 容器当跳过区
    if (el && el.namespaceURI === SVG_NS) {
      var svgCur = el;
      var svgDepth = 0;
      while (svgCur && svgDepth < 40) {
        var st = svgCur.getAttribute && svgCur.getAttribute('translate');
        if (st === 'no') return true;
        if (svgCur.classList && svgCur.classList.contains('notranslate')) return true;
        if ((svgCur.tagName || '').toLowerCase() === 'svg' || svgCur.namespaceURI !== SVG_NS) break;
        svgCur = svgCur.parentElement;
        svgDepth++;
      }
      return false;
    }
    var cur = el;
    var depth = 0;
    while (cur && depth < 80) {
      if (isSkipped(cur)) return true;
      if (cur === document.documentElement) break;
      cur = cur.parentElement;
      depth++;
    }
    return false;
  }

  function normBlockText(s) {
    return String(s).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function splitMathParagraph(el) {
    if (!el || el.nodeType !== 1 || el.tagName !== 'P') return null;
    var groups = [{ text: '', nodes: [] }];
    var mathCount = 0;
    var children = el.childNodes;
    for (var i = 0; i < children.length; i++) {
      var n = children[i];
      if (n.nodeType === 3) {
        var g = groups[groups.length - 1];
        g.text += n.nodeValue;
        g.nodes.push(n);
      } else if (n.nodeType === 1) {
        var cl = n.classList;
        if (cl && (cl.contains('katex') || cl.contains('katex-display'))) {
          mathCount++;
          groups.push({ text: '', nodes: [] });
        } else {
          // 段落中若含链接、强调等其它元素，不套用整段模板，交给普通翻译流程
          return null;
        }
      } else if (n.nodeType !== 8) {
        return null;
      }
    }
    if (!mathCount) return null;
    for (var j = 0; j < groups.length; j++) groups[j].text = normBlockText(groups[j].text);
    return groups;
  }

  function setRecordedText(node, out) {
    var cur = node.nodeValue;
    if (cur === out) return;
    var rec = textRecords.get(node);
    if (rec && rec.t === cur) {
      rec.t = out;
      node.nodeValue = out;
      return;
    }
    if (rec && rec.o !== cur) {
      rec.o = cur;
      rec.t = cur;
    }
    if (!rec) {
      textRecords.set(node, { o: cur, t: out });
      translatedCount++;
    } else {
      rec.t = out;
    }
    node.nodeValue = out;
  }

  function processBlockParagraph(el) {
    if (typeof translateBlock !== 'function' || !el || el.nodeType !== 1 || el.tagName !== 'P') return false;
    if (inSkippedContext(el.parentElement)) return false;
    var groups = splitMathParagraph(el);
    if (!groups) return false;
    var segs = groups.map(function (g) { return g.text; });
    var target = translateBlock(segs);
    if (!target || target.length !== groups.length) return false;
    var changed = false;
    for (var i = 0; i < groups.length; i++) {
      var nodes = groups[i].nodes;
      if (!nodes.length) continue;
      setRecordedText(nodes[0], target[i]);
      for (var j = 1; j < nodes.length; j++) setRecordedText(nodes[j], '');
      changed = true;
    }
    return changed;
  }

  function processBlocksIn(scope) {
    if (typeof translateBlock !== 'function' || !scope || !scope.querySelectorAll) return;
    if (scope.nodeType === 1 && scope.tagName === 'P') processBlockParagraph(scope);
    var ps = scope.querySelectorAll('p');
    for (var i = 0; i < ps.length; i++) {
      if (ps[i].querySelector && ps[i].querySelector('.katex')) processBlockParagraph(ps[i]);
    }
  }

  function processTextNode(node) {
    if (!node || node.nodeType !== 3) return;
    var parent = node.parentElement;
    if (!parent) return;
    if (inSkippedContext(parent)) return;
    var cur = node.nodeValue;
    if (!cur) return;
    var rec = textRecords.get(node);
    if (rec && rec.t === cur) return; // 是自己写入的译文
    if (rec && rec.o !== cur) {       // 站点更新了英文原文
      rec.o = cur;
      rec.t = cur;
    }
    var out = translateRaw(cur);
    if (out == null || out === cur) return;
    if (!rec) {
      textRecords.set(node, { o: cur, t: out });
      translatedCount++;
    } else {
      rec.t = out;
    }
    node.nodeValue = out;
  }

  function processAttr(el, attr) {
    var val;
    try { val = el.getAttribute(attr); } catch (e) { return; }
    if (!val) return;
    var rec = attrRecords.get(el);
    if (rec && rec[attr] && rec[attr].t === val) return;
    if (rec && rec[attr] && rec[attr].o !== val) {
      rec[attr].o = val;
      rec[attr].t = val;
    }
    var out = translateRaw(val);
    if (out == null || out === val) return;
    if (!rec) { rec = {}; attrRecords.set(el, rec); }
    if (!rec[attr]) {
      rec[attr] = { o: val, t: out };
      translatedCount++;
    } else {
      rec[attr].t = out;
    }
    try { el.setAttribute(attr, out); } catch (e) { /* ignore */ }
  }

  function processAttrsIn(scope) {
    if (!scope || !scope.querySelectorAll) return;
    var els = scope.querySelectorAll('[placeholder],[title],[aria-label],input[type=submit],input[type=button],input[type=reset]');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      // 元素自身即使是 TEXTAREA 等被跳过区域，其 placeholder / aria-label 仍可翻译
      if (inSkippedContext(el.parentElement)) continue;
      for (var j = 0; j < ATTRS.length; j++) {
        if (el.hasAttribute(ATTRS[j])) processAttr(el, ATTRS[j]);
      }
      if (el.tagName === 'INPUT') processAttr(el, 'value');
    }
  }

  function processRoot(root) {
    if (!root) return;
    if (root.nodeType === 3) {
      try {
        var textParentP = root.parentElement && root.parentElement.closest && root.parentElement.closest('p');
        if (textParentP) processBlockParagraph(textParentP);
      } catch (e) { /* ignore */ }
      processTextNode(root);
      return;
    }
    if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
    var scopeForAttrs;
    if (root.nodeType === 1) {
      // 先翻译元素自身属性（即使它是 TEXTAREA 等跳过标签），再决定是否遍历其子树
      if (!inSkippedContext(root.parentElement)) {
        for (var i = 0; i < ATTRS.length; i++) {
          if (root.hasAttribute(ATTRS[i])) processAttr(root, ATTRS[i]);
        }
        if (root.tagName === 'TITLE' && root.firstChild && root.firstChild.nodeType === 3) {
          processTextNode(root.firstChild);
        }
      }
      if (root.tagName !== 'P' && root.closest) {
        try {
          var elParentP = root.closest('p');
          if (elParentP) processBlockParagraph(elParentP);
        } catch (e) { /* ignore */ }
      }
      if (isSkipped(root) && !isSvgContainer(root)) return;
      scopeForAttrs = root;
    } else if (root.nodeType === 9 && root.documentElement) {
      scopeForAttrs = root.documentElement;
      for (var k = 0; k < ATTRS.length; k++) {
        if (root.documentElement.hasAttribute(ATTRS[k])) processAttr(root.documentElement, ATTRS[k]);
      }
    } else {
      scopeForAttrs = root;
    }
    processBlocksIn(scopeForAttrs);
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        if (n.nodeType === 1) {
          if (n.namespaceURI === SVG_NS) {
            var stag = (n.tagName || '').toLowerCase();
            if (stag === 'text' || stag === 'tspan') return isSkipped(n) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
            if (stag === 'svg' || stag === 'g') return NodeFilter.FILTER_SKIP;
            return NodeFilter.FILTER_REJECT;
          }
          return isSkipped(n) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var n;
    while ((n = walker.nextNode())) {
      if (n.nodeType === 3) processTextNode(n);
    }
    processAttrsIn(scopeForAttrs);
  }

  function flush() {
    flushTimer = 0;
    if (!enabled) { pendingRoots.clear(); return; }
    var roots = Array.from(pendingRoots);
    pendingRoots.clear();
    for (var i = 0; i < roots.length; i++) {
      try {
        if (roots[i].isConnected) processRoot(roots[i]);
      } catch (e) { /* 单个节点失败不影响其它节点 */ }
    }
    pruneRecords();
  }

  function scheduleFlush() {
    if (flushTimer) return;
    flushTimer = setTimeout(flush, 30);
  }

  function pruneRecords() {
    if (textRecords.size > 8000) {
      textRecords.forEach(function (rec, node) {
        if (!node.isConnected) textRecords.delete(node);
      });
    }
    if (attrRecords.size > 5000) {
      attrRecords.forEach(function (rec, el) {
        if (!el.isConnected) attrRecords.delete(el);
      });
    }
  }

  function onMutations(mutations) {
    if (!enabled) return;
    for (var i = 0; i < mutations.length; i++) {
      var m = mutations[i];
      if (m.type === 'characterData') {
        if (m.target && m.target.nodeType === 3) pendingRoots.add(m.target);
      } else if (m.type === 'attributes') {
        var t = m.target;
        if (!t || t.nodeType !== 1) continue;
        if (m.attributeName === 'value') {
          if (t.tagName === 'INPUT') processAttr(t, 'value');
        } else if (ATTRS.indexOf(m.attributeName) !== -1) {
          processAttr(t, m.attributeName);
        }
      } else if (m.type === 'childList') {
        for (var j = 0; j < m.addedNodes.length; j++) {
          var n = m.addedNodes[j];
          if (n.nodeType === 3 || n.nodeType === 1) pendingRoots.add(n);
        }
      }
    }
    if (pendingRoots.size) scheduleFlush();
  }

  function startObserver() {
    if (observer) return;
    observer = new MutationObserver(onMutations);
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['placeholder', 'title', 'aria-label', 'value']
    });
  }

  function stopObserver() {
    if (observer) { observer.disconnect(); observer = null; }
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = 0; }
    pendingRoots.clear();
  }

  function setLang(lang) {
    try { document.documentElement.lang = lang; } catch (e) { /* ignore */ }
  }

  function enable() {
    if (observer) return;
    enabled = true;
    setLang('zh-CN');
    processRoot(document.documentElement);
    startObserver();
  }

  function disable() {
    enabled = false;
    stopObserver();
    textRecords.forEach(function (rec, node) {
      try { if (node.isConnected) node.nodeValue = rec.o; } catch (e) { /* ignore */ }
    });
    textRecords.clear();
    attrRecords.forEach(function (rec, el) {
      if (!el.isConnected) return;
      Object.keys(rec).forEach(function (attr) {
        try { el.setAttribute(attr, rec[attr].o); } catch (e) { /* ignore */ }
      });
    });
    attrRecords.clear();
    translatedCount = 0;
    setLang('en');
  }

  /* ---------------- 与扩展弹窗 / 存储通信 ---------------- */
  var STORAGE_KEY = 'evxl_zh_enabled';

  function saveState(v) {
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        var o = {}; o[STORAGE_KEY] = !!v; chrome.storage.local.set(o);
      }
    } catch (e) { /* ignore */ }
  }

  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
      if (!msg || !msg.type) return;
      if (msg.type === 'EVXL_ZH_STATUS') {
        sendResponse({ enabled: enabled, count: translatedCount, lang: document.documentElement.lang });
      } else if (msg.type === 'EVXL_ZH_SET') {
        if (msg.enabled) { enable(); saveState(true); } else { disable(); saveState(false); }
        sendResponse({ enabled: enabled, count: translatedCount });
      }
      return true;
    });
  }

  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area !== 'local' || !changes[STORAGE_KEY]) return;
      var on = changes[STORAGE_KEY].newValue !== false;
      if (on) enable(); else disable();
    });
  }

  /* ---------------- 启动 ---------------- */
  function boot() {
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.get(STORAGE_KEY, function (res) {
          var on = !(res && res[STORAGE_KEY] === false);
          if (on) enable(); else { enabled = false; }
        });
        return;
      }
    } catch (e) { /* ignore */ }
    enable();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();