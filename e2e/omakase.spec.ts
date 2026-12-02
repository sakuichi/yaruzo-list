import { test, expect, type Page, type Locator } from '@playwright/test';

// 設計 25章「おまかせで1つ選ぶ」（要件 L-10）の E2E。承認済みテスト項目 #5〜#9。
// 時刻は page.clock で日本時間に固定する。2026-12-02 は水曜、2026-12-05 は土曜。1日の区切りは初期値（朝4時）。
// 乱数は Math.random を差し替えて固定する（毎回 0 → 残りのうち先頭の項目が選ばれる）。
// 候補の並びは一覧と同じ（queryItems の各 section の items をつないだもの）。

test.use({ timezoneId: 'Asia/Tokyo' });

const STORAGE_KEY = 'yaruzo-list:data';
const WEDNESDAY = new Date('2026-12-02T10:00:00+09:00');
const SATURDAY = new Date('2026-12-05T10:00:00+09:00');

type SeedItem = Record<string, unknown>;
type SavedData = { items: { id: string; title: string; active: boolean; lastDoneAt?: string }[]; logs: { itemId: string; kind: string }[] };

const item = (id: string, title: string, over: object = {}): SeedItem => ({
  id,
  title,
  tags: [],
  area: 'private',
  size: 'short',
  active: true,
  createdAt: '2026-11-01T01:00:00.000Z',
  when: 'any',
  ...over,
});

/** Math.random を毎回 0 を返すものに差し替える */
async function fixRandom(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Math.random = () => 0;
  });
}

async function seed(page: Page, data: { items: SeedItem[]; logs?: object[]; prefs?: object }, now: Date = WEDNESDAY): Promise<void> {
  await fixRandom(page);
  await page.clock.setFixedTime(now);
  await page.goto('./');
  await page.evaluate(
    ({ key, data }) => {
      localStorage.setItem(
        key,
        JSON.stringify({
          version: 1,
          items: data.items,
          logs: data.logs ?? [],
          avoids: [],
          prefs: { tutorialDone: true, checkHintDone: true, area: 'all', sizeFilter: 'all', sort: 'size', ...(data.prefs ?? {}) },
        }),
      );
    },
    { key: STORAGE_KEY, data },
  );
  await page.reload();
}

async function saved(page: Page): Promise<SavedData> {
  return JSON.parse((await page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY)) as string) as SavedData;
}

async function openOmakase(page: Page): Promise<Locator> {
  await page.getByTestId('list-omakase').click();
  const sheet = page.getByTestId('omakase-sheet');
  await expect(sheet).toBeVisible();
  return sheet;
}

/** 「別のにする」を押し続けて、出た項目の名前を順に集める（「ほかにはありません」が出るまで） */
async function collectAll(sheet: Locator): Promise<string[]> {
  const titles: string[] = [];
  for (let n = 0; n < 10; n++) {
    await expect(sheet.getByTestId('omakase-title')).toBeVisible();
    titles.push((await sheet.getByTestId('omakase-title').textContent()) ?? '');
    await sheet.getByTestId('omakase-another').click();
    if (await sheet.getByTestId('omakase-done').isVisible()) return titles;
  }
  throw new Error('「ほかにはありません」が出ない');
}

// 一覧（時間順）での並び：5分（まだ→最近やったものほど下）＝ 散歩する・本を読む・お茶を淹れる、時間あり ＝ 部屋を片付ける
const FOUR = [
  item('a', '本を読む', { area: 'work', lastDoneAt: '2026-11-29T01:00:00.000Z', lastCompleteKind: 'repeat' }), // 3日前（11/29 10:00）
  item('b', '散歩する'), // まだ
  item('c', '部屋を片付ける', { size: 'long', lastDoneAt: '2026-12-01T01:00:00.000Z', lastCompleteKind: 'repeat' }), // 昨日（12/1 10:00）
  item('d', 'お茶を淹れる', { lastDoneAt: '2026-12-01T23:00:00.000Z', lastCompleteKind: 'repeat' }), // 今日（12/2 08:00）
];

test.describe('#5 おまかせのシートと「別のにする」', () => {
  test('項目名・分野・最終実施が出て、「別のにする」で違う項目になり、全部出したら「ほかにはありません」。「最初から選び直す」でまた出る', async ({ page }) => {
    await seed(page, { items: FOUR });
    await expect(page.getByTestId('item-row')).toHaveCount(4);

    const sheet = await openOmakase(page);
    await expect(sheet).toHaveAttribute('role', 'dialog');
    const title = sheet.getByTestId('omakase-title');
    const meta = sheet.getByTestId('omakase-meta');

    // 1つ目：まだやっていない「散歩する」
    await expect(title).toHaveText('散歩する');
    await expect(meta).toContainText('プライベート');
    await expect(meta).toContainText('まだやっていません');
    await expect(sheet.getByTestId('omakase-choose')).toHaveText('これにする');
    await expect(sheet.getByTestId('omakase-another')).toHaveText('別のにする');
    await expect(sheet.getByTestId('omakase-cancel')).toHaveText('やめる');

    // 2つ目：仕事の「本を読む」（3日前）
    await sheet.getByTestId('omakase-another').click();
    await expect(title).toHaveText('本を読む');
    await expect(meta).toContainText('仕事・学校');
    await expect(meta).toContainText('最終 3日前');
    await expect(meta).not.toContainText('プライベート');

    // 3つ目：「お茶を淹れる」（今日）
    await sheet.getByTestId('omakase-another').click();
    await expect(title).toHaveText('お茶を淹れる');
    await expect(meta).toContainText('プライベート');
    await expect(meta).toContainText('最終 今日');

    // 4つ目：「部屋を片付ける」（昨日）
    await sheet.getByTestId('omakase-another').click();
    await expect(title).toHaveText('部屋を片付ける');
    await expect(meta).toContainText('プライベート');
    await expect(meta).toContainText('最終 昨日');

    // 全部出し終えた
    await sheet.getByTestId('omakase-another').click();
    await expect(sheet.getByTestId('omakase-done')).toHaveText('ほかにはありません');
    await expect(sheet.getByTestId('omakase-title')).toBeHidden();
    await expect(sheet.getByTestId('omakase-choose')).toBeHidden();
    await expect(sheet.getByTestId('omakase-another')).toBeHidden();
    await expect(sheet.getByTestId('omakase-restart')).toHaveText('最初から選び直す');

    // 最初から選び直す → 出した記録を忘れて、また先頭から
    await sheet.getByTestId('omakase-restart').click();
    await expect(sheet.getByTestId('omakase-done')).toBeHidden();
    await expect(title).toHaveText('散歩する');
    await expect(sheet.getByTestId('omakase-choose')).toBeVisible();
    await expect(sheet.getByTestId('omakase-another')).toBeVisible();
    await sheet.getByTestId('omakase-another').click();
    await expect(title).toHaveText('本を読む');
  });

  test('一度出した項目は、そのシートでは二度と出ない（4件で4回、すべて違う項目）', async ({ page }) => {
    await seed(page, { items: FOUR });
    const sheet = await openOmakase(page);
    const titles = await collectAll(sheet);
    expect(titles).toHaveLength(4);
    expect([...titles].sort()).toEqual(['お茶を淹れる', '散歩する', '本を読む', '部屋を片付ける'].sort());
  });
});

test.describe('#6 「これにする」「やめる」「Escape」', () => {
  test('「これにする」で完了シートが開き、「またやる」で記録が1件増えてトーストが出る', async ({ page }) => {
    await seed(page, { items: FOUR });
    const sheet = await openOmakase(page);
    await expect(sheet.getByTestId('omakase-title')).toHaveText('散歩する');
    await sheet.getByTestId('omakase-choose').click();

    await expect(page.getByTestId('omakase-sheet')).toHaveCount(0);
    const complete = page.getByTestId('complete-sheet');
    await expect(complete).toBeVisible();
    await expect(complete.locator('h2')).toHaveText('「散歩する」やりましたね');

    await complete.getByTestId('complete-repeat').click();
    await expect(page.getByTestId('toast')).toContainText('「散歩する」またやるに残しました');
    await expect.poll(async () => (await saved(page)).logs.length).toBe(1);
    const data = await saved(page);
    expect(data.logs[0]).toMatchObject({ itemId: 'b', kind: 'repeat' });
    expect(data.items.find((i) => i.id === 'b')?.active).toBe(true);
    await expect(page.getByTestId('item-row')).toHaveCount(4);
  });

  test('「やめる」で閉じると、記録も一覧も変わらない', async ({ page }) => {
    await seed(page, { items: FOUR });
    const before = await saved(page);
    const sheet = await openOmakase(page);
    await sheet.getByTestId('omakase-another').click();
    await sheet.getByTestId('omakase-cancel').click();

    await expect(page.getByTestId('omakase-sheet')).toHaveCount(0);
    await expect(page.getByTestId('complete-sheet')).toHaveCount(0);
    await expect(page.getByTestId('item-row')).toHaveCount(4);
    const after = await saved(page);
    expect(after.items).toEqual(before.items);
    expect(after.logs).toEqual([]);
  });

  test('Escape で閉じると、記録も一覧も変わらない', async ({ page }) => {
    await seed(page, { items: FOUR });
    const before = await saved(page);
    await openOmakase(page);
    await page.keyboard.press('Escape');

    await expect(page.getByTestId('omakase-sheet')).toHaveCount(0);
    await expect(page.getByTestId('complete-sheet')).toHaveCount(0);
    await expect(page.getByTestId('item-row')).toHaveCount(4);
    const after = await saved(page);
    expect(after.items).toEqual(before.items);
    expect(after.logs).toEqual([]);
  });
});

test.describe('#7 候補は今のタブ・時間の絞り込み・今日に従う', () => {
  test('仕事タブのときは、プライベートの項目は出ない', async ({ page }) => {
    await seed(page, {
      items: [item('w1', '資料を読む', { area: 'work' }), item('p1', '映画を観る'), item('w2', 'メールを返す', { area: 'work', size: 'long' })],
      prefs: { area: 'work' },
    });
    const sheet = await openOmakase(page);
    const titles = await collectAll(sheet);
    expect([...titles].sort()).toEqual(['メールを返す', '資料を読む'].sort());
  });

  test('「5分」に絞ったときは、時間ありの項目は出ない', async ({ page }) => {
    await seed(page, {
      items: [item('s1', '水を飲む'), item('l1', '大掃除をする', { size: 'long' }), item('s2', '机を拭く', { area: 'work' })],
      prefs: { sizeFilter: 'short' },
    });
    const sheet = await openOmakase(page);
    const titles = await collectAll(sheet);
    expect([...titles].sort()).toEqual(['机を拭く', '水を飲む'].sort());
  });

  test('単発で完了した項目は出ない', async ({ page }) => {
    await seed(page, {
      items: [
        item('x', '手紙を出す', { active: false, lastDoneAt: '2026-12-01T01:00:00.000Z', lastCompleteKind: 'once' }),
        item('y', '植木に水をやる'),
      ],
    });
    const sheet = await openOmakase(page);
    const titles = await collectAll(sheet);
    expect(titles).toEqual(['植木に水をやる']);
  });

  test('休日（土曜）には、平日のみの項目は出ない', async ({ page }) => {
    await seed(
      page,
      {
        items: [item('wd', '通勤中に単語を覚える', { when: 'weekday' }), item('an', 'ストレッチ'), item('hd', '布団を干す', { when: 'holiday' })],
      },
      SATURDAY,
    );
    const sheet = await openOmakase(page);
    const titles = await collectAll(sheet);
    expect([...titles].sort()).toEqual(['ストレッチ', '布団を干す'].sort());
  });
});

test.describe('#8 候補が無いとき・やらないことのタブ', () => {
  test('候補が無いときは「今の一覧には、今日できる項目がありません」と「やめる」だけ', async ({ page }) => {
    await seed(page, { items: [item('p1', '映画を観る')], prefs: { area: 'work' } });
    const sheet = await openOmakase(page);
    await expect(sheet.getByTestId('omakase-empty')).toHaveText('今の一覧には、今日できる項目がありません');
    await expect(sheet.getByTestId('omakase-cancel')).toBeVisible();
    await expect(sheet.getByTestId('omakase-title')).toBeHidden();
    await expect(sheet.getByTestId('omakase-choose')).toBeHidden();
    await expect(sheet.getByTestId('omakase-another')).toBeHidden();
    await expect(sheet.getByTestId('omakase-restart')).toBeHidden();

    await sheet.getByTestId('omakase-cancel').click();
    await expect(page.getByTestId('omakase-sheet')).toHaveCount(0);
  });

  test('やらないことのタブでは「おまかせ」ボタンが出ない', async ({ page }) => {
    await seed(page, { items: [item('p1', '映画を観る')] });
    await expect(page.getByTestId('list-omakase')).toBeVisible();
    await page.getByTestId('tab-avoid').click();
    await expect(page.getByTestId('tab-avoid')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('list-omakase')).toBeHidden();
  });
});

test.describe('#9 項目名を HTML として解釈しない', () => {
  test('HTML のような項目名でも、シートの中で要素にならず、文字のまま出る', async ({ page }) => {
    const name = '<img src=x onerror="window.__omakaseXss=1"><b>太字</b>';
    await seed(page, { items: [item('h', name)] });
    const sheet = await openOmakase(page);
    const title = sheet.getByTestId('omakase-title');
    await expect(title).toHaveText(name);
    await expect(title.locator('img, b')).toHaveCount(0);
    await expect(sheet.locator('img')).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __omakaseXss?: number }).__omakaseXss)).toBeUndefined();
  });
});
