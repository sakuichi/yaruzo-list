import { test, expect, type Page, type Locator } from '@playwright/test';

// 設計 41章「やらないことに印を付けたときの動き」案B（ぽん＋キラキラ。2026-12-03 ユーザー選択）の E2E。
// 承認済みテスト項目 1〜5（6 は手動確認なので書かない）。
// 実装の約束（この形でテストを書く）：
// - やらないことのタブ（prefs.area='avoid'）で、行 [data-testid="avoid-row"] の四角 [data-testid="avoid-check"] を押して
//   印を付けた（aria-pressed が false→true）とき：
//   - 保存（toggleAvoidDay）は押した直後に行う（動きを待たない）。描き直した同じ行（data-id で探す）に動きを付ける。
//   - 行にクラス avoided が付き、約0.6秒後に外れる（四角の弾み・✓・数字の跳ねは CSS）。
//   - 37章と同じ星（celebrate）を四角から出す：body 直下に span.fx-star（burst 10・sparkle 5、aria-hidden="true"、
//     pointer-events none）ができ、約1秒で全部消える。
// - 印を外した（true→false）ときは、avoided も星も出ない。
// - 動きを減らす設定（reduce）では、印は付くが avoided も星も出ない。
// 時刻は page.clock で日本時間に固定する（e2e/avoids.spec.ts と同じ）。2026-11-30 は月曜、2026-12-01 は火曜。
// 動きを減らす設定は、アプリが起動時に読むため、page.emulateMedia を読み込みより前に呼ぶ（e2e/swipe-sparkle.spec.ts と同じ）。

test.use({ timezoneId: 'Asia/Tokyo', reducedMotion: 'no-preference' });

const STORAGE_KEY = 'yaruzo-list:data';
const MONDAY = new Date('2026-11-30T10:00:00+09:00');
const TUESDAY = new Date('2026-12-01T10:00:00+09:00');

type SavedAvoid = { id: string; title: string; createdAt: string; graduatedAt?: string; days: string[] };

/** 星の要素が作られたときの様子 */
type StarRecord = { fx: string | null; parentIsBody: boolean; ariaHidden: string | null; pointerEvents: string };

const NIDONE: SavedAvoid = { id: 'v1', title: '二度寝', createdAt: '2026-11-01T01:00:00.000Z', days: [] };
const KANSHOKU: SavedAvoid = { id: 'v2', title: '間食', createdAt: '2026-11-02T01:00:00.000Z', days: [] };

const AVOID_ROW = (page: Page, id: string): Locator => page.locator(`[data-testid="avoid-row"][data-id="${id}"]`);
const CHECK = (page: Page, id: string): Locator => AVOID_ROW(page, id).getByTestId('avoid-check');
const WEEK = (page: Page, id: string): Locator => AVOID_ROW(page, id).getByTestId('avoid-week');

/**
 * やらないことを入れて、やらないことのタブで読み直す（e2e/avoids.spec.ts と同じ形の保存データ）。
 * 今日を「開いた日」に入れておき、あいさつの帯を出さない（帯が後から出ると一覧がずれ、押す位置が帯にかかるため。
 * 2026-12-03 GitHub Actions の記録で確認。ユーザー承認済みの変更）
 */
async function seedAndReload(page: Page, now: Date, avoids: SavedAvoid[]): Promise<void> {
  await page.clock.setFixedTime(now);
  await page.goto('./');
  const today = new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10); // 日本時間の日付（どれも朝4時より後）
  await page.evaluate(
    ({ key, avoids, today }) => {
      localStorage.setItem(
        key,
        JSON.stringify({
          version: 1,
          items: [],
          logs: [],
          avoids,
          visit: { days: [today] },
          prefs: { tutorialDone: true, checkHintDone: true, area: 'avoid', sizeFilter: 'all', sort: 'size', lastArea: 'private', lastSize: 'short', dockOpen: true },
        }),
      );
    },
    { key: STORAGE_KEY, avoids, today },
  );
  await page.reload();
}

/** 保存されている、あるやらないことの印の日 */
async function savedDays(page: Page, id: string): Promise<string[] | undefined> {
  const raw = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
  return (JSON.parse(raw as string) as { avoids: SavedAvoid[] }).avoids.find((a) => a.id === id)?.days;
}

/**
 * これ以降に作られた .fx-star の要素と、class avoided が付いた avoid-row の data-id を、MutationObserver で見張って記録し始める。
 * 行は描き直しで作り直されるので、作られた行・class が変わった行のどちらも見る。
 */
async function watchMotion(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __stars: StarRecord[]; __avoidedSeen: string[] };
    w.__stars = [];
    w.__avoidedSeen = [];
    const noteStar = (el: Element) => {
      w.__stars.push({
        fx: el.getAttribute('data-fx'),
        parentIsBody: el.parentElement === document.body,
        ariaHidden: el.getAttribute('aria-hidden'),
        pointerEvents: getComputedStyle(el).pointerEvents,
      });
    };
    const noteAvoided = (el: Element) => {
      if (el.matches('[data-testid="avoid-row"]') && el.classList.contains('avoided')) w.__avoidedSeen.push(el.getAttribute('data-id') ?? '');
    };
    new MutationObserver((records) => {
      for (const r of records) {
        if (r.type === 'attributes' && r.target instanceof Element) noteAvoided(r.target);
        for (const n of Array.from(r.addedNodes)) {
          if (!(n instanceof Element)) continue;
          if (n.matches('.fx-star')) noteStar(n);
          n.querySelectorAll('.fx-star').forEach(noteStar);
          noteAvoided(n);
          n.querySelectorAll('[data-testid="avoid-row"].avoided').forEach(noteAvoided);
        }
      }
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  });
}

/** watchMotion を始めてから作られた星の記録 */
async function starsSeen(page: Page): Promise<StarRecord[]> {
  return page.evaluate(() => (window as unknown as { __stars: StarRecord[] }).__stars);
}

/** watchMotion を始めてから avoided が付いた行の data-id */
async function avoidedSeen(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __avoidedSeen: string[] }).__avoidedSeen);
}

/** 作られた星の数を種類ごとに数える */
async function starCounts(page: Page): Promise<{ burst: number; sparkle: number; total: number }> {
  const stars = await starsSeen(page);
  return {
    burst: stars.filter((s) => s.fx === 'burst').length,
    sparkle: stars.filter((s) => s.fx === 'sparkle').length,
    total: stars.length,
  };
}

/**
 * ページの中で四角を押し、押した直後（同じ処理の続き。動きを待つ時間はない）に保存データの印の日を読む。
 * 押す前の aria-pressed もあわせて返す。
 */
async function clickCheckAndReadSaved(page: Page, id: string): Promise<{ pressedBefore: string | null; daysRightAfter: string[] | undefined }> {
  return page.evaluate(
    ({ key, id }) => {
      const btn = document.querySelector<HTMLElement>(`[data-testid="avoid-row"][data-id="${id}"] [data-testid="avoid-check"]`);
      if (!btn) throw new Error('四角が見つからない');
      const pressedBefore = btn.getAttribute('aria-pressed');
      btn.click();
      const data = JSON.parse(localStorage.getItem(key) as string) as { avoids: { id: string; days: string[] }[] };
      return { pressedBefore, daysRightAfter: data.avoids.find((a) => a.id === id)?.days };
    },
    { key: STORAGE_KEY, id },
  );
}

test.describe('#1 印を付けると行が弾み、「今週 N日」が1増え、保存は押した直後に済んでいる', () => {
  test('#1 四角を押すと、押した直後に保存データにその日の印があり、その行に avoided が付き、「今週 1日」が「今週 2日」になる', async ({ page }) => {
    // 火曜。月曜にはもう印がある（今週 1日）
    await seedAndReload(page, TUESDAY, [{ ...NIDONE, days: ['2026-11-30'] }, KANSHOKU]);
    await expect(CHECK(page, 'v1')).toHaveAttribute('aria-pressed', 'false');
    await expect(WEEK(page, 'v1')).toHaveText('今週 1日');
    await watchMotion(page);

    const result = await clickCheckAndReadSaved(page, 'v1');

    expect(result).toEqual({ pressedBefore: 'false', daysRightAfter: ['2026-11-30', '2026-12-01'] });
    await expect(CHECK(page, 'v1')).toHaveAttribute('aria-pressed', 'true');
    await expect(WEEK(page, 'v1')).toHaveText('今週 2日');
    // その行（v1）にだけ avoided が付く
    await expect.poll(() => avoidedSeen(page), { timeout: 1000 }).toContain('v1');
    expect(await avoidedSeen(page)).not.toContain('v2');
    // 動きが終わっても保存はそのまま
    await page.waitForTimeout(1000);
    expect(await savedDays(page, 'v1')).toEqual(['2026-11-30', '2026-12-01']);
  });
});

test.describe('#2 印を付けると星が出て、1.5秒以内に全部消える', () => {
  test('#2 四角を押すと burst 10個と sparkle 5個が body 直下にでき、どれも aria-hidden="true"・pointer-events none。1.5秒以内に全部消える', async ({ page }) => {
    await seedAndReload(page, MONDAY, [NIDONE, KANSHOKU]);
    await watchMotion(page);

    await CHECK(page, 'v1').click();

    await expect.poll(() => starCounts(page), { timeout: 1000 }).toEqual({ burst: 10, sparkle: 5, total: 15 });
    const stars = await starsSeen(page);
    expect(stars).toHaveLength(15);
    for (const s of stars) {
      expect(s).toEqual({ fx: s.fx, parentIsBody: true, ariaHidden: 'true', pointerEvents: 'none' });
    }
    await expect(page.locator('.fx-star')).toHaveCount(0, { timeout: 1500 });
    await expect(CHECK(page, 'v1')).toHaveAttribute('aria-pressed', 'true');
  });
});

test.describe('#3 印を外したときは動きも星も出ない', () => {
  test('#3 今日の印がある行の四角を押して外すと、avoided も .fx-star も1つも出ない', async ({ page }) => {
    // 火曜。月曜と今日（火曜）に印がある（今週 2日）
    await seedAndReload(page, TUESDAY, [{ ...NIDONE, days: ['2026-11-30', '2026-12-01'] }, KANSHOKU]);
    await expect(CHECK(page, 'v1')).toHaveAttribute('aria-pressed', 'true');
    await expect(WEEK(page, 'v1')).toHaveText('今週 2日');
    await watchMotion(page);

    await CHECK(page, 'v1').click();

    await expect(CHECK(page, 'v1')).toHaveAttribute('aria-pressed', 'false');
    await expect(WEEK(page, 'v1')).toHaveText('今週 1日');
    expect(await savedDays(page, 'v1')).toEqual(['2026-11-30']);
    // 出るなら出ている時間（avoided 約0.6秒・星 約1秒）を過ぎるまで見てから確かめる
    await page.waitForTimeout(1000);
    expect(await avoidedSeen(page)).toEqual([]);
    expect(await starCounts(page)).toEqual({ burst: 0, sparkle: 0, total: 0 });
    await expect(page.locator('.fx-star')).toHaveCount(0);
  });
});

test.describe('#4 動きを減らす設定（prefers-reduced-motion: reduce）では、印は付くが動きも星も出ない', () => {
  test('#4 四角を押すと aria-pressed=true になり押した直後に保存されるが、avoided も .fx-star も1つも出ない', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await seedAndReload(page, MONDAY, [NIDONE, KANSHOKU]);
    await watchMotion(page);

    const result = await clickCheckAndReadSaved(page, 'v1');

    expect(result).toEqual({ pressedBefore: 'false', daysRightAfter: ['2026-11-30'] });
    await expect(CHECK(page, 'v1')).toHaveAttribute('aria-pressed', 'true');
    await expect(WEEK(page, 'v1')).toHaveText('今週 1日');
    // 出るなら出ている時間（avoided 約0.6秒・星 約1秒）を過ぎるまで見てから確かめる
    await page.waitForTimeout(1000);
    expect(await avoidedSeen(page)).toEqual([]);
    expect(await starCounts(page)).toEqual({ burst: 0, sparkle: 0, total: 0 });
    await expect(page.locator('.fx-star')).toHaveCount(0);
    expect(await savedDays(page, 'v1')).toEqual(['2026-11-30']);
  });
});

test.describe('#5 素早く 付ける→外す→付ける と押しても、最後の状態が保存され、星が残らない', () => {
  test('#5 四角を間を空けずに3回押すと、印あり（aria-pressed=true・保存も今日の印あり）で、1.5秒後に .fx-star が0個', async ({ page }) => {
    await seedAndReload(page, MONDAY, [NIDONE, KANSHOKU]);
    await expect(CHECK(page, 'v1')).toHaveAttribute('aria-pressed', 'false');
    const box = await CHECK(page, 'v1').boundingBox();
    if (!box) throw new Error('四角の位置が取れない');
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;

    // 動いている途中でも待たずに押す（locator.click は動きが止まるのを待つので、位置を決めて続けて押す）
    await page.mouse.click(x, y);
    await page.mouse.click(x, y);
    await page.mouse.click(x, y);

    await expect(CHECK(page, 'v1')).toHaveAttribute('aria-pressed', 'true');
    await expect(WEEK(page, 'v1')).toHaveText('今週 1日');
    expect(await savedDays(page, 'v1')).toEqual(['2026-11-30']);

    await page.waitForTimeout(1500);
    expect(await page.locator('.fx-star').count()).toBe(0);
    expect(await savedDays(page, 'v1')).toEqual(['2026-11-30']);
    await expect(CHECK(page, 'v1')).toHaveAttribute('aria-pressed', 'true');
  });
});
