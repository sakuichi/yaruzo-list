import { test, expect } from '@playwright/test';

// ユーザーの依頼（2026-11-30）：あいさつの帯は一覧に重ねて出す。帯が消えても一覧が上がらない（押し間違えを防ぐため）。

test('あいさつの帯が出ているときと消えたあとで、タブや一覧の位置が変わらない', async ({ page }) => {
  await page.goto('./');
  const banner = page.getByTestId('greeting-banner');
  await expect(banner).toBeVisible();
  const tabsTop = async () => (await page.getByTestId('tab-all').boundingBox())!.y;

  const withBanner = await tabsTop();
  await banner.click();
  await expect(banner).toBeHidden();

  expect(await tabsTop()).toBe(withBanner);
});

test('帯はヘッダー（振り返り・設定のボタン）を隠さない', async ({ page }) => {
  await page.goto('./');
  const banner = page.getByTestId('greeting-banner');
  await expect(banner).toBeVisible();
  const b = (await banner.boundingBox())!;
  const gear = (await page.getByTestId('settings-open').boundingBox())!;
  expect(b.y).toBeGreaterThanOrEqual(gear.y + gear.height);
});
