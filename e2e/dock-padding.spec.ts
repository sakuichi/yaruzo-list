import { test, expect } from '@playwright/test';

// 不具合（2026-11-30）：入力欄の「＋詳細」を開いたままだと入力欄が高くなり、一覧のいちばん下の行が入力欄の裏に隠れて押せない。
// 一覧の下の余白が固定（96px）で、入力欄の高さに合わせて広がらないため。
// iPhone 13 相当の高さ（664px）で、最後まで下にスクロールしたとき、いちばん下の行が入力欄より上に出ることを確かめる。

const STORAGE_KEY = 'yaruzo-list:data';

test.use({ viewport: { width: 390, height: 664 } });

test('「＋詳細」を開いたままでも、下までスクロールすれば、いちばん下の行が入力欄に隠れない', async ({ page }) => {
  await page.goto('./');
  await page.evaluate((key) => {
    const items = Array.from({ length: 6 }, (_, i) => ({
      id: `i${i}`,
      title: `項目${i}`,
      tags: ['タグ'],
      area: 'private',
      size: 'short',
      active: true,
      createdAt: `2026-11-0${i + 1}T00:00:00.000Z`,
      when: 'any',
    }));
    localStorage.setItem(key, JSON.stringify({ version: 1, items, logs: [], prefs: { dockOpen: true } }));
  }, STORAGE_KEY);
  await page.reload();
  await expect(page.getByTestId('item-row')).toHaveCount(6);

  await page.getByTestId('entry-more').click();
  await expect(page.getByTestId('entry-tag-input')).toBeVisible();

  // いちばん下の行（登録の新しい順なので、いちばん古い「項目0」）
  const last = page.getByTestId('item-row').last();
  await expect(last).toContainText('項目0');
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));

  // 入力欄の高さが変わるのを待ってから測る
  await expect
    .poll(async () => {
      const rowBottom = await last.evaluate((el) => el.getBoundingClientRect().bottom);
      const dockTop = await page.locator('.dock').evaluate((el) => el.getBoundingClientRect().top);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      return rowBottom <= dockTop;
    })
    .toBe(true);

  // 隠れていなければ、行のタグを押して絞り込める
  await last.getByTestId('item-tag').click();
  await expect(page.getByTestId('tag-filter')).toBeVisible();
});
