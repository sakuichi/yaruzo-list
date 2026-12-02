import { test, expect, type Page, type Locator } from '@playwright/test';

// 29章 まとめて登録の改善（B-11 時間区分ごとに書く・B-12 行の中のタグ）の画面側。
// 承認済みテスト項目 #4〜#8。各テストは新しいブラウザコンテキストで、保存データは「チュートリアル済み」の印だけから始まる。

const STORAGE_KEY = 'yaruzo-list:data';

type SavedItem = { title: string; size: string; tags: string[] };

async function savedItems(page: Page): Promise<SavedItem[]> {
  const raw = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
  return (JSON.parse(raw as string) as { items: SavedItem[] }).items;
}

function rowOf(page: Page, title: string): Locator {
  return page.getByTestId('item-row').filter({ hasText: title });
}

/** 入力欄の「まとめて登録」からシートを開く */
async function openBulk(page: Page): Promise<Locator> {
  await page.getByTestId('entry-bulk').click();
  const sheet = page.getByTestId('bulk-sheet');
  await expect(sheet).toBeVisible();
  return sheet;
}

test.beforeEach(async ({ page }) => {
  await page.goto('./');
});

test('#4 5分の欄に2行、時間ありの欄に1行を書いて登録すると、それぞれの区分に項目ができる。トーストは「3件登録しました」、元に戻すと消える', async ({ page }) => {
  const sheet = await openBulk(page);
  await sheet.getByTestId('bulk-text-short').fill('牛乳を買う\n本を返す');
  await sheet.getByTestId('bulk-text-long').fill('部屋を片付ける');

  await sheet.getByTestId('bulk-submit').click();

  await expect(page.getByTestId('bulk-sheet')).toHaveCount(0);
  const toast = page.getByTestId('toast');
  await expect(toast).toBeVisible();
  await expect(toast).toContainText('3件登録しました');
  await expect(page.getByTestId('section-short').getByTestId('item-row')).toHaveText([/牛乳を買う/, /本を返す/]);
  await expect(page.getByTestId('section-long').getByTestId('item-row')).toHaveText([/部屋を片付ける/]);
  await expect(page.getByTestId('item-row')).toHaveCount(3);

  await toast.getByTestId('toast-undo').click();

  await expect(page.getByTestId('item-row')).toHaveCount(0);
  expect(await savedItems(page)).toEqual([]);
});

test('#5 「本を読む #読書 #学び」と書くと、タイトル「本を読む」の行に #読書・#学び のタグが付く', async ({ page }) => {
  const sheet = await openBulk(page);
  await sheet.getByTestId('bulk-text-short').fill('本を読む #読書 #学び');
  await expect(sheet.getByTestId('bulk-count')).toContainText('1件を登録します');

  await sheet.getByTestId('bulk-submit').click();

  await expect(page.getByTestId('bulk-sheet')).toHaveCount(0);
  const row = rowOf(page, '本を読む');
  await expect(row).toHaveCount(1);
  await expect(row.getByText('本を読む', { exact: true })).toHaveCount(1);
  await expect(row.getByTestId('item-tag')).toHaveText(['#読書', '#学び']);
  const items = await savedItems(page);
  expect(items.map((i) => ({ title: i.title, size: i.size, tags: i.tags }))).toEqual([{ title: '本を読む', size: 'short', tags: ['読書', '学び'] }]);
});

test('#6 見出しを押すと畳む・開く（aria-expanded）。見出しに件数が出る。閉じて開き直しても同じ畳み方で、再読み込みすると両方開く', async ({ page }) => {
  let sheet = await openBulk(page);
  const toggleShort = () => page.getByTestId('bulk-toggle-short');
  const toggleLong = () => page.getByTestId('bulk-toggle-long');

  // 初めては両方開く
  await expect(toggleShort()).toHaveAttribute('aria-expanded', 'true');
  await expect(toggleLong()).toHaveAttribute('aria-expanded', 'true');
  await expect(sheet.getByTestId('bulk-text-short')).toBeVisible();
  await expect(sheet.getByTestId('bulk-text-long')).toBeVisible();
  await expect(toggleShort()).toContainText('5分あったら');
  await expect(toggleLong()).toContainText('時間があったら');

  // 件数：書いた欄は「3件」、0件の欄は空
  await sheet.getByTestId('bulk-text-short').fill('牛乳を買う\n本を返す\n洗濯する');
  await expect(sheet.getByTestId('bulk-count-short')).toHaveText('3件');
  await expect(sheet.getByTestId('bulk-count-long')).toHaveText('');
  await expect(toggleShort()).toContainText('3件');

  // 畳む・開く
  await toggleLong().click();
  await expect(toggleLong()).toHaveAttribute('aria-expanded', 'false');
  await expect(sheet.getByTestId('bulk-text-long')).toBeHidden();
  await expect(toggleShort()).toHaveAttribute('aria-expanded', 'true');
  await toggleLong().click();
  await expect(toggleLong()).toHaveAttribute('aria-expanded', 'true');
  await expect(sheet.getByTestId('bulk-text-long')).toBeVisible();

  // 時間ありの欄を畳んだまま閉じ、開き直すと同じ畳み方
  await toggleLong().click();
  await expect(toggleLong()).toHaveAttribute('aria-expanded', 'false');
  await sheet.getByTestId('bulk-close').click();
  await expect(page.getByTestId('bulk-sheet')).toHaveCount(0);

  sheet = await openBulk(page);
  await expect(toggleShort()).toHaveAttribute('aria-expanded', 'true');
  await expect(toggleLong()).toHaveAttribute('aria-expanded', 'false');
  await expect(sheet.getByTestId('bulk-text-long')).toBeHidden();
  await sheet.getByTestId('bulk-close').click();
  await expect(page.getByTestId('bulk-sheet')).toHaveCount(0);

  // 再読み込みすると覚えていない（両方開く）
  await page.reload();
  sheet = await openBulk(page);
  await expect(toggleShort()).toHaveAttribute('aria-expanded', 'true');
  await expect(toggleLong()).toHaveAttribute('aria-expanded', 'true');
  await expect(sheet.getByTestId('bulk-text-short')).toBeVisible();
  await expect(sheet.getByTestId('bulk-text-long')).toBeVisible();
});

test('#7 入力欄で「時間あり」を選んでから「まとめて登録」を開くと、時間ありの欄にカーソルがある', async ({ page }) => {
  await page.getByTestId('entry-size-long').click();
  await expect(page.getByTestId('entry-size-long')).toHaveAttribute('aria-pressed', 'true'); // 前提

  const sheet = await openBulk(page);

  await expect(sheet.getByTestId('bulk-text-long')).toBeFocused();
  await expect(sheet.getByTestId('bulk-toggle-long')).toHaveAttribute('aria-expanded', 'true');
});

test('#8 欄をまたいだ同じタイトルは飛ばし、タグだけの行は「タイトルが無い」として飛ばす。bulk-count に理由が並ぶ', async ({ page }) => {
  await page.getByTestId('entry-title').fill('牛乳を買う');
  await page.getByTestId('entry-add').click();
  await expect(rowOf(page, '牛乳を買う')).toHaveCount(1);

  const sheet = await openBulk(page);
  await sheet.getByTestId('bulk-text-short').fill('牛乳を買う\n本を返す\n・\n#読書');
  await sheet.getByTestId('bulk-text-long').fill('本を返す\n資料を作る');

  const count = sheet.getByTestId('bulk-count');
  await expect(count).toContainText('2件を登録します');
  // 並びは 登録済み → 重複 → 記号だけ → タイトルが無い
  await expect(count).toContainText(/1件は登録済み、1件は入力の中で重複、1件は記号だけの行、1件はタイトルが無い/);

  await sheet.getByTestId('bulk-submit').click();

  await expect(page.getByTestId('toast')).toContainText('2件登録しました');
  await expect(page.getByTestId('toast')).toContainText('4件は飛ばしました');
  await expect(rowOf(page, '本を返す')).toHaveCount(1);
  await expect(page.getByTestId('section-short').getByTestId('item-row').filter({ hasText: '本を返す' })).toHaveCount(1);
  await expect(page.getByTestId('section-long').getByTestId('item-row')).toHaveText([/資料を作る/]);
  await expect(page.getByTestId('item-row')).toHaveCount(3);
});
