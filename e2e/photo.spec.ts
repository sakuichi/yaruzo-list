import { test, expect, type Locator, type Page } from '@playwright/test';

// 段階8-1 写真（設計 20。決めごとはすべて案1）の E2E。
// 承認済みテスト項目 #5（📷 → 選ぶ → サムネイル → 大きく出る。読み直しても残る）、
// #6（保存した写真は長辺1280px以下の JPEG で、撮影場所の情報を含まない）、
// #7（記録を消すと次に開いたとき写真も消える。元に戻せば残る。写真だけを外せる）、
// #8（設定に枚数と容量。全削除で写真も消え、ほかのアプリの DB・キーには触らない）。
// 各テストは新しいブラウザコンテキストなので、IndexedDB は空から始まる。
// IndexedDB はページの中から直接読む（DB 'yaruzo-list'・ストア 'photos'・keyPath 'id'）。

test.use({ timezoneId: 'Asia/Tokyo' });

const STORAGE_KEY = 'yaruzo-list:data';
const NOW = new Date('2026-12-01T10:00:00+09:00');
const FIRST_PHOTO_MSG = '写真を付けました。アプリで撮った写真はこのアプリの中だけに残ります。残したい写真はアルバムから選ぶのがおすすめです';
const NEXT_PHOTO_MSG = '写真を付けました';

async function seed(page: Page, data: { items?: object[]; logs?: object[] }): Promise<void> {
  await page.clock.setFixedTime(NOW);
  await page.goto('./');
  await page.evaluate(
    ({ key, data }) => {
      localStorage.setItem(
        key,
        JSON.stringify({
          version: 1,
          items: data.items ?? [],
          logs: data.logs ?? [],
          visit: { days: ['2026-12-01'] },
          prefs: { tutorialDone: true, checkHintDone: true },
        }),
      );
    },
    { key: STORAGE_KEY, data },
  );
  await page.reload();
}

const item = (id: string, title: string, over: object = {}) => ({ id, title, tags: [], area: 'private', size: 'short', active: true, createdAt: '2026-11-01T01:00:00.000Z', when: 'any', ...over });
const log = (id: string, itemId: string, title: string, doneAt = '2026-12-01T00:00:00.000Z') => ({ id, itemId, titleSnapshot: title, size: 'short', doneAt, kind: 'repeat' });
const ONE = { items: [item('a', '本を読む')], logs: [log('l1', 'a', '本を読む')] };

const savedLogs = async (page: Page) =>
  (JSON.parse((await page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY)) as string) as { logs: { id: string; photoId?: string }[] }).logs;

// ---- テスト用の画像 ----

/** canvas で JPEG を作る（ライブラリは足さない） */
async function makeJpeg(page: Page, width: number, height: number, color = '#1F7A8C'): Promise<Buffer> {
  const b64 = await page.evaluate(
    ({ width, height, color }) => {
      const c = document.createElement('canvas');
      c.width = width;
      c.height = height;
      const ctx = c.getContext('2d') as CanvasRenderingContext2D;
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, Math.ceil(width / 2), Math.ceil(height / 2));
      return c.toDataURL('image/jpeg', 0.9).split(',')[1];
    },
    { width, height, color },
  );
  return Buffer.from(b64, 'base64');
}

/**
 * 先頭（SOI の直後）に GPS 入りの EXIF（APP1 'Exif\0\0'）を差し込む。
 * TIFF ヘッダ（ビッグエンディアン）→ IFD0（GPS IFD へのポインタ 0x8825 だけ）→ GPS IFD（GPSLatitudeRef 'N'・GPSLatitude 35/1 41/1 0/1）
 */
function withGpsExif(jpeg: Buffer): Buffer {
  const tiff = Buffer.alloc(80);
  tiff.write('MM', 0, 'latin1');
  tiff.writeUInt16BE(42, 2);
  tiff.writeUInt32BE(8, 4); // IFD0 の位置
  // IFD0（8〜25）：1件
  tiff.writeUInt16BE(1, 8);
  tiff.writeUInt16BE(0x8825, 10); // GPS IFD へのポインタ
  tiff.writeUInt16BE(4, 12); // LONG
  tiff.writeUInt32BE(1, 14);
  tiff.writeUInt32BE(26, 18); // GPS IFD の位置
  tiff.writeUInt32BE(0, 22); // 次の IFD は無し
  // GPS IFD（26〜55）：2件
  tiff.writeUInt16BE(2, 26);
  tiff.writeUInt16BE(0x0001, 28); // GPSLatitudeRef
  tiff.writeUInt16BE(2, 30); // ASCII
  tiff.writeUInt32BE(2, 32);
  tiff.write('N\0', 36, 'latin1');
  tiff.writeUInt16BE(0x0002, 40); // GPSLatitude
  tiff.writeUInt16BE(5, 42); // RATIONAL
  tiff.writeUInt32BE(3, 44);
  tiff.writeUInt32BE(56, 48); // 値の位置
  tiff.writeUInt32BE(0, 52);
  // GPSLatitude の値（56〜79）
  [35, 1, 41, 1, 0, 1].forEach((v, k) => tiff.writeUInt32BE(v, 56 + k * 4));
  const payload = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
  const head = Buffer.alloc(4);
  head.writeUInt16BE(0xffe1, 0);
  head.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([jpeg.subarray(0, 2), head, payload, jpeg.subarray(2)]);
}

/** JPEG のバイト列を調べる：先頭が FF D8 か・'Exif\0\0' のバイト列があるか・EXIF の APP1 があるか・APPn の中に GPS IFD のタグ 0x8825 があるか */
function jpegMeta(buf: Buffer): { soi: boolean; exifBytes: boolean; exifApp1: boolean; gpsTag: boolean } {
  const meta = { soi: buf[0] === 0xff && buf[1] === 0xd8, exifBytes: buf.includes(Buffer.from('Exif\0\0', 'latin1')), exifApp1: false, gpsTag: false };
  let i = 2;
  while (i + 4 <= buf.length && buf[i] === 0xff) {
    const marker = buf[i + 1];
    if (marker === 0xda || marker === 0xd9) break; // SOS（ここから先は画像データ）・EOI
    if (marker === 0xff) {
      i++;
      continue;
    }
    const len = buf.readUInt16BE(i + 2);
    const seg = buf.subarray(i + 4, i + 2 + len);
    if (marker >= 0xe0 && marker <= 0xef) {
      if (marker === 0xe1 && seg.subarray(0, 4).toString('latin1') === 'Exif') meta.exifApp1 = true;
      if (seg.includes(Buffer.from([0x88, 0x25])) || seg.includes(Buffer.from([0x25, 0x88]))) meta.gpsTag = true;
    }
    i += 2 + len;
  }
  return meta;
}

// ---- IndexedDB を読む（DB が無ければ作らない） ----

/** 保存してある写真のID（昇順）。DB が無い・photos が無いときは []。読めないときは理由の文字列 */
async function photoIds(page: Page): Promise<string[] | string> {
  return page.evaluate(
    () =>
      new Promise<string[] | string>((resolve) => {
        const timer = setTimeout(() => resolve('timeout'), 3000);
        const done = (v: string[] | string) => {
          clearTimeout(timer);
          resolve(v);
        };
        let missing = false;
        const req = indexedDB.open('yaruzo-list');
        req.onupgradeneeded = () => {
          // DB が無い：作らずにやめる（アプリが version 1 で作るのを邪魔しないように）
          missing = true;
          req.transaction?.abort();
        };
        req.onerror = () => done(missing ? [] : `error: ${req.error?.name}`);
        req.onsuccess = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('photos')) {
            db.close();
            done([]);
            return;
          }
          const r = db.transaction('photos', 'readonly').objectStore('photos').getAllKeys();
          r.onsuccess = () => {
            db.close();
            done((r.result as IDBValidKey[]).map(String).sort());
          };
          r.onerror = () => {
            db.close();
            done(`error: ${r.error?.name}`);
          };
        };
      }),
  );
}

type BlobInfo = { type: string; size: number; width: number; height: number; b64: string };
type PhotoRecord = { id: unknown; bytes: unknown; createdAt: unknown; full: BlobInfo | null; thumb: BlobInfo | null };

/** 保存してある写真のレコードを1件読む（本体・サムネイルの形・大きさ・バイト列） */
async function readPhoto(page: Page, id: string): Promise<PhotoRecord | null> {
  return page.evaluate(async (id) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('yaruzo-list');
      req.onupgradeneeded = () => req.transaction?.abort();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const rec = await new Promise<Record<string, unknown> | undefined>((resolve, reject) => {
      const r = db.transaction('photos', 'readonly').objectStore('photos').get(id);
      r.onsuccess = () => resolve(r.result as Record<string, unknown> | undefined);
      r.onerror = () => reject(r.error);
    });
    db.close();
    if (!rec) return null;
    // 本体・サムネイルは ArrayBuffer（形式はレコードの type）で保存する（2026-12-01 承認の案1：WebKit のプライベート相当では Blob を保存できないため）
    const info = async (raw: unknown) => {
      const b = raw instanceof ArrayBuffer ? new Blob([raw], { type: typeof rec.type === 'string' ? rec.type : '' }) : raw;
      if (!(b instanceof Blob)) return null;
      const bytes = new Uint8Array(await b.arrayBuffer());
      let s = '';
      for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      const bmp = await createImageBitmap(b);
      const out = { type: b.type, size: b.size, width: bmp.width, height: bmp.height, b64: btoa(s) };
      bmp.close();
      return out;
    };
    return { id: rec.id, bytes: rec.bytes, createdAt: rec.createdAt, full: await info(rec.full), thumb: await info(rec.thumb) };
  }, id);
}

// ---- 画面の操作 ----

/** ボタンを押して写真の選択画面を開き、画像を選ぶ */
async function choosePhoto(page: Page, trigger: Locator, file: Buffer): Promise<void> {
  const chooserPromise = page.waitForEvent('filechooser');
  await trigger.click();
  const chooser = await chooserPromise;
  await chooser.setFiles({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: file });
}

/** 一覧で項目を押して「またやる」で完了にする */
async function completeRepeat(page: Page, title: string): Promise<void> {
  await page.getByTestId('item-row').filter({ hasText: title }).getByText(title).click();
  await page.getByTestId('complete-sheet').getByTestId('complete-repeat').click();
}

const historyLog = (page: Page, logId: string) => page.locator(`[data-testid="history-log"][data-id="${logId}"]`);
const historyPhoto = (page: Page, logId: string) => page.locator(`[data-testid="history-photo"][data-id="${logId}"]`);

/** 振り返りの記録のシートを開く */
async function openLogSheet(page: Page, logId: string): Promise<Locator> {
  await historyLog(page, logId).click();
  const sheet = page.getByTestId('log-sheet');
  await expect(sheet).toBeVisible();
  return sheet;
}

/** 振り返りの記録のシートの「写真を付ける／付け直す」から画像を選ぶ（振り返りは開いておく） */
async function attachFromLogSheet(page: Page, logId: string, file: Buffer): Promise<void> {
  const sheet = await openLogSheet(page, logId);
  await choosePhoto(page, sheet.getByTestId('log-photo'), file);
  await expect(page.getByTestId('log-sheet')).toHaveCount(0);
}

/** 画像が読み込まれた（naturalWidth > 0） */
async function expectImageLoaded(img: Locator): Promise<void> {
  await expect(img).toHaveCount(1);
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => (el.complete ? el.naturalWidth : 0))).toBeGreaterThan(0);
}

/** 記録に photoId が付いて保存されるのを待ち、その photoId を返す */
async function waitPhotoId(page: Page, logId: string): Promise<string> {
  await expect.poll(async () => typeof (await savedLogs(page)).find((l) => l.id === logId)?.photoId).toBe('string');
  return (await savedLogs(page)).find((l) => l.id === logId)?.photoId as string;
}

// ---- #5 付ける・見る ----

test('#5 完了のトーストの📷（元に戻すの左）→ 画像を選ぶ → 初回の案内 → 振り返りの行にサムネイル → 押すと大きく出る。読み直しても残る', async ({ page }) => {
  await seed(page, { items: [item('a', '本を読む')] });
  await completeRepeat(page, '本を読む');

  const toast = page.getByTestId('toast');
  await expect(toast).toContainText('「本を読む」またやるに残しました');
  const photoButton = toast.getByTestId('toast-photo');
  await expect(photoButton).toBeVisible();
  await expect(photoButton).toHaveAttribute('aria-label', '写真を付ける');
  const photoBox = await photoButton.boundingBox();
  const undoBox = await toast.getByTestId('toast-undo').boundingBox();
  expect(photoBox).not.toBeNull();
  expect(undoBox).not.toBeNull();
  expect(photoBox!.x).toBeLessThan(undoBox!.x);

  const file = await makeJpeg(page, 800, 600);
  const chooserPromise = page.waitForEvent('filechooser');
  await photoButton.click();
  const chooser = await chooserPromise;
  // 選択画面は image/* の1枚選び。📷を押してもトーストは消えない
  expect(await chooser.element().getAttribute('data-testid')).toBe('photo-input');
  expect(await chooser.element().getAttribute('accept')).toBe('image/*');
  expect(chooser.isMultiple()).toBe(false);
  await expect(toast.getByTestId('toast-undo')).toBeVisible();
  await chooser.setFiles({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: file });

  await expect(page.getByTestId('toast')).toHaveText(FIRST_PHOTO_MSG);
  await expect(page.getByTestId('toast').getByTestId('toast-undo')).toHaveCount(0);

  const logs = await savedLogs(page);
  expect(logs).toHaveLength(1);
  const logId = logs[0].id;
  const photoId = await waitPhotoId(page, logId);
  await expect.poll(() => photoIds(page)).toEqual([photoId]);

  await page.getByTestId('history-open').click();
  await expect(page.getByTestId('history-photo')).toHaveCount(1);
  await expect(historyPhoto(page, logId)).toHaveCount(1);
  await expectImageLoaded(historyPhoto(page, logId).locator('img'));

  await historyPhoto(page, logId).click();
  const viewer = page.getByTestId('photo-viewer');
  await expect(viewer).toBeVisible();
  await expect(viewer).toHaveAttribute('role', 'dialog');
  await expectImageLoaded(viewer.getByTestId('photo-viewer-img'));
  await viewer.getByTestId('photo-close').click();
  await expect(page.getByTestId('photo-viewer')).toHaveCount(0);
  await expect(page.getByTestId('history')).toBeVisible();

  await page.reload();
  await page.getByTestId('history-open').click();
  await expectImageLoaded(historyPhoto(page, logId).locator('img'));
  expect(await photoIds(page)).toEqual([photoId]);
});

test('#5 振り返りの記録のシートの「写真を付ける」から付けられる。2枚目は「写真を付けました」だけ。付け直すと前の写真と入れ替わる', async ({ page }) => {
  await seed(page, {
    items: [item('a', '本を読む'), item('b', '散歩する')],
    logs: [log('l1', 'a', '本を読む'), log('l2', 'b', '散歩する', '2026-12-01T00:30:00.000Z')],
  });
  await page.getByTestId('history-open').click();
  await expect(page.getByTestId('history-photo')).toHaveCount(0);

  // 1枚目
  const sheet1 = await openLogSheet(page, 'l1');
  await expect(sheet1.getByTestId('log-photo')).toContainText('写真を付ける');
  await choosePhoto(page, sheet1.getByTestId('log-photo'), await makeJpeg(page, 800, 600, '#1F7A8C'));
  await expect(page.getByTestId('toast')).toHaveText(FIRST_PHOTO_MSG);
  const first = await waitPhotoId(page, 'l1');
  await expectImageLoaded(historyPhoto(page, 'l1').locator('img'));
  await expect(historyPhoto(page, 'l2')).toHaveCount(0);

  // 2枚目
  await attachFromLogSheet(page, 'l2', await makeJpeg(page, 600, 800, '#B8860B'));
  await expect(page.getByTestId('toast')).toHaveText(NEXT_PHOTO_MSG);
  await expect(page.getByTestId('toast').getByTestId('toast-undo')).toHaveCount(0);
  const second = await waitPhotoId(page, 'l2');
  expect(second).not.toBe(first);
  await expectImageLoaded(historyPhoto(page, 'l2').locator('img'));

  // 付け直す
  const sheet3 = await openLogSheet(page, 'l1');
  await expect(sheet3.getByTestId('log-photo')).toContainText('写真を付け直す');
  await choosePhoto(page, sheet3.getByTestId('log-photo'), await makeJpeg(page, 640, 480, '#6A3D9A'));
  await expect(page.getByTestId('toast')).toHaveText(NEXT_PHOTO_MSG);
  await expect.poll(async () => (await savedLogs(page)).find((l) => l.id === 'l1')?.photoId).not.toBe(first);
  const replaced = await waitPhotoId(page, 'l1');
  expect(replaced).not.toBe(second);
  await expect(page.getByTestId('history-photo')).toHaveCount(2);

  // 次に開くと、どの記録にも付いていない前の写真は消え、記録1件に写真は1枚
  await page.reload();
  await expect.poll(() => photoIds(page)).toEqual([replaced, second].sort());
  expect((await savedLogs(page)).map((l) => [l.id, l.photoId])).toEqual([
    ['l1', replaced],
    ['l2', second],
  ]);
});

// ---- #6 縮小・付加情報の除去 ----

test('#6 保存した本体は長辺1280pxの JPEG、サムネイルは長辺240px以下の JPEG。GPS 入りの EXIF は残らない', async ({ page }) => {
  await seed(page, ONE);
  const original = withGpsExif(await makeJpeg(page, 4000, 3000));
  // 前提：選ばせる画像には GPS 入りの EXIF がある
  expect(jpegMeta(original)).toEqual({ soi: true, exifBytes: true, exifApp1: true, gpsTag: true });

  await page.getByTestId('history-open').click();
  await attachFromLogSheet(page, 'l1', original);
  await expect(page.getByTestId('toast')).toHaveText(FIRST_PHOTO_MSG);
  const photoId = await waitPhotoId(page, 'l1');

  const rec = await readPhoto(page, photoId);
  expect(rec).not.toBeNull();
  expect(rec!.id).toBe(photoId);
  expect(typeof rec!.createdAt).toBe('string');
  expect(Number.isNaN(Date.parse(rec!.createdAt as string))).toBe(false);
  const full = rec!.full!;
  const thumb = rec!.thumb!;
  expect(full).not.toBeNull();
  expect(thumb).not.toBeNull();
  expect(rec!.bytes).toBe(full.size + thumb.size);

  // 本体：長辺がちょうど1280（縦横比はそのまま）
  expect(full.type).toBe('image/jpeg');
  expect([full.width, full.height]).toEqual([1280, 960]);
  // サムネイル：長辺240以下
  expect(thumb.type).toBe('image/jpeg');
  expect(Math.max(thumb.width, thumb.height)).toBeLessThanOrEqual(240);
  expect(Math.min(thumb.width, thumb.height)).toBeGreaterThan(0);

  // どちらも JPEG（先頭 FF D8）で、EXIF の APP1・GPS IFD のタグ（0x8825）・'Exif\0\0' のバイト列を含まない
  for (const blob of [full, thumb]) {
    expect(jpegMeta(Buffer.from(blob.b64, 'base64'))).toEqual({ soi: true, exifBytes: false, exifApp1: false, gpsTag: false });
  }
});

// ---- #7 写真だけを外す・記録を消す ----

test('#7 写真ビューアの「写真を外す」で行のサムネイルが消え、元に戻すで戻る。もう一度外して読み直すと写真も消える', async ({ page }) => {
  await seed(page, ONE);
  await page.getByTestId('history-open').click();
  await attachFromLogSheet(page, 'l1', await makeJpeg(page, 800, 600));
  const photoId = await waitPhotoId(page, 'l1');
  await expectImageLoaded(historyPhoto(page, 'l1').locator('img'));

  await historyPhoto(page, 'l1').click();
  const viewer = page.getByTestId('photo-viewer');
  await expect(viewer.getByTestId('photo-remove')).toHaveText('写真を外す');
  await viewer.getByTestId('photo-remove').click();

  await expect(page.getByTestId('photo-viewer')).toHaveCount(0);
  await expect(page.getByTestId('history-photo')).toHaveCount(0);
  await expect(historyLog(page, 'l1')).toHaveCount(1); // 記録は残る
  const toast = page.getByTestId('toast');
  await expect(toast).toContainText('写真を外しました');
  await expect.poll(async () => (await savedLogs(page))[0]).not.toHaveProperty('photoId');

  await toast.getByTestId('toast-undo').click();

  await expectImageLoaded(historyPhoto(page, 'l1').locator('img'));
  await expect.poll(async () => (await savedLogs(page))[0].photoId).toBe(photoId);

  // もう一度外して、元に戻さずに読み直す
  await historyPhoto(page, 'l1').click();
  await page.getByTestId('photo-viewer').getByTestId('photo-remove').click();
  await expect(page.getByTestId('history-photo')).toHaveCount(0);
  await expect.poll(async () => (await savedLogs(page))[0]).not.toHaveProperty('photoId');

  await page.reload();

  await expect.poll(() => photoIds(page)).toEqual([]);
  await page.getByTestId('history-open').click();
  await expect(historyLog(page, 'l1')).toHaveCount(1);
  await expect(page.getByTestId('history-photo')).toHaveCount(0);
});

test('#7 写真のある記録を消して元に戻すと、写真も残る。もう一度消して読み直すと写真も消える', async ({ page }) => {
  await seed(page, ONE);
  await page.getByTestId('history-open').click();
  await attachFromLogSheet(page, 'l1', await makeJpeg(page, 800, 600));
  const photoId = await waitPhotoId(page, 'l1');

  const sheet = await openLogSheet(page, 'l1');
  await sheet.getByTestId('log-delete').click();
  await expect(historyLog(page, 'l1')).toHaveCount(0);
  await page.getByTestId('toast').getByTestId('toast-undo').click();

  await expect(historyLog(page, 'l1')).toHaveCount(1);
  await expectImageLoaded(historyPhoto(page, 'l1').locator('img'));

  // 元に戻したあとに読み直しても、写真は消えない
  await page.reload();
  await page.getByTestId('history-open').click();
  await expectImageLoaded(historyPhoto(page, 'l1').locator('img'));
  await expect.poll(() => photoIds(page)).toEqual([photoId]);

  // もう一度消して、元に戻さずに読み直す
  const sheet2 = await openLogSheet(page, 'l1');
  await sheet2.getByTestId('log-delete').click();
  await expect(historyLog(page, 'l1')).toHaveCount(0);
  await expect.poll(async () => (await savedLogs(page)).length).toBe(0);

  await page.reload();

  await expect.poll(() => photoIds(page)).toEqual([]);
});

// ---- #8 設定の表示・全削除 ----

test('#8 設定に写真の枚数と容量が出る。全削除で写真も消え、ほかのアプリの DB と localStorage のキーは残る', async ({ page }) => {
  await seed(page, ONE);
  await page.getByTestId('settings-open').click();
  await expect(page.getByTestId('settings-photos')).toHaveText('写真 0枚');
  await page.getByTestId('settings-close').click();

  await page.getByTestId('history-open').click();
  await attachFromLogSheet(page, 'l1', await makeJpeg(page, 800, 600));
  await waitPhotoId(page, 'l1');
  await page.getByTestId('history-close').click();

  await page.getByTestId('settings-open').click();
  await expect(page.getByTestId('settings-photos')).toHaveText(/^写真 1枚・\d+(\.\d)?(KB|MB)$/);

  // ほかのアプリの DB と localStorage のキー（同じオリジンを共有している想定）
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        localStorage.setItem('other-app:x', 'たま');
        const req = indexedDB.open('other-app', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('notes', { keyPath: 'id' });
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction('notes', 'readwrite');
          tx.objectStore('notes').put({ id: 'n1', text: 'ねこ' });
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
  );
  const otherApp = () =>
    page.evaluate(
      () =>
        new Promise<unknown>((resolve) => {
          const key = localStorage.getItem('other-app:x');
          const req = indexedDB.open('other-app');
          req.onupgradeneeded = () => req.transaction?.abort(); // 消えていたら作らない
          req.onerror = () => resolve({ key, note: 'DB が無い' });
          req.onsuccess = () => {
            const db = req.result;
            const r = db.transaction('notes', 'readonly').objectStore('notes').get('n1');
            r.onsuccess = () => {
              db.close();
              resolve({ key, note: r.result });
            };
          };
        }),
    );
  const otherExpected = { key: 'たま', note: { id: 'n1', text: 'ねこ' } };
  expect(await otherApp()).toEqual(otherExpected); // 前提

  await page.getByTestId('settings-delete').click();
  await page.getByTestId('delete-ok').click();
  await expect(page.getByTestId('toast')).toContainText('このアプリのデータを削除しました');

  await expect.poll(() => photoIds(page)).toEqual([]);
  expect(await otherApp()).toEqual(otherExpected);

  await page.reload();

  await expect(page.getByTestId('settings-open')).toBeVisible();
  await expect.poll(() => photoIds(page)).toEqual([]);
  expect(await otherApp()).toEqual(otherExpected);
});

// ---- そのほか ----

test('写真ビューアを Escape で閉じても、振り返りは開いたまま', async ({ page }) => {
  await seed(page, ONE);
  await page.getByTestId('history-open').click();
  await attachFromLogSheet(page, 'l1', await makeJpeg(page, 800, 600));
  await historyPhoto(page, 'l1').click();
  await expect(page.getByTestId('photo-viewer')).toBeVisible();

  await page.keyboard.press('Escape');

  await expect(page.getByTestId('photo-viewer')).toHaveCount(0);
  await expect(page.getByTestId('history')).toBeVisible();
  await expect(historyPhoto(page, 'l1')).toHaveCount(1);
});

test('完了以外のトースト（項目の削除）には📷が出ない', async ({ page }) => {
  await seed(page, { items: [item('a', '本を読む')] });
  await page.getByTestId('item-row').filter({ hasText: '本を読む' }).getByText('本を読む').click();
  await page.getByTestId('complete-edit').click();
  await page.getByTestId('detail-delete').click();

  const toast = page.getByTestId('toast');
  await expect(toast).toContainText('「本を読む」を削除しました');
  await expect(toast.getByTestId('toast-undo')).toBeVisible();
  await expect(toast.getByTestId('toast-photo')).toHaveCount(0);
});
