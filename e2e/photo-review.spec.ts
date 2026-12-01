import { test, expect, type Page } from '@playwright/test';

// 段階8-1 レビューの指摘（2026-12-01）の再現。
// ① 保存データが読めなかったときは、起動時の片づけで写真を消さない（記録は退避キーに残っているため）
// ② サムネイルを素早く2回押しても、写真の大きい表示は1つだけ
// ③ 写真のIDを保存できなかったときは、「写真を付けました」で上書きせず、保存できなかったことを伝える

test.use({ timezoneId: 'Asia/Tokyo' });

const STORAGE_KEY = 'yaruzo-list:data';

async function seed(page: Page): Promise<void> {
  await page.clock.setFixedTime(new Date('2026-12-01T10:00:00+09:00'));
  await page.goto('./');
  await page.evaluate((key) => {
    localStorage.setItem(
      key,
      JSON.stringify({
        version: 1,
        items: [{ id: 'a', title: '本を読む', tags: [], area: 'private', size: 'short', active: true, createdAt: '2026-11-01T01:00:00.000Z', when: 'any' }],
        logs: [{ id: 'l1', itemId: 'a', titleSnapshot: '本を読む', size: 'short', doneAt: '2026-12-01T00:00:00.000Z', kind: 'repeat' }],
        visit: { days: ['2026-12-01'] },
        prefs: { tutorialDone: true, checkHintDone: true },
      }),
    );
  }, STORAGE_KEY);
  await page.reload();
}

async function jpeg(page: Page): Promise<Buffer> {
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 400;
    c.height = 300;
    const x = c.getContext('2d') as CanvasRenderingContext2D;
    x.fillStyle = '#1F7A8C';
    x.fillRect(0, 0, 400, 300);
    return c.toDataURL('image/jpeg', 0.9).split(',')[1];
  });
  return Buffer.from(b64, 'base64');
}

async function attach(page: Page): Promise<void> {
  await page.getByTestId('history-open').click();
  await page.locator('[data-testid="history-log"][data-id="l1"]').click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByTestId('log-sheet').getByTestId('log-photo').click();
  await (await chooser).setFiles({ name: 'p.jpg', mimeType: 'image/jpeg', buffer: await jpeg(page) });
}

const photoCount = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const req = indexedDB.open('yaruzo-list');
        req.onupgradeneeded = () => req.transaction?.abort();
        req.onerror = () => resolve(0);
        req.onsuccess = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('photos')) return resolve(0);
          const r = db.transaction('photos', 'readonly').objectStore('photos').count();
          r.onsuccess = () => {
            db.close();
            resolve(r.result);
          };
        };
      }),
  );

test('① 保存データが壊れて読めなかったときは、開き直しても写真を消さない', async ({ page }) => {
  await seed(page);
  await attach(page);
  await expect(page.locator('[data-testid="history-photo"][data-id="l1"]')).toHaveCount(1);
  await expect.poll(() => photoCount(page)).toBe(1);

  // 保存データが壊れた（記録は退避キーに移る）
  await page.evaluate((key) => localStorage.setItem(key, localStorage.getItem(key)!.slice(0, -5)), STORAGE_KEY);
  await page.reload();
  await page.waitForTimeout(500);
  expect(await photoCount(page)).toBe(1);
  // もう一度開いても（退避キーが残っているあいだは）消さない
  await page.reload();
  await page.waitForTimeout(500);
  expect(await photoCount(page)).toBe(1);
});

test('② サムネイルを素早く2回押しても、写真の大きい表示は1つだけ。閉じると振り返りを操作できる', async ({ page }) => {
  await seed(page);
  await attach(page);
  const thumb = page.locator('[data-testid="history-photo"][data-id="l1"]');
  await expect(thumb).toHaveCount(1);
  await thumb.evaluate((el: HTMLElement) => {
    el.click();
    el.click();
  });
  await expect(page.getByTestId('photo-viewer')).toHaveCount(1);
  await page.waitForTimeout(300);
  await expect(page.getByTestId('photo-viewer')).toHaveCount(1);
  await page.getByTestId('photo-close').click();
  await expect(page.getByTestId('photo-viewer')).toHaveCount(0);
  expect(await page.getByTestId('history').evaluate((el: HTMLElement) => el.inert)).toBe(false);
});

test('③ 写真のIDを保存できなかったときは「保存できませんでした」を出す（「写真を付けました」で上書きしない）', async ({ page }) => {
  await seed(page);
  // 端末の空き容量が無くなった：このアプリのデータの保存だけ失敗する
  await page.evaluate((key) => {
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k: string, v: string) {
      if (k === key) throw new DOMException('full', 'QuotaExceededError');
      return orig.call(this, k, v);
    };
  }, STORAGE_KEY);
  await attach(page);
  await expect(page.getByTestId('toast')).toContainText('保存できませんでした');
  await page.waitForTimeout(500);
  await expect(page.getByTestId('toast')).toContainText('保存できませんでした');
});
