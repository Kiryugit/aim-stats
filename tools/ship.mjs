#!/usr/bin/env node
/* 一条命令收尾 —— 把「升版 / 单测 / 桌面端编译 / 便携版 / 网页包 / 提交 / 推远程 / 线上核对」
 * 串成固定流水线，省得每轮手动敲 5 条命令、漏掉 exe。
 *
 *   node tools/ship.mjs                 # 自动判定：改了前端资源就全链路，只改文档就只提交文档
 *   node tools/ship.mjs --minor         # 次版本 +1（透传给 version.mjs）
 *   node tools/ship.mjs --major
 *   node tools/ship.mjs --set 2.0.0
 *   node tools/ship.mjs --msg "设置面板第 2 轮"
 *   node tools/ship.mjs --exe           # 强制全链路（哪怕只改了文档）
 *   node tools/ship.mjs --no-exe        # 强制跳过桌面端（只升版 + 网页包 + 推送）
 *   node tools/ship.mjs --skip-version  # 版本已手动升过，从编译开始续跑
 *   node tools/ship.mjs --no-push       # 只做本地，不推远端
 *   node tools/ship.mjs --no-verify     # 推完不等线上、不核对
 *   node tools/ship.mjs --dry-run       # 只打印计划和判定结果，什么都不改
 *
 * 判定规则（B 方案）：下列路径有改动才值得重打 exe ——
 *   index.html / css/ / js/ / data/ / assets/ / src-tauri/ / server.js / deploy/ / test/
 * 只改 docs/ 、tasks/ 、*.md 时走 docs 模式：不升版、不编译、只提交，避免 exe 版本号被文档改动推着涨。
 */
import { execFileSync, execSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const GIT_CANDIDATES = ['C:\\Users\\ASUS\\AppData\\Local\\Programs\\MinGit\\cmd\\git.exe', '/usr/bin/git'];
const GIT = GIT_CANDIDATES.find((p) => existsSync(p)) || 'git';
/* 本机 cargo / git 都不在 PATH 里，tauri build 会以 "program not found" 失败。
   这里把它们前置进 PATH，只影响本脚本拉起的子进程。 */
const PATH_CANDIDATES = ['C:\\Users\\ASUS\\.cargo\\bin', 'C:\\Users\\ASUS\\AppData\\Local\\Programs\\MinGit\\cmd'];
const EXTRA_PATH = PATH_CANDIDATES.filter((p) => existsSync(p));
const CHILD_ENV = { ...process.env, PATH: [...EXTRA_PATH, process.env.PATH || ''].join(';') };
const PROXY = process.env.EVXL_PROXY || 'http://127.0.0.1:12450';
const PAGES = 'https://kiryugit.github.io/aim-stats';
const IDENT = ['-c', 'user.name=Kiryugit', '-c', 'user.email=kiryugit@users.noreply.github.com'];

const argv = process.argv.slice(2);
const has = (k) => argv.includes(k);
const val = (k) => {
  const i = argv.indexOf(k);
  return i >= 0 ? argv[i + 1] : null;
};
const DRY = has('--dry-run');
const NO_PUSH = has('--no-push') || DRY;
const NO_VERIFY = has('--no-verify') || NO_PUSH;
const FORCE_EXE = has('--exe');
const SKIP_EXE = has('--no-exe');
const SKIP_VERSION = has('--skip-version');

/* 值得重打 exe 的路径 —— 这些都会被打进 dist-tauri/ 或影响桌面端行为 */
const SRC_RE = /^(index\.html|css\/|js\/|data\/|assets\/|extensions\/|src-tauri\/|server\.js|deploy\/|test\/)/;
/* 属于「代码」的路径 —— 归到 release commit；tools/ 不触发 exe 重打但要跟代码一起提交。
   .github/ 也算代码：workflow 不是文档，走 docs commit 会被当成"不升版不编译"那一路提交，
   分类虽然不影响它能跑，但日志里写 docs 会误导。 */
const CODE_RE = /^(index\.html|css\/|js\/|data\/|assets\/|extensions\/|src-tauri\/|server\.js|deploy\/|test\/|tools\/|lib\/|\.github\/)/;
/* 永远不进 commit 的东西（未跟踪的备份、取证脚本） */
const SKIP_ADD_RE = /(\.backup\.md$|^site-revamp\/|^dist-|\.zip$)/;

const t0 = Date.now();
const log = (s) => console.log(s);
const step = (label) => log('\n▸ ' + label);
const skip = (why) => log('  · 跳过：' + why);

function run(cmd, args, opts = {}) {
  return execFileSync(cmd, args, { cwd: ROOT, stdio: 'inherit', ...opts });
}
const nodeRun = (args) => run(process.execPath, args);
function git(args, opts = {}) {
  return execFileSync(GIT, [...IDENT, ...args], { cwd: ROOT, encoding: 'utf8', ...opts });
}

/** 当前工作区改动（含未跟踪），返回相对路径数组。
 *  core.quotepath=false：默认会把中文名转成 \344\270\273 这种八进制串，
 *  再喂回 `git add --` 会被当成非法路径（fatal: Invalid path '/344'）。 */
function changedFiles() {
  const raw = git(['-c', 'core.quotepath=false', 'status', '--porcelain']);
  if (!raw.trim()) return [];
  return raw
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => {
      let p = l.slice(3).trim();
      if (p.includes(' -> ')) p = p.split(' -> ').pop();
      return p.replace(/^"|"$/g, '');
    });
}

function currentVersion() {
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
  const m = html.match(/<meta name="evxl-version" content="([^"]*)">/);
  if (!m) throw new Error('index.html 里没有 evxl-version，先跑 node tools/version.mjs');
  return m[1].trim();
}

/* ── 0. 判定 ─────────────────────────────────────────────── */
const changed = changedFiles();
const srcChanged = changed.filter((p) => SRC_RE.test(p));
const codeChanged = changed.filter((p) => CODE_RE.test(p) && !SKIP_ADD_RE.test(p));
const docsChanged = changed.filter((p) => !CODE_RE.test(p) && !SKIP_ADD_RE.test(p));

let mode;
if (has('--docs-only')) mode = 'docs';
else if (FORCE_EXE) mode = 'full';
else if (srcChanged.length && !SKIP_EXE) mode = 'full';
else if (codeChanged.length) mode = 'web';
else if (docsChanged.length) mode = 'docs';
else mode = 'none';

log('evxl-dashboard · ship');
log('  当前版本  v' + currentVersion());
log('  工作区    ' + (changed.length ? changed.length + ' 个文件' : '干净'));
if (srcChanged.length) log('  前端资源  ' + srcChanged.length + ' 个 → 需要重打 exe');
if (codeChanged.length) log('  代码/工具 ' + codeChanged.length + ' 个');
if (docsChanged.length) log('  文档      ' + docsChanged.length + ' 个（单独一条 commit）');
log('  模式      ' + { full: 'full（全链路：exe + 网页包 + 推送）', web: 'web（不编译 exe）', docs: 'docs（只提交文档，不升版）', none: 'none（没有可提交的东西）' }[mode]);
if (DRY) log('  dry-run   只打印计划，不执行任何写操作');

if (mode === 'none') {
  log('\n工作区没有改动，什么都不用做。');
  process.exit(0);
}

/* ── 1. 文档先单独成一条 commit ────────────────────────────
   放在升版之前：否则 version.mjs 改的 index.html 会被一起卷进 docs commit。
   好处是回滚代码版本时文档不跟着消失，git log 里一行就是一次发布。 */
const MSG = val('--msg') || '';
step('文档提交（独立一条）');
{
  const docs = changedFiles().filter((p) => !CODE_RE.test(p) && !SKIP_ADD_RE.test(p));
  if (!docs.length) skip('没有文档改动');
  else if (DRY) {
    log('   (dry-run) 将单独提交：');
    docs.forEach((p) => log('     + ' + p));
    log('   提交信息：docs: ' + (MSG || '文档同步'));
  } else {
    git(['add', '--', ...docs]);
    docs.forEach((p) => log('   + ' + p));
    git(['commit', '-m', 'docs: ' + (MSG || '文档同步')]);
    log('   已提交：docs: ' + (MSG || '文档同步'));
  }
}

/* ── 2. 升版 ─────────────────────────────────────────────── */
let version = currentVersion();
if (mode === 'docs') {
  step('升版');
  skip('docs 模式不升版（避免文档改动推动 exe 版本号）');
} else if (SKIP_VERSION) {
  step('升版');
  skip('--skip-version');
} else {
  step('升版 → node tools/version.mjs');
  const flags = [];
  if (has('--major')) flags.push('--major');
  else if (has('--minor')) flags.push('--minor');
  else if (val('--set')) flags.push('--set', val('--set'));
  if (DRY) log('   (dry-run) 将执行 version.mjs ' + (flags.join(' ') || '(patch +1)'));
  else {
    nodeRun(['tools/version.mjs', ...flags]);
    version = currentVersion();
  }
}

/* ── 2. 单测（任何模式都跑，失败即停） ────────────────────── */
step('单测 → node --test test/*.test.js');
if (DRY) log('   (dry-run) 跳过');
else {
  try {
    nodeRun(['--test', 'test/core.test.js']);
  } catch {
    console.error('\n单测未通过，已中止。修完再跑一次 ship。');
    process.exit(1);
  }
}

/* ── 4. 桌面端链路（仅 full / web 模式） ──────────────────── */
if (mode === 'docs') {
  step('桌面端链路');
  skip('docs 模式不编译');
} else {
  step('前端打包 → node src-tauri/prepare.mjs');
  if (DRY) log('   (dry-run) 跳过');
  else nodeRun(['src-tauri/prepare.mjs']);

  step('编译 Tauri → npx @tauri-apps/cli build --no-bundle');
  if (DRY) log('   (dry-run) 跳过（真跑约 1 分钟）');
  else {
    execSync('npx --yes @tauri-apps/cli@2 build --no-bundle', {
      cwd: ROOT,
      stdio: 'inherit',
      timeout: 15 * 60 * 1000,
      env: CHILD_ENV,
    });
  }

  step('便携版 → node tools/portable.mjs');
  if (DRY) log('   (dry-run) 跳过（会先 taskkill 正在跑的 EVXL-Dashboard）');
  else nodeRun(['tools/portable.mjs']);
}

/* ── 5. 网页包 ───────────────────────────────────────────── */
step('网页包 → node tools/netlify-pack.mjs');
if (DRY) log('   (dry-run) 跳过');
else if (mode === 'docs') skip('docs 模式不重打 zip');
else nodeRun(['tools/netlify-pack.mjs']);

/* ── 6. 提交代码 ─────────────────────────────────────────── */
step('提交代码');
const subj = MSG || '迭代';
const message = `release: v${version} ${subj}`;

if (mode === 'docs') {
  skip('文档已在上一步提交，没有代码改动');
  const leftovers = changedFiles().filter((p) => CODE_RE.test(p) && !SKIP_ADD_RE.test(p));
  if (leftovers.length) {
    log('   注意：仍有 ' + leftovers.length + ' 个代码文件未提交（--docs-only 只提文档）：');
    leftovers.forEach((p) => log('     · ' + p));
  }
} else if (DRY) {
  log('   (dry-run) 将暂存：');
  changedFiles().filter((p) => CODE_RE.test(p) && !SKIP_ADD_RE.test(p)).forEach((p) => log('     + ' + p));
  log('   提交信息：' + message);
} else {
  const files = changedFiles().filter((p) => CODE_RE.test(p) && !SKIP_ADD_RE.test(p));
  if (!files.length) {
    log('   没有代码改动可提交，继续。');
  } else {
    git(['add', '--', ...files]);
    files.forEach((p) => log('   + ' + p));
    git(['commit', '-m', message]);
    log('   已提交：' + message);
  }
}

/* ── 7. 推远程 ───────────────────────────────────────────── */
step('推送 → origin main');
if (NO_PUSH) log('   (dry-run / --no-push) 跳过');
else {
  try {
    const useProxy = !has('--no-proxy');
    const args = ['push', 'origin', 'main'];
    if (useProxy) args.unshift('-c', 'http.proxy=' + PROXY, '-c', 'https.proxy=' + PROXY);
    git(args, { stdio: 'inherit' });
  } catch {
    console.error('\n推送失败。检查代理端口（现在用 ' + PROXY + '，可用 --no-proxy 或 EVXL_PROXY=... 换），');
    console.error('本地提交已完成，网络恢复后单独执行 git push 即可。');
    process.exit(1);
  }
}

/* ── 8. 线上核对 ─────────────────────────────────────────── */
/* docs 模式页面本身没变（版本号、index.html 都没动），白等 65s 没意义；
   想强制核对就加 --verify */
const wantsVerify = !NO_VERIFY && (mode !== 'docs' || has('--verify'));
if (!wantsVerify) {
  step('线上核对');
  skip(mode === 'docs' ? 'docs 模式页面未变，不等 Pages（--verify 可强制）' : '--no-verify / --no-push');
} else {
  step('线上核对（等 65s 让 Pages 构建）');
  await new Promise((r) => setTimeout(r, 65000));
  let ok = false;
  for (let i = 1; i <= 3 && !ok; i++) {
    try {
      const res = await fetch(`${PAGES}/index.html?cb=${Date.now()}`, { cache: 'no-store' });
      const html = await res.text();
      const got = (html.match(/<meta name="evxl-version" content="([^"]*)">/) || [])[1];
      if (res.ok && got === version) {
        log(`   ✓ Pages 已是 v${got}（第 ${i} 次探测）`);
        ok = true;
        break;
      }
      log(`   … 第 ${i} 次：HTTP ${res.status} · 线上 v${got || '?'}（等下一轮）`);
    } catch (e) {
      log(`   … 第 ${i} 次抓取失败：${e.message}`);
    }
    if (i < 3) await new Promise((r) => setTimeout(r, 30000));
  }
  if (!ok) {
    log('\n   ! 三次都没对上。Pages 慢的时候要 2 分钟以上，稍后用浏览器手动确认一次：');
    log('     ' + PAGES + '/');
  }
  if (mode !== 'docs') {
    log('   · Netlify 镜像不会自动更新：把 dist-netlify.zip 拖进 app.netlify.com/drop');
  }
}

/* ── 收尾 ───────────────────────────────────────────────── */
const secs = ((Date.now() - t0) / 1000).toFixed(0);
log(`\n完成 · ${mode} 模式 · v${mode === 'docs' ? currentVersion() : version} · ${secs}s`);
if (mode !== 'docs') {
  log('  便携版  dist-portable/EVXL-Dashboard.exe');
  log('  网页包  dist-netlify.zip');
  log('  线上    ' + PAGES + '/');
}