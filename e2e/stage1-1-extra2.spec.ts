import { test, expect, type Page } from '@playwright/test';

// 段階1-1 の追加テスト（ユーザー承認済み：「すべて」フィルタに戻す／Enter で追加したあとの入力欄）。

async function addItem(page: Page, title: string, size: 'short' | 'long') {
  await page.getByTestId('entry-title').fill(title);
  await page.getByTestId(`entry-size-${size}`).click();
  await page.getByTestId('entry-add').click();
  await expect(page.getByTestId('item-row').filter({ hasText: title })).toHaveCount(1);
}

test.beforeEach(async ({ page }) => {
  await page.goto('./');
});

test('時間フィルタを「5分」にしたあと「すべて」に戻すと、両方の区分の項目が出る', async ({ page }) => {
  await addItem(page, '靴を磨く', 'short');
  await addItem(page, '映画を観る', 'long');

  await page.getByTestId('filter-short').click();
  await expect(page.getByTestId('item-row')).toHaveCount(1);

  await page.getByTestId('filter-all').click();
  await expect(page.getByTestId('filter-all')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('item-row')).toHaveCount(2);
  await expect(page.getByTestId('section-short').getByTestId('item-row').filter({ hasText: '靴を磨く' })).toHaveCount(1);
  await expect(page.getByTestId('section-long').getByTestId('item-row').filter({ hasText: '映画を観る' })).toHaveCount(1);
});

test('Enter キーで追加したあとも、入力欄が空になりフォーカスが残る', async ({ page }) => {
  const input = page.getByTestId('entry-title');
  await input.fill('メールを返す');
  await input.press('Enter');

  await expect(page.getByTestId('item-row').filter({ hasText: 'メールを返す' })).toHaveCount(1);
  await expect(input).toHaveValue('');
  await expect(input).toBeFocused();
});
