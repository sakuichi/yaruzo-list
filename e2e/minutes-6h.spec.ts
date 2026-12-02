import { test, expect, type Page, type Locator } from '@playwright/test';

// 36章 所要時間に「6時間」を足す（2026-12-02 承認）。承認済みテスト項目 #2・#3・#4（E2E）。
// 2026-12-02 ユーザーの依頼で「45分を外して横一列」に変更（テストの書き換えも承認）。#4 は横一列、#5（もう45分の項目は45分のまま）を足した。
// ヘルパーは e2e/minutes.spec.ts を参考にこのファイルに持つ。
// 時刻は page.clock で日本時間に固定する（あいさつの帯の出方をそろえるため）。

test.use({ timezoneId: 'Asia/Tokyo' });

const STORAGE_KEY = 'yaruzo-list:data';
const NOW = new Date('2026-12-02T10:00:00+09:00');
const CHOICES = [15, 30, 60, 90, 120, 180, 360];

type SavedItem = { title: string; size: string; minutes?: unknown };

/** 保存データの項目をタイトルで探す */
async function savedItem(page: Page, title: string): Promise<SavedItem> {
  const raw = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
  const items = (JSON.parse(raw as string) as { items: SavedItem[] }).items;
  const found = items.find((i) => i.title === title);
  expect(found, `保存データに「${title}」がある`).toBeTruthy();
  return found as SavedItem;
}

function rowIn(page: Page, size: 'short' | 'long', title: string): Locator {
  return page.getByTestId(`section-${size}`).getByTestId('item-row').filter({ hasText: title });
}

/** あいさつの帯が出ていたら押して消す（帯は一覧に重なって出る） */
async function dismissBanner(page: Page): Promise<void> {
  const banner = page.getByTestId('greeting-banner');
  if (await banner.isVisible()) {
    await banner.click();
    await expect(banner).toBeHidden();
  }
}

/** 一覧だけを開く（記録・項目は空） */
async function openApp(page: Page): Promise<void> {
  await page.clock.setFixedTime(NOW);
  await page.goto('./');
  await expect(page.getByTestId('greeting-banner')).toBeVisible();
  await dismissBanner(page);
}

/** 時間あり1件（散歩する・30分）を入れて読み直す */
async function seedAndReload(page: Page): Promise<void> {
  await openApp(page);
  await page.evaluate((STORAGE_KEY) => {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY) as string);
    data.items = [
      { id: 'b', title: '散歩する', tags: [], area: 'private', size: 'long', minutes: 30, active: true, createdAt: '2026-11-01T01:00:00.000Z', when: 'any' },
    ];
    data.logs = [];
    data.prefs = { ...data.prefs, area: 'all', sizeFilter: 'all', sort: 'size', dockOpen: true };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  }, STORAGE_KEY);
  await page.reload();
  await dismissBanner(page);
  await expect(page.getByTestId('item-row')).toHaveCount(1);
}

/** 行タップ → 完了シートの「編集する」で編集画面を開く */
async function openDetail(page: Page, title: string): Promise<Locator> {
  await page.getByTestId('item-row').filter({ hasText: title }).getByText(title, { exact: true }).click();
  const sheet = page.getByTestId('complete-sheet');
  await expect(sheet).toBeVisible();
  await sheet.getByTestId('complete-edit').click();
  const detail = page.getByTestId('detail-view');
  await expect(detail).toBeVisible();
  return detail;
}

/** 押されているのが minutes のボタンだけであること */
async function expectPressed(scope: Locator | Page, prefix: 'entry-minutes' | 'detail-minutes', minutes: number): Promise<void> {
  for (const m of CHOICES) {
    await expect(scope.getByTestId(`${prefix}-${m}`)).toHaveAttribute('aria-pressed', m === minutes ? 'true' : 'false');
  }
}

/** 選択肢のボタンを top（2px 以内は同じ行）で行に分け、各行の分数を左から順に返す */
async function rowsOfChoices(scope: Locator | Page, prefix: 'entry-minutes' | 'detail-minutes'): Promise<number[][]> {
  const boxes: { m: number; x: number; y: number }[] = [];
  for (const m of CHOICES) {
    await expect(scope.getByTestId(`${prefix}-${m}`)).toBeVisible();
    const b = await scope.getByTestId(`${prefix}-${m}`).boundingBox();
    expect(b, `${prefix}-${m} が見えている`).toBeTruthy();
    boxes.push({ m, x: b!.x, y: b!.y });
  }
  boxes.sort((a, b) => a.y - b.y);
  const rows: { y: number; items: { m: number; x: number }[] }[] = [];
  for (const b of boxes) {
    const row = rows.find((r) => Math.abs(r.y - b.y) <= 2);
    if (row) row.items.push(b);
    else rows.push({ y: b.y, items: [b] });
  }
  return rows.map((r) => r.items.sort((a, b) => a.x - b.x).map((i) => i.m));
}

const ONE_ROW = [[15, 30, 60, 90, 120, 180, 360]];

test.describe('#2 「＋詳細」で6時間を選んで登録する', () => {
  test('#2 時間ありで6時間を選んで登録すると、保存データの minutes が 360、行に「約6時間」', async ({ page }) => {
    await openApp(page);
    await page.getByTestId('entry-size-long').click();
    await page.getByTestId('entry-more').click();
    await expect(page.getByTestId('entry-minutes-360')).toHaveText('6時間');
    await page.getByTestId('entry-minutes-360').click();
    await expectPressed(page, 'entry-minutes', 360);
    await page.getByTestId('entry-title').fill('大掃除');
    await page.getByTestId('entry-add').click();

    const row = rowIn(page, 'long', '大掃除');
    await expect(row).toHaveCount(1);
    await expect(row.getByTestId('item-minutes')).toHaveText('約6時間');
    const item = await savedItem(page, '大掃除');
    expect(item.size).toBe('long');
    expect(item.minutes).toBe(360);

    await page.reload();
    await expect(rowIn(page, 'long', '大掃除').getByTestId('item-minutes')).toHaveText('約6時間');
  });
});

test.describe('#3 編集画面で6時間に変える', () => {
  test('#3 30分の項目を編集画面で6時間に変えて保存できる。開き直すと detail-minutes-360 が押されている', async ({ page }) => {
    await seedAndReload(page);

    const detail = await openDetail(page, '散歩する');
    await expectPressed(detail, 'detail-minutes', 30);
    await expect(detail.getByTestId('detail-minutes-360')).toHaveText('6時間');
    await detail.getByTestId('detail-minutes-360').click();
    await expectPressed(detail, 'detail-minutes', 360);
    await detail.getByTestId('detail-save').click();

    await expect(page.getByTestId('detail-view')).toHaveCount(0);
    await expect(rowIn(page, 'long', '散歩する').getByTestId('item-minutes')).toHaveText('約6時間');
    expect((await savedItem(page, '散歩する')).minutes).toBe(360);

    const again = await openDetail(page, '散歩する');
    await expect(again.getByTestId('detail-minutes-360')).toHaveAttribute('aria-pressed', 'true');
    await expectPressed(again, 'detail-minutes', 360);
  });
});

test.describe('#4 選択肢は横一列（45分は無い）', () => {
  test('#4 「＋詳細」の選択肢は 15・30・60・90・2時間・3時間・6時間 の横一列で、45分は無い', async ({ page }) => {
    await openApp(page);
    await page.getByTestId('entry-size-long').click();
    await page.getByTestId('entry-more').click();
    await expect(page.getByTestId('entry-minutes')).toBeVisible();

    expect(await rowsOfChoices(page, 'entry-minutes')).toEqual(ONE_ROW);
    await expect(page.getByTestId('entry-minutes-45')).toHaveCount(0);
  });

  test('#4 編集画面の選択肢は 15・30・60・90・2時間・3時間・6時間 の横一列で、45分は無い', async ({ page }) => {
    await seedAndReload(page);
    const detail = await openDetail(page, '散歩する');
    await expect(detail.getByTestId('detail-minutes-60')).toBeVisible();

    expect(await rowsOfChoices(detail, 'detail-minutes')).toEqual(ONE_ROW);
    await expect(detail.getByTestId('detail-minutes-45')).toHaveCount(0);
  });
});

test.describe('#5 もう45分にしてある項目', () => {
  test('#5 一覧は「約45分」のまま。編集画面ではどれも押されておらず、時間を触らずに保存しても45分のまま', async ({ page }) => {
    await seedAndReload(page);
    await page.evaluate((STORAGE_KEY) => {
      const data = JSON.parse(localStorage.getItem(STORAGE_KEY) as string);
      data.items[0].minutes = 45;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    }, STORAGE_KEY);
    await page.reload();
    await dismissBanner(page);
    await expect(rowIn(page, 'long', '散歩する').getByTestId('item-minutes')).toHaveText('約45分');

    const detail = await openDetail(page, '散歩する');
    for (const m of CHOICES) await expect(detail.getByTestId(`detail-minutes-${m}`)).toHaveAttribute('aria-pressed', 'false');
    await detail.getByTestId('detail-title').fill('川沿いを散歩する');
    await detail.getByTestId('detail-save').click();

    await expect(page.getByTestId('detail-view')).toHaveCount(0);
    expect((await savedItem(page, '川沿いを散歩する')).minutes).toBe(45);
    await expect(rowIn(page, 'long', '川沿いを散歩する').getByTestId('item-minutes')).toHaveText('約45分');
  });
});
