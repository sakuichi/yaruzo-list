import { test, expect, type Page, type Locator } from '@playwright/test';

// 設計 26章「行を長押しで編集画面（やること・やらないこと）」の E2E。承認済みテスト項目 #8〜#12。
// 決めごとはすべて案1：0.5秒の長押しで開く。🔗・タグ・□の上でも開く。右クリックはブラウザの標準のまま。
// 長押しは、要素の上にマウスを置いて押し、0.7秒待って離す（pc-chromium・iphone-webkit とも同じ。page.mouse は WebKit でもポインターのイベントになる）。
// 各テストは新しいブラウザコンテキストで、保存データを入れて読み直してから始める。

const STORAGE_KEY = 'yaruzo-list:data';

type SeedItem = { id: string; title: string; tags?: string[]; url?: string };
type SeedAvoid = { id: string; title: string; createdAt: string; days: string[] };

const itemRow = (page: Page, title: string): Locator => page.getByTestId('item-row').filter({ hasText: title });
const avoidRow = (page: Page, title: string): Locator => page.getByTestId('avoid-row').filter({ hasText: title });

/** やりたいこと・やらないことを入れて読み直す */
async function seedAndReload(page: Page, opts: { area: 'all' | 'avoid'; items?: SeedItem[]; avoids?: SeedAvoid[] }): Promise<void> {
  await page.goto('./');
  await page.evaluate(
    ({ key, area, items, avoids }) => {
      // 今日（朝4時区切り）を開いた日に入れておき、あいさつの帯を出さない（帯が後から出て一覧がずれ、押す位置が帯に当たるのを防ぐ）
      const d = new Date(Date.now() - 4 * 3600_000);
      const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      localStorage.setItem(
        key,
        JSON.stringify({
          version: 1,
          items: items.map((i) => ({
            tags: [],
            area: 'private',
            size: 'short',
            active: true,
            createdAt: '2026-11-01T01:00:00.000Z',
            when: 'any',
            ...i,
          })),
          logs: [],
          avoids,
          visit: { days: [today] },
          prefs: { tutorialDone: true, checkHintDone: true, area, sizeFilter: 'all', sort: 'size', lastArea: 'private', lastSize: 'short', dockOpen: true },
        }),
      );
    },
    { key: STORAGE_KEY, area: opts.area, items: opts.items ?? [], avoids: opts.avoids ?? [] },
  );
  await page.reload();
}

/** 要素の上で 0.7 秒押し続けて離す（長押し） */
async function longPress(page: Page, target: Locator): Promise<void> {
  await target.scrollIntoViewIfNeeded();
  await target.hover();
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
}

/** 行の上でポインターを押したまま横へ dx px 動かして離す（e2e/stage1-1.spec.ts と同じ） */
async function swipe(page: Page, row: Locator, dx: number): Promise<void> {
  await row.scrollIntoViewIfNeeded();
  const box = await row.boundingBox();
  if (!box) throw new Error('行の位置が取れない');
  const startX = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(startX, y);
  await page.mouse.down();
  await page.mouse.move(startX + dx, y, { steps: 10 });
  await page.mouse.up();
}

const NIDONE: SeedAvoid = { id: 'v1', title: '二度寝', createdAt: '2026-11-01T01:00:00.000Z', days: [] };
const KANSHOKU: SeedAvoid = { id: 'v2', title: '間食', createdAt: '2026-11-02T01:00:00.000Z', days: [] };

test.describe('#8 やることの行の長押しで編集画面', () => {
  test('#8 行を長押しすると編集画面（detail-view）が開き、完了シートは開かない。名前を変えて保存すると行に反映される', async ({ page }) => {
    await seedAndReload(page, { area: 'all', items: [{ id: 'a', title: '本を読む' }, { id: 'b', title: '散歩する' }] });

    await longPress(page, itemRow(page, '本を読む').getByText('本を読む', { exact: true }));

    const detail = page.getByTestId('detail-view');
    await expect(detail).toBeVisible();
    await expect(detail.getByTestId('detail-title')).toHaveValue('本を読む');
    await expect(page.getByTestId('complete-sheet')).toBeHidden();

    await detail.getByTestId('detail-title').fill('小説を読む');
    await detail.getByTestId('detail-save').click();

    await expect(page.getByTestId('detail-view')).toBeHidden();
    await expect(page.locator('[data-testid="item-row"][data-id="a"]')).toContainText('小説を読む');
    await expect(itemRow(page, '本を読む')).toHaveCount(0);
    await expect(itemRow(page, '散歩する')).toHaveCount(1);
    await expect(page.getByTestId('complete-sheet')).toBeHidden();
  });
});

test.describe('#9 やらないことの行の長押しで編集シート', () => {
  test('#9 本文の長押しで avoid-edit-view が開き、□の上の長押しでも開く。今日の印は変わらず、保存すると行に反映される', async ({ page }) => {
    await seedAndReload(page, { area: 'avoid', avoids: [NIDONE, KANSHOKU] });
    const check = avoidRow(page, '間食').getByTestId('avoid-check');
    await expect(check).toHaveAttribute('aria-pressed', 'false');

    // 本文の上
    await longPress(page, avoidRow(page, '間食').getByTestId('avoid-open'));

    const view = page.getByTestId('avoid-edit-view');
    await expect(view).toBeVisible();
    await expect(view.getByTestId('avoid-edit-title')).toHaveValue('間食');
    await expect(page.getByTestId('avoid-sheet')).toBeHidden();
    await view.getByTestId('avoid-edit-close').click();
    await expect(page.getByTestId('avoid-edit-view')).toBeHidden();
    await expect(check).toHaveAttribute('aria-pressed', 'false');

    // □（今日の印）の上
    await longPress(page, check);

    await expect(view).toBeVisible();
    await expect(view.getByTestId('avoid-edit-title')).toHaveValue('間食');
    await expect(page.getByTestId('avoid-sheet')).toBeHidden();
    await expect(check).toHaveAttribute('aria-pressed', 'false');

    await view.getByTestId('avoid-edit-title').fill('夜のおやつ');
    await view.getByTestId('avoid-edit-save').click();

    await expect(page.getByTestId('avoid-edit-view')).toBeHidden();
    await expect(page.locator('[data-testid="avoid-row"][data-id="v2"]')).toContainText('夜のおやつ');
    await expect(avoidRow(page, '間食')).toHaveCount(0);
    await expect(avoidRow(page, '夜のおやつ').getByTestId('avoid-check')).toHaveAttribute('aria-pressed', 'false');
    await expect(avoidRow(page, '二度寝').getByTestId('avoid-check')).toHaveAttribute('aria-pressed', 'false');
  });
});

test.describe('#10 短いタップと横スワイプは今までどおり', () => {
  test('#10 やることの行の短いタップでは完了シートが開き、編集画面は開かない', async ({ page }) => {
    await seedAndReload(page, { area: 'all', items: [{ id: 'a', title: '本を読む' }] });

    await itemRow(page, '本を読む').getByText('本を読む', { exact: true }).click();

    await expect(page.getByTestId('complete-sheet')).toBeVisible();
    await expect(page.getByTestId('detail-view')).toBeHidden();
  });

  test('#10 やらないことの□の短いタップでは今日の印が付き、編集シートは開かない', async ({ page }) => {
    await seedAndReload(page, { area: 'avoid', avoids: [NIDONE] });
    const check = avoidRow(page, '二度寝').getByTestId('avoid-check');
    await expect(check).toHaveAttribute('aria-pressed', 'false');

    await check.click();

    await expect(check).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('avoid-edit-view')).toBeHidden();
    await expect(page.getByTestId('avoid-sheet')).toBeHidden();
  });

  test('#10 やることの行を右へスワイプすると、長押しの扱いにならず完了して一覧から消える', async ({ page }) => {
    await seedAndReload(page, { area: 'all', items: [{ id: 'a', title: '本を読む' }, { id: 'b', title: '散歩する' }] });
    const row = itemRow(page, '本を読む');

    await swipe(page, row, 100);

    await expect(row).toHaveCount(0);
    await expect(itemRow(page, '散歩する')).toHaveCount(1);
    await expect(page.getByTestId('detail-view')).toBeHidden();
    await expect(page.getByTestId('complete-sheet')).toBeHidden();
  });
});

test.describe('#11 タグの上の長押し', () => {
  test('#11 タグの上で長押しすると編集画面が開き、タグの絞り込み（tag-filter）は出ない', async ({ page }) => {
    await seedAndReload(page, {
      area: 'all',
      items: [
        { id: 'a', title: '本を読む', tags: ['読書'] },
        { id: 'b', title: '散歩する', tags: ['健康'] },
      ],
    });
    const tag = itemRow(page, '本を読む').getByTestId('item-tag');
    await expect(tag).toHaveText('#読書');

    await longPress(page, tag);

    const detail = page.getByTestId('detail-view');
    await expect(detail).toBeVisible();
    await expect(detail.getByTestId('detail-title')).toHaveValue('本を読む');
    await expect(page.getByTestId('tag-filter')).toHaveCount(0);
    await expect(page.getByTestId('complete-sheet')).toBeHidden();
    // 絞り込まれていない（ほかのタグの行も残っている）
    await expect(page.getByTestId('item-row')).toHaveCount(2);
  });
});

test.describe('#12 右クリック', () => {
  test('#12 右ボタンで押し続けて離しても、編集画面は開かない', async ({ page }) => {
    await seedAndReload(page, { area: 'all', items: [{ id: 'a', title: '本を読む' }] });
    const target = itemRow(page, '本を読む').getByText('本を読む', { exact: true });

    await target.hover();
    await page.mouse.down({ button: 'right' });
    await page.waitForTimeout(700);
    await page.mouse.up({ button: 'right' });

    // 長押しの 0.5 秒は過ぎているので、開くならもう開いている
    await page.waitForTimeout(300);
    await expect(page.getByTestId('detail-view')).toBeHidden();
    await expect(page.getByTestId('complete-sheet')).toBeHidden();
  });

  test('#12 行の上の右クリックでは、編集画面は開かない', async ({ page }) => {
    await seedAndReload(page, { area: 'all', items: [{ id: 'a', title: '本を読む' }] });

    await itemRow(page, '本を読む').getByText('本を読む', { exact: true }).click({ button: 'right' });

    await page.waitForTimeout(800);
    await expect(page.getByTestId('detail-view')).toBeHidden();
    await expect(page.getByTestId('complete-sheet')).toBeHidden();
  });
});
