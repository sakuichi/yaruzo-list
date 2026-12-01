import { test, expect, type Page, type Locator } from '@playwright/test';

// 設計 17（A）：テーマの歩み。承認済みテスト項目 #3・#4（E2E）。
// 時刻は page.clock で日本時間に固定する。2026-11-30 は月曜、2026-12-01 は火曜。1日の始まりは初期値（朝4時）。
// 各テストは新しいブラウザコンテキストで、localStorage は「チュートリアル済み」の印だけ（playwright.config.ts の storageState）。

test.use({ timezoneId: 'Asia/Tokyo' });

const STORAGE_KEY = 'yaruzo-list:data';
const MONDAY = new Date('2026-11-30T10:00:00+09:00');
const TUESDAY = new Date('2026-12-01T10:00:00+09:00');

/** テーマのシートを開く（テーマが無ければ「＋ テーマを書く」、あれば1行を開いて「編集」） */
async function openThemeSheet(page: Page): Promise<Locator> {
  if ((await page.getByTestId('theme-add').count()) > 0) {
    await page.getByTestId('theme-add').click();
  } else {
    const toggle = page.getByTestId('theme-toggle');
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
    await page.getByTestId('theme-edit').click();
  }
  const sheet = page.getByTestId('theme-sheet');
  await expect(sheet).toBeVisible();
  return sheet;
}

/** 「すべて」タブのシートで、その分野の3つの欄を texts で書き直して保存する（渡さない分野の欄は触らない） */
async function writeThemes(page: Page, themes: { work?: string[]; private?: string[] }): Promise<void> {
  const sheet = await openThemeSheet(page);
  for (const area of ['work', 'private'] as const) {
    const texts = themes[area];
    if (!texts) continue;
    for (const n of [0, 1, 2]) await sheet.getByTestId(`theme-input-${area}-${n}`).fill(texts[n] ?? '');
  }
  await sheet.getByTestId('theme-save').click();
  await expect(page.getByTestId('theme-sheet')).toBeHidden();
}

async function openHistory(page: Page): Promise<Locator> {
  await page.getByTestId('history-open').click();
  const history = page.getByTestId('history');
  await expect(history).toBeVisible();
  return history;
}

async function closeHistory(page: Page): Promise<void> {
  await page.getByTestId('history-close').click();
  await expect(page.getByTestId('history')).toBeHidden();
}

type Row = { area: 'work' | 'private'; areaLabel: string; text: string; period: string };

/** 「テーマの歩み」の行が、上から順に rows のとおりであること */
async function expectJourney(history: Locator, rows: Row[]): Promise<void> {
  const box = history.getByTestId('history-themes');
  await expect(box).toBeVisible();
  await expect(box.locator('h3')).toHaveText('テーマの歩み');
  const items = box.getByTestId('history-theme');
  await expect(items).toHaveCount(rows.length);
  for (const [i, r] of rows.entries()) {
    const row = items.nth(i);
    await expect(row).toHaveAttribute('data-area', r.area);
    await expect(row.getByTestId('history-theme-area')).toHaveText(r.areaLabel);
    await expect(row.getByTestId('history-theme-text')).toHaveText(r.text);
    await expect(row.getByTestId('history-theme-period')).toHaveText(r.period);
  }
}

test.describe('#3 テーマを書き換えると、振り返りの「テーマの歩み」に前のテーマが期間付きで出る', () => {
  test('#3 書いた翌日に書き換えると、前のテーマが「2026年11月30日〜2026年12月1日」、今のテーマが「2026年12月1日〜今」で出る。読み直しても残る', async ({ page }) => {
    await page.clock.setFixedTime(MONDAY);
    await page.goto('./');
    await writeThemes(page, { work: ['後輩が頼れる存在になる'] });

    // 終わったテーマが無いうちは「テーマの歩み」を出さない
    await openHistory(page);
    await expect(page.getByTestId('history-themes')).toHaveCount(0);
    await closeHistory(page);

    await page.clock.setFixedTime(TUESDAY);
    await page.reload();
    await expect(page.getByTestId('theme-bar')).toBeVisible();
    await writeThemes(page, { work: ['定時で帰る'] });

    const expected: Row[] = [
      { area: 'work', areaLabel: '仕事', text: '定時で帰る', period: '2026年12月1日〜今' },
      { area: 'work', areaLabel: '仕事', text: '後輩が頼れる存在になる', period: '2026年11月30日〜2026年12月1日' },
    ];
    await expectJourney(await openHistory(page), expected);

    await page.reload();
    await expect(page.getByTestId('theme-bar')).toBeVisible();
    await expectJourney(await openHistory(page), expected);
  });

  test('#3 この機能より前から書いてあったテーマ（歩みが無い）を書き換えると、前のテーマは「〜2026年12月1日」、触っていないテーマは「〜今」で出る', async ({ page }) => {
    await page.clock.setFixedTime(TUESDAY);
    await page.goto('./');
    await page.evaluate((STORAGE_KEY) => {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          version: 1,
          items: [],
          logs: [],
          themes: [
            { id: 'p1', area: 'private', text: '毎日歩く' },
            { id: 'w1', area: 'work', text: '後輩が頼れる存在になる' },
          ],
          prefs: { area: 'all', sizeFilter: 'all', sort: 'size', lastArea: 'private', lastSize: 'short', dockOpen: true },
        }),
      );
    }, STORAGE_KEY);
    await page.reload();
    await expect(page.getByTestId('theme-bar')).toBeVisible();

    await openHistory(page);
    await expect(page.getByTestId('history-themes')).toHaveCount(0); // 前提：まだ終わったテーマは無い
    await closeHistory(page);

    await writeThemes(page, { work: ['定時で帰る'] });

    const expected: Row[] = [
      { area: 'work', areaLabel: '仕事', text: '定時で帰る', period: '2026年12月1日〜今' },
      { area: 'private', areaLabel: 'プライベート', text: '毎日歩く', period: '〜今' },
      { area: 'work', areaLabel: '仕事', text: '後輩が頼れる存在になる', period: '〜2026年12月1日' },
    ];
    await expectJourney(await openHistory(page), expected);

    await page.reload();
    await expect(page.getByTestId('theme-bar')).toBeVisible();
    await expectJourney(await openHistory(page), expected);
  });
});

test.describe('#4 テーマの歩みの文字は HTML として解釈されない', () => {
  test('#4 テーマに HTML を書いて書き換えても、歩みにはそのままの文字で出て、要素ができず、スクリプトも動かない', async ({ page }) => {
    const oldTheme = '<b>太字</b><img src=x onerror="window.__xss=1">';
    const newTheme = '<i>斜体</i><img src=x onerror="window.__xss=2">';
    let dialogs = 0;
    page.on('dialog', async (d) => {
      dialogs++;
      await d.dismiss();
    });

    await page.clock.setFixedTime(MONDAY);
    await page.goto('./');
    await writeThemes(page, { work: [oldTheme] });

    await page.clock.setFixedTime(TUESDAY);
    await page.reload();
    await expect(page.getByTestId('theme-bar')).toBeVisible();
    await writeThemes(page, { work: [newTheme] });

    const history = await openHistory(page);
    await expectJourney(history, [
      { area: 'work', areaLabel: '仕事', text: newTheme, period: '2026年12月1日〜今' },
      { area: 'work', areaLabel: '仕事', text: oldTheme, period: '2026年11月30日〜2026年12月1日' },
    ]);
    const box = history.getByTestId('history-themes');
    await expect(box.locator('b, i, img')).toHaveCount(0);
    expect(await box.getByTestId('history-theme-text').evaluateAll((els) => els.map((el) => el.textContent))).toEqual([newTheme, oldTheme]);
    await page.waitForTimeout(500); // 画像の読み込み失敗（onerror）が起きるなら起きるまで待つ
    expect(await page.evaluate(() => (window as Window & { __xss?: unknown }).__xss)).toBeUndefined();
    expect(dialogs).toBe(0);
  });
});
