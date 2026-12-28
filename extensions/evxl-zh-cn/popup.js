/* EVXL 中文化 —— 弹窗逻辑 */
(function () {
  'use strict';

  var STORAGE_KEY = 'evxl_zh_enabled';
  var toggle = document.getElementById('toggle');
  var pluginState = document.getElementById('pluginState');
  var pageState = document.getElementById('pageState');

  var enabled = true;

  function render() {
    toggle.setAttribute('aria-checked', enabled ? 'true' : 'false');
    toggle.setAttribute('aria-label', enabled ? '关闭中文界面' : '启用中文界面');
    if (enabled) {
      pluginState.textContent = '已启用';
      pluginState.className = 'value ok';
    } else {
      pluginState.textContent = '已关闭';
      pluginState.className = 'value off';
    }
    if (!enabled) {
      pageState.textContent = '已恢复英文';
      pageState.className = 'value off';
    }
  }

  function isEvxl(url) {
    return /^https:\/\/(beta\.)?(www\.)?evxl\.app\//.test(url || '');
  }

  function refreshPage() {
    if (typeof chrome === 'undefined' || !chrome.tabs) {
      pageState.textContent = '未在 evxl 站点';
      pageState.className = 'value warn';
      return;
    }
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      var tab = tabs && tabs[0];
      if (!tab || !isEvxl(tab.url)) {
        pageState.textContent = '未在 evxl 站点';
        pageState.className = 'value warn';
        return;
      }
      try {
        chrome.tabs.sendMessage(tab.id, { type: 'EVXL_ZH_STATUS' }, function (res) {
          if (chrome.runtime.lastError || !res) {
            pageState.textContent = enabled ? '请刷新页面生效' : '已恢复英文';
            pageState.className = enabled ? 'value warn' : 'value off';
            return;
          }
          if (!enabled) {
            pageState.textContent = '已恢复英文';
            pageState.className = 'value off';
          } else if (res.count > 0) {
            pageState.textContent = '已汉化（' + res.count + ' 处）';
            pageState.className = 'value ok';
          } else {
            pageState.textContent = '已启用，等待内容加载';
            pageState.className = 'value';
          }
        });
      } catch (e) {
        pageState.textContent = '请刷新页面生效';
        pageState.className = 'value warn';
      }
    });
  }

  function save(v) {
    var o = {};
    o[STORAGE_KEY] = !!v;
    try {
      chrome.storage.local.set(o);
    } catch (e) { /* ignore */ }
  }

  toggle.addEventListener('click', function () {
    enabled = !enabled;
    save(enabled);
    render();
    refreshPage();
  });

  try {
    chrome.storage.local.get(STORAGE_KEY, function (res) {
      enabled = !(res && res[STORAGE_KEY] === false);
      render();
      refreshPage();
    });
  } catch (e) {
    render();
    refreshPage();
  }
})();