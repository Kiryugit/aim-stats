/* 浏览器汉化插件（EVXL 中文化）
 *
 * 插件本体打包在 exe 内：安装时把扩展源码解压到
 *   %LOCALAPPDATA%\EVXL-Dashboard\plugins\evxl-zh-cn
 * 并把预先签好固定 ID 的 CRX 写到同目录上级，再给本机已安装的 Edge / Chrome
 * 写 HKCU 外部扩展注册表。浏览器下次启动会加载它（Edge 可能要求用户在扩展页
 * 手动打开一次开关，这是浏览器对非商店扩展的限制，应用只如实显示状态与入口）。
 *
 * 状态检测直接读浏览器配置目录里的 Secure Preferences（扩展 entries），
 * 同时检查 HKCU 注册表，不修改任何浏览器配置文件，也不会和用户手动「加载已解压」
 * 的扩展重复安装。
 */
use serde::Serialize;
use std::fs;
use std::path::PathBuf;
use std::process::Command;

pub const EXT_ID: &str = "lioepjpgnkhpbkhoippjjflnfcnpgphg";
const EXT_NAME: &str = "EVXL 中文化";
const REG_EDGE: &str = "HKCU\\Software\\Microsoft\\Edge\\Extensions";
const REG_CHROME: &str = "HKCU\\Software\\Google\\Chrome\\Extensions";

static PLUGIN_FILES: &[(&str, &[u8])] = &[
    ("manifest.json", include_bytes!("../../extensions/evxl-zh-cn/manifest.json")),
    ("background.js", include_bytes!("../../extensions/evxl-zh-cn/background.js")),
    ("content.js", include_bytes!("../../extensions/evxl-zh-cn/content.js")),
    ("translator.js", include_bytes!("../../extensions/evxl-zh-cn/translator.js")),
    ("dict-ui.js", include_bytes!("../../extensions/evxl-zh-cn/dict-ui.js")),
    ("dict-pages.js", include_bytes!("../../extensions/evxl-zh-cn/dict-pages.js")),
    ("dict-legal.js", include_bytes!("../../extensions/evxl-zh-cn/dict-legal.js")),
    ("dict-extra.js", include_bytes!("../../extensions/evxl-zh-cn/dict-extra.js")),
    ("popup.html", include_bytes!("../../extensions/evxl-zh-cn/popup.html")),
    ("popup.css", include_bytes!("../../extensions/evxl-zh-cn/popup.css")),
    ("popup.js", include_bytes!("../../extensions/evxl-zh-cn/popup.js")),
    ("icons/icon16.png", include_bytes!("../../extensions/evxl-zh-cn/icons/icon16.png")),
    ("icons/icon32.png", include_bytes!("../../extensions/evxl-zh-cn/icons/icon32.png")),
    ("icons/icon48.png", include_bytes!("../../extensions/evxl-zh-cn/icons/icon48.png")),
    ("icons/icon128.png", include_bytes!("../../extensions/evxl-zh-cn/icons/icon128.png")),
];
static PLUGIN_CRX: &[u8] = include_bytes!("../../extensions/evxl-zh-cn.crx");
static PLUGIN_MANIFEST: &str = include_str!("../../extensions/evxl-zh-cn/manifest.json");

#[derive(Serialize, Clone)]
pub struct BrowserHit {
    pub browser: String,
    pub label: String,
    pub profile: String,
    pub id: String,
    pub enabled: bool,
    pub path: String,
}

#[derive(Serialize, Clone)]
pub struct PluginStatus {
    pub supported: bool,
    /// enabled | disabled | pending | files | none | unsupported
    pub state: String,
    pub installed: bool,
    pub enabled: bool,
    pub version: String,
    pub app_dir: String,
    pub browsers_present: Vec<String>,
    pub enabled_labels: Vec<String>,
    pub disabled_labels: Vec<String>,
    pub pending_labels: Vec<String>,
    pub registered: Vec<String>,
    pub browser_labels: Vec<String>,
    pub open_browser: Option<String>,
    pub open_id: Option<String>,
    pub hits: Vec<BrowserHit>,
}

struct BrowserDef {
    key: &'static str,
    label: &'static str,
    scheme: &'static str,
    registry_base: &'static str,
}

fn browser_defs() -> Vec<BrowserDef> {
    vec![
        BrowserDef {
            key: "edge",
            label: "Edge",
            scheme: "edge",
            registry_base: REG_EDGE,
        },
        BrowserDef {
            key: "chrome",
            label: "Chrome",
            scheme: "chrome",
            registry_base: REG_CHROME,
        },
    ]
}

fn local_appdata() -> Option<PathBuf> {
    std::env::var_os("LOCALAPPDATA").map(PathBuf::from)
}

fn user_data_dir(browser: &str) -> Option<PathBuf> {
    let base = local_appdata()?;
    match browser {
        "edge" => Some(base.join("Microsoft").join("Edge").join("User Data")),
        "chrome" => Some(base.join("Google").join("Chrome").join("User Data")),
        _ => None,
    }
}

fn exe_candidates(browser: &str) -> Vec<PathBuf> {
    let mut out = Vec::new();
    let pf = std::env::var_os("ProgramFiles").map(PathBuf::from);
    let pf86 = std::env::var_os("ProgramFiles(x86)").map(PathBuf::from);
    let local = local_appdata();
    match browser {
        "edge" => {
            if let Some(p) = pf86.as_ref() {
                out.push(p.join("Microsoft").join("Edge").join("Application").join("msedge.exe"));
            }
            if let Some(p) = pf.as_ref() {
                out.push(p.join("Microsoft").join("Edge").join("Application").join("msedge.exe"));
            }
            if let Some(p) = local.as_ref() {
                out.push(p.join("Microsoft").join("Edge").join("Application").join("msedge.exe"));
            }
        }
        "chrome" => {
            if let Some(p) = pf.as_ref() {
                out.push(p.join("Google").join("Chrome").join("Application").join("chrome.exe"));
            }
            if let Some(p) = pf86.as_ref() {
                out.push(p.join("Google").join("Chrome").join("Application").join("chrome.exe"));
            }
            if let Some(p) = local.as_ref() {
                out.push(p.join("Google").join("Chrome").join("Application").join("chrome.exe"));
            }
        }
        _ => {}
    }
    out
}

fn browser_exe(browser: &str) -> Option<PathBuf> {
    exe_candidates(browser).into_iter().find(|p| p.is_file())
}

fn any_exe_exists(browser: &str) -> bool {
    browser_exe(browser).is_some()
}

fn browser_available(browser: &str) -> bool {
    any_exe_exists(browser)
        || user_data_dir(browser).map(|p| p.is_dir()).unwrap_or(false)
}

fn plugin_dir() -> PathBuf {
    if let Some(base) = local_appdata() {
        return base.join("EVXL-Dashboard").join("plugins");
    }
    std::env::temp_dir().join("EVXL-Dashboard").join("plugins")
}

fn ext_version() -> String {
    serde_json::from_str::<serde_json::Value>(PLUGIN_MANIFEST)
        .ok()
        .and_then(|v| v.get("version").and_then(|x| x.as_str()).map(|s| s.to_string()))
        .unwrap_or_else(|| "1.0.3".to_string())
}

fn hide_window(cmd: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
}

fn reg_key_exists(browser: &BrowserDef) -> bool {
    #[cfg(not(windows))]
    {
        let _ = browser;
        return false;
    }
    #[cfg(windows)]
    {
        let key = format!("{}\\{}", browser.registry_base, EXT_ID);
        let mut cmd = Command::new("reg");
        cmd.args(["query", &key]);
        hide_window(&mut cmd);
        cmd.output().map(|o| o.status.success()).unwrap_or(false)
    }
}

fn reg_add(key: &str, value: &str, data: &str) -> Result<(), String> {
    let mut cmd = Command::new("reg");
    cmd.args(["add", key, "/v", value, "/t", "REG_SZ", "/d", data, "/f"]);
    hide_window(&mut cmd);
    let out = cmd.output().map_err(|e| format!("调用 reg 失败：{e}"))?;
    if out.status.success() {
        Ok(())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).trim().to_string())
    }
}

fn register_browser(browser: &BrowserDef, crx: &str) -> Result<(), String> {
    let key = format!("{}\\{}", browser.registry_base, EXT_ID);
    reg_add(&key, "path", crx)?;
    reg_add(&key, "version", &ext_version())?;
    Ok(())
}

fn path_matches(path: &str) -> bool {
    let low = path.to_lowercase();
    low.contains("evxl-zh-cn") || low.contains(EXT_ID)
}

fn scan_profile(dir: &PathBuf, profile: &str) -> Vec<BrowserHit> {
    let files = ["Secure Preferences", "Preferences"];
    let mut hits: Vec<BrowserHit> = Vec::new();
    for fname in files {
        let p = dir.join(fname);
        let Ok(text) = fs::read_to_string(&p) else { continue };
        let Ok(v) = serde_json::from_str::<serde_json::Value>(&text) else { continue };
        let Some(settings) = v.get("extensions").and_then(|e| e.get("settings")).and_then(|s| s.as_object()) else { continue };
        let mut found = Vec::new();
        for (id, entry) in settings {
            let manifest = entry.get("manifest");
            let name = manifest.and_then(|m| m.get("name")).and_then(|x| x.as_str()).unwrap_or("");
            let short = manifest.and_then(|m| m.get("short_name")).and_then(|x| x.as_str()).unwrap_or("");
            let path = entry.get("path").and_then(|x| x.as_str()).unwrap_or("");
            let ours = id == EXT_ID
                || name.contains(EXT_NAME)
                || short.contains("EVXL 汉化")
                || path_matches(path);
            if !ours {
                continue;
            }
            let disabled = entry
                .get("disable_reasons")
                .map(|d| match d {
                    serde_json::Value::Array(a) => !a.is_empty(),
                    serde_json::Value::Number(n) => n.as_i64().unwrap_or(0) != 0,
                    _ => false,
                })
                .unwrap_or(false)
                || entry
                    .get("state")
                    .and_then(|s| s.as_i64())
                    .map(|s| s == 0)
                    .unwrap_or(false);
            found.push(BrowserHit {
                browser: String::new(),
                label: String::new(),
                profile: profile.to_string(),
                id: id.clone(),
                enabled: !disabled,
                path: path.to_string(),
            });
        }
        if !found.is_empty() {
            hits = found;
            break;
        }
    }
    hits
}

fn scan_all_hits(browsers: &[BrowserDef]) -> Vec<BrowserHit> {
    let mut all: Vec<BrowserHit> = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for b in browsers {
        let Some(root) = user_data_dir(b.key) else { continue };
        let Ok(rd) = fs::read_dir(&root) else { continue };
        let mut profiles: Vec<PathBuf> = rd
            .filter_map(|e| e.ok())
            .map(|e| e.path())
            .filter(|p| {
                let Some(name) = p.file_name().and_then(|n| n.to_str()) else { return false };
                p.is_dir() && (name == "Default" || name.starts_with("Profile "))
            })
            .collect();
        profiles.sort();
        for prof in profiles {
            let Some(pname) = prof.file_name().and_then(|n| n.to_str()).map(|s| s.to_string()) else { continue };
            for mut h in scan_profile(&prof, &pname) {
                h.browser = b.key.to_string();
                h.label = b.label.to_string();
                let key = format!("{}|{}|{}", h.browser, h.profile, h.id);
                if seen.insert(key) {
                    all.push(h);
                }
            }
        }
    }
    all
}

#[tauri::command]
pub fn plugin_status() -> Result<PluginStatus, String> {
    let supported = cfg!(windows);
    let browsers = browser_defs();
    let present: Vec<String> = browsers
        .iter()
        .filter(|b| browser_available(b.key))
        .map(|b| b.key.to_string())
        .collect();
    let hits = if supported { scan_all_hits(&browsers) } else { Vec::new() };
    let enabled_labels: Vec<String> = {
        let mut v: Vec<String> = hits.iter().filter(|h| h.enabled).map(|h| h.label.clone()).collect();
        v.sort(); v.dedup(); v
    };
    let disabled_labels: Vec<String> = {
        let mut v: Vec<String> = hits.iter().filter(|h| !h.enabled).map(|h| h.label.clone()).collect();
        v.sort(); v.dedup(); v
    };
    let registered: Vec<String> = browsers
        .iter()
        .filter(|b| supported && browser_available(b.key) && reg_key_exists(b))
        .map(|b| b.label.to_string())
        .collect();
    let pending_labels: Vec<String> = registered
        .iter()
        .filter(|l| !enabled_labels.contains(l) && !disabled_labels.contains(l))
        .cloned()
        .collect();
    let base = plugin_dir();
    let unpacked_ok = base.join("evxl-zh-cn").join("manifest.json").is_file();
    let crx_ok = base.join("evxl-zh-cn.crx").is_file();
    let state = if !supported {
        "unsupported"
    } else if !enabled_labels.is_empty() {
        "enabled"
    } else if !disabled_labels.is_empty() {
        "disabled"
    } else if !pending_labels.is_empty() {
        "pending"
    } else if unpacked_ok && crx_ok {
        "files"
    } else {
        "none"
    };
    let installed = matches!(state, "enabled" | "disabled" | "pending");
    let enabled = state == "enabled";
    let (open_browser, open_id) = if let Some(h) = hits.iter().find(|h| h.enabled).or_else(|| hits.iter().find(|h| !h.enabled)) {
        (Some(h.browser.clone()), Some(h.id.clone()))
    } else if let Some(b) = browsers.iter().find(|b| registered.contains(&b.label.to_string())) {
        (Some(b.key.to_string()), Some(EXT_ID.to_string()))
    } else if let Some(b) = browsers.iter().find(|b| browser_available(b.key)) {
        (Some(b.key.to_string()), Some(EXT_ID.to_string()))
    } else {
        (None, None)
    };
    let browser_labels = {
        let mut v: Vec<String> = Vec::new();
        for h in &hits {
            if !v.contains(&h.label) { v.push(h.label.clone()); }
        }
        v
    };
    Ok(PluginStatus {
        supported,
        state: state.to_string(),
        installed,
        enabled,
        version: ext_version(),
        app_dir: base.to_string_lossy().to_string(),
        browsers_present: present,
        enabled_labels,
        disabled_labels,
        pending_labels,
        registered,
        browser_labels,
        open_browser,
        open_id,
        hits,
    })
}

fn extract_plugin() -> Result<PathBuf, String> {
    let base = plugin_dir();
    let ext_dir = base.join("evxl-zh-cn");
    fs::create_dir_all(&ext_dir).map_err(|e| format!("创建插件目录失败：{e}"))?;
    for (rel, bytes) in PLUGIN_FILES {
        let p = ext_dir.join(rel);
        if let Some(parent) = p.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("创建插件子目录失败：{e}"))?;
        }
        fs::write(&p, bytes).map_err(|e| format!("写入插件文件 {rel} 失败：{e}"))?;
    }
    let crx_path = base.join("evxl-zh-cn.crx");
    fs::write(&crx_path, PLUGIN_CRX).map_err(|e| format!("写入插件包失败：{e}"))?;
    Ok(crx_path)
}

#[tauri::command]
pub fn plugin_install() -> Result<PluginStatus, String> {
    if !cfg!(windows) {
        return Err("当前仅支持 Windows".to_string());
    }
    let crx_path = extract_plugin()?;
    let before = plugin_status()?;
    if before.enabled {
        return Ok(before);
    }
    let crx_str = crx_path.to_string_lossy().to_string();
    let browsers = browser_defs();
    for b in &browsers {
        if !browser_available(b.key) {
            continue;
        }
        let has_hit = before.hits.iter().any(|h| h.browser == b.key);
        let has_reg = reg_key_exists(b);
        /* 已有手动加载（enabled/disabled）且不是我们的注册表项时不重复注册，
           避免浏览器里出现两个「EVXL 中文化」。 */
        if has_reg || !has_hit {
            register_browser(b, &crx_str)?;
        }
    }
    plugin_status()
}

#[tauri::command]
pub fn plugin_open_extensions(browser: Option<String>, id: Option<String>) -> Result<(), String> {
    let defs = browser_defs();
    let target = browser
        .as_deref()
        .and_then(|k| defs.iter().find(|b| b.key == k))
        .or_else(|| defs.iter().find(|b| any_exe_exists(b.key)))
        .or_else(|| defs.iter().find(|b| browser_available(b.key)));
    let Some(b) = target else {
        return Err("未检测到 Edge 或 Chrome".to_string());
    };
    let Some(exe) = browser_exe(b.key) else {
        return Err(format!("未找到 {} 可执行文件", b.label));
    };
    let ext_id = id.unwrap_or_else(|| EXT_ID.to_string());
    let url = format!("{}://extensions/?id={}", b.scheme, ext_id);
    let mut cmd = Command::new(exe);
    cmd.arg(url);
    hide_window(&mut cmd);
    cmd.spawn().map(|_| ()).map_err(|e| format!("打开 {} 失败：{e}", b.label))
}