import { test, expect, type Page, type Locator } from '@playwright/test';

// 設計 34：編集画面のメモ欄を畳んでおく（案1 見出しで開け閉め。2026-12-02 ユーザー承認）。承認済みテスト項目 #1〜#5。
// 時刻は page.clock で日本時間に固定する。各テストは新しいブラウザコンテキストで、localStorage は空から始まる。

test.use({ timezoneId: 'Asia/Tokyo' });

const STORAGE_KEY = 'yaruzo-list:data';
const NOW = new Date('2026-12-01T10:00:00+09:00');
const MEMO = '駅前の本屋で\n文庫を探す';
const WALK_MEMO = '川沿いを\n30分歩く';

type SavedItem = { id: string; title: string; memo?: unknown };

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
 * 5分の項目2件を入れて読み直す。
 * 本を読む（id=a）はメモ無し、散歩する（id=b）は保存データで memo に WALK_MEMO を入れておく。
 * 最初に開いたときに今日が「開いた日」に記録されるので、それを残したまま項目だけ入れ替える
 * （読み直したときにあいさつの帯が一覧に重ならないように）。
 */
async function seedAndReload(page: Page): Promise<void> {
  await page.clock.setFixedTime(NOW);
  await page.goto('./');
  // その日初めて開くと帯が出て、今日が記録・保存される（それを待ってから書き換える）
  await expect(page.getByTestId('greeting-banner')).toBeVisible();
  await page.evaluate(
    ({ STORAGE_KEY, WALK_MEMO }) => {
      const data = JSON.parse(localStorage.getItem(STORAGE_KEY) as string);
      const item = (id: string, title: string, createdAt: string) => ({
        id,
        title,
        tags: [],
        area: 'private',
        size: 'short',
        active: true,
        createdAt,
        when: 'any',
      });
      data.items = [
        item('a', '本を読む', '2026-11-01T01:00:00.000Z'),
        { ...item('b', '散歩する', '2026-11-02T01:00:00.000Z'), memo: WALK_MEMO },
      ];
      data.logs = [];
      data.prefs = { ...data.prefs, area: 'all', sizeFilter: 'all', sort: 'size', dockOpen: true };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    },
    { STORAGE_KEY, WALK_MEMO },
  );
  await page.reload();
  await dismissBanner(page);
  await expect(page.getByTestId('item-row')).toHaveCount(2);
}

/** あいさつの帯が出ていたら押して消す（帯は一覧に重なって出る） */
async function dismissBanner(page: Page): Promise<void> {
  const banner = page.getByTestId('greeting-banner');
  if (await banner.isVisible()) {
    await banner.click();
    await expect(banner).toBeHidden();
  }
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

test('#1 メモが空の項目：開いた直後はメモの入力欄が見えず、見出しは aria-expanded="false"', async ({ page }) => {
  await seedAndReload(page);
  const detail = await openDetail(page, '本を読む');

  const toggle = detail.getByTestId('detail-memo-toggle');
  await expect(toggle).toBeVisible();
  // 見出しは「メモ」を含む <button type="button">
  expect(await toggle.evaluate((el) => el.tagName)).toBe('BUTTON');
  await expect(toggle).toHaveAttribute('type', 'button');
  await expect(toggle).toContainText('メモ');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  // aria-controls は画面の中にある要素を指している
  const controls = await toggle.getAttribute('aria-controls');
  expect(controls ?? '').not.toBe('');
  await expect(page.locator(`[id="${controls}"]`)).toHaveCount(1);

  // 入力欄は DOM には残っているが見えない（中身は空）
  const memo = detail.getByTestId('detail-memo');
  await expect(memo).toHaveCount(1);
  await expect(memo).toBeHidden();
  await expect(memo).toHaveValue('');
});

test('#2 見出しを押すと開いてカーソルが入る。書いて保存するとメモが残り、開き直すと最初から開いて中身が見える', async ({ page }) => {
  await seedAndReload(page);
  const detail = await openDetail(page, '本を読む');
  const toggle = detail.getByTestId('detail-memo-toggle');
  const memo = detail.getByTestId('detail-memo');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false'); // 前提
  await expect(memo).toBeHidden(); // 前提

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(memo).toBeVisible();
  await expect(memo).toBeFocused();

  // 書いて保存する
  await memo.fill(MEMO);
  await detail.getByTestId('detail-save').click();

  await expect(page.getByTestId('detail-view')).toHaveCount(0);
  expect((await savedItem(page, 'a')).memo).toBe(MEMO);

  // 開き直すと、メモがあるので最初から開いて中身が見える
  const again = await openDetail(page, '本を読む');
  await expect(again.getByTestId('detail-memo-toggle')).toHaveAttribute('aria-expanded', 'true');
  await expect(again.getByTestId('detail-memo')).toBeVisible();
  await expect(again.getByTestId('detail-memo')).toHaveValue(MEMO);
});

test('#3 メモがある項目：開いた直後から入力欄が見え、中身が入っている（aria-expanded="true"）', async ({ page }) => {
  await seedAndReload(page);
  expect((await savedItem(page, 'b')).memo).toBe(WALK_MEMO); // 前提

  const detail = await openDetail(page, '散歩する');
  await expect(detail.getByTestId('detail-memo-toggle')).toHaveAttribute('aria-expanded', 'true');
  await expect(detail.getByTestId('detail-memo')).toBeVisible();
  await expect(detail.getByTestId('detail-memo')).toHaveValue(WALK_MEMO);
});

test('#4 書いたあと見出しで畳んでから保存しても、メモは保存される', async ({ page }) => {
  await seedAndReload(page);
  const detail = await openDetail(page, '本を読む');
  const toggle = detail.getByTestId('detail-memo-toggle');
  const memo = detail.getByTestId('detail-memo');

  await toggle.click();
  await expect(memo).toBeVisible();
  await memo.fill(MEMO);

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(memo).toBeHidden();
  // 畳んでも中身は残っている
  await expect(memo).toHaveValue(MEMO);

  await detail.getByTestId('detail-save').click();

  await expect(page.getByTestId('detail-view')).toHaveCount(0);
  expect((await savedItem(page, 'a')).memo).toBe(MEMO);
});

test('#5 見出しはキーボード（Enter・Space）でも開け閉めできる', async ({ page }) => {
  await seedAndReload(page);
  const detail = await openDetail(page, '本を読む');
  const toggle = detail.getByTestId('detail-memo-toggle');
  const memo = detail.getByTestId('detail-memo');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false'); // 前提

  // Enter で開く
  await toggle.focus();
  await expect(toggle).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(memo).toBeVisible();

  // （開くとカーソルが入力欄へ移るので、見出しにフォーカスを戻してから）Enter で畳む
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(memo).toBeHidden();

  // Space で開く
  await toggle.focus();
  await page.keyboard.press('Space');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(memo).toBeVisible();

  // Space で畳む
  await toggle.focus();
  await page.keyboard.press('Space');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(memo).toBeHidden();

  // キー操作で入力欄に文字は入っていない
  await expect(memo).toHaveValue('');
});
