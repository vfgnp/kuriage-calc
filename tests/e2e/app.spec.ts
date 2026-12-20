// E2E テスト（基本設計書 10章）：既定値の結果、360px、URL・JSON の往復、CSP 違反・外部通信がないこと、
// PWA（manifest・Service Worker）、オフラインでの起動（Chromium だけ）。
import { expect, test as base, type BrowserContext, type Page } from '@playwright/test';

declare global {
  interface Window {
    __csp: string[];
    __copied: string | null;
  }
}

/** どのテストでも、CSP 違反・ページのエラー・外部への通信がないことを最後に確かめる。 */
const test = base.extend<{ guard: void }>({
  guard: [
    async ({ page, baseURL }, use) => {
      const origin = new URL(baseURL ?? '').origin;
      const errors: string[] = [];
      const external: string[] = [];
      await page.addInitScript(() => {
        window.__csp = [];
        document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
      });
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => {
        // SVG のファビコンを使えないブラウザが /favicon.ico を探しに行くのは、アプリの誤りではない
        if (m.type() === 'error' && !m.location().url.endsWith('/favicon.ico')) errors.push(m.text());
      });
      page.on('request', (r) => {
        const u = r.url();
        if (!u.startsWith(origin) && !u.startsWith('blob:') && !u.startsWith('data:')) external.push(u);
      });
      await use();
      const csp = await page.evaluate(() => window.__csp ?? []).catch(() => []);
      expect(csp, 'CSP 違反').toEqual([]);
      expect(errors, 'ページのエラー').toEqual([]);
      expect(external, '外部への通信').toEqual([]);
    },
    { auto: true },
  ],
});

const headline = (page: Page) => page.locator('.headline-title');
const gain = (page: Page) => page.locator('.headline-gain');
const balance = (page: Page) => page.getByLabel('今の残高');

async function setBalance(page: Page, value: string) {
  await balance(page).fill(value);
  await balance(page).blur();
}

async function openScenarioMenu(page: Page) {
  await page.getByRole('button', { name: /^シナリオ：/ }).click();
}

test('S5 既定値で「今すぐ」が最適、返済総額が168万円少なくなる', async ({ page }) => {
  await page.goto('./');
  await expect(headline(page)).toHaveText('繰上返済は今すぐがいちばん得');
  await expect(gain(page)).toHaveText('168万円');
  await expect(page.locator('.headline-plan')).toHaveText('300万円を返す');
  await expect(page.locator('.kpi', { hasText: '返済総額（控除を差し引いた額）' })).toContainText('4,258万円 → 4,090万円');
  await expect(page.getByText('満額ライン 3,000万円（控除21.0万円/年）')).toBeVisible();
});

test('S7 横幅 360px で横にはみ出さず、入力欄の文字は 16px 以上、見出しは 2 行以内', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('./');
  await expect(gain(page)).toHaveText('168万円');
  await page.getByRole('button', { name: 'くわしく見る' }).click();
  await expect(page.getByText('計画の比較')).toBeVisible();
  const m = await page.evaluate(() => {
    const de = document.documentElement;
    const h = document.querySelector<HTMLElement>('.headline-title')!;
    const fonts = [...document.querySelectorAll<HTMLElement>('input, select, textarea')].map((e) => parseFloat(getComputedStyle(e).fontSize));
    return {
      overflow: de.scrollWidth - de.clientWidth,
      minFont: Math.min(...fonts),
      lines: Math.round(h.getBoundingClientRect().height / parseFloat(getComputedStyle(h).lineHeight)),
    };
  });
  expect(m.overflow).toBeLessThanOrEqual(0);
  expect(m.minFont).toBeGreaterThanOrEqual(16);
  expect(m.lines).toBeLessThanOrEqual(2);
});

test('入力を変えると計算し直し、再読み込みしても入力が残る', async ({ page }) => {
  await page.goto('./');
  await setBalance(page, '2000');
  await expect(gain(page)).toHaveText('152万円');
  await page.reload();
  await expect(balance(page)).toHaveValue('2000');
  await expect(gain(page)).toHaveText('152万円');
});

test('残高を消すと計算を止めて理由を出し、見出しから欄に移れる', async ({ page }) => {
  await page.goto('./');
  await setBalance(page, '');
  await expect(headline(page)).toHaveText('入力を確かめてください（今の残高）');
  await page.getByRole('button', { name: '入力を確かめてください（今の残高）' }).click();
  await expect(balance(page)).toBeFocused();
});

/** URL をコピーしたときの文字を受け取る（ヘッドレスのブラウザではクリップボードが使えないことがあるため）。 */
async function captureClipboard(page: Page) {
  await page.addInitScript(() => {
    window.__copied = null;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (t: string) => {
          window.__copied = t;
        },
      },
    });
  });
}

async function freshPage(context: BrowserContext) {
  const page = await context.newPage();
  return page;
}

test('T9 URL の往復：コピーした URL を別の端末で開くと、確認してから同じ入力を読み込む', async ({ page, browser }) => {
  await captureClipboard(page);
  await page.goto('./');
  await setBalance(page, '2000');
  await expect(gain(page)).toHaveText('152万円');
  await openScenarioMenu(page);
  await page.getByRole('button', { name: 'URL をコピー' }).click();
  await expect(page.getByText('URL をコピーしました。この URL には入力した金額が含まれます')).toBeVisible();
  const url = await page.evaluate(() => window.__copied);
  expect(url).toMatch(/#s=z/);

  // 保存の入っていない別の端末（新しいコンテキスト）で開く
  const other = await browser.newContext({ locale: 'ja-JP', timezoneId: 'Asia/Tokyo' });
  const p2 = await freshPage(other);
  await p2.goto(url!);
  await expect(p2.getByText('この内容を読み込みますか？')).toBeVisible();
  await expect(p2.getByText('2,000万円')).toBeVisible();
  await p2.getByRole('button', { name: '読み込む' }).click();
  await expect(p2.getByLabel('今の残高')).toHaveValue('2000');
  await expect(p2.locator('.headline-gain')).toHaveText('152万円');
  await expect(p2.getByText('読み込みました')).toBeVisible();
  expect(new URL(p2.url()).hash).toBe('');
  await other.close();
});

test('T9 JSON の往復：保存したファイルを別の端末で読み込むと、同じシナリオが増える', async ({ page, browser }) => {
  await page.goto('./');
  await setBalance(page, '2500');
  await openScenarioMenu(page);
  await page.getByRole('button', { name: '名前を付けて保存' }).click();
  await page.getByLabel('シナリオ名').fill('E2E のシナリオ');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByRole('button', { name: 'シナリオ：E2E のシナリオ' })).toBeVisible();

  await openScenarioMenu(page);
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'すべてのシナリオ' }).click()]);
  expect(download.suggestedFilename()).toMatch(/^kuriage-calc-\d{8}\.json$/);
  const file = await download.path();

  const other = await browser.newContext({ locale: 'ja-JP', timezoneId: 'Asia/Tokyo' });
  const p2 = await freshPage(other);
  await p2.goto('./');
  await expect(p2.locator('.headline-gain')).toHaveText('168万円');
  await p2.locator('input[type="file"]').setInputFiles(file);
  await expect(p2.getByText('JSON の読み込み')).toBeVisible();
  await expect(p2.getByRole('checkbox', { name: 'E2E のシナリオ' })).toBeChecked();
  await p2.getByRole('button', { name: '追加する' }).click();
  await expect(p2.getByText('1件追加しました')).toBeVisible();
  // 入力中の内容は変わらない。シナリオを開くと読み込んだ入力になる
  await expect(p2.getByLabel('今の残高')).toHaveValue('3500');
  await p2.getByRole('button', { name: /^シナリオ：/ }).click();
  await p2.getByRole('button', { name: 'E2E のシナリオ' }).click();
  // 開いていたのは保存していない入力なので、切り替える前に確認が出る（DLG-03）
  await expect(p2.getByRole('heading', { name: '「保存していない入力」の変更を保存しますか？' })).toBeVisible();
  await p2.getByRole('button', { name: '保存しない' }).click();
  await expect(p2.getByLabel('今の残高')).toHaveValue('2500');
  await other.close();
});

test('S6 PWA：manifest の必須項目がそろい、Service Worker が動く', async ({ page, browserName }) => {
  await page.goto('./');
  const manifest = await page.evaluate(async () => {
    const href = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')!.href;
    return (await fetch(href)).json();
  });
  expect(manifest.name).toBe('繰上返済タイミング計算');
  expect(manifest.start_url).toBe('./');
  expect(manifest.display).toBe('standalone');
  const sizes = (manifest.icons as Array<{ sizes: string; purpose?: string }>).map((i) => `${i.sizes} ${i.purpose ?? 'any'}`);
  expect(sizes).toEqual(expect.arrayContaining(['192x192 any', '512x512 any', '512x512 maskable']));
  // Service Worker は Chromium だけで確かめる（基本設計書 10章。iPhone は実機で確かめる）
  if (browserName !== 'chromium') return;
  await expect
    .poll(() => page.evaluate(async () => (await navigator.serviceWorker.ready).active?.state))
    .toBe('activated');
});

test('S6 オフライン：一度開いたあとは、通信なしで起動・計算できる', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'オフラインと Service Worker は Chromium だけで確かめる（iPhone は実機）');
  await page.goto('./');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);

  await context.setOffline(true);
  await page.goto('./?debug=1');
  await expect(gain(page)).toHaveText('168万円');
  await setBalance(page, '2000');
  await expect(gain(page)).toHaveText('152万円');
  await context.setOffline(false);
});
