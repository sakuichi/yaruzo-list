import { defineConfig, devices } from '@playwright/test';

// E2E テスト：ビルドしたアプリを vite preview で配信し、実際のブラウザで操作して確かめる。
// PC（Chromium）と iPhone 相当（WebKit）の2通りで実行する。
/** 「チュートリアル済み」の印だけを入れた保存データ（ほかは空。キーはアプリと同じ yaruzo-list:data） */
const TUTORIAL_DONE = {
  cookies: [],
  origins: [
    {
      origin: 'http://localhost:4173',
      localStorage: [
        { name: 'yaruzo-list:data', value: JSON.stringify({ version: 1, items: [], logs: [], prefs: { tutorialDone: true, checkHintDone: true } }) },
      ],
    },
  ],
};

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:4173/yaruzo-list/',
    // GitHub 上では、1回目の記録（trace：画面と操作の流れ）を取り、落ちたときだけ残す。やり直しで通った「ときどき落ちる」テストも原因を追えるように（2026-12-04 ユーザー承認の案B）
    trace: process.env.CI ? 'retain-on-first-failure' : 'on-first-retry',
    // 段階6（チュートリアル）：初めて開くとチュートリアルが画面をふさぐので、全テストの開始時に「チュートリアル済み」の印だけを入れておく
    // （2026-12-01 にユーザーが承認した案1。各テストの中身は変えない）。チュートリアル自体のテストは、
    // test.use({ storageState: { cookies: [], origins: [] } }) でこの印を外して、本当に空のデータから始める（e2e/tutorial.spec.ts など）
    storageState: TUTORIAL_DONE,
  },
  projects: [
    { name: 'pc-chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'iphone-webkit', use: { ...devices['iPhone 13'] } },
  ],
  webServer: {
    command: 'npm run build && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173/yaruzo-list/',
    // 既に動いているサーバーを使い回すと、古いビルドをテストしてしまうことがあるため、毎回ビルドして立て直す
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
