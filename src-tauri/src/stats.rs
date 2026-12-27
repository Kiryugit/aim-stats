// 本地 Kovaak 成绩直读（桌面端）。
// 与 lib/local-stats.js 同一口径：stats 目录下每局一个 CSV，文件名带时间，
// 取最近 800 个聚合出 best / last / plays / avg10 / 命中率 / TTK。
//
// 为什么放在 Rust 而不是继续用 node：exe 里没有 Node 运行时，
// 而 desktop 端页面 origin 是 tauri.localhost，浏览器本身读不到硬盘。
// 这里由主进程直接读盘，再经本地反代以 /local/stats 暴露给前端。

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::{Instant, SystemTime, UNIX_EPOCH};

/// 只解析最近这么多局：11546 个 CSV 全扫要几秒，日常校准只看近期的够用
const LIMIT: usize = 800;
/// 场记页的逐局表最多回传这么多条，避免把 800 行 CSV 全塞进 JSON
const RUN_LIMIT: usize = 120;
/// 签名没变就复用上次结果。游戏写盘是「每局一个新文件」，目录内容变化必然改签名
const SUFFIX: &str = " Stats.csv";
/// 单个 CSV 一般 2–6 KB，超过这个尺寸的当异常文件跳过
const MAX_FILE: u64 = 4 * 1024 * 1024;

#[derive(Clone, Debug)]
struct Sens {
    scale: String,
    h: f64,
    v: f64,
    dpi: f64,
}

#[derive(Clone, Debug)]
struct Scene {
    name: String,
    hash: String,
    best: f64,
    last: f64,
    last_at: String,
    plays: usize,
    today: usize,
    today_best: f64,
    sens: Option<Sens>,
    sum10: f64,
    n10: usize,
    avg10: f64,
    accuracy: f64,
    ttk: f64,
    done: bool,
}

/// 逐局记录：场记页的 RECORDS 用这一个数组，不再从 Scene 反推。
#[derive(Clone, Debug)]
struct Run {
    id: String,
    scene: String,
    at: String,
    score: f64,
    accuracy: f64,
    ttk: f64,
    done: bool,
    today: bool,
    sens: Option<Sens>,
}

/// 缓存：(签名, 生成时刻, 响应体)
static CACHE: OnceLock<Mutex<Option<(String, Instant, String)>>> = OnceLock::new();

/// 目录缓存：None = 还没定位过；Some(None) = 定位过但没找到。
/// 不能用 OnceLock —— 用户手动换目录后要能重算。
static DIR_CACHE: Mutex<Option<Option<PathBuf>>> = Mutex::new(None);

/// 读取进度。payload 在 HTTP 线程里跑，前端另开一个请求轮询这里。
#[derive(Clone)]
struct Progress {
    phase: &'static str,
    done: usize,
    total: usize,
    dir: String,
}

static PROGRESS: Mutex<Progress> = Mutex::new(Progress {
    phase: "idle",
    done: 0,
    total: 0,
    dir: String::new(),
});

fn set_progress(phase: &'static str, done: usize, total: usize, dir: &Path) {
    if let Ok(mut p) = PROGRESS.lock() {
        p.phase = phase;
        p.done = done;
        p.total = total;
        p.dir = dir.display().to_string().replace('\\', "/");
    }
}

/// 前端每 200ms 读一次，体量必须小
pub fn progress_json() -> String {
    let p = PROGRESS.lock().map(|x| x.clone()).unwrap_or(Progress {
        phase: "idle",
        done: 0,
        total: 0,
        dir: String::new(),
    });
    serde_json::json!({
        "ok": true,
        "phase": p.phase,
        "done": p.done,
        "total": p.total,
        "dir": p.dir,
    })
    .to_string()
}

/* ── 用户确认过的目录 ─────────────────────────────────────────────────
   先写 %APPDATA%\EVXL\local-stats.json（安装到 Program Files 时 exe 旁边不可写），
   写不进去才退到 exe 同级的 data/local-stats.json（便携版沿用旧位置）。 */
fn user_cfg_paths() -> Vec<PathBuf> {
    let mut out = Vec::new();
    if let Ok(appdata) = std::env::var("APPDATA") {
        if !appdata.trim().is_empty() {
            out.push(PathBuf::from(appdata).join("EVXL").join("local-stats.json"));
        }
    }
    if let Ok(p) = std::env::current_exe() {
        if let Some(dir) = p.parent() {
            out.push(dir.join("data/local-stats.json"));
        }
    }
    out
}

/// 读用户确认的路径（环境变量优先级最高，方便排障）
fn read_user_dir() -> Option<String> {
    if let Ok(v) = std::env::var("EVXL_STATS_DIR") {
        let v = v.trim().to_string();
        if !v.is_empty() {
            return Some(v);
        }
    }
    for cfg in user_cfg_paths() {
        let Ok(t) = fs::read_to_string(&cfg) else { continue };
        let Ok(v) = serde_json::from_str::<serde_json::Value>(&t) else { continue };
        if let Some(s) = v.get("statsPath").and_then(|x| x.as_str()) {
            if !s.trim().is_empty() {
                return Some(s.trim().to_string());
            }
        }
    }
    None
}

/// 保存用户选的目录，并让定位/解析缓存失效
pub fn save_dir(path: &str) -> Result<(), String> {
    let p = path.trim();
    if p.is_empty() {
        return Err("路径为空".into());
    }
    let pb = PathBuf::from(p);
    if !pb.is_dir() {
        return Err("这个文件夹不存在".into());
    }
    let body = serde_json::json!({ "statsPath": pb.display().to_string() }).to_string();
    let mut last_err = String::new();
    for cfg in user_cfg_paths() {
        if let Some(dir) = cfg.parent() {
            let _ = fs::create_dir_all(dir);
        }
        match fs::write(&cfg, &body) {
            Ok(_) => {
                invalidate(pb);
                return Ok(());
            }
            Err(e) => last_err = e.to_string(),
        }
    }
    Err(if last_err.is_empty() { "没有可写的配置位置".into() } else { last_err })
}

fn invalidate(dir: PathBuf) {
    if let Ok(mut g) = DIR_CACHE.lock() {
        *g = Some(Some(dir));
    }
    if let Ok(mut c) = CACHE.get_or_init(|| Mutex::new(None)).lock() {
        *c = None;
    }
}

/// 快速探测一个目录（只列目录、不解析 CSV），给设置页的「使用这个文件夹」用
pub fn probe(dir: Option<&str>) -> (u16, String) {
    let target = dir
        .map(|d| PathBuf::from(d.trim()))
        .filter(|p| p.is_dir())
        .or_else(locate);
    let Some(d) = target else {
        return (
            404,
            r#"{"ok":false,"hint":"没找到 stats 目录，请手动选择"}"#.to_string(),
        );
    };
    let (_, files, total) = list(&d);
    let newest = files.first().map(|(n, _)| n.clone()).unwrap_or_default();
    let body = serde_json::json!({
        "ok": true,
        "dir": d.display().to_string().replace('\\', "/"),
        "total": total,
        "newest": newest,
        "confirmed": read_user_dir().map(|x| x.replace('\\', "/")) == Some(d.display().to_string().replace('\\', "/")),
    })
    .to_string();
    (200, body)
}

/// KovaaK's 在不在跑：给侧栏那盏采集灯用。
/// 结果缓存 2.5 秒 —— 前端每 4 秒轮询一次，没必要每次都起一个 tasklist。
static KOVA_CACHE: OnceLock<Mutex<(Instant, bool)>> = OnceLock::new();

fn detect_kovaak() -> bool {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        use std::process::{Command, Stdio};
        /// CREATE_NO_WINDOW：不加这个，GUI 进程每起一次 tasklist 就会闪一个黑框 —— 用户看得见。
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        if let Ok(o) = Command::new("tasklist")
            .args(["/FO", "CSV", "/NH"])
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .stdin(Stdio::null())
            .creation_flags(CREATE_NO_WINDOW)
            .output()
        {
            let s = String::from_utf8_lossy(&o.stdout).to_ascii_lowercase();
            return s.contains("fpsaimtrainer") || s.contains("kovaak");
        }
        false
    }
    #[cfg(not(target_os = "windows"))]
    {
        false
    }
}

fn kovaak_running() -> bool {
    let slot = KOVA_CACHE
        .get_or_init(|| Mutex::new((Instant::now() - std::time::Duration::from_secs(60), false)));
    if let Ok(g) = slot.lock() {
        if g.0.elapsed().as_millis() < 2500 {
            return g.1;
        }
    }
    let running = detect_kovaak();
    if let Ok(mut g) = slot.lock() {
        *g = (Instant::now(), running);
    }
    running
}

pub fn payload() -> (u16, String) {
    let Some(dir) = locate() else {
        return (
            404,
            r#"{"ok":false,"hint":"没找到 Kovaak 的 stats 目录，可在 data/local-stats.json 里写 statsPath"}"#
                .to_string(),
        );
    };

    set_progress("list", 0, 0, &dir);
    let (sig, files, total) = list(&dir);
    let cached = {
        let guard = CACHE.get_or_init(|| Mutex::new(None)).lock().ok();
        let c = guard.as_ref().and_then(|x| x.as_ref());
        match c {
            Some(c) if c.0 == sig && c.1.elapsed().as_secs() < 30 => Some(c.2.clone()),
            _ => None,
        }
    };
    if let Some(body) = cached {
        set_progress("done", files.len(), files.len(), &dir);
        return (200, body);
    }

    let scanned = files.len();
    /* 「今天打了几轮」只能按文件名里的日期前缀数 —— recent 只留最近若干局，
       数 recent 会把一局打十遍的场景算少。 */
    let day = chrono::Local::now().format("%Y.%m.%d").to_string();
    let mut map: Vec<Scene> = Vec::new();
    let mut runs: Vec<Run> = Vec::new();
    let mut newest: Option<String> = None;
    for (i, (name, path)) in files.iter().enumerate() {
        let t = match time_of(name) {
            Some(v) => v,
            None => continue,
        };
        if newest.is_none() {
            newest = Some(pretty_time(t));
        }
        let is_today = name.contains(&day);
        if let Some(mut s) = read_one(path, t) {
            /* 逐局记录先留一份，再把 Scene 去合并。id 用文件名 stem，足够稳定，
               也不把绝对路径带出去。 */
            runs.push(Run {
                id: name.strip_suffix(SUFFIX).unwrap_or(name).to_string(),
                scene: s.name.clone(),
                at: pretty_time_secs(t),
                score: s.last,
                accuracy: s.accuracy,
                ttk: s.ttk,
                done: s.done,
                today: is_today,
                sens: s.sens.clone(),
            });
            s.today = usize::from(is_today);
            s.today_best = if s.today > 0 { s.best } else { 0.0 };
            merge(&mut map, s);
        }
        /* 进度每 32 个刷一次；同时主动让出 CPU —— 用户此刻多半正在练枪或看网页，
           桌面应用不该把核心占满。800 个文件总共让出不到 30ms，体感零差别。 */
        if i % 32 == 0 {
            set_progress("parse", i, scanned, &dir);
            std::thread::yield_now();
            if i % 256 == 0 {
                std::thread::sleep(std::time::Duration::from_millis(1));
            }
        }
    }
    runs.truncate(RUN_LIMIT);
    set_progress("merge", scanned, scanned, &dir);
    map.retain(|s| s.plays > 0);
    map.sort_by(|a, b| b.best.partial_cmp(&a.best).unwrap_or(std::cmp::Ordering::Equal));

    let dir_s = dir.display().to_string().replace('\\', "/");
    let scenes: Vec<serde_json::Value> = map
        .iter()
        .map(|s| {
            serde_json::json!({
                "name": s.name,
                "hash": s.hash,
                "best": round3(s.best),
                "last": round3(s.last),
                "lastAt": s.last_at,
                "plays": s.plays,
                "today": s.today,
                "todayBest": if s.today_best > 0.0 { serde_json::json!(round3(s.today_best)) } else { serde_json::Value::Null },
                "sens": sens_json(&s.sens),
                "avg10": round3(s.avg10),
                "accuracy": round1(s.accuracy),
                "ttk": round3(s.ttk),
            })
        })
        .collect();

    let runs: Vec<serde_json::Value> = runs
        .iter()
        .map(|r| {
            serde_json::json!({
                "id": r.id,
                "scene": r.scene,
                "at": r.at,
                "score": round3(r.score),
                "accuracy": round1(r.accuracy),
                "ttk": if r.ttk > 0.0 { serde_json::json!(round3(r.ttk)) } else { serde_json::Value::Null },
                "done": r.done,
                "today": r.today,
                "sens": sens_json(&r.sens),
            })
        })
        .collect();

    /* total <= scanned 说明目录里的 CSV 全部读过了，这时才配叫「本地最佳」；
       超出 scanned 时只能写「近 N 局最佳」。 */
    let best_scope = if total <= scanned { "all" } else { "recent" };
    let body = serde_json::json!({
        "ok": true,
        "dir": dir_s,
        "total": total,
        "scanned": scanned,
        "scanLimit": LIMIT,
        "bestScope": best_scope,
        "updatedAt": now_ms(),
        "newest": newest,
        "kovaak": kovaak_running(),
        "runs": runs,
        "scenes": scenes,
    })
    .to_string();

    if let Ok(mut g) = CACHE.get_or_init(|| Mutex::new(None)).lock() {
        *g = Some((sig, Instant::now(), body.clone()));
    }
    set_progress("done", scanned, scanned, &dir);
    (200, body)
}

fn round3(v: f64) -> f64 {
    (v * 1000.0).round() / 1000.0
}

fn round1(v: f64) -> f64 {
    (v * 10.0).round() / 10.0
}

fn sens_json(sens: &Option<Sens>) -> serde_json::Value {
    match sens {
        Some(x) => serde_json::json!({
            "scale": x.scale.clone(),
            "h": if x.h > 0.0 { serde_json::json!(x.h) } else { serde_json::Value::Null },
            "v": if x.v > 0.0 { serde_json::json!(x.v) } else { serde_json::Value::Null },
            "dpi": if x.dpi > 0.0 { serde_json::json!(x.dpi) } else { serde_json::Value::Null },
        }),
        None => serde_json::Value::Null,
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/* ── 目录定位 ───────────────────────────────────────────────────────── */

fn locate() -> Option<PathBuf> {
    /* 定位结果缓存起来：前端每 4 秒轮询一次 /local/stats，若每次都去读注册表，
       就会每轮拉起一个 reg.exe（GUI 进程还会给它单开控制台窗口，桌面一直闪黑框）。
       缓存可写，用户手动换目录时会 invalidate 掉重算。 */
    if let Ok(g) = DIR_CACHE.lock() {
        if let Some(v) = g.as_ref() {
            return v.clone();
        }
    }
    let v = locate_uncached();
    if let Ok(mut g) = DIR_CACHE.lock() {
        *g = Some(v.clone());
    }
    v
}

fn locate_uncached() -> Option<PathBuf> {
    let mut cands: Vec<PathBuf> = Vec::new();

    // 1) 用户确认过的路径（环境变量 > %APPDATA% 配置 > exe 旁边的旧配置）
    if let Some(p) = read_user_dir() {
        let pb = PathBuf::from(&p);
        if pb.is_dir() {
            cands.push(pb);
        }
    }

    // 2) 注册表里的 Steam 根目录，再顺着 libraryfolders.vdf 找到所有库
    if let Some(root) = reg_steam_path() {
        from_steam_root(Path::new(&root), &mut cands);
    }

    // 3) 常见安装位置兜底：注册表被禁用或读不到时靠这个
    for root in [
        r"C:\Program Files (x86)\Steam",
        r"C:\Program Files\Steam",
        r"D:\Steam",
        r"E:\Steam",
        r"F:\Steam",
        r"D:\Program Files (x86)\Steam",
        r"F:\Program Files (x86)\Steam",
        r"E:\Program Files (x86)\Steam",
    ] {
        from_steam_root(Path::new(root), &mut cands);
    }

    cands.into_iter().find(|p| p.is_dir())
}

fn from_steam_root(root: &Path, out: &mut Vec<PathBuf>) {
    let direct = root.join(r"steamapps\common\FPSAimTrainer\FPSAimTrainer\stats");
    if direct.is_dir() {
        out.push(direct);
    }

    let vdf = root.join(r"steamapps\libraryfolders.vdf");
    let Ok(text) = fs::read_to_string(&vdf) else {
        return;
    };
    for line in text.lines() {
        let Some(p) = vdf_path(line) else { continue };
        let cand = Path::new(&p).join(r"steamapps\common\FPSAimTrainer\FPSAimTrainer\stats");
        if cand.is_dir() {
            out.push(cand);
        }
    }
}

/// 解析 libraryfolders.vdf 里的 `"path"		"F:\\Steam"` 行
fn vdf_path(line: &str) -> Option<String> {
    let t = line.trim();
    if !t.starts_with("\"path\"") {
        return None;
    }
    let rest = &t[6..];
    let a = rest.find('"')? + 1;
    let rest = &rest[a..];
    let b = rest.rfind('"')?;
    let v = rest[..b].replace("\\\\", "\\");
    if v.is_empty() {
        None
    } else {
        Some(v)
    }
}

/// HKCU\Software\Valve\Steam 的 SteamPath。reg.exe 输出在当前代码页，
/// 路径基本是 ASCII，越界字符用 lossy 兜住即可。
fn reg_steam_path() -> Option<String> {
    let mut cmd = std::process::Command::new("reg");
    cmd.args(["query", r"HKCU\Software\Valve\Steam", "/v", "SteamPath"]);
    /* 没有控制台的 GUI 进程拉起 reg.exe，系统会给子进程新建一个控制台窗口。
       即使这里只在启动时跑一次（locate 已缓存），也必须打上 CREATE_NO_WINDOW，
       否则开机那一下会在用户桌面闪一个黑框。 */
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let out = cmd.output().ok()?;
    let text = String::from_utf8_lossy(&out.stdout);
    for line in text.lines() {
        if let Some(i) = line.find("REG_SZ") {
            let v = line[i + 6..].trim();
            if !v.is_empty() {
                return Some(v.replace('/', "\\"));
            }
        }
    }
    None
}

/* ── 文件枚举与解析 ─────────────────────────────────────────────────── */

/// 返回 (签名, 按时间倒序的文件列表)。签名 = 文件数 + 最新那一局的时间戳：
/// 新开一局就多一个文件且时间最新，签名必然变。全程不 stat 单个文件。
fn list(dir: &Path) -> (String, Vec<(String, PathBuf)>, usize) {
    // (时间, 文件名, 路径)。场景名在最前面，所以只能按解析出的时间排，不能按整串文件名排。
    let mut items: Vec<(String, String, PathBuf)> = Vec::new();
    if let Ok(rd) = fs::read_dir(dir) {
        for e in rd.flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            if !name.ends_with(SUFFIX) {
                continue;
            }
            if let Some(t) = time_of(&name) {
                items.push((t.to_string(), name, e.path()));
            }
        }
    }
    items.sort_by(|a, b| b.0.cmp(&a.0));

    let total = items.len();
    let newest = items.first().map(|x| x.0.clone()).unwrap_or_default();
    let sig = format!("{total}|{newest}");

    let mut files: Vec<(String, PathBuf)> = items
        .into_iter()
        .take(LIMIT)
        .map(|(_, n, p)| (n, p))
        .collect();

    // 极端情况：目录里一个标准命名的都没有 —— 退回「按 mtime 取最近」
    if files.is_empty() && total == 0 {
        if let Ok(rd) = fs::read_dir(dir) {
            let mut all: Vec<(SystemTime, String, PathBuf)> = rd
                .flatten()
                .filter_map(|e| {
                    let p = e.path();
                    if p.extension()?.to_string_lossy().to_lowercase() != "csv" {
                        return None;
                    }
                    let m = e.metadata().ok()?.modified().ok()?;
                    Some((m, e.file_name().to_string_lossy().to_string(), p))
                })
                .collect();
            all.sort_by(|a, b| b.0.cmp(&a.0));
            files = all
                .into_iter()
                .take(LIMIT)
                .map(|(_, n, p)| (n, p))
                .collect();
        }
    }
    (sig, files, total)
}

/// 文件名尾部 19 字符是不是 `YYYY.MM.DD-HH.mm.ss`
fn time_of(name: &str) -> Option<&str> {
    let stem = name.strip_suffix(SUFFIX)?;
    let b = stem.as_bytes();
    if b.len() < 19 {
        return None;
    }
    // 定宽 19：YYYY.MM.DD-HH.mm.ss → 分隔符落在 4 / 7 / 10 / 13 / 16
    let tail = &b[b.len() - 19..];
    let shape = tail.iter().enumerate().all(|(i, c)| match i {
        4 | 7 | 13 | 16 => *c == b'.',
        10 => *c == b'-',
        _ => c.is_ascii_digit(),
    });
    if !shape {
        return None;
    }
    std::str::from_utf8(tail).ok()
}

/// `2026.12.09-18.39.58` → `2026-12-09 18:39`（页头状态用分钟）
fn pretty_time(t: &str) -> String {
    pretty_time_secs(t)[..16].to_string()
}

/// `2026.12.09-18.39.58` → `2026-12-09 18:39:58`（逐局记录保留秒）
fn pretty_time_secs(t: &str) -> String {
    format!(
        "{}-{}-{} {}:{}:{}",
        &t[0..4],
        &t[5..7],
        &t[8..10],
        &t[11..13],
        &t[14..16],
        &t[17..19]
    )
}

fn read_one(path: &Path, time: &str) -> Option<Scene> {
    let meta = fs::metadata(path).ok()?;
    if meta.len() > MAX_FILE {
        return None;
    }
    let raw = fs::read(path).ok()?;
    let text = String::from_utf8_lossy(&raw);
    let text = text.strip_prefix('\u{feff}').unwrap_or(&text);

    let mut name = String::new();
    let mut hash = String::new();
    let mut score = f64::NAN;
    let mut hit: f64 = 0.0;
    let mut miss: f64 = 0.0;
    let mut ttk = f64::NAN;
    let mut remain = f64::NAN;
    let mut sens_scale = String::new();
    let mut sens_raw = f64::NAN;
    let mut dpi = f64::NAN;

    for line in text.lines() {
        let line = line.trim_end_matches('\r');
        let Some((k, v)) = line.split_once(',') else { continue };
        // CSV 汇总段形如 `Score:,450.0`：冒号属于键，这里剥掉再比
        let key = k.trim().trim_end_matches(':').trim();
        let v = v.trim();
        match key {
            "Scenario" if name.is_empty() => name = v.to_string(),
            "Hash" if hash.is_empty() => hash = v.to_string(),
            "Score" if score.is_nan() => score = v.parse().unwrap_or(f64::NAN),
            "Hit Count" => hit = v.parse().unwrap_or(0.0),
            "Miss Count" => miss = v.parse().unwrap_or(0.0),
            "Avg TTK" => ttk = v.parse().unwrap_or(f64::NAN),
            "Time Remaining" => remain = v.parse().unwrap_or(f64::NAN),
            "Sens Scale" | "Sensitivity Scale" if sens_scale.is_empty() => sens_scale = v.to_string(),
            "Sensitivity" | "Sens" | "Mouse Sensitivity" if sens_raw.is_nan() => {
                sens_raw = v.parse().unwrap_or(f64::NAN)
            }
            "DPI" | "Mouse DPI" if dpi.is_nan() => dpi = v.parse().unwrap_or(f64::NAN),
            _ => {}
        }
    }

    if name.is_empty() || score.is_nan() || !score.is_finite() {
        return None;
    }
    let acc = if hit + miss > 0.0 {
        hit / (hit + miss) * 100.0
    } else {
        0.0
    };

    let sens = if sens_raw.is_finite() || dpi.is_finite() {
        Some(Sens {
            scale: sens_scale,
            h: if sens_raw.is_finite() { sens_raw } else { 0.0 },
            v: if sens_raw.is_finite() { sens_raw } else { 0.0 },
            dpi: if dpi.is_finite() { dpi } else { 0.0 },
        })
    } else {
        None
    };

    Some(Scene {
        name,
        hash,
        best: score,
        last: score,
        last_at: pretty_time_secs(time),
        plays: 1,
        today: 0,
        today_best: 0.0,
        sens,
        sum10: score,
        n10: 1,
        avg10: score,
        accuracy: acc,
        ttk: if ttk.is_nan() { 0.0 } else { ttk },
        done: !remain.is_finite() || remain <= 0.05,
    })
}

/// files 已按时间倒序，第一个遇到的就是该场景「最近一局」，
/// 所以 last / 准确率 / TTK 只在新建时写入，后续合并只累积 best 与近 10 局均值。
fn merge(map: &mut Vec<Scene>, s: Scene) {
    if let Some(cur) = map.iter_mut().find(|x| x.name == s.name) {
        cur.plays += 1;
        cur.today += s.today;
        if s.today_best > cur.today_best {
            cur.today_best = s.today_best;
        }
        if cur.sens.is_none() && s.sens.is_some() {
            cur.sens = s.sens;
        }
        if s.best > cur.best {
            cur.best = s.best;
            if !s.hash.is_empty() {
                cur.hash = s.hash.clone();
            }
        }
        if cur.n10 < 10 {
            cur.sum10 += s.last;
            cur.n10 += 1;
            cur.avg10 = cur.sum10 / cur.n10 as f64;
        }
        return;
    }
    map.push(s);
}

#[cfg(test)]
mod tests {
    // 本机真目录验证：结果应与 lib/local-stats.js 一致（约 106 个场景、扫 800 个）
    #[test]
    fn dumps_real_dir() {
        let (code, body) = super::payload();
        eprintln!("code={code} bytes={}", body.len());
        eprintln!("{}", &body[..body.len().min(700)]);
        assert_eq!(code, 200, "没定位到 stats 目录或读取失败");
        let v: serde_json::Value = serde_json::from_str(&body).expect("JSON 不合法");
        let sc = v["scenes"].as_array().expect("scenes 不是数组");
        eprintln!("scenes={} total={}", sc.len(), v["total"]);
        assert!(sc.len() > 90, "场景数偏少: {}", sc.len());
        let runs = v["runs"].as_array().expect("runs 不是数组");
        assert!(!runs.is_empty(), "runs 为空");
        assert!(runs[0]["at"].as_str().unwrap_or("").len() >= 19, "runs[0].at 缺秒");
        let t = v["bestScope"].as_str().unwrap_or("");
        assert!(t == "all" || t == "recent", "bestScope={t}");
        // 与 lib/local-stats.js 的结果对齐：该图在线 1582.11、本地最高 1582.12
        let t = sc
            .iter()
            .find(|s| s["name"] == "1wall 6targets small")
            .expect("缺 1wall 6targets small");
        let best = t["best"].as_f64().unwrap();
        assert!((best - 1582.12).abs() < 1.0, "best={best}");
        eprintln!("1w6ts best={best} plays={}", t["plays"]);
    }
}
