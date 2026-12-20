// E2E テスト（基本設計書 10章）：ビルドしたアプリを npm run preview で配信して確かめる。
// CI では Playwright の Chromium と WebKit を使う。手元では入っている Chrome を使い（ブラウザのダウンロード不要）、
// WebKit は PW_WEBKIT=1 のときだけ動かす（npx playwright install webkit が必要）。
import { defineConfig, devices } from '@playwright/test';

const CI = Boolean(process.env.CI);
const BASE_URL = 'http://127.0.0.1:4173/';

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  reporter: CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: BASE_URL,
    locale: 'ja-JP',
    timezoneId: 'Asia/Tokyo',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run preview',
    url: BASE_URL,
    reuseExistingServer: !CI,
    timeout: 60_000,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], ...(CI ? {} : { channel: process.env.PW_CHANNEL ?? 'chrome' }) },
    },
    ...(CI || process.env.PW_WEBKIT ? [{ name: 'webkit', use: { ...devices['Desktop Safari'] } }] : []),
  ],
});
