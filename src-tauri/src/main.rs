#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod proxy;

use tauri::{WebviewUrl, WebviewWindowBuilder};

const PORT_FROM: u16 = 18321;
const PORT_TO: u16 = 18340;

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
    let script = format!(
        r#"(() => {{
  const BASE = 'http://127.0.0.1:{port}';
  const orig = window.fetch.bind(window);
  window.fetch = function (input, init) {{
    try {{
      const raw = typeof input === 'string' ? input : (input && input.url) || '';
      const abs = new URL(raw, location.href);
      const sameOrigin = abs.origin === location.origin || location.origin === 'null';
      if (sameOrigin && abs.pathname.indexOf('/api') === 0) {{
        return orig(BASE + abs.pathname + abs.search, init);
      }}
    }} catch (e) {{}}
    return orig(input, init);
  }};
  window.__EVXL_DESKTOP__ = {{ port: {port}, direct: true }};
}})();"#,
        port = port
    );
    let script: &'static str = Box::leak(script.into_boxed_str());

    tauri::Builder::default()
        .setup(move |app| {
            let mut builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("EVXL · Kovaak's Player Ratings")
                .inner_size(1440.0, 900.0)
                .min_inner_size(1024.0, 700.0)
                .resizable(true)
                .initialization_script(script);
            // 诊断用：设 EVXL_DEBUG_PORT 才开 WebView2 远程调试，正常启动不受影响
            if let Ok(port) = std::env::var("EVXL_DEBUG_PORT") {
                if !port.trim().is_empty() {
                    let args: &'static str =
                        Box::leak(format!("--remote-debugging-port={}", port.trim()).into_boxed_str());
                    builder = builder.additional_browser_args(args);
                }
            }
            builder.build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("启动失败");
}