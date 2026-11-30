import { test, expect, type Page, type Locator } from '@playwright/test';

// 折り畳み・登録後の「＋詳細」の追加の E2E（test-writer の提案のうち、ユーザーが OK したもの）。

/** 「5分」2件・「時間あり」1件の保存データを入れて読み直す */
async function seed(page: Page): Promise<void> {
  await page.goto('./');
  await page.evaluate(() => {
    const item = (id: string, title: string, size: 'short' | 'long', minutesAgo: number) => ({
      id,
      title,
      tags: [],
      area: 'private',
      size,
      active: true,
      createdAt: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
      when: 'any',
    });
    localStorage.setItem(
      'yaruzo-list:data',
      JSON.stringify({
        version: 1,
        items: [item('a', '本を読む', 'short', 3), item('b', '散歩する', 'short', 2), item('c', '部屋を片付ける', 'long', 1)],
        logs: [],
        prefs: { area: 'all', sizeFilter: 'all', sort: 'size', lastArea: 'private', lastSize: 'short', dockOpen: true },
      }),
    );
  });
  await page.reload();
  await expect(page.getByTestId('item-row')).toHaveCount(3);
}

const visibleRows = (section: Locator) => section.getByTestId('item-row').filter({ visible: true });

test('「5分」を畳んでから登録順に切り替えると全部の行が見え、時間順に戻すと「5分」は畳んだまま', async ({ page }) => {
  await seed(page);
  await page.getByTestId('section-toggle-short').click();
  await expect(visibleRows(page.getByTestId('section-short'))).toHaveCount(0);

  await page.getByTestId('sort-toggle').click();
  await expect(page.getByTestId('section-all')).toBeVisible();
  await expect(page.getByTestId('item-row').filter({ visible: true })).toHaveCount(3);

  await page.getByTestId('sort-toggle').click();
  await expect(page.getByTestId('section-toggle-short')).toHaveAttribute('aria-expanded', 'false');
  await expect(visibleRows(page.getByTestId('section-short'))).toHaveCount(0);
  await expect(visibleRows(page.getByTestId('section-long'))).toHaveCount(1);
});

test('見出しの右端の印は、開いているときと畳んだときで変わる', async ({ page }) => {
  await seed(page);
  const toggle = page.getByTestId('section-toggle-short');
  const openIcon = await toggle.locator('svg').innerHTML();

  await toggle.click();

  const closedIcon = await page.getByTestId('section-toggle-short').locator('svg').innerHTML();
  expect(closedIcon).not.toBe(openIcon);
});

test('時間フィルタで「5分」だけを出しているときも、見出しで畳める', async ({ page }) => {
  await seed(page);
  await page.getByTestId('filter-short').click();
  await expect(page.getByTestId('section-long')).toHaveCount(0);

  await page.getByTestId('section-toggle-short').click();

  await expect(page.getByTestId('section-toggle-short')).toHaveAttribute('aria-expanded', 'false');
  await expect(visibleRows(page.getByTestId('section-short'))).toHaveCount(0);
  await expect(page.getByTestId('section-toggle-short')).toContainText('2');
});

test('自分で開いた「＋詳細」でタグと URL を付けて登録すると、「＋詳細」は開いたままで、タグ欄も URL 欄も空になる', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('entry-title').fill('記事を読む');
  await page.getByTestId('entry-more').click();
  await page.getByTestId('entry-tag-input').fill('読書');
  await page.getByTestId('entry-tag-input').press('Enter');
  await expect(page.getByTestId('entry-tag')).toHaveCount(1); // 前提：タグが付いた
  await page.getByTestId('entry-url').fill('https://example.com/a');

  await page.getByTestId('entry-add').click();
  await expect(page.getByTestId('item-row')).toHaveCount(1);

  await expect(page.getByTestId('entry-more')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId('entry-tag')).toHaveCount(0);
  await expect(page.getByTestId('entry-url')).toHaveValue('');
});
