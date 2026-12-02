import { test, expect, type Page, type Locator } from '@playwright/test';

// 35章 「今日やった」の件数も出す（案1。2026-12-02 承認）。承認済みテスト項目 #3・#4・#5（E2E）。
// 時刻は page.clock で 2026-12-02(水) 10:00（日本時間）に固定する。1日の始まり・週の始まりは初期値（朝4時・月曜）。

test.use({ timezoneId: 'Asia/Tokyo' });

const STORAGE_KEY = 'yaruzo-list:data';
const NOW = new Date('2026-12-02T10:00:00+09:00'); // 水曜

const rowOf = (page: Page, title: string): Locator => page.getByTestId('item-row').filter({ hasText: title });
const todayCount = (page: Page): Locator => page.locator('.head .sub [data-testid="today-count"]');
const weekCount = (page: Page): Locator => page.locator('.head .sub [data-testid="week-count"]');

/**
 * 項目1件と記録2件を入れて読み直す。
 * 記録：l1 12-01(火) 12:00（今週・今日ではない）／l2 12-02(水) 03:30（区切り4時より前 → 火曜扱い。今週・今日ではない）
 * → 今日やった 0件、今週やった 2件
 */
async function seedAndReload(page: Page): Promise<void> {
  await page.clock.setFixedTime(NOW);
  await page.goto('./');
  // その日初めて開くと帯が出て、今日が記録・保存される（それを待ってから書き換える。e2e/memo.spec.ts と同じ）
  await expect(page.getByTestId('greeting-banner')).toBeVisible();
  await page.evaluate((STORAGE_KEY) => {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY) as string);
    const log = (id: string, doneAt: string) => ({ id, itemId: 'old', titleSnapshot: '前の日記', size: 'short', doneAt, kind: 'once' });
    data.items = [
      { id: 'a', title: '水を飲む', tags: [], area: 'private', size: 'short', active: true, createdAt: '2026-11-01T01:00:00.000Z', when: 'any' },
    ];
    data.logs = [log('l1', '2026-12-01T12:00:00+09:00'), log('l2', '2026-12-02T03:30:00+09:00')];
    data.prefs = { ...data.prefs, area: 'all', sizeFilter: 'all', sort: 'size', dockOpen: true };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  }, STORAGE_KEY);
  await page.reload();
  await dismissBanner(page);
  await expect(rowOf(page, '水を飲む')).toHaveCount(1);
}

/** あいさつの帯が出ていたら押して消す（帯は一覧に重なって出る） */
async function dismissBanner(page: Page): Promise<void> {
  const banner = page.getByTestId('greeting-banner');
  if (await banner.isVisible()) {
    await banner.click();
    await expect(banner).toBeHidden();
  }
}

test.describe('#3 アプリ名の下の「今日やった：◯件」', () => {
  test('#3 はじめは「今日やった：0件」。完了すると 1件（今週も 2→3件）、元に戻すと 0件（今週も 2件）に戻る', async ({ page }) => {
    await seedAndReload(page);
    await expect(todayCount(page)).toHaveText('今日やった：0件');
    await expect(weekCount(page)).toHaveText('今週やった：2件');

    await rowOf(page, '水を飲む').getByText('水を飲む').click();
    await page.getByTestId('complete-sheet').getByTestId('complete-once').click();

    await expect(todayCount(page)).toHaveText('今日やった：1件');
    await expect(weekCount(page)).toHaveText('今週やった：3件');

    await page.getByTestId('toast').getByTestId('toast-undo').click();

    await expect(rowOf(page, '水を飲む')).toHaveCount(1);
    await expect(todayCount(page)).toHaveText('今日やった：0件');
    await expect(weekCount(page)).toHaveText('今週やった：2件');
  });
});

test.describe('#4 やらないことのタブ', () => {
  test('#4 やらないことのタブでは today-count も week-count も隠れ、「すきま時間に見るリスト」が出る', async ({ page }) => {
    await seedAndReload(page);
    // 前提：「すべて」タブでは出ている
    await expect(todayCount(page)).toBeVisible();
    await expect(weekCount(page)).toBeVisible();
    await expect(page.locator('.head').getByText('すきま時間に見るリスト')).toBeHidden();

    await page.getByTestId('tab-avoid').click();

    await expect(page.getByTestId('tab-avoid')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('today-count')).toBeHidden();
    await expect(page.getByTestId('week-count')).toBeHidden();
    await expect(page.locator('.head').getByText('すきま時間に見るリスト')).toBeVisible();
  });
});

test.describe('#5 iPhone 相当の幅での並び', () => {
  test('#5 today-count と week-count が同じ行（top がほぼ同じ）で今日が左、右のアイコン（.head-icons）と重ならない', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'iphone-webkit', 'iPhone 相当の幅（iphone-webkit）だけで確かめる');
    await seedAndReload(page);
    await expect(todayCount(page)).toBeVisible();
    await expect(weekCount(page)).toBeVisible();
    await expect(page.locator('.head .head-icons')).toBeVisible();
    const today = (await todayCount(page).boundingBox())!;
    const week = (await weekCount(page).boundingBox())!;
    const icons = (await page.locator('.head .head-icons').boundingBox())!;

    expect(Math.abs(today.y - week.y)).toBeLessThanOrEqual(2);
    expect(today.x + today.width).toBeLessThanOrEqual(week.x);
    const overlaps = (a: typeof today, b: typeof today) =>
      a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    expect(overlaps(today, icons)).toBe(false);
    expect(overlaps(week, icons)).toBe(false);
  });
});
