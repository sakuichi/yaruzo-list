import { test, expect, type Page, type Locator } from '@playwright/test';

// 設計案 11：段階4-1 平日・休日（要件 W-1〜W-4）。承認済みテスト項目 #5・#6。
// 時刻は page.clock で日本時間に固定する。2026-11-30 は月曜、2026-12-01 は火曜、2026-12-05 は土曜。
// 1日の始まりは初期値（朝4時）。各テストは新しいブラウザコンテキストで、localStorage は空から始まる。

test.use({ timezoneId: 'Asia/Tokyo' });

const STORAGE_KEY = 'yaruzo-list:data';
const MONDAY = new Date('2026-11-30T10:00:00+09:00');
const TUESDAY = new Date('2026-12-01T10:00:00+09:00');
const SATURDAY = new Date('2026-12-05T10:00:00+09:00');

type SavedData = { items: { id: string; title: string; when: string }[]; prefs: Record<string, unknown> };

async function saved(page: Page): Promise<SavedData> {
  const raw = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
  return JSON.parse(raw as string) as SavedData;
}

function rowOf(page: Page, title: string): Locator {
  return page.getByTestId('item-row').filter({ hasText: title });
}

type SeedItem = { id: string; title: string; size: 'short' | 'long'; when: 'any' | 'weekday' | 'holiday'; createdAt: string };

/** 項目を入れて読み直す。visibleTitle の行が見えるまで待つ */
async function seedAndReload(page: Page, now: Date, items: SeedItem[], visibleTitle: string): Promise<void> {
  await page.clock.setFixedTime(now);
  await page.goto('./');
  await page.evaluate(
    ({ STORAGE_KEY, items }) => {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          version: 1,
          items: items.map((i) => ({ ...i, tags: [], area: 'private', active: true })),
          logs: [],
          prefs: { area: 'all', sizeFilter: 'all', sort: 'size', lastArea: 'private', lastSize: 'short', dockOpen: true },
        }),
      );
    },
    { STORAGE_KEY, items },
  );
  await page.reload();
  await expect(rowOf(page, visibleTitle)).toBeVisible();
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

/** 「くわしく」が畳まれていたら開く（44章：いつ・時間帯・URL・シェアは「くわしく」の下。最初から開いているときは押さない） */
async function openMore(detail: Locator): Promise<void> {
  const toggle = detail.getByTestId('detail-more-toggle');
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
}

test.describe('#5 編集画面で「いつ」を選ぶ', () => {
  test('#5 「休日」にすると保存され、月曜には区分の下の「休日にやること（1）」に畳まれ、押すと開いて行に「休日」と出る', async ({ page }) => {
    await seedAndReload(
      page,
      MONDAY,
      [
        { id: 'a', title: '本を読む', size: 'short', when: 'any', createdAt: '2026-11-01T01:00:00.000Z' },
        { id: 'b', title: '洗車する', size: 'short', when: 'any', createdAt: '2026-11-02T01:00:00.000Z' },
      ],
      '洗車する',
    );
    // 前提：いつでもの行には「平日」「休日」のラベルが無い
    await expect(rowOf(page, '洗車する').getByTestId('item-when')).toHaveCount(0);
    await expect(page.getByTestId('section-toggle-short')).toHaveText(/5分あったらやること\s*2\s*$/);

    const detail = await openDetail(page, '洗車する');
    await openMore(detail);
    await expect(detail.getByTestId('detail-when-any')).toHaveText('いつでも');
    await expect(detail.getByTestId('detail-when-weekday')).toHaveText('平日');
    await expect(detail.getByTestId('detail-when-holiday')).toHaveText('休日');
    await expect(detail.getByTestId('detail-when-any')).toHaveAttribute('aria-pressed', 'true');
    await expect(detail.getByTestId('detail-when-weekday')).toHaveAttribute('aria-pressed', 'false');
    await expect(detail.getByTestId('detail-when-holiday')).toHaveAttribute('aria-pressed', 'false');

    await detail.getByTestId('detail-when-holiday').click();
    await expect(detail.getByTestId('detail-when-holiday')).toHaveAttribute('aria-pressed', 'true');
    await expect(detail.getByTestId('detail-when-any')).toHaveAttribute('aria-pressed', 'false');
    await detail.getByTestId('detail-save').click();

    await expect(page.getByTestId('detail-view')).toHaveCount(0);
    expect((await saved(page)).items.find((i) => i.id === 'b')?.when).toBe('holiday');

    // 月曜なので、休日の項目は区分の下に畳まれる。区分の見出しの件数は合う項目だけ
    const later = page.getByTestId('section-short').getByTestId('later-toggle-short');
    await expect(later).toHaveText('休日にやること（1）');
    await expect(later).toHaveAttribute('aria-expanded', 'false');
    await expect(rowOf(page, '洗車する')).toBeHidden();
    await expect(rowOf(page, '本を読む')).toBeVisible();
    await expect(page.getByTestId('section-toggle-short')).toHaveText(/5分あったらやること\s*1\s*$/);

    await later.click();

    await expect(later).toHaveAttribute('aria-expanded', 'true');
    await expect(rowOf(page, '洗車する')).toBeVisible();
    await expect(rowOf(page, '洗車する').getByTestId('item-when')).toHaveText('休日');
    await expect(rowOf(page, '本を読む').getByTestId('item-when')).toHaveCount(0);

    // 開いたかどうかは保存しない：読み直すと畳んだ状態
    await page.reload();
    await expect(page.getByTestId('later-toggle-short')).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByTestId('later-toggle-short')).toHaveText('休日にやること（1）');
    await expect(rowOf(page, '洗車する')).toBeHidden();

    // 編集画面を開き直すと「休日」が選ばれている
    await page.getByTestId('later-toggle-short').click();
    const again = await openDetail(page, '洗車する');
    await openMore(again);
    await expect(again.getByTestId('detail-when-holiday')).toHaveAttribute('aria-pressed', 'true');
    await expect(again.getByTestId('detail-when-any')).toHaveAttribute('aria-pressed', 'false');
    await expect(again.getByTestId('detail-when-weekday')).toHaveAttribute('aria-pressed', 'false');
  });
});

/**
 * 「今日は休み」用の項目：
 *   5分：本を読む（いつでも）／日報を書く（平日）／洗濯する（休日）
 *   時間あり：資料を作る（平日）だけ
 */
const OFF_DAY_ITEMS: SeedItem[] = [
  { id: 'a', title: '本を読む', size: 'short', when: 'any', createdAt: '2026-11-01T01:00:00.000Z' },
  { id: 'b', title: '日報を書く', size: 'short', when: 'weekday', createdAt: '2026-11-02T01:00:00.000Z' },
  { id: 'c', title: '洗濯する', size: 'short', when: 'holiday', createdAt: '2026-11-03T01:00:00.000Z' },
  { id: 'd', title: '資料を作る', size: 'long', when: 'weekday', createdAt: '2026-11-04T01:00:00.000Z' },
];

/** 平日の並び：休日の項目（洗濯する）が「休日にやること（1）」に畳まれている */
async function expectWeekdayLayout(page: Page): Promise<void> {
  await expect(page.getByTestId('later-toggle-short')).toHaveText('休日にやること（1）');
  await expect(page.getByTestId('later-toggle-short')).toHaveAttribute('aria-expanded', 'false');
  await expect(rowOf(page, '洗濯する')).toBeHidden();
  await expect(rowOf(page, '日報を書く')).toBeVisible();
  await expect(rowOf(page, '資料を作る')).toBeVisible();
  await expect(page.getByTestId('section-toggle-short')).toHaveText(/5分あったらやること\s*2\s*$/);
}

/** 休日の並び：平日の項目（日報を書く・資料を作る）が「平日にやること（1）」に畳まれている */
async function expectHolidayLayout(page: Page): Promise<void> {
  await expect(page.getByTestId('later-toggle-short')).toHaveText('平日にやること（1）');
  await expect(page.getByTestId('later-toggle-short')).toHaveAttribute('aria-expanded', 'false');
  await expect(rowOf(page, '日報を書く')).toBeHidden();
  await expect(rowOf(page, '洗濯する')).toBeVisible();
  await expect(rowOf(page, '本を読む')).toBeVisible();
  await expect(page.getByTestId('section-toggle-short')).toHaveText(/5分あったらやること\s*2\s*$/);
  // 時間ありは合う項目が0件でも、区分と畳んだ見出しは出る
  await expect(page.getByTestId('section-long')).toBeVisible();
  await expect(page.getByTestId('section-long').getByTestId('later-toggle-long')).toHaveText('平日にやること（1）');
  await expect(page.getByTestId('later-toggle-long')).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId('section-toggle-long')).toHaveText(/時間があったらやること\s*0\s*$/);
  await expect(rowOf(page, '資料を作る')).toBeHidden();
}

test.describe('#6 「今日は休み」', () => {
  test('#6 平日に押すと、その日は休日の並びになり、読み直しても続く。翌日は平日の並びに戻る', async ({ page }) => {
    await seedAndReload(page, MONDAY, OFF_DAY_ITEMS, '日報を書く');
    const toggle = page.getByTestId('off-day-toggle');
    await expect(toggle).toHaveText('今日は休み');
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await expect(toggle).toBeEnabled();
    await expectWeekdayLayout(page);

    await toggle.click();

    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expectHolidayLayout(page);
    expect((await saved(page)).prefs.offDay).toBe('2026-11-30');

    // 畳んだ平日の項目を開くと、行に「平日」と出る
    await page.getByTestId('later-toggle-short').click();
    await expect(rowOf(page, '日報を書く')).toBeVisible();
    await expect(rowOf(page, '日報を書く').getByTestId('item-when')).toHaveText('平日');
    await expect(rowOf(page, '洗濯する').getByTestId('item-when')).toHaveText('休日');

    // 読み直しても、その日は休日の並びのまま
    await page.reload();
    await expect(page.getByTestId('off-day-toggle')).toHaveAttribute('aria-pressed', 'true');
    await expectHolidayLayout(page);

    // 翌日（火曜 10:00）に読み直すと、平日の並びに戻る
    await page.clock.setFixedTime(TUESDAY);
    await page.reload();
    await expect(page.getByTestId('off-day-toggle')).toHaveText('今日は休み');
    await expect(page.getByTestId('off-day-toggle')).toHaveAttribute('aria-pressed', 'false');
    await expectWeekdayLayout(page);
  });

  test('#6 土日は「休日」と表示され、押せない。並びは休日の並び', async ({ page }) => {
    await seedAndReload(page, SATURDAY, OFF_DAY_ITEMS, '洗濯する');
    const toggle = page.getByTestId('off-day-toggle');

    await expect(toggle).toHaveText('休日');
    await expect(toggle).toBeDisabled();
    await expectHolidayLayout(page);
  });
});
