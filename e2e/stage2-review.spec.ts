import { test, expect, type Page } from '@playwright/test';

// 段階2 のレビュー指摘の再現テスト。

test('指摘2：ビルドした Service Worker のキャッシュ一覧に index.html が入っている（画面だけを変えた公開でも版が変わるように）', async ({ request }) => {
  const res = await request.get('./sw.js');
  expect(res.ok()).toBe(true);
  const body = await res.text();
  expect(body).toContain('"index.html"');
});

test.describe('指摘3：ふつうの貼り付けで、貼り付けた部分だけから URL を分ける', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'pc-chromium', '貼り付けの再現（DataTransfer の生成）は Chromium で行う');
  });

  test('手で URL を打ったあとに、URL のない文字を貼り付けても、打った URL はタイトル欄に残る', async ({ page }) => {
    await page.goto('./');
    const input = page.getByTestId('entry-title');
    await input.fill('https://example.com/typed ');
    await input.press('End');
    await input.evaluate((el) => {
      const field = el as HTMLInputElement;
      // 中身を読めない貼り付け（iPhone で起きうる）。ブラウザがそのまま文字を入れる
      const notPrevented = field.dispatchEvent(new ClipboardEvent('paste', { clipboardData: new DataTransfer(), bubbles: true, cancelable: true }));
      if (notPrevented) {
        field.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertFromPaste', bubbles: true, cancelable: true }));
        field.setRangeText('を読む', field.selectionStart ?? field.value.length, field.selectionEnd ?? field.value.length, 'end');
        field.dispatchEvent(new InputEvent('input', { inputType: 'insertFromPaste', bubbles: true }));
      }
    });

    await expect(input).toHaveValue('https://example.com/typed を読む');
    await expect(page.getByTestId('entry-url')).toBeHidden();
  });
});

test.describe('指摘7：📋 は打ちかけのタイトルを消さない', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'pc-chromium', 'クリップボードの許可と書き込みは Chromium で行う');
  });

  async function openWithClipboard(page: Page, text: string): Promise<void> {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('./');
    await page.evaluate((t) => navigator.clipboard.writeText(t), text);
  }

  test('タイトルを書いてから URL だけを 📋 で入れると、タイトルはそのまま残り、URL は URL 欄に入る', async ({ page }) => {
    await openWithClipboard(page, 'https://example.com/only');
    await page.getByTestId('entry-title').fill('あとで読む記事');
    await page.getByTestId('entry-paste').click();

    await expect(page.getByTestId('entry-url')).toHaveValue('https://example.com/only');
    await expect(page.getByTestId('entry-title')).toHaveValue('あとで読む記事');
  });
});
