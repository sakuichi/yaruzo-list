import { test, expect, type Page } from '@playwright/test';

// 段階8-2a レビューの指摘（2026-12-01）の再現。
// R1 写真を渡せる端末で共有メニューが失敗した（AbortError 以外）ときは、「写真は送れないため」ではなく「共有メニューを開けなかったため」と伝える
// R2 写真を渡せない環境（文章だけコピー）でも、仕事の行に✓を付けて送れば shareWorkOn は true になる
// R3 本体を読み込めなかった写真は、✓を外して押せなくし、黙って抜かない（送るのは文章だけ）
// R4 「写真アプリに保存」を続けて押しても、共有メニューは1回だけ（2回目がダウンロードに落ちない）

test.use({ timezoneId: 'Asia/Tokyo' });

const STORAGE_KEY = 'yaruzo-list:data';

type Mode = { share: 'ok' | 'notallowed' | 'hang'; files: boolean };
async function stub(page: Page, mode: Mode): Promise<void> {
  await page.addInitScript((mode: Mode) => {
    const w = window as unknown as { __shared: unknown[]; __copied: string[] };
    w.__shared = [];
    w.__copied = [];
    Object.defineProperty(Navigator.prototype, 'canShare', {
      configurable: true,
      writable: true,
      value: (data?: ShareData) => (data?.files && data.files.length > 0 ? mode.files : true),
    });
    Object.defineProperty(Navigator.prototype, 'share', {
      configurable: true,
      writable: true,
      value: (data: ShareData) => {
        w.__shared.push({ keys: Object.keys(data).sort(), files: data.files ? data.files.length : 0 });
        if (mode.share === 'notallowed') return Promise.reject(new DOMException('no activation', 'NotAllowedError'));
        if (mode.share === 'hang') return new Promise(() => {});
        return Promise.resolve();
      },
    });
    Object.defineProperty(Navigator.prototype, 'clipboard', {
      configurable: true,
      get: () => ({ writeText: async (text: string) => void w.__copied.push(text) }),
    });
  }, mode);
}

async function seed(page: Page, area: 'work' | 'private' = 'private'): Promise<void> {
  await page.clock.setFixedTime(new Date('2026-12-01T10:00:00+09:00'));
  await page.goto('./');
  await page.evaluate(
    ({ key, area }) =>
      localStorage.setItem(
        key,
        JSON.stringify({
          version: 1,
          items: [{ id: 'a', title: '資料を作る', tags: [], area, size: 'short', active: true, createdAt: '2026-11-01T01:00:00.000Z', when: 'any' }],
          logs: [{ id: 'l1', itemId: 'a', titleSnapshot: '資料を作る', size: 'short', doneAt: '2026-12-01T00:00:00.000Z', kind: 'repeat' }],
          visit: { days: ['2026-12-01'] },
          prefs: { tutorialDone: true, checkHintDone: true },
        }),
      ),
    { key: STORAGE_KEY, area },
  );
  await page.reload();
}

async function attach(page: Page): Promise<string> {
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 400;
    c.height = 300;
    const x = c.getContext('2d') as CanvasRenderingContext2D;
    x.fillStyle = '#1F7A8C';
    x.fillRect(0, 0, 400, 300);
    return c.toDataURL('image/jpeg', 0.9).split(',')[1];
  });
  await page.getByTestId('history-open').click();
  await page.locator('[data-testid="history-log"][data-id="l1"]').click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByTestId('log-sheet').getByTestId('log-photo').click();
  await (await chooser).setFiles({ name: 'p.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(b64, 'base64') });
  await expect(page.locator('[data-testid="history-photo"][data-id="l1"]')).toHaveCount(1);
  const saved = JSON.parse((await page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY)) as string) as { logs: { photoId?: string }[] };
  return saved.logs[0].photoId as string;
}

const shared = (page: Page) => page.evaluate(() => (window as unknown as { __shared: { keys: string[]; files: number }[] }).__shared);
const copied = (page: Page) => page.evaluate(() => (window as unknown as { __copied: string[] }).__copied);
const prefs = async (page: Page) => (JSON.parse((await page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY)) as string) as { prefs: Record<string, unknown> }).prefs;

test('R1 写真を渡せる端末で共有メニューが NotAllowedError で失敗したら、文章をコピーして「共有メニューを開けなかったため…」と伝える', async ({ page }) => {
  await stub(page, { share: 'notallowed', files: true });
  await seed(page);
  await attach(page);
  await page.getByTestId('history-share').click();
  await expect(page.getByTestId('share-photo-check')).toBeChecked();
  await page.getByTestId('share-send').click();
  await expect(page.getByTestId('toast')).toHaveText('共有メニューを開けなかったため、文章だけをコピーしました');
  expect(await shared(page)).toEqual([{ keys: ['files', 'text'], files: 1 }]);
  expect((await copied(page))[0]).toContain('今日やったこと（2026/12/1）');
  await expect(page.getByTestId('share-sheet')).toHaveCount(0);
});

test('R2 写真を渡せない環境で文章だけコピーしても、仕事の行に✓を付けて送れば shareWorkOn は true になる', async ({ page }) => {
  await stub(page, { share: 'ok', files: false });
  await seed(page, 'work');
  await attach(page);
  await page.getByTestId('history-share').click();
  await page.getByTestId('share-check').check();
  await expect(page.getByTestId('share-photo-check')).toBeChecked();
  await page.getByTestId('share-send').click();
  await expect(page.getByTestId('toast')).toHaveText('写真は送れないため、文章だけをコピーしました');
  expect((await prefs(page)).shareWorkOn).toBe(true);
});

test('R3 本体を読み込めなかった写真は✓が外れて押せず、送るのは文章だけ', async ({ page }) => {
  await stub(page, { share: 'ok', files: true });
  await seed(page);
  const photoId = await attach(page);
  // 写真の本体が無くなった（ほかのタブの片づけなど）
  await page.evaluate(
    (id) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('yaruzo-list');
        req.onsuccess = () => {
          const tx = req.result.transaction('photos', 'readwrite');
          tx.objectStore('photos').delete(id);
          tx.oncomplete = () => {
            req.result.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    photoId,
  );
  await page.getByTestId('history-share').click();
  const box = page.getByTestId('share-photo-check');
  await expect(box).toBeDisabled();
  await expect(box).not.toBeChecked();
  await page.getByTestId('share-send').click();
  await expect(page.getByTestId('toast')).toHaveText('シェアしました');
  expect(await shared(page)).toEqual([{ keys: ['text'], files: 0 }]);
});

test('R4 「写真アプリに保存」を続けて押しても、共有メニューは1回だけで、ダウンロードは起きない', async ({ page }) => {
  await stub(page, { share: 'hang', files: true });
  await seed(page);
  await attach(page);
  await page.locator('[data-testid="history-photo"][data-id="l1"]').click();
  let downloads = 0;
  page.on('download', () => downloads++);
  const save = page.getByTestId('photo-save');
  await save.evaluate((el: HTMLElement) => {
    el.click();
    el.click();
  });
  await page.waitForTimeout(500);
  expect(await shared(page)).toEqual([{ keys: ['files'], files: 1 }]);
  expect(downloads).toBe(0);
});
