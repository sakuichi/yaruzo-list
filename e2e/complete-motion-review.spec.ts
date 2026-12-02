import { test, expect, type Page } from '@playwright/test';

// 32章 完了の動き レビューの指摘（2026-12-02）の再現。
// R1 保存を待つあいだに一覧が描き直されても（画面に戻ったときなど）、同じ項目をもう一度完了できない（記録は1件だけ）
// R2 保存を待つあいだに画面を離れたら（pagehide）、すぐ保存する（アプリを切り替えて OS に閉じられても失わないように）

test.use({ reducedMotion: 'no-preference' });

async function seed(page: Page) {
  await page.goto('./');
  await page.evaluate(() =>
    localStorage.setItem(
      'yaruzo-list:data',
      JSON.stringify({
        version: 1,
        items: [
          { id: 'a', title: '本を読む', tags: [], area: 'private', size: 'short', active: true, createdAt: '2026-11-01T01:00:00.000Z', when: 'any' },
          { id: 'b', title: '散歩する', tags: [], area: 'private', size: 'short', active: true, createdAt: '2026-11-01T00:00:00.000Z', when: 'any' },
        ],
        logs: [],
        prefs: { tutorialDone: true, checkHintDone: true },
      }),
    ),
  );
  await page.reload();
}
const logCount = async (page: Page) => (JSON.parse((await page.evaluate(() => localStorage.getItem('yaruzo-list:data'))) as string) as { logs: unknown[] }).logs.length;
const row = (page: Page, id: string) => page.locator(`[data-testid="item-row"][data-id="${id}"]`);

test('R1 保存を待つあいだに一覧が描き直されても、同じ項目をもう一度完了できない（記録は1件）', async ({ page }) => {
  await seed(page);
  await row(page, 'a').getByText('本を読む').click();
  await page.getByTestId('complete-sheet').getByTestId('complete-once').click();
  // 画面に戻ったときと同じく描き直させる（行が作り直される）
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  // 作り直された行をもう一度押しても、完了シートは開かない
  if ((await row(page, 'a').count()) > 0) await row(page, 'a').getByText('本を読む').click({ force: true });
  await expect(page.getByTestId('complete-sheet')).toHaveCount(0);
  await expect.poll(() => logCount(page), { timeout: 3000 }).toBe(1);
  await page.waitForTimeout(800);
  expect(await logCount(page)).toBe(1);
});

test('R2 保存を待つあいだに画面を離れたら（pagehide）、すぐ保存する', async ({ page }) => {
  await seed(page);
  await row(page, 'a').getByText('本を読む').click();
  await page.getByTestId('complete-sheet').getByTestId('complete-once').click();
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  // 動きの終わり（約0.55秒）を待たずに保存されている
  expect(await logCount(page)).toBe(1);
  await page.waitForTimeout(900);
  expect(await logCount(page)).toBe(1); // 動きの終わりで二重に保存しない
});
