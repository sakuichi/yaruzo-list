import { test, expect, type Page } from '@playwright/test';

// 記録のシートのボタンを「場面」で書く（2026-11-30 の案1）。
// 単発の完了（項目あり）：もう一度やる／間違えて完了にした／記録も項目も消す
// またやる：間違えて完了にした　　項目を削除済み：この記録を消す

async function complete(page: Page, title: string, kind: 'once' | 'repeat'): Promise<void> {
  await page.getByTestId('entry-title').fill(title);
  await page.getByTestId('entry-size-short').click();
  await page.getByTestId('entry-add').click();
  await page.getByTestId('item-row').filter({ hasText: title }).getByText(title).click();
  await page.getByTestId('complete-sheet').getByTestId(kind === 'once' ? 'complete-once' : 'complete-repeat').click();
}

async function openSheetFor(page: Page, title: string) {
  await page.getByTestId('history-log').filter({ hasText: title }).click();
  const sheet = page.getByTestId('log-sheet');
  await expect(sheet).toBeVisible();
  return sheet;
}

test('単発の完了の記録には「もう一度やる」「間違えて完了にした」「記録も項目も消す」が出る', async ({ page }) => {
  await page.goto('./');
  await complete(page, '本を返す', 'once');
  await page.getByTestId('history-open').click();

  const sheet = await openSheetFor(page, '本を返す');

  await expect(sheet.getByTestId('log-restore').locator('b')).toHaveText('もう一度やる');
  await expect(sheet.getByTestId('log-delete').locator('b')).toHaveText('間違えて完了にした');
  await expect(sheet.getByTestId('log-delete-item').locator('b')).toHaveText('記録も項目も消す');
});

test('「記録も項目も消す」で記録が消え、閉じても一覧に戻らない。トーストの「元に戻す」で両方戻る', async ({ page }) => {
  await page.goto('./');
  await complete(page, '本を返す', 'once');
  await page.getByTestId('history-open').click();
  const sheet = await openSheetFor(page, '本を返す');

  await sheet.getByTestId('log-delete-item').click();

  await expect(page.getByTestId('toast')).toContainText('「本を返す」の記録と項目を消しました');
  await expect(page.getByTestId('history-log')).toHaveCount(0);
  await page.getByTestId('toast').getByTestId('toast-undo').click();
  await expect(page.getByTestId('history-log')).toHaveCount(1);
  await page.getByTestId('history-log').click();
  await page.getByTestId('log-sheet').getByTestId('log-delete-item').click();
  await page.getByTestId('history-close').click();
  await expect(page.getByTestId('item-row').filter({ hasText: '本を返す' })).toHaveCount(0);
});

test('またやるの記録には「間違えて完了にした」だけが出る（もう一度やる・記録も項目も消すは出ない）', async ({ page }) => {
  await page.goto('./');
  await complete(page, 'ストレッチ', 'repeat');
  await page.getByTestId('history-open').click();

  const sheet = await openSheetFor(page, 'ストレッチ');

  await expect(sheet.getByTestId('log-delete').locator('b')).toHaveText('間違えて完了にした');
  await expect(sheet.getByTestId('log-restore')).toHaveCount(0);
  await expect(sheet.getByTestId('log-delete-item')).toHaveCount(0);
});

test('項目を削除済みの記録には「この記録を消す」だけが出る', async ({ page }) => {
  await page.goto('./');
  await complete(page, 'ストレッチ', 'repeat');
  await page.getByTestId('item-row').filter({ hasText: 'ストレッチ' }).getByText('ストレッチ').click();
  await page.getByTestId('complete-edit').click();
  await page.getByTestId('detail-delete').click();
  await page.getByTestId('history-open').click();

  const sheet = await openSheetFor(page, 'ストレッチ');

  await expect(sheet.getByTestId('log-delete').locator('b')).toHaveText('この記録を消す');
  await expect(sheet.getByTestId('log-restore')).toHaveCount(0);
  await expect(sheet.getByTestId('log-delete-item')).toHaveCount(0);
});
