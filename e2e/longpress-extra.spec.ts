import { test, expect } from '@playwright/test';

// 26章 長押しの追加ケース（test-writer の提案から）：🔗 の上の長押しでも編集画面が開き、リンクは開かない（決めごと C）。
// 左スワイプ（またやる）も長押しにならない。

async function seed(page: import('@playwright/test').Page) {
  await page.goto('./');
  await page.evaluate(() => {
    // 今日（朝4時区切り）を開いた日に入れておき、あいさつの帯を出さない（帯が後から出て一覧がずれ、押す位置が帯に当たるのを防ぐ）
    const d = new Date(Date.now() - 4 * 3600_000);
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    localStorage.setItem(
      'yaruzo-list:data',
      JSON.stringify({
        version: 1,
        items: [{ id: 'a', title: '記事を読む', tags: [], url: 'https://example.com/article', area: 'private', size: 'short', active: true, createdAt: '2026-11-01T01:00:00.000Z', when: 'any' }],
        logs: [],
        visit: { days: [today] },
        prefs: { tutorialDone: true, checkHintDone: true },
      }),
    );
  });
  await page.reload();
}

test('🔗 の上の長押しで編集画面が開き、リンクは開かない', async ({ page, context }) => {
  await seed(page);
  let popups = 0;
  context.on('page', () => popups++);
  const link = page.getByTestId('item-link');
  await link.hover();
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  await expect(page.getByTestId('detail-view')).toBeVisible();
  await page.waitForTimeout(300);
  expect(popups).toBe(0);
  expect(page.url()).not.toContain('example.com');
});

test('左スワイプ（またやる）は長押しにならず、またやるで記録される', async ({ page }) => {
  await seed(page);
  const row = page.getByTestId('item-row');
  const box = (await row.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width - 20, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 60, y, { steps: 4 });
  await page.mouse.move(box.x + 20, y, { steps: 8 });
  await page.waitForTimeout(600);
  await page.mouse.up();
  await expect(page.getByTestId('detail-view')).toHaveCount(0);
  await expect(page.getByTestId('toast')).toContainText('またやるに残しました');
});
