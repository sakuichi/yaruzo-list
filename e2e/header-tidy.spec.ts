import { test, expect, type Page, type Locator } from '@playwright/test';

// 28章 一覧の上部の整理（案A の修正版）。並べ方だけを確かめる（機能は既存のテストで確かめている）。

test.use({ viewport: { width: 375, height: 760 } });

async function seed(page: Page, prefs: object = {}) {
  await page.clock.setFixedTime(new Date('2026-12-02T10:00:00+09:00')); // 水曜
  await page.goto('./');
  await page.evaluate(
    (prefs) =>
      localStorage.setItem(
        'yaruzo-list:data',
        JSON.stringify({
          version: 1,
          items: [{ id: 'a', title: '本を読む', tags: ['暮らし'], area: 'private', size: 'short', active: true, createdAt: '2026-11-01T01:00:00.000Z', when: 'any' }],
          logs: [],
          prefs: { tutorialDone: true, checkHintDone: true, favoriteTags: ['暮らし'], ...prefs },
        }),
      ),
    prefs,
  );
  await page.reload();
}
const box = async (l: Locator) => (await l.boundingBox())!;
const sameRow = async (a: Locator, b: Locator) => {
  const [x, y] = [await box(a), await box(b)];
  return Math.abs(x.y + x.height / 2 - (y.y + y.height / 2)) < 8;
};

test('#1 今週やった はアプリ名の下にあり、やらないことのタブでは隠れて「すきま時間に見るリスト」が出る', async ({ page }) => {
  await seed(page);
  const week = page.locator('.head [data-testid="week-count"]');
  await expect(week).toBeVisible();
  await expect(week).toHaveText('今週やった：0件');
  await expect(page.locator('.head').getByText('すきま時間に見るリスト')).toBeHidden();
  await page.locator('[data-area="avoid"]').first().click();
  await expect(page.getByTestId('week-count')).toBeHidden();
  await expect(page.locator('.head').getByText('すきま時間に見るリスト')).toBeVisible();
});

test('#2 1行目：すべて・5分・時間あり → おまかせ → 並び順 の順に同じ行。並び順は文字なしで、読み上げ用の名前が切り替わる', async ({ page }) => {
  await seed(page);
  const [all, long, omakase, sort] = ['filter-all', 'filter-long', 'list-omakase', 'sort-toggle'].map((t) => page.getByTestId(t));
  for (const l of [long, omakase, sort]) expect(await sameRow(all, l)).toBe(true);
  expect((await box(long)).x).toBeLessThan((await box(omakase)).x);
  expect((await box(omakase)).x).toBeLessThan((await box(sort)).x);
  await expect(omakase).toHaveText('おまかせ');
  expect(((await sort.textContent()) ?? '').trim()).toBe('');
  await expect(sort).toHaveAttribute('aria-label', /時間順/);
  await sort.click();
  await expect(page.getByTestId('sort-toggle')).toHaveAttribute('aria-label', /登録順/);
});

test('#3 2行目：今日は休み → ★タグ の順に同じ行', async ({ page }) => {
  await seed(page);
  const off = page.getByTestId('off-day-toggle');
  const fav = page.getByTestId('fav-tag');
  expect(await sameRow(off, fav)).toBe(true);
  expect((await box(off)).x).toBeLessThan((await box(fav)).x);
  expect((await box(off)).y).toBeGreaterThan((await box(page.getByTestId('filter-all'))).y + 10);
});

test('#4 幅 375px でも1行目がはみ出さない', async ({ page }) => {
  await seed(page);
  const over = await page.locator('.filters').evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(over).toBeLessThanOrEqual(0);
});
