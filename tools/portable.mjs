#!/usr/bin/env node
/* 便携版归档 —— dist-portable 里只留「当前版」，历史版本自动挪进 OLD\。
 *
 *   node tools/portable.mjs
 *
 * 做的事：
 *   1. 把 src-tauri/target/release/evxl-dashboard.exe 复制成
 *      dist-portable/EVXL-Dashboard.exe            （固定名，Release 固定链接就指它）
 *      dist-portable/EVXL-Dashboard-<版本>.exe      （带版本号的存档）
 *   2. 顶层其余 *.exe 全部移进 dist-portable/OLD\，同名直接覆盖
 *   3. OLD 自己不会被挪走
 *
 * 版本号从 src-tauri/tauri.conf.json 读，不手写 —— 和 exe 里的版本永远一致。
 * 零依赖，不需要 npm install。
 */
import { readFileSync, existsSync, mkdirSync, copyFileSync, renameSync, unlinkSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, basename } from 'node:path';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const conf = JSON.parse(readFileSync(join(root, 'src-tauri', 'tauri.conf.json'), 'utf8'));
const version = conf.version;
if (!version) {
  console.error('tauri.conf.json 里没有 version，先修配置。');
  process.exit(1);
}

const src = join(root, 'src-tauri', 'target', 'release', 'evxl-dashboard.exe');
if (!existsSync(src)) {
  console.error('找不到编译产物：src-tauri/target/release/evxl-dashboard.exe\n先跑 npx --yes @tauri-apps/cli@2 build。');
  process.exit(1);
}

const out = join(root, 'dist-portable');
const old = join(out, 'OLD');
mkdirSync(out, { recursive: true });
mkdirSync(old, { recursive: true });

const keepFixed = 'EVXL-Dashboard.exe';
const keepVer = `EVXL-Dashboard-${version}.exe`;

/* 正在运行的 exe 会被系统锁住，复制/移动都会 EBUSY —— 先说清楚怎么解决，别抛一坨堆栈 */
function guard(fn, what) {
  try { fn(); return true; }
  catch (e) {
    if (e && (e.code === 'EBUSY' || e.code === 'EPERM' || e.code === 'EACCES')) {
      console.error(`\n写不进 ${what}：文件正被占用。\n先把正在跑的 EVXL 窗口关掉（任务管理器里找 EVXL-Dashboard*），再重跑一次。`);
      return false;
    }
    throw e;
  }
}

if (!guard(() => copyFileSync(src, join(out, keepFixed)), keepFixed)) process.exit(1);
if (!guard(() => copyFileSync(src, join(out, keepVer)), keepVer)) process.exit(1);

/* 归档：顶层所有 exe 里，除上面两个之外的一律进 OLD */
const moved = [];
for (const name of readdirSync(out)) {
  if (!/\.exe$/i.test(name)) continue;
  if (name === keepFixed || name === keepVer) continue;
  const from = join(out, name);
  if (!statSync(from).isFile()) continue;
  const to = join(old, name);
  if (existsSync(to)) unlinkSync(to);          // 旧代理版本同名残留，直接覆盖
  try {
    renameSync(from, to);
    moved.push(name);
  } catch (e) {
    if (e && (e.code === 'EBUSY' || e.code === 'EPERM')) {
      console.warn(`  跳过 ${name}（正在运行）`);
      continue;
    }
    throw e;
  }
}

const size = (readFileSync(join(out, keepFixed))).length;
console.log(`便携版就绪 · v${version} · ${(size / 1024 / 1024).toFixed(2)} MB`);
console.log(`  保留  ${keepFixed}`);
console.log(`  保留  ${keepVer}`);
if (moved.length) {
  console.log(`  归档  ${moved.length} 个旧版 → OLD\\  ${moved.map((n) => basename(n, '.exe')).join('、')}`);
} else {
  console.log('  归档  无（本来就没有旧版）');
}