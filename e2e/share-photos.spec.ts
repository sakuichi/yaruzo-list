import { readFile } from 'node:fs/promises';
import { test, expect, type Locator, type Page } from '@playwright/test';

// 設計 21：段階8-2a 写真付きのシェア・写真アプリへの保存（要件 P-8・P-9。決めごと A〜E は案1）。
// 承認済みテスト項目 #3〜#10（E2E）。#8 は仕様変更（X の写真の上限が20枚に増えたため、注記は21枚以上のときだけ）により
// 「写真1枚なら share-photo-note が出ない」だけを確かめる（境目は tests/share-photos.test.ts の photoNote で確かめる）。
// 写真は seed したあと、振り返りの記録のシートの log-photo から本当に付ける（e2e/photo.spec.ts と同じやり方。IndexedDB に直接は書かない）。
// navigator.share・navigator.canShare・navigator.clipboard は page.addInitScript で差し替え、
// share に渡されたもの（text と、files は name・type・size）を window.__shared に、コピーした文字を window.__copied に控える。
// 時刻は page.clock で日本時間に固定する。2026-12-01 は火曜。1日の区切りは初期値（朝4時）。

test.use({ timezoneId: 'Asia/Tokyo' });

const STORAGE_KEY = 'yaruzo-list:data';
const NOW = new Date('2026-12-01T10:00:00+09:00');
const iso = (s: string): string => new Date(s).toISOString();
const FOOTER = '\n\n#やるぞリスト\nhttps://sakuichi.github.io/yaruzo-list/';
const EVIL = '<img src=x onerror=alert(1)>';

// ---- 共有メニュー・クリップボードの差し替え ----

type StubOpts = {
  /** ok：成功する。abort：控えたうえで AbortError で失敗する（共有メニューを閉じただけ） */
  share: 'ok' | 'abort';
  /** canShare に写真（files）を渡したときの答え。false なら「写真を渡せない環境」 */
  files: boolean;
};
type SharedFile = { name: string; type: string; size: number };
type Shared = { text?: string; files?: SharedFile[] | null };

async function stub(page: Page, opts: StubOpts): Promise<void> {
  await page.addInitScript((opts: StubOpts) => {
    const w = window as unknown as { __shared: unknown[]; __copied: string[] };
    w.__shared = [];
    w.__copied = [];
    /** 渡されたものを、持っているキーのまま控える（files は name・type・size だけ。files: undefined は null として残す） */
    const summarize = (data: ShareData): Record<string, unknown> => {
      const out: Record<string, unknown> = {};
      for (const k of Object.keys(data) as (keyof ShareData)[]) {
        if (k === 'files') out.files = data.files ? Array.from(data.files).map((f) => ({ name: f.name, type: f.type, size: f.size })) : null;
        else out[k] = data[k];
      }
      return out;
    };
    Object.defineProperty(Navigator.prototype, 'canShare', {
      configurable: true,
      writable: true,
      value: (data?: ShareData) => (data?.files && data.files.length > 0 ? opts.files : true),
    });
    Object.defineProperty(Navigator.prototype, 'share', {
      configurable: true,
      writable: true,
      value: async (data: ShareData) => {
        w.__shared.push(summarize(data));
        if (opts.share === 'abort') throw new DOMException('Share canceled', 'AbortError');
      },
    });
    Object.defineProperty(Navigator.prototype, 'clipboard', {
      configurable: true,
      get: () => ({ writeText: async (text: string) => void w.__copied.push(text) }),
    });
  }, opts);
}

const sharedData = (page: Page): Promise<Shared[]> => page.evaluate(() => (window as unknown as { __shared: Shared[] }).__shared);
const copiedText = (page: Page): Promise<string[]> => page.evaluate(() => (window as unknown as { __copied: string[] }).__copied);

// ---- データ ----

async function seed(page: Page, data: { items?: object[]; logs?: object[]; prefs?: object }): Promise<void> {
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
          prefs: { tutorialDone: true, checkHintDone: true, ...(data.prefs ?? {}) },
        }),
      );
    },
    { key: STORAGE_KEY, data },
  );
  await page.reload();
}

const item = (id: string, title: string, over: object = {}) => ({ id, title, tags: [], area: 'private', size: 'short', active: true, createdAt: '2026-11-01T01:00:00.000Z', when: 'any', ...over });
const log = (id: string, itemId: string, title: string, doneAt: string) => ({ id, itemId, titleSnapshot: title, size: 'short', doneAt, kind: 'repeat' });

const savedData = async (page: Page) =>
  JSON.parse((await page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY)) as string) as { logs: { id: string; photoId?: string }[]; prefs: Record<string, unknown> };

// ---- 写真（e2e/photo.spec.ts と同じ作り方・付け方） ----

/** canvas で JPEG を作る（ライブラリは足さない）。大きさ・色を変えると、保存される本体の大きさも変わる */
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

/** 画像が読み込まれた（naturalWidth > 0） */
async function expectImageLoaded(img: Locator): Promise<void> {
  await expect(img).toHaveCount(1);
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => (el.complete ? el.naturalWidth : 0))).toBeGreaterThan(0);
}

/** IndexedDB（DB 'yaruzo-list'・ストア 'photos'）に保存してある写真の本体の大きさ（バイト数） */
async function fullSize(page: Page, photoId: string): Promise<number> {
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
    const full = rec?.full;
    if (full instanceof ArrayBuffer) return full.byteLength;
    if (full instanceof Blob) return full.size;
    return -1;
  }, photoId);
}

// ---- 確認画面 ----

/** 振り返り（開いている）の「今日やったことをシェア」で確認画面を開く */
async function openShare(page: Page): Promise<Locator> {
  await page.getByTestId('history-share').click();
  const sheet = page.getByTestId('share-sheet');
  await expect(sheet).toBeVisible();
  return sheet;
}

const shareRow = (sheet: Locator, key: string): Locator => sheet.locator(`[data-testid="share-row"][data-key="${key}"]`);
const shareCheck = (sheet: Locator, key: string): Locator => shareRow(sheet, key).getByTestId('share-check');
const sharePhoto = (sheet: Locator, photoId: string): Locator => sheet.locator(`[data-testid="share-photo"][data-photo="${photoId}"]`);
const photoCheck = (sheet: Locator, photoId: string): Locator => sharePhoto(sheet, photoId).getByTestId('share-photo-check');

async function photoOrder(sheet: Locator): Promise<(string | null)[]> {
  return sheet.getByTestId('share-photo').evaluateAll((els) => els.map((el) => el.getAttribute('data-photo')));
}

async function expectPreview(sheet: Locator, text: string): Promise<void> {
  const preview = sheet.getByTestId('share-preview');
  await expect(preview).toBeVisible();
  await expect.poll(() => preview.evaluate((el) => el.textContent)).toBe(text);
}

// ---- #3 写真のある行に写真が並び、✓の写真が本体のまま渡る ----

test.describe('#3 写真のある記録の行に写真が並び、「シェアする」で文章と✓の写真が渡る', () => {
  test('#3 share-photo が並んだ順に出て img が読み込まれ、✓は行と同じ。files は✓の写真だけ・並んだ順・name/type 正しい・size は保存してある本体と同じ', async ({ page }) => {
    await stub(page, { share: 'ok', files: true });
    // 今日：ストレッチ 6:50・9:00、本を読む 7:30、資料を作る（仕事）8:15。確認画面の行の並びは ストレッチ → 本を読む → 資料を作る
    await seed(page, {
      items: [item('a', '本を読む'), item('b', 'ストレッチ'), item('c', '資料を作る', { area: 'work' })],
      logs: [
        log('l1', 'b', 'ストレッチ', iso('2026-12-01T06:50:00+09:00')),
        log('l2', 'a', '本を読む', iso('2026-12-01T07:30:00+09:00')),
        log('l3', 'c', '資料を作る', iso('2026-12-01T08:15:00+09:00')),
        log('l4', 'b', 'ストレッチ', iso('2026-12-01T09:00:00+09:00')),
      ],
    });
    await page.getByTestId('history-open').click();
    // 付ける順は画面の並びと変えておく（並びが付けた順ではなく、行と記録の順になることを確かめるため）
    const p2 = await attachPhoto(page, 'l2', await makeJpeg(page, 800, 600, '#1F7A8C'));
    const p4 = await attachPhoto(page, 'l4', await makeJpeg(page, 600, 800, '#B8860B'));
    const p3 = await attachPhoto(page, 'l3', await makeJpeg(page, 640, 480, '#6A3D9A'));
    const p1 = await attachPhoto(page, 'l1', await makeJpeg(page, 1000, 700, '#2E7D32'));

    const sheet = await openShare(page);

    expect(await photoOrder(sheet)).toEqual([p1, p4, p2, p3]);
    for (const id of [p1, p4, p2, p3]) {
      await expectImageLoaded(sharePhoto(sheet, id).locator('img'));
      await expect(photoCheck(sheet, id)).toHaveAttribute('aria-label', '写真を送る');
    }
    // 写真の✓の最初の状態は行と同じ（仕事の行は shareWorkOn が初期値 false なので外れている）
    await expect(shareCheck(sheet, 'item:b')).toBeChecked();
    await expect(shareCheck(sheet, 'item:a')).toBeChecked();
    await expect(shareCheck(sheet, 'item:c')).not.toBeChecked();
    await expect(photoCheck(sheet, p1)).toBeChecked();
    await expect(photoCheck(sheet, p4)).toBeChecked();
    await expect(photoCheck(sheet, p2)).toBeChecked();
    await expect(photoCheck(sheet, p3)).not.toBeChecked();
    // 文章の見本は写真に関係なく今までどおり
    const text = `今日やったこと（2026/12/1）\n↻ ストレッチ ×2\n↻ 本を読む${FOOTER}`;
    await expectPreview(sheet, text);

    await sheet.getByTestId('share-send').click();

    const sizes = { p1: await fullSize(page, p1), p4: await fullSize(page, p4), p2: await fullSize(page, p2) };
    for (const s of Object.values(sizes)) expect(s).toBeGreaterThan(0); // 前提：本体を読めている
    await expect.poll(() => sharedData(page)).toEqual([
      {
        text,
        files: [
          { name: 'yaruzo-list-1.jpg', type: 'image/jpeg', size: sizes.p1 },
          { name: 'yaruzo-list-2.jpg', type: 'image/jpeg', size: sizes.p4 },
          { name: 'yaruzo-list-3.jpg', type: 'image/jpeg', size: sizes.p2 },
        ],
      },
    ]);
    expect(await copiedText(page)).toEqual([]);
    await expect(page.getByTestId('share-sheet')).toHaveCount(0);
    await expect(page.getByTestId('toast')).toHaveText('シェアしました');
  });
});

// ---- #4 行の✓と写真の✓ ----

test.describe('#4 仕事の行の写真の✓は行の✓に従う', () => {
  test('#4 仕事の行（shareWorkOn: false）の写真は最初は✓が外れていて押せない。行に✓を付けると押せて付いている。行の✓を外すと押せず、文章だけが渡る', async ({ page }) => {
    await stub(page, { share: 'ok', files: true });
    await seed(page, {
      items: [item('w', '資料を作る', { area: 'work' }), item('p', '本を読む')],
      logs: [log('l1', 'w', '資料を作る', iso('2026-12-01T08:00:00+09:00')), log('l2', 'p', '本を読む', iso('2026-12-01T09:00:00+09:00'))],
    });
    await page.getByTestId('history-open').click();
    const pw = await attachPhoto(page, 'l1', await makeJpeg(page, 800, 600));

    const sheet = await openShare(page);
    await expectImageLoaded(sharePhoto(sheet, pw).locator('img'));
    await expect(shareCheck(sheet, 'item:w')).not.toBeChecked();
    await expect(photoCheck(sheet, pw)).not.toBeChecked();
    await expect(photoCheck(sheet, pw)).toBeDisabled();

    await shareCheck(sheet, 'item:w').check();

    await expect(photoCheck(sheet, pw)).toBeEnabled();
    await expect(photoCheck(sheet, pw)).toBeChecked();

    await shareCheck(sheet, 'item:w').uncheck();

    await expect(photoCheck(sheet, pw)).toBeDisabled();
    const text = `今日やったこと（2026/12/1）\n↻ 本を読む${FOOTER}`;
    await expectPreview(sheet, text);

    await sheet.getByTestId('share-send').click();

    // 写真を1枚も送らないときは files を渡さない（キーが text だけ）
    await expect.poll(() => sharedData(page)).toEqual([{ text }]);
    expect(Object.keys((await sharedData(page))[0])).toEqual(['text']);
    await expect(page.getByTestId('toast')).toHaveText('シェアしました');
  });
});

// ---- #5 写真の✓だけを外す ----

test.describe('#5 写真の✓だけを外して送る', () => {
  const data = {
    items: [item('a', '本を読む'), item('b', '散歩する')],
    logs: [log('l1', 'a', '本を読む', iso('2026-12-01T08:00:00+09:00')), log('l2', 'b', '散歩する', iso('2026-12-01T09:00:00+09:00'))],
  };
  const text = `今日やったこと（2026/12/1）\n↻ 本を読む\n↻ 散歩する${FOOTER}`;

  test('#5 写真の✓を1枚だけ外すと、その写真は渡らない（行の✓・見本の文章はそのまま）', async ({ page }) => {
    await stub(page, { share: 'ok', files: true });
    await seed(page, data);
    await page.getByTestId('history-open').click();
    const pa = await attachPhoto(page, 'l1', await makeJpeg(page, 800, 600, '#1F7A8C'));
    const pb = await attachPhoto(page, 'l2', await makeJpeg(page, 600, 800, '#B8860B'));

    const sheet = await openShare(page);
    await expectImageLoaded(sharePhoto(sheet, pa).locator('img'));
    await expectImageLoaded(sharePhoto(sheet, pb).locator('img'));
    await photoCheck(sheet, pa).uncheck();

    await expect(photoCheck(sheet, pa)).not.toBeChecked();
    await expect(shareCheck(sheet, 'item:a')).toBeChecked();
    await expectPreview(sheet, text);

    await sheet.getByTestId('share-send').click();

    const sizeB = await fullSize(page, pb);
    expect(sizeB).toBeGreaterThan(0);
    await expect.poll(() => sharedData(page)).toEqual([{ text, files: [{ name: 'yaruzo-list-1.jpg', type: 'image/jpeg', size: sizeB }] }]);
    await expect(page.getByTestId('toast')).toHaveText('シェアしました');
  });

  test('#5 写真の✓を全部外すと、files を渡さず文章だけが渡る', async ({ page }) => {
    await stub(page, { share: 'ok', files: true });
    await seed(page, data);
    await page.getByTestId('history-open').click();
    const pa = await attachPhoto(page, 'l1', await makeJpeg(page, 800, 600, '#1F7A8C'));
    const pb = await attachPhoto(page, 'l2', await makeJpeg(page, 600, 800, '#B8860B'));

    const sheet = await openShare(page);
    await expectImageLoaded(sharePhoto(sheet, pa).locator('img'));
    await expectImageLoaded(sharePhoto(sheet, pb).locator('img'));
    await photoCheck(sheet, pa).uncheck();
    await photoCheck(sheet, pb).uncheck();
    await expectPreview(sheet, text);

    await sheet.getByTestId('share-send').click();

    await expect.poll(() => sharedData(page)).toEqual([{ text }]);
    expect(Object.keys((await sharedData(page))[0])).toEqual(['text']);
    await expect(page.getByTestId('toast')).toHaveText('シェアしました');
  });
});

// ---- #6 写真を渡せない環境 ----

test.describe('#6 写真を渡せない環境（canShare が false）', () => {
  test('#6 文章だけをコピーして「写真は送れないため、文章だけをコピーしました」。共有メニューは開かず、確認画面は閉じる', async ({ page }) => {
    await stub(page, { share: 'ok', files: false });
    await seed(page, { items: [item('a', '本を読む')], logs: [log('l1', 'a', '本を読む', iso('2026-12-01T09:00:00+09:00'))] });
    await page.getByTestId('history-open').click();
    const pa = await attachPhoto(page, 'l1', await makeJpeg(page, 800, 600));

    const sheet = await openShare(page);
    await expectImageLoaded(sharePhoto(sheet, pa).locator('img'));
    await expect(photoCheck(sheet, pa)).toBeChecked();

    await sheet.getByTestId('share-send').click();

    await expect.poll(() => copiedText(page)).toEqual([`今日やったこと（2026/12/1）\n↻ 本を読む${FOOTER}`]);
    expect(await sharedData(page)).toEqual([]);
    await expect(page.getByTestId('share-sheet')).toHaveCount(0);
    await expect(page.getByTestId('toast')).toHaveText('写真は送れないため、文章だけをコピーしました');
  });
});

// ---- #7 取り消し ----

test.describe('#7 写真付きで共有メニューを閉じただけ（AbortError）', () => {
  test('#7 確認画面は開いたまま・✓もそのまま。トーストもコピーも無い', async ({ page }) => {
    await stub(page, { share: 'abort', files: true });
    await seed(page, { items: [item('a', '本を読む')], logs: [log('l1', 'a', '本を読む', iso('2026-12-01T09:00:00+09:00'))] });
    await page.getByTestId('history-open').click();
    const pa = await attachPhoto(page, 'l1', await makeJpeg(page, 800, 600));

    const sheet = await openShare(page);
    await expectImageLoaded(sharePhoto(sheet, pa).locator('img'));

    await sheet.getByTestId('share-send').click();

    const size = await fullSize(page, pa);
    await expect
      .poll(() => sharedData(page))
      .toEqual([{ text: `今日やったこと（2026/12/1）\n↻ 本を読む${FOOTER}`, files: [{ name: 'yaruzo-list-1.jpg', type: 'image/jpeg', size }] }]);
    await expect(page.getByTestId('share-sheet')).toBeVisible();
    await expect(photoCheck(sheet, pa)).toBeChecked();
    await expect(shareCheck(sheet, 'item:a')).toBeChecked();
    await expect(page.getByTestId('toast')).toHaveCount(0);
    expect(await copiedText(page)).toEqual([]);
  });
});

// ---- #8 写真の枚数の注記 ----

test.describe('#8 写真の枚数の注記（21枚以上のときだけ。境目は単体テストの photoNote）', () => {
  test('#8 ✓を付けた写真が1枚なら、share-photo-note は出ない', async ({ page }) => {
    await stub(page, { share: 'ok', files: true });
    await seed(page, { items: [item('a', '本を読む')], logs: [log('l1', 'a', '本を読む', iso('2026-12-01T09:00:00+09:00'))] });
    await page.getByTestId('history-open').click();
    const pa = await attachPhoto(page, 'l1', await makeJpeg(page, 800, 600));

    const sheet = await openShare(page);
    // 前提：写真は確認画面に出ていて、✓が付いている
    await expectImageLoaded(sharePhoto(sheet, pa).locator('img'));
    await expect(photoCheck(sheet, pa)).toBeChecked();

    await expect(sheet.getByTestId('share-photo-note')).toBeHidden();
  });
});

// ---- #9 写真アプリに保存 ----

test.describe('#9 写真の大きい表示の「写真アプリに保存」', () => {
  const data = { items: [item('a', '本を読む')], logs: [log('l1', 'a', '本を読む', iso('2026-12-01T09:00:00+09:00'))] };

  /** 写真を付けてから読み直し（付けたときのトーストを消すため）、振り返りの行のサムネイルから大きい表示を開く */
  async function openViewer(page: Page): Promise<{ viewer: Locator; photoId: string }> {
    await seed(page, data);
    await page.getByTestId('history-open').click();
    const photoId = await attachPhoto(page, 'l1', await makeJpeg(page, 800, 600));
    await page.reload();
    await page.getByTestId('history-open').click();
    await historyPhoto(page, 'l1').click();
    const viewer = page.getByTestId('photo-viewer');
    await expect(viewer).toBeVisible();
    await expect(page.getByTestId('toast')).toHaveCount(0); // 前提
    return { viewer, photoId };
  }

  test('#9 写真を渡せる環境では、共有メニューに写真1枚（yaruzo-list-2026-12-01.jpg・image/jpeg・本体と同じ大きさ）だけが渡る。トーストは出ず、表示は開いたまま', async ({ page }) => {
    await stub(page, { share: 'ok', files: true });
    const { viewer, photoId } = await openViewer(page);
    const save = viewer.getByTestId('photo-save');
    await expect(save).toHaveText('写真アプリに保存');

    await save.click();

    const size = await fullSize(page, photoId);
    expect(size).toBeGreaterThan(0);
    await expect.poll(() => sharedData(page)).toEqual([{ files: [{ name: 'yaruzo-list-2026-12-01.jpg', type: 'image/jpeg', size }] }]);
    expect(Object.keys((await sharedData(page))[0])).toEqual(['files']);
    // 共有できた（'shared'）ときはトーストを出さない。結果を受け取ったあとまで少し待ってから確かめる
    await page.waitForTimeout(500);
    await expect(page.getByTestId('toast')).toHaveCount(0);
    await expect(page.getByTestId('photo-viewer')).toBeVisible();
  });

  test('#9 写真を渡せない環境（canShare が false）では、yaruzo-list-2026-12-01.jpg としてダウンロードし「写真をダウンロードしました」。表示は開いたまま', async ({ page }) => {
    await stub(page, { share: 'ok', files: false });
    const { viewer, photoId } = await openViewer(page);

    const downloadPromise = page.waitForEvent('download');
    await viewer.getByTestId('photo-save').click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toBe('yaruzo-list-2026-12-01.jpg');
    const body = await readFile(await download.path());
    expect(body.length).toBe(await fullSize(page, photoId));
    expect(await sharedData(page)).toEqual([]);
    await expect(page.getByTestId('toast')).toHaveText('写真をダウンロードしました');
    await expect(page.getByTestId('photo-viewer')).toBeVisible();
  });
});

// ---- #10 項目の文字は HTML として解釈されない ----

test.describe('#10 写真のある記録の項目名は HTML として解釈されない', () => {
  test('#10 HTML のような名前の項目に写真があっても、確認画面にそのままの文字で出て、img[src="x"] もダイアログもできない', async ({ page }) => {
    let dialogs = 0;
    page.on('dialog', async (d) => {
      dialogs++;
      await d.dismiss();
    });
    await stub(page, { share: 'ok', files: true });
    await seed(page, { items: [item('e', EVIL)], logs: [log('l1', 'e', EVIL, iso('2026-12-01T09:00:00+09:00'))] });
    await page.getByTestId('history-open').click();
    const pe = await attachPhoto(page, 'l1', await makeJpeg(page, 800, 600));

    const sheet = await openShare(page);

    await expectImageLoaded(sharePhoto(sheet, pe).locator('img'));
    await expect(shareRow(sheet, 'item:e')).toContainText(EVIL);
    await expectPreview(sheet, `今日やったこと（2026/12/1）\n↻ ${EVIL}${FOOTER}`);
    await expect(page.locator('img[src="x"]')).toHaveCount(0);
    expect(dialogs).toBe(0);
  });
});
