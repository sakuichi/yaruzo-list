import { test, expect, type Page } from '@playwright/test';

// 登録後の「＋詳細」（要件 E-13。2026-11-30 に変更）：
// 閉じるのは、URL の貼り付け・📋・共有で自動で開いたときだけ。自分で開いたときは、URL を貼り付けても開いたまま。

async function pasteIntoTitle(page: Page, text: string): Promise<void> {
  const input = page.getByTestId('entry-title');
  await input.focus();
  await input.evaluate((el, t) => {
    const dt = new DataTransfer();
    dt.setData('text/plain', t);
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, text);
}

test('自分で「＋詳細」を開いてから URL 付きの文字を貼り付けて登録しても、「＋詳細」は開いたまま', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'pc-chromium', '貼り付けの再現（DataTransfer の生成）は Chromium で行う');
  await page.goto('./');
  const more = page.getByTestId('entry-more');
  await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'true'); // 前提：自分で開いた

  await pasteIntoTitle(page, '記事 https://example.com/p');
  await expect(page.getByTestId('entry-url')).toHaveValue('https://example.com/p'); // 前提：URL 欄へ移った
  await page.getByTestId('entry-add').click();

  await expect(page.getByTestId('item-row')).toHaveCount(1);
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId('entry-url')).toHaveValue('');
});

test('自分で開いた「＋詳細」は、続けて2件登録しても開いたまま', async ({ page }) => {
  await page.goto('./');
  const more = page.getByTestId('entry-more');
  await more.click();

  await page.getByTestId('entry-title').fill('1つめ');
  await page.getByTestId('entry-add').click();
  await page.getByTestId('entry-title').fill('2つめ');
  await page.getByTestId('entry-add').click();

  await expect(page.getByTestId('item-row')).toHaveCount(2);
  await expect(more).toHaveAttribute('aria-expanded', 'true');
});

test('貼り付けで自動で開いた「＋詳細」は、登録したら閉じ、そのあと自分で開いて登録すると開いたまま', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'pc-chromium', '貼り付けの再現（DataTransfer の生成）は Chromium で行う');
  await page.goto('./');
  const more = page.getByTestId('entry-more');
  await pasteIntoTitle(page, '記事 https://example.com/p');
  await expect(more).toHaveAttribute('aria-expanded', 'true'); // 前提：自動で開いた
  await page.getByTestId('entry-add').click();
  await expect(more).toHaveAttribute('aria-expanded', 'false');

  await more.click();
  await page.getByTestId('entry-title').fill('メモ');
  await page.getByTestId('entry-add').click();

  await expect(page.getByTestId('item-row')).toHaveCount(2);
  await expect(more).toHaveAttribute('aria-expanded', 'true');
});

test('共有（?title=&url=）で開いて自動で開いた「＋詳細」は、登録したら閉じる', async ({ page }) => {
  await page.goto('./?title=' + encodeURIComponent('記事') + '&url=' + encodeURIComponent('https://example.com/s'));
  const more = page.getByTestId('entry-more');
  await expect(more).toHaveAttribute('aria-expanded', 'true'); // 前提：自動で開いた

  await page.getByTestId('entry-add').click();

  await expect(page.getByTestId('item-row')).toHaveCount(1);
  await expect(more).toHaveAttribute('aria-expanded', 'false');
});
