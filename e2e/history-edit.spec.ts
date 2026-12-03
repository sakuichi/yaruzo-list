import { test, expect, type Locator, type Page } from '@playwright/test';

// 43章 振り返りから項目を編集する（docs/architecture.html の id="history-edit"。A1・B1）の E2E。
// 承認済みテスト項目 #1（記録のシートの「項目を編集する」で編集画面が振り返りの上に開く。削除済みの項目の記録には出ない）、
// #2（単発で完了した項目のメモ・タグを直しても完了のまま。記録と写真の photoId はそのまま）、
// #3（A1：タイトルを直すと振り返りのその項目の記録がすべて新しい名前になる）、
// #5（編集画面を × と Esc で閉じると振り返りに戻る）、
// #6（編集画面で削除すると項目は消え記録は残る。トーストの取り消しで項目が戻る）。
// 時刻は page.clock で 2026-12-01(火) 10:00（日本時間）に固定する。各テストは新しいブラウザコンテキストで始まる。

test.use({ timezoneId: 'Asia/Tokyo' });

const STORAGE_KEY = 'yaruzo-list:data';
const NOW = new Date('2026-12-01T10:00:00+09:00');

type SavedItem = { id: string; title: string; tags: string[]; memo?: string; active: boolean; lastDoneAt?: string; lastCompleteKind?: string };
type SavedLog = { id: string; itemId: string; titleSnapshot: string; photoId?: string };
type SavedData = { items: SavedItem[]; logs: SavedLog[] };

async function saved(page: Page): Promise<SavedData> {
  const raw = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
  return JSON.parse(raw as string) as SavedData;
}

const item = (id: string, title: string, over: object = {}) => ({
  id,
  title,
  tags: [],
  area: 'private',
  size: 'short',
  active: true,
  createdAt: '2026-11-01T01:00:00.000Z',
  when: 'any',
  ...over,
});
const log = (id: string, itemId: string, titleSnapshot: string, doneAt: string, over: object = {}) => ({
  id,
  itemId,
  titleSnapshot,
  size: 'short',
  doneAt,
  kind: 'repeat',
  ...over,
});

/** 本を返す（a）を単発で完了した時刻（12-01 08:00 日本時間） */
const A_DONE = '2026-11-30T23:00:00.000Z';

/**
 * 項目3件・記録4件を入れて読み直す（今日は開いた日に記録済みなので、あいさつの帯は出ない）。
 * 項目：本を返す（a・単発で完了済み・タグ「読書」）／散歩する（b・またやる）／水を飲む（c・未完了）
 * 記録：
 *   lb2 散歩する 12-01 09:30 またやる
 *   la  本を返す 12-01 08:00 完了（写真 p1 付き）
 *   lb1 散歩する 12-01 07:00 またやる
 *   lz  古い日記 12-01 06:00 完了（項目は削除済み）
 */
async function seed(page: Page): Promise<void> {
  await page.clock.setFixedTime(NOW);
  await page.goto('./');
  await page.evaluate(
    ({ key, data }) => localStorage.setItem(key, JSON.stringify(data)),
    {
      key: STORAGE_KEY,
      data: {
        version: 1,
        items: [
          item('a', '本を返す', { tags: ['読書'], active: false, lastDoneAt: A_DONE, lastCompleteKind: 'once' }),
          item('b', '散歩する', { lastDoneAt: '2026-12-01T00:30:00.000Z', lastCompleteKind: 'repeat' }),
          item('c', '水を飲む'),
        ],
        logs: [
          log('lz', 'z', '古い日記', '2026-11-30T21:00:00.000Z', { kind: 'once' }),
          log('lb1', 'b', '散歩する', '2026-11-30T22:00:00.000Z'),
          log('la', 'a', '本を返す', A_DONE, { kind: 'once', photoId: 'p1' }),
          log('lb2', 'b', '散歩する', '2026-12-01T00:30:00.000Z'),
        ],
        visit: { days: ['2026-12-01'] },
        prefs: { area: 'all', sizeFilter: 'all', sort: 'size', dockOpen: true, tutorialDone: true, checkHintDone: true },
      },
    },
  );
  await page.reload();
  await expect(page.getByTestId('item-row')).toHaveCount(2); // 前提：散歩する・水を飲む（本を返すは完了済みで出ない）
}

const rowOf = (page: Page, title: string) => page.getByTestId('item-row').filter({ hasText: title });
const logRow = (page: Page, id: string) => page.getByTestId('history').locator(`[data-testid="history-log"][data-id="${id}"]`);

async function openHistory(page: Page): Promise<Locator> {
  await page.getByTestId('history-open').click();
  const history = page.getByTestId('history');
  await expect(history).toBeVisible();
  return history;
}

async function openLogSheet(page: Page, id: string): Promise<Locator> {
  await logRow(page, id).click();
  const sheet = page.getByTestId('log-sheet');
  await expect(sheet).toBeVisible();
  return sheet;
}

/** 振り返り → 記録のシート → 「項目を編集する」で編集画面を開く */
async function openEditFromLog(page: Page, logId: string): Promise<Locator> {
  const sheet = await openLogSheet(page, logId);
  await sheet.getByTestId('log-edit').click();
  await expect(page.getByTestId('log-sheet')).toHaveCount(0);
  const detail = page.getByTestId('detail-view');
  await expect(detail).toBeVisible();
  return detail;
}

/** その要素の真ん中で、いちばん上に出ているのがその要素（の中身）か */
async function isOnTop(el: Locator): Promise<boolean> {
  return el.evaluate((node) => {
    const r = node.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!hit && node.contains(hit);
  });
}

test.describe('#1 記録のシートの「項目を編集する」', () => {
  test('#1 項目が残っている記録のシートに「項目を編集する」があり、押すとシートが閉じ、編集画面が振り返りの上に開いてタイトル欄に項目のタイトルが入っている', async ({ page }) => {
    await seed(page);
    const history = await openHistory(page);

    const sheet = await openLogSheet(page, 'lb2');
    await expect(sheet.getByTestId('log-edit')).toHaveCount(1);
    await expect(sheet.getByTestId('log-edit')).toContainText('項目を編集する');
    await sheet.getByTestId('log-edit').click();

    await expect(page.getByTestId('log-sheet')).toHaveCount(0);
    const detail = page.getByTestId('detail-view');
    await expect(detail).toBeVisible();
    await expect(detail.getByTestId('detail-title')).toHaveValue('散歩する');
    // 振り返りは閉じずに後ろに残り、編集画面がその上に出ている
    await expect(history).toBeVisible();
    await expect.poll(() => isOnTop(detail)).toBe(true);
  });

  test('#1 項目を削除してある記録のシートには「項目を編集する」が出ない', async ({ page }) => {
    await seed(page);
    await openHistory(page);

    const sheet = await openLogSheet(page, 'lz');

    await expect(sheet.getByTestId('log-delete')).toHaveCount(1); // 前提：削除済みの記録のシート
    await expect(sheet.getByTestId('log-edit')).toHaveCount(0);
  });
});

test.describe('#2 単発で完了した項目を振り返りから直す', () => {
  test('#2 メモ・タグを直して保存すると項目は直り、active=false のまま一覧に出ない。記録の件数と写真の photoId はそのまま', async ({ page }) => {
    await seed(page);
    await openHistory(page);
    const detail = await openEditFromLog(page, 'la');

    await detail.getByTestId('detail-memo-toggle').click();
    await detail.getByTestId('detail-memo').fill('駅前の図書館へ');
    await detail.getByTestId('detail-tag-input').fill('用事');
    await detail.getByTestId('detail-tag-input').press('Enter');
    await expect(detail.getByTestId('detail-tag')).toHaveCount(2);
    await detail.getByTestId('detail-save').click();

    await expect(page.getByTestId('detail-view')).toHaveCount(0);
    await expect(page.getByTestId('history')).toBeVisible();
    await expect.poll(async () => (await saved(page)).items.find((i) => i.id === 'a')?.memo).toBe('駅前の図書館へ');
    const data = await saved(page);
    const a = data.items.find((i) => i.id === 'a') as SavedItem;
    expect(a.title).toBe('本を返す');
    expect(a.tags).toEqual(['読書', '用事']);
    expect(a.active).toBe(false);
    expect(a.lastDoneAt).toBe(A_DONE);
    expect(a.lastCompleteKind).toBe('once');
    expect(data.logs.map((l) => l.id)).toEqual(['lz', 'lb1', 'la', 'lb2']);
    expect(data.logs.find((l) => l.id === 'la')?.photoId).toBe('p1');

    // 振り返りの記録はそのまま、一覧には出ない
    await expect(page.getByTestId('history').getByTestId('history-log')).toHaveCount(4);
    await page.getByTestId('history-close').click();
    await expect(page.getByTestId('history')).toHaveCount(0);
    await expect(rowOf(page, '水を飲む')).toHaveCount(1);
    await expect(rowOf(page, '本を返す')).toHaveCount(0);
  });
});

test.describe('#3 タイトルを直すと、その項目の記録がすべて新しい名前になる（A1）', () => {
  test('#3 振り返りから「散歩する」を「公園を歩く」に直すと、その項目の記録2件の行と保存データの titleSnapshot が新しい名前になる。ほかの項目の記録は変わらない', async ({ page }) => {
    await seed(page);
    await openHistory(page);
    const detail = await openEditFromLog(page, 'lb2');

    await detail.getByTestId('detail-title').fill('公園を歩く');
    await detail.getByTestId('detail-save').click();

    await expect(page.getByTestId('detail-view')).toHaveCount(0);
    // 振り返りが描き直される
    await expect(logRow(page, 'lb2')).toContainText('公園を歩く');
    await expect(logRow(page, 'lb1')).toContainText('公園を歩く');
    await expect(logRow(page, 'lb2')).not.toContainText('散歩する');
    await expect(logRow(page, 'lb1')).not.toContainText('散歩する');
    await expect(logRow(page, 'la')).toContainText('本を返す');
    await expect(logRow(page, 'lz')).toContainText('古い日記');

    const data = await saved(page);
    expect(data.items.find((i) => i.id === 'b')?.title).toBe('公園を歩く');
    expect(data.logs.map((l) => [l.id, l.titleSnapshot])).toEqual([
      ['lz', '古い日記'],
      ['lb1', '公園を歩く'],
      ['la', '本を返す'],
      ['lb2', '公園を歩く'],
    ]);
  });
});

test.describe('#5 編集画面を閉じると振り返りに戻る', () => {
  test('#5 × で閉じると編集画面が消え、振り返りが見えたまま操作できる（記録を押すとシートが出る）', async ({ page }) => {
    await seed(page);
    await openHistory(page);
    const detail = await openEditFromLog(page, 'lb2');

    await detail.getByTestId('detail-close').click();

    await expect(page.getByTestId('detail-view')).toHaveCount(0);
    const history = page.getByTestId('history');
    await expect(history).toBeVisible();
    await expect.poll(() => isOnTop(history)).toBe(true);
    await openLogSheet(page, 'lb1');
  });

  test('#5 Esc で閉じると編集画面だけが消え、振り返りは閉じずに見えたまま操作できる', async ({ page }) => {
    await seed(page);
    await openHistory(page);
    await openEditFromLog(page, 'lb2');

    await page.keyboard.press('Escape');

    await expect(page.getByTestId('detail-view')).toHaveCount(0);
    const history = page.getByTestId('history');
    await expect(history).toBeVisible();
    await expect.poll(() => isOnTop(history)).toBe(true);
    await openLogSheet(page, 'lb1');
  });
});

test.describe('#6 編集画面で「この項目を削除」する', () => {
  test('#6 項目は消え、記録は残る。その記録のシートは「項目はもう削除してあります」の log-delete で、「項目を編集する」は無い', async ({ page }) => {
    await seed(page);
    await openHistory(page);
    const detail = await openEditFromLog(page, 'lb2');

    await detail.getByTestId('detail-delete').click();

    await expect(page.getByTestId('detail-view')).toHaveCount(0);
    await expect(page.getByTestId('history')).toBeVisible();
    await expect(page.getByTestId('toast')).toContainText('「散歩する」を削除しました');
    const data = await saved(page);
    expect(data.items.map((i) => i.id)).toEqual(['a', 'c']);
    expect(data.logs.map((l) => l.id)).toEqual(['lz', 'lb1', 'la', 'lb2']);
    await expect(page.getByTestId('history').getByTestId('history-log')).toHaveCount(4);

    const sheet = await openLogSheet(page, 'lb2');
    await expect(sheet.getByTestId('log-delete')).toContainText('項目はもう削除してあります');
    await expect(sheet.getByTestId('log-edit')).toHaveCount(0);
  });

  test('#6 トーストの「元に戻す」で項目が戻り、記録のシートに「項目を編集する」がまた出る。一覧にも戻っている', async ({ page }) => {
    await seed(page);
    await openHistory(page);
    const detail = await openEditFromLog(page, 'lb2');
    await detail.getByTestId('detail-delete').click();
    await expect(page.getByTestId('toast')).toContainText('「散歩する」を削除しました');

    await page.getByTestId('toast').getByTestId('toast-undo').click();

    await expect.poll(async () => (await saved(page)).items.map((i) => i.id)).toEqual(['a', 'b', 'c']);
    expect((await saved(page)).items.find((i) => i.id === 'b')?.title).toBe('散歩する');
    const sheet = await openLogSheet(page, 'lb2');
    await expect(sheet.getByTestId('log-edit')).toHaveCount(1);
    await sheet.getByTestId('log-sheet-cancel').click();
    await page.getByTestId('history-close').click();
    await expect(rowOf(page, '散歩する')).toHaveCount(1);
  });
});
