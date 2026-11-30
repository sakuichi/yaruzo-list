import { test, expect, type Page } from '@playwright/test';

// 段階6のレビューの指摘（2026-12-01）を確かめるテスト。
// ① iPhone の Safari で初めて開くと、ホーム画面追加の案内が先に出て、閉じるとチュートリアルが出る。あいさつの帯は出ない（O-1）
// ② チュートリアルを開いているあいだは、後ろの画面を操作できない
// ③ 吹き出しはキーボードを押しても消え、二度と出ない。何度出しても1つだけ
// ④ 設定の「もう一度見る」で、今のタブが「やらないこと」や「時間あり」でも、登録した項目が見えるタブに切り替わり、吹き出しも出る
// ⑤ 設定の「もう一度見る」で、その分野のテーマがすでに3つあるときは、書いたテーマを黙って捨てずに知らせる

const STORAGE_KEY = 'yaruzo-list:data';
const EMPTY = { cookies: [], origins: [] };

async function saved(page: Page): Promise<{ prefs: Record<string, unknown>; items: { title: string }[]; themes: { text: string }[] }> {
  return JSON.parse((await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY)) as string);
}

test.describe('空のデータから', () => {
  test.use({ storageState: EMPTY });

  test('① iPhone の Safari では、案内のあとにチュートリアルが出る。帯は出ない', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'iphone-webkit', 'iPhone の Safari 相当（WebKit・iPhone の UA）だけで確かめる');
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'standalone', { get: () => false, configurable: true });
    });
    await page.goto('./');

    const guide = page.getByTestId('install-guide');
    await expect(guide).toBeVisible();
    await expect(page.getByTestId('tutorial')).toHaveCount(0);
    await guide.getByTestId('install-guide-later').click();

    await expect(page.getByTestId('tutorial')).toBeVisible();
    await expect(page.getByTestId('tutorial-step')).toHaveText('1 / 3');
    await expect(page.getByTestId('greeting-banner')).toHaveCount(0);
  });

  test('② チュートリアルを開いているあいだは、後ろの画面（入力欄・タブ）を操作できない', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByTestId('tutorial')).toBeVisible();

    expect(await page.evaluate(() => (document.querySelector('#app') as HTMLElement).inert)).toBe(true);
    await expect(page.getByTestId('entry-title')).not.toBeFocused();
    // Tab キーで後ろの入力欄に移れない
    for (let i = 0; i < 8; i++) await page.keyboard.press('Tab');
    await expect(page.getByTestId('entry-title')).not.toBeFocused();
  });

  test('③ 吹き出しは、キーボードを押しても消え、二度と出ない', async ({ page }) => {
    await page.goto('./');
    await page.getByTestId('tutorial-skip').click();
    await page.getByTestId('tutorial-skip').click();
    await page.getByTestId('tutorial-title').fill('机の上を片付ける');
    await page.getByTestId('tutorial-add').click();
    await expect(page.getByTestId('check-hint')).toBeVisible();

    await page.keyboard.press('Tab');

    await expect(page.getByTestId('check-hint')).toHaveCount(0);
    expect((await saved(page)).prefs.checkHintDone).toBe(true);
  });
});

/** チュートリアル済み・吹き出しはまだ・指定の状態で開き、設定から「もう一度見る」 */
async function rerun(page: Page, prefs: Record<string, unknown>, themes: unknown[] = []): Promise<void> {
  await page.goto('./');
  await page.evaluate(
    ({ key, prefs, themes }) => {
      localStorage.setItem(
        key,
        JSON.stringify({ version: 1, items: [], logs: [], themes, visit: { days: [] }, prefs: { tutorialDone: true, checkHintDone: false, ...prefs } }),
      );
    },
    { key: STORAGE_KEY, prefs, themes },
  );
  await page.reload();
  const banner = page.getByTestId('greeting-banner');
  if (await banner.isVisible()) await banner.click();
  await page.getByTestId('settings-open').click();
  await page.getByTestId('settings-tutorial').click();
  await expect(page.getByTestId('tutorial')).toBeVisible();
}

test('④ 「やらないこと」のタブ・「時間あり」の絞り込み・5分のグループを畳んだ状態でも、もう一度見るで登録した項目が見え、吹き出しが出る', async ({ page }) => {
  await rerun(page, { area: 'avoid', sizeFilter: 'long', collapsed: { short: true, long: false } });
  await page.getByTestId('tutorial-skip').click();
  await page.getByTestId('tutorial-skip').click();
  await page.getByTestId('tutorial-title').fill('机の上を片付ける');
  await page.getByTestId('tutorial-add').click();

  await expect(page.getByTestId('item-row').filter({ hasText: '机の上を片付ける' })).toBeVisible();
  await expect(page.getByTestId('check-hint')).toBeVisible();
});

test('⑤ その分野のテーマがすでに3つあるとき、書いたテーマは捨てずに知らせる（トースト）', async ({ page }) => {
  const themes = ['a', 'b', 'c'].map((t, i) => ({ id: `w${i}`, area: 'work', text: `仕事のテーマ${t}` }));
  await rerun(page, { area: 'all' }, themes);
  await page.getByTestId('tutorial-area-work').click();
  await page.getByTestId('tutorial-theme').fill('4つ目のテーマ');
  await page.getByTestId('tutorial-next').click();

  await expect(page.getByTestId('toast')).toContainText('3つまで');
  expect((await saved(page)).themes.map((t) => t.text)).toEqual(['仕事のテーマa', '仕事のテーマb', '仕事のテーマc']);
});
