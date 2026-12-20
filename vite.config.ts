import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

/** CSP（基本設計書 9.1）。開発サーバーは HMR にインラインのスクリプトを使うので、ビルド時だけ差し込む。 */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "worker-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

function cspPlugin(): Plugin {
  return {
    name: 'kuriage-csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      // 文字コードの指定の直後、どのスクリプトよりも前に置く
      handler: (html) => {
        const charset = '<meta charset="UTF-8" />';
        if (!html.includes(charset)) throw new Error('index.html に <meta charset="UTF-8" /> がありません');
        return html.replace(charset, `${charset}\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`);
      },
    },
  };
}

/** アプリの色（src/styles/tokens.css の明るい配色に合わせる）。 */
const BACKGROUND = '#fbf7f8';

/** PWA（基本設計書 6.4、外部設計書 S6）。 */
const pwa = VitePWA({
  // 新しい版は待機させ、BNR-01「更新する」で切り替える（勝手に再読み込みしない）
  registerType: 'prompt',
  // 登録処理は別ファイル（registerSW.js）。インラインのスクリプトを出さない（CSP）
  injectRegister: 'script',
  // 保存するファイルは下の globPatterns だけで決める（二重に載せない）
  includeAssets: [],
  includeManifestIcons: false,
  manifest: {
    id: './',
    name: '繰上返済タイミング計算',
    short_name: '繰上返済',
    description: '住宅ローンの繰上返済を、いつ・いくら返すと得かを計算します。入力は端末の中だけで計算・保存します。',
    lang: 'ja',
    dir: 'ltr',
    start_url: './',
    scope: './',
    display: 'standalone',
    orientation: 'any',
    background_color: BACKGROUND,
    theme_color: BACKGROUND,
    categories: ['finance', 'utilities'],
    icons: [
      { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  },
  workbox: {
    // ビルドしたファイルをすべて初回に保存する。実行中に別のファイルを取りに行かない
    // manifest.webmanifest はプラグインが自分で加える
    globPatterns: ['**/*.{html,js,css,svg,png}'],
    // ?debug=1 などを付けて開いても、オフラインで起動できるようにする
    navigateFallback: 'index.html',
    cleanupOutdatedCaches: true,
    clientsClaim: false,
    skipWaiting: false,
    runtimeCaching: [],
  },
  devOptions: { enabled: false },
});

export default defineConfig({
  base: './',
  plugins: [cspPlugin(), pwa],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  worker: { format: 'es' },
  build: { target: 'es2022', modulePreload: { polyfill: false } },
});
