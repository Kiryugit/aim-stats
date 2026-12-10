#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod proxy;

/// 性能自检模块只在 perf-monitor feature 下存在，release 包里连符号都不编进去。
#[cfg(feature = "perf-monitor")]
mod monitor;

use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

const PORT_FROM: u16 = 18321;
const PORT_TO: u16 = 18340;

/// 把外链交给系统默认程序：http(s) 走浏览器，steam:// 走 Steam 客户端。
/// 只放行这三种协议，别的直接拒绝，避免被当成任意命令执行器。
#[tauri::command]
fn open_external(url: String) -> Result<(), String> {
    let u = url.trim();
    let ok = u.starts_with("https://") || u.starts_with("http://") || u.starts_with("steam://");
    if !ok {
        return Err(format!("不支持的协议: {u}"));
    }
    std::process::Command::new("cmd")
        .args(["/C", "start", "", u])
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn win_minimize(window: tauri::WebviewWindow) -> Result<(), String> {
    window.minimize().map_err(|e| e.to_string())
}

#[tauri::command]
fn win_toggle_max(window: tauri::WebviewWindow) -> Result<(), String> {
    if window.is_maximized().unwrap_or(false) {
        window.unmaximize().map_err(|e| e.to_string())
    } else {
        window.maximize().map_err(|e| e.to_string())
    }
}

#[tauri::command]
fn win_close(window: tauri::WebviewWindow) -> Result<(), String> {
    window.close().map_err(|e| e.to_string())
}

#[tauri::command]
fn win_drag(window: tauri::WebviewWindow) -> Result<(), String> {
    /* 最大化时 Windows 不允许直接拖（窗口没有可画的位置），系统标题栏的做法是
       先还原、再接着拖。这里对齐同一手感，否则用户按在标题条上毫无反应。 */
    if window.is_maximized().unwrap_or(false) {
        let _ = window.unmaximize();
    }
    window.start_dragging().map_err(|e| e.to_string())
}

fn main() {
    let (listener, port) = match proxy::bind_any(PORT_FROM, PORT_TO) {
        Some(v) => v,
        None => {
            eprintln!("[evxl] 本地反代端口全部占用，退出");
            return;
        }
    };
    proxy::serve(listener);

    // 前端零改动：只在页面加载前把「同源 + /api」的 fetch 指向本地反代。
    // 另外把外链点击拦下来交给系统浏览器（WebView 里直接跳会顶掉整个应用界面）。
    let script = format!(
        r#"(() => {{
  const BASE = 'http://127.0.0.1:{port}';
  const orig = window.fetch.bind(window);
  window.fetch = function (input, init) {{
    try {{
      const raw = typeof input === 'string' ? input : (input && input.url) || '';
      const abs = new URL(raw, location.href);
      const sameOrigin = abs.origin === location.origin || location.origin === 'null';
      if (sameOrigin && (abs.pathname.indexOf('/api') === 0 || abs.pathname.indexOf('/kvk') === 0)) {{
        return orig(BASE + abs.pathname + abs.search, init);
      }}
    }} catch (e) {{}}
    return orig(input, init);
  }};

  const openOut = (href) => {{
    try {{
      const invoke = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke;
      if (invoke) {{ invoke('open_external', {{ url: href }}); return true; }}
    }} catch (e) {{}}
    return false;
  }};

  window.__EVXL_OPEN_EXTERNAL__ = openOut;

  const isExternal = (href) => {{
    try {{
      const abs = new URL(href, location.href);
      if (abs.protocol === 'steam:') return true;
      if (abs.protocol !== 'http:' && abs.protocol !== 'https:') return false;
      return abs.origin !== location.origin;
    }} catch (e) {{ return false; }}
  }};

  document.addEventListener('click', (ev) => {{
    if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey) return;
    const a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
    if (!a) return;
    const href = a.getAttribute('href') || '';
    if (!href || href.charAt(0) === '#' || href.indexOf('javascript:') === 0) return;
    if (isExternal(href) && openOut(new URL(href, location.href).href)) {{
      ev.preventDefault();
      ev.stopPropagation();
    }}
  }}, true);

  window.open = function (href) {{
    if (href && openOut(String(href))) return null;
    return null;
  }};

  window.__EVXL_DESKTOP__ = {{ port: {port}, direct: true }};
}})();"#,
        port = port
    );
    let script: &'static str = Box::leak(script.into_boxed_str());

    let builder = tauri::Builder::default()
        // 单实例必须第一个注册：第二个实例把老窗口顶到前面然后自己退出，
        // 免得两个进程抢同一个端口、同时写 localStorage。
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_window_state::Builder::default().build());

    // 两条 handler 二选一，不是运行时判空：没开 feature 时前端根本不存在这几个命令，
    // 也就没有任何性能采集代码进入二进制。
    #[cfg(feature = "perf-monitor")]
    let builder = builder
        .manage(monitor::Monitor::new())
        .invoke_handler(tauri::generate_handler![
            open_external,
            win_minimize,
            win_toggle_max,
            win_close,
            win_drag,
            monitor::perf_ready,
            monitor::perf_start,
            monitor::perf_stop
        ]);
    #[cfg(not(feature = "perf-monitor"))]
    let builder = builder.invoke_handler(tauri::generate_handler![
        open_external,
        win_minimize,
        win_toggle_max,
        win_close,
        win_drag
    ]);

    builder
        .setup(move |app| {
            let mut builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("EVXL · Kovaak's Player Ratings")
                .inner_size(1440.0, 900.0)
                .min_inner_size(1024.0, 700.0)
                .resizable(true)
                // 去掉系统标题栏，让应用自己的顶栏充当标题栏；shadow 保留边缘阴影与拉伸热区
                .decorations(false)
                .shadow(true)
                .initialization_script(script);
            // 诊断用：设 EVXL_DEBUG_PORT 才开 WebView2 远程调试，正常启动不受影响
            if let Ok(p) = std::env::var("EVXL_DEBUG_PORT") {
                if !p.trim().is_empty() {
                    let args: &'static str =
                        Box::leak(format!("--remote-debugging-port={}", p.trim()).into_boxed_str());
                    builder = builder.additional_browser_args(args);
                }
            }
            let win = builder.build()?;
            // builder 上的 decorations(false) 在本机 Windows 上没被采纳，创建完再落一次才真正去掉标题栏
            let _ = win.set_decorations(false);
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("启动失败");
}