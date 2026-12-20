// ビルドした dist を確かめる（外部設計書 S6、基本設計書 6.4・9.1）。npm run build の最後に動く。
// manifest の必須項目とアイコン、Service Worker が全ファイルを保存すること、CSP、インラインのスクリプトがないこと、外部の URL がないこと。
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';

const root = resolve(dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const dist = join(root, 'dist');
const problems = [];
const fail = (m) => problems.push(m);

if (!existsSync(join(dist, 'index.html'))) {
  process.stderr.write('dist/index.html がありません。先に vite build を動かしてください\n');
  process.exit(1);
}

const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else files.push(relative(dist, p).split(sep).join('/'));
  }
})(dist);

/** PNG の幅と高さ。 */
function pngSize(file) {
  const b = readFileSync(join(dist, file));
  if (b.readUInt32BE(0) !== 0x89504e47) return null;
  return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`;
}

// ---- index.html ----
const html = readFileSync(join(dist, 'index.html'), 'utf8');
const head = html.slice(0, html.indexOf('</head>'));
const cspAt = head.indexOf('http-equiv="Content-Security-Policy"');
const firstScript = head.indexOf('<script');
if (cspAt < 0) fail('index.html に CSP の meta がない');
else if (firstScript >= 0 && cspAt > firstScript) fail('CSP の meta がスクリプトより後ろにある');
const csp = /http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(html)?.[1] ?? '';
for (const d of ["script-src 'self'", "connect-src 'self'", "worker-src 'self'", "style-src 'self'", "object-src 'none'"]) {
  if (!csp.includes(d)) fail(`CSP に ${d} がない`);
}
if (/unsafe-inline|unsafe-eval/.test(csp)) fail('CSP に unsafe-inline / unsafe-eval がある');
for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
  if (!/\bsrc=/.test(m[1]) || m[2].trim()) fail(`インラインのスクリプトがある：${m[0].slice(0, 60)}`);
}
if (/<style\b/.test(html) || /\sstyle="/.test(html)) fail('インラインのスタイルがある');
if (!/<link rel="manifest" href="\.\/manifest\.webmanifest">/.test(html)) fail('manifest の link がない');
if (!/<script id="vite-plugin-pwa:register-sw" src="\.\/registerSW\.js"><\/script>/.test(html)) fail('registerSW.js の読み込みがない');
const apple = /<link rel="apple-touch-icon" href="\.\/([^"]+)"/.exec(html)?.[1];
if (!apple || !files.includes(apple)) fail('apple-touch-icon がない');
else if (pngSize(apple) !== '180x180') fail(`apple-touch-icon が 180x180 でない（${pngSize(apple)}）`);
for (const m of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
  if (/^(https?:)?\/\//.test(m[1])) fail(`index.html に外部の URL：${m[1]}`);
  else if (m[1].startsWith('/')) fail(`index.html に / で始まるパス（GitHub Pages の下の階層で動かない）：${m[1]}`);
}

// ---- manifest ----
const manifest = JSON.parse(readFileSync(join(dist, 'manifest.webmanifest'), 'utf8'));
for (const k of ['name', 'short_name', 'start_url', 'display', 'icons']) if (!manifest[k]) fail(`manifest に ${k} がない`);
if (manifest.display !== 'standalone') fail('manifest の display が standalone でない');
if (manifest.start_url !== './' || manifest.scope !== './') fail('manifest の start_url・scope が ./ でない');
const need = [
  ['192x192', 'any'],
  ['512x512', 'any'],
  ['512x512', 'maskable'],
];
for (const [sizes, purpose] of need) {
  const icon = (manifest.icons ?? []).find((i) => i.sizes === sizes && (i.purpose ?? 'any').split(' ').includes(purpose));
  if (!icon) fail(`manifest に ${sizes} ${purpose} のアイコンがない`);
  else if (!files.includes(icon.src)) fail(`アイコンのファイルがない：${icon.src}`);
  else if (pngSize(icon.src) !== sizes) fail(`${icon.src} の大きさが ${sizes} でない（${pngSize(icon.src)}）`);
}

// ---- Service Worker の precache ----
const sw = readFileSync(join(dist, 'sw.js'), 'utf8');
const precached = [...sw.matchAll(/\{url:"([^"]+)",revision:/g)].map((m) => m[1]);
const dup = precached.filter((u, i) => precached.indexOf(u) !== i);
if (dup.length) fail(`precache に同じファイルが二重にある：${dup.join(', ')}`);
// sw.js と workbox-*.js はブラウザが Service Worker として保存するので precache に入れない
const mustCache = files.filter((f) => !/^(sw\.js|workbox-[\w-]+\.js)$/.test(f) && !f.endsWith('.map'));
for (const f of mustCache) if (!precached.includes(f)) fail(`precache に入っていない：${f}`);
if (!/SKIP_WAITING/.test(sw)) fail('sw.js が SKIP_WAITING を受け付けない（「更新する」が効かない）');
if (/skipWaiting\(\)\s*[,;]\s*/.test(sw.replace(/"SKIP_WAITING"===\w+\.data\.type&&self\.skipWaiting\(\)/, ''))) {
  fail('sw.js が自動で切り替わる（勝手に再読み込みしない、に反する）');
}
if (!/createHandlerBoundToURL\("index\.html"\)/.test(sw)) fail('オフラインで index.html を返す設定がない');

// ---- 外部の URL（送信先になりうるもの）がないこと ----
const ALLOWED_URL = /^https?:\/\/www\.w3\.org\//;
for (const f of files.filter((f) => f.endsWith('.js'))) {
  const text = readFileSync(join(dist, f), 'utf8');
  for (const m of text.matchAll(/https?:\/\/[^\s"'`)\\]+/g)) {
    // Workbox のエラーメッセージに入っている説明ページの URL（文字列だけで、取りには行かない）
    if (/^workbox-[\w-]+\.js$/.test(f) && /^https:\/\/bit\.ly\/wb-/.test(m[0])) continue;
    if (!ALLOWED_URL.test(m[0])) fail(`${f} に外部の URL：${m[0]}`);
  }
}

if (problems.length) {
  for (const p of problems) process.stderr.write(`✗ ${p}\n`);
  process.stderr.write(`\n${problems.length} 件の問題\n`);
  process.exit(1);
}
process.stdout.write(
  `✓ dist：manifest・アイコン（192/512/maskable/180）・precache ${precached.length} ファイル・CSP・インラインなし・外部 URL なし\n`,
);
