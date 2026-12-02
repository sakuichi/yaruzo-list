import { readFile } from 'node:fs/promises';
import { test, expect, type Locator, type Page } from '@playwright/test';
import { loadState } from '../src/state/store';

// 設計 24：バックアップ（書き出し・読み込み）（決めごとはすべて案1）の E2E。
// 承認済みテスト項目 #4（書き出す：写真を含める・含めない、共有メニュー／ダウンロード、最後に書き出した日）、
// #5（共有メニューを閉じた（AbortError）ときは保存シートが開いたまま）、
// #6（戻す：確認シートの日時と件数、一覧・振り返り・写真がファイルの内容になる。ほかのアプリのキーは残る）、
// #7（やめる・読めないファイル・新しい形式のファイルでは何も変わらない）、
// #8（写真の無いバックアップで戻すと、今の写真は残る。記録と合わない写真は次に開いたときに片づく）、
// #9（確認シートの「先に今のデータを書き出す」で書き出しの流れに入る）。
// 写真は seed したあと、振り返りの記録のシートの log-photo から本当に付ける（e2e/photo.spec.ts と同じやり方）。
// navigator.share・navigator.canShare は page.addInitScript で差し替え、share に渡された File は name・type・中身の文字列を
// window.__shared に控える（e2e/share-photos.spec.ts と同じやり方）。
// IndexedDB（DB 'yaruzo-list'・ストア 'photos'・keyPath 'id'。本体・サムネイルは ArrayBuffer）はページの中から直接読む。
// 時刻は page.clock で日本時間 2026-12-01 10:00 に固定する。

test.use({ timezoneId: 'Asia/Tokyo' });

const STORAGE_KEY = 'yaruzo-list:data';
const NOW = new Date('2026-12-01T10:00:00+09:00');
const iso = (s: string): string => new Date(s).toISOString();
const BACKUP_NAME = 'yaruzo-list-backup-2026-12-01.json';

// ---- 共有メニューの差し替え ----

type StubOpts = {
  /** ok：成功する。abort：控えたうえで AbortError で失敗する（共有メニューを閉じただけ） */
  share: 'ok' | 'abort';
  /** canShare に files を渡したときの答え。false なら「ファイルを渡せない環境」（ダウンロードになる） */
  files: boolean;
};
type SharedFile = { name: string; type: string; text: string };
type Shared = { keys: string[]; files: SharedFile[] | null };

async function stub(page: Page, opts: StubOpts): Promise<void> {
  await page.addInitScript((opts: StubOpts) => {
    const w = window as unknown as { __shared: unknown[] };
    w.__shared = [];
    Object.defineProperty(Navigator.prototype, 'canShare', {
      configurable: true,
      writable: true,
      value: (data?: ShareData) => (data?.files && data.files.length > 0 ? opts.files : true),
    });
    Object.defineProperty(Navigator.prototype, 'share', {
      configurable: true,
      writable: true,
      value: async (data: ShareData) => {
        // 渡されたキーと、ファイルの name・type・中身（文字列）を控える
        const files = data.files ? await Promise.all(Array.from(data.files).map(async (f) => ({ name: f.name, type: f.type, text: await f.text() }))) : null;
        w.__shared.push({ keys: Object.keys(data), files });
        if (opts.share === 'abort') throw new DOMException('Share canceled', 'AbortError');
      },
    });
  }, opts);
}

const sharedData = (page: Page): Promise<Shared[]> => page.evaluate(() => (window as unknown as { __shared: Shared[] }).__shared);

// ---- データ ----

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
          avoids: [],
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
const log = (id: string, itemId: string, title: string, doneAt: string, over: object = {}) => ({ id, itemId, titleSnapshot: title, size: 'short', doneAt, kind: 'repeat', ...over });
/** 今のデータ：項目2件（本を読む・散歩する）・記録1件（本を読む） */
const CURRENT = { items: [item('a', '本を読む'), item('b', '散歩する')], logs: [log('l1', 'a', '本を読む', iso('2026-12-01T08:00:00+09:00'))] };

type Saved = { items: { id: string }[]; logs: { id: string; photoId?: string }[]; prefs: Record<string, unknown> };
const savedRaw = (page: Page): Promise<string | null> => page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY);
const savedData = async (page: Page): Promise<Saved> => JSON.parse((await savedRaw(page)) as string) as Saved;

// ---- 写真（e2e/photo.spec.ts と同じ作り方・付け方） ----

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

const historyLog = (page: Page, logId: string) => page.locator(`[data-testid="history-log"][data-id="${logId}"]`);
const historyPhoto = (page: Page, logId: string) => page.locator(`[data-testid="history-photo"][data-id="${logId}"]`);

/** 振り返りの記録のシートの「写真を付ける」から画像を選ぶ（振り返りは開いておく）。付いた写真のIDを返す */
async function attachPhoto(page: Page, logId: string, file: Buffer): Promise<string> {
  await historyLog(page, logId).click();
  const sheet = page.getByTestId('log-sheet');
  await expect(sheet).toBeVisible();
  const chooserPromise = page.waitForEvent('filechooser');
  await sheet.getByTestId('log-photo').click();
  const chooser = await chooserPromise;
  await chooser.setFiles({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: file });
  await expect(page.getByTestId('log-sheet')).toHaveCount(0);
  await expect.poll(async () => typeof (await savedData(page)).logs.find((l) => l.id === logId)?.photoId).toBe('string');
  const photoId = (await savedData(page)).logs.find((l) => l.id === logId)?.photoId as string;
  await expect(historyPhoto(page, logId)).toHaveCount(1);
  return photoId;
}

/** 今のデータ（CURRENT）を入れ、記録 l1 に写真を1枚付けて、一覧に戻る。付いた写真のIDを返す */
async function seedWithPhoto(page: Page): Promise<string> {
  await seed(page, CURRENT);
  await page.getByTestId('history-open').click();
  const photoId = await attachPhoto(page, 'l1', await makeJpeg(page, 800, 600));
  await page.getByTestId('history-close').click();
  await expect(page.getByTestId('history-close')).toHaveCount(0);
  return photoId;
}

/** 画像が読み込まれた（naturalWidth > 0） */
async function expectImageLoaded(img: Locator): Promise<void> {
  await expect(img).toHaveCount(1);
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => (el.complete ? el.naturalWidth : 0))).toBeGreaterThan(0);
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

type StoredPhoto = { createdAt: unknown; type: unknown; full: string; thumb: string; fullBytes: number; thumbBytes: number };

/** 保存してある写真を1件読む（本体・サムネイルは base64 とバイト数で返す）。無ければ null */
async function readPhoto(page: Page, id: string): Promise<StoredPhoto | null> {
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
    const bytesOf = async (raw: unknown): Promise<Uint8Array> =>
      raw instanceof ArrayBuffer ? new Uint8Array(raw) : raw instanceof Blob ? new Uint8Array(await raw.arrayBuffer()) : new Uint8Array();
    const b64 = (bytes: Uint8Array): string => {
      let s = '';
      for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(s);
    };
    const full = await bytesOf(rec.full);
    const thumb = await bytesOf(rec.thumb);
    return { createdAt: rec.createdAt, type: rec.type, full: b64(full), thumb: b64(thumb), fullBytes: full.length, thumbBytes: thumb.length };
  }, id);
}

// ---- 設定画面 ----

async function openSettings(page: Page): Promise<void> {
  await page.getByTestId('settings-open').click();
  await expect(page.getByTestId('settings-close')).toBeVisible();
}

/** 設定画面が開いていれば閉じる（戻したあとに設定画面を閉じるかは決めごとに無いので、どちらでも通す） */
async function closeSettingsIfOpen(page: Page): Promise<void> {
  const close = page.getByTestId('settings-close');
  if (await close.isVisible()) await close.click();
  await expect(page.getByTestId('settings-close')).toHaveCount(0);
}

/** 「バックアップを書き出す」→ 保存シート（backup-ready）が出るまで */
async function openBackupReady(page: Page): Promise<Locator> {
  await page.getByTestId('settings-backup-export').click();
  const ready = page.getByTestId('backup-ready');
  await expect(ready).toBeVisible();
  return ready;
}

/** 「バックアップから戻す」→ ファイルを選ぶ（設定画面は開いておく） */
async function chooseBackup(page: Page, file: { name: string; mimeType: string; buffer: Buffer }): Promise<void> {
  const chooserPromise = page.waitForEvent('filechooser');
  await page.getByTestId('settings-backup-import').click();
  const chooser = await chooserPromise;
  await chooser.setFiles(file);
}

const jsonFile = (v: unknown, name = 'yaruzo-list-backup-2026-11-28.json') => ({ name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(v), 'utf8') });

const ids = (loc: Locator): Promise<(string | null)[]> => loc.evaluateAll((els) => els.map((el) => el.getAttribute('data-id')).sort());

// ---- 戻すバックアップ（テストで makeBackup と同じ形の JSON を作る） ----

/** ファイルの中身：項目3件（海へ行く・山に登る・川で泳ぐ）・記録2件（海へ行く には写真 bp1）。2026-11-28 10:30（日本時間）に書き出したもの */
const FILE_EXPORTED_AT = iso('2026-11-28T10:30:00+09:00');
const FILE_ITEMS = [item('x', '海へ行く'), item('y', '山に登る'), item('z', '川で泳ぐ')];
const FILE_LOGS_WITH_PHOTO = [
  log('lx', 'x', '海へ行く', iso('2026-11-28T09:00:00+09:00'), { photoId: 'bp1' }),
  log('ly', 'y', '山に登る', iso('2026-11-27T15:00:00+09:00')),
];
const FILE_LOGS_NO_PHOTO = [log('lx', 'x', '海へ行く', iso('2026-11-28T09:00:00+09:00')), log('ly', 'y', '山に登る', iso('2026-11-27T15:00:00+09:00'))];

function backupJson(opts: { logs: object[]; photos: object[]; format?: number }): object {
  return {
    app: 'yaruzo-list',
    format: opts.format ?? 1,
    exportedAt: FILE_EXPORTED_AT,
    data: {
      version: 1,
      items: FILE_ITEMS,
      logs: opts.logs,
      themes: [{ id: 'p1', area: 'private', text: '毎日歩く' }],
      themeLog: [{ area: 'private', text: '毎日歩く', from: '2026-11-01' }],
      avoids: [],
      visit: { days: ['2026-11-27', '2026-11-28'] },
      prefs: { tutorialDone: true, checkHintDone: true },
    },
    photos: opts.photos,
  };
}

/** バックアップに入れる写真 bp1（本体 800×600・サムネイル 240×180 の JPEG） */
async function filePhoto(page: Page): Promise<{ id: string; createdAt: string; type: string; full: string; thumb: string }> {
  return {
    id: 'bp1',
    createdAt: iso('2026-11-28T09:05:00+09:00'),
    type: 'image/jpeg',
    full: (await makeJpeg(page, 800, 600, '#B8860B')).toString('base64'),
    thumb: (await makeJpeg(page, 240, 180, '#B8860B')).toString('base64'),
  };
}

// ---- #4 書き出す ----

test.describe('#4 バックアップを書き出す', () => {
  test('#4 写真を含める（初期値）：共有メニューに yaruzo-list-backup-2026-12-01.json（application/json）だけが渡り、photos は保存してある写真1件（本体・サムネイルは IndexedDB の中身の base64）。トーストと最後に書き出した日', async ({ page }) => {
    await stub(page, { share: 'ok', files: true });
    const photoId = await seedWithPhoto(page);
    await openSettings(page);

    const include = page.getByTestId('settings-backup-photos');
    await expect(include).toBeChecked();
    await expect(include).toHaveAccessibleName(/^写真も含める（写真 1枚・\d+(\.\d)?(KB|MB)）$/);
    await expect(page.getByTestId('settings-backup-export')).toHaveText('バックアップを書き出す');
    await expect(page.getByTestId('settings-backup-import')).toHaveText('バックアップから戻す');
    await expect(page.getByTestId('settings-backup-last')).toHaveText('まだ書き出していません');
    const before = JSON.parse((await savedRaw(page)) as string) as unknown;

    const ready = await openBackupReady(page);
    await expect(ready).toContainText('バックアップの用意ができました');
    await expect(ready.getByTestId('backup-save')).toHaveText('保存する');
    await expect(ready.getByTestId('backup-ready-cancel')).toHaveText('やめる');
    expect(await sharedData(page)).toEqual([]); // 「保存する」を押すまでは渡さない

    await ready.getByTestId('backup-save').click();

    await expect.poll(async () => (await sharedData(page)).length).toBe(1);
    const shared = (await sharedData(page))[0];
    expect(shared.keys).toEqual(['files']);
    expect(shared.files?.map((f) => [f.name, f.type])).toEqual([[BACKUP_NAME, 'application/json']]);
    const json = JSON.parse(shared.files![0].text) as { app: unknown; format: unknown; exportedAt: unknown; data: unknown; photos: { full: string }[] };
    expect(json.app).toBe('yaruzo-list');
    expect(json.format).toBe(1);
    expect(json.exportedAt).toBe(NOW.toISOString());
    expect(json.data).toEqual(before);

    const stored = await readPhoto(page, photoId);
    expect(stored).not.toBeNull();
    expect(stored!.fullBytes).toBeGreaterThan(0); // 前提：本体を読めている
    expect(json.photos).toEqual([{ id: photoId, createdAt: stored!.createdAt, type: 'image/jpeg', full: stored!.full, thumb: stored!.thumb }]);
    expect(Buffer.from(json.photos[0].full, 'base64').length).toBe(stored!.fullBytes);

    await expect(page.getByTestId('toast')).toHaveText('バックアップを書き出しました');
    await expect(page.getByTestId('backup-ready')).toHaveCount(0);
    await expect(page.getByTestId('settings-backup-last')).toHaveText('最後に書き出した日：2026年12月1日');
    expect((await savedData(page)).prefs.lastBackupAt).toBe(NOW.toISOString());
  });

  test('#4 「写真も含める」を外すと、写真があってもファイルの photos は []（data の記録の photoId はそのまま）', async ({ page }) => {
    await stub(page, { share: 'ok', files: true });
    const photoId = await seedWithPhoto(page);
    await openSettings(page);
    const include = page.getByTestId('settings-backup-photos');
    await expect(include).toHaveAccessibleName(/^写真も含める（写真 1枚・\d+(\.\d)?(KB|MB)）$/);
    await include.uncheck();
    await expect(include).not.toBeChecked();
    const before = JSON.parse((await savedRaw(page)) as string) as { logs: { photoId?: string }[] };
    expect(before.logs[0].photoId).toBe(photoId); // 前提

    const ready = await openBackupReady(page);
    await ready.getByTestId('backup-save').click();

    await expect.poll(async () => (await sharedData(page)).length).toBe(1);
    const shared = (await sharedData(page))[0];
    expect(shared.files?.map((f) => [f.name, f.type])).toEqual([[BACKUP_NAME, 'application/json']]);
    const json = JSON.parse(shared.files![0].text) as { app: unknown; format: unknown; exportedAt: unknown; data: unknown; photos: unknown };
    expect(json).toEqual({ app: 'yaruzo-list', format: 1, exportedAt: NOW.toISOString(), data: before, photos: [] });
    await expect(page.getByTestId('toast')).toHaveText('バックアップを書き出しました');
    await expect(page.getByTestId('settings-backup-last')).toHaveText('最後に書き出した日：2026年12月1日');
  });

  test('#4 ファイルを渡せない環境（canShare が false）では yaruzo-list-backup-2026-12-01.json としてダウンロードし「バックアップをダウンロードしました」。写真0枚なら「写真も含める（写真 0枚）」', async ({ page }) => {
    await stub(page, { share: 'ok', files: false });
    await seed(page, CURRENT);
    await openSettings(page);
    await expect(page.getByTestId('settings-backup-photos')).toHaveAccessibleName('写真も含める（写真 0枚）');
    await expect(page.getByTestId('settings-backup-photos')).toBeChecked();
    // ファイルの data は、保存データをアプリと同じ読み込み方（loadState）で整えたもの（足りない設定は初期値で補われる）。
    // 2026-12-01 承認でテストを直した（保存データの文字そのままではなく、アプリが読み込んだ状態を書き出す設計のため）
    const raw = (await savedRaw(page)) as string;
    const before = JSON.parse(JSON.stringify(loadState({ getItem: () => raw } as unknown as Storage, NOW))) as unknown;

    const ready = await openBackupReady(page);
    const downloadPromise = page.waitForEvent('download');
    await ready.getByTestId('backup-save').click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toBe(BACKUP_NAME);
    const json = JSON.parse(await readFile(await download.path(), 'utf8')) as unknown;
    expect(json).toEqual({ app: 'yaruzo-list', format: 1, exportedAt: NOW.toISOString(), data: before, photos: [] });
    expect(await sharedData(page)).toEqual([]);
    await expect(page.getByTestId('toast')).toHaveText('バックアップをダウンロードしました');
    await expect(page.getByTestId('backup-ready')).toHaveCount(0);
    await expect(page.getByTestId('settings-backup-last')).toHaveText('最後に書き出した日：2026年12月1日');
    expect((await savedData(page)).prefs.lastBackupAt).toBe(NOW.toISOString());
  });
});

// ---- #5 共有メニューを閉じた ----

test.describe('#5 共有メニューを閉じた（AbortError）', () => {
  test('#5 保存シート（backup-ready）は開いたままで、「まだ書き出していません」のまま。lastBackupAt は保存されない', async ({ page }) => {
    await stub(page, { share: 'abort', files: true });
    await seed(page, CURRENT);
    await openSettings(page);
    const ready = await openBackupReady(page);

    await ready.getByTestId('backup-save').click();

    await expect.poll(async () => (await sharedData(page)).length).toBe(1);
    // 結果を受け取ったあとまで少し待ってから確かめる
    await page.waitForTimeout(500);
    await expect(page.getByTestId('backup-ready')).toBeVisible();
    await expect(page.getByTestId('backup-ready').getByTestId('backup-save')).toBeVisible();
    await expect(page.getByTestId('settings-backup-last')).toHaveText('まだ書き出していません');
    expect((await savedData(page)).prefs).not.toHaveProperty('lastBackupAt');
  });
});

// ---- #6 戻す ----

test.describe('#6 バックアップから戻す', () => {
  test('#6 確認シートに日時と件数 →「戻す」で一覧・振り返り・写真がファイルの内容になり、IndexedDB の写真はファイルの写真だけ。ほかのアプリのキーは残る', async ({ page }) => {
    const currentPhoto = await seedWithPhoto(page);
    await page.evaluate(() => localStorage.setItem('other-app:x', 'たま'));
    const photo = await filePhoto(page);
    const backup = backupJson({ logs: FILE_LOGS_WITH_PHOTO, photos: [photo] });
    await openSettings(page);
    const rawBefore = await savedRaw(page);

    // 選択画面は JSON の1つ選び
    const chooserPromise = page.waitForEvent('filechooser');
    await page.getByTestId('settings-backup-import').click();
    const chooser = await chooserPromise;
    expect(await chooser.element().getAttribute('data-testid')).toBe('backup-input');
    expect(await chooser.element().getAttribute('accept')).toBe('application/json,.json');
    expect(chooser.isMultiple()).toBe(false);
    await chooser.setFiles(jsonFile(backup));

    const confirm = page.getByTestId('backup-confirm');
    await expect(confirm).toBeVisible();
    await expect(confirm.getByTestId('backup-confirm-file')).toContainText('2026年11月28日 10:30 に書き出したバックアップ');
    await expect(confirm.getByTestId('backup-confirm-file')).toContainText('項目 3件・やった記録 2件・写真 1枚');
    await expect(confirm.getByTestId('backup-confirm-now')).toHaveText('今のデータ（項目 2件・やった記録 1件・写真 1枚）は消え、元に戻せません');
    await expect(confirm.getByTestId('backup-export-first')).toHaveText('先に今のデータを書き出す');
    await expect(confirm.getByTestId('backup-cancel')).toHaveText('やめる');
    await expect(confirm.getByTestId('backup-restore')).toHaveText('戻す');
    // 確認シートが出ただけでは何も変わらない
    expect(await savedRaw(page)).toBe(rawBefore);
    expect(await photoIds(page)).toEqual([currentPhoto]);

    await confirm.getByTestId('backup-restore').click();

    await expect(page.getByTestId('toast')).toHaveText('バックアップから戻しました');
    await expect(page.getByTestId('backup-confirm')).toHaveCount(0);
    // 保存データ：項目・記録はファイルのもの。最後に書き出した日はファイルの exportedAt
    const saved = await savedData(page);
    expect(saved.items).toEqual(FILE_ITEMS);
    expect(saved.logs).toEqual(FILE_LOGS_WITH_PHOTO);
    expect(saved.prefs.lastBackupAt).toBe(FILE_EXPORTED_AT);
    // 写真：今の写真は消え、ファイルの写真だけ（本体・サムネイルはファイルの中身そのもの）
    await expect.poll(() => photoIds(page)).toEqual(['bp1']);
    const stored = await readPhoto(page, 'bp1');
    expect(stored).not.toBeNull();
    expect(stored!.full).toBe(photo.full);
    expect(stored!.thumb).toBe(photo.thumb);
    expect(stored!.createdAt).toBe(photo.createdAt);
    expect(stored!.type).toBe('image/jpeg');
    // ほかのアプリのキーは残る
    expect(await page.evaluate(() => localStorage.getItem('other-app:x'))).toBe('たま');

    // 一覧：ファイルの項目だけ
    await closeSettingsIfOpen(page);
    await expect(page.getByTestId('item-row')).toHaveCount(3);
    expect(await ids(page.getByTestId('item-row'))).toEqual(['x', 'y', 'z']);
    for (const t of ['海へ行く', '山に登る', '川で泳ぐ']) await expect(page.getByTestId('item-row').filter({ hasText: t })).toHaveCount(1);
    await expect(page.getByTestId('item-row').filter({ hasText: '本を読む' })).toHaveCount(0);

    // 振り返り：ファイルの記録と、写真のサムネイル
    await page.getByTestId('history-open').click();
    await expect(page.getByTestId('history-log')).toHaveCount(2);
    expect(await ids(page.getByTestId('history-log'))).toEqual(['lx', 'ly']);
    await expect(page.getByTestId('history-photo')).toHaveCount(1);
    await expectImageLoaded(historyPhoto(page, 'lx').locator('img'));
    await page.getByTestId('history-close').click();

    // 設定の「最後に書き出した日」はファイルを書き出した日
    await openSettings(page);
    await expect(page.getByTestId('settings-backup-last')).toHaveText('最後に書き出した日：2026年11月28日');
  });
});

// ---- #7 やめる・読めないファイル・新しい形式 ----

test.describe('#7 戻さないとき・戻せないときは何も変わらない', () => {
  /** 保存データ・IndexedDB の写真・一覧が、前と同じであること */
  async function expectUnchanged(page: Page, rawBefore: string | null, photoId: string): Promise<void> {
    expect(await savedRaw(page)).toBe(rawBefore);
    expect(await photoIds(page)).toEqual([photoId]);
    expect(await ids(page.getByTestId('item-row'))).toEqual(['a', 'b']);
  }

  test('#7 確認シートで「やめる」→ シートが閉じ、保存データ・写真・一覧は変わらない', async ({ page }) => {
    const currentPhoto = await seedWithPhoto(page);
    const backup = backupJson({ logs: FILE_LOGS_WITH_PHOTO, photos: [await filePhoto(page)] });
    await openSettings(page);
    const rawBefore = await savedRaw(page);
    await chooseBackup(page, jsonFile(backup));
    await expect(page.getByTestId('backup-confirm')).toBeVisible();

    await page.getByTestId('backup-confirm').getByTestId('backup-cancel').click();

    await expect(page.getByTestId('backup-confirm')).toHaveCount(0);
    await page.waitForTimeout(500);
    await expectUnchanged(page, rawBefore, currentPhoto);
    await expect(page.getByTestId('settings-backup-last')).toHaveText('まだ書き出していません');
  });

  const UNREADABLE: [string, { name: string; mimeType: string; buffer: Buffer }][] = [
    ['ただのテキスト', { name: 'memo.txt', mimeType: 'text/plain', buffer: Buffer.from('買い物：たまご、牛乳', 'utf8') }],
    ['別のアプリの JSON', jsonFile({ app: 'other-app', format: 1, exportedAt: '2026-11-28T01:30:00.000Z', data: { notes: ['ねこ'] }, photos: [] }, 'other-app-backup.json')],
  ];
  for (const [label, file] of UNREADABLE) {
    test(`#7 読めないファイル（${label}）→「このファイルは読み込めませんでした」。確認シートは出ず、何も変わらない`, async ({ page }) => {
      const currentPhoto = await seedWithPhoto(page);
      await openSettings(page);
      const rawBefore = await savedRaw(page);

      await chooseBackup(page, file);

      await expect(page.getByTestId('toast')).toHaveText('このファイルは読み込めませんでした');
      await expect(page.getByTestId('backup-confirm')).toHaveCount(0);
      await expectUnchanged(page, rawBefore, currentPhoto);
    });
  }

  test('#7 format 2 のファイル →「アプリを最新にしてから読み込んでください」。確認シートは出ず、何も変わらない', async ({ page }) => {
    const currentPhoto = await seedWithPhoto(page);
    const backup = backupJson({ logs: FILE_LOGS_WITH_PHOTO, photos: [await filePhoto(page)], format: 2 });
    await openSettings(page);
    const rawBefore = await savedRaw(page);

    await chooseBackup(page, jsonFile(backup));

    await expect(page.getByTestId('toast')).toHaveText('アプリを最新にしてから読み込んでください');
    await expect(page.getByTestId('backup-confirm')).toHaveCount(0);
    await expectUnchanged(page, rawBefore, currentPhoto);
  });
});

// ---- #8 写真の無いバックアップ ----

test.describe('#8 写真の無いバックアップで戻す', () => {
  test('#8 今の写真は IndexedDB に残り、確認シートは「写真 0枚」。記録と合わない写真は、次に開いたときに片づく', async ({ page }) => {
    const currentPhoto = await seedWithPhoto(page);
    const backup = backupJson({ logs: FILE_LOGS_NO_PHOTO, photos: [] });
    await openSettings(page);
    await chooseBackup(page, jsonFile(backup));
    const confirm = page.getByTestId('backup-confirm');
    await expect(confirm.getByTestId('backup-confirm-file')).toContainText('項目 3件・やった記録 2件・写真 0枚');

    await confirm.getByTestId('backup-restore').click();

    await expect(page.getByTestId('toast')).toHaveText('バックアップから戻しました');
    const saved = await savedData(page);
    expect(saved.items).toEqual(FILE_ITEMS);
    expect(saved.logs).toEqual(FILE_LOGS_NO_PHOTO);
    expect(await photoIds(page)).toEqual([currentPhoto]);

    // 次に開くと、どの記録にも付いていない写真は片づく
    await page.reload();
    await expect(page.getByTestId('settings-open')).toBeVisible();
    await expect.poll(() => photoIds(page)).toEqual([]);
    expect((await savedData(page)).logs).toEqual(FILE_LOGS_NO_PHOTO);
  });
});

// ---- #9 先に今のデータを書き出す ----

test.describe('#9 確認シートの「先に今のデータを書き出す」', () => {
  test('#9 押すと確認シートが閉じて保存シート（backup-ready）が出る。データはまだ置き換わらない', async ({ page }) => {
    await stub(page, { share: 'ok', files: true });
    await seed(page, CURRENT);
    const backup = backupJson({ logs: FILE_LOGS_WITH_PHOTO, photos: [await filePhoto(page)] });
    await openSettings(page);
    const rawBefore = await savedRaw(page);
    await chooseBackup(page, jsonFile(backup));
    await expect(page.getByTestId('backup-confirm')).toBeVisible();

    await page.getByTestId('backup-confirm').getByTestId('backup-export-first').click();

    await expect(page.getByTestId('backup-confirm')).toHaveCount(0);
    const ready = page.getByTestId('backup-ready');
    await expect(ready).toBeVisible();
    await expect(ready).toContainText('バックアップの用意ができました');
    await expect(ready.getByTestId('backup-save')).toHaveText('保存する');
    expect(await savedRaw(page)).toBe(rawBefore);
    expect(await photoIds(page)).toEqual([]);
  });
});
