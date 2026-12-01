import { test, expect } from '@playwright/test';

// シェアの形「両方」レビューの指摘（2026-12-02）：画像を渡せない環境でカードはダウンロードできたが、文章をコピーできなかったときは、
// 「文章はコピーできませんでした」と伝える（黙って抜かない）。

test.use({ timezoneId: 'Asia/Tokyo' });

test('「両方」で画像を渡せず、コピーもできないとき：カードはダウンロードし、「画像をダウンロードしました。文章はコピーできませんでした」', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'canShare', { configurable: true, writable: true, value: () => false });
    Object.defineProperty(Navigator.prototype, 'share', { configurable: true, writable: true, value: async () => undefined });
    Object.defineProperty(Navigator.prototype, 'clipboard', { configurable: true, get: () => undefined });
  });
  await page.clock.setFixedTime(new Date('2026-12-01T10:00:00+09:00'));
  await page.goto('./');
  await page.evaluate(() =>
    localStorage.setItem(
      'yaruzo-list:data',
      JSON.stringify({
        version: 1,
        items: [{ id: 'a', title: '本を読む', tags: [], area: 'private', size: 'short', active: true, createdAt: '2026-11-01T01:00:00.000Z', when: 'any' }],
        logs: [{ id: 'l1', itemId: 'a', titleSnapshot: '本を読む', size: 'short', doneAt: '2026-12-01T00:00:00.000Z', kind: 'repeat' }],
        visit: { days: ['2026-12-01'] },
        prefs: { tutorialDone: true, checkHintDone: true, shareMode: 'both' },
      }),
    ),
  );
  await page.reload();
  await page.getByTestId('history-open').click();
  await page.getByTestId('history-share').click();
  const sheet = page.getByTestId('share-sheet');
  await expect(sheet.getByTestId('share-mode-both')).toHaveAttribute('aria-pressed', 'true');
  await expect(sheet.getByTestId('share-send')).toBeEnabled();
  const download = page.waitForEvent('download');
  await sheet.getByTestId('share-send').click();
  expect((await download).suggestedFilename()).toBe('yaruzo-list-2026-12-01.png');
  await expect(page.getByTestId('toast')).toHaveText('画像をダウンロードしました。文章はコピーできませんでした');
});
