import { test, expect, type Page } from '@playwright/test';

// バックアップ レビューの指摘（2026-12-02）の再現。
// R1 戻すときに保存データを書けなかったら、写真も置き換えず「戻せませんでした」と出す（半端な状態にしない）
// R2 読めなかったデータの退避キーが残っているあいだは、写真入りのファイルで戻しても今の写真を消さない（足すだけ）
// R3 「写真も含める」で写真を読み出せなかったら、写真なしで黙って書き出さず、そう伝える
// R4 読めなかったデータを退避できなかったときは、戻すとそれも上書きされることを確認シートで伝える

test.use({ timezoneId: 'Asia/Tokyo' });

const KEY = 'yaruzo-list:data';
const item = (id: string, title: string) => ({ id, title, tags: [], area: 'private', size: 'short', active: true, createdAt: '2026-11-01T01:00:00.000Z', when: 'any' });
const CURRENT = { version: 1, items: [item('a', '本を読む')], logs: [{ id: 'l1', itemId: 'a', titleSnapshot: '本を読む', size: 'short', doneAt: '2026-12-01T23:00:00.000Z', kind: 'repeat' }], visit: { days: ['2026-12-02'] }, prefs: { tutorialDone: true, checkHintDone: true } };

async function seed(page: Page, raw: string): Promise<void> {
  await page.clock.setFixedTime(new Date('2026-12-02T10:00:00+09:00'));
  await page.goto('./');
  await page.evaluate(({ k, raw }) => localStorage.setItem(k, raw), { k: KEY, raw });
  await page.reload();
}

const jpegB64 = (page: Page) =>
  page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 200;
    c.height = 150;
    const x = c.getContext('2d') as CanvasRenderingContext2D;
    x.fillStyle = '#1F7A8C';
    x.fillRect(0, 0, 200, 150);
    return c.toDataURL('image/jpeg', 0.9).split(',')[1];
  });

/** 今の記録 l1 に写真を付ける（振り返りの記録のシートから） */
async function attachPhoto(page: Page): Promise<void> {
  const b64 = await jpegB64(page);
  await page.getByTestId('history-open').click();
  await page.locator('[data-testid="history-log"][data-id="l1"]').click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByTestId('log-sheet').getByTestId('log-photo').click();
  await (await chooser).setFiles({ name: 'p.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(b64, 'base64') });
  await expect(page.locator('[data-testid="history-photo"][data-id="l1"]')).toHaveCount(1);
  await page.getByTestId('history-close').click();
}

const photoIds = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string[]>((resolve) => {
        const req = indexedDB.open('yaruzo-list');
        req.onupgradeneeded = () => req.transaction?.abort();
        req.onerror = () => resolve([]);
        req.onsuccess = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('photos')) return resolve([]);
          const r = db.transaction('photos', 'readonly').objectStore('photos').getAllKeys();
          r.onsuccess = () => {
            db.close();
            resolve((r.result as IDBValidKey[]).map(String).sort());
          };
        };
      }),
  );

async function backupFile(page: Page) {
  const b64 = await jpegB64(page);
  const data = {
    version: 1,
    items: [item('x', '海へ行く')],
    logs: [{ id: 'lx', itemId: 'x', titleSnapshot: '海へ行く', size: 'short', doneAt: '2026-11-28T00:00:00.000Z', kind: 'repeat', photoId: 'bp1' }],
    visit: { days: ['2026-11-28'] },
    prefs: { tutorialDone: true, checkHintDone: true },
  };
  const json = { app: 'yaruzo-list', format: 1, exportedAt: '2026-11-28T01:30:00.000Z', data, photos: [{ id: 'bp1', createdAt: '2026-11-28T00:00:00.000Z', type: 'image/jpeg', full: b64, thumb: b64 }] };
  return { name: 'yaruzo-list-backup-2026-11-28.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(json), 'utf8') };
}

async function chooseBackup(page: Page): Promise<void> {
  await page.getByTestId('settings-open').click();
  const file = await backupFile(page);
  const chooser = page.waitForEvent('filechooser');
  await page.getByTestId('settings-backup-import').click();
  await (await chooser).setFiles(file);
  await expect(page.getByTestId('backup-confirm')).toBeVisible();
}

test('R1 戻すときに保存データを書けなかったら、写真も置き換えず「戻せませんでした」。保存データも写真も今のまま', async ({ page }) => {
  await seed(page, JSON.stringify(CURRENT));
  await attachPhoto(page);
  const before = await photoIds(page);
  expect(before).toHaveLength(1);
  const raw = await page.evaluate((k) => localStorage.getItem(k), KEY);
  await chooseBackup(page);
  // 端末の空き容量が無くなった：このアプリの保存データの書き込みだけ失敗する
  await page.evaluate((k) => {
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, v: string) {
      if (key === k) throw new DOMException('full', 'QuotaExceededError');
      return orig.call(this, key, v);
    };
  }, KEY);
  await page.getByTestId('backup-restore').click();
  await expect(page.getByTestId('toast')).toHaveText('保存できなかったため、戻せませんでした。今のデータのままです');
  expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBe(raw);
  expect(await photoIds(page)).toEqual(before);
});

test('R2 読めなかったデータの退避キーが残っているあいだは、写真入りのファイルで戻しても今の写真を消さない', async ({ page }) => {
  await seed(page, JSON.stringify(CURRENT));
  await attachPhoto(page);
  const before = await photoIds(page);
  await page.evaluate(() => localStorage.setItem('yaruzo-list:data-broken-1764500000000', '{"version":1,"logs":[{"photoId":"old"'));
  await chooseBackup(page);
  await page.getByTestId('backup-restore').click();
  await expect(page.getByTestId('toast')).toHaveText('バックアップから戻しました');
  expect(await photoIds(page)).toEqual([...before, 'bp1'].sort());
});

test('R3 「写真も含める」で写真を読み出せなかったら、書き出さずにそう伝える', async ({ page }) => {
  await seed(page, JSON.stringify(CURRENT));
  await attachPhoto(page);
  await page.evaluate(() => {
    IDBObjectStore.prototype.getAll = function () {
      throw new DOMException('broken', 'UnknownError');
    };
  });
  await page.getByTestId('settings-open').click();
  await expect(page.getByTestId('settings-backup-photos')).toBeChecked();
  await page.getByTestId('settings-backup-export').click();
  await expect(page.getByTestId('toast')).toHaveText('写真を読み出せなかったため、バックアップを作れませんでした。「写真も含める」を外すと、写真なしで書き出せます');
  await expect(page.getByTestId('backup-ready')).toHaveCount(0);
});

test('R4 読めなかったデータを退避できなかったときは、確認シートで「それも上書きされる」と伝える', async ({ page }) => {
  await page.addInitScript(() => {
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, v: string) {
      if (key.startsWith('yaruzo-list:data-broken-')) throw new DOMException('full', 'QuotaExceededError');
      return orig.call(this, key, v);
    };
  });
  await seed(page, '{"version":1,"items":[{"broken"');
  // 読めなかったので初めての状態で始まり、チュートリアルが出る。3段ともスキップして閉じる
  for (let i = 0; i < 3 && (await page.getByTestId('tutorial-skip').count()) > 0; i++) await page.getByTestId('tutorial-skip').click();
  await expect(page.getByTestId('tutorial')).toHaveCount(0);
  await chooseBackup(page);
  await expect(page.getByTestId('backup-confirm-broken')).toHaveText('読み込めなかった保存データ（控えを作れなかったもの）も上書きされ、元に戻せません');
});
