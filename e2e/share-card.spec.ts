import { readFile } from 'node:fs/promises';
import { test, expect, type Locator, type Page } from '@playwright/test';

// 設計 21：段階8-2b 画像カードでシェア（要件 S-6。決めごと F〜I は案1）。
// 文章／画像の選択を覚えない決めごと D は、設計 22 で「シェアできたときだけ覚える（切り替えただけでは覚えない）」に変わった（#4 を合わせて直した）。
// 承認済みテスト項目 #4〜#9（E2E）。カードに載せる文字の中身は単体（tests/share-card.test.ts）で確かめる。
// 写真は seed したあと、振り返りの記録のシートの log-photo から本当に付ける（e2e/share-photos.spec.ts と同じやり方）。
// navigator.share・navigator.canShare・navigator.clipboard は page.addInitScript で差し替え、
// share に渡されたもの（text と、files は name・type・size）を window.__shared に控える。
// 時刻は page.clock で日本時間に固定する。2026-12-01 は火曜。1日の区切りは初期値（朝4時）。

test.use({ timezoneId: 'Asia/Tokyo' });

const STORAGE_KEY = 'yaruzo-list:data';
const NOW = new Date('2026-12-01T10:00:00+09:00');
const iso = (s: string): string => new Date(s).toISOString();
/** 画像カードと一緒に渡す文（決めごと H） */
const CARD_TEXT = '#やるぞリスト\nhttps://sakuichi.github.io/yaruzo-list/';
const CARD_NAME = 'yaruzo-list-2026-12-01.png';
const NOTE = '写真はカードのあとに別の画像として送ります';

// ---- 共有メニュー・クリップボードの差し替え ----

type StubOpts = {
  /** ok：成功する。abort：控えたうえで AbortError で失敗する（共有メニューを閉じただけ） */
  share: 'ok' | 'abort';
  /** canShare に画像（files）を渡したときの答え。false なら「画像を渡せない環境」 */
  files: boolean;
};
type SharedFile = { name: string; type: string; size: number };
type Shared = { text?: string; files?: SharedFile[] | null };

async function stub(page: Page, opts: StubOpts): Promise<void> {
  await page.addInitScript((opts: StubOpts) => {
    const w = window as unknown as { __shared: unknown[]; __copied: string[] };
    w.__shared = [];
    w.__copied = [];
    /** 渡されたものを、持っているキーのまま控える（files は name・type・size だけ） */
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

/** 控えた share の1回分を、カード（files[0]）の size だけ「0より大きいか」に置きかえて比べやすくする */
const withoutCardSize = (s: Shared) => ({
  text: s.text,
  files: (s.files ?? []).map((f, i) => (i === 0 ? { name: f.name, type: f.type, hasBody: f.size > 0 } : f)),
});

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

// ---- 写真（e2e/share-photos.spec.ts と同じ作り方・付け方） ----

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

/** 振り返りを開き、「今日やったことをシェア」で確認画面を開く（振り返りが開いていればそのまま押す） */
async function openShare(page: Page): Promise<Locator> {
  if (!(await page.getByTestId('history-share').isVisible())) await page.getByTestId('history-open').click();
  await page.getByTestId('history-share').click();
  const sheet = page.getByTestId('share-sheet');
  await expect(sheet).toBeVisible();
  return sheet;
}

const shareRow = (sheet: Locator, key: string): Locator => sheet.locator(`[data-testid="share-row"][data-key="${key}"]`);
const shareCheck = (sheet: Locator, key: string): Locator => shareRow(sheet, key).getByTestId('share-check');
const sharePhoto = (sheet: Locator, photoId: string): Locator => sheet.locator(`[data-testid="share-photo"][data-photo="${photoId}"]`);
const photoCheck = (sheet: Locator, photoId: string): Locator => sharePhoto(sheet, photoId).getByTestId('share-photo-check');

/** 画像カードの見本が描き終わって読み込まれた（naturalWidth・naturalHeight を返す） */
async function cardSize(card: Locator): Promise<{ w: number; h: number }> {
  return card.evaluate((el: HTMLImageElement) => (el.complete ? { w: el.naturalWidth, h: el.naturalHeight } : { w: 0, h: 0 }));
}
async function expectCardLoaded(sheet: Locator): Promise<Locator> {
  const card = sheet.getByTestId('share-card');
  await expect(card).toBeVisible();
  await expect.poll(() => cardSize(card)).toEqual({ w: 1080, h: 1350 });
  return card;
}

/** 「画像」に切り替えて、見本が読み込まれるまで待つ */
async function toImage(sheet: Locator): Promise<Locator> {
  await sheet.getByTestId('share-mode-image').click();
  return expectCardLoaded(sheet);
}

/** 「シェアする」が押せるようになってから押す（描いているあいだは押せない） */
async function send(sheet: Locator): Promise<void> {
  const btn = sheet.getByTestId('share-send');
  await expect(btn).toBeEnabled();
  await btn.click();
}

// ---- #4 文章／画像の切り替え ----

test.describe('#4 文章／画像の切り替え（初めて開いたときは文章。切り替えただけでは覚えない）', () => {
  test('#4 開いたときは文章。「画像」で share-card が 1080×1350 で読み込まれ見本の文章は消える。「文章」に戻すと見本が見える。シェアしていなければ、開き直しても前の形（文章）のまま', async ({ page }) => {
    await stub(page, { share: 'ok', files: true });
    await seed(page, { items: [item('a', '本を読む')], logs: [log('l1', 'a', '本を読む', iso('2026-12-01T09:00:00+09:00'))] });

    let sheet = await openShare(page);
    const mode = sheet.getByTestId('share-mode');
    await expect(mode).toHaveAttribute('role', 'group');
    await expect(mode.getByTestId('share-mode-text')).toHaveText('文章');
    await expect(mode.getByTestId('share-mode-image')).toHaveText('画像');
    await expect(sheet.getByTestId('share-mode-text')).toHaveAttribute('aria-pressed', 'true');
    await expect(sheet.getByTestId('share-mode-image')).toHaveAttribute('aria-pressed', 'false');
    await expect(sheet.getByTestId('share-preview')).toBeVisible();
    await expect(sheet.getByTestId('share-card')).toBeHidden();

    await toImage(sheet);

    await expect(sheet.getByTestId('share-mode-image')).toHaveAttribute('aria-pressed', 'true');
    await expect(sheet.getByTestId('share-mode-text')).toHaveAttribute('aria-pressed', 'false');
    await expect(sheet.getByTestId('share-preview')).toBeHidden();

    await sheet.getByTestId('share-mode-text').click();

    await expect(sheet.getByTestId('share-mode-text')).toHaveAttribute('aria-pressed', 'true');
    await expect(sheet.getByTestId('share-mode-image')).toHaveAttribute('aria-pressed', 'false');
    await expect(sheet.getByTestId('share-preview')).toBeVisible();
    await expect(sheet.getByTestId('share-card')).toBeHidden();

    // 画像に切り替えただけで（シェアせずに）閉じて、開き直す。切り替えただけでは覚えないので、前の形（文章）のまま（設計 22 の決めごと A）
    await toImage(sheet);
    await sheet.getByTestId('share-close').click();
    await expect(page.getByTestId('share-sheet')).toHaveCount(0);
    sheet = await openShare(page);

    await expect(sheet.getByTestId('share-mode-text')).toHaveAttribute('aria-pressed', 'true');
    await expect(sheet.getByTestId('share-mode-image')).toHaveAttribute('aria-pressed', 'false');
    await expect(sheet.getByTestId('share-preview')).toBeVisible();
    await expect(sheet.getByTestId('share-card')).toBeHidden();
  });
});

// ---- #5 画像で「シェアする」（写真なし） ----

test.describe('#5 画像で「シェアする」（写真の無いとき）', () => {
  test('#5 share に渡るのは text「#やるぞリスト\\nURL」と files [カードの png 1枚]。確認画面は閉じ「シェアしました」', async ({ page }) => {
    await stub(page, { share: 'ok', files: true });
    await seed(page, { items: [item('a', '本を読む')], logs: [log('l1', 'a', '本を読む', iso('2026-12-01T09:00:00+09:00'))] });
    const sheet = await openShare(page);
    await toImage(sheet);

    await send(sheet);

    await expect.poll(async () => (await sharedData(page)).map(withoutCardSize)).toEqual([
      { text: CARD_TEXT, files: [{ name: CARD_NAME, type: 'image/png', hasBody: true }] },
    ]);
    await expect(page.getByTestId('share-sheet')).toHaveCount(0);
    await expect(page.getByTestId('toast')).toHaveText('シェアしました');
  });
});

// ---- #6 写真のある記録で画像にする ----

test.describe('#6 写真のある記録で画像にする（カードのあとに✓の写真を別の画像として渡す）', () => {
  const data = { items: [item('a', '本を読む')], logs: [log('l1', 'a', '本を読む', iso('2026-12-01T09:00:00+09:00'))] };

  test('#6 ✓の写真があると share-card-note「写真はカードのあとに別の画像として送ります」が出て、files は [カード png, 写真 jpg]', async ({ page }) => {
    await stub(page, { share: 'ok', files: true });
    await seed(page, data);
    await page.getByTestId('history-open').click();
    const pa = await attachPhoto(page, 'l1', await makeJpeg(page, 800, 600));

    const sheet = await openShare(page);
    await expect(photoCheck(sheet, pa)).toBeChecked(); // 前提
    await toImage(sheet);

    await expect(sheet.getByTestId('share-card-note')).toBeVisible();
    await expect(sheet.getByTestId('share-card-note')).toHaveText(NOTE);

    await send(sheet);

    const size = await fullSize(page, pa);
    expect(size).toBeGreaterThan(0); // 前提：本体を読めている
    await expect.poll(async () => (await sharedData(page)).map(withoutCardSize)).toEqual([
      {
        text: CARD_TEXT,
        files: [
          { name: CARD_NAME, type: 'image/png', hasBody: true },
          { name: 'yaruzo-list-1.jpg', type: 'image/jpeg', size },
        ],
      },
    ]);
    await expect(page.getByTestId('toast')).toHaveText('シェアしました');
  });

  test('#6 写真の✓を外すと share-card-note が消え、files は [カード png] だけ', async ({ page }) => {
    await stub(page, { share: 'ok', files: true });
    await seed(page, data);
    await page.getByTestId('history-open').click();
    const pa = await attachPhoto(page, 'l1', await makeJpeg(page, 800, 600));

    const sheet = await openShare(page);
    await toImage(sheet);
    await expect(sheet.getByTestId('share-card-note')).toBeVisible(); // 前提

    await photoCheck(sheet, pa).uncheck();

    await expect(sheet.getByTestId('share-card-note')).toBeHidden();
    await expectCardLoaded(sheet);

    await send(sheet);

    await expect.poll(async () => (await sharedData(page)).map(withoutCardSize)).toEqual([
      { text: CARD_TEXT, files: [{ name: CARD_NAME, type: 'image/png', hasBody: true }] },
    ]);
    await expect(page.getByTestId('toast')).toHaveText('シェアしました');
  });
});

// ---- #7 画像を渡せない環境 ----

test.describe('#7 画像を渡せない環境（canShare が false）', () => {
  test('#7 カードの PNG（1080×1350）を yaruzo-list-2026-12-01.png としてダウンロードし「画像をダウンロードしました」。共有メニューは開かず、確認画面は閉じる', async ({ page }) => {
    await stub(page, { share: 'ok', files: false });
    await seed(page, { items: [item('a', '本を読む')], logs: [log('l1', 'a', '本を読む', iso('2026-12-01T09:00:00+09:00'))] });
    const sheet = await openShare(page);
    await toImage(sheet);

    const downloadPromise = page.waitForEvent('download');
    await send(sheet);
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toBe(CARD_NAME);
    // 中身は PNG（先頭8バイトの印）で、IHDR の幅・高さが 1080×1350
    const body = await readFile(await download.path());
    expect([...body.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(body.readUInt32BE(16)).toBe(1080);
    expect(body.readUInt32BE(20)).toBe(1350);
    expect(await sharedData(page)).toEqual([]);
    await expect(page.getByTestId('toast')).toHaveText('画像をダウンロードしました');
    await expect(page.getByTestId('share-sheet')).toHaveCount(0);
  });
});

// ---- #8 shareWorkOn・取り消し ----

test.describe('#8 画像でシェアしたときの shareWorkOn と、取り消し（AbortError）', () => {
  const data = {
    items: [item('w', '資料を作る', { area: 'work' }), item('p', '本を読む')],
    logs: [log('l1', 'w', '資料を作る', iso('2026-12-01T08:00:00+09:00')), log('l2', 'p', '本を読む', iso('2026-12-01T09:00:00+09:00'))],
  };

  test('#8 仕事の行に✓を付けて画像でシェアすると、shareWorkOn が true になる', async ({ page }) => {
    await stub(page, { share: 'ok', files: true });
    await seed(page, data);
    const sheet = await openShare(page);
    await expect(shareCheck(sheet, 'item:w')).not.toBeChecked(); // 前提：shareWorkOn は初期値 false
    await shareCheck(sheet, 'item:w').check();
    await toImage(sheet);

    await send(sheet);

    await expect(page.getByTestId('toast')).toHaveText('シェアしました');
    await expect.poll(async () => (await savedData(page)).prefs.shareWorkOn).toBe(true);
  });

  test('#8 画像で共有メニューを閉じただけ（AbortError）なら、確認画面は開いたまま・画像のまま。トーストは出ない', async ({ page }) => {
    await stub(page, { share: 'abort', files: true });
    await seed(page, data);
    const sheet = await openShare(page);
    await toImage(sheet);

    await send(sheet);

    await expect.poll(async () => (await sharedData(page)).map(withoutCardSize)).toEqual([
      { text: CARD_TEXT, files: [{ name: CARD_NAME, type: 'image/png', hasBody: true }] },
    ]);
    await expect(page.getByTestId('share-sheet')).toBeVisible();
    await expect(sheet.getByTestId('share-mode-image')).toHaveAttribute('aria-pressed', 'true');
    await expect(sheet.getByTestId('share-card')).toBeVisible();
    await expect(page.getByTestId('toast')).toHaveCount(0);
  });
});

// ---- #9 カードの中身（描けていること・描き直し） ----

test.describe('#9 画像カードの見本は描けていて、✓を変えると描き直される', () => {
  test('#9 見本の画像を canvas に描くと色の付いた画素があり（真っ白でない）、行の✓を外すと img の src が変わる', async ({ page }) => {
    await stub(page, { share: 'ok', files: true });
    await seed(page, {
      items: [item('a', '本を読む'), item('b', 'ストレッチ')],
      logs: [log('l1', 'a', '本を読む', iso('2026-12-01T08:00:00+09:00')), log('l2', 'b', 'ストレッチ', iso('2026-12-01T09:00:00+09:00'))],
    });
    const sheet = await openShare(page);
    const card = await toImage(sheet);

    // 色の付いた画素（不透明で、RGB の最大と最小の差が 40 以上）を数える
    const colored = await card.evaluate((el: HTMLImageElement) => {
      const c = document.createElement('canvas');
      c.width = el.naturalWidth;
      c.height = el.naturalHeight;
      const ctx = c.getContext('2d') as CanvasRenderingContext2D;
      ctx.drawImage(el, 0, 0);
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 255 && Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) >= 40) n++;
      }
      return n;
    });
    expect(colored).toBeGreaterThan(0);

    const before = await card.getAttribute('src');
    expect(before).toBeTruthy();

    await shareCheck(sheet, 'item:b').uncheck();

    await expect.poll(() => card.getAttribute('src')).not.toBe(before);
    await expectCardLoaded(sheet);
  });
});
