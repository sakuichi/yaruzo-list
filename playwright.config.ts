import { defineConfig, devices } from '@playwright/test';

// E2E テスト：ビルドしたアプリを vite preview で配信し、実際のブラウザで操作して確かめる。
// PC（Chromium）と iPhone 相当（WebKit）の2通りで実行する。
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:4173/yaruzo-list/',
    trace: 'on-first-retry',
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
