import { test, expect, type Page } from '@playwright/test';

// 不具合の再現：iPhone の Safari で URL を長押し→ペーストしても、URL がタイトル欄に残る（2026-11-30 報告）。
// 推定原因：iPhone でコピーした URL は、貼り付けイベントの「text/plain」に入っていないことがあり、
// 貼り付けの処理（src/ui/entryForm.ts）が URL を見つけられずに、ブラウザの通常の貼り付けになっている。
// ここでは「text/plain が空で text/uri-list だけ」「貼り付けイベントに中身がない」の2通りを再現する。
// 貼り付けを止めなかったときは、ブラウザがするのと同じように文字を入れ、input（insertFromPaste）を送る。

async function pasteLikeBrowser(page: Page, data: Record<string, string>, inserted: string) {
  const input = page.getByTestId('entry-title');
  await input.focus();
  await input.evaluate(
    (el, { data, inserted }) => {
      const field = el as HTMLInputElement;
      const dt = new DataTransfer();
      for (const [type, value] of Object.entries(data)) dt.setData(type, value);
      const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
      const notPrevented = field.dispatchEvent(ev);
      if (notPrevented) {
        field.setRangeText(inserted, field.selectionStart ?? field.value.length, field.selectionEnd ?? field.value.length, 'end');
        field.dispatchEvent(new InputEvent('input', { inputType: 'insertFromPaste', bubbles: true }));
      }
    },
    { data, inserted },
  );
}

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== 'pc-chromium', '貼り付けの再現（DataTransfer の生成）は Chromium で行う');
});

test('iPhone の貼り付け：text/plain が空で text/uri-list だけでも、URL は URL 欄へ移り「＋詳細」が開く', async ({ page }) => {
  await page.goto('./');
  await pasteLikeBrowser(page, { 'text/uri-list': 'https://example.com/a' }, 'https://example.com/a');

  await expect(page.getByTestId('entry-url')).toBeVisible();
  await expect(page.getByTestId('entry-url')).toHaveValue('https://example.com/a');
  await expect(page.getByTestId('entry-title')).toHaveValue('');
});

test('iPhone の貼り付け：貼り付けイベントに中身がなくても、貼り付けた文字の URL は URL 欄へ移る', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('entry-title').fill('記事');
  await page.getByTestId('entry-title').press('End');
  await pasteLikeBrowser(page, {}, ' https://example.com/b');

  await expect(page.getByTestId('entry-url')).toBeVisible();
  await expect(page.getByTestId('entry-url')).toHaveValue('https://example.com/b');
  await expect(page.getByTestId('entry-title')).toHaveValue('記事');
});

test('iPhone の貼り付け：URL のない文字を貼り付けたときは、そのままタイトル欄に残る', async ({ page }) => {
  await page.goto('./');
  await pasteLikeBrowser(page, {}, '牛乳を買う');

  await expect(page.getByTestId('entry-title')).toHaveValue('牛乳を買う');
  await expect(page.getByTestId('entry-url')).toBeHidden();
});
