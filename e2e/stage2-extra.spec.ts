import { test, expect, type Page } from '@playwright/test';
import { PALETTES } from '../src/domain/palettes';

// 段階2 の追加の E2E（test-writer の提案のうち、ユーザーが承認したもの）。
// 各テストは新しいブラウザコンテキストで、localStorage は空から始まる。

/** 項目2件・やった記録1件の保存データを入れて読み直す */
async function seedAndReload(page: Page): Promise<void> {
  await page.goto('./');
  await page.evaluate(() => {
    const item = (id: string, title: string) => ({
      id,
      title,
      tags: [],
      area: 'private',
      size: 'short',
      active: true,
      createdAt: new Date().toISOString(),
      when: 'any',
    });
    localStorage.setItem(
      'yaruzo-list:data',
      JSON.stringify({
        version: 1,
        items: [item('a', '本を読む'), item('b', '散歩する')],
        logs: [{ id: 'l1', itemId: 'a', titleSnapshot: '本を読む', size: 'short', doneAt: new Date().toISOString(), kind: 'repeat' }],
        prefs: { area: 'all', sizeFilter: 'all', sort: 'size', lastArea: 'private', lastSize: 'short', dockOpen: true },
      }),
    );
  });
  await page.reload();
  await expect(page.getByTestId('item-row')).toHaveCount(2);
}

test('全削除の確認シートに、消える項目と記録の件数が出る', async ({ page }) => {
  await seedAndReload(page);
  await page.getByTestId('settings-open').click();
  await page.getByTestId('settings-delete').click();

  const sheet = page.getByTestId('delete-confirm');
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText('項目 2件');
  await expect(sheet).toContainText('やった記録 1件');
});

test('全削除すると、配色も標準に戻る（再読み込みしても標準）', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('settings-open').click();
  await page.getByTestId('palette-forest').click();
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'forest');

  await page.getByTestId('settings-delete').click();
  await page.getByTestId('delete-ok').click();

  await expect(page.locator('html')).toHaveAttribute('data-palette', 'standard');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#1F7A8C');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'standard');
});

test('共有で開いたあとに再読み込みしても、入力欄に二重に入らず、登録もされない', async ({ page }) => {
  await page.goto('./?' + new URLSearchParams({ title: '記事', text: 'https://example.com/a' }).toString());
  await expect(page.getByTestId('entry-title')).toHaveValue('記事');
  await expect.poll(() => page.evaluate(() => location.search)).toBe('');

  await page.reload();

  await expect(page.getByTestId('entry-title')).toHaveValue('');
  await expect(page.getByTestId('item-row')).toHaveCount(0);
  expect(await page.evaluate(() => location.search)).toBe('');
});

test('配色ごとの色が重ならない（仕事とプライベートの色が違い、5種の組み合わせもすべて違う）', async ({ page }) => {
  await page.goto('./');
  const colors = await page.evaluate((ids) => {
    const html = document.documentElement;
    return ids.map((id) => {
      html.dataset.palette = id;
      const cs = getComputedStyle(html);
      return { id, work: cs.getPropertyValue('--work-line').trim(), priv: cs.getPropertyValue('--priv-line').trim() };
    });
  }, PALETTES.map((p) => p.id));

  for (const c of colors) {
    expect(c.work, `${c.id} の仕事の色`).not.toBe('');
    expect(c.priv, `${c.id} のプライベートの色`).not.toBe('');
    expect(c.work, `${c.id} は仕事とプライベートが違う色`).not.toBe(c.priv);
  }
  const pairs = colors.map((c) => `${c.work}/${c.priv}`);
  expect(new Set(pairs).size).toBe(PALETTES.length);
});
