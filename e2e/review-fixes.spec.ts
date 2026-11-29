import { test, expect, type Page } from '@playwright/test';

// レビュー指摘の再現テスト（段階1-1）。

async function addItem(page: Page, title: string, size: 'short' | 'long', area?: 'work' | 'private') {
  await page.getByTestId('entry-title').fill(title);
  await page.getByTestId(`entry-size-${size}`).click();
  if (area) await page.getByTestId(`entry-area-${area}`).click();
  await page.getByTestId('entry-add').click();
  await expect(page.getByTestId('item-row').filter({ hasText: title })).toHaveCount(1);
}

test.beforeEach(async ({ page }) => {
  await page.goto('./');
});

test('指摘1：完了のあとタブを切り替えて「元に戻す」が効かなくなったら、トーストも消える', async ({ page }) => {
  await addItem(page, '本を返す', 'short');
  await page.getByTestId('item-row').filter({ hasText: '本を返す' }).getByText('本を返す').click();
  await page.getByTestId('complete-once').click();
  await expect(page.getByTestId('toast')).toBeVisible();

  await page.getByTestId('tab-work').click();

  await expect(page.getByTestId('toast')).toHaveCount(0);
});

test('指摘9：仕事・学校タブで登録したあと「すべて」に戻ると、分野の初期値は前回の「仕事・学校」になる', async ({ page }) => {
  await page.getByTestId('tab-work').click();
  await addItem(page, '資料を読む', 'short');

  await page.getByTestId('tab-all').click();
  await expect(page.getByTestId('entry-area-work')).toHaveAttribute('aria-pressed', 'true');

  await page.reload();
  await expect(page.getByTestId('entry-area-work')).toHaveAttribute('aria-pressed', 'true');
});

test('指摘12：日本語入力の変換確定の Enter では登録されない', async ({ page }) => {
  const input = page.getByTestId('entry-title');
  await input.fill('にほんご');
  await input.dispatchEvent('keydown', { key: 'Enter', isComposing: true, keyCode: 229, bubbles: true });

  await expect(page.getByTestId('item-row')).toHaveCount(0);
  await expect(input).toHaveValue('にほんご');
});

test('指摘13：完了シートを開いている間は、後ろの一覧を操作できない（シートが二重に開かない）', async ({ page }) => {
  await addItem(page, 'A', 'short');
  await addItem(page, 'B', 'short');
  await page.getByTestId('item-row').filter({ hasText: 'A' }).getByTestId('item-check').click();
  await expect(page.getByTestId('complete-sheet')).toHaveCount(1);

  // キーボードの Tab で移動しても、フォーカスが後ろの一覧（#app の中）へ抜けない
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    const inApp = await page.evaluate(() => !!document.activeElement?.closest('#app'));
    expect(inApp).toBe(false);
  }
  // シートは1枚のまま
  await expect(page.getByTestId('complete-sheet')).toHaveCount(1);
});
