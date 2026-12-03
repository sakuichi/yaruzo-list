import { test, expect, type Page, type Locator } from '@playwright/test';

// 設計 19：段階7 今日やったことのシェア（要件 S-1〜S-5・S-8・A-8・E-15）。
// 承認済みテスト項目 #6・#7・#8・#9・#10（E2E）。#4 のうち「取り消したときは変わらない」は送り方（shareSend.ts）を通すため、ここで確かめる。
// 時刻は page.clock で日本時間に固定する。2026-12-01 は火曜。1日の始まりは初期値（朝4時）。
// navigator.share・navigator.clipboard は page.addInitScript で差し替え、渡された文字を window に控えて確かめる（読み直すと控えは空に戻る）。
// 各テストは新しいブラウザコンテキストで、localStorage は「チュートリアル済み」の印だけ（playwright.config.ts の storageState）。

test.use({ timezoneId: 'Asia/Tokyo' });

const STORAGE_KEY = 'yaruzo-list:data';
const NOW = new Date('2026-12-01T10:00:00+09:00');
const iso = (s: string): string => new Date(s).toISOString();
const FOOTER = '\n\n#やるぞリスト\nhttps://sakuichi.github.io/yaruzo-list/';
const EVIL = '<img src=x onerror=alert(1)>';

type SeedItem = { id: string; title: string; area?: 'work' | 'private'; active?: boolean; memo?: string; url?: string; tags?: string[] };
type SeedLog = { itemId: string; title: string; doneAt: string; kind: 'once' | 'repeat' };
type SeedAvoid = { id: string; title: string; days: string[]; share?: true };
type SavedData = {
  items: { id: string; title: string; noShare?: unknown }[];
  avoids: { id: string; title: string; share?: unknown }[];
  prefs: Record<string, unknown>;
};

type ShareMode = 'ok' | 'abort' | 'none';

/**
 * 共有メニューとクリップボードを差し替える。
 * ok：navigator.share は渡されたものを window.__shared に控えて成功する。
 * abort：控えたうえで AbortError で失敗する（共有メニューを閉じただけ＝取り消し）。
 * none：navigator.share が無い。
 * クリップボードはどれも、書き込んだ文字を window.__copied に控えて成功する。
 */
async function stubShare(page: Page, mode: ShareMode): Promise<void> {
  await page.addInitScript((mode: ShareMode) => {
    const w = window as unknown as { __shared: unknown[]; __copied: string[] };
    w.__shared = [];
    w.__copied = [];
    if (mode === 'none') {
      delete (Navigator.prototype as unknown as Record<string, unknown>).share;
      delete (Navigator.prototype as unknown as Record<string, unknown>).canShare;
    } else {
      Object.defineProperty(Navigator.prototype, 'share', {
        configurable: true,
        writable: true,
        value: async (data: unknown) => {
          w.__shared.push(data);
          if (mode === 'abort') throw new DOMException('Share canceled', 'AbortError');
        },
      });
    }
    Object.defineProperty(Navigator.prototype, 'clipboard', {
      configurable: true,
      get: () => ({
        writeText: async (text: string) => {
          w.__copied.push(text);
        },
      }),
    });
  }, mode);
}

const sharedData = (page: Page): Promise<unknown[]> => page.evaluate(() => (window as unknown as { __shared: unknown[] }).__shared);
const copiedText = (page: Page): Promise<string[]> => page.evaluate(() => (window as unknown as { __copied: string[] }).__copied);

async function saved(page: Page): Promise<SavedData> {
  const raw = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
  return JSON.parse(raw as string) as SavedData;
}

/**
 * 項目・記録・やらないことを入れて読み直す。今日を「開いた日」に入れておく（あいさつの帯を出さない）。
 * 最初に開いたときに今日が記録・保存されるので、それを待ってから上書きする。
 */
async function seedAndReload(
  page: Page,
  opts: { items?: SeedItem[]; logs?: SeedLog[]; avoids?: SeedAvoid[]; prefs?: Record<string, unknown> } = {},
): Promise<void> {
  await page.clock.setFixedTime(NOW);
  await page.goto('./');
  await expect(page.getByTestId('greeting-banner')).toBeVisible();
  await page.evaluate(
    ({ STORAGE_KEY, items, logs, avoids, prefs }) => {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          version: 1,
          items: items.map((i) => ({
            tags: [],
            area: 'private',
            size: 'short',
            active: true,
            createdAt: '2026-11-01T01:00:00.000Z',
            when: 'any',
            ...i,
          })),
          logs: logs.map((l, n) => ({ id: `l${n + 1}`, itemId: l.itemId, titleSnapshot: l.title, size: 'short', doneAt: l.doneAt, kind: l.kind })),
          avoids: avoids.map((a) => ({ createdAt: '2026-11-01T01:00:00.000Z', ...a })),
          visit: { days: ['2026-11-30', '2026-12-01'] },
          prefs: {
            area: 'all',
            sizeFilter: 'all',
            sort: 'size',
            lastArea: 'private',
            lastSize: 'short',
            dockOpen: true,
            tutorialDone: true,
            checkHintDone: true,
            ...prefs,
          },
        }),
      );
    },
    { STORAGE_KEY, items: opts.items ?? [], logs: opts.logs ?? [], avoids: opts.avoids ?? [], prefs: opts.prefs ?? {} },
  );
  await page.reload();
  await expect(page.getByTestId('greeting-banner')).toHaveCount(0);
}

async function openHistory(page: Page): Promise<Locator> {
  await page.getByTestId('history-open').click();
  const history = page.getByTestId('history');
  await expect(history).toBeVisible();
  return history;
}

async function closeHistory(page: Page): Promise<void> {
  await page.getByTestId('history-close').click();
  await expect(page.getByTestId('history')).toBeHidden();
}

/** 振り返り → 「今日やったことをシェア」で確認画面を開く */
async function openShareSheet(page: Page): Promise<Locator> {
  const history = await openHistory(page);
  const button = history.getByTestId('history-share');
  await expect(button).toHaveText('今日やったことをシェア');
  await expect(button).toBeEnabled();
  await button.click();
  const sheet = page.getByTestId('share-sheet');
  await expect(sheet).toBeVisible();
  await expect(sheet).toHaveAttribute('role', 'dialog');
  return sheet;
}

/** 確認画面を閉じ、振り返りも閉じる */
async function closeShareAndHistory(page: Page): Promise<void> {
  await page.getByTestId('share-close').click();
  await expect(page.getByTestId('share-sheet')).toHaveCount(0);
  await closeHistory(page);
}

const shareRow = (sheet: Locator, key: string): Locator => sheet.locator(`[data-testid="share-row"][data-key="${key}"]`);
const shareCheck = (sheet: Locator, key: string): Locator => shareRow(sheet, key).getByTestId('share-check');

async function rowKeys(sheet: Locator): Promise<(string | null)[]> {
  return sheet.getByTestId('share-row').evaluateAll((els) => els.map((el) => el.getAttribute('data-key')));
}

/** 見本の textContent（改行もそのまま） */
async function expectPreview(sheet: Locator, text: string): Promise<void> {
  const preview = sheet.getByTestId('share-preview');
  await expect(preview).toBeVisible();
  await expect.poll(() => preview.evaluate((el) => el.textContent)).toBe(text);
}

// ---- 共通のデータ（#6・#7・#4） ----

/**
 * 今日（12/1）：ストレッチ（またやる）を 6:50・9:00 の2回、確定申告の書類を集める（完了）を 7:30、資料を作る（仕事・完了）を 8:15。
 * 二度寝（やらないこと）に今日の印。昨日（11/30）に本を読む。
 * 確定申告の項目はメモ・URL・タグを持つ（文に入らないこと）。
 */
const ITEMS: SeedItem[] = [
  { id: 'a', title: '確定申告の書類を集める', active: false, memo: '領収書は引き出しの中', url: 'https://example.com/tax', tags: ['手続き'] },
  { id: 'b', title: 'ストレッチ' },
  { id: 'c', title: '資料を作る', area: 'work', active: false },
  { id: 'd', title: '本を読む' },
];
const LOGS: SeedLog[] = [
  { itemId: 'd', title: '本を読む', doneAt: iso('2026-11-30T21:00:00+09:00'), kind: 'repeat' },
  { itemId: 'b', title: 'ストレッチ', doneAt: iso('2026-12-01T06:50:00+09:00'), kind: 'repeat' },
  { itemId: 'a', title: '確定申告の書類を集める', doneAt: iso('2026-12-01T07:30:00+09:00'), kind: 'once' },
  { itemId: 'c', title: '資料を作る', doneAt: iso('2026-12-01T08:15:00+09:00'), kind: 'once' },
  { itemId: 'b', title: 'ストレッチ', doneAt: iso('2026-12-01T09:00:00+09:00'), kind: 'repeat' },
];
const AVOIDS: SeedAvoid[] = [{ id: 'v1', title: '二度寝', days: ['2026-12-01'] }];

const TEXT_ALL_DEFAULT = `今日やったこと（2026/12/1）\n↻ ストレッチ ×2\n✓ 確定申告の書類を集める${FOOTER}`;
const TEXT_WITHOUT_STRETCH = `今日やったこと（2026/12/1）\n✓ 確定申告の書類を集める${FOOTER}`;

test.describe('#6 振り返り → シェア → ✓を外す → 見本が変わる → シェアする', () => {
  test('#6 確認画面に今日の行が並び、✓を外すと見本の文章が変わり、シェアすると共有メニューに見本と同じ文章が渡る。閉じて「シェアしました」', async ({ page }) => {
    await stubShare(page, 'ok');
    await seedAndReload(page, { items: ITEMS, logs: LOGS, avoids: AVOIDS });

    const sheet = await openShareSheet(page);

    // 今日の行（昨日の「本を読む」は無い）。並びは今日いちばん早い記録の順、やらないことは最後
    expect(await rowKeys(sheet)).toEqual(['item:b', 'item:a', 'item:c', 'avoid:v1']);
    await expect(shareRow(sheet, 'item:b')).toContainText('↻');
    await expect(shareRow(sheet, 'item:b')).toContainText('ストレッチ');
    await expect(shareRow(sheet, 'item:b')).toContainText('×2');
    await expect(shareRow(sheet, 'item:a')).toContainText('✓');
    await expect(shareRow(sheet, 'item:a')).toContainText('確定申告の書類を集める');
    await expect(shareRow(sheet, 'item:c')).toContainText('資料を作る');
    await expect(shareRow(sheet, 'avoid:v1')).toContainText('−');
    await expect(shareRow(sheet, 'avoid:v1')).toContainText('二度寝');
    // 最初の✓：プライベートは付く、仕事（shareWorkOn は初期値 false）・やらないことは外れる
    await expect(shareCheck(sheet, 'item:b')).toBeChecked();
    await expect(shareCheck(sheet, 'item:a')).toBeChecked();
    await expect(shareCheck(sheet, 'item:c')).not.toBeChecked();
    await expect(shareCheck(sheet, 'avoid:v1')).not.toBeChecked();
    await expectPreview(sheet, TEXT_ALL_DEFAULT);
    await expect(sheet.getByTestId('share-send')).toHaveText('シェアする');
    await expect(sheet.getByTestId('share-send')).toBeEnabled();

    // ストレッチの✓を外すと、見本からその行が消える
    await shareCheck(sheet, 'item:b').uncheck();

    await expect(shareCheck(sheet, 'item:b')).not.toBeChecked();
    await expectPreview(sheet, TEXT_WITHOUT_STRETCH);
    const preview = await sheet.getByTestId('share-preview').evaluate((el) => el.textContent);

    await sheet.getByTestId('share-send').click();

    // 共有メニューには見本と同じ文章が { text } で1回だけ渡る。クリップボードは使わない
    await expect.poll(() => sharedData(page)).toEqual([{ text: TEXT_WITHOUT_STRETCH }]);
    expect(preview).toBe(TEXT_WITHOUT_STRETCH);
    expect(await copiedText(page)).toEqual([]);
    await expect(page.getByTestId('share-sheet')).toHaveCount(0);
    await expect(page.getByTestId('toast')).toHaveText('シェアしました');
  });
});

test.describe('#7 共有メニューが無いときはコピーする', () => {
  test('#7 navigator.share が無いと、見本と同じ文章がクリップボードに書かれ、確認画面が閉じて「コピーしました。貼り付けて送れます」が出る', async ({ page }) => {
    await stubShare(page, 'none');
    await seedAndReload(page, { items: ITEMS, logs: LOGS, avoids: AVOIDS });
    expect(await page.evaluate(() => 'share' in navigator)).toBe(false); // 前提

    const sheet = await openShareSheet(page);
    await expectPreview(sheet, TEXT_ALL_DEFAULT);

    await sheet.getByTestId('share-send').click();

    await expect.poll(() => copiedText(page)).toEqual([TEXT_ALL_DEFAULT]);
    await expect(page.getByTestId('share-sheet')).toHaveCount(0);
    await expect(page.getByTestId('toast')).toHaveText('コピーしました。貼り付けて送れます');
    await expect(page.getByTestId('share-fallback')).toHaveCount(0);
  });
});

test.describe('#4 shareWorkOn はシェアできたときだけ変わる（送り方を通して確かめる）', () => {
  test('#4 仕事の行に✓を付けても、共有メニューを閉じただけ（AbortError）なら確認画面は開いたままで、shareWorkOn は変わらない', async ({ page }) => {
    await stubShare(page, 'abort');
    await seedAndReload(page, { items: ITEMS, logs: LOGS, avoids: AVOIDS });

    const sheet = await openShareSheet(page);
    await expect(shareCheck(sheet, 'item:c')).not.toBeChecked(); // 前提：仕事は外れている
    await shareCheck(sheet, 'item:c').check();
    const text = `今日やったこと（2026/12/1）\n↻ ストレッチ ×2\n✓ 確定申告の書類を集める\n✓ 資料を作る${FOOTER}`;
    await expectPreview(sheet, text);

    await sheet.getByTestId('share-send').click();

    await expect.poll(() => sharedData(page)).toEqual([{ text }]);
    // 取り消し：開いたまま・✓もそのまま。トーストもコピーも無い
    await expect(page.getByTestId('share-sheet')).toBeVisible();
    await expect(shareCheck(sheet, 'item:c')).toBeChecked();
    await expect(page.getByTestId('toast')).toHaveCount(0);
    expect(await copiedText(page)).toEqual([]);
    expect((await saved(page)).prefs.shareWorkOn).not.toBe(true);

    // 読み直して開き直しても、仕事は外れたまま
    await page.reload();
    const again = await openShareSheet(page);
    await expect(shareCheck(again, 'item:c')).not.toBeChecked();
  });

  test('#4 仕事の行に✓を付けてシェアすると shareWorkOn が true になり、次から仕事に✓が付く。外してシェアすると false に戻る', async ({ page }) => {
    await stubShare(page, 'ok');
    await seedAndReload(page, { items: ITEMS, logs: LOGS, avoids: AVOIDS });

    const sheet = await openShareSheet(page);
    await shareCheck(sheet, 'item:c').check();
    await sheet.getByTestId('share-send').click();
    await expect(page.getByTestId('toast')).toHaveText('シェアしました');
    expect((await saved(page)).prefs.shareWorkOn).toBe(true);

    await page.reload();
    const second = await openShareSheet(page);
    await expect(shareCheck(second, 'item:c')).toBeChecked();
    await expectPreview(second, `今日やったこと（2026/12/1）\n↻ ストレッチ ×2\n✓ 確定申告の書類を集める\n✓ 資料を作る${FOOTER}`);

    await shareCheck(second, 'item:c').uncheck();
    await second.getByTestId('share-send').click();
    await expect(page.getByTestId('toast')).toHaveText('シェアしました');
    expect((await saved(page)).prefs.shareWorkOn).toBe(false);

    await page.reload();
    const third = await openShareSheet(page);
    await expect(shareCheck(third, 'item:c')).not.toBeChecked();
  });
});

// ---- #8 編集画面の「シェアに出す」 ----

const rowOf = (page: Page, title: string): Locator => page.getByTestId('item-row').filter({ hasText: title });
const avoidRow = (page: Page, title: string): Locator => page.getByTestId('avoid-row').filter({ hasText: title });

/** 行タップ → 完了シートの「編集する」で編集画面を開く */
async function openDetail(page: Page, title: string): Promise<Locator> {
  await rowOf(page, title).getByText(title, { exact: true }).click();
  const sheet = page.getByTestId('complete-sheet');
  await expect(sheet).toBeVisible();
  await sheet.getByTestId('complete-edit').click();
  const detail = page.getByTestId('detail-view');
  await expect(detail).toBeVisible();
  return detail;
}

/** 「くわしく」が畳まれていたら開く（44章：いつ・時間帯・URL・シェアは「くわしく」の下。最初から開いているときは押さない） */
async function openMore(detail: Locator): Promise<void> {
  const toggle = detail.getByTestId('detail-more-toggle');
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
}

/** やらないことのタブで、行 → 「編集する」で編集画面を開く */
async function openAvoidEdit(page: Page, title: string): Promise<Locator> {
  await page.getByTestId('tab-avoid').click();
  await avoidRow(page, title).getByText(title, { exact: true }).click();
  const sheet = page.getByTestId('avoid-sheet');
  await expect(sheet).toBeVisible();
  await sheet.getByTestId('avoid-edit').click();
  const view = page.getByTestId('avoid-edit-view');
  await expect(view).toBeVisible();
  return view;
}

test.describe('#8 編集画面の「シェアに出す」', () => {
  const items: SeedItem[] = [
    { id: 'a', title: '本を読む' },
    { id: 'b', title: '散歩する' },
  ];
  const logs: SeedLog[] = [
    { itemId: 'a', title: '本を読む', doneAt: iso('2026-12-01T08:00:00+09:00'), kind: 'repeat' },
    { itemId: 'b', title: '散歩する', doneAt: iso('2026-12-01T09:00:00+09:00'), kind: 'repeat' },
  ];

  test('#8 項目の編集画面で「シェアに出す」を外して保存すると、次の確認画面で最初から✓が外れている。読み直しても残る', async ({ page }) => {
    await seedAndReload(page, { items, logs });

    // 前提：最初はどちらも✓が付いている
    let sheet = await openShareSheet(page);
    await expect(shareCheck(sheet, 'item:a')).toBeChecked();
    await expect(shareCheck(sheet, 'item:b')).toBeChecked();
    await closeShareAndHistory(page);

    const detail = await openDetail(page, '本を読む');
    await openMore(detail);
    const share = detail.getByTestId('detail-share');
    await expect(share).toBeChecked();
    await expect(detail).toContainText('シェアに出す');
    await share.uncheck();
    await detail.getByTestId('detail-save').click();
    await expect(page.getByTestId('detail-view')).toHaveCount(0);

    const data = await saved(page);
    expect(data.items.find((i) => i.id === 'a')?.noShare).toBe(true);
    expect(data.items.find((i) => i.id === 'b')).not.toHaveProperty('noShare');

    sheet = await openShareSheet(page);
    await expect(shareCheck(sheet, 'item:a')).not.toBeChecked();
    await expect(shareCheck(sheet, 'item:b')).toBeChecked();
    await expectPreview(sheet, `今日やったこと（2026/12/1）\n↻ 散歩する${FOOTER}`);
    await closeShareAndHistory(page);

    // 読み直しても残る（確認画面・編集画面とも）
    await page.reload();
    sheet = await openShareSheet(page);
    await expect(shareCheck(sheet, 'item:a')).not.toBeChecked();
    await expect(shareCheck(sheet, 'item:b')).toBeChecked();
    await closeShareAndHistory(page);
    const again = await openDetail(page, '本を読む');
    await openMore(again);
    await expect(again.getByTestId('detail-share')).not.toBeChecked();
  });

  test('#8 やらないことの編集画面で「シェアに出す」を付けて保存すると、次の確認画面で最初から✓が付いている。読み直しても残る', async ({ page }) => {
    await seedAndReload(page, { items, logs, avoids: [{ id: 'v1', title: '二度寝', days: ['2026-12-01'] }] });

    // 前提：やらないことは最初は✓が外れている
    let sheet = await openShareSheet(page);
    await expect(shareCheck(sheet, 'avoid:v1')).not.toBeChecked();
    await closeShareAndHistory(page);

    const view = await openAvoidEdit(page, '二度寝');
    const share = view.getByTestId('avoid-edit-share');
    await expect(share).not.toBeChecked();
    await expect(view).toContainText('シェアに出す');
    await share.check();
    await view.getByTestId('avoid-edit-save').click();
    await expect(page.getByTestId('avoid-edit-view')).toHaveCount(0);

    const data = await saved(page);
    expect(data.avoids).toHaveLength(1);
    expect(data.avoids[0].share).toBe(true);
    expect(data.avoids[0].title).toBe('二度寝'); // 文字は変えていない

    sheet = await openShareSheet(page);
    await expect(shareCheck(sheet, 'avoid:v1')).toBeChecked();
    await expectPreview(sheet, `今日やったこと（2026/12/1）\n↻ 本を読む\n↻ 散歩する\n− 二度寝（しなかった）${FOOTER}`);
    await closeShareAndHistory(page);

    // 読み直しても残る（確認画面・編集画面とも）
    await page.reload();
    sheet = await openShareSheet(page);
    await expect(shareCheck(sheet, 'avoid:v1')).toBeChecked();
    await closeShareAndHistory(page);
    const again = await openAvoidEdit(page, '二度寝');
    await expect(again.getByTestId('avoid-edit-share')).toBeChecked();
  });
});

// ---- #9 今日の記録が無いとき ----

test.describe('#9 今日の記録が無いときはボタンを押せない', () => {
  async function expectShareDisabled(page: Page): Promise<void> {
    const history = await openHistory(page);
    const button = history.getByTestId('history-share');
    await expect(button).toHaveText('今日やったことをシェア');
    await expect(button).toBeDisabled();
    await expect(history.getByTestId('history-share-note')).toHaveText('今日やったことがまだありません');
    await button.click({ force: true });
    await expect(page.getByTestId('share-sheet')).toHaveCount(0);
  }

  test('#9 昨日の記録だけ（今日の印の無いやらないことがある）なら、ボタンは押せず「今日やったことがまだありません」', async ({ page }) => {
    await seedAndReload(page, {
      items: [{ id: 'd', title: '本を読む' }],
      logs: [
        { itemId: 'd', title: '本を読む', doneAt: iso('2026-11-30T21:00:00+09:00'), kind: 'repeat' },
        // 朝4時より前は前の日
        { itemId: 'd', title: '本を読む', doneAt: iso('2026-12-01T03:30:00+09:00'), kind: 'repeat' },
      ],
      avoids: [{ id: 'v1', title: '二度寝', days: ['2026-11-30'], share: true }],
    });

    await expectShareDisabled(page);
  });

  test('#9 記録が1件も無いときも、ボタンは押せず「今日やったことがまだありません」', async ({ page }) => {
    await seedAndReload(page, { items: [{ id: 'd', title: '本を読む' }] });

    await expectShareDisabled(page);
  });
});

// ---- #10 項目の文字は HTML として解釈されない ----

test.describe('#10 項目の文字は HTML として解釈されない', () => {
  test('#10 HTML のような名前の項目でも、確認画面の行と見本にそのままの文字で出て、img 要素もダイアログもできない', async ({ page }) => {
    let dialogs = 0;
    page.on('dialog', async (d) => {
      dialogs++;
      await d.dismiss();
    });
    await seedAndReload(page, {
      items: [{ id: 'e', title: EVIL }],
      logs: [{ itemId: 'e', title: EVIL, doneAt: iso('2026-12-01T08:00:00+09:00'), kind: 'repeat' }],
      avoids: [{ id: 'v1', title: '<b>夜更かし</b>', days: ['2026-12-01'], share: true }],
    });

    const sheet = await openShareSheet(page);

    await expect(shareRow(sheet, 'item:e')).toContainText(EVIL);
    await expect(shareRow(sheet, 'avoid:v1')).toContainText('<b>夜更かし</b>');
    await expectPreview(sheet, `今日やったこと（2026/12/1）\n↻ ${EVIL}\n− <b>夜更かし</b>（しなかった）${FOOTER}`);
    await expect(page.locator('img[src="x"]')).toHaveCount(0);
    // 「<b>夜更かし</b>」が太字の要素として作られていない
    await expect(page.locator('b', { hasText: /^夜更かし$/ })).toHaveCount(0);
    expect(dialogs).toBe(0);
  });
});
