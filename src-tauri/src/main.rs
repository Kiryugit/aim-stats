#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod plugin;
mod proxy;
mod stats;

/// 性能自检模块只在 perf-monitor feature 下存在，release 包里连符号都不编进去。
#[cfg(feature = "perf-monitor")]
mod monitor;

use std::sync::atomic::{AtomicBool, Ordering};

use tauri::menu::{CheckMenuItem, CheckMenuItemBuilder, MenuBuilder, MenuItem, MenuItemBuilder, SubmenuBuilder};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Emitter, Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_dialog::DialogExt;

const PORT_FROM: u16 = 18321;
const PORT_TO: u16 = 18340;

/* 关闭主窗口默认不是退出，而是「问一下」：前端弹对话框，再由它决定隐藏还是退出。
   真正退出时把这一位立起来，CloseRequested 才会放行。 */
static REAL_EXIT: AtomicBool = AtomicBool::new(false);

/* v1.34.27：窗口先以 visible(false) 创建，等前端首屏 DOM 画好 invoke ui_ready 才第一次 show。
   这一位只允许亮一次（ui_ready 与 6 秒兜底线程谁先到谁亮）。 */
static UI_SHOWN: AtomicBool = AtomicBool::new(false);

fn reveal_main(app: &tauri::AppHandle) {
    if UI_SHOWN.swap(true, Ordering::SeqCst) {
        return;
    }
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.set_focus();
        /* 窗口真正可见的这一刻，让前端把总览的 POWER-ON 从第一帧重播一遍 */
        let _ = w.emit("evxl:shown", ());
    }
}

/// 前端首屏渲染完毕（DOMContentLoaded → renderAll 之后）调用：把窗口亮出来。
#[tauri::command]
fn ui_ready(app: tauri::AppHandle) {
    reveal_main(&app);
}

fn show_main(app: &tauri::AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
        // 回到前台：前端据此恢复正常刷新频率
        let _ = w.emit("evxl:bg", false);
        // 窗口从托盘 / 最小化被叫回来 → 前端在总览时重播一次上电点检
        let _ = w.emit("evxl:shown", ());
    }
}

/* 托盘菜单里需要动态改字的几个句柄。
   状态不走灰色小字/双行标题：原生菜单没有可靠的双行布局，直接并进「打开面板」这一行，
   前端每次同步、读盘、训练清单变化时把文案推过来。 */
struct TrayHandles {
    open: MenuItem<tauri::Wry>,
    sync: MenuItem<tauri::Wry>,
    today: MenuItem<tauri::Wry>,
    monitor_local: CheckMenuItem<tauri::Wry>,
}

#[tauri::command]
fn tray_update(
    app: tauri::AppHandle,
    handles: tauri::State<'_, TrayHandles>,
    open: Option<String>,
    today: Option<String>,
    tooltip: Option<String>,
    syncing: Option<bool>,
) -> Result<(), String> {
    if let Some(v) = open {
        handles.open.set_text(v).map_err(|e| e.to_string())?;
    }
    if let Some(v) = today {
        handles.today.set_text(v).map_err(|e| e.to_string())?;
    }
    if let Some(v) = syncing {
        handles
            .sync
            .set_text(if v { "正在同步…" } else { "立即同步" })
            .map_err(|e| e.to_string())?;
        handles.sync.set_enabled(!v).map_err(|e| e.to_string())?;
    }
    if let Some(v) = tooltip {
        if let Some(tray) = app.tray_by_id("evxl-tray") {
            let _ = tray.set_tooltip(Some(v.as_str()));
        }
    }
    Ok(())
}

#[tauri::command]
fn tray_monitor_set(handles: tauri::State<'_, TrayHandles>, checked: bool) -> Result<(), String> {
    handles.monitor_local.set_checked(checked).map_err(|e| e.to_string())
}

#[tauri::command]
fn tray_notify(app: tauri::AppHandle, title: String, body: String) -> Result<(), String> {
    use tauri_plugin_notification::NotificationExt;
    app.notification()
        .builder()
        .title(title)
        .body(body)
        .show()
        .map_err(|e| e.to_string())
}

/// 把外链交给系统默认程序：http(s) 走浏览器，steam:// 走 Steam 客户端。
/// 只放行这三种协议，别的直接拒绝，避免被当成任意命令执行器。
#[tauri::command]
fn open_external(url: String) -> Result<(), String> {
    let u = url.trim();
    let ok = u.starts_with("https://") || u.starts_with("http://") || u.starts_with("steam://");
    if !ok {
        return Err(format!("不支持的协议: {u}"));
    }
    let mut command = std::process::Command::new("cmd");
    command.args(["/C", "start", "", u]);
    // GUI 进程 spawn console 程序会附带一个新控制台窗口，这里必须静默
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000);
    }
    command
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

/* 最小化同样走原生：本窗口样式是 WS_POPUP、没有 WS_MINIMIZEBOX，
   Tauri 的 minimize() 走系统命令通道时会被忽略 —— 命令返回 Ok，窗口却纹丝不动
   （实测 IsIconic 一直 false，而原生 ShowWindow(SW_MINIMIZE) 立刻生效）。 */
#[tauri::command]
fn win_minimize(window: tauri::WebviewWindow) -> Result<(), String> {
    #[cfg(windows)]
    {
        let h = window.hwnd().map_err(|e| e.to_string())?;
        unsafe { win32::ShowWindow(h.0 as isize, win32::SW_MINIMIZE) };
        Ok(())
    }
    #[cfg(not(windows))]
    {
        window.minimize().map_err(|e| e.to_string())
    }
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

/* 关到托盘：窗口藏起来但进程留着，Rust 侧的本地服务继续跑，
   前端把轮询降到低频（见 evxl:bg 事件），下次点托盘图标回来时立刻补一次。 */
#[tauri::command]
fn win_hide(window: tauri::WebviewWindow) -> Result<(), String> {
    window.hide().map_err(|e| e.to_string())?;
    let _ = window.emit("evxl:bg", true);
    Ok(())
}

/* 真退出：先立旗再 exit，否则会被自己的 CloseRequested 拦下来。 */
#[tauri::command]
fn win_quit(app: tauri::AppHandle) {
    REAL_EXIT.store(true, Ordering::SeqCst);
    app.exit(0);
}

/* 重新启动：先立旗跳过关闭确认，再走 Tauri 的 restart 流程。
   只重建进程，不碰 localStorage / stats 目录，界面偏好和采集记录会保留。 */
#[tauri::command]
fn app_restart(app: tauri::AppHandle) {
    REAL_EXIT.store(true, Ordering::SeqCst);
    app.request_restart();
}

/* 让用户自己指 stats 文件夹。
   只在 Rust 侧调系统对话框，不给 JS 开 dialog 权限 —— 前端永远只能拿到字符串路径。
   spawn_blocking：对话框是阻塞的模态循环，放 IPC 线程上会把整个窗口的调用一起卡住。 */
#[tauri::command]
async fn pick_stats_dir(app: tauri::AppHandle) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (tx, rx) = std::sync::mpsc::channel();
        app.dialog()
            .file()
            .set_title("选择 Kovaak 的 stats 文件夹")
            .pick_folder(move |p| {
                let _ = tx.send(p);
            });
        rx.recv()
            .ok()
            .flatten()
            .and_then(|p| p.as_path().map(|x| x.display().to_string()))
    })
    .await
    .map_err(|e| e.to_string())
}

/* 无边框窗口的原生拖动。
   为什么不用 window.start_dragging()：它在 Windows 上走的是「向自己发
   WM_NCLBUTTONDOWN + HTCAPTION」，这条路要求窗口本身带系统标题栏。本应用
   decorations(false) 建出来的样式是 0x94000000（WS_POPUP | WS_VISIBLE），
   消息发出去系统不进移动循环、立刻返回，于是命令返回 Ok 却什么也没发生
   —— 实测按住拖拽带时 mousemove 照常到达页面、窗口坐标一动不动，同一路径的
   unmaximize 却生效，说明命令确实执行了，只是拖动那一步无效。
   所以自己跟指针：确认指针真的挪开 3px 之后（单击不算拖，免得和双击最大化打架），
   每 8ms 读一次光标，按起始偏移把窗口摆过去，松开左键即停。
   坐标全用物理像素（GetCursorPos / outer_position 同一套），缩放比例不影响。 */
#[cfg(windows)]
mod win32 {
    #[repr(C)]
    pub struct Point {
        pub x: i32,
        pub y: i32,
    }
    #[link(name = "user32")]
    extern "system" {
        pub fn GetCursorPos(p: *mut Point) -> i32;
        pub fn GetAsyncKeyState(vk: i32) -> i16;
        pub fn ShowWindow(h: isize, cmd: i32) -> i32;
    }
    pub const VK_LBUTTON: i32 = 0x01;
    pub const SW_MINIMIZE: i32 = 6;
}

#[cfg(windows)]
fn cursor_pos() -> Option<(i32, i32)> {
    let mut p = win32::Point { x: 0, y: 0 };
    if unsafe { win32::GetCursorPos(&mut p) } == 0 {
        None
    } else {
        Some((p.x, p.y))
    }
}

#[cfg(windows)]
fn drag_loop(window: tauri::WebviewWindow) {
    use std::time::Duration;
    let Some((cx, cy)) = cursor_pos() else { return };

    // 先等指针挪开：单击标题条（比如双击的前一下）不应该把窗口扯走或触发还原
    let mut moved = false;
    for _ in 0..130 {
        if unsafe { win32::GetAsyncKeyState(win32::VK_LBUTTON) } >= 0 {
            return;
        }
        if let Some((qx, qy)) = cursor_pos() {
            if (qx - cx).abs() + (qy - cy).abs() >= 3 {
                moved = true;
                break;
            }
        }
        std::thread::sleep(Duration::from_millis(6));
    }
    if !moved {
        return;
    }

    let mut origin = match window.outer_position() {
        Ok(v) => v,
        Err(_) => return,
    };

    /* 最大化时先还原，并让指针按原来的横向比例仍落在标题条上 ——
       否则窗口会从左上角蹦出来，手感跟系统标题栏差太远 */
    if window.is_maximized().unwrap_or(false) {
        let before = window.outer_size().unwrap_or_default();
        let _ = window.unmaximize();
        std::thread::sleep(Duration::from_millis(100));
        if let Ok(after) = window.outer_size() {
            let fx = if before.width > 0 {
                ((cx - origin.x) as f64 / before.width as f64).clamp(0.0, 1.0)
            } else {
                0.5
            };
            let nx = cx - (after.width as f64 * fx) as i32;
            let ny = cy - 14;
            let _ = window.set_position(tauri::PhysicalPosition::new(nx, ny));
            std::thread::sleep(Duration::from_millis(50));
        }
        origin = match window.outer_position() {
            Ok(v) => v,
            Err(_) => return,
        };
    }

    loop {
        // 高位置 1 表示按下；>=0 即已松开，收工
        if unsafe { win32::GetAsyncKeyState(win32::VK_LBUTTON) } >= 0 {
            break;
        }
        let Some((qx, qy)) = cursor_pos() else { break };
        let nx = origin.x + (qx - cx);
        let ny = origin.y + (qy - cy);
        if window
            .set_position(tauri::PhysicalPosition::new(nx, ny))
            .is_err()
        {
            break;
        }
        std::thread::sleep(Duration::from_millis(8));
    }
}

#[tauri::command]
fn win_drag(window: tauri::WebviewWindow) -> Result<(), String> {
    #[cfg(windows)]
    {
        let w = window.clone();
        std::thread::spawn(move || drag_loop(w));
        Ok(())
    }
    #[cfg(not(windows))]
    {
        window.start_dragging().map_err(|e| e.to_string())
    }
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
      if (sameOrigin && (abs.pathname.indexOf('/api') === 0 || abs.pathname.indexOf('/kvk') === 0 || abs.pathname.indexOf('/local/') === 0)) {{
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
                let _ = w.emit("evxl:shown", ());
            }
        }))
        .plugin(
            /* v1.34.27：不保存/恢复「可见性」——窗口要等前端 ui_ready 才亮，
               否则插件会在窗口创建时按上次的 visible=true 直接 show()，又变回先出空窗。 */
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(
                    tauri_plugin_window_state::StateFlags::all()
                        & !tauri_plugin_window_state::StateFlags::VISIBLE,
                )
                .build(),
        )
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init());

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
            win_hide,
            win_quit,
            app_restart,
            win_drag,
            ui_ready,
            pick_stats_dir,
            tray_update,
            tray_monitor_set,
            tray_notify,
            plugin::plugin_status,
            plugin::plugin_install,
            plugin::plugin_open_extensions,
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
        win_hide,
        win_quit,
        app_restart,
        win_drag,
        ui_ready,
        pick_stats_dir,
        tray_update,
        tray_monitor_set,
        tray_notify,
        plugin::plugin_status,
        plugin::plugin_install,
        plugin::plugin_open_extensions
    ]);

    builder
        /* 点右上角 X / Alt+F4 都不直接退出：拦下来问一句。
           前端弹自己的对话框（不走系统 MessageBox，才不会跟暗色界面打架）。 */
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" && !REAL_EXIT.load(Ordering::SeqCst) {
                    api.prevent_close();
                    let _ = window.emit("evxl:close-ask", ());
                    let _ = window.set_focus();
                }
            }
        })
        .setup(move |app| {
            let mut builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("EVXL · Kovaak's Player Ratings")
                .inner_size(1440.0, 900.0)
                .min_inner_size(1024.0, 700.0)
                .resizable(true)
                // 去掉系统标题栏，让应用自己的顶栏充当标题栏；shadow 保留边缘阴影与拉伸热区
                .decorations(false)
                .shadow(true)
                // v1.34.26：窗口与 WebView2 的默认底色都设成黑青底（--m-ink #050708）。
                // 不设的话 WebView2 在首帧之前默认刷白，启动会看到一大块白屏。
                .background_color(tauri::window::Color(5, 7, 8, 255))
                // v1.34.27：先藏着，等前端首屏画好调 ui_ready 再 show（不闪白也不亮黑窗）
                .visible(false)
                .initialization_script(script);
            // 诊断用：设 EVXL_DEBUG_PORT 才开 WebView2 远程调试，正常启动不受影响
            if let Ok(p) = std::env::var("EVXL_DEBUG_PORT") {
                if !p.trim().is_empty() {
                    let args: &'static str =
                        Box::leak(format!("--remote-debugging-port={}", p.trim()).into_boxed_str());
                    builder = builder.additional_browser_args(args);
                }
            }
            // 窗口先不 build：托盘菜单和 TrayHandles 要先准备好，
            // 否则 WebView 里的前端可能抢在 manage 之前调用 tray_monitor_set/tray_update。

            /* 托盘：关掉窗口之后还能从这儿回来。
               首层只放 6 项：状态并进「打开面板」，训练进度并进「今日训练」，
               唯一的二级菜单是「监视」，重启/退出沉底。
               原生菜单不做双行状态头，也不自绘颜色 —— 详细数字走 tooltip。 */
            let open_i = MenuItemBuilder::with_id("open", "打开面板 · 启动中").build(app)?;
            let sync_i = MenuItemBuilder::with_id("sync", "立即同步").build(app)?;
            let today_i = MenuItemBuilder::with_id("today", "今日训练").build(app)?;
            let restart_i = MenuItemBuilder::with_id("restart", "重新启动").build(app)?;
            let quit_i = MenuItemBuilder::with_id("quit", "退出 EVXL").build(app)?;
            let monitor_local_i =
                CheckMenuItemBuilder::with_id("monitor-local", "本地 Stats 新 PB")
                    .checked(false)
                    .build(app)?;
            let monitor_sub = SubmenuBuilder::with_id(app, "monitor", "监视")
                .item(&monitor_local_i)
                .build()?;
            let menu = MenuBuilder::new(app)
                .item(&open_i)
                .item(&sync_i)
                .item(&today_i)
                .separator()
                .item(&monitor_sub)
                .separator()
                .item(&restart_i)
                .item(&quit_i)
                .build()?;
            // 动态改字需要句柄；先交给 state，命令和菜单事件共用同一份
            app.manage(TrayHandles {
                open: open_i.clone(),
                sync: sync_i.clone(),
                today: today_i.clone(),
                monitor_local: monitor_local_i.clone(),
            });
            let icon = tauri::image::Image::from_bytes(include_bytes!("../icons/32x32.png"))?;
            let _tray = TrayIconBuilder::with_id("evxl-tray")
                .icon(icon)
                .tooltip("EVXL Dashboard · 启动中")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, ev| match ev.id().as_ref() {
                    "open" => show_main(app),
                    "sync" => {
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.emit("evxl:sync-now", ());
                        }
                    }
                    "today" => {
                        show_main(app);
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.emit("evxl:goto", "train");
                        }
                    }
                    "monitor-local" => {
                        let checked = app
                            .state::<TrayHandles>()
                            .monitor_local
                            .is_checked()
                            .unwrap_or(true);
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.emit("evxl:tray-monitor", checked);
                        }
                    }
                    "restart" => {
                        /* 窗口藏在托盘里时先把面板叫回来，让用户在界面里确认；
                           真正的重启由前端 invoke app_restart 执行。 */
                        show_main(app);
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.emit("evxl:restart-ask", ());
                        }
                    }
                    "quit" => {
                        REAL_EXIT.store(true, Ordering::SeqCst);
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, ev| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = ev
                    {
                        show_main(tray.app_handle());
                    }
                })
                .build(app)?;

            // 托盘和 TrayHandles 已就绪，再创建 WebView；前端首轮 invoke 不会抢跑。
            let win = builder.build()?;
            // builder 上的 decorations(false) 在本机 Windows 上没被采纳，创建完再落一次才真正去掉标题栏
            let _ = win.set_decorations(false);
            /* 兜底：前端 6 秒内没来得及调 ui_ready（脚本异常等）也要把窗口亮出来，不能一直藏着 */
            let fallback_handle = win.app_handle().clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_millis(6000));
                reveal_main(&fallback_handle);
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("启动失败");
}