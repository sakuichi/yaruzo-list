import { test, expect, type Page, type Locator } from '@playwright/test';

// 設計案 11：段階4-1 テーマ（要件 T-1〜T-4）。承認済みテスト項目 #7・#8・#9。
// 各テストは新しいブラウザコンテキストで、localStorage は空から始まる。

const STORAGE_KEY = 'yaruzo-list:data';

type SavedTheme = { id: string; area: 'work' | 'private'; text: string };
type SavedData = { themes: SavedTheme[]; prefs: Record<string, unknown> };

async function saved(page: Page): Promise<SavedData> {
  const raw = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
  return JSON.parse(raw as string) as SavedData;
}

/** テーマを入れて読み直す（prefs に themeBarCollapsed は入れない＝古いデータと同じ） */
async function seedThemesAndReload(page: Page, themes: SavedTheme[]): Promise<void> {
  await page.goto('./');
  await page.evaluate(
    ({ STORAGE_KEY, themes }) => {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          version: 1,
          items: [],
          logs: [],
          themes,
          prefs: { area: 'all', sizeFilter: 'all', sort: 'size', lastArea: 'private', lastSize: 'short', dockOpen: true },
        }),
      );
    },
    { STORAGE_KEY, themes },
  );
  await page.reload();
  await expect(page.getByTestId('theme-bar')).toBeVisible();
}

/** テーマの1行を開いて「編集」からシートを開く */
async function openSheetFromEdit(page: Page): Promise<Locator> {
  const toggle = page.getByTestId('theme-toggle');
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  await page.getByTestId('theme-edit').click();
  const sheet = page.getByTestId('theme-sheet');
  await expect(sheet).toBeVisible();
  return sheet;
}

const visibleItems = (page: Page) => page.getByTestId('theme-item').filter({ visible: true });

test.describe('#7 テーマを書く・表示する', () => {
  test('#7 テーマが無いときは「＋ テーマを書く」だけ。書くと1行に1件目と「ほか◯件」が出る。分野のタブではその分野だけ', async ({ page }) => {
    await page.goto('./');
    const bar = page.getByTestId('theme-bar');
    await expect(bar).toBeVisible();
    await expect(bar.getByTestId('theme-add')).toHaveText('＋ テーマを書く');
    await expect(bar.getByTestId('theme-toggle')).toHaveCount(0);

    await bar.getByTestId('theme-add').click();
    const sheet = page.getByTestId('theme-sheet');
    await expect(sheet).toBeVisible();
    // 「すべて」タブでは両方の分野の欄が3つずつ、空で出る
    for (const area of ['work', 'private']) {
      for (const n of [0, 1, 2]) {
        await expect(sheet.getByTestId(`theme-input-${area}-${n}`)).toBeVisible();
        await expect(sheet.getByTestId(`theme-input-${area}-${n}`)).toHaveValue('');
      }
    }
    await sheet.getByTestId('theme-input-work-0').fill('後輩が頼れる存在になる');
    await sheet.getByTestId('theme-input-work-1').fill('定時で帰る');
    await sheet.getByTestId('theme-input-private-0').fill('毎日歩く');
    await sheet.getByTestId('theme-input-private-1').fill('本を月2冊');
    await sheet.getByTestId('theme-input-private-2').fill('早く寝る');
    await sheet.getByTestId('theme-save').click();

    await expect(page.getByTestId('theme-sheet')).toBeHidden();
    const toggle = bar.getByTestId('theme-toggle');
    await expect(bar.getByTestId('theme-add')).toHaveCount(0);
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle.getByTestId('theme-first')).toHaveText('後輩が頼れる存在になる');
    await expect(toggle.getByTestId('theme-more')).toHaveText('ほか4件');
    const themes = (await saved(page)).themes;
    expect(themes.filter((t) => t.area === 'work').map((t) => t.text)).toEqual(['後輩が頼れる存在になる', '定時で帰る']);
    expect(themes.filter((t) => t.area === 'private').map((t) => t.text)).toEqual(['毎日歩く', '本を月2冊', '早く寝る']);

    // 仕事のタブ：仕事のテーマだけ
    await page.getByTestId('tab-work').click();
    await expect(bar.getByTestId('theme-first')).toHaveText('後輩が頼れる存在になる');
    await expect(bar.getByTestId('theme-more')).toHaveText('ほか1件');

    // プライベートのタブ：プライベートのテーマだけ
    await page.getByTestId('tab-private').click();
    await expect(bar.getByTestId('theme-first')).toHaveText('毎日歩く');
    await expect(bar.getByTestId('theme-more')).toHaveText('ほか2件');
  });

  test('#7 分野のタブの編集シートはその分野の欄だけで、既存のテーマが入っている。空欄にして保存すると1件になり「ほか◯件」が消える', async ({ page }) => {
    await seedThemesAndReload(page, [
      { id: 'w1', area: 'work', text: '後輩が頼れる存在になる' },
      { id: 'p1', area: 'private', text: '毎日歩く' },
      { id: 'w2', area: 'work', text: '定時で帰る' },
    ]);
    await page.getByTestId('tab-work').click();
    await expect(page.getByTestId('theme-more')).toHaveText('ほか1件');

    const sheet = await openSheetFromEdit(page);
    await expect(sheet.getByTestId('theme-input-work-0')).toHaveValue('後輩が頼れる存在になる');
    await expect(sheet.getByTestId('theme-input-work-1')).toHaveValue('定時で帰る');
    await expect(sheet.getByTestId('theme-input-work-2')).toHaveValue('');
    for (const n of [0, 1, 2]) await expect(sheet.getByTestId(`theme-input-private-${n}`)).toHaveCount(0);

    await sheet.getByTestId('theme-input-work-1').fill('');
    await sheet.getByTestId('theme-save').click();

    await expect(page.getByTestId('theme-sheet')).toBeHidden();
    const toggle = page.getByTestId('theme-toggle');
    // 「編集」のために開いたので、畳んで1行の表示を確かめる
    if ((await toggle.getAttribute('aria-expanded')) === 'true') await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByTestId('theme-first')).toHaveText('後輩が頼れる存在になる');
    await expect(page.getByTestId('theme-more')).toHaveCount(0);
    const themes = (await saved(page)).themes;
    expect(themes.filter((t) => t.area === 'work').map((t) => t.text)).toEqual(['後輩が頼れる存在になる']);
    // ほかの分野のテーマは変わらない
    expect(themes.filter((t) => t.area === 'private').map((t) => t.text)).toEqual(['毎日歩く']);
  });

  test('#7 表示中の分野にテーマが無いときは「＋ テーマを書く」だけ（ほかの分野にあっても）', async ({ page }) => {
    await seedThemesAndReload(page, [{ id: 'p1', area: 'private', text: '毎日歩く' }]);
    await expect(page.getByTestId('theme-first')).toHaveText('毎日歩く'); // 前提：「すべて」では出る
    await expect(page.getByTestId('theme-more')).toHaveCount(0);

    await page.getByTestId('tab-work').click();

    await expect(page.getByTestId('theme-add')).toHaveText('＋ テーマを書く');
    await expect(page.getByTestId('theme-toggle')).toHaveCount(0);
    await expect(page.getByTestId('theme-first')).toHaveCount(0);
  });
});

test.describe('#8 テーマの1行の開閉', () => {
  test('#8 押すと開いて全部のテーマと「編集」が出る。もう一度押すと畳む。開閉は保存され、読み直しても残る', async ({ page }) => {
    await seedThemesAndReload(page, [
      { id: 'p1', area: 'private', text: '毎日歩く' },
      { id: 'w1', area: 'work', text: '後輩が頼れる存在になる' },
      { id: 'w2', area: 'work', text: '定時で帰る' },
    ]);
    const toggle = page.getByTestId('theme-toggle');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(visibleItems(page)).toHaveCount(0);
    await expect(page.getByTestId('theme-edit')).toBeHidden();

    await toggle.click();

    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(visibleItems(page)).toHaveText(['後輩が頼れる存在になる', '定時で帰る', '毎日歩く']);
    await expect(page.getByTestId('theme-edit')).toBeVisible();
    await expect(page.getByTestId('theme-edit')).toHaveText('編集');
    expect((await saved(page)).prefs.themeBarCollapsed).toBe(false);

    await page.reload();
    await expect(page.getByTestId('theme-toggle')).toHaveAttribute('aria-expanded', 'true');
    await expect(visibleItems(page)).toHaveText(['後輩が頼れる存在になる', '定時で帰る', '毎日歩く']);

    await page.getByTestId('theme-toggle').click();

    await expect(page.getByTestId('theme-toggle')).toHaveAttribute('aria-expanded', 'false');
    await expect(visibleItems(page)).toHaveCount(0);
    await expect(page.getByTestId('theme-edit')).toBeHidden();
    expect((await saved(page)).prefs.themeBarCollapsed).toBe(true);

    await page.reload();
    await expect(page.getByTestId('theme-toggle')).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByTestId('theme-first')).toHaveText('後輩が頼れる存在になる');
    await expect(page.getByTestId('theme-more')).toHaveText('ほか2件');
    await expect(visibleItems(page)).toHaveCount(0);
  });
});

test.describe('#9 テーマの文字は HTML として解釈しない', () => {
  const EVIL = '<img src=x onerror=alert(1)>';

  test('#9 シートで書いたテーマの文字は、そのままの文字で表示され、img 要素ができない', async ({ page }) => {
    let dialogs = 0;
    page.on('dialog', async (d) => {
      dialogs++;
      await d.dismiss();
    });
    await page.goto('./');
    await page.getByTestId('theme-add').click();
    await page.getByTestId('theme-input-work-0').fill(EVIL);
    await page.getByTestId('theme-save').click();

    await expect(page.getByTestId('theme-first')).toHaveText(EVIL);
    expect(await page.getByTestId('theme-first').evaluate((el) => el.textContent)).toBe(EVIL);
    await expect(page.getByTestId('theme-bar').locator('img')).toHaveCount(0);

    await page.getByTestId('theme-toggle').click();
    await expect(visibleItems(page)).toHaveText([EVIL]);
    await expect(page.getByTestId('theme-bar').locator('img')).toHaveCount(0);

    // 編集シートの入力欄にも、文字のまま入る
    await page.getByTestId('theme-edit').click();
    await expect(page.getByTestId('theme-input-work-0')).toHaveValue(EVIL);
    await expect(page.getByTestId('theme-sheet').locator('img')).toHaveCount(0);
    expect(dialogs).toBe(0);
  });

  test('#9 保存データにあるテーマの文字も、読み直したときに HTML として解釈されない', async ({ page }) => {
    let dialogs = 0;
    page.on('dialog', async (d) => {
      dialogs++;
      await d.dismiss();
    });
    await seedThemesAndReload(page, [{ id: 'w1', area: 'work', text: EVIL }]);

    await expect(page.getByTestId('theme-first')).toHaveText(EVIL);
    expect(await page.getByTestId('theme-first').evaluate((el) => el.textContent)).toBe(EVIL);
    await expect(page.locator('img[src="x"]')).toHaveCount(0);
    expect(dialogs).toBe(0);
  });
});
