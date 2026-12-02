import { test, expect, type Page, type Locator } from '@playwright/test';

// 設計案 10 ①：時間ありの所要時間（要件 E-14）。承認済みテスト項目 #4（E2E）・#6・#7。
// 各テストは新しいブラウザコンテキストで、localStorage は空から始まる。

const STORAGE_KEY = 'yaruzo-list:data';
const CHOICES: [number, string][] = [
  [15, '15分'],
  [30, '30分'],
  [60, '60分'],
  [90, '90分'],
  [120, '2時間'],
  [180, '3時間'],
  [360, '6時間'],
];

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

/** 時間あり2件（minutes 30・minutes 無し）と 5分1件を入れて読み直す */
async function seedAndReload(page: Page): Promise<void> {
  await page.goto('./');
  await page.evaluate((STORAGE_KEY) => {
    const item = (id: string, title: string, size: 'short' | 'long', minutesAgo: number, minutes?: number) => ({
      id,
      title,
      tags: [],
      area: 'private',
      size,
      active: true,
      createdAt: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
      when: 'any',
      ...(minutes === undefined ? {} : { minutes }),
    });
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 1,
        items: [item('a', '本を読む', 'short', 3), item('b', '散歩する', 'long', 2, 30), item('c', '部屋を片付ける', 'long', 1)],
        logs: [],
        prefs: { area: 'all', sizeFilter: 'all', sort: 'size', lastArea: 'private', lastSize: 'short', dockOpen: true },
      }),
    );
  }, STORAGE_KEY);
  await page.reload();
  await expect(page.getByTestId('item-row')).toHaveCount(3);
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
  for (const [m] of CHOICES) {
    await expect(scope.getByTestId(`${prefix}-${m}`)).toHaveAttribute('aria-pressed', m === minutes ? 'true' : 'false');
  }
}

test.describe('#4 所要時間を選んで登録する', () => {
  test('#4 時間ありで 30分を選んで登録すると、一覧に「約30分」と出て minutes=30 で保存される。2時間なら「約2時間」', async ({ page }) => {
    await page.goto('./');
    await page.getByTestId('entry-size-long').click();
    await page.getByTestId('entry-more').click();
    await page.getByTestId('entry-minutes-30').click();
    await expectPressed(page, 'entry-minutes', 30);
    await page.getByTestId('entry-title').fill('部屋を片付ける');
    await page.getByTestId('entry-add').click();

    const row = rowIn(page, 'long', '部屋を片付ける');
    await expect(row).toHaveCount(1);
    await expect(row.getByTestId('item-minutes')).toHaveText('約30分');
    expect((await savedItem(page, '部屋を片付ける')).minutes).toBe(30);

    await page.getByTestId('entry-size-long').click();
    // 自分で開いた「＋詳細」は、登録しても開いたまま（要件 E-13。2026-11-30 に変更）
    await expect(page.getByTestId('entry-more')).toHaveAttribute('aria-expanded', 'true');
    await page.getByTestId('entry-minutes-120').click();
    await page.getByTestId('entry-title').fill('資料を作る');
    await page.getByTestId('entry-add').click();

    await expect(rowIn(page, 'long', '資料を作る').getByTestId('item-minutes')).toHaveText('約2時間');
    expect((await savedItem(page, '資料を作る')).minutes).toBe(120);

    await page.reload();
    await expect(rowIn(page, 'long', '部屋を片付ける').getByTestId('item-minutes')).toHaveText('約30分');
    await expect(rowIn(page, 'long', '資料を作る').getByTestId('item-minutes')).toHaveText('約2時間');
  });

  test('#4 時間ありで 90分を選んだあと「5分」に切り替えて登録すると、分数を持たず、行に「約◯分」が出ない', async ({ page }) => {
    await page.goto('./');
    await page.getByTestId('entry-size-long').click();
    await page.getByTestId('entry-more').click();
    await page.getByTestId('entry-minutes-90').click();
    await page.getByTestId('entry-size-short').click();
    await page.getByTestId('entry-title').fill('本を読む');
    await page.getByTestId('entry-add').click();

    const row = rowIn(page, 'short', '本を読む');
    await expect(row).toHaveCount(1);
    await expect(row.getByTestId('item-minutes')).toHaveCount(0);
    const item = await savedItem(page, '本を読む');
    expect(item.size).toBe('short');
    expect(item).not.toHaveProperty('minutes');
  });
});

test.describe('#7 「＋詳細」の所要時間', () => {
  test('#7 所要時間は「時間あり」のときだけ見え、初期は60分が押されている。ラベルは 15分〜6時間', async ({ page }) => {
    await page.goto('./');
    await page.getByTestId('entry-size-short').click();
    await page.getByTestId('entry-more').click();
    await expect(page.getByTestId('entry-more')).toHaveAttribute('aria-expanded', 'true'); // 前提：開いた
    await expect(page.getByTestId('entry-url')).toBeVisible(); // 前提：「＋詳細」の中身は見えている

    await expect(page.getByTestId('entry-minutes')).toBeHidden();

    await page.getByTestId('entry-size-long').click();

    await expect(page.getByTestId('entry-minutes')).toBeVisible();
    for (const [m, label] of CHOICES) {
      await expect(page.getByTestId(`entry-minutes-${m}`)).toHaveText(label);
    }
    await expectPressed(page, 'entry-minutes', 60);

    await page.getByTestId('entry-size-short').click();

    await expect(page.getByTestId('entry-minutes')).toBeHidden();
  });

  test('#7 自分で開いた「＋詳細」で15分を選んで登録すると、「＋詳細」は開いたままで60分に戻っている', async ({ page }) => {
    await page.goto('./');
    await page.getByTestId('entry-size-long').click();
    await page.getByTestId('entry-more').click();
    await page.getByTestId('entry-minutes-15').click();
    await expectPressed(page, 'entry-minutes', 15);
    await page.getByTestId('entry-title').fill('ストレッチ');
    await page.getByTestId('entry-add').click();
    await expect(rowIn(page, 'long', 'ストレッチ').getByTestId('item-minutes')).toHaveText('約15分');
    await expect(page.getByTestId('entry-more')).toHaveAttribute('aria-expanded', 'true');

    await expect(page.getByTestId('entry-minutes')).toBeVisible();
    await expectPressed(page, 'entry-minutes', 60);
  });
});

test.describe('#6 編集画面で所要時間を変える', () => {
  test('#6 一覧：minutes 30 の行は「約30分」、minutes の無い時間ありは「約60分」、5分の行には出ない', async ({ page }) => {
    await seedAndReload(page);

    await expect(rowIn(page, 'long', '散歩する').getByTestId('item-minutes')).toHaveText('約30分');
    await expect(rowIn(page, 'long', '部屋を片付ける').getByTestId('item-minutes')).toHaveText('約60分');
    await expect(rowIn(page, 'short', '本を読む').getByTestId('item-minutes')).toHaveCount(0);
  });

  test('#6 30分の項目を編集画面で90分に変えて保存すると、一覧が「約90分」になり、保存データも 90', async ({ page }) => {
    await seedAndReload(page);

    const detail = await openDetail(page, '散歩する');
    await expectPressed(detail, 'detail-minutes', 30);
    await detail.getByTestId('detail-minutes-90').click();
    await expectPressed(detail, 'detail-minutes', 90);
    await detail.getByTestId('detail-save').click();

    await expect(page.getByTestId('detail-view')).toHaveCount(0);
    await expect(rowIn(page, 'long', '散歩する').getByTestId('item-minutes')).toHaveText('約90分');
    expect((await savedItem(page, '散歩する')).minutes).toBe(90);

    await page.reload();
    await expect(rowIn(page, 'long', '散歩する').getByTestId('item-minutes')).toHaveText('約90分');
  });

  test('#6 minutes の無い時間ありの項目は、編集画面で60分が押されている', async ({ page }) => {
    await seedAndReload(page);

    const detail = await openDetail(page, '部屋を片付ける');

    await expect(detail.getByTestId('detail-minutes-60')).toBeVisible();
    await expectPressed(detail, 'detail-minutes', 60);
  });

  test('#6 時間あり→5分に切り替えると所要時間が隠れ、保存すると「約◯分」が消え、保存データの minutes も消える', async ({ page }) => {
    await seedAndReload(page);

    const detail = await openDetail(page, '散歩する');
    await expect(detail.getByTestId('detail-minutes-30')).toBeVisible(); // 前提
    await detail.getByTestId('detail-size-short').click();

    for (const [m] of CHOICES) {
      await expect(detail.getByTestId(`detail-minutes-${m}`)).toBeHidden();
    }
    await detail.getByTestId('detail-save').click();

    await expect(page.getByTestId('detail-view')).toHaveCount(0);
    const row = rowIn(page, 'short', '散歩する');
    await expect(row).toHaveCount(1);
    await expect(row.getByTestId('item-minutes')).toHaveCount(0);
    await expect(rowIn(page, 'long', '散歩する')).toHaveCount(0);
    const item = await savedItem(page, '散歩する');
    expect(item.size).toBe('short');
    expect(item).not.toHaveProperty('minutes');
  });

  // 2026-12-02 承認：選択肢から45分を外したので、選ぶのは90分にした（確かめる中身は同じ）
  test('#6 5分→時間ありに切り替えると所要時間が60分の状態で出て、90分を選んで保存すると「約90分」になる', async ({ page }) => {
    await seedAndReload(page);

    const detail = await openDetail(page, '本を読む');
    for (const [m] of CHOICES) {
      await expect(detail.getByTestId(`detail-minutes-${m}`)).toBeHidden(); // 5分の項目では隠れている
    }
    await detail.getByTestId('detail-size-long').click();

    await expect(detail.getByTestId('detail-minutes-60')).toBeVisible();
    await expectPressed(detail, 'detail-minutes', 60);
    await detail.getByTestId('detail-minutes-90').click();
    await detail.getByTestId('detail-save').click();

    await expect(page.getByTestId('detail-view')).toHaveCount(0);
    await expect(rowIn(page, 'long', '本を読む').getByTestId('item-minutes')).toHaveText('約90分');
    await expect(rowIn(page, 'short', '本を読む')).toHaveCount(0);
    const item = await savedItem(page, '本を読む');
    expect(item.size).toBe('long');
    expect(item.minutes).toBe(90);
  });
});
