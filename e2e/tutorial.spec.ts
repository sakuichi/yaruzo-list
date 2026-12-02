import { test, expect, type Page, type Locator } from '@playwright/test';

// 設計 16：段階6 チュートリアル（要件 O-3〜O-5。ワイヤー 4-2・4-3）。
// 承認済みテスト項目 #3〜#9（#10 は手動確認）と、設計の決めごと「チュートリアルを出した日はあいさつの帯を出さない」。
// playwright.config.ts は全テストの開始時に「チュートリアル済み」の印を入れているので、このファイルではそれを外し、
// 本当に空のデータ（localStorage が空）から始める。

test.use({ storageState: { cookies: [], origins: [] }, timezoneId: 'Asia/Tokyo' });

const STORAGE_KEY = 'yaruzo-list:data';
const MONDAY = new Date('2026-11-30T10:00:00+09:00');

type SavedTheme = { id: string; area: 'work' | 'private'; text: string };
type SavedItem = { id: string; title: string; area: string; size: string; minutes?: number };
type SavedData = {
  items: SavedItem[];
  themes: SavedTheme[];
  visit: { days: string[] };
  prefs: Record<string, unknown>;
};

async function saved(page: Page): Promise<SavedData> {
  const raw = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
  return JSON.parse(raw as string) as SavedData;
}

const tutorial = (page: Page): Locator => page.getByTestId('tutorial');
const rowOf = (page: Page, title: string): Locator => page.getByTestId('item-row').filter({ hasText: title });

/** 開いて、チュートリアルの 1/3 が出ていることを確かめる */
async function openTutorial(page: Page): Promise<Locator> {
  await page.goto('./');
  await expectStep(page, '1 / 3');
  return tutorial(page);
}

async function expectStep(page: Page, step: string): Promise<void> {
  await expect(tutorial(page)).toBeVisible();
  await expect(tutorial(page).getByTestId('tutorial-step')).toHaveText(step);
}

async function skip(page: Page, nextStep: string | null): Promise<void> {
  await tutorial(page).getByTestId('tutorial-skip').click();
  if (nextStep) await expectStep(page, nextStep);
  else await expect(tutorial(page)).toHaveCount(0);
}

/** 1/3 で分野を選ぶ（'skip' ならスキップ）。2/3 に進んだことを確かめる */
async function chooseArea(page: Page, choice: 'work' | 'private' | 'all' | 'skip'): Promise<void> {
  if (choice === 'skip') await skip(page, '2 / 3');
  else {
    await tutorial(page).getByTestId(`tutorial-area-${choice}`).click();
    await expectStep(page, '2 / 3');
  }
}

/** チュートリアルが出ないことを確かめる前に、画面ができあがるのを待つ（後から出る作りでも見逃さないよう少し待つ） */
async function waitAppReady(page: Page): Promise<void> {
  await expect(page.getByTestId('settings-open')).toBeVisible();
  await page.waitForTimeout(500);
}

async function expectNoTutorialAfterReload(page: Page): Promise<void> {
  await page.reload();
  await waitAppReady(page);
  await expect(tutorial(page)).toHaveCount(0);
}

// ---- #3 1/3：メインの分野 ----

test.describe('#3 1/3 で選んだ分野が最初に開くタブになる', () => {
  test('#3 1/3 の問いかけと3つのボタン', async ({ page }) => {
    const t = await openTutorial(page);
    await expect(t.getByTestId('tutorial-area-work')).toHaveText('仕事・学校');
    await expect(t.getByTestId('tutorial-area-private')).toHaveText('プライベート');
    await expect(t.getByTestId('tutorial-area-all')).toHaveText('両方');
  });

  const cases: ['work' | 'private' | 'all', string, string][] = [
    ['work', 'tab-work', '仕事・学校'],
    ['private', 'tab-private', 'プライベート'],
    ['all', 'tab-all', '両方（すべて）'],
  ];
  for (const [area, tabId, label] of cases) {
    test(`#3 「${label}」を選ぶと prefs.area が '${area}' になり、閉じるとそのタブが開いている。読み直しても続き、チュートリアルは出ない`, async ({ page }) => {
      await openTutorial(page);

      await chooseArea(page, area);
      await skip(page, '3 / 3');
      await skip(page, null);

      await expect(page.getByTestId(tabId)).toHaveAttribute('aria-selected', 'true');
      expect((await saved(page)).prefs.area).toBe(area);
      expect((await saved(page)).prefs.tutorialDone).toBe(true);

      await expectNoTutorialAfterReload(page);
      await expect(page.getByTestId(tabId)).toHaveAttribute('aria-selected', 'true');
      expect((await saved(page)).prefs.area).toBe(area);
    });
  }
});

// ---- #4 2/3：テーマ ----

test.describe('#4 2/3 で書いたテーマがテーマの1行に出る', () => {
  const single: ['work' | 'private', string][] = [
    ['work', '定時で帰る'],
    ['private', '毎日歩く'],
  ];
  for (const [area, text] of single) {
    test(`#4 1/3 で ${area} を選ぶと分野の切り替えは無く、書いたテーマが ${area} のテーマになる`, async ({ page }) => {
      const t = await openTutorial(page);
      await chooseArea(page, area);

      await expect(t.getByTestId('tutorial-theme-area-work')).toHaveCount(0);
      await expect(t.getByTestId('tutorial-theme-area-private')).toHaveCount(0);
      await t.getByTestId('tutorial-theme').fill(text);
      await expect(t.getByTestId('tutorial-next')).toHaveText('次へ');
      await t.getByTestId('tutorial-next').click();
      await expectStep(page, '3 / 3');
      await skip(page, null);

      await expect(page.getByTestId('theme-bar').getByTestId('theme-first')).toHaveText(text);
      expect((await saved(page)).themes.map((x) => ({ area: x.area, text: x.text }))).toEqual([{ area, text }]);
    });
  }

  test('#4 1/3 で「両方」を選ぶと分野の切り替えが出て、初めは仕事・学校。プライベートに切り替えて書くとプライベートのテーマになる', async ({ page }) => {
    const t = await openTutorial(page);
    await chooseArea(page, 'all');

    await expect(t.getByTestId('tutorial-theme-area-work')).toHaveAttribute('aria-pressed', 'true');
    await expect(t.getByTestId('tutorial-theme-area-private')).toHaveAttribute('aria-pressed', 'false');
    await t.getByTestId('tutorial-theme-area-private').click();
    await expect(t.getByTestId('tutorial-theme-area-private')).toHaveAttribute('aria-pressed', 'true');
    await expect(t.getByTestId('tutorial-theme-area-work')).toHaveAttribute('aria-pressed', 'false');
    await t.getByTestId('tutorial-theme').fill('毎日歩く');
    await t.getByTestId('tutorial-next').click();
    await expectStep(page, '3 / 3');
    await skip(page, null);

    await expect(page.getByTestId('theme-bar').getByTestId('theme-first')).toHaveText('毎日歩く');
    expect((await saved(page)).themes.map((x) => ({ area: x.area, text: x.text }))).toEqual([{ area: 'private', text: '毎日歩く' }]);
  });

  test('#4 1/3 をスキップしたときも分野の切り替えが出て、切り替えずに書くと仕事・学校のテーマになる', async ({ page }) => {
    const t = await openTutorial(page);
    await chooseArea(page, 'skip');

    await expect(t.getByTestId('tutorial-theme-area-work')).toHaveAttribute('aria-pressed', 'true');
    await expect(t.getByTestId('tutorial-theme-area-private')).toHaveAttribute('aria-pressed', 'false');
    await t.getByTestId('tutorial-theme').fill('後輩が頼れる存在になる');
    await t.getByTestId('tutorial-next').click();
    await expectStep(page, '3 / 3');
    await skip(page, null);

    await expect(page.getByTestId('theme-bar').getByTestId('theme-first')).toHaveText('後輩が頼れる存在になる');
    expect((await saved(page)).themes.map((x) => ({ area: x.area, text: x.text }))).toEqual([{ area: 'work', text: '後輩が頼れる存在になる' }]);
  });

  test('#4 空のまま「次へ」を押すと何も足さずに 3/3 へ進む（テーマの1行は「＋ テーマを書く」のまま）', async ({ page }) => {
    const t = await openTutorial(page);
    await chooseArea(page, 'work');

    await expect(t.getByTestId('tutorial-theme')).toHaveValue('');
    await t.getByTestId('tutorial-next').click();
    await expectStep(page, '3 / 3');
    await skip(page, null);

    await expect(page.getByTestId('theme-bar').getByTestId('theme-add')).toHaveText('＋ テーマを書く');
    await expect(page.getByTestId('theme-first')).toHaveCount(0);
    expect((await saved(page)).themes).toEqual([]);
  });
});

// ---- #5 3/3：やりたいことを1つ登録・吹き出し ----

/** 1/3 で「両方」、2/3 はスキップして、3/3 で title を登録する。チュートリアルが閉じて一覧にその行が出る */
async function registerInTutorial(page: Page, title: string): Promise<void> {
  const t = await openTutorial(page);
  await chooseArea(page, 'all');
  await skip(page, '3 / 3');
  await t.getByTestId('tutorial-title').fill(title);
  await t.getByTestId('tutorial-add').click();
  await expect(tutorial(page)).toHaveCount(0);
  await expect(rowOf(page, title)).toHaveCount(1);
}

test.describe('#5 3/3 で書くと5分の項目として一覧に出て、□ に吹き出しが出る', () => {
  test('#5 3/3 の入力欄の例と、空のあいだは「登録してはじめる」を押せないこと', async ({ page }) => {
    const t = await openTutorial(page);
    await chooseArea(page, 'all');
    await skip(page, '3 / 3');

    const title = t.getByTestId('tutorial-title');
    await expect(title).toHaveAttribute('placeholder', /机の上を片付ける/);
    await expect(title).toHaveValue('');
    await expect(t.getByTestId('tutorial-add')).toHaveText('登録してはじめる');
    await expect(t.getByTestId('tutorial-add')).toBeDisabled();
    await expect(t.getByTestId('tutorial-bulk')).toHaveText('まとめて書く');

    await title.fill('机の上を片付ける');
    await expect(t.getByTestId('tutorial-add')).toBeEnabled();
    await title.fill('');
    await expect(t.getByTestId('tutorial-add')).toBeDisabled();
  });

  test('#5 「両方」で登録すると、プライベートの5分の項目として「5分あったら」のグループに出る。チュートリアルは閉じて、もう出ない', async ({ page }) => {
    await registerInTutorial(page, '机の上を片付ける');

    await expect(page.getByTestId('section-short').getByTestId('item-row').filter({ hasText: '机の上を片付ける' })).toHaveCount(1);
    await expect(page.getByTestId('item-row')).toHaveCount(1);
    const data = await saved(page);
    expect(data.items).toHaveLength(1);
    expect(data.items[0]).toMatchObject({ title: '机の上を片付ける', area: 'private', size: 'short' });
    expect(data.items[0].minutes).toBeUndefined();
    expect(data.prefs.tutorialDone).toBe(true);

    await expectNoTutorialAfterReload(page);
    await expect(rowOf(page, '机の上を片付ける')).toHaveCount(1);
  });

  test('#5 登録すると、その行の □ の近くに「やったらここをタップ」が出る。□ を押すと消え、読み直しても二度と出ない', async ({ page }) => {
    await registerInTutorial(page, '机の上を片付ける');

    const hint = page.getByTestId('check-hint');
    await expect(hint).toBeVisible();
    await expect(hint).toHaveText('やったらここをタップ');
    // □ の近くに出ている（中心どうしの距離が 150px 以内）
    const check = rowOf(page, '机の上を片付ける').getByTestId('item-check');
    const hb = await hint.boundingBox();
    const cb = await check.boundingBox();
    expect(hb).not.toBeNull();
    expect(cb).not.toBeNull();
    const dist = Math.hypot(hb!.x + hb!.width / 2 - (cb!.x + cb!.width / 2), hb!.y + hb!.height / 2 - (cb!.y + cb!.height / 2));
    expect(dist).toBeLessThan(150);
    expect((await saved(page)).prefs.checkHintDone).toBe(false);

    await check.click();

    await expect(page.getByTestId('check-hint')).toHaveCount(0);
    expect((await saved(page)).prefs.checkHintDone).toBe(true);
    await page.reload();
    await waitAppReady(page);
    await expect(page.getByTestId('check-hint')).toHaveCount(0);
  });

  test('#5 吹き出しは、□ 以外の画面のどこかを押しても消え、読み直しても二度と出ない', async ({ page }) => {
    await registerInTutorial(page, '机の上を片付ける');
    await expect(page.getByTestId('check-hint')).toBeVisible();

    await page.getByRole('heading', { name: /やるぞリスト/ }).click();

    await expect(page.getByTestId('check-hint')).toHaveCount(0);
    expect((await saved(page)).prefs.checkHintDone).toBe(true);
    await page.reload();
    await waitAppReady(page);
    await expect(page.getByTestId('check-hint')).toHaveCount(0);
  });
});

// ---- #6 スキップ ----

test.describe('#6 どの段もスキップできる', () => {
  test('#6 どの段にも「スキップ」と「データはこの端末の中だけに保存されます」がある', async ({ page }) => {
    const t = await openTutorial(page);
    for (const [step, next] of [
      ['1 / 3', '2 / 3'],
      ['2 / 3', '3 / 3'],
      ['3 / 3', null],
    ] as const) {
      await expectStep(page, step);
      await expect(t.getByTestId('tutorial-skip')).toHaveText('スキップ');
      await expect(t.getByTestId('tutorial-local-note')).toContainText('データはこの端末の中だけに保存されます');
      await skip(page, next);
    }
  });

  test('#6 3つともスキップすると（2/3・3/3 に書いてあっても）何も足されずに一覧が出る。吹き出しも出ず、もう出ない', async ({ page }) => {
    const t = await openTutorial(page);

    await skip(page, '2 / 3');
    await t.getByTestId('tutorial-theme').fill('書いたがスキップするテーマ');
    await skip(page, '3 / 3');
    await t.getByTestId('tutorial-title').fill('書いたがスキップする項目');
    await skip(page, null);

    await expect(page.getByTestId('entry-title')).toBeVisible();
    await expect(page.getByTestId('item-row')).toHaveCount(0);
    await expect(page.getByTestId('theme-bar').getByTestId('theme-add')).toHaveText('＋ テーマを書く');
    await expect(page.getByTestId('tab-all')).toHaveAttribute('aria-selected', 'true');
    await page.waitForTimeout(500); // 吹き出しが遅れて出てこないこと
    await expect(page.getByTestId('check-hint')).toHaveCount(0);
    const data = await saved(page);
    expect(data.items).toEqual([]);
    expect(data.themes).toEqual([]);
    expect(data.prefs.area).toBe('all');
    expect(data.prefs.tutorialDone).toBe(true);

    await expectNoTutorialAfterReload(page);
    await expect(page.getByTestId('item-row')).toHaveCount(0);
  });
});

// ---- #7 まとめて書く ----

test.describe('#7 3/3 の「まとめて書く」', () => {
  test('#7 押すとチュートリアルが閉じてまとめて登録の画面が開き、登録できる。チュートリアルはもう出ない', async ({ page }) => {
    const t = await openTutorial(page);
    await chooseArea(page, 'all');
    await skip(page, '3 / 3');

    await t.getByTestId('tutorial-bulk').click();

    await expect(tutorial(page)).toHaveCount(0);
    const sheet = page.getByTestId('bulk-sheet');
    await expect(sheet).toBeVisible();
    expect((await saved(page)).prefs.tutorialDone).toBe(true);

    await sheet.getByTestId('bulk-text-short').fill('本棚の整理\n確定申告の書類を集める\n散歩する');
    await expect(sheet.getByTestId('bulk-count')).toContainText('3件を登録します');
    await sheet.getByTestId('bulk-submit').click();

    await expect(page.getByTestId('bulk-sheet')).toHaveCount(0);
    await expect(page.getByTestId('item-row')).toHaveCount(3);
    for (const title of ['本棚の整理', '確定申告の書類を集める', '散歩する']) await expect(rowOf(page, title)).toHaveCount(1);
    expect((await saved(page)).items.map((i) => i.title).sort()).toEqual(['本棚の整理', '散歩する', '確定申告の書類を集める'].sort());

    await expectNoTutorialAfterReload(page);
    await expect(page.getByTestId('item-row')).toHaveCount(3);
  });
});

// ---- #8 共有から初めて開いたとき・設定から再表示 ----

test.describe('#8 共有から初めて開いたときと、設定の「もう一度見る」', () => {
  test('#8 共有から初めて開いたときはチュートリアルを出さず入力欄に共有の中身が入る。登録して普通に開き直すとチュートリアルが 1/3 から出る', async ({ page }) => {
    await page.goto('./?' + new URLSearchParams({ title: '記事', url: 'https://example.com/' }).toString());

    await expect(page.getByTestId('entry-title')).toHaveValue('記事');
    await expect(page.getByTestId('entry-url')).toHaveValue('https://example.com/');
    await waitAppReady(page);
    await expect(tutorial(page)).toHaveCount(0);

    await page.getByTestId('entry-add').click();
    await expect(rowOf(page, '記事')).toHaveCount(1);
    expect((await saved(page)).prefs.tutorialDone).toBe(false);

    await page.goto('./');
    await expectStep(page, '1 / 3');
  });

  test('#8 データがあっても、設定の「チュートリアルをもう一度見る」で設定が閉じ、チュートリアルが 1/3 から出る', async ({ page }) => {
    await openTutorial(page);
    await skip(page, '2 / 3');
    await skip(page, '3 / 3');
    await skip(page, null);
    await page.getByTestId('entry-title').fill('本を読む');
    await page.getByTestId('entry-add').click();
    await expect(rowOf(page, '本を読む')).toHaveCount(1);

    await page.getByTestId('settings-open').click();
    const settings = page.getByTestId('settings');
    await expect(settings).toBeVisible();
    await expect(settings.getByTestId('settings-tutorial')).toHaveText('チュートリアルをもう一度見る');
    await settings.getByTestId('settings-tutorial').click();

    await expect(page.getByTestId('settings')).toHaveCount(0);
    await expectStep(page, '1 / 3');
  });
});

// ---- #9 HTML として解釈しない ----

test.describe('#9 書いた文字は HTML として解釈されない', () => {
  test('#9 2/3 のテーマと 3/3 のやりたいことに HTML を書いても、そのままの文字で出る', async ({ page }) => {
    const theme = '<b>太字</b><img src=x onerror="window.__xss=1">';
    const title = '<i>斜体</i><img src=x onerror="window.__xss=2">';
    const t = await openTutorial(page);
    await chooseArea(page, 'all');
    await t.getByTestId('tutorial-theme').fill(theme);
    await t.getByTestId('tutorial-next').click();
    await expectStep(page, '3 / 3');
    await t.getByTestId('tutorial-title').fill(title);
    await t.getByTestId('tutorial-add').click();
    await expect(tutorial(page)).toHaveCount(0);

    const bar = page.getByTestId('theme-bar');
    await expect(bar.getByTestId('theme-first')).toHaveText(theme);
    await expect(bar.locator('b, img')).toHaveCount(0);
    const row = rowOf(page, '<i>斜体</i>');
    await expect(row).toHaveCount(1);
    await expect(row.locator('i', { hasText: '斜体' })).toHaveCount(0);
    await expect(row.locator('img')).toHaveCount(0);
    expect(await page.evaluate(() => (window as Window & { __xss?: unknown }).__xss)).toBeUndefined();
    const data = await saved(page);
    expect(data.themes.map((x) => x.text)).toEqual([theme]);
    expect(data.items.map((i) => i.title)).toEqual([title]);
  });
});

// ---- 設計の決めごと：チュートリアルを出した日はあいさつの帯を出さない ----

test.describe('チュートリアルを出した日は、あいさつの帯を出さない', () => {
  test('チュートリアルを出した日は帯（greeting-banner）を出さないが、開いた日は記録する。チュートリアルを閉じたあとも出ない', async ({ page }) => {
    await page.clock.setFixedTime(MONDAY);
    await page.goto('./');
    await expectStep(page, '1 / 3');

    await page.waitForTimeout(1000); // 帯が遅れて出てこないこと
    await expect(page.getByTestId('greeting-banner')).toHaveCount(0);
    expect((await saved(page)).visit.days).toEqual(['2026-11-30']);

    await skip(page, '2 / 3');
    await skip(page, '3 / 3');
    await skip(page, null);
    await page.waitForTimeout(1000);
    await expect(page.getByTestId('greeting-banner')).toHaveCount(0);
    expect((await saved(page)).visit.days).toEqual(['2026-11-30']);
  });
});
