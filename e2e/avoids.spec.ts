import { test, expect, type Page, type Locator } from '@playwright/test';

// 設計案 13：段階4-2 やらないこと（要件 A-1〜A-8）。承認済みテスト項目 #6・#7・#8・#9。
// 時刻は page.clock で日本時間に固定する。2026-11-30 は月曜、2026-12-01 は火曜。
// 1日の始まりは初期値（朝4時）、週の始まりは初期値（月曜）。各テストは新しいブラウザコンテキストで、localStorage は空から始まる。

test.use({ timezoneId: 'Asia/Tokyo' });

const STORAGE_KEY = 'yaruzo-list:data';
const MONDAY = new Date('2026-11-30T10:00:00+09:00');
const TUESDAY = new Date('2026-12-01T10:00:00+09:00');

type SavedAvoid = { id: string; title: string; createdAt: string; graduatedAt?: string; days: string[] };
type SavedData = { items: { id: string; title: string }[]; logs: unknown[]; avoids: SavedAvoid[]; prefs: Record<string, unknown> };

async function saved(page: Page): Promise<SavedData> {
  const raw = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
  return JSON.parse(raw as string) as SavedData;
}

const avoidRow = (page: Page, title: string): Locator => page.getByTestId('avoid-row').filter({ hasText: title });
const itemRow = (page: Page, title: string): Locator => page.getByTestId('item-row').filter({ hasText: title });

type SeedItem = { id: string; title: string };

/** やりたいこと・やらないことを入れて読み直す */
async function seedAndReload(
  page: Page,
  opts: { now: Date; area: 'all' | 'avoid'; items?: SeedItem[]; avoids?: SavedAvoid[] },
): Promise<void> {
  await page.clock.setFixedTime(opts.now);
  await page.goto('./');
  await page.evaluate(
    ({ STORAGE_KEY, area, items, avoids }) => {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          version: 1,
          items: items.map((i) => ({
            ...i,
            tags: [],
            area: 'private',
            size: 'short',
            active: true,
            createdAt: '2026-11-01T01:00:00.000Z',
            when: 'any',
          })),
          logs: [],
          avoids,
          prefs: { area, sizeFilter: 'all', sort: 'size', lastArea: 'private', lastSize: 'short', dockOpen: true },
        }),
      );
    },
    { STORAGE_KEY, area: opts.area, items: opts.items ?? [], avoids: opts.avoids ?? [] },
  );
  await page.reload();
}

/** やらないことのタブで隠すもの（テーマの1行・時間フィルタ・並び順・今日は休み・今週やった・やりたいことの行） */
async function expectWantThingsHidden(page: Page): Promise<void> {
  await expect(page.getByTestId('theme-add')).toBeHidden();
  await expect(page.getByTestId('theme-toggle')).toBeHidden();
  await expect(page.getByTestId('filter-all')).toBeHidden();
  await expect(page.getByTestId('filter-short')).toBeHidden();
  await expect(page.getByTestId('filter-long')).toBeHidden();
  await expect(page.getByTestId('sort-toggle')).toBeHidden();
  await expect(page.getByTestId('off-day-toggle')).toBeHidden();
  await expect(page.getByTestId('week-count')).toBeHidden();
  await expect(page.getByTestId('item-row')).toBeHidden();
}

/** 入力欄はタイトルと「追加」だけ */
async function expectTitleOnlyEntry(page: Page): Promise<void> {
  await expect(page.getByTestId('entry-title')).toBeVisible();
  await expect(page.getByTestId('entry-title')).toHaveAttribute('placeholder', 'やめたいことを書く');
  await expect(page.getByTestId('entry-add')).toBeVisible();
  await expect(page.getByTestId('entry-size-short')).toBeHidden();
  await expect(page.getByTestId('entry-size-long')).toBeHidden();
  await expect(page.getByTestId('entry-more')).toBeHidden();
  await expect(page.getByTestId('entry-bulk')).toBeHidden();
  await expect(page.getByTestId('entry-area-work')).toBeHidden();
  await expect(page.getByTestId('entry-area-private')).toBeHidden();
}

/** 行のタイトルの文字を押してシートを開く */
async function openAvoidSheet(page: Page, title: string): Promise<Locator> {
  await avoidRow(page, title).getByText(title, { exact: true }).click();
  const sheet = page.getByTestId('avoid-sheet');
  await expect(sheet).toBeVisible();
  return sheet;
}

const NIDONE: SavedAvoid = { id: 'v1', title: '二度寝', createdAt: '2026-11-01T01:00:00.000Z', days: [] };
const KANSHOKU: SavedAvoid = { id: 'v2', title: '間食', createdAt: '2026-11-02T01:00:00.000Z', days: [] };

test.describe('#6 やらないことのタブ', () => {
  test('#6 タブは すべて／仕事・学校／プライベート／やらないこと の順。押すと area=avoid が保存され、読み直しても続く', async ({ page }) => {
    await page.clock.setFixedTime(MONDAY);
    await page.goto('./');
    const tabIds = await page.locator('[data-testid^="tab-"]').evaluateAll((els) => els.map((el) => el.getAttribute('data-testid')));
    expect(tabIds).toEqual(['tab-all', 'tab-work', 'tab-private', 'tab-avoid']);
    await expect(page.getByTestId('tab-avoid')).toContainText('やらないこと');
    await expect(page.getByTestId('tab-avoid')).toHaveAttribute('aria-selected', 'false');

    await page.getByTestId('tab-avoid').click();

    await expect(page.getByTestId('tab-avoid')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('tab-all')).toHaveAttribute('aria-selected', 'false');
    await expect(page.getByTestId('avoid-list')).toBeVisible();
    expect((await saved(page)).prefs.area).toBe('avoid');

    await page.reload();
    await expect(page.getByTestId('tab-avoid')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('avoid-list')).toBeVisible();
  });

  test('#6 テーマの1行・時間フィルタ・並び順・今日は休み・今週やった・やりたいことの行は出ない。何も無いときは avoid-empty', async ({ page }) => {
    await seedAndReload(page, { now: MONDAY, area: 'all', items: [{ id: 'a', title: '本を読む' }] });
    // 前提：「すべて」タブでは出ている
    await expect(itemRow(page, '本を読む')).toBeVisible();
    await expect(page.getByTestId('theme-add')).toBeVisible();
    await expect(page.getByTestId('filter-all')).toBeVisible();
    await expect(page.getByTestId('off-day-toggle')).toBeVisible();
    await expect(page.getByTestId('week-count')).toBeVisible();

    await page.getByTestId('tab-avoid').click();

    await expect(page.getByTestId('avoid-list')).toBeVisible();
    await expect(page.getByTestId('avoid-empty')).toBeVisible();
    await expect(page.getByTestId('avoid-row')).toHaveCount(0);
    await expectWantThingsHidden(page);
  });

  test('#6 入力欄はタイトルだけ。追加・Enter で登録すると一覧に出て、「すべて」タブ・振り返りには出ない。items は増えず avoids が増える', async ({ page }) => {
    await seedAndReload(page, { now: MONDAY, area: 'all', items: [{ id: 'a', title: '本を読む' }] });
    await expect(page.getByTestId('week-count')).toHaveText('今週やった：0件');
    await page.getByTestId('tab-avoid').click();
    await expectTitleOnlyEntry(page);

    await page.getByTestId('entry-title').fill('二度寝');
    await page.getByTestId('entry-add').click();

    await expect(avoidRow(page, '二度寝')).toBeVisible();
    await expect(page.getByTestId('avoid-empty')).toBeHidden();
    // 登録した後もこのタブのまま
    await expect(page.getByTestId('tab-avoid')).toHaveAttribute('aria-selected', 'true');
    await expectTitleOnlyEntry(page);

    await page.getByTestId('entry-title').fill('間食');
    await page.getByTestId('entry-title').press('Enter');

    await expect(avoidRow(page, '間食')).toBeVisible();
    await expect(page.getByTestId('avoid-row')).toHaveCount(2);
    await expectWantThingsHidden(page);
    const data = await saved(page);
    expect(data.items.map((i) => i.title)).toEqual(['本を読む']);
    expect(data.avoids.map((a) => a.title)).toEqual(['二度寝', '間食']);
    expect(data.avoids.map((a) => a.days)).toEqual([[], []]);
    expect(data.logs).toEqual([]);

    // 印を付けても、今週やった・振り返りには入らない
    await avoidRow(page, '二度寝').getByTestId('avoid-check').click();
    await expect(avoidRow(page, '二度寝').getByTestId('avoid-check')).toHaveAttribute('aria-pressed', 'true');

    await page.getByTestId('tab-all').click();

    await expect(itemRow(page, '本を読む')).toBeVisible();
    await expect(page.getByTestId('avoid-row')).toHaveCount(0);
    await expect(itemRow(page, '二度寝')).toHaveCount(0);
    await expect(itemRow(page, '間食')).toHaveCount(0);
    await expect(page.getByTestId('item-row')).toHaveCount(1);
    await expect(page.getByTestId('week-count')).toHaveText('今週やった：0件');

    await page.getByTestId('history-open').click();
    const history = page.getByTestId('history');
    await expect(history).toBeVisible();
    await expect(history.getByTestId('history-log')).toHaveCount(0);
    await expect(history.getByTestId('history-week')).toHaveText('今週は 0 件やりました。');
    await expect(history).not.toContainText('二度寝');
    await expect(history).not.toContainText('間食');
    expect((await saved(page)).logs).toEqual([]);
  });
});

test.describe('#7 今日の印と「今週 N日」', () => {
  test('#7 四角を押すと印が付き「今週 1日」、もう一度押すと外れて「今週 0日」。読み直しても残り、翌日は印が外れて「今週 1日」は残る', async ({ page }) => {
    await seedAndReload(page, { now: MONDAY, area: 'avoid', avoids: [NIDONE] });
    const row = avoidRow(page, '二度寝');
    const check = row.getByTestId('avoid-check');
    const week = row.getByTestId('avoid-week');
    await expect(check).toHaveAttribute('aria-pressed', 'false');
    await expect(week).toHaveText('今週 0日');

    await check.click();
    await expect(check).toHaveAttribute('aria-pressed', 'true');
    await expect(week).toHaveText('今週 1日');
    expect((await saved(page)).avoids[0].days).toEqual(['2026-11-30']);

    await check.click();
    await expect(check).toHaveAttribute('aria-pressed', 'false');
    await expect(week).toHaveText('今週 0日');
    expect((await saved(page)).avoids[0].days).toEqual([]);

    await check.click();
    await expect(check).toHaveAttribute('aria-pressed', 'true');

    // 読み直しても残る
    await page.reload();
    await expect(avoidRow(page, '二度寝').getByTestId('avoid-check')).toHaveAttribute('aria-pressed', 'true');
    await expect(avoidRow(page, '二度寝').getByTestId('avoid-week')).toHaveText('今週 1日');

    // 翌日（火曜 10:00。1日の始まりの後）に読み直すと、印は外れて見え、「今週 1日」は残る
    await page.clock.setFixedTime(TUESDAY);
    await page.reload();
    await expect(avoidRow(page, '二度寝').getByTestId('avoid-check')).toHaveAttribute('aria-pressed', 'false');
    await expect(avoidRow(page, '二度寝').getByTestId('avoid-week')).toHaveText('今週 1日');
    expect((await saved(page)).avoids[0].days).toEqual(['2026-11-30']);
  });
});

test.describe('#8 卒業・戻す・編集・削除', () => {
  test('#8 行を押すとシートに「卒業」「編集する」「やめる」。やめるでは何も変わらない', async ({ page }) => {
    await seedAndReload(page, { now: MONDAY, area: 'avoid', avoids: [NIDONE, KANSHOKU] });

    const sheet = await openAvoidSheet(page, '二度寝');
    await expect(sheet.getByTestId('avoid-graduate')).toContainText('卒業');
    await expect(sheet.getByTestId('avoid-edit')).toContainText('編集する');
    await expect(sheet.getByTestId('avoid-sheet-cancel')).toContainText('やめる');

    await sheet.getByTestId('avoid-sheet-cancel').click();

    await expect(page.getByTestId('avoid-sheet')).toBeHidden();
    await expect(page.getByTestId('avoid-row')).toHaveCount(2);
    expect((await saved(page)).avoids).toEqual([NIDONE, KANSHOKU]);
  });

  test('#8 卒業すると一覧から外れて「卒業したこと（1）」に畳まれ、開くと「戻す」で一覧に戻る。開いたかどうかは保存しない', async ({ page }) => {
    await seedAndReload(page, { now: MONDAY, area: 'avoid', avoids: [NIDONE, KANSHOKU] });

    const sheet = await openAvoidSheet(page, '二度寝');
    await sheet.getByTestId('avoid-graduate').click();

    await expect(page.getByTestId('avoid-sheet')).toBeHidden();
    await expect(avoidRow(page, '二度寝')).toHaveCount(0);
    await expect(avoidRow(page, '間食')).toBeVisible();
    const toggle = page.getByTestId('avoid-graduated-toggle');
    await expect(toggle).toContainText('卒業したこと（1）');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByTestId('avoid-graduated-row')).toBeHidden();
    expect((await saved(page)).avoids.find((a) => a.id === 'v1')?.graduatedAt).toBe(MONDAY.toISOString());

    await toggle.click();

    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const graduated = page.getByTestId('avoid-graduated-row').filter({ hasText: '二度寝' });
    await expect(graduated).toBeVisible();
    await expect(graduated.getByTestId('avoid-restore')).toContainText('戻す');

    // 開いたかどうかは保存しない：読み直すと畳んだ状態
    await page.reload();
    await expect(page.getByTestId('avoid-graduated-toggle')).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByTestId('avoid-graduated-toggle')).toContainText('卒業したこと（1）');
    await expect(page.getByTestId('avoid-graduated-row')).toBeHidden();

    await page.getByTestId('avoid-graduated-toggle').click();
    await page.getByTestId('avoid-graduated-row').filter({ hasText: '二度寝' }).getByTestId('avoid-restore').click();

    await expect(avoidRow(page, '二度寝')).toBeVisible();
    await expect(page.getByTestId('avoid-row')).toHaveCount(2);
    await expect(page.getByTestId('avoid-graduated-row')).toHaveCount(0);
    const restored = (await saved(page)).avoids.find((a) => a.id === 'v1');
    expect(restored).toBeDefined();
    expect(restored && 'graduatedAt' in restored).toBe(false);
  });

  test('#8 卒業はトーストの「元に戻す」で卒業前に戻る', async ({ page }) => {
    await seedAndReload(page, { now: MONDAY, area: 'avoid', avoids: [NIDONE, KANSHOKU] });

    const sheet = await openAvoidSheet(page, '二度寝');
    await sheet.getByTestId('avoid-graduate').click();
    await expect(avoidRow(page, '二度寝')).toHaveCount(0);
    const toast = page.getByTestId('toast');
    await expect(toast).toBeVisible();
    await expect(toast.getByTestId('toast-undo')).toHaveText('元に戻す');

    await toast.getByTestId('toast-undo').click();

    await expect(avoidRow(page, '二度寝')).toBeVisible();
    await expect(page.getByTestId('avoid-row')).toHaveCount(2);
    await expect(page.getByTestId('avoid-graduated-row')).toHaveCount(0);
    expect((await saved(page)).avoids).toEqual([NIDONE, KANSHOKU]);
  });

  test('#8 編集する → 名前を変えて保存すると行の文字が変わる', async ({ page }) => {
    await seedAndReload(page, { now: MONDAY, area: 'avoid', avoids: [NIDONE, KANSHOKU] });

    const sheet = await openAvoidSheet(page, '間食');
    await sheet.getByTestId('avoid-edit').click();
    const view = page.getByTestId('avoid-edit-view');
    await expect(view).toBeVisible();
    await expect(view.getByTestId('avoid-edit-title')).toHaveValue('間食');
    await expect(view.getByTestId('avoid-edit-save')).toContainText('保存');
    await expect(view.getByTestId('avoid-edit-delete')).toContainText('この項目を削除');
    await expect(view.getByTestId('avoid-edit-close')).toBeVisible();

    await view.getByTestId('avoid-edit-title').fill('夜のおやつ');
    await view.getByTestId('avoid-edit-save').click();

    await expect(page.getByTestId('avoid-edit-view')).toBeHidden();
    await expect(avoidRow(page, '夜のおやつ')).toBeVisible();
    await expect(page.locator('[data-testid="avoid-row"][data-id="v2"]')).toContainText('夜のおやつ');
    await expect(avoidRow(page, '間食')).toHaveCount(0);
    expect((await saved(page)).avoids.find((a) => a.id === 'v2')?.title).toBe('夜のおやつ');
  });

  test('#8 編集する → この項目を削除 で行が消え、トーストの「元に戻す」で戻る', async ({ page }) => {
    await seedAndReload(page, { now: MONDAY, area: 'avoid', avoids: [NIDONE, KANSHOKU] });

    const sheet = await openAvoidSheet(page, '二度寝');
    await sheet.getByTestId('avoid-edit').click();
    await page.getByTestId('avoid-edit-view').getByTestId('avoid-edit-delete').click();

    await expect(page.getByTestId('avoid-edit-view')).toBeHidden();
    await expect(avoidRow(page, '二度寝')).toHaveCount(0);
    await expect(page.getByTestId('avoid-row')).toHaveCount(1);
    expect((await saved(page)).avoids).toEqual([KANSHOKU]);
    const toast = page.getByTestId('toast');
    await expect(toast.getByTestId('toast-undo')).toHaveText('元に戻す');

    await toast.getByTestId('toast-undo').click();

    await expect(avoidRow(page, '二度寝')).toBeVisible();
    await expect(page.getByTestId('avoid-row')).toHaveCount(2);
    expect((await saved(page)).avoids).toEqual([NIDONE, KANSHOKU]);
  });
});

test.describe('#9 やらないことの文字は HTML として解釈しない', () => {
  const EVIL = '<img src=x onerror=alert(1)>';

  test('#9 入力欄から登録した文字は、そのままの文字で行に出て、img 要素もダイアログもできない', async ({ page }) => {
    let dialogs = 0;
    page.on('dialog', async (d) => {
      dialogs++;
      await d.dismiss();
    });
    await seedAndReload(page, { now: MONDAY, area: 'avoid' });

    await page.getByTestId('entry-title').fill(EVIL);
    await page.getByTestId('entry-add').click();

    const row = page.getByTestId('avoid-row');
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(EVIL);
    expect(await row.evaluate((el) => el.textContent)).toContain(EVIL);
    await expect(page.getByTestId('avoid-list').locator('img')).toHaveCount(0);
    await expect(page.locator('img[src="x"]')).toHaveCount(0);
    expect((await saved(page)).avoids.map((a) => a.title)).toEqual([EVIL]);
    expect(dialogs).toBe(0);
  });

  test('#9 保存データにある文字も、読み直したときに HTML として解釈されない', async ({ page }) => {
    let dialogs = 0;
    page.on('dialog', async (d) => {
      dialogs++;
      await d.dismiss();
    });
    await seedAndReload(page, { now: MONDAY, area: 'avoid', avoids: [{ ...NIDONE, title: EVIL }] });

    const row = page.getByTestId('avoid-row');
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(EVIL);
    expect(await row.evaluate((el) => el.textContent)).toContain(EVIL);
    await expect(page.locator('img[src="x"]')).toHaveCount(0);
    expect(dialogs).toBe(0);
  });
});
