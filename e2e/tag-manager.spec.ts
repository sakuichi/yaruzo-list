import { test, expect, type Page, type Locator } from '@playwright/test';

// 設計 27章：タグの整理（名前の変更・削除。要件 E-10）とお気に入りタグ（要件 L-9）の E2E。承認済みテスト項目 #6〜#12。
// 各テストは新しいブラウザコンテキストで始め、保存データを入れて読み直してから操作する。
// 書き方は e2e/recent-tags.spec.ts（タグ）・e2e/stage2-settings.spec.ts（設定画面）・e2e/omakase.spec.ts（保存データの入れ方）に合わせる。

const STORAGE_KEY = 'yaruzo-list:data';

type SeedItem = Record<string, unknown>;
type SavedData = { items: { id: string; title: string; tags: string[] }[]; prefs: { favoriteTags?: string[]; recentTags?: string[] } };

const item = (id: string, title: string, tags: string[], over: object = {}): SeedItem => ({
  id,
  title,
  tags,
  area: 'private',
  size: 'short',
  active: true,
  createdAt: '2026-11-01T01:00:00.000Z',
  when: 'any',
  ...over,
});

/**
 * ふだんの保存データ。タグの件数は 勉強 4（完了した項目の1件を含む）、学び 2、健康 1、読書会 1。
 * 「講座を見る」には 勉強 と 学び の両方が付いている。一覧（すべて）に出るのは完了していない5件。
 */
const ITEMS: SeedItem[] = [
  item('a', '本を読む', ['勉強', '読書会']),
  item('b', '英単語を覚える', ['勉強']),
  item('c', '講座を見る', ['勉強', '学び']),
  item('d', '散歩する', ['健康']),
  item('e', '資料を読む', ['学び']),
  item('f', '日記を書く', ['勉強'], { active: false, lastDoneAt: '2026-11-30T01:00:00.000Z', lastCompleteKind: 'once' }),
];

async function seed(page: Page, data: { items: SeedItem[]; prefs?: object }): Promise<void> {
  await page.goto('./');
  await page.evaluate(
    ({ key, data }) => {
      localStorage.setItem(
        key,
        JSON.stringify({
          version: 1,
          items: data.items,
          logs: [],
          avoids: [],
          prefs: { tutorialDone: true, checkHintDone: true, area: 'all', sizeFilter: 'all', sort: 'size', ...(data.prefs ?? {}) },
        }),
      );
    },
    { key: STORAGE_KEY, data },
  );
  await page.reload();
  await expect(page.getByTestId('settings-open')).toBeVisible();
}

async function saved(page: Page): Promise<SavedData> {
  return JSON.parse((await page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY)) as string) as SavedData;
}

function rowOf(page: Page, title: string): Locator {
  return page.getByTestId('item-row').filter({ hasText: title });
}

/** 一覧の行に付いているタグの表示（「#勉強」など） */
const itemTags = (page: Page, title: string) => rowOf(page, title).getByTestId('item-tag');

/** 設定 → タグの整理 を開く */
async function openTagManager(page: Page): Promise<Locator> {
  await page.getByTestId('settings-open').click();
  const settings = page.getByTestId('settings');
  await expect(settings).toBeVisible();
  await settings.getByTestId('settings-tags').click();
  const manager = page.getByTestId('tag-manager');
  await expect(manager).toBeVisible();
  return manager;
}

/** タグの整理を閉じ、設定も閉じて一覧に戻る */
async function backToList(page: Page): Promise<void> {
  await page.getByTestId('tag-manager-close').click();
  await expect(page.getByTestId('tag-manager')).toBeHidden();
  if (await page.getByTestId('settings').isVisible()) await page.getByTestId('settings-close').click();
  await expect(page.getByTestId('settings')).toBeHidden();
}

const tagRow = (manager: Locator, tag: string) => manager.locator(`[data-testid="tag-row"][data-tag="${tag}"]`);

/** タグの整理の行の並び（data-tag）・名前・件数 */
async function expectRows(manager: Locator, rows: [string, number][]): Promise<void> {
  await expect(manager.getByTestId('tag-row')).toHaveCount(rows.length);
  expect(await manager.getByTestId('tag-row').evaluateAll((els) => els.map((el) => el.getAttribute('data-tag')))).toEqual(rows.map(([t]) => t));
  await expect(manager.getByTestId('tag-row-name')).toHaveText(rows.map(([t]) => `#${t}`));
  await expect(manager.getByTestId('tag-row-count')).toHaveText(rows.map(([, n]) => `${n}件`));
}

/** タグの行を押して、タグのシートを開く */
async function openTagSheet(page: Page, manager: Locator, tag: string): Promise<Locator> {
  await tagRow(manager, tag).click();
  const sheet = page.getByTestId('tag-sheet');
  await expect(sheet).toBeVisible();
  return sheet;
}

/** お気に入りの付け外しのあと、シートが開いたままなら「やめる」で閉じる（付け外しのあとシートを閉じるかは決めていないため） */
async function closeTagSheetIfOpen(page: Page): Promise<void> {
  const sheet = page.getByTestId('tag-sheet');
  if (await sheet.isVisible()) await sheet.getByTestId('tag-sheet-cancel').click();
  await expect(sheet).toBeHidden();
}

test.describe('#6 タグの整理：件数つきの一覧と名前の変更', () => {
  test.beforeEach(async ({ page }) => {
    await seed(page, { items: ITEMS });
  });

  test('#6 設定の「タグの整理」で全画面のビュー（role=dialog）が開き、件数つきの行がよく使う順（同数は文字の順）に並ぶ。完了した項目のタグも数える', async ({ page }) => {
    const manager = await openTagManager(page);

    await expect(manager).toHaveAttribute('role', 'dialog');
    await expectRows(manager, [
      ['勉強', 4],
      ['学び', 2],
      ['健康', 1],
      ['読書会', 1],
    ]);
    await expect(manager.getByTestId('tag-manager-empty')).toHaveCount(0);
  });

  test('#6 行を押すとシートが出て、今の名前が入っている。「やめる」で何も変えずに閉じる', async ({ page }) => {
    const manager = await openTagManager(page);

    const sheet = await openTagSheet(page, manager, '読書会');
    await expect(sheet.getByTestId('tag-rename-input')).toHaveValue('読書会');
    await expect(sheet.getByTestId('tag-rename-save')).toHaveText('名前を変える');
    await expect(sheet.getByTestId('tag-fav-toggle')).toHaveText('お気に入りにする');
    await expect(sheet.getByTestId('tag-delete')).toHaveText('このタグを外す');
    await expect(sheet.getByTestId('tag-sheet-cancel')).toHaveText('やめる');

    await sheet.getByTestId('tag-sheet-cancel').click();

    await expect(page.getByTestId('tag-sheet')).toBeHidden();
    await expectRows(manager, [
      ['勉強', 4],
      ['学び', 2],
      ['健康', 1],
      ['読書会', 1],
    ]);
  });

  test('#6 名前を変えると、シートが閉じてトーストが出て、タグの整理の行と一覧の行のタグ（item-tag）が変わる。保存される', async ({ page }) => {
    const manager = await openTagManager(page);
    const sheet = await openTagSheet(page, manager, '読書会');

    await sheet.getByTestId('tag-rename-input').fill('輪読会');
    // ほかに無い名前なので、まとめる注記は出ない
    await expect(sheet.getByTestId('tag-merge-note')).toHaveCount(0);
    await sheet.getByTestId('tag-rename-save').click();

    await expect(page.getByTestId('tag-sheet')).toBeHidden();
    const toast = page.getByTestId('toast');
    await expect(toast).toContainText('#読書会 を #輪読会 に変えました');
    await expect(toast.getByTestId('toast-undo')).toHaveText('元に戻す');
    await expectRows(manager, [
      ['勉強', 4],
      ['学び', 2],
      ['健康', 1],
      ['輪読会', 1],
    ]);

    await backToList(page);

    await expect(itemTags(page, '本を読む')).toHaveText(['#勉強', '#輪読会']);
    expect((await saved(page)).items.find((i) => i.id === 'a')?.tags).toEqual(['勉強', '輪読会']);
  });

  test('#6 名前を変えたあと、トーストの「元に戻す」で元の名前に戻る（タグの整理の行・一覧の行のタグ・保存データ）', async ({ page }) => {
    const manager = await openTagManager(page);
    const sheet = await openTagSheet(page, manager, '読書会');
    await sheet.getByTestId('tag-rename-input').fill('輪読会');
    await sheet.getByTestId('tag-rename-save').click();
    await expect(tagRow(manager, '輪読会')).toHaveCount(1); // 前提：変わった

    await page.getByTestId('toast').getByTestId('toast-undo').click();

    await expectRows(manager, [
      ['勉強', 4],
      ['学び', 2],
      ['健康', 1],
      ['読書会', 1],
    ]);
    await backToList(page);
    await expect(itemTags(page, '本を読む')).toHaveText(['#勉強', '#読書会']);
    expect((await saved(page)).items.find((i) => i.id === 'a')?.tags).toEqual(['勉強', '読書会']);
  });
});

test.describe('#7 すでにあるタグの名前に変えると、まとまる', () => {
  test.beforeEach(async ({ page }) => {
    await seed(page, { items: ITEMS });
  });

  test('#7 「#学び とまとめます」の注記が出て、保存すると1つの行になる（件数は 4 + 2 − 重なり1 = 5件）。両方付いていた項目のタグは1つ', async ({ page }) => {
    const manager = await openTagManager(page);
    const sheet = await openTagSheet(page, manager, '勉強');

    await sheet.getByTestId('tag-rename-input').fill('学び');
    await expect(sheet.getByTestId('tag-merge-note')).toBeVisible();
    await expect(sheet.getByTestId('tag-merge-note')).toHaveText('#学び とまとめます');
    await sheet.getByTestId('tag-rename-save').click();

    await expect(page.getByTestId('tag-sheet')).toBeHidden();
    await expect(page.getByTestId('toast')).toContainText('#勉強 を #学び に変えました');
    await expectRows(manager, [
      ['学び', 5],
      ['健康', 1],
      ['読書会', 1],
    ]);

    await backToList(page);

    await expect(itemTags(page, '講座を見る')).toHaveText(['#学び']);
    await expect(itemTags(page, '本を読む')).toHaveText(['#学び', '#読書会']);
    await expect(itemTags(page, '英単語を覚える')).toHaveText(['#学び']);
    expect((await saved(page)).items.map((i) => i.tags)).toEqual([['学び', '読書会'], ['学び'], ['学び'], ['健康'], ['学び'], ['学び']]);
  });
});

test.describe('#8 このタグを外す', () => {
  test.beforeEach(async ({ page }) => {
    await seed(page, { items: ITEMS });
  });

  test('#8 外すと、トーストが出てシートと行が消え、一覧の行からそのタグが消える（項目は残る）', async ({ page }) => {
    const manager = await openTagManager(page);
    const sheet = await openTagSheet(page, manager, '勉強');

    await sheet.getByTestId('tag-delete').click();

    await expect(page.getByTestId('tag-sheet')).toBeHidden();
    const toast = page.getByTestId('toast');
    await expect(toast).toContainText('#勉強 を外しました');
    await expect(toast.getByTestId('toast-undo')).toHaveText('元に戻す');
    await expect(tagRow(manager, '勉強')).toHaveCount(0);
    await expectRows(manager, [
      ['学び', 2],
      ['健康', 1],
      ['読書会', 1],
    ]);

    await backToList(page);

    await expect(page.getByTestId('item-row')).toHaveCount(5);
    await expect(itemTags(page, '本を読む')).toHaveText(['#読書会']);
    await expect(itemTags(page, '英単語を覚える')).toHaveCount(0);
    await expect(itemTags(page, '講座を見る')).toHaveText(['#学び']);
    expect((await saved(page)).items.map((i) => i.tags)).toEqual([['読書会'], [], ['学び'], ['健康'], ['学び'], []]);
  });

  test('#8 外したあと、トーストの「元に戻す」で戻る（タグの整理の行・一覧の行のタグ・保存データ）', async ({ page }) => {
    const manager = await openTagManager(page);
    const sheet = await openTagSheet(page, manager, '勉強');
    await sheet.getByTestId('tag-delete').click();
    await expect(tagRow(manager, '勉強')).toHaveCount(0); // 前提：消えた

    await page.getByTestId('toast').getByTestId('toast-undo').click();

    await expectRows(manager, [
      ['勉強', 4],
      ['学び', 2],
      ['健康', 1],
      ['読書会', 1],
    ]);
    await backToList(page);
    await expect(itemTags(page, '本を読む')).toHaveText(['#勉強', '#読書会']);
    await expect(itemTags(page, '英単語を覚える')).toHaveText(['#勉強']);
    expect((await saved(page)).items.map((i) => i.tags)).toEqual(ITEMS.map((i) => i.tags));
  });
});

test.describe('#9 お気に入りタグ', () => {
  test('#9 お気に入りにすると★が付き、一覧の「今日は休み」の右（同じ行）に fav-tags が出る。押すと絞り込み、もう一度押すと解除', async ({ page }) => {
    await seed(page, { items: ITEMS });
    await expect(page.getByTestId('fav-tags')).toHaveCount(0); // 前提：お気に入りが無いと出ない
    const manager = await openTagManager(page);
    await expect(tagRow(manager, '学び').getByTestId('tag-row-fav')).toHaveCount(0);
    const sheet = await openTagSheet(page, manager, '学び');

    await sheet.getByTestId('tag-fav-toggle').click();

    await closeTagSheetIfOpen(page);
    await expect(tagRow(manager, '学び').getByTestId('tag-row-fav')).toBeVisible();
    await expect(tagRow(manager, '勉強').getByTestId('tag-row-fav')).toHaveCount(0);
    expect((await saved(page)).prefs.favoriteTags).toEqual(['学び']);
    // シートを開き直すと「お気に入りから外す」になっている
    const again = await openTagSheet(page, manager, '学び');
    await expect(again.getByTestId('tag-fav-toggle')).toHaveText('お気に入りから外す');
    await again.getByTestId('tag-sheet-cancel').click();

    await backToList(page);

    const favs = page.getByTestId('fav-tags');
    await expect(favs).toBeVisible();
    await expect(favs.getByTestId('fav-tag')).toHaveText(['#学び']);
    await expect(favs.getByTestId('fav-tag')).toHaveAttribute('data-tag', '学び');
    const dayBox = await page.getByTestId('off-day-toggle').boundingBox();
    const favBox = await favs.boundingBox();
    expect(dayBox && favBox).toBeTruthy();
    // 2026-12-02 承認で直した：一覧の上部の整理（28章・案A の修正版）で、★タグは「今日は休み」の右、同じ行に並ぶ
    expect(Math.abs(favBox!.y + favBox!.height / 2 - (dayBox!.y + dayBox!.height / 2))).toBeLessThan(8);
    expect(favBox!.x).toBeGreaterThan(dayBox!.x + dayBox!.width);

    // 押すと絞り込む
    const fav = favs.getByTestId('fav-tag');
    await expect(fav).toHaveAttribute('aria-pressed', 'false');
    await fav.click();

    await expect(page.getByTestId('tag-filter')).toBeVisible();
    await expect(page.getByTestId('tag-filter')).toContainText('#学び');
    await expect(page.getByTestId('item-row')).toHaveCount(2);
    await expect(rowOf(page, '講座を見る')).toHaveCount(1);
    await expect(rowOf(page, '資料を読む')).toHaveCount(1);
    await expect(page.getByTestId('fav-tag')).toHaveAttribute('aria-pressed', 'true');

    // もう一度押すと解除
    await page.getByTestId('fav-tag').click();

    await expect(page.getByTestId('tag-filter')).toHaveCount(0);
    await expect(page.getByTestId('item-row')).toHaveCount(5);
    await expect(page.getByTestId('fav-tag')).toHaveAttribute('aria-pressed', 'false');
  });

  test('#9 お気に入りは favoriteTags の順に並ぶ。6つ目は付けられず「お気に入りは5つまでです」と出る', async ({ page }) => {
    await seed(page, {
      items: [
        item('a', '本を読む', ['読書会', '勉強', '学び']),
        item('b', '散歩する', ['健康', '散歩', '朝']),
        item('c', '料理する', ['料理']),
      ],
      prefs: { favoriteTags: ['散歩', '読書会', '朝', '学び', '健康'] },
    });
    await expect(page.getByTestId('fav-tag')).toHaveText(['#散歩', '#読書会', '#朝', '#学び', '#健康']);
    const manager = await openTagManager(page);
    const sheet = await openTagSheet(page, manager, '料理');
    await expect(sheet.getByTestId('tag-fav-toggle')).toHaveText('お気に入りにする');

    await sheet.getByTestId('tag-fav-toggle').click();

    await expect(page.getByTestId('toast')).toContainText('お気に入りは5つまでです');
    await closeTagSheetIfOpen(page);
    await expect(tagRow(manager, '料理').getByTestId('tag-row-fav')).toHaveCount(0);
    expect((await saved(page)).prefs.favoriteTags).toEqual(['散歩', '読書会', '朝', '学び', '健康']);
    await backToList(page);
    await expect(page.getByTestId('fav-tag')).toHaveText(['#散歩', '#読書会', '#朝', '#学び', '#健康']);
  });
});

test.describe('#10 絞り込みのバーの☆（tag-filter-fav）', () => {
  test('#10 一覧のタグで絞り込んだバーの☆で、お気に入りに付け外しできる（aria-label・aria-pressed・fav-tags・保存データ）', async ({ page }) => {
    await seed(page, { items: ITEMS });
    await itemTags(page, '資料を読む').click();
    const filter = page.getByTestId('tag-filter');
    await expect(filter).toContainText('#学び');
    const star = filter.getByTestId('tag-filter-fav');
    await expect(star).toHaveAttribute('aria-label', 'お気に入りにする');
    await expect(star).toHaveAttribute('aria-pressed', 'false');

    await star.click();

    await expect(page.getByTestId('tag-filter-fav')).toHaveAttribute('aria-label', 'お気に入りから外す');
    await expect(page.getByTestId('tag-filter-fav')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('fav-tags').getByTestId('fav-tag')).toHaveText(['#学び']);
    expect((await saved(page)).prefs.favoriteTags).toEqual(['学び']);
    // 絞り込みはそのまま
    await expect(page.getByTestId('item-row')).toHaveCount(2);

    await page.getByTestId('tag-filter-fav').click();

    await expect(page.getByTestId('tag-filter-fav')).toHaveAttribute('aria-label', 'お気に入りにする');
    await expect(page.getByTestId('tag-filter-fav')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('fav-tags')).toHaveCount(0);
    expect((await saved(page)).prefs.favoriteTags).toEqual([]);
  });

  test('#10 お気に入りが5つあると、☆で6つ目は付けられず「お気に入りは5つまでです」と出る', async ({ page }) => {
    await seed(page, {
      items: [
        item('a', '本を読む', ['読書会', '勉強', '学び']),
        item('b', '散歩する', ['健康', '散歩', '朝']),
        item('c', '料理する', ['料理']),
      ],
      prefs: { favoriteTags: ['散歩', '読書会', '朝', '学び', '健康'] },
    });
    await itemTags(page, '料理する').click();
    await expect(page.getByTestId('tag-filter')).toContainText('#料理');

    await page.getByTestId('tag-filter-fav').click();

    await expect(page.getByTestId('toast')).toContainText('お気に入りは5つまでです');
    await expect(page.getByTestId('tag-filter-fav')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('tag-filter-fav')).toHaveAttribute('aria-label', 'お気に入りにする');
    await expect(page.getByTestId('fav-tag')).toHaveText(['#散歩', '#読書会', '#朝', '#学び', '#健康']);
    expect((await saved(page)).prefs.favoriteTags).toEqual(['散歩', '読書会', '朝', '学び', '健康']);
  });
});

test.describe('#11 タグが無いとき・やらないことのタブ', () => {
  test('#11 タグが1つも無ければ「まだタグがありません」', async ({ page }) => {
    await seed(page, { items: [item('a', '本を読む', []), item('b', '散歩する', [])] });

    const manager = await openTagManager(page);

    await expect(manager.getByTestId('tag-manager-empty')).toHaveText('まだタグがありません');
    await expect(manager.getByTestId('tag-row')).toHaveCount(0);
  });

  test('#11 やらないことのタブでは fav-tags を出さない', async ({ page }) => {
    await seed(page, { items: ITEMS, prefs: { favoriteTags: ['学び'] } });
    await expect(page.getByTestId('fav-tags')).toBeVisible(); // 前提：すべてのタブでは出る

    await page.getByTestId('tab-avoid').click();
    await expect(page.getByTestId('tab-avoid')).toHaveAttribute('aria-selected', 'true');

    await expect(page.getByTestId('fav-tags')).toBeHidden();
  });
});

test.describe('#12 タグの文字を HTML として解釈しない', () => {
  const EVIL = '<img src=x onerror="window.__tagXss=1"><b>太字</b>';

  test('#12 HTML のようなタグ名でも、一覧・お気に入り・タグの整理・シートで要素にならず、文字のまま出る', async ({ page }) => {
    await seed(page, { items: [item('a', '本を読む', [EVIL])], prefs: { favoriteTags: [EVIL] } });

    // 一覧の行のタグ・お気に入りの行
    await expect(itemTags(page, '本を読む')).toHaveText([`#${EVIL}`]);
    await expect(page.getByTestId('fav-tag')).toHaveText([`#${EVIL}`]);
    await expect(page.getByTestId('fav-tag')).toHaveAttribute('data-tag', EVIL);
    await expect(page.getByTestId('fav-tags').locator('img, b')).toHaveCount(0);

    // 絞り込みのバー
    await page.getByTestId('fav-tag').click();
    await expect(page.getByTestId('tag-filter')).toContainText(`#${EVIL}`);
    await expect(page.getByTestId('tag-filter').locator('img, b')).toHaveCount(0);

    // タグの整理の行とシート
    const manager = await openTagManager(page);
    await expect(manager.getByTestId('tag-row-name')).toHaveText([`#${EVIL}`]);
    await expect(manager.getByTestId('tag-row')).toHaveAttribute('data-tag', EVIL);
    await expect(manager.getByTestId('tag-row-count')).toHaveText(['1件']);
    await expect(manager.locator('img, b')).toHaveCount(0);
    await manager.getByTestId('tag-row').click();
    const sheet = page.getByTestId('tag-sheet');
    await expect(sheet).toBeVisible();
    await expect(sheet.getByTestId('tag-rename-input')).toHaveValue(EVIL);
    await expect(sheet.locator('img, b')).toHaveCount(0);

    await expect(page.locator('img[src="x"]')).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __tagXss?: number }).__tagXss)).toBeUndefined();
  });
});
