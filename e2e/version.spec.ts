import { test, expect, type Page, type Locator } from '@playwright/test';

// 38章 設定画面にバージョンを出す（案1：日時とコミット。2026-12-02 承認）。承認済みテスト項目 #3（E2E）。
// E2E は vite preview でビルドしたものを見るので、__APP_BUILD__ が埋め込まれ「バージョン YYYY.MM.DD HH:mm（コミット）」になる。
// コミットは git の短いハッシュ（7文字の16進）か、取れなかったときの「不明」。

const VERSION_TEXT = /^バージョン \d{4}\.\d{2}\.\d{2} \d{2}:\d{2}（([0-9a-f]{7}|不明)）$/;

async function openSettings(page: Page): Promise<Locator> {
  await page.getByTestId('settings-open').click();
  const settings = page.getByTestId('settings');
  await expect(settings).toBeVisible();
  return settings;
}

test.describe('#3 設定画面のバージョン', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('./');
  });

  test('#3 設定画面のいちばん下に「バージョン YYYY.MM.DD HH:mm（コミット）」が見える', async ({ page }) => {
    const settings = await openSettings(page);

    // 設定画面の中にある
    const version = settings.getByTestId('settings-version');
    await expect(version).toHaveCount(1);
    await version.scrollIntoViewIfNeeded();
    await expect(version).toBeVisible();

    // 文の形
    await expect(version).toHaveText(VERSION_TEXT);
    expect(((await version.textContent()) ?? '').startsWith('バージョン ')).toBe(true);

    // いちばん下：今の最後の行（バックアップから戻す）より下にある
    const lastRowBox = await settings.getByTestId('settings-backup-import').boundingBox();
    const versionBox = await version.boundingBox();
    expect(lastRowBox && versionBox).toBeTruthy();
    expect(versionBox!.y).toBeGreaterThanOrEqual(lastRowBox!.y + lastRowBox!.height);
  });
});
