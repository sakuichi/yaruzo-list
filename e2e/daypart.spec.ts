import { test, expect, type Page, type Locator } from '@playwright/test';

// 設計 40：時間帯（朝・昼・夜）。承認済みテスト項目 #7・#8・#9。
// 時刻は page.clock で日本時間に固定する（e2e/stage4-when.spec.ts と同じやり方）。2026-11-30 は月曜（平日）。
// 1日の始まりは初期値（朝4時）なので、朝 4–11時・昼 11–17時・夜 17–翌4時。
// 各テストは新しいブラウザコンテキストで、localStorage は空から始まる。

test.use({ timezoneId: 'Asia/Tokyo' });

const STORAGE_KEY = 'yaruzo-list:data';
const MONDAY_MORNING = new Date('2026-11-30T10:00:00+09:00');
const MONDAY_NIGHT = new Date('2026-11-30T20:00:00+09:00');

type SavedItem = { id: string; title: string; when: string; daypart?: string };
type SavedData = { items: SavedItem[]; prefs: Record<string, unknown> };

async function saved(page: Page): Promise<SavedData> {
  const raw = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
  return JSON.parse(raw as string) as SavedData;
}

function rowOf(page: Page, title: string): Locator {
  return page.getByTestId('item-row').filter({ hasText: title });
}

type SeedItem = {
  id: string;
  title: string;
  size: 'short' | 'long';
  when: 'any' | 'weekday' | 'holiday';
  daypart?: 'morning' | 'noon' | 'night';
  createdAt: string;
};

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

/** 時間帯のボタン4つのうち、selected だけが選ばれている */
async function expectDaypartPressed(detail: Locator, selected: 'any' | 'morning' | 'noon' | 'night'): Promise<void> {
  for (const key of ['any', 'morning', 'noon', 'night'] as const) {
    await expect(detail.getByTestId(`detail-daypart-${key}`)).toHaveAttribute('aria-pressed', String(key === selected));
  }
}

test.describe('#7 編集画面で「時間帯」を選ぶ', () => {
  test('#7 「夜」を選んで保存すると一覧の行に「夜」のラベルが付き、「いつでも」に戻すとラベルが消える', async ({ page }) => {
    // 夜の時刻に開く（夜の項目がふだんの行に出るので、ラベルをそのまま確かめられる）
    await seedAndReload(
      page,
      MONDAY_NIGHT,
      [
        { id: 'a', title: '本を読む', size: 'short', when: 'any', createdAt: '2026-11-01T01:00:00.000Z' },
        { id: 'b', title: 'ストレッチ', size: 'short', when: 'any', createdAt: '2026-11-02T01:00:00.000Z' },
      ],
      'ストレッチ',
    );
    // 前提：いつでもの行には時間帯のラベルが無い
    await expect(rowOf(page, 'ストレッチ').getByTestId('item-daypart')).toHaveCount(0);

    const detail = await openDetail(page, 'ストレッチ');
    await openMore(detail);
    await expect(detail.getByTestId('detail-daypart-any')).toHaveText('いつでも');
    await expect(detail.getByTestId('detail-daypart-morning')).toHaveText('朝');
    await expect(detail.getByTestId('detail-daypart-noon')).toHaveText('昼');
    await expect(detail.getByTestId('detail-daypart-night')).toHaveText('夜');
    await expectDaypartPressed(detail, 'any');

    await detail.getByTestId('detail-daypart-night').click();
    await expectDaypartPressed(detail, 'night');
    await detail.getByTestId('detail-save').click();

    await expect(page.getByTestId('detail-view')).toHaveCount(0);
    const afterNight = (await saved(page)).items.find((i) => i.id === 'b');
    expect(afterNight?.daypart).toBe('night');
    expect(afterNight?.when).toBe('any');

    await expect(rowOf(page, 'ストレッチ')).toBeVisible();
    await expect(rowOf(page, 'ストレッチ').getByTestId('item-daypart')).toHaveText('夜');
    await expect(rowOf(page, '本を読む').getByTestId('item-daypart')).toHaveCount(0);

    // 編集画面を開き直すと「夜」が選ばれている。「いつでも」に戻して保存するとラベルが消える
    const again = await openDetail(page, 'ストレッチ');
    await openMore(again);
    await expectDaypartPressed(again, 'night');
    await again.getByTestId('detail-daypart-any').click();
    await expectDaypartPressed(again, 'any');
    await again.getByTestId('detail-save').click();

    await expect(page.getByTestId('detail-view')).toHaveCount(0);
    const afterAny = (await saved(page)).items.find((i) => i.id === 'b');
    expect(afterAny).toBeDefined();
    expect(afterAny && 'daypart' in afterAny).toBe(false);
    await expect(rowOf(page, 'ストレッチ')).toBeVisible();
    await expect(rowOf(page, 'ストレッチ').getByTestId('item-daypart')).toHaveCount(0);
  });
});

test.describe('#8 今の時間帯に合わない項目は「ほかの時間帯にやること」に畳む', () => {
  const ITEMS: SeedItem[] = [
    { id: 'a', title: '本を読む', size: 'short', when: 'any', createdAt: '2026-11-01T01:00:00.000Z' },
    { id: 'b', title: 'ストレッチ', size: 'short', when: 'any', daypart: 'night', createdAt: '2026-11-02T01:00:00.000Z' },
  ];

  test('#8 朝の時刻に開くと夜の項目は「ほかの時間帯にやること（1）」の中にあり、押すと開いて「夜」と出る', async ({ page }) => {
    await seedAndReload(page, MONDAY_MORNING, ITEMS, '本を読む');

    const other = page.getByTestId('section-short').getByTestId('othertime-toggle-short');
    await expect(other).toHaveText('ほかの時間帯にやること（1）');
    await expect(other).toHaveAttribute('aria-expanded', 'false');
    await expect(rowOf(page, 'ストレッチ')).toBeHidden();
    await expect(rowOf(page, '本を読む')).toBeVisible();

    await other.click();

    await expect(other).toHaveAttribute('aria-expanded', 'true');
    await expect(rowOf(page, 'ストレッチ')).toBeVisible();
    await expect(rowOf(page, 'ストレッチ').getByTestId('item-daypart')).toHaveText('夜');
  });

  test('#8 夜の時刻に開くと夜の項目はふだんの行に出て、「ほかの時間帯にやること」は出ない', async ({ page }) => {
    await seedAndReload(page, MONDAY_NIGHT, ITEMS, 'ストレッチ');

    await expect(rowOf(page, 'ストレッチ')).toBeVisible();
    await expect(rowOf(page, 'ストレッチ').getByTestId('item-daypart')).toHaveText('夜');
    await expect(rowOf(page, '本を読む')).toBeVisible();
    await expect(page.getByTestId('othertime-toggle-short')).toHaveCount(0);
  });
});

test.describe('#9 平日／休日がずれた項目は「休日にやること」に入る', () => {
  test('#9 平日の朝に「休日・夜」の項目は「休日にやること（1）」に入り、「ほかの時間帯にやること」には出ない', async ({ page }) => {
    await seedAndReload(
      page,
      MONDAY_MORNING,
      [
        { id: 'a', title: '本を読む', size: 'short', when: 'any', createdAt: '2026-11-01T01:00:00.000Z' },
        { id: 'b', title: '洗車する', size: 'short', when: 'holiday', daypart: 'night', createdAt: '2026-11-02T01:00:00.000Z' },
      ],
      '本を読む',
    );

    const later = page.getByTestId('section-short').getByTestId('later-toggle-short');
    await expect(later).toHaveText('休日にやること（1）');
    await expect(page.getByTestId('othertime-toggle-short')).toHaveCount(0);
    await expect(rowOf(page, '洗車する')).toBeHidden();

    await later.click();

    await expect(later).toHaveAttribute('aria-expanded', 'true');
    await expect(rowOf(page, '洗車する')).toBeVisible();
    await expect(rowOf(page, '洗車する').getByTestId('item-when')).toHaveText('休日');
    await expect(rowOf(page, '洗車する').getByTestId('item-daypart')).toHaveText('夜');
    await expect(page.getByTestId('othertime-toggle-short')).toHaveCount(0);
  });
});
