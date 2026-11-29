import { test, expect, type Page } from '@playwright/test';

// 段階1-2 のレビュー指摘の再現テスト。

function rowOf(page: Page, title: string) {
  return page.getByTestId('item-row').filter({ hasText: title });
}

test.describe('書いた内容が消えない', () => {
  test('指摘1：まとめて登録に文字を書いた状態で、背景をタップしても Escape を押しても閉じない（×で閉じる）', async ({ page }) => {
    await page.goto('./');
    await page.getByTestId('entry-bulk').click();
    await page.getByTestId('bulk-text').fill('牛乳を買う\n本を返す');

    await page.mouse.click(10, 10); // シートの外（背景）
    await expect(page.getByTestId('bulk-sheet')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('bulk-sheet')).toBeVisible();
    await expect(page.getByTestId('bulk-text')).toHaveValue('牛乳を買う\n本を返す');

    await page.getByTestId('bulk-close').click();
    await expect(page.getByTestId('bulk-sheet')).toHaveCount(0);
  });

  test('指摘1：編集画面で変更した状態で、背景をタップしても閉じない', async ({ page }) => {
    await page.goto('./');
    await page.getByTestId('entry-title').fill('本を読む');
    await page.getByTestId('entry-add').click();
    await rowOf(page, '本を読む').getByText('本を読む', { exact: true }).click();
    await page.getByTestId('complete-edit').click();
    await page.getByTestId('detail-title').fill('資料を読む');

    await page.mouse.click(10, 10);
    await expect(page.getByTestId('detail-view')).toBeVisible();
    await expect(page.getByTestId('detail-title')).toHaveValue('資料を読む');
  });

  test('指摘2：タグ欄に打って Enter を押さずに登録しても、そのタグが付く', async ({ page }) => {
    await page.goto('./');
    await page.getByTestId('entry-more').click();
    await page.getByTestId('entry-tag-input').fill('散歩');
    await page.getByTestId('entry-title').fill('公園を歩く');
    await page.getByTestId('entry-add').click();

    await expect(rowOf(page, '公園を歩く').getByTestId('item-tag')).toHaveText('#散歩');
  });

  test('指摘3：URL欄に入力があるときは、タイトルの中のURLを捨てない（タイトルをそのまま使う）', async ({ page }) => {
    await page.goto('./');
    await page.getByTestId('entry-more').click();
    await page.getByTestId('entry-url').fill('https://a.example/x');
    await page.getByTestId('entry-title').fill('記事 https://b.example/y');
    await page.getByTestId('entry-add').click();

    const row = rowOf(page, 'https://b.example/y');
    await expect(row).toHaveCount(1);
    await expect(row.getByTestId('item-link')).toHaveAttribute('href', 'https://a.example/x');
  });
});

test('指摘4：タイトル欄に URL 付きの文字を貼り付けると、URL 欄へ移り「＋詳細」が開く（要件 E-7）', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'pc-chromium', '貼り付けの再現（DataTransfer の生成）は Chromium で行う');
  await page.goto('./');
  const input = page.getByTestId('entry-title');
  await input.focus();
  await input.evaluate((el) => {
    const dt = new DataTransfer();
    dt.setData('text/plain', '記事 https://example.com/p');
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });

  await expect(page.getByTestId('entry-url')).toBeVisible();
  await expect(page.getByTestId('entry-url')).toHaveValue('https://example.com/p');
  await expect(input).toHaveValue('記事');
});

test('指摘6：保存データのタイトル・タグ・URL に HTML や javascript: が入っていても、HTML として動かず、リンクにもならない', async ({ page }) => {
  await page.addInitScript(() => {
    const now = new Date().toISOString();
    localStorage.setItem(
      'yaruzo-list:data',
      JSON.stringify({
        version: 1,
        items: [
          {
            id: 'x"><img src=x onerror="window.__xss=1">',
            title: '<img src=x onerror="window.__xss=2">危ない',
            tags: ['"><b id="injected">x</b>'],
            url: 'javascript:window.__xss=3',
            area: 'private',
            size: 'short',
            active: true,
            createdAt: now,
            when: 'any',
          },
        ],
        logs: [],
        prefs: { area: 'all', sizeFilter: 'all', sort: 'size', lastArea: 'private', lastSize: 'short', dockOpen: true },
      }),
    );
  });
  await page.goto('./');

  const row = page.getByTestId('item-row');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('<img src=x onerror="window.__xss=2">危ない');
  await expect(page.locator('.list img')).toHaveCount(0);
  await expect(page.locator('#injected')).toHaveCount(0);
  await expect(row.getByTestId('item-link')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
});

test('指摘6：タグ欄で日本語の変換確定の Enter ではタグが付かない', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('entry-more').click();
  const tagInput = page.getByTestId('entry-tag-input');
  await tagInput.fill('さんぽ');
  await tagInput.dispatchEvent('keydown', { key: 'Enter', isComposing: true, keyCode: 229, bubbles: true });

  await expect(page.getByTestId('entry-tag')).toHaveCount(0);
  await expect(tagInput).toHaveValue('さんぽ');
});

test('指摘9：「仕事・学校」タブで「時間があったら」をまとめて登録すると、入力欄の時間区分も「時間」になる', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('tab-work').click();
  await page.getByTestId('entry-size-short').click();
  await page.getByTestId('entry-bulk').click();
  await page.getByTestId('bulk-text').fill('資料を作る');
  await page.getByTestId('bulk-size-long').click();
  await page.getByTestId('bulk-submit').click();

  await expect(page.getByTestId('entry-size-long')).toHaveAttribute('aria-pressed', 'true');
});

test('指摘10：飛ばした理由ごとに件数が出る（登録済み・入力の中の重複）。登録後のトーストにも飛ばした件数が出る', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('entry-title').fill('牛乳を買う');
  await page.getByTestId('entry-add').click();

  await page.getByTestId('entry-bulk').click();
  await page.getByTestId('bulk-text').fill('牛乳を買う\n本を返す\n本を返す\nメールを返す');
  const count = page.getByTestId('bulk-count');
  await expect(count).toContainText('2件を登録します');
  await expect(count).toContainText('1件は登録済み');
  await expect(count).toContainText('1件は入力の中で重複');

  await page.getByTestId('bulk-submit').click();
  await expect(page.getByTestId('toast')).toContainText('2件登録しました');
  await expect(page.getByTestId('toast')).toContainText('2件は飛ばしました');
});
