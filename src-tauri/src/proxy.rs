// 本地 /api 反代：把 http://127.0.0.1:<port>/api/xxx 转发到 https://api.evxl.app/xxx
// 生产环境里前端是「同源 + 无 Origin 头」的 GET，这里刻意复刻同一行为：
// 只带 Referer，不带 Origin（实测带 Origin 会被上游 403）。

use std::collections::HashMap;
use std::io::Read;
use std::net::TcpListener;
use std::sync::{Mutex, OnceLock};
use std::thread;
use std::time::{Duration, Instant};

const UPSTREAM: &str = "https://api.evxl.app";
/// KovaaK's 官方榜：前端 /kvk/* 走这里（场景榜、档位线），和 Netlify 的 _redirects 同一条路
const UPSTREAM_KVK: &str = "https://kovaaks.com/webapp-backend";
const REFERER: &str = "https://beta.evxl.app/";
const MAX_BODY: u64 = 12 * 1024 * 1024;
/// Steam 现在把头像放在 fastly 子域，旧域名 avatars.steamstatic.com 在国内被 TLS 阻断。
const AVATAR_HOST: &str = "avatars.fastly.steamstatic.com";
/// Netlify 站点：它的 /api/steam/id/* 是服务端转发，本机能直连它、它自己能上 Steam。
const NETLIFY: &str = "https://evxl-ratings.netlify.app";
/// 公网 Worker：/avatar/<17 位 ID> 已经把「抓 XML + 转图」整条做过一遍，
/// 是桌面端和网页端共用的最后一道兜底（本机实测 200 + CORS *）。
const WORKER: &str = "https://evxl-proxy.kiryuzzz.workers.dev";
/// 头像缓存有效期：同一个人 10 分钟内只回源一次
const AVA_TTL: u64 = 600;

/// 从 start 开始找一个能绑上的端口，成功即返回监听器。
pub fn bind_any(start: u16, end: u16) -> Option<(TcpListener, u16)> {
    for port in start..=end {
        if let Ok(l) = TcpListener::bind(("127.0.0.1", port)) {
            return Some((l, port));
        }
    }
    None
}

pub fn serve(listener: TcpListener) {
    thread::spawn(move || {
        let server = match tiny_http::Server::from_listener(listener, None) {
            Ok(s) => s,
            Err(e) => {
                eprintln!("[proxy] 启动失败: {e}");
                return;
            }
        };
        for request in server.incoming_requests() {
            thread::spawn(move || handle(request));
        }
    });
}

fn cors_headers() -> Vec<tiny_http::Header> {
    vec![
        tiny_http::Header::from_bytes(&b"Access-Control-Allow-Origin"[..], &b"*"[..]).unwrap(),
        tiny_http::Header::from_bytes(&b"Access-Control-Allow-Methods"[..], &b"GET, POST, OPTIONS"[..])
            .unwrap(),
        tiny_http::Header::from_bytes(&b"Access-Control-Allow-Headers"[..], &b"*"[..]).unwrap(),
        tiny_http::Header::from_bytes(&b"Access-Control-Max-Age"[..], &b"600"[..]).unwrap(),
    ]
}

fn reply(request: tiny_http::Request, code: u16, body: Vec<u8>, ctype: &str) {
    let mut response = tiny_http::Response::from_data(body).with_status_code(code);
    for h in cors_headers() {
        response.add_header(h);
    }
    if let Ok(h) = tiny_http::Header::from_bytes(&b"Content-Type"[..], ctype.as_bytes()) {
        response.add_header(h);
    }
    if let Ok(h) = tiny_http::Header::from_bytes(&b"Cache-Control"[..], &b"no-store"[..]) {
        response.add_header(h);
    }
    let _ = request.respond(response);
}

fn handle(mut request: tiny_http::Request) {
    let method = request.method().as_str().to_ascii_uppercase();
    if method == "OPTIONS" {
        reply(request, 204, Vec::new(), "text/plain");
        return;
    }
    let path = request.url().to_string();

    /* P0 玩家历史接口只接受 POST + JSON body。只放行这一条写请求，其余仍只读。 */
    if method == "POST" {
        if !path.starts_with("/api/ratings/kovaaks/player/history") {
            reply(request, 405, b"method not allowed".to_vec(), "text/plain");
            return;
        }
        let mut body = String::new();
        let _ = request.as_reader().take(MAX_BODY).read_to_string(&mut body);
        let target = format!("{UPSTREAM}{}", path.trim_start_matches("/api"));
        let result = ureq::post(&target)
            .set("Referer", REFERER)
            .set("Accept", "application/json, text/plain, */*")
            .set("Content-Type", "application/json")
            .set("User-Agent", "EVXL-Desktop/2.0 (+tauri)")
            .timeout(std::time::Duration::from_secs(20))
            .send_string(&body);
        match result {
            Ok(resp) | Err(ureq::Error::Status(_, resp)) => {
                let code = resp.status();
                let ctype = resp
                    .header("content-type")
                    .unwrap_or("application/json")
                    .to_string();
                let mut out = Vec::new();
                let _ = resp.into_reader().take(MAX_BODY).read_to_end(&mut out);
                reply(request, code, out, &ctype);
            }
            Err(e) => {
                eprintln!("[proxy] 上游 POST 失败 {target}: {e}");
                reply(request, 502, b"{\"error\":\"upstream\"}".to_vec(), "application/json");
            }
        }
        return;
    }
    if method != "GET" {
        reply(request, 405, b"method not allowed".to_vec(), "text/plain");
        return;
    }

    // 本地成绩：主进程直接读 FPSAimTrainer\stats，不经过网络。
    // 桌面端页面 origin 是 tauri.localhost，浏览器读不到硬盘，只能由这里代劳。
    if path.starts_with("/local/progress") {
        let body = crate::stats::progress_json();
        reply(request, 200, body.into_bytes(), "application/json");
        return;
    }
    // 快速探测：只列目录不解析，设置页「先确认再读取」用它
    if let Some(q) = path.strip_prefix("/local/probe") {
        let dir = query_param(q, "dir");
        let (code, body) = crate::stats::probe(dir.as_deref());
        reply(request, code, body.into_bytes(), "application/json");
        return;
    }
    // 保存用户确认的目录（写配置 + 让定位/解析缓存失效）
    if let Some(q) = path.strip_prefix("/local/dir") {
        let (code, body) = match query_param(q, "path") {
            Some(d) => match crate::stats::save_dir(&d) {
                Ok(_) => crate::stats::probe(Some(&d)),
                Err(e) => (400, format!(r#"{{"ok":false,"hint":{}}}"#, json_str(&e))),
            },
            None => (400, r#"{"ok":false,"hint":"缺少 path 参数"}"#.to_string()),
        };
        reply(request, code, body.into_bytes(), "application/json");
        return;
    }
    if path.starts_with("/local/stats") {
        let (code, body) = crate::stats::payload();
        reply(request, code, body.into_bytes(), "application/json");
        return;
    }

    if !path.starts_with("/api") && !path.starts_with("/kvk") {
        reply(request, 404, b"not found".to_vec(), "text/plain");
        return;
    }

    // KovaaK's 官方接口：只放行读榜单需要的两个路由，其余一律 404（不当开放代理）
    if let Some(rest) = path.strip_prefix("/kvk") {
        let ok = rest.starts_with("/leaderboard/scores/global")
            || rest.starts_with("/player-progress-rank-benchmark")
            || rest.starts_with("/scenario/details");
        if !ok {
            reply(request, 404, b"{\"error\":\"not allowed\"}".to_vec(), "application/json");
            return;
        }
        let target = format!("{UPSTREAM_KVK}{rest}");
        match ureq::get(&target)
            .set("Accept", "application/json")
            .set("User-Agent", "EVXL-Desktop/2.0 (+tauri)")
            .timeout(Duration::from_secs(20))
            .call()
        {
            Ok(resp) | Err(ureq::Error::Status(_, resp)) => {
                let code = resp.status();
                let ctype = resp
                    .header("content-type")
                    .unwrap_or("application/json")
                    .to_string();
                let mut body = Vec::new();
                let _ = resp.into_reader().take(MAX_BODY).read_to_end(&mut body);
                reply(request, code, body, &ctype);
            }
            Err(e) => {
                eprintln!("[proxy] kvk 上游失败 {target}: {e}");
                reply(request, 502, b"{\"error\":\"kvk upstream\"}".to_vec(), "application/json");
            }
        }
        return;
    }

    // 头像：上游 api.evxl.app 没有 /avatar，这里自己去 Steam 抓 XML 再把图转回来。
    // key 可以是 17 位 ID，也可以是自定义链接（前端拿到 steamAccountName 时用后者，走得通）。
    if let Some(rest) = path.strip_prefix("/api/avatar/") {
        let key = percent_decode(rest.split('?').next().unwrap_or(""));
        if let Some((code, body, ctype)) = cached_avatar(&key) {
            reply(request, code, body, &ctype);
            return;
        }
        match fetch_avatar(&key) {
            Some((code, body, ctype)) => {
                remember_avatar(&key, &body, &ctype);
                reply(request, code, body, &ctype);
            }
            None => reply(request, 404, b"avatar unavailable".to_vec(), "text/plain"),
        }
        return;
    }

    // 自定义链接 → SteamID64：上游也没有 /steam/id，同样自己抓
    if let Some(rest) = path.strip_prefix("/api/steam/id/") {
        let vanity = percent_decode(rest.split('?').next().unwrap_or(""));
        let id = fetch_vanity(&vanity).unwrap_or_default();
        let body = if id.is_empty() {
            "{\"error\":\"not found\"}".to_string()
        } else {
            format!("{{\"steamid\":\"{id}\"}}")
        };
        let code = if id.is_empty() { 404 } else { 200 };
        reply(request, code, body.into_bytes(), "application/json");
        return;
    }

    let upstream_path = path.trim_start_matches("/api");
    let target = format!("{UPSTREAM}{upstream_path}");

    let result = ureq::get(&target)
        .set("Referer", REFERER)
        .set("Accept", "application/json, text/plain, */*")
        .set("User-Agent", "EVXL-Desktop/2.0 (+tauri)")
        .timeout(std::time::Duration::from_secs(20))
        .call();

    match result {
        Ok(resp) | Err(ureq::Error::Status(_, resp)) => {
            let code = resp.status();
            let ctype = resp
                .header("content-type")
                .unwrap_or("application/json")
                .to_string();
            let mut body = Vec::new();
            let _ = resp.into_reader().take(MAX_BODY).read_to_end(&mut body);
            reply(request, code, body, &ctype);
        }
        Err(e) => {
            eprintln!("[proxy] 上游失败 {target}: {e}");
            reply(
                request,
                502,
                format!("{{\"error\":\"upstream\",\"detail\":\"{}\"}}", e).into_bytes(),
                "application/json",
            );
        }
    }
}

const UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) EVXL-Desktop/2.0";

/// 取查询参数（`?dir=...`），顺手做 percent-decode —— Windows 路径里常有空格和中文
fn query_param(q: &str, key: &str) -> Option<String> {
    let q = q.strip_prefix('?')?;
    for kv in q.split('&') {
        let mut it = kv.splitn(2, '=');
        if it.next()? != key {
            continue;
        }
        let v = it.next().unwrap_or("");
        return Some(percent_decode(&v.replace('+', " ")));
    }
    None
}

/// 最小 JSON 字符串转义，只用来拼错误提示
fn json_str(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 2);
    out.push('"');
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

fn percent_decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let hex = std::str::from_utf8(&bytes[i + 1..i + 3]).unwrap_or("");
            if let Ok(v) = u8::from_str_radix(hex, 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

fn steam_xml(url: &str) -> Option<String> {
    // 1) 直连。本机对 steamcommunity 的 TLS 基本都被 RST，通常几百毫秒就失败
    if let Some(x) = http_text(url, 8) {
        if x.contains("<steamID64>") {
            return Some(x);
        }
    }
    // 2) 兜底：走 Netlify 的服务端转发取同一份 XML（本机能直连 Netlify，Netlify 能上 Steam）
    //    自定义链接和 17 位 ID 两条路径都要兜：只兜 /id/ 的话，用 ID 存的账号永远拿不到头像。
    if let Some(rest) = url.strip_prefix("https://steamcommunity.com/id/") {
        let vanity = rest.split('/').next()?.split('?').next()?;
        if !vanity.is_empty() {
            return http_text(&format!("{NETLIFY}/api/steam/id/{vanity}/?xml=1"), 20);
        }
    }
    if let Some(rest) = url.strip_prefix("https://steamcommunity.com/profiles/") {
        let id = rest.split('/').next()?.split('?').next()?;
        if is_id64(id) {
            return http_text(&format!("{NETLIFY}/api/steam/profiles/{id}/?xml=1"), 20);
        }
    }
    None
}

/// 取一张图：直连和各路兜底共用，只认 image/*（防 404 的 HTML 页被当成图片缓存下来）
fn fetch_image(url: &str) -> Option<(Vec<u8>, String)> {
    let resp = ureq::get(url)
        .set("User-Agent", UA)
        .timeout(std::time::Duration::from_secs(12))
        .call()
        .ok()?;
    let ctype = resp
        .header("content-type")
        .unwrap_or("image/jpeg")
        .to_string();
    if !ctype.starts_with("image/") {
        return None;
    }
    let mut body = Vec::new();
    resp.into_reader()
        .take(4 * 1024 * 1024)
        .read_to_end(&mut body)
        .ok()?;
    if body.is_empty() {
        return None;
    }
    Some((body, ctype))
}

fn http_text(url: &str, secs: u64) -> Option<String> {
    let resp = ureq::get(url)
        .set("User-Agent", UA)
        .timeout(std::time::Duration::from_secs(secs))
        .call()
        .ok()?;
    resp.into_string().ok()
}

/// 不管 Steam 回的是哪个头像域名，统一换成国内能通的 fastly 域
fn normalize_avatar(url: &str) -> String {
    let u = url.trim();
    let rest = match u.split_once("://") {
        Some((_, r)) => r,
        None => return u.to_string(),
    };
    let (host, path) = match rest.split_once('/') {
        Some((h, p)) => (h, p),
        None => return u.to_string(),
    };
    if host.ends_with("steamstatic.com") {
        return format!("https://{AVATAR_HOST}/{path}");
    }
    u.to_string()
}

fn is_id64(s: &str) -> bool {
    s.len() == 17 && s.chars().all(|c| c.is_ascii_digit())
}

/* 头像按 key 缓存在进程里：同一个号反复渲染/切号不再回源。
   Steam 头像变动很慢，10 分钟粒度足够，重启程序自动清空。 */
type AvaEntry = (Instant, Vec<u8>, String);

fn avatar_cache() -> &'static Mutex<HashMap<String, AvaEntry>> {
    static C: OnceLock<Mutex<HashMap<String, AvaEntry>>> = OnceLock::new();
    C.get_or_init(|| Mutex::new(HashMap::new()))
}

fn cached_avatar(key: &str) -> Option<(u16, Vec<u8>, String)> {
    let m = avatar_cache().lock().ok()?;
    let (at, body, ctype) = m.get(key)?;
    if at.elapsed() > Duration::from_secs(AVA_TTL) {
        return None;
    }
    Some((200, body.clone(), ctype.clone()))
}

fn remember_avatar(key: &str, body: &[u8], ctype: &str) {
    if let Ok(mut m) = avatar_cache().lock() {
        // 顺手清理过期项，避免长跑后无限增长
        m.retain(|_, (at, _, _)| at.elapsed() <= Duration::from_secs(AVA_TTL));
        m.insert(key.to_string(), (Instant::now(), body.to_vec(), ctype.to_string()));
    }
}

fn fetch_avatar(key: &str) -> Option<(u16, Vec<u8>, String)> {
    let key = key.trim();
    if key.is_empty() || key.len() > 64 {
        return None;
    }
    // 17 位 ID 走 profiles（这条 Netlify 没转发，只能直连，国内多数失败）；
    // 自定义链接走 /id/，直连失败后会自动改走 Netlify。
    let xml = if is_id64(key) {
        steam_xml(&format!("https://steamcommunity.com/profiles/{key}/?xml=1"))?
    } else {
        if !key
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-' || c == '.')
        {
            return None;
        }
        steam_xml(&format!("https://steamcommunity.com/id/{key}/?xml=1"))?
    };
    let url = cdata(owner_of(&xml), "avatarMedium")
        .or_else(|| cdata(owner_of(&xml), "avatarFull"))?;
    let url = normalize_avatar(&url);
    // 先直连 Steam CDN；直连失败（没开加速器、fastly 被断）就依次换两个出口，
    // 都由服务端把字节转回来 —— 用户端只需要能连 Netlify / Worker，不必碰 Steam。
    let got = fetch_image(&url)
        .or_else(|| {
            let path = url.split("://").nth(1)?.split_once('/')?.1.to_string();
            if path.is_empty() {
                return None;
            }
            fetch_image(&format!("{NETLIFY}/avimg/{path}"))
        })
        .or_else(|| {
            // 最后一层：Worker 只认 17 位 ID，从 XML 里取一次再拼
            let id64 = cdata(owner_of(&xml), "steamID64")?.trim().to_string();
            if !is_id64(&id64) {
                return None;
            }
            fetch_image(&format!("{WORKER}/avatar/{id64}"))
        })?;
    Some((200, got.0, got.1))
}

/// 截到 </groups> 之前：群组段也带一整套 avatar 标签，
/// 主人段隐私受限（avatar 为空）时不截断就会把某个群组的图当成头像。
fn owner_of(xml: &str) -> &str {
    match xml.find("<groups>") {
        Some(i) => &xml[..i],
        None => xml,
    }
}

fn cdata(xml: &str, tag: &str) -> Option<String> {
    let open = format!("<{tag}><![CDATA[");
    let start = xml.find(&open)? + open.len();
    let rest = &xml[start..];
    let end = rest.find("]]>")?;
    Some(rest[..end].to_string())
}

fn fetch_vanity(vanity: &str) -> Option<String> {
    let v = vanity.trim();
    if v.is_empty() || v.len() > 64 || !v.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-' || c == '.') {
        return None;
    }
    let xml = steam_xml(&format!("https://steamcommunity.com/id/{v}/?xml=1"))?;
    let id = cdata(&xml, "steamID64")?;
    let id = id.trim().to_string();
    if id.len() == 17 && id.chars().all(|c| c.is_ascii_digit()) {
        Some(id)
    } else {
        None
    }
}