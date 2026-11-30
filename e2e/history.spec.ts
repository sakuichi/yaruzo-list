import { test, expect, type Page, type Locator } from '@playwright/test';

// 設計案 9：段階3 履歴（要件 H-1〜H-4・L-7）。承認済みテスト項目 #6（E2E）・#7・#8・#9・#10。
// 時刻は page.clock で 2026-11-30(月) 10:00（日本時間）に固定する。週の始まり・1日の始まりは初期値（月曜・朝4時）。
// 各テストは新しいブラウザコンテキストで、localStorage は空から始まる。

test.use({ timezoneId: 'Asia/Tokyo' });

const STORAGE_KEY = 'yaruzo-list:data';
const NOW = new Date('2026-11-30T10:00:00+09:00');

type SavedData = { items: { id: string; title: string; active: boolean }[]; logs: { id: string }[] };

async function saved(page: Page): Promise<SavedData> {
  const raw = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
  return JSON.parse(raw as string) as SavedData;
}

function rowOf(page: Page, title: string): Locator {
  return page.getByTestId('item-row').filter({ hasText: title });
}

function logRow(page: Page, id: string): Locator {
  return page.getByTestId('history').locator(`[data-testid="history-log"][data-id="${id}"]`);
}

/** 振り返りの中の、見出しと行を画面の順に並べたもの（見出しは day:文字、行は log:記録のid） */
async function historyOrder(page: Page): Promise<string[]> {
  return page
    .getByTestId('history')
    .locator('[data-testid="history-day"], [data-testid="history-log"]')
    .evaluateAll((els) =>
      els.map((el) => (el.getAttribute('data-testid') === 'history-day' ? `day:${(el.textContent ?? '').trim()}` : `log:${el.getAttribute('data-id')}`)),
    );
}

async function openHistory(page: Page): Promise<Locator> {
  await page.getByTestId('history-open').click();
  const history = page.getByTestId('history');
  await expect(history).toBeVisible();
  return history;
}

/** 記録の行を押して、下から出るシートを返す */
async function openLogSheet(page: Page, id: string): Promise<Locator> {
  await logRow(page, id).click();
  const sheet = page.getByTestId('log-sheet');
  await expect(sheet).toBeVisible();
  return sheet;
}

/**
 * 項目3件・記録5件を入れて読み直す（時刻は日本時間。今は 11-30(月) 10:00）。
 * 項目：本を読む（5分・単発で完了済み）／散歩する（時間あり30分・またやる）／水を飲む（5分・未完了）
 * 記録：
 *   lb2 散歩する 11-30 09:05 またやる 30分（今日・今週）
 *   la  本を読む 11-30 07:40 完了     5分（今日・今週）
 *   lb1 散歩する 11-29 20:00 またやる 30分（昨日・先週の日曜）
 *   lz  古い日記 11-28 12:00 完了     5分（項目は削除済み）
 *   lw  散歩する 11-22 12:00 またやる 30分（先週より前）
 * 今週は2件、積み上げは 5+30+30+5+30 = 100分（1時間40分 → 名古屋97と京都132の中間114.5より前）
 */
async function seedAndReload(page: Page): Promise<void> {
  await page.clock.setFixedTime(NOW);
  await page.goto('./');
  await page.evaluate((STORAGE_KEY) => {
    const item = (id: string, title: string, size: 'short' | 'long', active: boolean, extra: Record<string, unknown> = {}) => ({
      id,
      title,
      tags: [],
      area: 'private',
      size,
      active,
      createdAt: '2026-11-01T01:00:00.000Z',
      when: 'any',
      ...extra,
    });
    const log = (id: string, itemId: string, titleSnapshot: string, size: 'short' | 'long', doneAt: string, kind: 'once' | 'repeat') => ({
      id,
      itemId,
      titleSnapshot,
      size,
      doneAt,
      kind,
      ...(size === 'long' ? { minutes: 30 } : {}),
    });
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 1,
        items: [
          item('a', '本を読む', 'short', false, { lastDoneAt: '2026-11-29T22:40:00.000Z', lastCompleteKind: 'once' }),
          item('b', '散歩する', 'long', true, { minutes: 30, lastDoneAt: '2026-11-30T00:05:00.000Z', lastCompleteKind: 'repeat' }),
          item('c', '水を飲む', 'short', true),
        ],
        logs: [
          log('lw', 'b', '散歩する', 'long', '2026-11-22T03:00:00.000Z', 'repeat'),
          log('lz', 'z', '古い日記', 'short', '2026-11-28T03:00:00.000Z', 'once'),
          log('lb1', 'b', '散歩する', 'long', '2026-11-29T11:00:00.000Z', 'repeat'),
          log('la', 'a', '本を読む', 'short', '2026-11-29T22:40:00.000Z', 'once'),
          log('lb2', 'b', '散歩する', 'long', '2026-11-30T00:05:00.000Z', 'repeat'),
        ],
        prefs: { area: 'all', sizeFilter: 'all', sort: 'size', lastArea: 'private', lastSize: 'short', dockOpen: true },
      }),
    );
  }, STORAGE_KEY);
  await page.reload();
  await expect(page.getByTestId('item-row')).toHaveCount(2);
}

test.describe('#7 振り返りを開く・閉じる', () => {
  test('#7 一覧で完了した項目が、📅 で開いた振り返りの「今日」の見出しの下に、時刻・タイトル・「完了」で出る', async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await page.goto('./');
    await page.getByTestId('entry-title').fill('洗濯物をたたむ');
    await page.getByTestId('entry-size-short').click();
    await page.getByTestId('entry-add').click();
    await rowOf(page, '洗濯物をたたむ').getByText('洗濯物をたたむ').click();
    await page.getByTestId('complete-sheet').getByTestId('complete-once').click();
    await expect(rowOf(page, '洗濯物をたたむ')).toHaveCount(0); // 前提：完了した

    await expect(page.getByTestId('history-open')).toHaveAttribute('aria-label', '振り返り');
    const history = await openHistory(page);

    await expect(history).toHaveAttribute('role', 'dialog');
    await expect(history).toHaveAttribute('aria-label', '振り返り');
    await expect(history.getByTestId('history-log')).toHaveCount(1);
    expect((await historyOrder(page)).map((s) => s.replace(/^log:.*/, 'log'))).toEqual(['day:今日', 'log']);
    const row = history.getByTestId('history-log');
    await expect(row).toContainText('10:00');
    await expect(row).toContainText('洗濯物をたたむ');
    await expect(row).toContainText('完了');
  });

  test('#7 日ごとの見出しは新しい日が上（今日・昨日・11月28日（土）…）、日の中も新しい順。行は「7:40」形式の時刻・タイトル・完了／またやる', async ({ page }) => {
    await seedAndReload(page);

    const history = await openHistory(page);

    await expect(history.getByTestId('history-log')).toHaveCount(5);
    expect(await historyOrder(page)).toEqual([
      'day:今日',
      'log:lb2',
      'log:la',
      'day:昨日',
      'log:lb1',
      'day:11月28日（土）',
      'log:lz',
      'day:11月22日（日）',
      'log:lw',
    ]);

    await expect(logRow(page, 'lb2')).toContainText('9:05');
    await expect(logRow(page, 'lb2')).toContainText('散歩する');
    await expect(logRow(page, 'lb2')).toContainText('またやる');
    await expect(logRow(page, 'la')).toContainText('7:40');
    await expect(logRow(page, 'la')).not.toContainText('07:40');
    await expect(logRow(page, 'la')).toContainText('本を読む');
    await expect(logRow(page, 'la')).toContainText('完了');
    await expect(logRow(page, 'lb1')).toContainText('20:00');
    // 項目を削除した記録も、完了時のタイトルで出る
    await expect(logRow(page, 'lz')).toContainText('古い日記');
    await expect(logRow(page, 'lz')).toContainText('12:00');

    await expect(history.getByTestId('history-week')).toHaveText('今週は 2 件やりました。');
    await expect(history.getByTestId('history-trip')).toContainText('積み上げ 1時間40分。');
    await expect(history.getByTestId('history-trip')).toContainText('新幹線なら、東京から名古屋を過ぎました。');
    await expect(history.getByTestId('history-empty')).toHaveCount(0);
  });

  test('#7 「← 戻る」で閉じる', async ({ page }) => {
    await seedAndReload(page);
    await openHistory(page);

    await page.getByTestId('history-close').click();

    await expect(page.getByTestId('history')).toBeHidden();
    await expect(page.getByTestId('entry-title')).toBeVisible();
  });

  test('#7 Escape で閉じる', async ({ page }) => {
    await seedAndReload(page);
    await openHistory(page);

    await page.keyboard.press('Escape');

    await expect(page.getByTestId('history')).toBeHidden();
    await expect(page.getByTestId('entry-title')).toBeVisible();
  });
});

test.describe('#8 振り返りで記録を消す', () => {
  test('#8 記録を消すと行が消え、件数と積み上げの文が変わり、トーストの「元に戻す」で全部戻る', async ({ page }) => {
    await seedAndReload(page);
    const history = await openHistory(page);
    await expect(history.getByTestId('history-week')).toHaveText('今週は 2 件やりました。'); // 前提

    const sheet = await openLogSheet(page, 'lb2');
    await expect(sheet.getByTestId('log-delete').locator('b')).toHaveText('間違えて完了にした');
    await sheet.getByTestId('log-delete').click();

    await expect(logRow(page, 'lb2')).toHaveCount(0);
    await expect(history.getByTestId('history-log')).toHaveCount(4);
    await expect(history.getByTestId('history-week')).toHaveText('今週は 1 件やりました。');
    // 100分 → 70分（1時間10分。名古屋97より前）
    await expect(history.getByTestId('history-trip')).toContainText('積み上げ 1時間10分。');
    await expect(history.getByTestId('history-trip')).toContainText('新幹線なら、東京から名古屋の手前まで来ました。');
    expect((await saved(page)).logs.map((l) => l.id).sort()).toEqual(['la', 'lb1', 'lw', 'lz']);

    const toast = page.getByTestId('toast');
    await expect(toast).toContainText('記録を消しました');
    await toast.getByTestId('toast-undo').click();

    await expect(logRow(page, 'lb2')).toHaveCount(1);
    expect(await historyOrder(page)).toEqual([
      'day:今日',
      'log:lb2',
      'log:la',
      'day:昨日',
      'log:lb1',
      'day:11月28日（土）',
      'log:lz',
      'day:11月22日（日）',
      'log:lw',
    ]);
    await expect(history.getByTestId('history-week')).toHaveText('今週は 2 件やりました。');
    await expect(history.getByTestId('history-trip')).toContainText('積み上げ 1時間40分。');
    await expect(history.getByTestId('history-trip')).toContainText('新幹線なら、東京から名古屋を過ぎました。');
    expect((await saved(page)).logs.map((l) => l.id).sort()).toEqual(['la', 'lb1', 'lb2', 'lw', 'lz']);
  });
});

test.describe('#6 振り返りの「もう一度やる」（旧「リストに戻す」）', () => {
  test('#6 単発で完了した記録のシートで「もう一度やる」を押すと、トーストが出て、閉じた一覧に項目が戻る。記録は振り返りに残る', async ({ page }) => {
    await seedAndReload(page);
    await expect(rowOf(page, '本を読む')).toHaveCount(0); // 前提：完了済みで一覧に無い
    await openHistory(page);

    const sheet = await openLogSheet(page, 'la');
    await expect(sheet.getByTestId('log-restore').locator('b')).toHaveText('もう一度やる');
    await expect(sheet.getByTestId('log-delete').locator('b')).toHaveText('間違えて完了にした');
    await expect(sheet.getByTestId('log-sheet-cancel')).toHaveText('やめる');
    await sheet.getByTestId('log-restore').click();

    const toast = page.getByTestId('toast');
    await expect(toast).toContainText('「本を読む」をリストに戻しました');
    await expect(toast.getByTestId('toast-undo')).toBeVisible();
    await expect(logRow(page, 'la')).toHaveCount(1);
    await expect(page.getByTestId('history').getByTestId('history-log')).toHaveCount(5);
    const data = await saved(page);
    expect(data.items.find((i) => i.id === 'a')?.active).toBe(true);
    expect(data.logs).toHaveLength(5);

    await page.getByTestId('history-close').click();

    await expect(page.getByTestId('history')).toBeHidden();
    await expect(page.getByTestId('section-short').getByTestId('item-row').filter({ hasText: '本を読む' })).toHaveCount(1);
  });

  test('#6 リストに戻した直後にトーストの「元に戻す」を押すと、項目は完了のまま（一覧に無い）で、記録は残る', async ({ page }) => {
    await seedAndReload(page);
    await openHistory(page);
    const sheet = await openLogSheet(page, 'la');
    await sheet.getByTestId('log-restore').click();
    const toast = page.getByTestId('toast');
    await expect(toast).toContainText('「本を読む」をリストに戻しました'); // 前提

    await toast.getByTestId('toast-undo').click();

    await expect(logRow(page, 'la')).toHaveCount(1);
    await expect.poll(async () => (await saved(page)).items.find((i) => i.id === 'a')?.active).toBe(false);
    await page.getByTestId('history-close').click();
    await expect(page.getByTestId('history')).toBeHidden();
    await expect(page.getByTestId('item-row')).toHaveCount(2);
    await expect(rowOf(page, '本を読む')).toHaveCount(0);
  });

  test('#6 またやるの記録・項目を削除済みの記録には「もう一度やる」を出さない（消す・やめるは出る）', async ({ page }) => {
    await seedAndReload(page);
    await openHistory(page);

    const repeatSheet = await openLogSheet(page, 'lb2');
    await expect(repeatSheet.getByTestId('log-restore')).toHaveCount(0);
    await expect(repeatSheet.getByTestId('log-delete')).toBeVisible();
    await repeatSheet.getByTestId('log-sheet-cancel').click();
    await expect(page.getByTestId('log-sheet')).toBeHidden();
    await expect(logRow(page, 'lb2')).toHaveCount(1); // やめるでは消えない

    const deletedSheet = await openLogSheet(page, 'lz');
    await expect(deletedSheet.getByTestId('log-restore')).toHaveCount(0);
    await expect(deletedSheet.getByTestId('log-delete')).toBeVisible();
    await expect(deletedSheet.getByTestId('log-sheet-cancel')).toBeVisible();
  });
});

test.describe('#9 一覧の「今週やった：◯件」', () => {
  test('#9 完了で増え、元に戻すで減り、振り返りで記録を消すと減る', async ({ page }) => {
    await seedAndReload(page);
    const count = page.getByTestId('week-count');
    await expect(count).toHaveText('今週やった：2件');

    await rowOf(page, '水を飲む').getByText('水を飲む').click();
    await page.getByTestId('complete-sheet').getByTestId('complete-once').click();
    await expect(count).toHaveText('今週やった：3件');

    await page.getByTestId('toast').getByTestId('toast-undo').click();
    await expect(rowOf(page, '水を飲む')).toHaveCount(1);
    await expect(count).toHaveText('今週やった：2件');

    await openHistory(page);
    const sheet = await openLogSheet(page, 'la');
    await sheet.getByTestId('log-delete').click();
    await expect(logRow(page, 'la')).toHaveCount(0);
    await page.getByTestId('history-close').click();
    await expect(page.getByTestId('history')).toBeHidden();

    await expect(count).toHaveText('今週やった：1件');
  });
});

test.describe('#10 記録が無いとき', () => {
  test('#10 振り返りに「まだ記録がありません。やったらここに並びます」が出て、積み上げの文は出ない。件数は0件', async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await page.goto('./');

    const history = await openHistory(page);

    await expect(history.getByTestId('history-empty')).toHaveText('まだ記録がありません。やったらここに並びます');
    await expect(history.getByTestId('history-trip')).toHaveCount(0);
    await expect(history.getByTestId('history-log')).toHaveCount(0);
    await expect(history.getByTestId('history-day')).toHaveCount(0);
    await expect(history.getByTestId('history-week')).toHaveText('今週は 0 件やりました。');
  });
});
