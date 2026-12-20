// 構成と安全の決まりを確かめる（基本設計書 3章・8章）。npm run lint で動かす。
// typescript-eslint が TypeScript 7 に未対応のため、ESLint の代わりにこのスクリプトで確かめる。
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, dirname, sep } from 'node:path';

const root = resolve(dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const src = join(root, 'src');

/** 層ごとに import してよい層（型だけの import は別に扱う）。 */
const ALLOWED = {
  domain: ['domain'],
  calc: ['calc', 'domain'],
  app: ['app', 'domain', 'calc'],
  infra: ['infra', 'app', 'domain', 'calc'],
  ui: ['ui', 'app'],
  styles: [],
  root: ['app', 'infra', 'ui', 'styles', 'domain', 'calc'],
};
/** 型だけなら import してよい層。 */
const TYPE_ONLY = { ui: ['domain', 'calc'] };

/** 外部パッケージを使ってよい層。 */
const PACKAGES = {
  domain: [],
  calc: ['javascript-lp-solver'],
  app: ['@preact/signals'],
  infra: [],
  ui: ['preact', '@preact/signals'],
  root: ['preact', '@preact/signals'],
};

const RULES = [
  { re: /\binnerHTML\b|\bouterHTML\b|insertAdjacentHTML/, msg: 'HTML 文字列を DOM に入れない' },
  { re: /dangerouslySetInnerHTML/, msg: 'dangerouslySetInnerHTML を使わない' },
  { re: /\beval\s*\(|new\s+Function\s*\(/, msg: 'eval / new Function を使わない' },
  { re: /\bdocument\.write\b/, msg: 'document.write を使わない' },
  { re: /\bfetch\s*\(|XMLHttpRequest|navigator\.sendBeacon|new\s+WebSocket/, msg: '外部に送信しない（通信の API を使わない）' },
];

const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(name)) files.push(p);
  }
})(src);

const LAYERS = ['domain', 'calc', 'app', 'infra', 'ui', 'styles'];
/** ファイルまたは import 先（拡張子なし・フォルダの index を含む）の層。 */
const layerOf = (path) => {
  const first = relative(src, path).split(sep)[0];
  return LAYERS.includes(first) ? first : 'root';
};

const problems = [];
const importRe = /^\s*(import|export)\s+(type\s+)?(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]|\bimport\(\s*()['"]([^'"]+)['"]\s*\)/gm;

for (const file of files) {
  const text = readFileSync(file, 'utf8');
  const rel = relative(root, file).replaceAll(sep, '/');
  const layer = layerOf(file);
  const lineOf = (i) => text.slice(0, i).split('\n').length;

  for (const m of text.matchAll(importRe)) {
    const typeOnly = Boolean(m[2]);
    const spec = m[3] ?? m[5];
    const at = `${rel}:${lineOf(m.index)}`;
    if (spec.startsWith('.')) {
      const target = resolve(dirname(file), spec);
      if (!target.startsWith(src)) continue;
      const to = layerOf(target);
      if (to === layer) continue;
      const ok = (ALLOWED[layer] ?? []).includes(to) || (typeOnly && (TYPE_ONLY[layer] ?? []).includes(to));
      if (!ok) problems.push(`${at} ${layer} から ${to} を import しない（${spec}）`);
      if (to === 'infra' && layer !== 'root' && layer !== 'infra') problems.push(`${at} infra は main.tsx だけがつなぐ`);
    } else if (!spec.startsWith('virtual:') && !spec.endsWith('?url') && !spec.endsWith('.css')) {
      const pkg = spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0];
      if (pkg.startsWith('node:')) {
        problems.push(`${at} Node の組み込みを使わない（${spec}）`);
        continue;
      }
      if (!(PACKAGES[layer] ?? []).includes(pkg)) problems.push(`${at} ${layer} では ${pkg} を使わない`);
    }
  }

  // コメントを除いてから禁止事項を探す
  const code = text.replace(/\/\*[\s\S]*?\*\//g, (s) => s.replace(/[^\n]/g, ' ')).replace(/(^|[^:])\/\/.*$/gm, '$1');
  for (const r of RULES) {
    for (const m of code.matchAll(new RegExp(r.re, 'g'))) problems.push(`${rel}:${lineOf(m.index)} ${r.msg}`);
  }
  if (!rel.endsWith('infra/logger.ts')) {
    for (const m of code.matchAll(/\bconsole\.\w+/g)) problems.push(`${rel}:${lineOf(m.index)} console は logger.ts だけで使う`);
  }
  if ((layer === 'calc' || layer === 'domain') && /\b(window|document|localStorage|navigator)\b/.test(code)) {
    problems.push(`${rel} ${layer} はブラウザの API に触れない`);
  }
}

if (problems.length) {
  for (const p of problems) process.stderr.write(`✗ ${p}\n`);
  process.stderr.write(`\n${problems.length} 件の違反\n`);
  process.exit(1);
}
process.stdout.write(`✓ ${files.length} ファイル：層の依存と禁止事項に違反なし\n`);
