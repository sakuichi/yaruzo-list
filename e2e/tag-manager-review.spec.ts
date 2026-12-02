import { test, expect } from '@playwright/test';

// 27章 レビューの指摘（2026-12-02）：お気に入りのタグの行には、今のタブで一覧に出ている（まだ終わっていない）項目に付いているタグだけを出す。
// 完了した項目や別の分野の項目にだけ付いているタグを出すと、押しても一覧が空になるため。

test('お気に入りの行には、今のタブの、まだ終わっていない項目に付いているタグだけが出る', async ({ page }) => {
  const item = (id: string, area: string, tags: string[], active = true) => ({ id, title: id, tags, area, size: 'short', active, createdAt: '2026-11-01T01:00:00.000Z', when: 'any' });
  await page.goto('./');
  await page.evaluate(
    (items) =>
      localStorage.setItem(
        'yaruzo-list:data',
        JSON.stringify({ version: 1, items, logs: [], prefs: { tutorialDone: true, checkHintDone: true, favoriteTags: ['学び', '健康', '済'] } }),
      ),
    [item('a', 'work', ['学び']), item('b', 'private', ['健康']), item('c', 'private', ['済'], false)],
  );
  await page.reload();
  // すべてのタブ：学び・健康（済は完了した項目だけなので出ない）
  await expect(page.getByTestId('fav-tag')).toHaveText(['#学び', '#健康']);
  // 仕事のタブ：学びだけ
  await page.locator('[data-area="work"]').first().click();
  await expect(page.getByTestId('fav-tag')).toHaveText(['#学び']);
  // プライベートのタブ：健康だけ
  await page.locator('[data-area="private"]').first().click();
  await expect(page.getByTestId('fav-tag')).toHaveText(['#健康']);
});
