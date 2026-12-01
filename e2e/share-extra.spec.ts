import { test, expect, type Page } from '@playwright/test';

// 段階7 シェア（19章）の追加ケース。e2e/share.spec.ts を書いたときに挙がった抜けを確かめる。
// ① ✓が0件なら「シェアする」を押せない
// ② 共有メニューが AbortError 以外で失敗したら、コピーに切り替える
// ③ 共有メニューもコピーもできなければ、開いたまま「長押しでコピーしてください」を出す（shareWorkOn は変えない）
// ④ 今日の記録が無くても、やらないことに今日の印があればボタンを押せる
// ⑤ 「シェアに出さない」の項目も、その回だけ✓を付ければ文に入る（S-8）
// ⑥ 「×」で閉じたら何も送らず、shareWorkOn も変わらない

test.use({ timezoneId: 'Asia/Tokyo' });

const STORAGE_KEY = 'yaruzo-list:data';
const NOW = new Date('2026-12-01T10:00:00+09:00');
const FOOTER = '\n\n#やるぞリスト\nhttps://sakuichi.github.io/yaruzo-list/';

type Mode = 'ok' | 'error' | 'nothing';

/** ok：共有メニューは成功。error：共有メニューが NotAllowedError で失敗し、コピーは成功。nothing：共有メニューもコピーも無い */
async function stub(page: Page, mode: Mode): Promise<void> {
  await page.addInitScript((mode: Mode) => {
    const w = window as unknown as { __shared: unknown[]; __copied: string[] };
    w.__shared = [];
    w.__copied = [];
    if (mode === 'nothing') {
      delete (Navigator.prototype as unknown as Record<string, unknown>).share;
      Object.defineProperty(Navigator.prototype, 'clipboard', { configurable: true, get: () => undefined });
      return;
    }
    Object.defineProperty(Navigator.prototype, 'share', {
      configurable: true,
      writable: true,
      value: async (data: unknown) => {
        w.__shared.push(data);
        if (mode === 'error') throw new DOMException('not allowed', 'NotAllowedError');
      },
    });
    Object.defineProperty(Navigator.prototype, 'clipboard', {
      configurable: true,
      get: () => ({ writeText: async (text: string) => void w.__copied.push(text) }),
    });
  }, mode);
}

async function seed(page: Page, data: { items?: object[]; logs?: object[]; avoids?: object[]; prefs?: object }): Promise<void> {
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
          avoids: data.avoids ?? [],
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
const log = (id: string, itemId: string, title: string) => ({ id, itemId, titleSnapshot: title, size: 'short', doneAt: '2026-12-01T00:00:00.000Z', kind: 'repeat' });
const ONE = { items: [item('a', '本を読む')], logs: [log('l1', 'a', '本を読む')] };

async function openShare(page: Page) {
  await page.getByTestId('history-open').click();
  await page.getByTestId('history-share').click();
  const sheet = page.getByTestId('share-sheet');
  await expect(sheet).toBeVisible();
  return sheet;
}
const savedPrefs = async (page: Page) =>
  (JSON.parse((await page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY)) as string) as { prefs: Record<string, unknown> }).prefs;

test('① ✓をすべて外すと「シェアする」を押せない。付け直すと押せる', async ({ page }) => {
  await stub(page, 'ok');
  await seed(page, ONE);
  const sheet = await openShare(page);
  const check = sheet.getByTestId('share-check');
  await check.uncheck();
  await expect(sheet.getByTestId('share-send')).toBeDisabled();
  await check.check();
  await expect(sheet.getByTestId('share-send')).toBeEnabled();
});

test('② 共有メニューが AbortError 以外で失敗したら、同じ文章をコピーして「コピーしました」', async ({ page }) => {
  await stub(page, 'error');
  await seed(page, ONE);
  const sheet = await openShare(page);
  await sheet.getByTestId('share-send').click();
  const text = `今日やったこと（2026/12/1）\n↻ 本を読む${FOOTER}`;
  await expect.poll(() => page.evaluate(() => (window as unknown as { __copied: string[] }).__copied)).toEqual([text]);
  await expect(page.getByTestId('share-sheet')).toHaveCount(0);
  await expect(page.getByTestId('toast')).toHaveText('コピーしました。貼り付けて送れます');
});

test('③ 共有メニューもコピーもできないときは、開いたまま「長押しでコピーしてください」。shareWorkOn は変えない', async ({ page }) => {
  await stub(page, 'nothing');
  await seed(page, { items: [item('w', '資料を作る', { area: 'work' })], logs: [log('l1', 'w', '資料を作る')] });
  const sheet = await openShare(page);
  await sheet.getByTestId('share-check').check();
  await sheet.getByTestId('share-send').click();
  await expect(sheet.getByTestId('share-fallback')).toHaveText('長押しでコピーしてください');
  await expect(page.getByTestId('share-sheet')).toBeVisible();
  // 2回押しても注記は1つだけ
  await sheet.getByTestId('share-send').click();
  await expect(sheet.getByTestId('share-fallback')).toHaveCount(1);
  expect((await savedPrefs(page)).shareWorkOn).not.toBe(true);
});

test('④ 今日の記録が無くても、やらないことに今日の印があればボタンを押せる（最初は✓が外れていて、押せない）', async ({ page }) => {
  await stub(page, 'ok');
  await seed(page, { avoids: [{ id: 'v1', title: '二度寝', createdAt: '2026-11-01T01:00:00.000Z', days: ['2026-12-01'] }] });
  await page.getByTestId('history-open').click();
  await expect(page.getByTestId('history-share')).toBeEnabled();
  await expect(page.getByTestId('history-share-note')).toHaveCount(0);
  await page.getByTestId('history-share').click();
  const sheet = page.getByTestId('share-sheet');
  await expect(sheet.getByTestId('share-check')).not.toBeChecked();
  await expect(sheet.getByTestId('share-send')).toBeDisabled();
});

test('⑤ 「シェアに出さない」の項目も、その回だけ✓を付ければ文に入る。設定は変わらない', async ({ page }) => {
  await stub(page, 'ok');
  await seed(page, { items: [item('a', '本を読む', { noShare: true })], logs: [log('l1', 'a', '本を読む')] });
  const sheet = await openShare(page);
  await expect(sheet.getByTestId('share-check')).not.toBeChecked();
  await sheet.getByTestId('share-check').check();
  await sheet.getByTestId('share-send').click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __shared: unknown[] }).__shared)).toEqual([{ text: `今日やったこと（2026/12/1）\n↻ 本を読む${FOOTER}` }]);
  const items = (JSON.parse((await page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY)) as string) as { items: { noShare?: true }[] }).items;
  expect(items[0].noShare).toBe(true);
});

test('⑥ 「×」で閉じたら何も送らず、shareWorkOn も変わらない。振り返りは開いたまま', async ({ page }) => {
  await stub(page, 'ok');
  await seed(page, { items: [item('w', '資料を作る', { area: 'work' })], logs: [log('l1', 'w', '資料を作る')] });
  const sheet = await openShare(page);
  await sheet.getByTestId('share-check').check();
  await sheet.getByTestId('share-close').click();
  await expect(page.getByTestId('share-sheet')).toHaveCount(0);
  await expect(page.getByTestId('history')).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __shared: unknown[] }).__shared)).toEqual([]);
  expect((await savedPrefs(page)).shareWorkOn).not.toBe(true);
});

// ---- レビューの指摘（2026-12-01）：共有メニューを開いているあいだの操作 ----

/** 共有メニューが開いたまま待つ（window.__resolveShare() で閉じて成功する） */
async function stubSlowShare(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __shared: unknown[]; __resolveShare: () => void };
    w.__shared = [];
    Object.defineProperty(Navigator.prototype, 'share', {
      configurable: true,
      writable: true,
      value: (data: unknown) =>
        new Promise<void>((resolve) => {
          w.__shared.push(data);
          w.__resolveShare = resolve;
        }),
    });
  });
}
const WORK = { items: [item('w', '資料を作る', { area: 'work' })], logs: [log('l1', 'w', '資料を作る')] };

test('⑦ 共有メニューを開いているあいだに確認画面を閉じたら、あとで共有できても shareWorkOn もトーストも変わらない', async ({ page }) => {
  await stubSlowShare(page);
  await seed(page, WORK);
  const sheet = await openShare(page);
  await sheet.getByTestId('share-check').check();
  await sheet.getByTestId('share-send').click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __shared: unknown[] }).__shared.length)).toBe(1);

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('share-sheet')).toHaveCount(0);
  await page.evaluate(() => (window as unknown as { __resolveShare: () => void }).__resolveShare());

  await page.waitForTimeout(300);
  await expect(page.getByTestId('toast')).toHaveCount(0);
  expect((await savedPrefs(page)).shareWorkOn).not.toBe(true);
});

test('⑧ 共有メニューを開いているあいだに✓を変えても、shareWorkOn は実際に送った内容で決まる', async ({ page }) => {
  await stubSlowShare(page);
  await seed(page, WORK);
  const sheet = await openShare(page);
  await sheet.getByTestId('share-check').check();
  await sheet.getByTestId('share-send').click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __shared: unknown[] }).__shared.length)).toBe(1);

  await sheet.getByTestId('share-check').uncheck();
  await page.evaluate(() => (window as unknown as { __resolveShare: () => void }).__resolveShare());

  await expect(page.getByTestId('toast')).toHaveText('シェアしました');
  expect((await savedPrefs(page)).shareWorkOn).toBe(true); // 送ったのは仕事に✓を付けた文
});

// ---- 保留の決めごと（2026-12-01 承認） ----

test('⑨ 「シェアに出さない」仕事の項目だけの日にシェアしても、shareWorkOn は変わらない', async ({ page }) => {
  await stub(page, 'ok');
  await seed(page, {
    items: [item('wn', '評価面談の準備', { area: 'work', noShare: true })],
    logs: [log('l1', 'wn', '評価面談の準備')],
    prefs: { shareWorkOn: true },
  });
  const sheet = await openShare(page);
  await expect(sheet.getByTestId('share-check')).not.toBeChecked();
  await sheet.getByTestId('share-check').check();
  await sheet.getByTestId('share-send').click();
  await expect(page.getByTestId('toast')).toHaveText('シェアしました');
  expect((await savedPrefs(page)).shareWorkOn).toBe(true);
});

test('⑩ 今日やってから削除した項目は、確認画面で最初は✓が外れている', async ({ page }) => {
  await stub(page, 'ok');
  await seed(page, { items: [], logs: [log('l1', 'gone', '会議の資料')], prefs: { shareWorkOn: false } });
  const sheet = await openShare(page);
  await expect(sheet.getByTestId('share-row')).toHaveCount(1);
  await expect(sheet.getByTestId('share-check')).not.toBeChecked();
  await expect(sheet.getByTestId('share-send')).toBeDisabled();
});
