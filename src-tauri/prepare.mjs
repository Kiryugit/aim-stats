// 把前端白名单文件拷进 dist-tauri/，并把版本号同步到 tauri.conf.json 与 Cargo.toml。
// 目的：不给 tauri 一个「把整个仓库（含 .git / node_modules / 计划文档）打进去」的机会。
import { cp, mkdir, rm, readFile, writeFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const out = path.join(root, 'dist-tauri');

const ENTRIES = ['index.html', 'css', 'js', 'data', 'assets'];

const readVersion = async () => {
  const html = await readFile(path.join(root, 'index.html'), 'utf8');
  const m =
    html.match(/name="evxl-version"\s+content="([\d.]+)"/) ||
    html.match(/evxl-version="([\d.]+)"/);
  if (!m) throw new Error('index.html 里找不到 evxl-version');
  return m[1];
};

const main = async () => {
  const version = await readVersion();
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });

  let bytes = 0;
  let files = 0;
  for (const entry of ENTRIES) {
    const src = path.join(root, entry);
    try {
      const info = await stat(src);
      const dest = path.join(out, entry);
      await cp(src, dest, { recursive: info.isDirectory() });
      const walk = async (p) => {
        const s = await stat(p);
        if (s.isDirectory()) {
          const subs = await (await import('node:fs/promises')).readdir(p);
          for (const sub of subs) await walk(path.join(p, sub));
        } else {
          bytes += (await stat(p)).size;
          files += 1;
        }
      };
      await walk(dest);
    } catch (e) {
      console.warn(`[prepare] 跳过 ${entry}: ${e.code || e.message}`);
    }
  }

  for (const [rel, from, to] of [
    ['src-tauri/tauri.conf.json', /"version":\s*"[^"]+"/, `"version": "${version}"`],
    ['src-tauri/Cargo.toml', /^version\s*=\s*"[^"]+"/m, `version = "${version}"`],
  ]) {
    const file = path.join(root, rel);
    const text = await readFile(file, 'utf8');
    const next = text.replace(from, to);
    if (next !== text) await writeFile(file, next, 'utf8');
  }

  console.log(
    `[prepare] dist-tauri 就绪 · ${files} 个文件 · ${(bytes / 1024 / 1024).toFixed(2)} MB · v${version}`
  );
};

main().catch((e) => {
  console.error('[prepare] 失败:', e);
  process.exit(1);
});