import { test, expect } from '@playwright/test';

// 振り返りで記録を消したとき（2026-11-30）：
// - 単発の完了の記録を消すと、項目が一覧に戻り、トーストでそう伝える（ユーザーの決定）
// - 記録のシートを開いたら、前のトーストを消す（シートのボタンに重ならないように。レビューの指摘）

test.use({ timezoneId: 'Asia/Tokyo' });

async function completeOnce(page: import('@playwright/test').Page, title: string): Promise<void> {
  await page.getByTestId('entry-title').fill(title);
  await page.getByTestId('entry-size-short').click();
  await page.getByTestId('entry-add').click();
  await page.getByTestId('item-row').filter({ hasText: title }).getByText(title).click();
  await page.getByTestId('complete-sheet').getByTestId('complete-once').click();
  await expect(page.getByTestId('item-row').filter({ hasText: title })).toHaveCount(0);
}

test('単発で完了した記録を消すと、トーストに「記録を消し、「◯◯」をリストに戻しました」と出て、閉じると一覧に戻っている', async ({ page }) => {
  await page.goto('./');
  await completeOnce(page, '本を返す');

  await page.getByTestId('history-open').click();
  await page.getByTestId('history-log').click();
  await page.getByTestId('log-sheet').getByTestId('log-delete').click();

  await expect(page.getByTestId('toast')).toContainText('記録を消し、「本を返す」をリストに戻しました');
  await expect(page.getByTestId('history-log')).toHaveCount(0);
  await page.getByTestId('history-close').click();
  await expect(page.getByTestId('item-row').filter({ hasText: '本を返す' })).toHaveCount(1);
});

test('記録を消した直後に別の記録を押すと、前のトーストは消え、シートのボタンに重ならない', async ({ page }) => {
  await page.goto('./');
  await completeOnce(page, '本を返す');
  await completeOnce(page, '手紙を出す');

  await page.getByTestId('history-open').click();
  await page.getByTestId('history-log').first().click();
  await page.getByTestId('log-sheet').getByTestId('log-delete').click();
  await expect(page.getByTestId('toast')).toBeVisible(); // 前提

  await page.getByTestId('history-log').first().click();

  await expect(page.getByTestId('log-sheet')).toBeVisible();
  await expect(page.getByTestId('toast')).toHaveCount(0);
});
