import { test, expect, type Page, type Locator } from '@playwright/test';

// 段階1-2 の E2E テスト（承認済みテスト項目 #1・#4・#7・#8・#9・#10・#11 の画面側）。
// 画面は data-testid で操作する。各テストは新しいブラウザコンテキストで、localStorage は空から始まる。

type Size = 'short' | 'long';
type Area = 'work' | 'private';

/** 一覧の中で、タイトルを含む行 */
function rowOf(page: Page, title: string): Locator {
  return page.getByTestId('item-row').filter({ hasText: title });
}

/** 入力欄（ドック）から 1 件登録する。area は「すべて」タブのときだけ指定できる */
async function addItem(page: Page, title: string, size: Size, area?: Area): Promise<void> {
  await page.getByTestId('entry-title').fill(title);
  await page.getByTestId(`entry-size-${size}`).click();
  if (area) {
    await page.getByTestId(`entry-area-${area}`).click();
  }
  await page.getByTestId('entry-add').click();
  await expect(rowOf(page, title)).toHaveCount(1);
}

/** 入力欄の「＋詳細」からタグを付けて 1 件登録する */
async function addItemWithTag(page: Page, title: string, tag: string): Promise<void> {
  const tagInput = page.getByTestId('entry-tag-input');
  if (!(await tagInput.isVisible())) {
    await page.getByTestId('entry-more').click();
  }
  await expect(tagInput).toBeVisible();
  await tagInput.fill(tag);
  await tagInput.press('Enter');
  await expect(page.getByTestId('entry-tag')).toHaveCount(1);
  await expect(page.getByTestId('entry-tag')).toContainText(tag);
  await page.getByTestId('entry-title').fill(title);
  await page.getByTestId('entry-add').click();
  await expect(rowOf(page, title)).toHaveCount(1);
}

/** 行タップ → 完了シートの「編集する」で編集画面を開く */
async function openDetail(page: Page, title: string): Promise<Locator> {
  await rowOf(page, title).getByText(title, { exact: true }).click();
  const sheet = page.getByTestId('complete-sheet');
  await expect(sheet).toBeVisible();
  await sheet.getByTestId('complete-edit').click();
  const detail = page.getByTestId('detail-view');
  await expect(detail).toBeVisible();
  await expect(page.getByTestId('complete-sheet')).toHaveCount(0);
  return detail;
}

/** 「くわしく」が畳まれていたら開く（44章：いつ・時間帯・URL・シェアは「くわしく」の下。最初から開いているときは押さない） */
async function openMore(detail: Locator): Promise<void> {
  const toggle = detail.getByTestId('detail-more-toggle');
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
}

/** まとめて登録のシートを開き、その区分の欄（初期値は5分の欄）にテキストを入れる（29章：区分ごとの2つの欄） */
async function openBulk(page: Page, text: string, size: Size = 'short'): Promise<Locator> {
  await page.getByTestId('entry-bulk').click();
  const sheet = page.getByTestId('bulk-sheet');
  await expect(sheet).toBeVisible();
  await sheet.getByTestId(`bulk-text-${size}`).fill(text);
  return sheet;
}

test.beforeEach(async ({ page }) => {
  await page.goto('./');
});

test.describe('#10 編集画面で編集・削除', () => {
  test('行タップ → 完了シートの「編集する」→ 編集画面でタイトル・時間区分・分野・タグ・URLを変えて保存すると一覧に反映される', async ({ page }) => {
    await addItem(page, '本を読む', 'short', 'private');

    const detail = await openDetail(page, '本を読む');
    await expect(detail.getByTestId('detail-title')).toHaveValue('本を読む');
    await expect(detail.getByTestId('detail-size-short')).toHaveAttribute('aria-pressed', 'true');
    await expect(detail.getByTestId('detail-area-private')).toHaveAttribute('aria-pressed', 'true');

    await detail.getByTestId('detail-title').fill('資料を読む');
    await detail.getByTestId('detail-size-long').click();
    await expect(detail.getByTestId('detail-size-long')).toHaveAttribute('aria-pressed', 'true');
    await expect(detail.getByTestId('detail-size-short')).toHaveAttribute('aria-pressed', 'false');
    await detail.getByTestId('detail-area-work').click();
    await expect(detail.getByTestId('detail-area-work')).toHaveAttribute('aria-pressed', 'true');
    await expect(detail.getByTestId('detail-area-private')).toHaveAttribute('aria-pressed', 'false');
    await detail.getByTestId('detail-tag-input').fill('調査');
    await detail.getByTestId('detail-tag-input').press('Enter');
    await expect(detail.getByTestId('detail-tag')).toHaveCount(1);
    await expect(detail.getByTestId('detail-tag')).toContainText('調査');
    await openMore(detail);
    await detail.getByTestId('detail-url').fill('https://example.com/doc');
    await detail.getByTestId('detail-save').click();

    await expect(page.getByTestId('detail-view')).toHaveCount(0);
    await expect(rowOf(page, '本を読む')).toHaveCount(0);
    const row = page.getByTestId('section-long').getByTestId('item-row').filter({ hasText: '資料を読む' });
    await expect(row).toHaveCount(1);
    await expect(row.getByTestId('item-tag')).toHaveText('#調査');
    await expect(row.getByTestId('item-link')).toHaveAttribute('href', 'https://example.com/doc');
    await expect(row.getByTestId('item-link')).toHaveAttribute('target', '_blank');

    await page.getByTestId('tab-private').click();
    await expect(rowOf(page, '資料を読む')).toHaveCount(0);
    await page.getByTestId('tab-work').click();
    await expect(rowOf(page, '資料を読む')).toHaveCount(1);

    // 保存されている
    await page.reload();
    await expect(page.getByTestId('section-long').getByTestId('item-row').filter({ hasText: '資料を読む' })).toHaveCount(1);
  });

  test('編集画面の「削除」で一覧から消え、トーストの「元に戻す」で戻る', async ({ page }) => {
    await addItem(page, '洗濯物をたたむ', 'short');

    await rowOf(page, '洗濯物をたたむ').getByText('洗濯物をたたむ', { exact: true }).click();
    // 削除は編集画面へ移したので、完了シートには削除ボタンが無い
    await expect(page.getByTestId('complete-sheet')).toBeVisible();
    await expect(page.getByTestId('complete-delete')).toHaveCount(0);
    await page.getByTestId('complete-edit').click();
    const detail = page.getByTestId('detail-view');
    await expect(detail).toBeVisible();

    await detail.getByTestId('detail-delete').click();

    await expect(page.getByTestId('detail-view')).toHaveCount(0);
    await expect(rowOf(page, '洗濯物をたたむ')).toHaveCount(0);
    const toast = page.getByTestId('toast');
    await expect(toast).toBeVisible();
    await toast.getByTestId('toast-undo').click();

    await expect(page.getByTestId('section-short').getByTestId('item-row').filter({ hasText: '洗濯物をたたむ' })).toHaveCount(1);
  });
});

test.describe('#1 空白だけのタイトルでは保存できない', () => {
  test('編集画面でタイトルを空白だけにすると「保存」が押せず、閉じると元のタイトルのまま', async ({ page }) => {
    await addItem(page, 'メールを返す', 'short');

    const detail = await openDetail(page, 'メールを返す');
    await expect(detail.getByTestId('detail-save')).toBeEnabled();
    await detail.getByTestId('detail-title').fill('   ');
    await expect(detail.getByTestId('detail-save')).toBeDisabled();

    await detail.getByTestId('detail-close').click();

    await expect(page.getByTestId('detail-view')).toHaveCount(0);
    await expect(rowOf(page, 'メールを返す')).toHaveCount(1);
  });
});

test.describe('#4 タグで絞り込み', () => {
  test('一覧のタグをタップするとそのタグの項目だけが出て、「#タグ ×」で解除。再読み込みすると解除されている', async ({ page }) => {
    await addItem(page, 'タグなしの項目', 'short');
    await addItemWithTag(page, '公園を歩く', 'さんぽ');
    await addItemWithTag(page, '小説を読む', '読書');
    await expect(page.getByTestId('item-row')).toHaveCount(3);

    const tag = rowOf(page, '公園を歩く').getByTestId('item-tag');
    await expect(tag).toHaveText('#さんぽ');
    await tag.click();

    await expect(page.getByTestId('complete-sheet')).toHaveCount(0);
    await expect(page.getByTestId('item-row')).toHaveCount(1);
    await expect(rowOf(page, '公園を歩く')).toHaveCount(1);
    const filter = page.getByTestId('tag-filter');
    await expect(filter).toBeVisible();
    await expect(filter).toContainText('#さんぽ');

    await filter.getByTestId('tag-filter-clear').click();

    await expect(page.getByTestId('tag-filter')).toHaveCount(0);
    await expect(page.getByTestId('item-row')).toHaveCount(3);

    // もう一度絞り込んでから再読み込みすると、解除されている（記録しない）
    await rowOf(page, '小説を読む').getByTestId('item-tag').click();
    await expect(page.getByTestId('item-row')).toHaveCount(1);
    await page.reload();

    await expect(page.getByTestId('tag-filter')).toHaveCount(0);
    await expect(page.getByTestId('item-row')).toHaveCount(3);
  });
});

test.describe('#7 1件ずつの入力欄で URL を分ける', () => {
  test('「記事 https://…」と入れて登録すると、タイトル「記事」・URL付きで登録される', async ({ page }) => {
    await page.getByTestId('entry-title').fill('記事 https://example.com/a');
    await page.getByTestId('entry-add').click();

    const row = rowOf(page, '記事');
    await expect(row).toHaveCount(1);
    await expect(row.getByTestId('item-link')).toHaveAttribute('href', 'https://example.com/a');

    const detail = await openDetail(page, '記事');
    await expect(detail.getByTestId('detail-title')).toHaveValue('記事');
    await openMore(detail);
    await expect(detail.getByTestId('detail-url')).toHaveValue('https://example.com/a');
  });

  test('URL だけを入れて登録すると、URL が仮のタイトルになり URL も付く', async ({ page }) => {
    await page.getByTestId('entry-title').fill('https://example.com/b');
    await page.getByTestId('entry-add').click();

    const row = rowOf(page, 'https://example.com/b');
    await expect(row).toHaveCount(1);
    await expect(row.getByTestId('item-link')).toHaveAttribute('href', 'https://example.com/b');

    const detail = await openDetail(page, 'https://example.com/b');
    await expect(detail.getByTestId('detail-title')).toHaveValue('https://example.com/b');
    await openMore(detail);
    await expect(detail.getByTestId('detail-url')).toHaveValue('https://example.com/b');
  });
});

test.describe('#8 まとめて登録は50行まで', () => {
  const lines = (n: number) => Array.from({ length: n }, (_, i) => `項目${i + 1}`).join('\n');

  test('51行では登録ボタンが押せず理由が表示され、50行に減らすと登録できる', async ({ page }) => {
    const sheet = await openBulk(page, lines(51));

    await expect(sheet.getByTestId('bulk-submit')).toBeDisabled();
    await expect(sheet.getByTestId('bulk-error')).toBeVisible();
    await expect(sheet.getByTestId('bulk-error')).toContainText('50');

    await sheet.getByTestId('bulk-text-short').fill(lines(50));

    await expect(sheet.getByTestId('bulk-error')).toBeHidden();
    await expect(sheet.getByTestId('bulk-count')).toContainText('50件を登録します');
    await expect(sheet.getByTestId('bulk-submit')).toBeEnabled();
    await sheet.getByTestId('bulk-submit').click();

    await expect(page.getByTestId('bulk-sheet')).toHaveCount(0);
    await expect(page.getByTestId('item-row')).toHaveCount(50);
  });
});

test.describe('#9 まとめて登録の並び順と元に戻す', () => {
  test('書いた行の順に「時間順」でも「登録順」でも並ぶ', async ({ page }) => {
    await addItem(page, '前からある', 'short');

    const sheet = await openBulk(page, 'りんご\nみかん\nぶどう', 'short');
    await sheet.getByTestId('bulk-submit').click();
    await expect(page.getByTestId('bulk-sheet')).toHaveCount(0);

    await expect(page.getByTestId('section-short').getByTestId('item-row')).toHaveText([/りんご/, /みかん/, /ぶどう/, /前からある/]);

    await page.getByTestId('sort-toggle').click();
    await expect(page.getByTestId('section-all').getByTestId('item-row')).toHaveText([/りんご/, /みかん/, /ぶどう/, /前からある/]);
  });

  test('トーストの「元に戻す」で、まとめて登録した全件が取り消される', async ({ page }) => {
    await addItem(page, '前からある', 'short');

    const sheet = await openBulk(page, 'りんご\nみかん\nぶどう');
    await sheet.getByTestId('bulk-submit').click();
    await expect(page.getByTestId('item-row')).toHaveCount(4);

    const toast = page.getByTestId('toast');
    await expect(toast).toBeVisible();
    await toast.getByTestId('toast-undo').click();

    await expect(page.getByTestId('item-row')).toHaveCount(1);
    await expect(rowOf(page, '前からある')).toHaveCount(1);
  });
});

test.describe('#11 まとめて登録', () => {
  test('複数行を入力すると件数が出て、登録ボタンで一覧に並ぶ。シートが閉じ「◯件登録しました」のトーストが出る', async ({ page }) => {
    const sheet = await openBulk(page, '牛乳を買う\n本を返す\nメールを返す', 'long');
    await expect(sheet.getByTestId('bulk-toggle-long')).toHaveAttribute('aria-expanded', 'true');
    await expect(sheet.getByTestId('bulk-count')).toContainText('3件を登録します');

    await sheet.getByTestId('bulk-submit').click();

    await expect(page.getByTestId('bulk-sheet')).toHaveCount(0);
    const toast = page.getByTestId('toast');
    await expect(toast).toBeVisible();
    await expect(toast).toContainText('3件登録しました');
    await expect(toast.getByTestId('toast-undo')).toBeVisible();
    const longRows = page.getByTestId('section-long').getByTestId('item-row');
    await expect(longRows).toHaveText([/牛乳を買う/, /本を返す/, /メールを返す/]);
  });

  test('記号付きの行や登録済みの行があると、件数に「◯件は登録済みのため飛ばします」も出る', async ({ page }) => {
    await addItem(page, '牛乳を買う', 'short');

    const sheet = await openBulk(page, '・牛乳を買う\n\n- 本を返す\n1. メールを返す');
    const count = sheet.getByTestId('bulk-count');
    await expect(count).toContainText('2件を登録します');
    await expect(count).toContainText('1件は登録済みのため飛ばします');

    await sheet.getByTestId('bulk-submit').click();

    await expect(page.getByTestId('toast')).toContainText('2件登録しました');
    await expect(page.getByTestId('item-row')).toHaveCount(3);
    await expect(rowOf(page, '牛乳を買う')).toHaveCount(1);
    await expect(rowOf(page, '本を返す')).toHaveCount(1);
    await expect(rowOf(page, 'メールを返す')).toHaveCount(1);
  });

  test('PC では Ctrl+Enter（Mac は Meta+Enter）でも登録できる', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'pc-chromium', 'キーボードのショートカットは PC だけ');

    const sheet = await openBulk(page, '靴を磨く\n窓を拭く');
    await expect(sheet.getByTestId('bulk-count')).toContainText('2件を登録します');

    await sheet.getByTestId('bulk-text-short').press('ControlOrMeta+Enter');

    await expect(page.getByTestId('bulk-sheet')).toHaveCount(0);
    await expect(page.getByTestId('toast')).toContainText('2件登録しました');
    await expect(rowOf(page, '靴を磨く')).toHaveCount(1);
    await expect(rowOf(page, '窓を拭く')).toHaveCount(1);
  });
});
