#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""EVXL 个人数据台 · 本地服务（纯 Python 标准库，零安装）

    静态文件    ->  ./index.html, ./css, ./js, ./data
    /api/*      ->  代理到 https://api.evxl.app/*（绕开 CORS）
    /kvk/*      ->  代理到 https://kovaaks.com/webapp-backend/benchmarks/*
    /history    ->  快照历史（GET 读取 / POST 追加 / DELETE 清空），存 data/history.json
    /__evxl_ping->  前端探测用

用法： python server.py [--open] [--port=8787]

和 server.js 功能完全一致，只是不需要装 Node —— Windows 上 Python 通常早就有。
"""
import json
import os
import re
import socket
import sys
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs, quote, unquote
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError

ROOT = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(ROOT, 'data')
HIST_FILE = os.path.join(DATA_DIR, 'history.json')
UPSTREAM = 'https://api.evxl.app'
UPSTREAM_KVK = 'https://kovaaks.com/webapp-backend/benchmarks'
MAX_HISTORY = 400
UA = 'evxl-dashboard-local'

MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.ico': 'image/x-icon',
    '.txt': 'text/plain; charset=utf-8',
}

CORS = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,DELETE,OPTIONS',
    'access-control-allow-headers': 'content-type,accept,authorization',
}


def read_history():
    try:
        with open(HIST_FILE, 'r', encoding='utf-8') as f:
            j = json.load(f)
        return j if isinstance(j, list) else j.get('history', [])
    except Exception:
        return []


def write_history(items):
    os.makedirs(DATA_DIR, exist_ok=True)
    with open(HIST_FILE, 'w', encoding='utf-8') as f:
        json.dump(items, f, ensure_ascii=False, indent=1)


def hist_key(snap):
    """历史去重键：账号 + 日期。前端会带 day，老记录退化成 t 的前 10 位。"""
    pid = str(snap.get('playerId') or '')
    day = snap.get('day') or str(snap.get('t') or '')[:10]
    return (pid, day)


def fetch(url, method='GET', body=None, accept='application/json'):
    req = Request(url, method=method, data=body)
    req.add_header('accept', accept)
    if body is not None:
        req.add_header('content-type', 'application/json')
    req.add_header('user-agent', UA)
    try:
        with urlopen(req, timeout=25) as r:
            return r.status, r.headers.get('content-type', 'application/json; charset=utf-8'), r.read()
    except HTTPError as e:
        return e.code, e.headers.get('content-type', 'application/json; charset=utf-8'), e.read()
    except (URLError, socket.timeout, OSError) as e:
        raise RuntimeError(str(getattr(e, 'reason', e)))


class Handler(BaseHTTPRequestHandler):
    server_version = 'EVXL/1.0'
    protocol_version = 'HTTP/1.1'

    # 静音默认的每请求日志（保留报错）
    def log_message(self, fmt, *args):
        pass

    # ---- 小工具 -------------------------------------------------------
    def send_json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(code)
        for k, v in CORS.items():
            self.send_header(k, v)
        self.send_header('content-type', 'application/json; charset=utf-8')
        self.send_header('cache-control', 'no-store')
        self.send_header('content-length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def send_bytes(self, code, ctype, data):
        self.send_response(code)
        for k, v in CORS.items():
            self.send_header(k, v)
        self.send_header('content-type', ctype)
        self.send_header('cache-control', 'no-store')
        self.send_header('content-length', str(len(data)))
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(data)

    # ---- 路由 ---------------------------------------------------------
    def do_OPTIONS(self):
        self.send_response(204)
        for k, v in CORS.items():
            self.send_header(k, v)
        self.send_header('content-length', '0')
        self.end_headers()

    def do_GET(self):
        self.route('GET')

    def do_HEAD(self):
        self.route('HEAD')

    def do_POST(self):
        self.route('POST')

    def do_DELETE(self):
        self.route('DELETE')

    def route(self, method):
        u = urlparse(self.path)
        p = u.path

        if p == '/__evxl_ping':
            return self.send_json(200, {'ok': True, 'mode': 'proxy', 'upstream': UPSTREAM})

        if p == '/history':
            return self.handle_history(method)

        if p.startswith('/api/steam/id/'):
            return self.handle_steam(p)

        if p.startswith('/api/'):
            target = UPSTREAM + p[4:] + (('?' + u.query) if u.query else '')
            if method == 'POST':
                try:
                    n = int(self.headers.get('content-length') or 0)
                except ValueError:
                    n = 0
                if n > 2_000_000:
                    return self.send_json(413, {'error': 'body too large'})
                body = self.rfile.read(n) if n > 0 else b''
                return self.forward(target, 'POST', body)
            return self.forward(target, method)

        if p.startswith('/kvk/'):
            return self.handle_kvk(p, u.query)

        if method not in ('GET', 'HEAD'):
            return self.send_json(405, {'error': 'method not allowed'})
        return self.serve_static(p)

    def forward(self, target, method='GET', body=None):
        try:
            code, ctype, data = fetch(target, method, body)
        except RuntimeError as e:
            return self.send_json(502, {'error': 'upstream failed', 'detail': str(e)})
        self.send_bytes(code, ctype, data)

    def handle_history(self, method):
        if method == 'GET':
            return self.send_json(200, {'history': read_history()})
        if method == 'DELETE':
            write_history([])
            return self.send_json(200, {'ok': True, 'history': []})
        if method != 'POST':
            return self.send_json(405, {'error': 'method not allowed'})
        try:
            n = int(self.headers.get('content-length') or 0)
            if n > 4_000_000:
                return self.send_json(413, {'error': 'body too large'})
            snap = json.loads(self.rfile.read(n).decode('utf-8'))
            if not snap or 't' not in snap or 'ratings' not in snap:
                return self.send_json(400, {'error': 'bad snapshot'})
            items = read_history()
            key = hist_key(snap)
            # 同一账号同一天只保留最新一条（旧记录没有 day 字段就按 t 的日期算）
            items = [h for h in items if hist_key(h) != key]
            items.append(snap)
            items.sort(key=lambda h: str(h.get('t')))
            write_history(items[-MAX_HISTORY:])
            return self.send_json(200, {'ok': True, 'count': len(items)})
        except Exception as e:
            return self.send_json(400, {'error': str(e)})

    def handle_kvk(self, path, query):
        rest = path[4:]
        if rest != '/player-progress-rank-benchmark':
            return self.send_json(404, {'error': 'not found', 'path': rest})
        q = parse_qs(query)
        bid = (q.get('benchmarkId') or [''])[0]
        sid = (q.get('steamId') or [''])[0]
        if not re.fullmatch(r'\d{1,9}', bid) or not re.fullmatch(r'\d{17}', sid):
            return self.send_json(400, {'error': 'bad params'})
        target = f'{UPSTREAM_KVK}/player-progress-rank-benchmark?benchmarkId={bid}&steamId={sid}&page=0&max=100'
        self.forward(target, 'GET')

    def handle_steam(self, path):
        vanity = unquote(path[len('/api/steam/id/'):]).strip()
        if not re.fullmatch(r'[A-Za-z0-9_.-]{1,64}', vanity):
            return self.send_json(400, {'error': 'bad vanity'})
        try:
            code, _ctype, data = fetch(
                'https://steamcommunity.com/id/' + quote(vanity) + '/?xml=1',
                accept='text/xml',
            )
            text = data.decode('utf-8', 'ignore')
            m = re.search(r'<steamID64>\s*(\d{17})\s*</steamID64>', text) or \
                re.search(r'<steamID>\s*(\d{17})\s*</steamID>', text)
            if not m:
                return self.send_json(404, {'error': 'not found', 'vanity': vanity})
            return self.send_json(200, {'steamid': m.group(1)})
        except RuntimeError as e:
            return self.send_json(502, {'error': 'steam upstream failed', 'detail': str(e)})

    def serve_static(self, path):
        rel = unquote(path)
        if rel in ('', '/'):
            rel = '/index.html'
        fpath = os.path.normpath(os.path.join(ROOT, rel.lstrip('/')))
        if not fpath.startswith(ROOT):
            return self.send_json(403, {'error': 'forbidden'})
        if not os.path.isfile(fpath):
            return self.send_json(404, {'error': 'not found', 'path': rel})
        ext = os.path.splitext(fpath)[1].lower()
        ctype = MIME.get(ext, 'application/octet-stream')
        with open(fpath, 'rb') as f:
            data = f.read()
        self.send_response(200)
        for k, v in CORS.items():
            self.send_header(k, v)
        self.send_header('content-type', ctype)
        self.send_header('cache-control', 'no-cache')
        self.send_header('content-length', str(len(data)))
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(data)


def main():
    args = sys.argv[1:]
    port = int(next((a.split('=', 1)[1] for a in args if a.startswith('--port=')), 8787))
    auto_open = '--open' in args

    httpd = None
    for try_port in range(port, port + 12):
        try:
            httpd = ThreadingHTTPServer(('127.0.0.1', try_port), Handler)
            port = try_port
            break
        except OSError:
            continue
    if httpd is None:
        print('端口 8787-8798 全被占用，先关掉别的服务再试。')
        sys.exit(1)

    url = 'http://localhost:%d/' % port
    print('')
    print('  EVXL 个人数据台 已启动')
    print('  ────────────────────────────────')
    print('  打开：  %s' % url)
    print('  代理：  /api/*  →  %s' % UPSTREAM)
    print('  代理：  /kvk/*  →  %s' % UPSTREAM_KVK)
    print('  历史：  %s' % HIST_FILE)
    print('  关闭：  Ctrl + C')
    print('')
    sys.stdout.flush()
    if auto_open:
        webbrowser.open(url)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print('\n  已关闭。')


if __name__ == '__main__':
    main()