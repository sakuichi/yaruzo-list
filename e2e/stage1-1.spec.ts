import { test, expect, type Page, type Locator } from '@playwright/test';

// 段階1-1 の E2E テスト（承認済みシナリオ 1〜5）。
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

/** 行の上でポインターを押したまま横へ dx px 動かして離す */
async function swipe(page: Page, row: Locator, dx: number): Promise<void> {
  await row.scrollIntoViewIfNeeded();
  const box = await row.boundingBox();
  if (!box) throw new Error('行の位置が取れない');
  const startX = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(startX, y);
  await page.mouse.down();
  await page.mouse.move(startX + dx, y, { steps: 10 });
  await page.mouse.up();
}

test.beforeEach(async ({ page }) => {
  await page.goto('./');
});

test.describe('シナリオ1：入力欄から登録', () => {
  test('タイトルを入れて「5分」を選び「追加」を押すと、5分あったらやることの区分に出る', async ({ page }) => {
    await page.getByTestId('entry-title').fill('牛乳を買う');
    await page.getByTestId('entry-size-short').click();
    await expect(page.getByTestId('entry-size-short')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('entry-add').click();

    await expect(page.getByTestId('section-short').getByTestId('item-row').filter({ hasText: '牛乳を買う' })).toHaveCount(1);
    await expect(page.getByTestId('section-long').getByTestId('item-row').filter({ hasText: '牛乳を買う' })).toHaveCount(0);
  });

  test('Enter キーでも追加でき、5分あったらやることの区分に出る', async ({ page }) => {
    await page.getByTestId('entry-size-short').click();
    await page.getByTestId('entry-title').fill('メールを返す');
    await page.getByTestId('entry-title').press('Enter');

    await expect(page.getByTestId('section-short').getByTestId('item-row').filter({ hasText: 'メールを返す' })).toHaveCount(1);
    await expect(page.getByTestId('section-long').getByTestId('item-row').filter({ hasText: 'メールを返す' })).toHaveCount(0);
  });
});

test.describe('シナリオ2：完了シートで完了・元に戻す', () => {
  test('行をタップして完了シートで「完了」を選ぶと消え、トーストの「元に戻す」で戻る', async ({ page }) => {
    await addItem(page, '洗濯物をたたむ', 'short');
    const row = rowOf(page, '洗濯物をたたむ');

    await row.getByText('洗濯物をたたむ').click();
    const sheet = page.getByTestId('complete-sheet');
    await expect(sheet).toBeVisible();
    await sheet.getByTestId('complete-once').click();

    await expect(row).toHaveCount(0);

    const toast = page.getByTestId('toast');
    await expect(toast).toBeVisible();
    await toast.getByTestId('toast-undo').click();

    await expect(row).toHaveCount(1);
    await expect(page.getByTestId('section-short').getByTestId('item-row').filter({ hasText: '洗濯物をたたむ' })).toHaveCount(1);
  });
});

test.describe('シナリオ3：スワイプ', () => {
  test('行を右へスワイプすると完了して一覧から消える', async ({ page }) => {
    await addItem(page, '本を返す', 'short');
    const row = rowOf(page, '本を返す');

    await swipe(page, row, 100);

    await expect(row).toHaveCount(0);
  });

  test('行を左へスワイプすると「またやる」になり、一覧に残ってトーストが出る', async ({ page }) => {
    await addItem(page, 'ストレッチ', 'short');
    const row = rowOf(page, 'ストレッチ');

    await swipe(page, row, -100);

    await expect(page.getByTestId('toast')).toBeVisible();
    await expect(row).toHaveCount(1);
  });
});

test.describe('シナリオ4：再読み込みしても残る', () => {
  test('登録した項目と、選んでいた分野タブが再読み込み後も残っている', async ({ page }) => {
    await page.getByTestId('tab-work').click();
    await expect(page.getByTestId('tab-work')).toHaveAttribute('aria-selected', 'true');
    await addItem(page, '資料を読む', 'long');

    await page.reload();

    await expect(page.getByTestId('tab-work')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('section-long').getByTestId('item-row').filter({ hasText: '資料を読む' })).toHaveCount(1);
  });
});

test.describe('シナリオ5：分野タブの切り替え', () => {
  test('分野タブを切り替えるとその分野の項目だけが出て、「すべて」では両方出る', async ({ page }) => {
    await page.getByTestId('tab-all').click();
    await expect(page.getByTestId('tab-all')).toHaveAttribute('aria-selected', 'true');
    await addItem(page, 'レポートを書く', 'short', 'work');
    await addItem(page, '映画を観る', 'long', 'private');

    await page.getByTestId('tab-work').click();
    await expect(page.getByTestId('tab-work')).toHaveAttribute('aria-selected', 'true');
    await expect(rowOf(page, 'レポートを書く')).toHaveCount(1);
    await expect(rowOf(page, '映画を観る')).toHaveCount(0);
    await expect(page.getByTestId('item-row')).toHaveCount(1);

    await page.getByTestId('tab-private').click();
    await expect(page.getByTestId('tab-private')).toHaveAttribute('aria-selected', 'true');
    await expect(rowOf(page, '映画を観る')).toHaveCount(1);
    await expect(rowOf(page, 'レポートを書く')).toHaveCount(0);
    await expect(page.getByTestId('item-row')).toHaveCount(1);

    await page.getByTestId('tab-all').click();
    await expect(page.getByTestId('tab-all')).toHaveAttribute('aria-selected', 'true');
    await expect(rowOf(page, 'レポートを書く')).toHaveCount(1);
    await expect(rowOf(page, '映画を観る')).toHaveCount(1);
    await expect(page.getByTestId('item-row')).toHaveCount(2);
  });
});
