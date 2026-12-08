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