import { test, expect } from '@playwright/test';

// 入力欄の時間区分のボタンの表記（「時間」だけでは分かりづらいため「時間あり」。一覧の絞り込みの「時間あり」とそろえる）

test('入力欄の時間区分のボタンは「5分」「時間あり」で、1行に収まる', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByTestId('entry-size-short')).toHaveText('5分');
  const long = page.getByTestId('entry-size-long');
  await expect(long).toHaveText('時間あり');
  // 折り返して2行にならない（高さが「5分」と同じ）
  const [a, b] = await Promise.all([page.getByTestId('entry-size-short').boundingBox(), long.boundingBox()]);
  expect(b!.height).toBe(a!.height);
});
