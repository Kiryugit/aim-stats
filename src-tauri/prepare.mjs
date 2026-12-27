// 把前端白名单文件拷进 dist-tauri/，并把版本号同步到 tauri.conf.json 与 Cargo.toml。
// 目的：不给 tauri 一个「把整个仓库（含 .git / node_modules / 计划文档）打进去」的机会。
import { cp, mkdir, rm, readFile, writeFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const out = path.join(root, 'dist-tauri');

const ENTRIES = ['index.html', 'css', 'js', 'data', 'assets'];

/** 性能面板只在 EVXL_PERF=1 时挂进来。默认 false：release 包既不引用也不携带这个脚本 */
const PERF = process.env.EVXL_PERF === '1';
const PERF_SCRIPT = 'js/perf-monitor.js';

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

  // 性能面板：js 目录是整目录拷的，所以脚本一定进了 dist。
  // 开着 → 在 </body> 前补一行 script；关着 → 直接把文件删掉，包里不出现这个文件名。
  const htmlPath = path.join(out, 'index.html');
  const html = await readFile(htmlPath, 'utf8');
  if (PERF) {
    if (!html.includes(PERF_SCRIPT)) {
      const next = html.replace(/<\/body>/i, `  <script src="${PERF_SCRIPT}" defer></script>\n</body>`);
      if (next === html) throw new Error('index.html 里找不到 </body>，无法注入 perf-monitor');
      await writeFile(htmlPath, next, 'utf8');
    }
  } else {
    await rm(path.join(out, PERF_SCRIPT), { force: true });
  }

  /* 桌面端只带运行时真正读的 data 文件。账号表、history / history.backup、
     snapshot.json、leaderboard.json 都只给 tools / 服务端用，带进 exe 会泄露本地历史。 */
  const NEEDED_DATA = new Set(['snapshot.js', 'leaderboard.js', 'benchmarks.json']);
  const dataOut = path.join(out, 'data');
  if (await stat(dataOut).then((s) => s.isDirectory()).catch(() => false)) {
    for (const entry of await (await import('node:fs/promises')).readdir(dataOut)) {
      if (!NEEDED_DATA.has(entry)) await rm(path.join(dataOut, entry), { force: true });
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
    `[prepare] dist-tauri 就绪 · ${files} 个文件 · ${(bytes / 1024 / 1024).toFixed(2)} MB · v${version} · perf ${PERF ? 'ON' : 'OFF'}`
  );
};

main().catch((e) => {
  console.error('[prepare] 失败:', e);
  process.exit(1);
});