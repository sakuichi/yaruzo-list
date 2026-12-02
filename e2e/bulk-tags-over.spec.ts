import { test, expect } from '@playwright/test';

// 29章 まとめて登録：タグが4つ以上の行は先頭の3つだけ付ける。そのとき、登録する前に知らせる（2026-12-02 ユーザーの依頼）

test('タグを4つ書いた行があると、件数の下に「タグは1行に3つまで」と出る。3つ以下なら出ない', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('entry-bulk').click();
  const sheet = page.getByTestId('bulk-sheet');
  const note = sheet.getByTestId('bulk-tags-over');

  await sheet.getByTestId('bulk-text-short').fill('片付ける #a #b #c');
  await expect(sheet.getByTestId('bulk-count')).toContainText('1件を登録します');
  await expect(note).toBeHidden();

  await sheet.getByTestId('bulk-text-short').fill('片付ける #a #b #c #d');
  await expect(note).toBeVisible();
  await expect(note).toHaveText('タグは1行に3つまでです。1件は先頭の3つだけ付けます');

  await sheet.getByTestId('bulk-text-long').fill('掃除 #a #b #c #d #e');
  await expect(note).toHaveText('タグは1行に3つまでです。2件は先頭の3つだけ付けます');
});
