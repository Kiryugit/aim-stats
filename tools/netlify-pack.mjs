/* 打包一个可直接拖进 Netlify Drop 的静态站：dist-netlify/
 * 和 GitHub Pages 的版本唯一区别是多了 _redirects（把 /api/* 变成服务端转发）。
 * 用法：node tools/netlify-pack.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'dist-netlify');

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

for (const item of ['index.html', 'css', 'js', 'data']) {
  const src = path.join(ROOT, item);
  if (!fs.existsSync(src)) continue;
  fs.cpSync(src, path.join(OUT, item), { recursive: true });
}

fs.copyFileSync(path.join(ROOT, 'deploy', 'netlify', '_redirects'), path.join(OUT, '_redirects'));

let bytes = 0;
const walk = (d) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else bytes += fs.statSync(p).size;
  }
};
walk(OUT);

console.log('打包完成：' + path.relative(ROOT, OUT) + '  ·  ' + (bytes / 1024).toFixed(0) + ' KB');
console.log('把这个文件夹整个拖进 https://app.netlify.com/drop 即可，线上会自动带 /api 转发。');