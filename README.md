# kuriage-calc

住宅ローンの繰上返済タイミング計算アプリ（PWA）。設計は外部設計書・基本設計書・画面設計書を参照。

## 段階① 計算ロジック（src/calc）

| ファイル | 中身 |
|---|---|
| `src/domain/` | 入力・結果の型、既定値、入力の整形 |
| `src/calc/context.ts` | 月の番号・暦年・候補（今すぐ／毎年1月）の対応、元利均等の返済額 |
| `src/calc/simulate.ts` | 月ごとの計算（繰上返済 → 返済額 → 利息・未払利息 → 12月の控除、10年要件） |
| `src/calc/linear.ts` | 厳密に解ける条件での速い評価（月ごとの計算と同じ値） |
| `src/calc/optimizeSingle.ts` | 1回だけの最適 |
| `src/calc/optimizeBudget.ts` | 予算を分けた最適（整数計画 + 局所探索） |
| `src/calc/solver/lp.ts` | 整数計画（javascript-lp-solver の線形計画 + 自前の分枝限定法） |
| `src/calc/robustness.ts` | 答えが変わる金利の幅、シナリオ比較 |
| `src/calc/index.ts` | `calculateAll(input)`：画面に出す結果をすべて作る |

## 確認のしかた

```sh
npm install
npm test          # 単体テスト・prototype との照合・全通り計算との照合
npm run bench     # 計算時間（T10）。結果は tests/perf/last-run.txt
npm run typecheck
```

## 段階② 画面（src/app・src/infra・src/ui）

| フォルダ | 中身 |
|---|---|
| `src/domain/raw.ts`・`validate.ts` | 画面の入力（文字のまま）と入力チェック V-01〜V-32 |
| `src/app/` | 状態（signals）と操作。画面は `actions` だけを呼ぶ |
| `src/infra/worker/` | 計算ワーカー（最新の依頼だけ採用、300 ミリ秒以上なら作り直し、10 秒で打ち切り） |
| `src/infra/storage/` | 端末への保存（localStorage、壊れた値は broken に退避） |
| `src/infra/share/` | URL（`#s=`、圧縮）と JSON ファイル |
| `src/ui/` | 画面（Preact）。文言は `src/ui/text.ts` にまとめてある |
| `scripts/check-arch.mjs` | 層の依存と禁止事項（innerHTML・eval・通信・console）の確認 |

### 確認のしかた

```sh
npm run check     # 型チェック + 構成の確認 + テスト（計算・入力チェック・保存・URL/JSON・画面）
npm run dev       # http://localhost:5173 を開く
```

ブラウザでの確認（ブラウザの開発者ツールを使う）

1. 既定値で「繰上返済は今すぐがいちばん得」「168万円」「300万円を返す」と出る。その下に「残高と住宅ローン控除の満額ライン」のグラフが出て、3,000万円の点線と、2028年（最適な計画）・2031年（しない場合）に下回ることが書かれている。
2. 残高を消して欄を離れる → 見出しが「入力を確かめてください（今の残高）」、金額は「−」。見出しを押すと残高の欄へ移る。
3. 金利の表で「＋ 行を足す」→ 5年後・同じ金利の行が増える。「何年後から」を書き換えて欄を離れると並べ替わる。
4. 「くわしく見る」を開く → 計画の比較・年ごとの明細・答えが変わる金利の幅が出る。閉じた状態は再読み込みしても保たれる。
5. シナリオ：名前を付けて保存 → 入力を変えると名前に「●」→ 上書き保存で消える。別のシナリオに切り替えると保存の確認が出る。
6. URL をコピー → 別のタブに貼り付けて開く → 「この内容を読み込みますか？」が出る。
7. シナリオのメニューの「JSON で保存」→ 同じメニューの「JSON を読み込む」で保存したファイルを選ぶ → 一覧が出る。
8. 幅 360px（開発者ツールの端末表示）で、横にはみ出さない・入力欄の文字が 16px・見出しが 2 行以内。
9. OS をダークモードにすると暗い配色になる。
10. 再読み込みしても入力が残る。「…」→「すべてのデータを削除」で消える。

## 段階③ PWA（オフライン・ホーム画面・更新のお知らせ）

| ファイル | 中身 |
|---|---|
| `vite.config.ts` | vite-plugin-pwa の設定（manifest、全ファイルの precache、新しい版は待機させる） |
| `src/infra/pwa/updateService.ts` | 新しい版の検出と「更新する」での切り替え（ブラウザ標準の API だけを使う） |
| `scripts/make-icons.mjs` | アイコン（192・512・maskable・apple-touch-icon 180・favicon.svg）を作る。`npm run icons` |
| `scripts/check-build.mjs` | ビルド結果の確認（manifest・アイコン・precache・CSP・インラインなし・外部 URL なし）。`npm run build` の最後に動く |

### 確認のしかた

```sh
npm run check
npm run build     # 最後に「✓ dist：…」と出る
npm run preview   # http://127.0.0.1:4173 を開く
```

Chrome / Edge の開発者ツール（F12）→「Application」タブで確かめる。

1. **Manifest**：名前・アイコンが表示され、エラーが出ていない。アドレスバーにインストールのボタンが出る。
2. **Service Workers**：`sw.js` が activated。**Cache storage** に 11 ファイル。
3. **オフライン**：一度再読み込みしてから、`npm run preview` を止める（Ctrl+C）か「Network」タブで Offline にして再読み込み → そのまま起動し、入力を変えると計算し直す。
4. **更新のお知らせ**：preview を開いたまま、`package.json` の version を一時的に変えて `npm run build` → `npm run preview` → ページを再読み込み → 「新しい版があります」が出る（勝手には切り替わらない）。「更新する」で新しい版になり、入力は残る。終わったら version を戻す。
5. **Console**：CSP の違反などのエラーが出ていない。

iPhone での「ホーム画面に追加」と機内モードでの起動は、④で公開したあと（HTTPS が必要）に実機で確かめる。

## 段階④ 公開（GitHub Pages・GitHub Actions）

| ファイル | 中身 |
|---|---|
| `.github/workflows/ci.yml` | lint → 型 → テスト・分岐カバレッジ → ビルド → E2E・Lighthouse → 公開。どれかが落ちたら公開しない。公開は main への push だけ |
| `.github/dependabot.yml` | npm と GitHub Actions の更新を毎週確かめる（javascript-lp-solver は手で確かめてから上げる） |
| `playwright.config.ts`・`tests/e2e/` | E2E（既定値、360px、URL・JSON の往復、CSP 違反・外部通信なし、PWA、オフライン） |
| `lighthouserc.json`・`lighthouserc.dark.json` | Lighthouse（アクセシビリティ 90 以上、コントラスト、レイアウトのずれ、サイズ）。ライトとダーク |
| `.node-version` | CI の Node.js の版（26） |

### 手元での確認

```sh
npm run check        # 型 + 構成 + テスト
npm run coverage     # 分岐カバレッジ（calc・domain 90% 以上）
npm run build        # ビルドとビルド結果の確認
npm run e2e          # E2E（手元では入っている Chrome を使う。WebKit は CI だけ）
npm run lighthouse   # Lighthouse（Chrome が必要。結果は .lighthouseci/ に保存し、外部には送らない）
```

`npm run lighthouse` で Chrome が見つからないときは、`CHROME_PATH` に chrome.exe の場所を入れる。

### 初めて公開する手順

1. GitHub で**公開**リポジトリ `kuriage-calc` を作る（README などは付けず、空のまま）。
2. このフォルダで最初のコミットを作り、push する。

   ```sh
   git init -b main
   git add -A
   git commit -m "繰上返済タイミング計算アプリ（PWA）"
   git remote add origin https://github.com/<GitHubのID>/kuriage-calc.git
   git push -u origin main
   ```

3. リポジトリの **Settings → Pages → Build and deployment → Source** を **GitHub Actions** にする。
4. **Settings → Pages** で **Enforce HTTPS** に印が付いていることを確かめる。
5. **Settings → Environments → github-pages → Deployment branches** が `main` だけになっていることを確かめる。
6. **Settings → Actions → General → Workflow permissions** を **Read repository contents and packages permissions** にする（公開ジョブだけがワークフローの中で権限を足す）。
7. **Settings → Advanced Security**（または Code security）で **Dependabot alerts** と **Dependabot security updates** を有効にする。
8. **Actions** タブで「CI と公開」が緑になるのを待つ（初回は Pages の設定のあとに **Re-run all jobs**）。
9. `https://<GitHubのID>.github.io/kuriage-calc/` を開く。

### 公開後の確認（実機）

1. **Windows の Edge / Chrome**：開発者ツール → Application → Manifest でインストール可能と出る。アドレスバーからインストールできる。Network で公開先以外への通信がない。
2. **iPhone Safari**：共有 →「ホーム画面に追加」→ ホーム画面から起動 → 機内モードにして閉じてから再び起動し、入力と計算ができる。画面の上下（ノッチ・ホームバー）に文字が隠れない。「URL をコピー」で共有シートが出る。「JSON で保存」で共有シートが出る。
3. **更新**：`package.json` の version を上げて main に push → 公開されたら、開いていたアプリを再読み込み →「新しい版があります」→「更新する」。

## ライセンス

[Apache License 2.0](LICENSE)
