import { test, expect, type Page, type Locator } from '@playwright/test';

// 設計案 14：段階5 ログボ（要件 V-1〜V-5・H-5）。承認済みテスト項目 #6・#7・#8・#9（#10 は手動確認）。
// 時刻は page.clock で日本時間に固定する。2026-11-30 は月曜、2026-12-01 は火曜、2026-11-01 は日曜。
// 1日の始まりは初期値（朝4時）、週の始まりは初期値（月曜）。各テストは新しいブラウザコンテキストで、localStorage は空から始まる。

test.use({ timezoneId: 'Asia/Tokyo' });

const STORAGE_KEY = 'yaruzo-list:data';
const MONDAY = new Date('2026-11-30T10:00:00+09:00');
const TUESDAY = new Date('2026-12-01T10:00:00+09:00');

type SavedData = { visit: { days: string[] }; prefs: Record<string, unknown> };

async function saved(page: Page): Promise<SavedData> {
  const raw = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
  return JSON.parse(raw as string) as SavedData;
}

const banner = (page: Page): Locator => page.getByTestId('greeting-banner');

/** 帯の本文と小さな文 */
async function expectBanner(page: Page, text: string, sub: string): Promise<void> {
  await expect(banner(page)).toBeVisible();
  await expect(banner(page).getByTestId('greeting-text')).toHaveText(text);
  await expect(banner(page).getByTestId('greeting-sub')).toHaveText(sub);
}

/**
 * now の時刻で開き、保存データの visit.days を days に書き換え（prefs も足せる）、読み直す。
 * 最初の goto で帯が出て今日が記録されるので、読み直す前に上書きする（days に今日は含めない）。
 */
async function openWithVisits(page: Page, now: Date, days: string[], prefs: Record<string, unknown> = {}): Promise<void> {
  await page.clock.setFixedTime(now);
  await page.goto('./');
  await expect(banner(page)).toBeVisible(); // 前提：今日が記録された
  await page.evaluate(
    ({ STORAGE_KEY, days, prefs }) => {
      const data = JSON.parse(localStorage.getItem(STORAGE_KEY) as string);
      data.visit = { days };
      data.prefs = { ...data.prefs, ...prefs };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    },
    { STORAGE_KEY, days, prefs },
  );
  await page.reload();
}

/** 画面に戻ったこと（visibilitychange で visibilityState が 'visible'）を起こす */
async function comeBackToPage(page: Page): Promise<void> {
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

async function openHistory(page: Page): Promise<Locator> {
  await page.getByTestId('history-open').click();
  const history = page.getByTestId('history');
  await expect(history).toBeVisible();
  return history;
}

const calDay = (history: Locator, day: string): Locator => history.locator(`[data-testid="history-cal-day"][data-day="${day}"]`);

test.describe('#6 その日初めて開くと、あいさつの帯が出る', () => {
  test('#6 初めて開くと「はじめまして…」「連続1日目」が出て、数秒で消える。開いた日が保存される', async ({ page }) => {
    await page.clock.setFixedTime(MONDAY);
    await page.goto('./');

    await expectBanner(page, 'はじめまして。やりたいこと、一緒に進めていきましょう', '連続1日目');
    expect((await saved(page)).visit.days).toEqual(['2026-11-30']);

    await expect(banner(page)).toBeHidden({ timeout: 8000 });
  });

  test('#6 帯を押すとすぐ消える', async ({ page }) => {
    await page.clock.setFixedTime(MONDAY);
    await page.goto('./');
    await expect(banner(page)).toBeVisible();

    await banner(page).click();

    await expect(banner(page)).toBeHidden({ timeout: 1500 });
  });

  test('#6 同じ日に読み直しても帯は出ない。開いた日も増えない', async ({ page }) => {
    await page.clock.setFixedTime(MONDAY);
    await page.goto('./');
    await expect(banner(page)).toBeVisible();
    await banner(page).click();
    await expect(banner(page)).toBeHidden({ timeout: 1500 });

    await page.clock.setFixedTime(new Date('2026-11-30T22:00:00+09:00'));
    await page.reload();
    await expect(page.getByTestId('entry-title')).toBeVisible();

    await expect(banner(page)).toBeHidden();
    await page.waitForTimeout(1000); // 遅れて出てこないこと
    await expect(banner(page)).toBeHidden();
    expect((await saved(page)).visit.days).toEqual(['2026-11-30']);
  });

  test('#6 翌日（1日の始まりの後）に時刻を進めて読み直すと「今日も来てくれましたね…」「連続2日目」', async ({ page }) => {
    await page.clock.setFixedTime(MONDAY);
    await page.goto('./');
    await expect(banner(page)).toBeVisible();

    await page.clock.setFixedTime(TUESDAY);
    await page.reload();

    await expectBanner(page, '今日も来てくれましたね。いい調子です', '連続2日目');
    expect((await saved(page)).visit.days).toEqual(['2026-11-30', '2026-12-01']);
  });
});

test.describe('#7 あいだが空いたときのあいさつ', () => {
  test('#7 最後に開いた日から4日後（おやすみ3日）に開くと「お待ちしていました…」「新しい連続記録のスタートです」', async ({ page }) => {
    // 11-23(月)・11-24(火)・11-27(金) に開いて、12-01(火) に開く（11-27 から差4）
    await openWithVisits(page, TUESDAY, ['2026-11-23', '2026-11-24', '2026-11-27']);

    await expectBanner(page, 'お待ちしていました。今日は1つ眺めるだけでも十分です', '新しい連続記録のスタートです');
    expect((await saved(page)).visit.days).toEqual(['2026-11-23', '2026-11-24', '2026-11-27', '2026-12-01']);
  });

  const returns: [string, string[], string][] = [
    ['おやすみ1日（11-29 から差2）', ['2026-11-28', '2026-11-29'], '連続3日目'],
    ['おやすみ2日（11-28 から差3）', ['2026-11-27', '2026-11-28'], '連続3日目'],
  ];
  for (const [label, days, sub] of returns) {
    test(`#7 ${label}で開くと「おかえりなさい…」で連続が続く`, async ({ page }) => {
      await openWithVisits(page, TUESDAY, days);

      await expectBanner(page, 'おかえりなさい。ちゃんと続いてますよ', sub);
      expect((await saved(page)).visit.days).toEqual([...days, '2026-12-01']);
    });
  }
});

test.describe('#8 開いたまま日付が変わる', () => {
  test('#8 帯が消えたあと翌日の10時になり、画面に戻ると、その日が数えられ帯が出る', async ({ page }) => {
    await page.clock.install({ time: MONDAY });
    await page.goto('./');
    await expectBanner(page, 'はじめまして。やりたいこと、一緒に進めていきましょう', '連続1日目');
    await page.clock.runFor(6000);
    await expect(banner(page)).toBeHidden({ timeout: 8000 });
    expect((await saved(page)).visit.days).toEqual(['2026-11-30']); // 前提

    await page.clock.setFixedTime(TUESDAY);
    await comeBackToPage(page);

    await expectBanner(page, '今日も来てくれましたね。いい調子です', '連続2日目');
    expect((await saved(page)).visit.days).toEqual(['2026-11-30', '2026-12-01']);
  });
});

test.describe('#9 振り返りの連続・通算・最高とカレンダー', () => {
  /**
   * 今日は 12-01(火)。開いた日：11-01〜11-05（連続5日）、11-20（ひとつだけ）、11-27・11-29・11-30・12-01（今の連続4日）。
   * 通算 5+1+4 = 10 日、最高 5 日。
   */
  const DAYS = [
    '2026-11-01',
    '2026-11-02',
    '2026-11-03',
    '2026-11-04',
    '2026-11-05',
    '2026-11-20',
    '2026-11-27',
    '2026-11-29',
    '2026-11-30',
  ];

  async function openHistoryWithVisits(page: Page, prefs: Record<string, unknown> = {}): Promise<Locator> {
    await openWithVisits(page, TUESDAY, DAYS, prefs);
    await expect(banner(page)).toBeVisible(); // 前提：12-01 が記録された
    await banner(page).click();
    await expect(banner(page)).toBeHidden({ timeout: 1500 });
    return openHistory(page);
  }

  test('#9 「連続 N 日目。通算 M 日、これまでの最高は K 日です。」が出て、今週の件数の行も残る', async ({ page }) => {
    const history = await openHistoryWithVisits(page);

    await expect(history.getByTestId('history-visit')).toHaveText('連続 4 日目。通算 10 日、これまでの最高は 5 日です。');
    await expect(history.getByTestId('history-week')).toHaveText('今週は 0 件やりました。');
  });

  test('#9 今月のカレンダー：見出し・曜日（月曜はじまり）・開いた日の印・今日の印。次の月へは進めない', async ({ page }) => {
    const history = await openHistoryWithVisits(page);
    const cal = history.getByTestId('history-calendar');

    await expect(cal).toBeVisible();
    await expect(cal.getByTestId('history-cal-month')).toHaveText('2026年12月');
    await expect(cal.getByTestId('history-cal-weekday')).toHaveText(['月', '火', '水', '木', '金', '土', '日']);
    await expect(cal.getByTestId('history-cal-next')).toBeDisabled();
    await expect(cal.getByTestId('history-cal-prev')).toBeEnabled();

    await expect(calDay(cal, '2026-12-01')).toHaveAttribute('data-visited', 'true');
    await expect(calDay(cal, '2026-12-01')).toHaveAttribute('data-today', 'true');
    await expect(calDay(cal, '2026-12-02')).toHaveAttribute('data-visited', 'false');
    await expect(calDay(cal, '2026-12-31')).toHaveAttribute('data-visited', 'false');
    await expect(calDay(cal, '2026-11-30')).toHaveCount(0); // 前の月の日は出ない
  });

  test('#9 ‹ で前の月（2026年11月）になり、開いた日に印が付く。› が押せるようになり、押すと12月に戻る', async ({ page }) => {
    const history = await openHistoryWithVisits(page);
    const cal = history.getByTestId('history-calendar');

    await cal.getByTestId('history-cal-prev').click();

    await expect(cal.getByTestId('history-cal-month')).toHaveText('2026年11月');
    await expect(cal.getByTestId('history-cal-next')).toBeEnabled();
    for (const day of DAYS) {
      await expect(calDay(cal, day)).toHaveAttribute('data-visited', 'true');
    }
    for (const day of ['2026-11-06', '2026-11-19', '2026-11-28']) {
      await expect(calDay(cal, day)).toHaveAttribute('data-visited', 'false');
    }
    await expect(calDay(cal, '2026-11-30')).not.toHaveAttribute('data-today', 'true');
    await expect(calDay(cal, '2026-12-01')).toHaveCount(0);

    await cal.getByTestId('history-cal-next').click();

    await expect(cal.getByTestId('history-cal-month')).toHaveText('2026年12月');
    await expect(cal.getByTestId('history-cal-next')).toBeDisabled();
    await expect(calDay(cal, '2026-12-01')).toHaveAttribute('data-today', 'true');
  });

  test('#9 週の始まりが日曜の設定なら、曜日の見出しの先頭が「日」', async ({ page }) => {
    const history = await openHistoryWithVisits(page, { weekStart: 0 });
    const cal = history.getByTestId('history-calendar');

    await expect(cal.getByTestId('history-cal-weekday')).toHaveText(['日', '月', '火', '水', '木', '金', '土']);
  });
});
