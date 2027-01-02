/* 打包一个可直接拖进 Netlify Drop 的静态站：dist-netlify/
 * 和 GitHub Pages 的版本唯一区别是多了 _redirects（把 /api/* 变成服务端转发）。
 * 用法：node tools/netlify-pack.mjs
 * 同时产出 dist-netlify.zip（Netlify Drop 直接吃 zip，省得手动压缩）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipDir } from './zip.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'dist-netlify');
const ZIP = path.join(ROOT, 'dist-netlify.zip');

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

for (const item of ['index.html', 'css', 'js', 'data', 'assets']) {
  const src = path.join(ROOT, item);
  if (!fs.existsSync(src)) continue;
  fs.cpSync(src, path.join(OUT, item), { recursive: true });
}

fs.copyFileSync(path.join(ROOT, 'deploy', 'netlify', '_redirects'), path.join(OUT, '_redirects'));
/* _headers 只在镜像上生效：给 /api/steam 与 /avimg 开跨域，
   让 GitHub Pages 那份纯静态站也能借镜像取头像。 */
fs.copyFileSync(path.join(ROOT, 'deploy', 'netlify', '_headers'), path.join(OUT, '_headers'));

// 调试用的性能面板不进公网包：它要配合 Tauri 后端的 perf-monitor feature 才有意义
fs.rmSync(path.join(OUT, 'js', 'perf-monitor.js'), { force: true });

/* data/ 里只有三个文件是浏览器真会读的：snapshot.js（SNAP_URL）、
   leaderboard.js（LB_URL）、benchmarks.json（fetch）。
   其余四个都不消费：
     snapshot.json      —— 抓快照的中间件，snapshot.mjs 注释里就写着「不进 git」
     history.json       —— 服务端（proxy 模式）落盘的本地历史
     history.backup.json—— 上面那份的备份
     accounts.json      —— 只被 tools/snapshot.mjs 读取的账号表
   带上它们对站点毫无作用，却会把个人的 Steam ID、成绩历史随公开站点一起发出去。
   之前每版都带了，白占 2.1MB，且是实打实的隐私暴露。 */
const NEEDED_DATA = new Set(['snapshot.js', 'leaderboard.js', 'benchmarks.json']);
const dataOut = path.join(OUT, 'data');
if (fs.existsSync(dataOut)) {
  const dropped = [];
  for (const e of fs.readdirSync(dataOut, { withFileTypes: true })) {
    if (e.isFile() && !NEEDED_DATA.has(e.name)) { fs.rmSync(path.join(dataOut, e.name), { force: true }); dropped.push(e.name); }
  }
  if (dropped.length) console.log('已排除非发布用数据：' + dropped.join('、'));
}

let bytes = 0;
const walk = (d) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else bytes += fs.statSync(p).size;
  }
};
walk(OUT);

const z = zipDir(OUT, ZIP);
console.log('打包完成：' + path.relative(ROOT, OUT) + '  ·  ' + (bytes / 1024).toFixed(0) + ' KB');
console.log('压缩包：' + path.relative(ROOT, ZIP) + '  ·  ' + z.files + ' 个文件  ·  ' + (z.packed / 1024).toFixed(0) + ' KB');
console.log('把这个 zip 拖进 https://app.netlify.com/drop 即可，线上会自动带 /api 转发。');
console.log('如果需要部署 POST 跳板函数（p0-relay），请改用 Netlify CLI 带函数部署：');
console.log('  npx netlify-cli deploy --prod --dir=dist-netlify --functions=deploy/netlify/functions');