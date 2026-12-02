import { test, expect, type Page } from '@playwright/test';

// 26章 長押し レビューの指摘（2026-12-02）の再現：長押しで編集画面が開いたあと、スワイプの状態が残って項目が勝手に完了になる。
// R1 長押しのあと、指を離さずに横へ動かして離しても、完了にならない
// R2 長押し → 指を離す → 編集画面を閉じる → マウスを横へ動かしても、行がついてこない。そのあとのクリックで完了にならない

async function seed(page: Page) {
  await page.goto('./');
  await page.evaluate(() =>
    localStorage.setItem(
      'yaruzo-list:data',
      JSON.stringify({
        version: 1,
        items: [{ id: 'a', title: '本を読む', tags: [], area: 'private', size: 'short', active: true, createdAt: '2026-11-01T01:00:00.000Z', when: 'any' }],
        logs: [],
        prefs: { tutorialDone: true, checkHintDone: true },
      }),
    ),
  );
  await page.reload();
}
const logCount = async (page: Page) => (JSON.parse((await page.evaluate(() => localStorage.getItem('yaruzo-list:data'))) as string) as { logs: unknown[] }).logs.length;

test('R1 長押しのあと、指を離さずに横へ動かして離しても完了にならない', async ({ page }) => {
  await seed(page);
  const row = page.getByTestId('item-row');
  const box = (await row.boundingBox())!;
  const x = box.x + 40;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await expect(page.getByTestId('detail-view')).toBeVisible();
  await page.mouse.move(x + 180, y, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  expect(await logCount(page)).toBe(0);
  await expect(page.getByTestId('toast')).toHaveCount(0);
  await expect(page.getByTestId('detail-view')).toBeVisible();
});

test('R2 長押し → 離す → 閉じる → マウスを横へ動かしても、行はついてこず、クリックしても完了にならない', async ({ page }) => {
  await seed(page);
  const row = page.getByTestId('item-row');
  const box = (await row.boundingBox())!;
  const x = box.x + 40;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  await expect(page.getByTestId('detail-view')).toBeVisible();
  await page.getByTestId('detail-close').click();
  await expect(page.getByTestId('detail-view')).toHaveCount(0);
  await page.mouse.move(x, y);
  await page.mouse.move(x + 180, y, { steps: 10 });
  expect(await row.evaluate((el) => el.classList.contains('dragging') || el.style.transform !== '')).toBe(false);
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(400);
  expect(await logCount(page)).toBe(0);
});

test('R1（タッチ）長押しのあと、指を離さずに横へ動かして離しても完了にならない（Chromium の CDP でタッチを送る）', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'タッチの送り方が Chromium の CDP だけのため');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  await seed(page);
  const box = (await page.getByTestId('item-row').boundingBox())!;
  const x = box.x + 40;
  const y = box.y + box.height / 2;
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', px: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: px, y }] });
  await touch('touchStart', x);
  await page.waitForTimeout(700);
  await expect(page.getByTestId('detail-view')).toBeVisible();
  for (let i = 1; i <= 10; i++) await touch('touchMove', x + i * 18);
  await touch('touchEnd', x + 180);
  await page.waitForTimeout(400);
  expect(await logCount(page)).toBe(0);
  await expect(page.getByTestId('toast')).toHaveCount(0);
});
