// 本地 /api 反代：把 http://127.0.0.1:<port>/api/xxx 转发到 https://api.evxl.app/xxx
// 生产环境里前端是「同源 + 无 Origin 头」的 GET，这里刻意复刻同一行为：
// 只带 Referer，不带 Origin（实测带 Origin 会被上游 403）。

use std::io::Read;
use std::net::TcpListener;
use std::thread;

const UPSTREAM: &str = "https://api.evxl.app";
const REFERER: &str = "https://beta.evxl.app/";
const MAX_BODY: u64 = 12 * 1024 * 1024;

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
        tiny_http::Header::from_bytes(&b"Access-Control-Allow-Methods"[..], &b"GET, OPTIONS"[..])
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

fn handle(request: tiny_http::Request) {
    let method = request.method().as_str().to_ascii_uppercase();
    if method == "OPTIONS" {
        reply(request, 204, Vec::new(), "text/plain");
        return;
    }
    if method != "GET" {
        reply(request, 405, b"method not allowed".to_vec(), "text/plain");
        return;
    }

    let path = request.url().to_string();
    if !path.starts_with("/api") {
        reply(request, 404, b"not found".to_vec(), "text/plain");
        return;
    }

    // 头像：上游 api.evxl.app 没有 /avatar，这里自己去 Steam 抓 XML 再把图转回来
    if let Some(rest) = path.strip_prefix("/api/avatar/") {
        let id = rest.split('?').next().unwrap_or("").to_string();
        match fetch_avatar(&id) {
            Some((code, body, ctype)) => reply(request, code, body, &ctype),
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
    let resp = ureq::get(url)
        .set("User-Agent", UA)
        .timeout(std::time::Duration::from_secs(12))
        .call()
        .ok()?;
    resp.into_string().ok()
}

fn cdata(xml: &str, tag: &str) -> Option<String> {
    let open = format!("<{tag}><![CDATA[");
    let start = xml.find(&open)? + open.len();
    let rest = &xml[start..];
    let end = rest.find("]]>")?;
    Some(rest[..end].to_string())
}

fn fetch_avatar(id: &str) -> Option<(u16, Vec<u8>, String)> {
    if id.len() != 17 || !id.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    let xml = steam_xml(&format!("https://steamcommunity.com/profiles/{id}/?xml=1"))?;
    let url = cdata(&xml, "avatarMedium").or_else(|| cdata(&xml, "avatarFull"))?;
    let resp = ureq::get(&url)
        .set("User-Agent", UA)
        .timeout(std::time::Duration::from_secs(12))
        .call()
        .ok()?;
    let ctype = resp
        .header("content-type")
        .unwrap_or("image/jpeg")
        .to_string();
    let mut body = Vec::new();
    resp.into_reader().take(4 * 1024 * 1024).read_to_end(&mut body).ok()?;
    if body.is_empty() {
        return None;
    }
    Some((200, body, ctype))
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