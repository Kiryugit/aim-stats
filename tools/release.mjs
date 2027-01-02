#!/usr/bin/env node
/* GitHub Releases 发布器 —— 桌面端唯一分发口（取代原 Netlify 网页包）。
 *
 *   node tools/release.mjs                # 用 index.html 的 evxl-version 当 tag，上传 exe / MSI
 *   node tools/release.mjs --tag v1.2.3   # 指定 tag（默认 v<version>）
 *   node tools/release.mjs --notes "..."  # 自定义 Release 说明
 *   node tools/release.mjs --dry-run      # 只打印将要上传什么
 *
 * 约定：
 *   - 资产名固定 EVXL-Dashboard.exe（下载直链 releases/latest/download/EVXL-Dashboard.exe 靠它），
 *     同时再传一份带版本号的 EVXL-Dashboard-<ver>.exe，保持旧 Releases 的命名习惯；
 *   - MSI 若已构建（src-tauri/target/release/bundle/msi/EVXL Dashboard_<ver>_x64_zh-CN.msi）一并上传；
 *   - 凭据取自本机 git credential（github.com），不落盘、不打印。
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const GIT_CANDIDATES = ['C:\\Users\\ASUS\\AppData\\Local\\Programs\\MinGit\\cmd\\git.exe', '/usr/bin/git'];
const GIT = GIT_CANDIDATES.find((p) => existsSync(p)) || 'git';
const REPO = process.env.EVXL_GITHUB_REPO || 'Kiryugit/aim-stats';
const API = `https://api.github.com/repos/${REPO}`;

const argv = process.argv.slice(2);
const has = (k) => argv.includes(k);
const val = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const DRY = has('--dry-run');

const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
const version = (html.match(/<meta name="evxl-version" content="([^"]*)">/) || [])[1];
if (!version) { console.error('index.html 里没有 evxl-version'); process.exit(1); }
const tag = val('--tag') || `v${version}`;

function token() {
  try {
    const out = execFileSync(GIT, ['-c', 'credential.interactive=false', 'credential', 'fill'], {
      cwd: ROOT,
      input: 'protocol=https\nhost=github.com\n\n',
      encoding: 'utf8',
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    const m = out.match(/^password=(.+)$/m);
    if (m && m[1].trim()) return m[1].trim();
  } catch (e) { /* ignore */ }
  return process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';
}
const TOKEN = token();

const exe = join(ROOT, 'dist-portable', 'EVXL-Dashboard.exe');
const msi = join(ROOT, 'src-tauri', 'target', 'release', 'bundle', 'msi', `EVXL Dashboard_${version}_x64_zh-CN.msi`);
const assets = [];
if (existsSync(exe)) {
  assets.push({ path: exe, name: 'EVXL-Dashboard.exe' });
  assets.push({ path: exe, name: `EVXL-Dashboard-${version}.exe` });
} else {
  console.error('找不到便携版：' + exe);
}
if (existsSync(msi)) assets.push({ path: msi, name: `EVXL Dashboard_${version}_x64_zh-CN.msi` });
if (!assets.length) process.exit(1);

const mb = (n) => (n / 1024 / 1024).toFixed(2) + ' MB';
console.log(`evxl release · ${REPO} · ${tag} · v${version}`);
assets.forEach((a) => console.log(`  + ${a.name}  (${mb(statSync(a.path).size)})`));
if (DRY) { console.log('  (dry-run) 不上传'); process.exit(0); }
if (!TOKEN) { console.error('没有可用的 GitHub 凭据（git credential / GITHUB_TOKEN）'); process.exit(1); }

const H = {
  Authorization: `Bearer ${TOKEN}`,
  Accept: 'application/vnd.github+json',
  'User-Agent': 'evxl-release',
  'X-GitHub-Api-Version': '2022-11-28',
};
async function api(url, opts = {}) {
  const r = await fetch(url, { ...opts, headers: { ...H, ...(opts.headers || {}) } });
  const text = await r.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch (e) { body = text; }
  return { status: r.status, ok: r.ok, body };
}

/* 1. 确认凭据身份 */
const me = await api('https://api.github.com/user');
if (!me.ok) {
  console.error(`GitHub 凭据无效或权限不足：HTTP ${me.status} ${typeof me.body === 'string' ? me.body.slice(0, 160) : (me.body && me.body.message) || ''}`);
  process.exit(1);
}
console.log(`  身份 @${me.body.login}`);

/* 2. 取或建 Release */
let rel = await api(`${API}/releases/tags/${encodeURIComponent(tag)}`);
if (!rel.ok) {
  const head = execFileSync(GIT, ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
  const notes = val('--notes') || `EVXL Dashboard ${tag} · 桌面端便携版（下载 EVXL-Dashboard.exe 双击即用；MSI 可选安装）`;
  const created = await api(`${API}/releases`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tag_name: tag, name: tag, body: notes, draft: false, prerelease: false, target_commitish: head }),
  });
  if (!created.ok) {
    console.error(`创建 Release 失败：HTTP ${created.status} ${JSON.stringify(created.body).slice(0, 300)}`);
    process.exit(1);
  }
  rel = created;
  console.log(`  新建 Release ${tag}（id ${rel.body.id}）`);
} else {
  console.log(`  已存在 Release ${tag}（id ${rel.body.id}），追加/更新资产`);
}
const relId = rel.body.id;

/* 3. 逐个上传（同名资产先删再传，允许重跑） */
for (const a of assets) {
  let existing = (rel.body.assets || []).find((x) => x.name === a.name);
  if (!existing) {
    const fresh = await api(`${API}/releases/${relId}`);
    if (fresh.ok) existing = (fresh.body.assets || []).find((x) => x.name === a.name);
  }
  if (existing) {
    const del = await api(`${API}/releases/assets/${existing.id}`, { method: 'DELETE' });
    if (!del.ok && del.status !== 404) { console.error(`删除旧资产 ${a.name} 失败：HTTP ${del.status}`); process.exit(1); }
  }
  const buf = readFileSync(a.path);
  const up = await api(`https://uploads.github.com/repos/${REPO}/releases/${relId}/assets?name=${encodeURIComponent(a.name)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(buf.length) },
    body: buf,
  });
  if (!up.ok) {
    console.error(`上传 ${a.name} 失败：HTTP ${up.status} ${JSON.stringify(up.body).slice(0, 300)}`);
    process.exit(1);
  }
  console.log(`  ✓ ${up.body.name} · ${mb(up.body.size)} · ${up.body.browser_download_url}`);
}

console.log('\n完成。下载直链：');
console.log(`  https://github.com/${REPO}/releases/latest/download/EVXL-Dashboard.exe`);
console.log(`  https://github.com/${REPO}/releases/tag/${tag}`);
