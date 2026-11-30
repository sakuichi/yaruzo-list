import { test, expect, type Page } from '@playwright/test';

// 段階4-2 のレビューの指摘（2026-11-30）を再現するテスト。
// ① やらないことのタブで 📋 を押すと、URL がタイトルから外されて見えない URL 欄に入り、「＋詳細」が開いてしまう（要件 A-2：タイトルだけ）
// ② やらないことの行のシート（卒業・編集・削除）を、キーボードで開けない（フォーカスできるのが今日の印の四角だけ）
// ③ やらないことのタブでも、右下の＋ボタンの読み上げ名が「やりたいことを追加」のまま

const STORAGE_KEY = 'yaruzo-list:data';

async function openAvoidTab(page: Page, dockOpen: boolean): Promise<void> {
  await page.goto('./');
  await page.evaluate(
    ({ key, dockOpen }) => {
      localStorage.setItem(
        key,
        JSON.stringify({
          version: 1,
          items: [],
          logs: [],
          avoids: [{ id: 'v1', title: '二度寝', createdAt: '2026-11-01T00:00:00.000Z', days: [] }],
          prefs: { area: 'avoid', dockOpen },
        }),
      );
    },
    { key: STORAGE_KEY, dockOpen },
  );
  await page.reload();
  await expect(page.getByTestId('avoid-row')).toHaveCount(1);
}

test('① やらないことのタブで 📋 を押すと、URL も含めた文字がそのままタイトル欄に入り、「＋詳細」は開かない', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'iphone-webkit', '📋 は指で操作する端末（iPhone 相当）だけに出る');
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { readText: async () => '記事を読み続ける https://example.com/a' }, configurable: true });
  });
  await openAvoidTab(page, true);

  await page.getByTestId('entry-paste').click();

  await expect(page.getByTestId('entry-title')).toHaveValue('記事を読み続ける https://example.com/a');
  await expect(page.getByTestId('entry-url')).toBeHidden();
  await expect(page.getByTestId('entry-url')).toHaveValue('');
  await expect(page.getByTestId('entry-minutes')).toBeHidden();

  // 「すべて」タブに戻っても、見えないところに URL が残っていない
  await page.getByTestId('tab-all').click();
  await expect(page.getByTestId('entry-url')).toHaveValue('');
});

test('② やらないことの行は、キーボードでシートを開ける（Tab で行の名前に移って Enter）', async ({ page }) => {
  await openAvoidTab(page, true);

  const open = page.getByTestId('avoid-row').getByTestId('avoid-open');
  await open.focus();
  await page.keyboard.press('Enter');

  await expect(page.getByTestId('avoid-sheet')).toBeVisible();
  await expect(page.getByTestId('avoid-graduate')).toBeVisible();
});

test('③ やらないことのタブでは、右下の＋ボタンの読み上げ名が「やめたいことを追加」', async ({ page }) => {
  await openAvoidTab(page, false);

  await expect(page.getByTestId('dock-open')).toHaveAttribute('aria-label', 'やめたいことを追加');

  await page.getByTestId('tab-all').click();
  await expect(page.getByTestId('dock-open')).toHaveAttribute('aria-label', 'やりたいことを追加');
});
