import { test, expect, type Page, type Locator } from '@playwright/test';
import { PALETTES } from '../src/domain/palettes';

// 段階2 の E2E：配色（承認済みテスト項目 #1）。
// 設定画面で配色を選ぶと、すぐ html の data-palette と meta[name="theme-color"] が変わり、再読み込み後も残る。
// 各テストは新しいブラウザコンテキストで、localStorage は空から始まる。

async function openSettings(page: Page): Promise<Locator> {
  await page.getByTestId('settings-open').click();
  const settings = page.getByTestId('settings');
  await expect(settings).toBeVisible();
  return settings;
}

/** 配色の選択肢のうち、選んでいるのが id だけであること */
async function expectChecked(settings: Locator, id: string): Promise<void> {
  for (const p of PALETTES) {
    const radio = settings.getByTestId(`palette-${p.id}`);
    await expect(radio).toHaveAttribute('role', 'radio');
    await expect(radio).toHaveAttribute('aria-checked', p.id === id ? 'true' : 'false');
  }
}

async function expectPaletteApplied(page: Page, id: string, themeColor: string): Promise<void> {
  await expect(page.locator('html')).toHaveAttribute('data-palette', id);
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', themeColor);
}

test('#1 初めて開いたときは標準の配色（data-palette=standard・theme-color #1F7A8C）で、設定画面でも標準が選ばれている', async ({ page }) => {
  await page.goto('./');

  await expectPaletteApplied(page, 'standard', '#1F7A8C');
  const settings = await openSettings(page);
  await expectChecked(settings, 'standard');
});

test('#1 5種すべて選べ、押すとすぐ色が変わり、再読み込み後も残る', async ({ page }) => {
  await page.goto('./');
  expect(PALETTES.map((p) => p.id)).toEqual(['standard', 'vivid', 'forest', 'gorgeous', 'natural']);

  // 標準は最後に選び直す（初期値のままでなく、選んだ結果として残ることを確かめる）
  const order = [...PALETTES.slice(1), PALETTES[0]];
  for (const p of order) {
    const settings = await openSettings(page);
    await settings.getByTestId(`palette-${p.id}`).click();

    // すぐ変わる（設定画面を閉じなくても）
    await expectPaletteApplied(page, p.id, p.themeColor);
    await expectChecked(settings, p.id);

    // 再読み込み後も残る
    await page.reload();
    await expectPaletteApplied(page, p.id, p.themeColor);
    await expectChecked(await openSettings(page), p.id);
    await page.reload();
  }
});
