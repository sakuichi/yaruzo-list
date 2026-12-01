import { test, expect, type Locator, type Page } from '@playwright/test';

// 設計 22：シェアの形に「両方」を足し、前回の選択を覚える（決めごと A・B は案1）。
// 承認済みテスト項目 #2〜#7（E2E）。#1（保存データの読み込み）は単体（tests/share-mode-store.test.ts）で確かめる。
// 書き方は e2e/share-card.spec.ts に合わせる。写真は seed したあと、振り返りの記録のシートの log-photo から本当に付ける。
// navigator.share・navigator.canShare・navigator.clipboard は page.addInitScript で差し替え、
// share に渡されたもの（text と、files は name・type・size）を window.__shared に、コピーした文字を window.__copied に控える。
// 時刻は page.clock で日本時間に固定する。2026-12-01 は火曜。1日の区切りは初期値（朝4時）。

test.use({ timezoneId: 'Asia/Tokyo' });

const STORAGE_KEY = 'yaruzo-list:data';
const NOW = new Date('2026-12-01T10:00:00+09:00');
const iso = (s: string): string => new Date(s).toISOString();
const FOOTER = '\n\n#やるぞリスト\nhttps://sakuichi.github.io/yaruzo-list/';
/** 「本を読む」1件の日のシェア文（「文章」と「両方」で渡す文） */
const SHARE_TEXT = `今日やったこと（2026/12/1）\n↻ 本を読む${FOOTER}`;
const CARD_NAME = 'yaruzo-list-2026-12-01.png';
const NOTE = '写真はカードのあとに別の画像として送ります';

type Mode = 'text' | 'image' | 'both';

// ---- 共有メニュー・クリップボードの差し替え ----

type StubOpts = {
  /** ok：成功する。abort：控えたうえで AbortError で失敗する（共有メニューを閉じただけ）。notallowed：控えたうえで NotAllowedError で失敗する */
  share: 'ok' | 'abort' | 'notallowed';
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
        if (opts.share === 'notallowed') throw new DOMException('no activation', 'NotAllowedError');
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

/** 「本を読む」を今日1回やった日 */
const DATA = { items: [item('a', '本を読む')], logs: [log('l1', 'a', '本を読む', iso('2026-12-01T09:00:00+09:00'))] };

const savedData = async (page: Page) =>
  JSON.parse((await page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY)) as string) as { logs: { id: string; photoId?: string }[]; prefs: Record<string, unknown> };
const savedShareMode = async (page: Page): Promise<unknown> => (await savedData(page)).prefs.shareMode;

// ---- 写真（e2e/share-card.spec.ts と同じ作り方・付け方） ----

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

/** 文章の見本が見えていて、中身が text と同じ */
async function expectPreview(sheet: Locator, text: string): Promise<void> {
  const preview = sheet.getByTestId('share-preview');
  await expect(preview).toBeVisible();
  await expect.poll(() => preview.evaluate((el) => el.textContent)).toBe(text);
}

/** 選ばれている形が mode だけ（aria-pressed が true なのは1つ） */
async function expectSelected(sheet: Locator, mode: Mode): Promise<void> {
  for (const m of ['text', 'image', 'both'] as const) {
    await expect(sheet.getByTestId(`share-mode-${m}`)).toHaveAttribute('aria-pressed', m === mode ? 'true' : 'false');
  }
}

/** 形を切り替える（画像・両方はカードの見本が読み込まれるまで待つ） */
async function choose(sheet: Locator, mode: Mode): Promise<void> {
  await sheet.getByTestId(`share-mode-${mode}`).click();
  await expectSelected(sheet, mode);
  if (mode !== 'text') await expectCardLoaded(sheet);
}

/** 「シェアする」が押せるようになってから押す（描いているあいだは押せない） */
async function send(sheet: Locator): Promise<void> {
  const btn = sheet.getByTestId('share-send');
  await expect(btn).toBeEnabled();
  await btn.click();
}

/** × で閉じる */
async function close(page: Page, sheet: Locator): Promise<void> {
  await sheet.getByTestId('share-close').click();
  await expect(page.getByTestId('share-sheet')).toHaveCount(0);
}

// ---- #2 切り替えが3つ・「両方」の見本 ----

test.describe('#2 切り替えが「文章｜画像｜両方」の3つ。「両方」では文章と画像の見本が両方見える', () => {
  test('#2 share-mode（role=group）に「文章」「画像」「両方」の3つ。最初は文章。「両方」で share-preview（シェア文）と share-card（1080×1350）が両方見える', async ({ page }) => {
    await stub(page, { share: 'ok', files: true });
    await seed(page, DATA);

    const sheet = await openShare(page);

    const mode = sheet.getByTestId('share-mode');
    await expect(mode).toHaveAttribute('role', 'group');
    await expect(mode.getByRole('button')).toHaveCount(3);
    await expect(mode.getByRole('button')).toHaveText(['文章', '画像', '両方']);
    await expect(mode.getByTestId('share-mode-text')).toHaveText('文章');
    await expect(mode.getByTestId('share-mode-image')).toHaveText('画像');
    await expect(mode.getByTestId('share-mode-both')).toHaveText('両方');
    // 保存データに shareMode が無い（初めて）ので文章
    await expectSelected(sheet, 'text');
    await expectPreview(sheet, SHARE_TEXT);
    await expect(sheet.getByTestId('share-card')).toBeHidden();

    await choose(sheet, 'both');

    await expectSelected(sheet, 'both');
    await expectCardLoaded(sheet);
    await expectPreview(sheet, SHARE_TEXT);
  });
});

// ---- #3 「両方」で「シェアする」 ----

test.describe('#3 「両方」で「シェアする」（text はシェア文、files はカードと✓の写真）', () => {
  test('#3 写真の無い記録：text はシェア文そのもの、files は [カードの png]。確認画面は閉じ「シェアしました」', async ({ page }) => {
    await stub(page, { share: 'ok', files: true });
    await seed(page, DATA);
    const sheet = await openShare(page);
    await choose(sheet, 'both');

    await send(sheet);

    await expect.poll(async () => (await sharedData(page)).map(withoutCardSize)).toEqual([
      { text: SHARE_TEXT, files: [{ name: CARD_NAME, type: 'image/png', hasBody: true }] },
    ]);
    await expect(page.getByTestId('share-sheet')).toHaveCount(0);
    await expect(page.getByTestId('toast')).toHaveText('シェアしました');
  });

  test('#3 写真のある記録：share-card-note が出て、text はシェア文、files は [カードの png, 写真の jpg]。「シェアしました」', async ({ page }) => {
    await stub(page, { share: 'ok', files: true });
    await seed(page, DATA);
    await page.getByTestId('history-open').click();
    const pa = await attachPhoto(page, 'l1', await makeJpeg(page, 800, 600));

    const sheet = await openShare(page);
    await expect(photoCheck(sheet, pa)).toBeChecked(); // 前提
    await choose(sheet, 'both');

    await expect(sheet.getByTestId('share-card-note')).toBeVisible();
    await expect(sheet.getByTestId('share-card-note')).toHaveText(NOTE);
    await expectPreview(sheet, SHARE_TEXT);

    await send(sheet);

    const size = await fullSize(page, pa);
    expect(size).toBeGreaterThan(0); // 前提：本体を読めている
    await expect.poll(async () => (await sharedData(page)).map(withoutCardSize)).toEqual([
      {
        text: SHARE_TEXT,
        files: [
          { name: CARD_NAME, type: 'image/png', hasBody: true },
          { name: 'yaruzo-list-1.jpg', type: 'image/jpeg', size },
        ],
      },
    ]);
    await expect(page.getByTestId('share-sheet')).toHaveCount(0);
    await expect(page.getByTestId('toast')).toHaveText('シェアしました');
  });
});

// ---- #4 シェアできたら形を覚える ----

test.describe('#4 シェアできたら、そのときの形を覚える（次に開くとその形が選ばれている）', () => {
  test('#4 「画像」でシェアできたら prefs.shareMode が image になり、閉じて開き直すと「画像」が選ばれている（カードの見本が出て、文章の見本は出ない）', async ({ page }) => {
    await stub(page, { share: 'ok', files: true });
    await seed(page, DATA);
    let sheet = await openShare(page);
    await choose(sheet, 'image');

    await send(sheet);

    await expect(page.getByTestId('toast')).toHaveText('シェアしました');
    await expect(page.getByTestId('share-sheet')).toHaveCount(0);
    await expect.poll(() => savedShareMode(page)).toBe('image');

    sheet = await openShare(page);

    await expectSelected(sheet, 'image');
    await expectCardLoaded(sheet);
    await expect(sheet.getByTestId('share-preview')).toBeHidden();
  });

  test('#4 「両方」でシェアできたら prefs.shareMode が both になり、閉じて開き直すと「両方」が選ばれている（見本は両方見える）', async ({ page }) => {
    await stub(page, { share: 'ok', files: true });
    await seed(page, DATA);
    let sheet = await openShare(page);
    await choose(sheet, 'both');

    await send(sheet);

    await expect(page.getByTestId('toast')).toHaveText('シェアしました');
    await expect(page.getByTestId('share-sheet')).toHaveCount(0);
    await expect.poll(() => savedShareMode(page)).toBe('both');

    sheet = await openShare(page);

    await expectSelected(sheet, 'both');
    await expectCardLoaded(sheet);
    await expectPreview(sheet, SHARE_TEXT);
  });

  test('#4 前回が「両方」でも、「文章」でシェアすれば prefs.shareMode は text に戻り、開き直すと「文章」が選ばれている', async ({ page }) => {
    await stub(page, { share: 'ok', files: true });
    await seed(page, { ...DATA, prefs: { shareMode: 'both' } });
    let sheet = await openShare(page);
    await expectSelected(sheet, 'both'); // 前提
    await choose(sheet, 'text');

    await send(sheet);

    await expect(page.getByTestId('toast')).toHaveText('シェアしました');
    await expect(page.getByTestId('share-sheet')).toHaveCount(0);
    await expect.poll(async () => (await sharedData(page)).length).toBe(1); // 前提：文章でシェアした
    await expect.poll(() => savedShareMode(page)).toBe('text');

    sheet = await openShare(page);

    await expectSelected(sheet, 'text');
    await expectPreview(sheet, SHARE_TEXT);
    await expect(sheet.getByTestId('share-card')).toBeHidden();
  });
});

// ---- #5 シェアできなかったときは覚えない ----

test.describe('#5 切り替えただけ・取り消し・失敗では、shareMode は変わらない（開き直すと前の形のまま）', () => {
  test('#5 前回「画像」で、「両方」に切り替えただけで × で閉じる → shareMode は image のまま。開き直すと「画像」', async ({ page }) => {
    await stub(page, { share: 'ok', files: true });
    await seed(page, { ...DATA, prefs: { shareMode: 'image' } });
    let sheet = await openShare(page);
    await expectSelected(sheet, 'image'); // 前提
    await choose(sheet, 'both');

    await close(page, sheet);

    await page.waitForTimeout(300);
    expect(await sharedData(page)).toEqual([]);
    expect(await savedShareMode(page)).toBe('image');

    sheet = await openShare(page);

    await expectSelected(sheet, 'image');
    await expectCardLoaded(sheet);
    await expect(sheet.getByTestId('share-preview')).toBeHidden();
  });

  test('#5 前回「両方」で、「画像」にして共有メニューを取り消す（AbortError）→ 開いたまま。shareMode は both のまま。閉じて開き直すと「両方」', async ({ page }) => {
    await stub(page, { share: 'abort', files: true });
    await seed(page, { ...DATA, prefs: { shareMode: 'both' } });
    let sheet = await openShare(page);
    await expectSelected(sheet, 'both'); // 前提
    await choose(sheet, 'image');

    await send(sheet);

    await expect.poll(async () => (await sharedData(page)).length).toBe(1); // 前提：共有メニューは呼ばれた
    await page.waitForTimeout(300);
    await expect(page.getByTestId('share-sheet')).toBeVisible();
    await expect(page.getByTestId('toast')).toHaveCount(0);
    expect(await savedShareMode(page)).toBe('both');

    await close(page, sheet);
    sheet = await openShare(page);

    await expectSelected(sheet, 'both');
    expect(await savedShareMode(page)).toBe('both');
  });

  test('#5 前回「文章」で、「両方」にして共有メニューが失敗する（NotAllowedError）→ 開いたまま share-card-error。shareMode は text のまま。閉じて開き直すと「文章」', async ({ page }) => {
    await stub(page, { share: 'notallowed', files: true });
    await seed(page, { ...DATA, prefs: { shareMode: 'text' } });
    let sheet = await openShare(page);
    await expectSelected(sheet, 'text'); // 前提
    await choose(sheet, 'both');
    let downloads = 0;
    page.on('download', () => downloads++);

    await send(sheet);

    await expect(sheet.getByTestId('share-card-error')).toHaveText('共有メニューを開けませんでした。もう一度「シェアする」を押してください');
    await expect(page.getByTestId('share-sheet')).toBeVisible();
    await page.waitForTimeout(300);
    expect(downloads).toBe(0);
    await expect(page.getByTestId('toast')).toHaveCount(0);
    expect(await savedShareMode(page)).toBe('text');

    await close(page, sheet);
    sheet = await openShare(page);

    await expectSelected(sheet, 'text');
    expect(await savedShareMode(page)).toBe('text');
  });
});

// ---- #6 「両方」で画像を渡せない環境 ----

test.describe('#6 「両方」で画像を渡せない環境（canShare が false）', () => {
  test('#6 カードを yaruzo-list-2026-12-01.png としてダウンロードし、シェア文をコピーして「画像をダウンロードし、文章をコピーしました」。確認画面は閉じ、shareMode は both', async ({ page }) => {
    await stub(page, { share: 'ok', files: false });
    await seed(page, DATA);
    const sheet = await openShare(page);
    await choose(sheet, 'both');

    const downloadPromise = page.waitForEvent('download');
    await send(sheet);
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toBe(CARD_NAME);
    await expect.poll(() => copiedText(page)).toEqual([SHARE_TEXT]);
    expect(await sharedData(page)).toEqual([]);
    await expect(page.getByTestId('toast')).toHaveText('画像をダウンロードし、文章をコピーしました');
    await expect(page.getByTestId('share-sheet')).toHaveCount(0);
    await expect.poll(() => savedShareMode(page)).toBe('both');
  });
});

// ---- #7 保存データが「両方」 ----

test.describe('#7 保存データの prefs.shareMode が both なら、開いたときに「両方」', () => {
  test('#7 開いたときに「両方」が選ばれていて、share-preview（シェア文）と share-card（1080×1350）が両方見える', async ({ page }) => {
    await stub(page, { share: 'ok', files: true });
    await seed(page, { ...DATA, prefs: { shareMode: 'both' } });

    const sheet = await openShare(page);

    await expectSelected(sheet, 'both');
    await expectCardLoaded(sheet);
    await expectPreview(sheet, SHARE_TEXT);
  });
});
