import { test, expect, type Page, type Locator } from '@playwright/test';

// 設計 44：編集画面を軽く見せる（案2 設定があれば開く。2026-12-04 ユーザー承認）。承認済みテスト項目 #1〜#3。
// 「いつ」「時間帯」「URL」「シェアに出す」を「くわしく」の見出し（detail-more-toggle）の下に畳む。
// 時刻は page.clock で日本時間に固定する。2026-12-01 は火曜（平日）、20時は「夜」の時間帯
// （平日の項目・夜の項目も、ふだんの行に出るので、そのまま行から編集画面を開ける）。
// 各テストは新しいブラウザコンテキストで、localStorage は「チュートリアル済み」の印だけ（playwright.config.ts の storageState）。

test.use({ timezoneId: 'Asia/Tokyo' });

const STORAGE_KEY = 'yaruzo-list:data';
const NOW = new Date('2026-12-01T20:00:00+09:00');
const URL_A = 'https://example.com/doc';

type SeedItem = {
  id: string;
  title: string;
  when?: 'any' | 'weekday' | 'holiday';
  daypart?: 'morning' | 'noon' | 'night';
  url?: string;
  noShare?: true;
};
type SavedItem = { id: string; title: string; when?: unknown; daypart?: unknown; url?: unknown; noShare?: unknown };

/** 保存データの項目を id で探す */
async function savedItem(page: Page, id: string): Promise<SavedItem> {
  const raw = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
  const items = (JSON.parse(raw as string) as { items: SavedItem[] }).items;
  const found = items.find((i) => i.id === id);
  expect(found, `保存データに id=${id} がある`).toBeTruthy();
  return found as SavedItem;
}

function rowOf(page: Page, title: string): Locator {
  return page.getByTestId('item-row').filter({ hasText: title });
}

/**
 * 5分・プライベートの項目を入れて読み直す。今日を「開いた日」に入れておく（あいさつの帯を出さない）。
 * 最初に開いたときに今日が記録・保存されるので、それを待ってから上書きする。
 */
async function seedAndReload(page: Page, items: SeedItem[]): Promise<void> {
  await page.clock.setFixedTime(NOW);
  await page.goto('./');
  await expect(page.getByTestId('greeting-banner')).toBeVisible();
  await page.evaluate(
    ({ STORAGE_KEY, items }) => {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          version: 1,
          items: items.map((i, n) => ({
            tags: [],
            area: 'private',
            size: 'short',
            active: true,
            createdAt: `2026-11-0${n + 1}T01:00:00.000Z`,
            when: 'any',
            ...i,
          })),
          logs: [],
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
          },
        }),
      );
    },
    { STORAGE_KEY, items },
  );
  await page.reload();
  await expect(page.getByTestId('greeting-banner')).toHaveCount(0);
  await expect(page.getByTestId('item-row')).toHaveCount(items.length);
}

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

/** 「くわしく」の下の4つ（いつ・時間帯・URL・シェアに出す） */
function moreFields(detail: Locator): Locator[] {
  return [
    detail.getByTestId('detail-when-any'),
    detail.getByTestId('detail-daypart-any'),
    detail.getByTestId('detail-url'),
    detail.getByTestId('detail-share'),
  ];
}

/** 「くわしく」が開いていて、4つが見える */
async function expectMoreOpen(detail: Locator): Promise<void> {
  await expect(detail.getByTestId('detail-more-toggle')).toHaveAttribute('aria-expanded', 'true');
  await expect(detail.locator('#detail-more-body')).toBeVisible();
  for (const field of moreFields(detail)) await expect(field).toBeVisible();
}

/** 「くわしく」が畳まれていて、4つが見えない（DOM には残っている） */
async function expectMoreClosed(detail: Locator): Promise<void> {
  await expect(detail.getByTestId('detail-more-toggle')).toHaveAttribute('aria-expanded', 'false');
  await expect(detail.locator('#detail-more-body')).toBeHidden();
  for (const field of moreFields(detail)) {
    await expect(field).toHaveCount(1);
    await expect(field).toBeHidden();
  }
}

test('#1 何も設定の無い項目：よく使う欄とメモの見出しは見え、いつ・時間帯・URL・シェアは畳まれている。「くわしく」を押すたびに開け閉めできる', async ({ page }) => {
  await seedAndReload(page, [{ id: 'a', title: '本を読む' }]);
  const detail = await openDetail(page, '本を読む');

  // よく使う欄とメモの見出しは見えている
  await expect(detail.getByTestId('detail-title')).toBeVisible();
  await expect(detail.getByTestId('detail-title')).toHaveValue('本を読む');
  await expect(detail.getByTestId('detail-size-short')).toBeVisible();
  await expect(detail.getByTestId('detail-area-private')).toBeVisible();
  await expect(detail.getByTestId('detail-tag-input')).toBeVisible();
  await expect(detail.getByTestId('detail-memo-toggle')).toBeVisible();

  // 「くわしく」の見出し：<button>、文字は「くわしく」、aria-controls は中身（detail-more-body）を指す
  const toggle = detail.getByTestId('detail-more-toggle');
  await expect(toggle).toBeVisible();
  expect(await toggle.evaluate((el) => el.tagName)).toBe('BUTTON');
  await expect(toggle).toContainText('くわしく');
  await expect(toggle).toHaveAttribute('aria-controls', 'detail-more-body');
  await expect(page.locator('[id="detail-more-body"]')).toHaveCount(1);

  // 最初は畳まれている
  await expectMoreClosed(detail);

  // 押すと開く
  await toggle.click();
  await expectMoreOpen(detail);

  // もう一度押すと畳む
  await toggle.click();
  await expectMoreClosed(detail);
});

test.describe('#2 どれか1つでも設定してある項目は、最初から「くわしく」が開いている', () => {
  test('#2 いつ＝平日 の項目は最初から開いていて、「平日」が選ばれている', async ({ page }) => {
    await seedAndReload(page, [{ id: 'a', title: '日報を書く', when: 'weekday' }]);
    const detail = await openDetail(page, '日報を書く');

    await expectMoreOpen(detail);
    await expect(detail.getByTestId('detail-when-weekday')).toHaveAttribute('aria-pressed', 'true');
  });

  test('#2 時間帯＝夜 の項目は最初から開いていて、「夜」が選ばれている', async ({ page }) => {
    await seedAndReload(page, [{ id: 'a', title: 'ストレッチ', daypart: 'night' }]);
    const detail = await openDetail(page, 'ストレッチ');

    await expectMoreOpen(detail);
    await expect(detail.getByTestId('detail-daypart-night')).toHaveAttribute('aria-pressed', 'true');
  });

  test('#2 URL がある項目は最初から開いていて、URL が入っている', async ({ page }) => {
    await seedAndReload(page, [{ id: 'a', title: '記事を読む', url: URL_A }]);
    const detail = await openDetail(page, '記事を読む');

    await expectMoreOpen(detail);
    await expect(detail.getByTestId('detail-url')).toHaveValue(URL_A);
  });

  test('#2 シェアしない（noShare）項目は最初から開いていて、「シェアに出す」の✓が外れている', async ({ page }) => {
    await seedAndReload(page, [{ id: 'a', title: '病院に行く', noShare: true }]);
    const detail = await openDetail(page, '病院に行く');

    await expectMoreOpen(detail);
    await expect(detail.getByTestId('detail-share')).not.toBeChecked();
  });
});

test.describe('#3 畳んだまま保存しても、いつ・時間帯・URL・シェアの値は変わらない', () => {
  test('#3 何も設定の無い項目：畳んだまま（何も触らず）タイトルだけ変えて保存すると、いつ＝いつでも のまま、時間帯・URL・noShare は付かない', async ({ page }) => {
    await seedAndReload(page, [{ id: 'a', title: '本を読む' }]);
    // 前提
    const before = await savedItem(page, 'a');
    expect(before.when).toBe('any');
    expect('daypart' in before).toBe(false);
    expect('url' in before).toBe(false);
    expect('noShare' in before).toBe(false);

    const detail = await openDetail(page, '本を読む');
    await expectMoreClosed(detail);
    await detail.getByTestId('detail-title').fill('小説を読む');
    await detail.getByTestId('detail-save').click();

    await expect(page.getByTestId('detail-view')).toHaveCount(0);
    const after = await savedItem(page, 'a');
    expect(after.title).toBe('小説を読む');
    expect(after.when).toBe('any');
    expect('daypart' in after).toBe(false);
    expect('url' in after).toBe(false);
    expect('noShare' in after).toBe(false);
  });

  test('#3 4つとも設定した項目：開いている「くわしく」を閉じてからタイトルだけ変えて保存しても、平日・夜・URL・noShare のまま', async ({ page }) => {
    await seedAndReload(page, [{ id: 'a', title: '資料を読む', when: 'weekday', daypart: 'night', url: URL_A, noShare: true }]);

    const detail = await openDetail(page, '資料を読む');
    await expectMoreOpen(detail);
    await detail.getByTestId('detail-more-toggle').click();
    await expectMoreClosed(detail);
    await detail.getByTestId('detail-title').fill('論文を読む');
    await detail.getByTestId('detail-save').click();

    await expect(page.getByTestId('detail-view')).toHaveCount(0);
    const after = await savedItem(page, 'a');
    expect(after.title).toBe('論文を読む');
    expect(after.when).toBe('weekday');
    expect(after.daypart).toBe('night');
    expect(after.url).toBe(URL_A);
    expect(after.noShare).toBe(true);
  });
});
