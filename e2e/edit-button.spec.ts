import { test, expect } from '@playwright/test';

// 完了シートの「編集する」は、横いっぱい・高さ48px以上のボタンにする（押しづらかったため。2026-11-30 のユーザーの依頼）。

test('完了シートの「編集する」は、シートの横いっぱいで高さ48px以上あり、押すと編集画面が開く', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('entry-title').fill('本を読む');
  await page.getByTestId('entry-add').click();
  await page.getByTestId('item-row').click();

  const sheet = await page.getByTestId('complete-sheet').boundingBox();
  const once = await page.getByTestId('complete-once').boundingBox();
  const edit = page.getByTestId('complete-edit');
  const box = await edit.boundingBox();
  expect(sheet && once && box).toBeTruthy();
  // 「完了」と同じ幅（シートの左右の余白を除いた横いっぱい）
  expect(Math.abs(box!.width - once!.width)).toBeLessThanOrEqual(1);
  expect(box!.height).toBeGreaterThanOrEqual(48);
  await expect(edit).toHaveText(/編集する/);

  await edit.click();
  await expect(page.getByTestId('detail-view')).toBeVisible();
});
