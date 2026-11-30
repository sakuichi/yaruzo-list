import { test, expect, type Page, type Locator } from '@playwright/test';

// 設計案 12：タグの候補に、最近使ったタグを出す（要件 E-5 の変更）。承認済みテスト項目 #6。
// 各テストは新しいブラウザコンテキストで、localStorage は空から始まる。
// 登録先の分野は初期値のプライベート（「すべて」タブで lastArea=private）。

const PRIVATE_PRESETS = ['健康', 'お金', '暮らし', '趣味', 'おでかけ', '買い物', '人づきあい', '学び'];

function rowOf(page: Page, title: string): Locator {
  return page.getByTestId('item-row').filter({ hasText: title });
}

/** 入力欄（ドック）のタグの候補 */
const entrySuggestions = (page: Page) => page.getByTestId('dock').getByTestId('tag-suggestion');

/** 「＋詳細」を開く（開いていれば何もしない） */
async function openMore(page: Page): Promise<void> {
  const tagInput = page.getByTestId('entry-tag-input');
  if (!(await tagInput.isVisible())) {
    await page.getByTestId('entry-more').click();
  }
  await expect(tagInput).toBeVisible();
}

/** 入力欄の「＋詳細」からタグを付けて 1 件登録する（tag が空ならタグなし） */
async function addItemWithTag(page: Page, title: string, tag: string): Promise<void> {
  await openMore(page);
  if (tag) {
    const tagInput = page.getByTestId('entry-tag-input');
    await tagInput.fill(tag);
    await tagInput.press('Enter');
    await expect(page.getByTestId('entry-tag')).toHaveCount(1);
    await expect(page.getByTestId('entry-tag')).toContainText(tag);
  }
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
  return detail;
}

test.beforeEach(async ({ page }) => {
  await page.goto('./');
});

test.describe('#6 タグの候補に、最近使ったタグを出す', () => {
  test('新しいタグ「読書会」を付けて登録すると、次の候補の先頭が「読書会」、そのあとにプライベートのプリセット8つ（計9個）', async ({ page }) => {
    // 登録前：プリセット8つだけ
    await openMore(page);
    await expect(entrySuggestions(page)).toHaveText(PRIVATE_PRESETS);

    await addItemWithTag(page, '本を読む', '読書会');

    // 「＋詳細」は自分で開いたので開いたまま。タグ欄は空に戻り、候補が出し直される
    await expect(page.getByTestId('entry-tag')).toHaveCount(0);
    await expect(entrySuggestions(page)).toHaveCount(9);
    await expect(entrySuggestions(page)).toHaveText(['読書会', ...PRIVATE_PRESETS]);
  });

  test('プリセット外のタグを4つ使うと、最初のものが候補の先頭3つから外れる（計11個）', async ({ page }) => {
    await addItemWithTag(page, '本を読む', '読書会');
    await addItemWithTag(page, '写真を撮る', '写真');
    await addItemWithTag(page, '散歩に行く', '散歩会');
    await expect(entrySuggestions(page)).toHaveText(['散歩会', '写真', '読書会', ...PRIVATE_PRESETS]);

    await addItemWithTag(page, '映画を見る', '映画');

    await expect(entrySuggestions(page)).toHaveCount(11);
    await expect(entrySuggestions(page)).toHaveText(['映画', '散歩会', '写真', ...PRIVATE_PRESETS]);
    await expect(entrySuggestions(page).filter({ hasText: '読書会' })).toHaveCount(0);
  });

  test('編集画面の候補でも、先頭に最近のタグが出る', async ({ page }) => {
    await addItemWithTag(page, '本を読む', '読書会');
    await addItemWithTag(page, '洗濯物をたたむ', '');

    const detail = await openDetail(page, '洗濯物をたたむ');
    const detailSuggestions = detail.getByTestId('tag-suggestion');
    await expect(detailSuggestions).toHaveCount(9);
    await expect(detailSuggestions).toHaveText(['読書会', ...PRIVATE_PRESETS]);
  });
});
