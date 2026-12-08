# src-tauri 说明

Tauri 2.x 桌面壳。所有原生代码只在本目录，前端代码零改动。

## 结构

```
src-tauri/
├── Cargo.toml            Rust 依赖
├── build.rs              tauri-build 钩子
├── tauri.conf.json       窗口 / 打包配置（frontendDist 指向 ../dist-tauri）
├── prepare.mjs           白名单把前端拷进 dist-tauri/，并把版本号同步进 tauri.conf.json
├── capabilities/
│   └── default.json      最小权限集
├── icons/                msi 图标（32/128/256 + icon.ico）
└── src/
    ├── main.rs           入口：启动本地反代 + 建窗口 + 注入 fetch 重写
    └── proxy.rs          127.0.0.1 上的 /api 反代，转发到 api.evxl.app
```

## 为什么要本地反代

`js/app.js` 的 `resolveApi()` 在静态托管分支里探测 `location.origin + '/api'`。
Tauri 在 Windows 上的页面源是 `http://tauri.localhost`，hostname 不是 `localhost`，
因此会走静态分支。这里不去改前端，而是在 `WebviewWindowBuilder` 里挂一段
`initialization_script`：把「同源 + 路径以 /api 开头」的 fetch 改写到
`http://127.0.0.1:<端口>`，由 Rust 反代补上 `Referer` 发往 `api.evxl.app`。

实测上游行为：

- 带 `Origin: https://...` → 403
- 只带 `Referer` → 200

浏览器同源 GET 本来就不带 `Origin`，所以走本地反代等于复刻「同源直连」。

## 打包

```powershell
node src-tauri/prepare.mjs
npx --yes @tauri-apps/cli@2 build
```

产物：`src-tauri/target/release/bundle/msi/*.msi`

## 与网页版的关系

网页版继续走 GitHub Pages（`frontendDist` 不被使用），桌面端只是同一份前端代码的另一个容器。
`dist-tauri/` 是构建中间产物，已在 `.gitignore`。