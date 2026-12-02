import { test, expect, type Page, type Locator } from '@playwright/test';

// 39章 プライバシーと注意事項（案1 アプリの中で開く。2026-12-03 承認。お問い合わせは載せない）。承認済みテスト項目 #1〜#3（E2E）。
// 設定画面のバージョンのすぐ上に「プライバシーと注意事項」のボタンがあり、押すと全画面の説明（role="dialog"）が開く。

const HEADINGS = ['入力したことの保存先', '配信について', 'シェアについて', 'データが消える場面', '免責'];
const BODY_WORDS = ['外部へ送信することはありません', 'GitHub Pages', 'バックアップを書き出す', '責任を負いかねます'];

async function openSettings(page: Page): Promise<Locator> {
  await page.getByTestId('settings-open').click();
  const settings = page.getByTestId('settings');
  await expect(settings).toBeVisible();
  return settings;
}

async function openPrivacy(page: Page): Promise<{ settings: Locator; view: Locator }> {
  const settings = await openSettings(page);
  const button = settings.getByTestId('settings-privacy');
  await button.scrollIntoViewIfNeeded();
  await button.click();
  const view = page.getByTestId('privacy-view');
  await expect(view).toBeVisible();
  return { settings, view };
}

test.describe('#1 設定画面から開く・見出しと本文', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('./');
  });

  test('#1 設定画面のバージョンの上に「プライバシーと注意事項」がある', async ({ page }) => {
    const settings = await openSettings(page);

    const button = settings.getByTestId('settings-privacy');
    await expect(button).toHaveCount(1);
    await button.scrollIntoViewIfNeeded();
    await expect(button).toBeVisible();
    await expect(button).toHaveText('プライバシーと注意事項');
    expect(await button.evaluate((el) => el.tagName)).toBe('BUTTON');

    // バージョンより上にある
    const version = settings.getByTestId('settings-version');
    const buttonBox = await button.boundingBox();
    const versionBox = await version.boundingBox();
    expect(buttonBox && versionBox).toBeTruthy();
    expect(buttonBox!.y + buttonBox!.height).toBeLessThanOrEqual(versionBox!.y);
  });

  test('#1 押すと説明が開き、見出し5つが順にそろい、お問い合わせは無い', async ({ page }) => {
    const { view } = await openPrivacy(page);

    await expect(view).toHaveCount(1);
    await expect(view).toHaveAttribute('role', 'dialog');
    await expect(view).toHaveAttribute('aria-label', 'プライバシーと注意事項');

    // 見出し（h3）は5つ、この順
    await expect(view.locator('h3')).toHaveText(HEADINGS);

    // お問い合わせは載せない
    await expect(view).not.toContainText('お問い合わせ');
  });

  test('#1 冒頭に日付があり、本文に大事な言葉を含む', async ({ page }) => {
    const { view } = await openPrivacy(page);

    // 冒頭（最初の見出しより前）に日付
    await expect(view).toContainText('2026年12月3日');
    const text = (await view.textContent()) ?? '';
    const dateAt = text.indexOf('2026年12月3日');
    const firstHeadingAt = text.indexOf(HEADINGS[0]);
    expect(dateAt).toBeGreaterThanOrEqual(0);
    expect(firstHeadingAt).toBeGreaterThan(dateAt);

    for (const word of BODY_WORDS) {
      await expect(view).toContainText(word);
    }
  });
});

test.describe('#2 閉じる', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('./');
  });

  test('#2 閉じるボタンで閉じ、設定画面は開いたまま', async ({ page }) => {
    const { settings, view } = await openPrivacy(page);

    await page.getByTestId('privacy-close').click();

    await expect(view).toHaveCount(0);
    await expect(settings).toBeVisible();
    await expect(settings.getByTestId('settings-privacy')).toBeVisible();
  });

  test('#2 Escape で閉じ、設定画面は開いたまま', async ({ page }) => {
    const { settings, view } = await openPrivacy(page);

    await page.keyboard.press('Escape');

    await expect(view).toHaveCount(0);
    await expect(settings).toBeVisible();
    await expect(settings.getByTestId('settings-privacy')).toBeVisible();
  });
});

test.describe('#3 外へ通信しない', () => {
  test('#3 開いても、ページの origin 以外へのリクエストが0件', async ({ page, baseURL }) => {
    const origin = new URL(baseURL!).origin;
    const outside: string[] = [];
    page.on('request', (req) => {
      const url = new URL(req.url());
      // data: / blob: はネットワークに出ないので数えない
      if (url.protocol === 'data:' || url.protocol === 'blob:') return;
      if (url.origin !== origin) outside.push(req.url());
    });

    await page.goto('./');
    const { view } = await openPrivacy(page);
    await expect(view.locator('h3')).toHaveCount(HEADINGS.length);
    await page.waitForLoadState('networkidle');

    expect(outside).toEqual([]);
  });

  test('#3 説明の中にリンク（a 要素）が無い', async ({ page }) => {
    await page.goto('./');
    const { view } = await openPrivacy(page);

    await expect(view.locator('a')).toHaveCount(0);
  });
});
