import { test, expect, type Page, type Locator } from '@playwright/test';

// 設計 40-2：時間帯の区切りを1日の始まりと切り離し、設定画面の3つのプルダウンで変える。承認済みテスト項目 #4・#5・#6。
// 初期値は 朝4・昼11・夜17。時刻は page.clock で日本時間に固定する（e2e/daypart.spec.ts と同じやり方）。
// 2026-11-30 は月曜。項目はどれも「いつでも」（平日／休日で畳まれない）。
// 各テストは新しいブラウザコンテキストで、localStorage は空から始まる。

test.use({ timezoneId: 'Asia/Tokyo' });

const STORAGE_KEY = 'yaruzo-list:data';
const MONDAY_1800 = new Date('2026-11-30T18:00:00+09:00');
const MONDAY_0200 = new Date('2026-11-30T02:00:00+09:00');

type SeedItem = { id: string; title: string; daypart?: 'morning' | 'noon' | 'night'; createdAt: string };

async function savedPrefs(page: Page): Promise<Record<string, unknown>> {
  const raw = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
  return (JSON.parse(raw as string) as { prefs: Record<string, unknown> }).prefs;
}

function rowOf(page: Page, title: string): Locator {
  return page.getByTestId('item-row').filter({ hasText: title });
}

async function openSettings(page: Page): Promise<Locator> {
  await page.getByTestId('settings-open').click();
  const settings = page.getByTestId('settings');
  await expect(settings).toBeVisible();
  return settings;
}

/** 項目（ちょっと・いつでも）を入れて読み直す。visibleTitle の行が見えるまで待つ */
async function seedAndReload(page: Page, now: Date, items: SeedItem[], visibleTitle: string): Promise<void> {
  await page.clock.setFixedTime(now);
  await page.goto('./');
  await page.evaluate(
    ({ STORAGE_KEY, items }) => {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          version: 1,
          items: items.map((i) => ({ ...i, tags: [], area: 'private', size: 'short', when: 'any', active: true })),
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

/** select の option 0〜23 のうち、disabledHours に挙げた時刻だけが disabled */
async function expectDisabledHours(select: Locator, disabledHours: number[]): Promise<void> {
  for (let h = 0; h < 24; h++) {
    const option = select.locator(`option[value="${h}"]`);
    if (disabledHours.includes(h)) await expect(option, `${h}時は選べない`).toBeDisabled();
    else await expect(option, `${h}時は選べる`).toBeEnabled();
  }
}

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

test.describe('#4 設定画面の「時間帯の区切り」', () => {
  test('#4 「朝の始まり」「昼の始まり」「夜の始まり」があり、0〜23時の中から初期値 4時・11時・17時が選ばれている', async ({ page }) => {
    await page.goto('./');
    const settings = await openSettings(page);

    await expect(settings.getByRole('heading', { name: '時間帯の区切り' })).toBeVisible();
    await expect(settings.getByText('朝の始まり', { exact: true })).toBeVisible();
    await expect(settings.getByText('昼の始まり', { exact: true })).toBeVisible();
    await expect(settings.getByText('夜の始まり', { exact: true })).toBeVisible();

    const expected = [
      ['settings-daypart-morning', '4'],
      ['settings-daypart-noon', '11'],
      ['settings-daypart-night', '17'],
    ] as const;
    for (const [testId, value] of expected) {
      const select = settings.getByTestId(testId);
      await expect(select).toHaveValue(value);
      await expect(select.locator('option:checked')).toHaveText(`${value}時`);
      await expect(select.locator('option')).toHaveCount(24);
      await expect(select.locator('option').first()).toHaveText('0時');
      await expect(select.locator('option').last()).toHaveText('23時');
    }
  });

  test('#4 順を崩す時刻は選べない（朝：11時以上、昼：4時以下と17時以上、夜：11時以下）', async ({ page }) => {
    await page.goto('./');
    const settings = await openSettings(page);

    await expectDisabledHours(settings.getByTestId('settings-daypart-morning'), range(11, 23));
    await expectDisabledHours(settings.getByTestId('settings-daypart-noon'), [...range(0, 4), ...range(17, 23)]);
    await expectDisabledHours(settings.getByTestId('settings-daypart-night'), range(0, 11));
  });
});

test.describe('#5 夜の始まりを20時にする', () => {
  const ITEMS: SeedItem[] = [
    { id: 'a', title: 'ストレッチ', daypart: 'night', createdAt: '2026-11-01T01:00:00.000Z' },
    { id: 'b', title: '散歩する', daypart: 'noon', createdAt: '2026-11-02T01:00:00.000Z' },
  ];

  test('#5 18時に開いた一覧で、夜の項目が「ほかの時間帯にやること」に入り、昼の項目がふだんの行に出る。読み直しても残る', async ({ page }) => {
    await seedAndReload(page, MONDAY_1800, ITEMS, 'ストレッチ');
    // 前提：初期値（夜17時〜）では18時は夜。夜の項目がふだんの行、昼の項目が畳まれている
    await expect(rowOf(page, '散歩する')).toBeHidden();
    await expect(page.getByTestId('othertime-toggle-short')).toHaveText('ほかの時間帯にやること（1）');

    const settings = await openSettings(page);
    await settings.getByTestId('settings-daypart-night').selectOption('20');

    // 設定画面の背後の一覧が、その場で描き直されている
    await expect(rowOf(page, '散歩する')).toBeVisible();
    await expect(rowOf(page, 'ストレッチ')).toBeHidden();
    await expect(page.getByTestId('othertime-toggle-short')).toHaveText('ほかの時間帯にやること（1）');
    expect((await savedPrefs(page)).daypartStarts).toEqual({ morning: 4, noon: 11, night: 20 });

    await page.getByTestId('settings-close').click();
    await page.reload();

    await expect(rowOf(page, '散歩する')).toBeVisible();
    await expect(rowOf(page, '散歩する').getByTestId('item-daypart')).toHaveText('昼');
    await expect(rowOf(page, 'ストレッチ')).toBeHidden();
    const other = page.getByTestId('section-short').getByTestId('othertime-toggle-short');
    await expect(other).toHaveText('ほかの時間帯にやること（1）');
    await other.click();
    await expect(rowOf(page, 'ストレッチ')).toBeVisible();
    await expect(rowOf(page, 'ストレッチ').getByTestId('item-daypart')).toHaveText('夜');

    const prefs = await savedPrefs(page);
    expect((prefs.daypartStarts as { night: number }).night).toBe(20);
    expect(prefs.daypartStarts).toEqual({ morning: 4, noon: 11, night: 20 });
    expect(prefs.dayStartHour).toBe(4);

    const again = await openSettings(page);
    await expect(again.getByTestId('settings-daypart-morning')).toHaveValue('4');
    await expect(again.getByTestId('settings-daypart-noon')).toHaveValue('11');
    await expect(again.getByTestId('settings-daypart-night')).toHaveValue('20');
    await expect(again.getByTestId('settings-daypart-night').locator('option:checked')).toHaveText('20時');
  });
});

test.describe('#6 1日の始まりと時間帯の区切りは別', () => {
  const ITEMS: SeedItem[] = [
    { id: 'a', title: 'ストレッチ', daypart: 'night', createdAt: '2026-11-01T01:00:00.000Z' },
    { id: 'b', title: '朝ヨガ', daypart: 'morning', createdAt: '2026-11-02T01:00:00.000Z' },
  ];

  test('#6 1日の始まりを0時にしても、2時は夜のまま（夜の項目がふだんの行、朝の項目は「ほかの時間帯にやること」）', async ({ page }) => {
    await seedAndReload(page, MONDAY_0200, ITEMS, 'ストレッチ');
    // 前提：1日の始まりは初期値（4時）で、2時は夜
    await expect(rowOf(page, '朝ヨガ')).toBeHidden();
    await expect(page.getByTestId('othertime-toggle-short')).toHaveText('ほかの時間帯にやること（1）');

    const settings = await openSettings(page);
    await settings.getByTestId('settings-day-start').selectOption('0');
    await expect(settings.getByTestId('settings-day-start')).toHaveValue('0');
    expect((await savedPrefs(page)).dayStartHour).toBe(0);

    await page.getByTestId('settings-close').click();

    await expect(rowOf(page, 'ストレッチ')).toBeVisible();
    await expect(rowOf(page, 'ストレッチ').getByTestId('item-daypart')).toHaveText('夜');
    await expect(rowOf(page, '朝ヨガ')).toBeHidden();
    const other = page.getByTestId('section-short').getByTestId('othertime-toggle-short');
    await expect(other).toHaveText('ほかの時間帯にやること（1）');
    await other.click();
    await expect(rowOf(page, '朝ヨガ')).toBeVisible();
    await expect(rowOf(page, '朝ヨガ').getByTestId('item-daypart')).toHaveText('朝');
  });
});
