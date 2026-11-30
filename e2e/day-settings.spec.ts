import { test, expect, type Page, type Locator } from '@playwright/test';

// 設計案 10 ②：1日の始まり・週の始まりを設定で変える（要件 N-9）。承認済みテスト項目 #8。
// 時刻は page.clock で 2026-11-30(月) 10:00（日本時間）に固定する。
// 各テストは新しいブラウザコンテキストで、localStorage は空から始まる。

test.use({ timezoneId: 'Asia/Tokyo' });

const STORAGE_KEY = 'yaruzo-list:data';
const NOW = new Date('2026-11-30T10:00:00+09:00');

async function openSettings(page: Page): Promise<Locator> {
  await page.getByTestId('settings-open').click();
  const settings = page.getByTestId('settings');
  await expect(settings).toBeVisible();
  return settings;
}

async function savedPrefs(page: Page): Promise<Record<string, unknown>> {
  const raw = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
  return (JSON.parse(raw as string) as { prefs: Record<string, unknown> }).prefs;
}

function rowOf(page: Page, title: string): Locator {
  return page.getByTestId('item-row').filter({ hasText: title });
}

/**
 * 「またやる」で完了した項目3件を入れて読み直す（時刻は日本時間）。
 * 日記を書く：11-30 05:00 にやった（区切り0時・4時なら今日、6時なら昨日）
 * 英単語：11-28 05:00 にやった（区切り0時・4時なら2日前、6時なら3日前）
 * 体操：11-30 02:00 にやった（区切り0時なら今日、4時・6時なら昨日）
 */
async function seedAndReload(page: Page): Promise<void> {
  await page.clock.setFixedTime(NOW);
  await page.goto('./');
  await page.evaluate((STORAGE_KEY) => {
    const item = (id: string, title: string, lastDoneAt: string) => ({
      id,
      title,
      tags: [],
      area: 'private',
      size: 'short',
      active: true,
      createdAt: '2026-11-01T01:00:00.000Z',
      lastDoneAt,
      lastCompleteKind: 'repeat',
      when: 'any',
    });
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 1,
        items: [item('a', '日記を書く', '2026-11-29T20:00:00.000Z'), item('b', '英単語', '2026-11-27T20:00:00.000Z'), item('c', '体操', '2026-11-29T17:00:00.000Z')],
        logs: [],
        prefs: { area: 'all', sizeFilter: 'all', sort: 'size', lastArea: 'private', lastSize: 'short', dockOpen: true },
      }),
    );
  }, STORAGE_KEY);
  await page.reload();
  await expect(page.getByTestId('item-row')).toHaveCount(3);
}

test('#8 1日の始まりを4時→6時に変えると、一覧の「最終 ◯日前」がその場で変わり、読み直しても残る', async ({ page }) => {
  await seedAndReload(page);
  await expect(rowOf(page, '日記を書く')).toContainText('最終 今日');
  await expect(rowOf(page, '英単語')).toContainText('最終 2日前');
  await expect(rowOf(page, '体操')).toContainText('最終 昨日');

  const settings = await openSettings(page);
  const select = settings.getByTestId('settings-day-start');
  await expect(select).toHaveValue('4');
  await expect(select.locator('option')).toHaveCount(13);
  await expect(select.locator('option:checked')).toHaveText('4時');

  await select.selectOption('6');

  // 設定画面の背後の一覧が、その場で描き直されている
  await expect(rowOf(page, '日記を書く')).toContainText('最終 昨日');
  await expect(rowOf(page, '英単語')).toContainText('最終 3日前');
  expect((await savedPrefs(page)).dayStartHour).toBe(6);

  await page.getByTestId('settings-close').click();
  await expect(rowOf(page, '日記を書く')).toContainText('最終 昨日');
  await expect(rowOf(page, '英単語')).toContainText('最終 3日前');

  await page.reload();

  await expect(rowOf(page, '日記を書く')).toContainText('最終 昨日');
  await expect(rowOf(page, '英単語')).toContainText('最終 3日前');
  const again = await openSettings(page);
  await expect(again.getByTestId('settings-day-start')).toHaveValue('6');
  await expect(again.getByTestId('settings-day-start').locator('option:checked')).toHaveText('6時');
});

test('#8 1日の始まりを0時にすると、暦どおりの日付で「最終 ◯日前」が出る', async ({ page }) => {
  await seedAndReload(page);
  await expect(rowOf(page, '体操')).toContainText('最終 昨日'); // 前提：4時区切りでは前の日
  const settings = await openSettings(page);

  await settings.getByTestId('settings-day-start').selectOption('0');

  await expect(rowOf(page, '日記を書く')).toContainText('最終 今日');
  await expect(rowOf(page, '英単語')).toContainText('最終 2日前');
  await expect(rowOf(page, '体操')).toContainText('最終 今日');
  expect((await savedPrefs(page)).dayStartHour).toBe(0);
  await expect(settings.getByTestId('settings-day-start').locator('option:checked')).toHaveText('0時');
});

test('#8 週の始まりは初期が月曜。日曜を押すと日曜が選ばれて保存され、読み直しても残る', async ({ page }) => {
  await page.goto('./');
  const settings = await openSettings(page);
  const mon = settings.getByTestId('settings-week-mon');
  const sun = settings.getByTestId('settings-week-sun');
  await expect(mon).toHaveAttribute('role', 'radio');
  await expect(sun).toHaveAttribute('role', 'radio');
  await expect(mon).toHaveAttribute('aria-checked', 'true');
  await expect(sun).toHaveAttribute('aria-checked', 'false');

  await sun.click();

  await expect(sun).toHaveAttribute('aria-checked', 'true');
  await expect(mon).toHaveAttribute('aria-checked', 'false');
  expect((await savedPrefs(page)).weekStart).toBe(0);

  await page.reload();

  const again = await openSettings(page);
  await expect(again.getByTestId('settings-week-sun')).toHaveAttribute('aria-checked', 'true');
  await expect(again.getByTestId('settings-week-mon')).toHaveAttribute('aria-checked', 'false');
});
