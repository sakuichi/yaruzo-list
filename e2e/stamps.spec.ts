import { test, expect, type Page, type Locator } from '@playwright/test';

// 設計 31章：スタンプの絵柄集め（要件 V-6。決めごとは案1、絵柄ごとに色も変える）。承認済みテスト項目 #5〜#9（E2E）。
// 時刻は page.clock で日本時間に固定する。2026-11-30 は月曜、2026-12-01 は火曜、2026-12-02 は水曜。
// 1日の始まりは初期値（朝4時）、週の始まりは初期値（月曜）。各テストは新しいブラウザコンテキストで、localStorage は空から始まる。
// 開いた日：11-25〜11-30 の6日を保存しておき、12-01 に開く → 通算7日（連続7日目）。集めた絵柄は芽（1）・葉（3）・花（7）。

test.use({ timezoneId: 'Asia/Tokyo' });

const STORAGE_KEY = 'yaruzo-list:data';
const TUESDAY = new Date('2026-12-01T10:00:00+09:00');
const WEDNESDAY = new Date('2026-12-02T10:00:00+09:00');

/** 12-01 より前に開いた6日（連続） */
const SIX_DAYS = ['2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30'];
/** 通算7日で集めた絵柄 */
const COLLECTED = ['me', 'ha', 'hana'];

/** 12種類の並び・名前・節目（設計どおり） */
const STAMP_LIST: [string, string, number][] = [
  ['me', '芽', 1],
  ['ha', '葉', 3],
  ['hana', '花', 7],
  ['tsuki', '月', 14],
  ['hoshi', '星', 30],
  ['yama', '山', 50],
  ['nami', '波', 75],
  ['kumo', '雲', 100],
  ['kasa', '傘', 150],
  ['neko', '猫', 200],
  ['sakana', '魚', 300],
  ['ocha', 'お茶', 365],
];

type SavedData = { visit: { days: string[] } } & Record<string, unknown>;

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
 * now の時刻で開き、保存データの visit.days を days に書き換えて読み直す（e2e/visits.spec.ts と同じ手順）。
 * 最初の goto で帯が出て今日が記録されるので、読み直す前に上書きする（days に今日は含めない）。
 */
async function openWithVisits(page: Page, now: Date, days: string[]): Promise<void> {
  await page.clock.setFixedTime(now);
  await page.goto('./');
  await expect(banner(page)).toBeVisible(); // 前提：今日が記録された
  await page.evaluate(
    ({ STORAGE_KEY, days }) => {
      const data = JSON.parse(localStorage.getItem(STORAGE_KEY) as string);
      data.visit = { days };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    },
    { STORAGE_KEY, days },
  );
  await page.reload();
}

async function openHistory(page: Page): Promise<Locator> {
  await page.getByTestId('history-open').click();
  const history = page.getByTestId('history');
  await expect(history).toBeVisible();
  return history;
}

/** 12-01 に通算7日目として開き、帯を消して、振り返りを開く */
async function openHistoryOn7thDay(page: Page): Promise<Locator> {
  await openWithVisits(page, TUESDAY, SIX_DAYS);
  await expect(banner(page)).toBeVisible(); // 前提：12-01 が記録された
  await banner(page).click();
  await expect(banner(page)).toBeHidden({ timeout: 1500 });
  return openHistory(page);
}

const calDay = (cal: Locator, day: string): Locator => cal.locator(`[data-testid="history-cal-day"][data-day="${day}"]`);

/** カレンダーに出ているスタンプを、[日, 絵柄の id] の並びで返す */
async function calendarStamps(cal: Locator): Promise<[string | null, string | null][]> {
  return cal
    .getByTestId('history-cal-stamp')
    .evaluateAll((els) =>
      els.map((el) => [el.closest('[data-testid="history-cal-day"]')?.getAttribute('data-day') ?? null, el.getAttribute('data-stamp')] as [
        string | null,
        string | null,
      ]),
    );
}

/** '#rrggbb' → 'rgb(r, g, b)'（getComputedStyle の color の形） */
function rgb(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgb(${r}, ${g}, ${b})`;
}

test.describe('#5 節目に届いた日は、あいさつの帯でスタンプが届いたと知らせる', () => {
  test('#5 開いた日を6日ぶん保存しておいて7日目に開くと、帯に「新しいスタンプ「花」が届きました」（絵柄の SVG つき）。本文と小さな文は今までどおり', async ({
    page,
  }) => {
    await openWithVisits(page, TUESDAY, SIX_DAYS);

    await expectBanner(page, '今日も来てくれましたね。いい調子です', '連続7日目');
    const stamp = banner(page).getByTestId('greeting-stamp');
    await expect(stamp).toBeVisible();
    await expect(stamp).toHaveText('新しいスタンプ「花」が届きました');
    await expect(stamp.locator('svg')).toHaveCount(1);
    expect((await saved(page)).visit.days).toEqual([...SIX_DAYS, '2026-12-01']);
  });

  test('#5 同じ日にもう一度開くと、帯もスタンプのお知らせも出ない', async ({ page }) => {
    await openWithVisits(page, TUESDAY, SIX_DAYS);
    await expect(banner(page).getByTestId('greeting-stamp')).toHaveText('新しいスタンプ「花」が届きました'); // 前提
    await banner(page).click();
    await expect(banner(page)).toBeHidden({ timeout: 1500 });

    await page.clock.setFixedTime(new Date('2026-12-01T22:00:00+09:00'));
    await page.reload();
    await expect(page.getByTestId('entry-title')).toBeVisible();

    await page.waitForTimeout(1000); // 遅れて出てこないこと
    await expect(banner(page)).toBeHidden();
    await expect(page.getByTestId('greeting-stamp')).toHaveCount(0);
  });

  test('#5 次の日（通算8日。節目ではない）に開くと、帯は出るがスタンプのお知らせは作らない', async ({ page }) => {
    await openWithVisits(page, TUESDAY, SIX_DAYS);
    await expect(banner(page).getByTestId('greeting-stamp')).toHaveText('新しいスタンプ「花」が届きました'); // 前提

    await page.clock.setFixedTime(WEDNESDAY);
    await page.reload();

    await expectBanner(page, '今日も来てくれましたね。いい調子です', '連続8日目');
    await expect(page.getByTestId('greeting-stamp')).toHaveCount(0);
  });
});

test.describe('#6 振り返りのカレンダーの開いた日に、その日の絵柄のスタンプ', () => {
  test('#6 開いた日にだけ history-cal-stamp（SVG）があり、data-stamp は集めた絵柄（芽・葉・花）のどれか。今日の日付の数字と aria-label は今までどおり', async ({
    page,
  }) => {
    const history = await openHistoryOn7thDay(page);
    const cal = history.getByTestId('history-calendar');

    // 12月：開いた日は 12-01（今日）だけ
    const today = calDay(cal, '2026-12-01');
    await expect(today).toHaveAttribute('data-visited', 'true');
    await expect(today.getByTestId('history-cal-stamp')).toHaveCount(1);
    expect(COLLECTED).toContain(await today.getByTestId('history-cal-stamp').getAttribute('data-stamp'));
    expect(
      await today.getByTestId('history-cal-stamp').evaluate((el) => el.tagName.toLowerCase() === 'svg' || el.querySelector('svg') !== null),
    ).toBe(true);
    await expect(today).toHaveText('1');
    await expect(today).toHaveAttribute('aria-label', '12月1日　開いた日（今日）');
    for (const day of ['2026-12-02', '2026-12-15', '2026-12-31']) {
      await expect(calDay(cal, day).getByTestId('history-cal-stamp')).toHaveCount(0);
    }
    await expect(cal.getByTestId('history-cal-stamp')).toHaveCount(1);

    // 11月：開いた日は 11-25〜11-30 の6日
    await cal.getByTestId('history-cal-prev').click();
    await expect(cal.getByTestId('history-cal-month')).toHaveText('2026年11月');
    for (const day of SIX_DAYS) {
      await expect(calDay(cal, day).getByTestId('history-cal-stamp')).toHaveCount(1);
      expect(COLLECTED).toContain(await calDay(cal, day).getByTestId('history-cal-stamp').getAttribute('data-stamp'));
    }
    for (const day of ['2026-11-01', '2026-11-24']) {
      await expect(calDay(cal, day)).toHaveAttribute('data-visited', 'false');
      await expect(calDay(cal, day).getByTestId('history-cal-stamp')).toHaveCount(0);
    }
    await expect(cal.getByTestId('history-cal-stamp')).toHaveCount(6);
  });

  test('#6 同じ日に開き直しても、どの日も同じ絵柄', async ({ page }) => {
    let history = await openHistoryOn7thDay(page);
    let cal = history.getByTestId('history-calendar');
    await expect(cal.getByTestId('history-cal-stamp')).toHaveCount(1); // 前提
    const decBefore = await calendarStamps(cal);
    await cal.getByTestId('history-cal-prev').click();
    await expect(cal.getByTestId('history-cal-stamp')).toHaveCount(6); // 前提
    const novBefore = await calendarStamps(cal);

    await page.getByTestId('history-close').click();
    await expect(page.getByTestId('history')).toBeHidden();
    await page.reload();
    await expect(page.getByTestId('entry-title')).toBeVisible();
    history = await openHistory(page);
    cal = history.getByTestId('history-calendar');

    await expect(cal.getByTestId('history-cal-stamp')).toHaveCount(1);
    expect(await calendarStamps(cal)).toEqual(decBefore);
    await cal.getByTestId('history-cal-prev').click();
    await expect(cal.getByTestId('history-cal-stamp')).toHaveCount(6);
    expect(await calendarStamps(cal)).toEqual(novBefore);
  });
});

test.describe('#7 振り返りのスタンプ帳', () => {
  test('#7 通算7日：芽・葉・花が集めた（名前と「◯日」）、ほかはまだ（名前と「あと◯日」）。見出しは「スタンプ 3 / 12」', async ({ page }) => {
    const history = await openHistoryOn7thDay(page);
    const book = history.getByTestId('history-stamps');

    await expect(book).toBeVisible();
    await expect(history.getByTestId('history-stamps-count')).toHaveText('スタンプ 3 / 12');
    const items = book.getByTestId('stamp-item');
    await expect(items).toHaveCount(12);
    expect(await items.evaluateAll((els) => els.map((el) => el.getAttribute('data-stamp')))).toEqual(STAMP_LIST.map(([id]) => id));

    for (const [id, name, at] of STAMP_LIST) {
      const item = book.locator(`[data-testid="stamp-item"][data-stamp="${id}"]`);
      await expect(item).toContainText(name);
      if (COLLECTED.includes(id)) {
        await expect(item).toHaveAttribute('data-collected', 'true');
        await expect(item).toContainText(`${at}日`);
        await expect(item).not.toContainText('あと');
      } else {
        await expect(item).toHaveAttribute('data-collected', 'false');
        await expect(item).toContainText(`あと${at - 7}日`);
      }
    }
    // 月（14日）は「あと7日」
    await expect(book.locator('[data-testid="stamp-item"][data-stamp="tsuki"]')).toContainText('あと7日');
  });
});

test.describe('#8 絵柄の色', () => {
  test('#8 カレンダーのスタンプの文字色（computed color）が、その絵柄の色と同じ', async ({ page }) => {
    const { STAMPS } = await import('../src/domain/stamps');
    const colorOf = (id: string | null): string => rgb((STAMPS.find((s) => s.id === id) as { color: string }).color);

    const history = await openHistoryOn7thDay(page);
    const cal = history.getByTestId('history-calendar');
    await cal.getByTestId('history-cal-prev').click();
    await expect(cal.getByTestId('history-cal-stamp')).toHaveCount(6); // 前提：11月の6日

    const stamps = cal.getByTestId('history-cal-stamp');
    for (let i = 0; i < 6; i++) {
      const stamp = stamps.nth(i);
      const id = await stamp.getAttribute('data-stamp');
      await expect(stamp).toHaveCSS('color', colorOf(id));
    }
  });
});

test.describe('#9 保存データは変えない', () => {
  test('#9 スタンプが届いて振り返りを見たあとも、保存データにスタンプの欄が増えていない', async ({ page }) => {
    const history = await openHistoryOn7thDay(page);
    await expect(history.getByTestId('history-stamps')).toBeVisible(); // 前提：スタンプ帳を描いた

    const data = await saved(page);
    expect(Object.keys(data).sort()).toEqual(['avoids', 'items', 'logs', 'prefs', 'themeLog', 'themes', 'version', 'visit']);
    expect(Object.keys(data.visit)).toEqual(['days']);
    expect(data.visit.days).toEqual([...SIX_DAYS, '2026-12-01']);
    expect(JSON.stringify(data)).not.toMatch(/stamp/i);
    const keys = await page.evaluate(() => Object.keys(localStorage));
    expect(keys.filter((k) => /stamp/i.test(k))).toEqual([]);
  });
});
