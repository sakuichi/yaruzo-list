import { test, expect, type Page, type Locator } from '@playwright/test';

// 段階1-1 の追加 E2E テスト（ユーザー承認済み E1〜E8）。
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

test.describe('E1：チェックボタンで完了シート', () => {
  test('行の中のチェックボタンを押すと完了シートが開く', async ({ page }) => {
    await addItem(page, '植木に水をやる', 'short');
    await expect(page.getByTestId('complete-sheet')).toHaveCount(0);

    await rowOf(page, '植木に水をやる').getByTestId('item-check').click();

    const sheet = page.getByTestId('complete-sheet');
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText('植木に水をやる');
  });
});

test.describe('E2：追加後の入力欄', () => {
  test('追加後に入力欄が空になり、フォーカスが入力欄に残る', async ({ page }) => {
    const input = page.getByTestId('entry-title');
    await input.fill('靴を磨く');
    await page.getByTestId('entry-add').click();

    await expect(rowOf(page, '靴を磨く')).toHaveCount(1);
    await expect(input).toHaveValue('');
    await expect(input).toBeFocused();
  });
});

test.describe('E3：スワイプのあとに完了シートが開かない', () => {
  test('右スワイプのあとに完了シートが開かない', async ({ page }) => {
    await addItem(page, '郵便を出す', 'short');

    await swipe(page, rowOf(page, '郵便を出す'), 100);

    await expect(page.getByTestId('toast')).toBeVisible();
    await expect(rowOf(page, '郵便を出す')).toHaveCount(0);
    await expect(page.getByTestId('complete-sheet')).toHaveCount(0);
  });

  test('左スワイプのあとに完了シートが開かない', async ({ page }) => {
    await addItem(page, '腕立て伏せ', 'short');

    await swipe(page, rowOf(page, '腕立て伏せ'), -100);

    await expect(page.getByTestId('toast')).toBeVisible();
    await expect(rowOf(page, '腕立て伏せ')).toHaveCount(1);
    await expect(page.getByTestId('complete-sheet')).toHaveCount(0);
  });
});

test.describe('E4：短い横移動では確定しない', () => {
  test('右へ 40px の横移動では行が残り、トーストもシートも出ない', async ({ page }) => {
    await addItem(page, '机を拭く', 'short');
    const row = rowOf(page, '机を拭く');

    await swipe(page, row, 40);

    await expect(row).toHaveCount(1);
    await expect(row).not.toContainText('またやる');
    await expect(page.getByTestId('toast')).toHaveCount(0);
    await expect(page.getByTestId('complete-sheet')).toHaveCount(0);
  });

  test('左へ 40px の横移動では行が残り、トーストもシートも出ない', async ({ page }) => {
    await addItem(page, '窓を開ける', 'short');
    const row = rowOf(page, '窓を開ける');

    await swipe(page, row, -40);

    await expect(row).toHaveCount(1);
    await expect(row).not.toContainText('またやる');
    await expect(page.getByTestId('toast')).toHaveCount(0);
    await expect(page.getByTestId('complete-sheet')).toHaveCount(0);
  });
});

test.describe('E5：入力欄の開閉', () => {
  test('閉じると「追加」ボタンが見えて入力欄が隠れ、開くと入力欄が見える。閉じた状態は再読み込みしても保たれる', async ({ page }) => {
    const input = page.getByTestId('entry-title');
    const openButton = page.getByTestId('dock-open');
    await expect(input).toBeVisible();
    await expect(openButton).toBeHidden();

    await page.getByTestId('dock-close').click();
    await expect(openButton).toBeVisible();
    await expect(input).toBeHidden();

    await page.reload();
    await expect(openButton).toBeVisible();
    await expect(input).toBeHidden();

    await openButton.click();
    await expect(input).toBeVisible();
    await expect(openButton).toBeHidden();
  });
});

test.describe('E6：分野タブと入力欄の分野ボタン', () => {
  test('「仕事・学校」「プライベート」タブでは分野ボタンが見えず、「すべて」では見える', async ({ page }) => {
    const areaWork = page.getByTestId('entry-area-work');
    const areaPrivate = page.getByTestId('entry-area-private');

    await page.getByTestId('tab-work').click();
    await expect(page.getByTestId('tab-work')).toHaveAttribute('aria-selected', 'true');
    await expect(areaWork).toBeHidden();
    await expect(areaPrivate).toBeHidden();

    await page.getByTestId('tab-private').click();
    await expect(page.getByTestId('tab-private')).toHaveAttribute('aria-selected', 'true');
    await expect(areaWork).toBeHidden();
    await expect(areaPrivate).toBeHidden();

    await page.getByTestId('tab-all').click();
    await expect(page.getByTestId('tab-all')).toHaveAttribute('aria-selected', 'true');
    await expect(areaWork).toBeVisible();
    await expect(areaPrivate).toBeVisible();
  });

  test('「仕事・学校」タブで登録した項目は「すべて」タブに戻っても仕事・学校の項目として残る', async ({ page }) => {
    await page.getByTestId('tab-work').click();
    await expect(page.getByTestId('tab-work')).toHaveAttribute('aria-selected', 'true');
    await addItem(page, '議事録を書く', 'short');

    await page.getByTestId('tab-all').click();
    await expect(page.getByTestId('tab-all')).toHaveAttribute('aria-selected', 'true');
    await expect(rowOf(page, '議事録を書く')).toHaveCount(1);

    await page.getByTestId('tab-work').click();
    await expect(page.getByTestId('tab-work')).toHaveAttribute('aria-selected', 'true');
    await expect(rowOf(page, '議事録を書く')).toHaveCount(1);

    await page.getByTestId('tab-private').click();
    await expect(page.getByTestId('tab-private')).toHaveAttribute('aria-selected', 'true');
    await expect(rowOf(page, '議事録を書く')).toHaveCount(0);
  });
});

test.describe('E7：またやるの元に戻す', () => {
  test('左スワイプのトーストで「元に戻す」を押すと、行の「またやる」の表示が消える', async ({ page }) => {
    await addItem(page, '日記を書く', 'short');
    const row = rowOf(page, '日記を書く');
    await expect(row).not.toContainText('またやる');

    await swipe(page, row, -100);
    await expect(row).toContainText('またやる');

    const toast = page.getByTestId('toast');
    await expect(toast).toBeVisible();
    await toast.getByTestId('toast-undo').click();

    await expect(row).toHaveCount(1);
    await expect(row).not.toContainText('またやる');
  });
});

test.describe('E8：時間フィルタ', () => {
  test('「5分」「時間あり」のフィルタで、その区分の項目だけが出る', async ({ page }) => {
    await addItem(page, '歯を磨く', 'short');
    await addItem(page, '部屋を片付ける', 'long');

    await page.getByTestId('filter-short').click();
    await expect(page.getByTestId('filter-short')).toHaveAttribute('aria-pressed', 'true');
    await expect(rowOf(page, '歯を磨く')).toHaveCount(1);
    await expect(rowOf(page, '部屋を片付ける')).toHaveCount(0);
    await expect(page.getByTestId('item-row')).toHaveCount(1);

    await page.getByTestId('filter-long').click();
    await expect(page.getByTestId('filter-long')).toHaveAttribute('aria-pressed', 'true');
    await expect(rowOf(page, '部屋を片付ける')).toHaveCount(1);
    await expect(rowOf(page, '歯を磨く')).toHaveCount(0);
    await expect(page.getByTestId('item-row')).toHaveCount(1);
  });
});
