import { test, expect, type Page, type Locator } from '@playwright/test';

// 設計 18：項目のメモ欄（要件 E-15）。承認済みテスト項目 #3・#4・#5・#6。
// 時刻は page.clock で日本時間に固定する。各テストは新しいブラウザコンテキストで、localStorage は空から始まる。

test.use({ timezoneId: 'Asia/Tokyo' });

const STORAGE_KEY = 'yaruzo-list:data';
const NOW = new Date('2026-12-01T10:00:00+09:00');
const MEMO = '駅前の本屋で\n文庫を探す';
const EVIL = '<img src=x onerror=alert(1)>';

type SavedItem = { id: string; title: string; memo?: unknown };

/** 保存データの項目を id で探す */
async function savedItem(page: Page, id: string): Promise<SavedItem> {
  const raw = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
  const items = (JSON.parse(raw as string) as { items: SavedItem[] }).items;
  const found = items.find((i) => i.id === id);
  expect(found, `保存データに id=${id} がある`).toBeTruthy();
  return found as SavedItem;
}

function rowOf(page: Page, title: string): Locator {
  return page.getByTestId('item-row').filter({ hasText: title });
}

/**
 * 5分の項目2件（本を読む・散歩する。どちらもメモ無し）を入れて読み直す。
 * 最初に開いたときに今日が「開いた日」に記録されるので、それを残したまま項目だけ入れ替える
 * （読み直したときにあいさつの帯が一覧に重ならないように）。
 */
async function seedAndReload(page: Page): Promise<void> {
  await page.clock.setFixedTime(NOW);
  await page.goto('./');
  // その日初めて開くと帯が出て、今日が記録・保存される（それを待ってから書き換える）
  await expect(page.getByTestId('greeting-banner')).toBeVisible();
  await page.evaluate((STORAGE_KEY) => {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY) as string);
    const item = (id: string, title: string, createdAt: string) => ({
      id,
      title,
      tags: [],
      area: 'private',
      size: 'short',
      active: true,
      createdAt,
      when: 'any',
    });
    data.items = [item('a', '本を読む', '2026-11-01T01:00:00.000Z'), item('b', '散歩する', '2026-11-02T01:00:00.000Z')];
    data.logs = [];
    data.prefs = { ...data.prefs, area: 'all', sizeFilter: 'all', sort: 'size', dockOpen: true };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  }, STORAGE_KEY);
  await page.reload();
  await dismissBanner(page);
  await expect(page.getByTestId('item-row')).toHaveCount(2);
}

/** あいさつの帯が出ていたら押して消す（帯は一覧に重なって出る） */
async function dismissBanner(page: Page): Promise<void> {
  const banner = page.getByTestId('greeting-banner');
  if (await banner.isVisible()) {
    await banner.click();
    await expect(banner).toBeHidden();
  }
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

test.describe('#3 編集画面でメモを書いて保存する', () => {
  test('#3 保存すると行に「メモあり」の印が出て、読み直しても残り、開き直すとメモが入っている。消すと印も消える', async ({ page }) => {
    await seedAndReload(page);
    // 前提：メモの無い項目には印が無い
    await expect(rowOf(page, '本を読む').getByTestId('item-memo')).toHaveCount(0);
    await expect(rowOf(page, '散歩する').getByTestId('item-memo')).toHaveCount(0);

    const detail = await openDetail(page, '本を読む');
    const memo = detail.getByTestId('detail-memo');
    // 設計 34：メモの無い項目ではメモ欄が畳まれている。見出しを押すと見える
    await expect(memo).toBeHidden();
    await detail.getByTestId('detail-memo-toggle').click();
    await expect(memo).toBeVisible();
    expect(await memo.evaluate((el) => el.tagName)).toBe('TEXTAREA');
    await expect(memo).toHaveValue('');

    await memo.fill(MEMO);
    await detail.getByTestId('detail-save').click();

    await expect(page.getByTestId('detail-view')).toHaveCount(0);
    const mark = rowOf(page, '本を読む').getByTestId('item-memo');
    await expect(mark).toHaveCount(1);
    await expect(mark).toBeVisible();
    await expect(mark).toHaveAttribute('aria-label', 'メモあり');
    // 行にはメモの中身が出ない
    expect(await rowOf(page, '本を読む').evaluate((el) => el.textContent)).not.toContain('駅前の本屋で');
    expect(await rowOf(page, '本を読む').evaluate((el) => el.textContent)).not.toContain('文庫を探す');
    // ほかの項目には印が付かない
    await expect(rowOf(page, '散歩する').getByTestId('item-memo')).toHaveCount(0);
    // 改行も保存される
    expect((await savedItem(page, 'a')).memo).toBe(MEMO);
    expect(await savedItem(page, 'b')).not.toHaveProperty('memo');

    // 読み直しても印が残る
    await page.reload();
    await dismissBanner(page);
    await expect(rowOf(page, '本を読む').getByTestId('item-memo')).toHaveAttribute('aria-label', 'メモあり');
    await expect(rowOf(page, '散歩する').getByTestId('item-memo')).toHaveCount(0);

    // 編集画面を開き直すとメモが入っている
    const again = await openDetail(page, '本を読む');
    await expect(again.getByTestId('detail-memo')).toHaveValue(MEMO);

    // 消して保存すると印も消え、保存データからもメモが無くなる
    await again.getByTestId('detail-memo').fill('');
    await again.getByTestId('detail-save').click();

    await expect(page.getByTestId('detail-view')).toHaveCount(0);
    await expect(rowOf(page, '本を読む')).toBeVisible();
    await expect(rowOf(page, '本を読む').getByTestId('item-memo')).toHaveCount(0);
    expect(await savedItem(page, 'a')).not.toHaveProperty('memo');

    await page.reload();
    await dismissBanner(page);
    await expect(rowOf(page, '本を読む')).toBeVisible();
    await expect(rowOf(page, '本を読む').getByTestId('item-memo')).toHaveCount(0);
    const third = await openDetail(page, '本を読む');
    await expect(third.getByTestId('detail-memo')).toHaveValue('');
  });
});

test.describe('#4 登録の「＋詳細」にはメモ欄が無い', () => {
  test('#4 「＋詳細」を開いても、入力欄の中に textarea が無い', async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await page.goto('./');
    const banner = page.getByTestId('greeting-banner');
    await expect(banner).toBeVisible();
    await banner.click();
    await expect(banner).toBeHidden();
    const more = page.getByTestId('entry-more');
    await more.click();
    await expect(more).toHaveAttribute('aria-expanded', 'true');

    const dock = page.getByTestId('dock');
    await expect(dock).toBeVisible();
    await expect(dock.locator('textarea')).toHaveCount(0);
    await expect(page.getByTestId('entry-memo')).toHaveCount(0);
  });
});

test.describe('#5 メモの文字は HTML として解釈されない', () => {
  test('#5 HTML のような文字を保存しても img 要素もダイアログもできず、一覧に中身が出ない。開き直すとそのままの文字', async ({ page }) => {
    let dialogs = 0;
    page.on('dialog', async (d) => {
      dialogs++;
      await d.dismiss();
    });
    await seedAndReload(page);

    const detail = await openDetail(page, '本を読む');
    await detail.getByTestId('detail-memo-toggle').click(); // 設計 34：メモの無い項目ではメモ欄が畳まれているので開く
    await detail.getByTestId('detail-memo').fill(EVIL);
    await detail.getByTestId('detail-save').click();

    await expect(page.getByTestId('detail-view')).toHaveCount(0);
    const row = rowOf(page, '本を読む');
    await expect(row.getByTestId('item-memo')).toHaveAttribute('aria-label', 'メモあり');
    // 一覧には中身が出ない
    expect(await row.evaluate((el) => el.textContent)).not.toContain('<img');
    expect(await page.getByTestId('item-row').evaluateAll((els) => els.map((el) => el.textContent ?? '').join(''))).not.toContain('onerror');
    await expect(page.locator('img[src="x"]')).toHaveCount(0);
    expect((await savedItem(page, 'a')).memo).toBe(EVIL);

    // 読み直しても解釈されない。開き直すとそのままの文字が入っている
    await page.reload();
    await dismissBanner(page);
    await expect(rowOf(page, '本を読む').getByTestId('item-memo')).toHaveCount(1);
    await expect(page.locator('img[src="x"]')).toHaveCount(0);
    const again = await openDetail(page, '本を読む');
    await expect(again.getByTestId('detail-memo')).toHaveValue(EVIL);
    await expect(page.locator('img[src="x"]')).toHaveCount(0);
    expect(dialogs).toBe(0);
  });
});

test.describe('#6 メモを書きかけて背景を押しても閉じない', () => {
  test('#6 メモだけを書いて（保存前に）背景を押しても編集画面は閉じず、書いたメモが残っている', async ({ page }) => {
    await seedAndReload(page);
    const detail = await openDetail(page, '本を読む');
    await detail.getByTestId('detail-memo-toggle').click(); // 設計 34：メモの無い項目ではメモ欄が畳まれているので開く
    await detail.getByTestId('detail-memo').fill(MEMO);

    // 背景（.shade）の左上を押す。編集画面がそこを覆っているときは、このクリック自体が失敗する
    await page.locator('.shade').click({ position: { x: 5, y: 5 } });

    await expect(page.getByTestId('detail-view')).toBeVisible();
    await expect(page.getByTestId('detail-memo')).toHaveValue(MEMO);
    // まだ保存していない
    expect(await savedItem(page, 'a')).not.toHaveProperty('memo');
  });
});
