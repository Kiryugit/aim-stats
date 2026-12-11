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
/// 签名没变就复用上次结果。游戏写盘是「每局一个新文件」，目录内容变化必然改签名
const SUFFIX: &str = " Stats.csv";
/// 单个 CSV 一般 2–6 KB，超过这个尺寸的当异常文件跳过
const MAX_FILE: u64 = 4 * 1024 * 1024;

#[derive(Clone, Debug)]
struct Scene {
    name: String,
    hash: String,
    best: f64,
    last: f64,
    last_at: String,
    plays: usize,
    sum10: f64,
    n10: usize,
    avg10: f64,
    accuracy: f64,
    ttk: f64,
}

/// 缓存：(签名, 生成时刻, 响应体)
static CACHE: OnceLock<Mutex<Option<(String, Instant, String)>>> = OnceLock::new();

pub fn payload() -> (u16, String) {
    let Some(dir) = locate() else {
        return (
            404,
            r#"{"ok":false,"hint":"没找到 Kovaak 的 stats 目录，可在 data/local-stats.json 里写 statsPath"}"#
                .to_string(),
        );
    };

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
        return (200, body);
    }

    let scanned = files.len();
    let mut map: Vec<Scene> = Vec::new();
    let mut newest: Option<String> = None;
    for (name, path) in &files {
        let t = match time_of(name) {
            Some(v) => v,
            None => continue,
        };
        if newest.is_none() {
            newest = Some(pretty_time(t));
        }
        if let Some(s) = read_one(path, t) {
            merge(&mut map, s);
        }
    }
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
                "avg10": round3(s.avg10),
                "accuracy": round1(s.accuracy),
                "ttk": round3(s.ttk),
            })
        })
        .collect();

    let body = serde_json::json!({
        "ok": true,
        "dir": dir_s,
        "total": total,
        "scanned": scanned,
        "updatedAt": now_ms(),
        "newest": newest,
        "scenes": scenes,
    })
    .to_string();

    if let Ok(mut g) = CACHE.get_or_init(|| Mutex::new(None)).lock() {
        *g = Some((sig, Instant::now(), body.clone()));
    }
    (200, body)
}

fn round3(v: f64) -> f64 {
    (v * 1000.0).round() / 1000.0
}

fn round1(v: f64) -> f64 {
    (v * 10.0).round() / 10.0
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/* ── 目录定位 ───────────────────────────────────────────────────────── */

fn locate() -> Option<PathBuf> {
    /* 只定位一次：前端每 4 秒轮询一次 /local/stats，若每次都去读注册表，
       就会每轮拉起一个 reg.exe（GUI 进程还会给它单开控制台窗口，桌面一直闪黑框）。
       装完游戏重启应用即可重新探测，代价比每 4 秒闪一次窗口小得多。 */
    static DIR: OnceLock<Option<PathBuf>> = OnceLock::new();
    DIR.get_or_init(locate_uncached).clone()
}

fn locate_uncached() -> Option<PathBuf> {
    let mut cands: Vec<PathBuf> = Vec::new();

    // 1) 环境变量：排障和自定义安装位置先走这条
    if let Ok(v) = std::env::var("EVXL_STATS_DIR") {
        let v = v.trim();
        if !v.is_empty() {
            cands.push(PathBuf::from(v));
        }
    }

    // 2) exe 旁边的 data/local-stats.json（{"statsPath": "..."}）
    if let Ok(p) = std::env::current_exe() {
        if let Some(dir) = p.parent() {
            let cfg = dir.join("data/local-stats.json");
            if let Ok(t) = fs::read_to_string(&cfg) {
                if let Ok(v) = serde_json::from_str::<serde_json::Value>(&t) {
                    if let Some(s) = v.get("statsPath").and_then(|x| x.as_str()) {
                        if !s.trim().is_empty() {
                            cands.push(PathBuf::from(s.trim()));
                        }
                    }
                }
            }
        }
    }

    // 3) 注册表里的 Steam 根目录，再顺着 libraryfolders.vdf 找到所有库
    if let Some(root) = reg_steam_path() {
        from_steam_root(Path::new(&root), &mut cands);
    }

    // 4) 常见安装位置兜底：注册表被禁用或读不到时靠这个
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

/// `2026.12.09-18.39.58` → `2026-12-09 18:39`
fn pretty_time(t: &str) -> String {
    format!(
        "{}-{}-{} {}:{}",
        &t[0..4],
        &t[5..7],
        &t[8..10],
        &t[11..13],
        &t[14..16]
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

    Some(Scene {
        name,
        hash,
        best: score,
        last: score,
        last_at: pretty_time(time),
        plays: 1,
        sum10: score,
        n10: 1,
        avg10: score,
        accuracy: acc,
        ttk: if ttk.is_nan() { 0.0 } else { ttk },
    })
}

/// files 已按时间倒序，第一个遇到的就是该场景「最近一局」，
/// 所以 last / 准确率 / TTK 只在新建时写入，后续合并只累积 best 与近 10 局均值。
fn merge(map: &mut Vec<Scene>, s: Scene) {
    if let Some(cur) = map.iter_mut().find(|x| x.name == s.name) {
        cur.plays += 1;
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
