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

for (const item of ['index.html', 'css', 'js', 'data']) {
  const src = path.join(ROOT, item);
  if (!fs.existsSync(src)) continue;
  fs.cpSync(src, path.join(OUT, item), { recursive: true });
}

fs.copyFileSync(path.join(ROOT, 'deploy', 'netlify', '_redirects'), path.join(OUT, '_redirects'));

// 调试用的性能面板不进公网包：它要配合 Tauri 后端的 perf-monitor feature 才有意义
fs.rmSync(path.join(OUT, 'js', 'perf-monitor.js'), { force: true });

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