import { test, expect } from '@playwright/test';

// 不具合の再現テスト：スマホから LAN の http で開くと「安全でない接続」になり、crypto.randomUUID が使えない。
// その状態でも登録できること。
test('crypto.randomUUID が使えない環境でも、入力欄から登録できる', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Crypto.prototype, 'randomUUID', { value: undefined, configurable: true });
  });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./');

  await page.getByTestId('entry-title').fill('スマホから登録');
  await page.getByTestId('entry-add').click();

  await expect(page.getByTestId('item-row').filter({ hasText: 'スマホから登録' })).toHaveCount(1);
  expect(errors).toEqual([]);
});
