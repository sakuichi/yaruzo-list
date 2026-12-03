import { test, expect, type Page, type Locator } from '@playwright/test';

// 設計 45：今の時間帯のやることを上に寄せる（決めごと A1・B1）。承認済みテスト項目 #6。
// 時刻は page.clock で日本時間に固定する（e2e/daypart.spec.ts と同じやり方）。2026-11-30 は月曜（平日）。
// 時間帯の区切りは初期値（朝 4–11時・昼 11–17時・夜 17–翌4時）、並び順は時間順（sort='size'）。
// いつでもの項目のほうを新しく登録しておく（今までの並び＝登録の新しい順なら、いつでもの項目がいちばん上に来る）。
// 今日を「開いた日」に入れておき、あいさつの帯を出さない（帯が後から出ると一覧がずれるため。e2e/avoid-motion.spec.ts と同じ）。
// ほかの時間帯の項目は「ほかの時間帯にやること」に畳まれて行が描かれないので、区分の中の item-row は items だけになる。

test.use({ timezoneId: 'Asia/Tokyo' });

const STORAGE_KEY = 'yaruzo-list:data';
const MONDAY_MORNING = new Date('2026-11-30T10:00:00+09:00');
const MONDAY_NIGHT = new Date('2026-11-30T20:00:00+09:00');

type SeedItem = {
  id: string;
  title: string;
  daypart?: 'morning' | 'noon' | 'night';
  createdAt: string;
};

// 登録の古い順：いつでも（古い）→ 朝 → 夜 → いつでも（新しい）
const ITEMS: SeedItem[] = [
  { id: 'any-old', title: '本を読む', createdAt: '2026-11-01T01:00:00.000Z' },
  { id: 'am', title: '朝の散歩', daypart: 'morning', createdAt: '2026-11-02T01:00:00.000Z' },
  { id: 'pm', title: '夜のストレッチ', daypart: 'night', createdAt: '2026-11-03T01:00:00.000Z' },
  { id: 'any-new', title: '水を飲む', createdAt: '2026-11-04T01:00:00.000Z' },
];

function rowOf(page: Page, title: string): Locator {
  return page.getByTestId('item-row').filter({ hasText: title });
}

/** 項目を入れて読み直す。visibleTitle の行が見えるまで待つ */
async function seedAndReload(page: Page, now: Date, items: SeedItem[], visibleTitle: string): Promise<void> {
  await page.clock.setFixedTime(now);
  await page.goto('./');
  const today = new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10); // 日本時間の日付（どれも朝4時より後）
  await page.evaluate(
    ({ key, items, today }) => {
      localStorage.setItem(
        key,
        JSON.stringify({
          version: 1,
          items: items.map((i) => ({ ...i, tags: [], area: 'private', size: 'short', when: 'any', active: true })),
          logs: [],
          visit: { days: [today] },
          prefs: { tutorialDone: true, checkHintDone: true, area: 'all', sizeFilter: 'all', sort: 'size', lastArea: 'private', lastSize: 'short', dockOpen: true },
        }),
      );
    },
    { key: STORAGE_KEY, items, today },
  );
  await page.reload();
  await expect(rowOf(page, visibleTitle)).toBeVisible();
}

/** 5分あったら の区分に出ている行（畳んだ中の行は描かれない）の data-id を上から順に */
async function shortRowIds(page: Page): Promise<(string | null)[]> {
  return page
    .getByTestId('section-short')
    .getByTestId('item-row')
    .evaluateAll((rows) => rows.map((r) => r.getAttribute('data-id')));
}

test.describe('#6 今の時間帯の項目が区分のいちばん上に出る', () => {
  test('#6 朝の時刻に開くと、朝の項目が区分のいちばん上、その下にいつでもの項目が新しい順。夜の項目は「ほかの時間帯にやること（1）」', async ({ page }) => {
    await seedAndReload(page, MONDAY_MORNING, ITEMS, '朝の散歩');

    await expect(page.getByTestId('section-short').getByTestId('item-row')).toHaveCount(3);
    expect(await shortRowIds(page)).toEqual(['am', 'any-new', 'any-old']);
    await expect(page.getByTestId('section-short').getByTestId('item-row').first().getByTestId('item-daypart')).toHaveText('朝');
    await expect(page.getByTestId('othertime-toggle-short')).toHaveText('ほかの時間帯にやること（1）');
    await expect(rowOf(page, '夜のストレッチ')).toBeHidden();
  });

  test('#6 夜の時刻に開くと、夜の項目が区分のいちばん上、その下にいつでもの項目が新しい順。朝の項目は「ほかの時間帯にやること（1）」', async ({ page }) => {
    await seedAndReload(page, MONDAY_NIGHT, ITEMS, '夜のストレッチ');

    await expect(page.getByTestId('section-short').getByTestId('item-row')).toHaveCount(3);
    expect(await shortRowIds(page)).toEqual(['pm', 'any-new', 'any-old']);
    await expect(page.getByTestId('section-short').getByTestId('item-row').first().getByTestId('item-daypart')).toHaveText('夜');
    await expect(page.getByTestId('othertime-toggle-short')).toHaveText('ほかの時間帯にやること（1）');
    await expect(rowOf(page, '朝の散歩')).toBeHidden();
  });
});
