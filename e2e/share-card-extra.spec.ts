import { test, expect, type Page } from '@playwright/test';

// 段階8-2b 画像カードの追加ケース（test-writer の提案から 2026-12-01 に足した分）。
// E1 カードの画像の代わりの文（alt）に、載せた文字（見出し・日付・✓の行・今日の積み上げ・連続日数）が入る。読み上げ用で、統計の渡し方もここで確かめる
//    今日の積み上げは✓の行の記録だけ（レビューの指摘・2026-12-01 ユーザーの決定で「今日の記録すべて」から変更）
// E2 画像にしたまま✓を0件にすると「シェアする」を押せない
// E3 画像で共有メニューが AbortError 以外で失敗したら、開いたまま「もう一度押して」と出す（ダウンロードに切り替えない。2026-12-01 ユーザーの決定で変更）
// E5 画像を渡せない環境で✓の写真があれば、カードだけダウンロードして「写真は入っていません」と伝える（2026-12-01 ユーザーの決定）
// E6 カードを描けなかったら、そう伝えて「シェアする」は押せない（文章には戻せる）
// E4 HTML のような項目名・長い項目名でも、要素やダイアログにならず、alt にはそのままの文字で入る

test.use({ timezoneId: 'Asia/Tokyo' });

const STORAGE_KEY = 'yaruzo-list:data';

async function stub(page: Page, share: 'ok' | 'notallowed'): Promise<void> {
  await page.addInitScript((share: string) => {
    const w = window as unknown as { __shared: unknown[] };
    w.__shared = [];
    Object.defineProperty(Navigator.prototype, 'canShare', { configurable: true, writable: true, value: () => true });
    Object.defineProperty(Navigator.prototype, 'share', {
      configurable: true,
      writable: true,
      value: async (data: ShareData) => {
        w.__shared.push(Object.keys(data).sort());
        if (share === 'notallowed') throw new DOMException('no activation', 'NotAllowedError');
      },
    });
  }, share);
}

async function seed(page: Page, items: object[], logs: object[], days: string[]): Promise<void> {
  await page.clock.setFixedTime(new Date('2026-12-01T10:00:00+09:00'));
  await page.goto('./');
  await page.evaluate(
    ({ key, items, logs, days }) =>
      localStorage.setItem(key, JSON.stringify({ version: 1, items, logs, visit: { days }, prefs: { tutorialDone: true, checkHintDone: true } })),
    { key: STORAGE_KEY, items, logs, days },
  );
  await page.reload();
}

const item = (id: string, title: string, over: object = {}) => ({ id, title, tags: [], area: 'private', size: 'short', active: true, createdAt: '2026-11-01T01:00:00.000Z', when: 'any', ...over });
const log = (id: string, itemId: string, title: string, doneAt: string, over: object = {}) => ({ id, itemId, titleSnapshot: title, size: 'short', doneAt, kind: 'repeat', ...over });

async function openCard(page: Page) {
  await page.getByTestId('history-open').click();
  await page.getByTestId('history-share').click();
  const sheet = page.getByTestId('share-sheet');
  await sheet.getByTestId('share-mode-image').click();
  await expect(sheet.getByTestId('share-card')).toBeVisible();
  await expect.poll(() => sheet.getByTestId('share-card').evaluate((el: HTMLImageElement) => (el.complete ? el.naturalWidth : 0))).toBe(1080);
  return sheet;
}

test('E1 alt に見出し・日付・✓の行・積み上げ・連続日数が入る。積み上げは✓の行の記録だけ（最初は5分、仕事に✓で5分＋45分）。✓の無い行・昨日の記録は入らない', async ({ page }) => {
  await stub(page, 'ok');
  await seed(
    page,
    [item('a', '本を読む'), item('w', '資料を作る', { area: 'work', size: 'long', minutes: 45 })],
    [
      log('l0', 'a', '本を読む', '2026-11-30T03:00:00.000Z'),
      log('l1', 'a', '本を読む', '2026-12-01T00:00:00.000Z'),
      log('l2', 'w', '資料を作る', '2026-12-01T00:30:00.000Z', { size: 'long', minutes: 45 }),
    ],
    ['2026-11-29', '2026-11-30', '2026-12-01'],
  );
  const sheet = await openCard(page);
  const alt = (await sheet.getByTestId('share-card').getAttribute('alt')) ?? '';
  expect(alt).toContain('今日やったこと');
  expect(alt).toContain('2026/12/1');
  expect(alt).toContain('↻ 本を読む');
  expect(alt).toContain('今日 5分・連続3日目');
  expect(alt).not.toContain('資料を作る'); // 仕事の行は最初は✓が外れている
  // ✓を付けると alt にも入り、積み上げにも足される
  await sheet.locator('[data-testid="share-row"][data-key="item:w"] [data-testid="share-check"]').check();
  await expect.poll(async () => (await sheet.getByTestId('share-card').getAttribute('alt')) ?? '').toContain('↻ 資料を作る');
  expect(await sheet.getByTestId('share-card').getAttribute('alt')).toContain('今日 50分・連続3日目');
});

test('E2 画像にしたまま✓を0件にすると「シェアする」を押せない', async ({ page }) => {
  await stub(page, 'ok');
  await seed(page, [item('a', '本を読む')], [log('l1', 'a', '本を読む', '2026-12-01T00:00:00.000Z')], ['2026-12-01']);
  const sheet = await openCard(page);
  await sheet.getByTestId('share-check').uncheck();
  await expect(sheet.getByTestId('share-send')).toBeDisabled();
});

test('E3 画像で共有メニューが NotAllowedError で失敗したら、ダウンロードせず開いたまま「もう一度…」。shareWorkOn は変えない', async ({ page }) => {
  await stub(page, 'notallowed');
  await seed(page, [item('w', '資料を作る', { area: 'work' })], [log('l1', 'w', '資料を作る', '2026-12-01T00:00:00.000Z')], ['2026-12-01']);
  const sheet = await openCard(page);
  await sheet.getByTestId('share-check').check();
  await expect(sheet.getByTestId('share-send')).toBeEnabled();
  let downloads = 0;
  page.on('download', () => downloads++);
  await sheet.getByTestId('share-send').click();
  await expect(sheet.getByTestId('share-card-error')).toHaveText('共有メニューを開けませんでした。もう一度「シェアする」を押してください');
  await expect(page.getByTestId('share-sheet')).toBeVisible();
  await page.waitForTimeout(300);
  expect(downloads).toBe(0);
  await expect(page.getByTestId('toast')).toHaveCount(0);
  const prefs = (JSON.parse((await page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY)) as string) as { prefs: Record<string, unknown> }).prefs;
  expect(prefs.shareWorkOn).not.toBe(true);
});

test('E5 画像を渡せない環境で✓の写真があれば、カードだけダウンロードして「写真は入っていません」と伝える', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'canShare', { configurable: true, writable: true, value: (d?: ShareData) => !(d?.files && d.files.length > 0) });
    Object.defineProperty(Navigator.prototype, 'share', { configurable: true, writable: true, value: async () => undefined });
  });
  await seed(page, [item('a', '本を読む')], [log('l1', 'a', '本を読む', '2026-12-01T00:00:00.000Z')], ['2026-12-01']);
  // 写真を付ける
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
  await page.getByTestId('history-share').click();
  const sheet = page.getByTestId('share-sheet');
  await expect(sheet.getByTestId('share-photo-check')).toBeChecked();
  await sheet.getByTestId('share-mode-image').click();
  await expect(sheet.getByTestId('share-send')).toBeEnabled();
  const download = page.waitForEvent('download');
  await sheet.getByTestId('share-send').click();
  expect((await download).suggestedFilename()).toBe('yaruzo-list-2026-12-01.png');
  await expect(page.getByTestId('toast')).toHaveText('画像をダウンロードしました。写真は一緒に送れないため入っていません');
});

test('E6 カードを描けなかったら「画像を作れませんでした…」と出て「シェアする」は押せない。文章に戻せば押せる', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.toDataURL = () => {
      throw new DOMException('out of memory', 'UnknownError');
    };
  });
  await stub(page, 'ok');
  await seed(page, [item('a', '本を読む')], [log('l1', 'a', '本を読む', '2026-12-01T00:00:00.000Z')], ['2026-12-01']);
  await page.getByTestId('history-open').click();
  await page.getByTestId('history-share').click();
  const sheet = page.getByTestId('share-sheet');
  await sheet.getByTestId('share-mode-image').click();
  await expect(sheet.getByTestId('share-card-error')).toHaveText('画像を作れませんでした。文章でシェアしてください');
  await expect(sheet.getByTestId('share-send')).toBeDisabled();
  await sheet.getByTestId('share-mode-text').click();
  await expect(sheet.getByTestId('share-send')).toBeEnabled();
});

test('E4 HTML のような項目名・長い項目名でも、要素やダイアログにならず、alt にはそのままの文字で入る', async ({ page }) => {
  const evil = '<img src=x onerror=alert(1)>';
  const long = 'とても長い名前の項目'.repeat(8);
  let dialogs = 0;
  page.on('dialog', (d) => {
    dialogs++;
    void d.dismiss();
  });
  await stub(page, 'ok');
  await seed(
    page,
    [item('a', evil), item('b', long)],
    [log('l1', 'a', evil, '2026-12-01T00:00:00.000Z'), log('l2', 'b', long, '2026-12-01T00:10:00.000Z')],
    ['2026-12-01'],
  );
  const sheet = await openCard(page);
  const alt = (await sheet.getByTestId('share-card').getAttribute('alt')) ?? '';
  expect(alt).toContain(`↻ ${evil}`);
  expect(alt).toContain(`↻ ${long}`);
  await expect(sheet.locator('img[src="x"]')).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(dialogs).toBe(0);
});
