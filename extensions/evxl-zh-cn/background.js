/* EVXL 中文化 —— 后台 Service Worker：首次安装时默认开启 */
chrome.runtime.onInstalled.addListener(function () {
  chrome.storage.local.get('evxl_zh_enabled', function (res) {
    if (!res || res.evxl_zh_enabled === undefined) {
      chrome.storage.local.set({ evxl_zh_enabled: true });
    }
  });
});