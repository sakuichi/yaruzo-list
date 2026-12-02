import { test, expect, type Page, type Locator } from '@playwright/test';

// 設計 37章「スワイプで完了したときに弾ける・キラキラする」案C（両方。またやるにも同じ演出。2026-12-02 ユーザー承認）の E2E。
// 承認済みテスト項目 1〜6、追加（完了シートからも同じ演出。2026-12-02 ユーザー承認）7〜9。
// 実装の約束（この形でテストを書く）：
// - 決まる距離のスワイプ（swipe(page,row,±100)）で指を離した瞬間に、document.body の直下に星の要素 span.fx-star ができる。
//   - 弾ける星：data-fx="burst" が10個（右＝.row-bg.once の svg、左＝.row-bg.repeat の svg のあたりから飛ぶ）。
//   - キラキラの星：data-fx="sparkle" が5個（要素は指を離した時点で作り、約0.2秒の遅れは animation の delay で付ける）。
//   - どの星も aria-hidden="true"、computed の pointer-events は none、position は fixed。
//   - 約0.7秒で光り終わり、要素は取り除かれる（テストでは2秒まで待って .fx-star が0個）。
// - 右スワイプ：行が抜けて縮んで消え、記録1件。保存は指を離してから約0.6秒（テストでは1.5秒まで待つ）。
// - 左スワイプ：抜け終わりで保存し、行は一覧に残って arrived。記録1件。
// - 決まる距離に届かないスワイプ（±20）：星は作られない。
// - 動きを減らす設定（reduce）：右・左とも星は1つも作られない。記録はすぐ1件。
// - 星が出ているあいだに別の行の名前を押すと、その行の完了シート（complete-sheet）が開く。
// - 星が出ている途中に pagehide を送っても、記録は1件だけ（すぐ保存・二重にならない）。
// - 完了シートの「完了」（complete-once）・「またやる」（complete-repeat）でも、行に completing が付くのと同時に
//   同じ星（burst 10・sparkle 5。弾ける星は行の .check のあたりから）ができ、2秒以内に取り除かれる。
//   保存のタイミング・記録1件・行が消える／残るは e2e/complete-motion.spec.ts と同じ。動きを減らす設定では作らない。
// 動きを減らす設定は、アプリが起動時に読むため、page.emulateMedia を読み込みより前に呼ぶ。
// スワイプの操作・保存データの入れ方は e2e/swipe-motion.spec.ts と同じやり方。

const STORAGE_KEY = 'yaruzo-list:data';

// 動きを減らす設定を使わないテストは、明示的に「減らさない」で始める
test.use({ reducedMotion: 'no-preference' });

type SeedItem = { id: string; title: string };

/** 星の要素が作られたときの様子 */
type StarRecord = { fx: string | null; parentIsBody: boolean; ariaHidden: string | null; pointerEvents: string; position: string };

const itemRow = (page: Page, title: string): Locator => page.getByTestId('item-row').filter({ hasText: title });
const ROW_A = (page: Page) => page.locator('[data-testid="item-row"][data-id="a"]');

/** やりたいことを入れて読み直す（e2e/swipe-motion.spec.ts と同じ形の保存データ） */
async function seedAndReload(page: Page, items: SeedItem[]): Promise<void> {
  await page.goto('./');
  await page.evaluate(
    ({ key, items }) => {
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
          prefs: { tutorialDone: true, checkHintDone: true, area: 'all', sizeFilter: 'all', sort: 'size', lastArea: 'private', lastSize: 'short', dockOpen: true },
        }),
      );
    },
    { key: STORAGE_KEY, items },
  );
  await page.reload();
}

/** 保存されている記録（logs）の件数 */
async function logCount(page: Page): Promise<number> {
  const raw = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
  return (JSON.parse(raw as string) as { logs: unknown[] }).logs.length;
}

/** 行の上でポインターを押したまま横へ dx px 動かして離す（e2e/swipe-motion.spec.ts と同じ） */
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

/** 行の名前を押して完了シートを開き、kind の方を押す（e2e/complete-motion.spec.ts と同じ） */
async function completeFromSheet(page: Page, title: string, kind: 'once' | 'repeat'): Promise<void> {
  await itemRow(page, title).getByText(title, { exact: true }).click();
  const sheet = page.getByTestId('complete-sheet');
  await expect(sheet).toBeVisible();
  await sheet.getByTestId(kind === 'once' ? 'complete-once' : 'complete-repeat').click();
}

/**
 * これ以降に作られた .fx-star の要素を、MutationObserver で見張って記録し始める。
 * 記録は作られた時点の data-fx・親が document.body か・aria-hidden・computed の pointer-events と position。
 * あわせて、行（item-row）に class arrived が付いたら __arrivedSeen に行の data-id を記録する。
 */
async function watchStars(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __stars: StarRecord[]; __arrivedSeen: string[] };
    w.__stars = [];
    w.__arrivedSeen = [];
    const noteStar = (el: Element) => {
      const cs = getComputedStyle(el);
      w.__stars.push({
        fx: el.getAttribute('data-fx'),
        parentIsBody: el.parentElement === document.body,
        ariaHidden: el.getAttribute('aria-hidden'),
        pointerEvents: cs.pointerEvents,
        position: cs.position,
      });
    };
    const noteArrived = (el: Element) => {
      if (el.matches('[data-testid="item-row"]') && el.classList.contains('arrived')) w.__arrivedSeen.push(el.getAttribute('data-id') ?? '');
    };
    new MutationObserver((records) => {
      for (const r of records) {
        if (r.type === 'attributes' && r.target instanceof Element) noteArrived(r.target);
        for (const n of Array.from(r.addedNodes)) {
          if (!(n instanceof Element)) continue;
          if (n.matches('.fx-star')) noteStar(n);
          n.querySelectorAll('.fx-star').forEach(noteStar);
          noteArrived(n);
          n.querySelectorAll('[data-testid="item-row"].arrived').forEach(noteArrived);
        }
      }
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  });
}

/** watchStars を始めてから作られた星の記録 */
async function starsSeen(page: Page): Promise<StarRecord[]> {
  return page.evaluate(() => (window as unknown as { __stars: StarRecord[] }).__stars);
}

/** watchStars を始めてから arrived が付いた行の data-id */
async function arrivedSeen(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __arrivedSeen: string[] }).__arrivedSeen);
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

/** 弾ける星10個・キラキラの星5個が作られるのを待つ */
async function expectStarsCreated(page: Page): Promise<void> {
  await expect.poll(() => starCounts(page), { timeout: 1000 }).toEqual({ burst: 10, sparkle: 5, total: 15 });
}

/** どの星も body の直下・aria-hidden="true"・pointer-events none・position fixed */
async function expectStarProps(page: Page): Promise<void> {
  const stars = await starsSeen(page);
  expect(stars).toHaveLength(15);
  for (const s of stars) {
    expect(s).toEqual({ fx: s.fx, parentIsBody: true, ariaHidden: 'true', pointerEvents: 'none', position: 'fixed' });
  }
}

/** 2秒以内に星が全部取り除かれる */
async function expectStarsGone(page: Page): Promise<void> {
  await expect(page.locator('.fx-star')).toHaveCount(0, { timeout: 2000 });
}

test.describe('#1 右スワイプ（完了）で星が弾けてキラキラし、全部消える', () => {
  test('#1 burst 10個と sparkle 5個が body 直下にでき、aria-hidden・pointer-events none・fixed。2秒以内に全部消え、記録1件・行が消える', async ({ page }) => {
    await seedAndReload(page, [
      { id: 'a', title: '本を読む' },
      { id: 'b', title: '散歩する' },
    ]);
    await watchStars(page);

    await swipe(page, ROW_A(page), 100);

    await expectStarsCreated(page);
    await expectStarProps(page);
    await expectStarsGone(page);

    await expect(ROW_A(page)).toHaveCount(0, { timeout: 1500 });
    await expect.poll(() => logCount(page), { timeout: 1500 }).toBe(1);
    await expect(itemRow(page, '散歩する')).toHaveCount(1);
  });
});

test.describe('#2 左スワイプ（またやる）で星が弾けてキラキラし、全部消える', () => {
  test('#2 burst 10個と sparkle 5個が body 直下にでき、aria-hidden・pointer-events none・fixed。2秒以内に全部消え、記録1件・行は残って arrived が付く', async ({ page }) => {
    await seedAndReload(page, [
      { id: 'a', title: '本を読む' },
      { id: 'b', title: '散歩する' },
    ]);
    await watchStars(page);

    await swipe(page, ROW_A(page), -100);

    await expectStarsCreated(page);
    await expectStarProps(page);
    await expectStarsGone(page);

    await expect.poll(() => logCount(page), { timeout: 1500 }).toBe(1);
    await expect(ROW_A(page)).toHaveCount(1);
    await expect(ROW_A(page)).toContainText('本を読む');
    await expect(page.getByTestId('item-row')).toHaveCount(2);
    expect(await arrivedSeen(page)).toContain('a');
  });
});

test.describe('#3 決まる距離に届かないスワイプでは星を作らない', () => {
  for (const dx of [20, -20]) {
    test(`#3 ${dx > 0 ? '右' : '左'}へ ${Math.abs(dx)}px だけスワイプしても .fx-star は1つも作られない`, async ({ page }) => {
      await seedAndReload(page, [
        { id: 'a', title: '本を読む' },
        { id: 'b', title: '散歩する' },
      ]);
      await watchStars(page);

      await swipe(page, ROW_A(page), dx);

      // 作られるなら作られている時間（約0.7秒）を過ぎるまで見てから確かめる
      await page.waitForTimeout(1000);
      expect(await starCounts(page)).toEqual({ burst: 0, sparkle: 0, total: 0 });
      await expect(page.locator('.fx-star')).toHaveCount(0);
    });
  }
});

test.describe('#4 動きを減らす設定（prefers-reduced-motion: reduce）では星を作らない', () => {
  for (const dx of [100, -100]) {
    test(`#4 ${dx > 0 ? '右' : '左'}スワイプで .fx-star は1つも作られず、すぐ（200ms以内）記録1件になる`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await seedAndReload(page, [
        { id: 'a', title: '本を読む' },
        { id: 'b', title: '散歩する' },
      ]);
      await watchStars(page);

      await swipe(page, ROW_A(page), dx);

      await expect.poll(() => logCount(page), { timeout: 200, intervals: [20] }).toBe(1);
      // 作られるなら作られている時間（約0.7秒）を過ぎるまで見てから確かめる
      await page.waitForTimeout(1000);
      expect(await starCounts(page)).toEqual({ burst: 0, sparkle: 0, total: 0 });
      expect(await logCount(page)).toBe(1);
    });
  }
});

test.describe('#5 星が出ているあいだも別の行を押せる', () => {
  test('#5 右スワイプの直後、星が画面にあるうちに2行目の名前を押すと、その行の完了シートが開く', async ({ page }) => {
    await seedAndReload(page, [
      { id: 'a', title: '本を読む' },
      { id: 'b', title: '散歩する' },
    ]);

    await swipe(page, ROW_A(page), 100);

    // 星が画面に出ている
    await expect.poll(() => page.locator('.fx-star').count(), { timeout: 1000, intervals: [20] }).toBeGreaterThan(0);
    // スワイプ直後0.4秒はタップを無視する（前からある誤タップ防止）ので、それを過ぎてから押す。星はまだ光っている
    // （2026-12-02 ユーザー承認：テストの押すタイミングだけを直す）
    await page.waitForTimeout(450);
    expect(await page.locator('.fx-star').count()).toBeGreaterThan(0);

    await itemRow(page, '散歩する').getByText('散歩する', { exact: true }).click({ timeout: 1000 });

    const sheet = page.getByTestId('complete-sheet');
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText('散歩する');
  });
});

test.describe('#6 星が出ている途中に画面を離れても、記録は1件だけ', () => {
  for (const dx of [100, -100]) {
    test(`#6 ${dx > 0 ? '右' : '左'}スワイプで星が出ている途中に pagehide を送ると、すぐ記録1件になり、0.9秒待っても1件のまま`, async ({ page }) => {
      await seedAndReload(page, [
        { id: 'a', title: '本を読む' },
        { id: 'b', title: '散歩する' },
      ]);

      await swipe(page, ROW_A(page), dx);
      // 星が出ていること・まだ保存していないことの確認と pagehide を、ページの中で続けて行う（e2e/swipe-motion.spec.ts #4 と同じ理由）
      const result = await page.evaluate((key) => {
        const n = () => (JSON.parse(localStorage.getItem(key) as string) as { logs: unknown[] }).logs.length;
        const starsBefore = document.querySelectorAll('.fx-star').length;
        const before = n();
        window.dispatchEvent(new Event('pagehide'));
        return { starsShown: starsBefore > 0, before, after: n() };
      }, STORAGE_KEY);
      expect(result).toEqual({ starsShown: true, before: 0, after: 1 });

      await page.waitForTimeout(900);
      expect(await logCount(page)).toBe(1); // 動きの終わりで二重に保存しない
    });
  }
});

test.describe('#7 完了シートの「完了」でも星が弾けてキラキラし、全部消える', () => {
  test('#7 complete-once を押すと burst 10個と sparkle 5個ができ、2秒以内に全部消え、記録1件・行が消える', async ({ page }) => {
    await seedAndReload(page, [
      { id: 'a', title: '本を読む' },
      { id: 'b', title: '散歩する' },
    ]);
    await watchStars(page);

    await completeFromSheet(page, '本を読む', 'once');

    await expectStarsCreated(page);
    await expectStarsGone(page);

    await expect(ROW_A(page)).toHaveCount(0, { timeout: 1500 });
    await expect.poll(() => logCount(page), { timeout: 1500 }).toBe(1);
    await expect(itemRow(page, '散歩する')).toHaveCount(1);
  });
});

test.describe('#8 完了シートの「またやる」でも星が弾けてキラキラし、全部消える', () => {
  test('#8 complete-repeat を押すと burst 10個と sparkle 5個ができ、2秒以内に全部消え、記録1件・行は残る', async ({ page }) => {
    await seedAndReload(page, [
      { id: 'a', title: '本を読む' },
      { id: 'b', title: '散歩する' },
    ]);
    await watchStars(page);

    await completeFromSheet(page, '本を読む', 'repeat');

    await expectStarsCreated(page);
    await expectStarsGone(page);

    await expect.poll(() => logCount(page), { timeout: 1500 }).toBe(1);
    await expect(ROW_A(page)).toHaveCount(1);
    await expect(ROW_A(page)).toContainText('本を読む');
    await expect(page.getByTestId('item-row')).toHaveCount(2);
  });
});

test.describe('#9 動きを減らす設定では、完了シートからでも星を作らない', () => {
  for (const kind of ['once', 'repeat'] as const) {
    test(`#9 完了シートの${kind === 'once' ? '「完了」' : '「またやる」'}を押しても .fx-star は1つも作られず、記録1件になる`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await seedAndReload(page, [
        { id: 'a', title: '本を読む' },
        { id: 'b', title: '散歩する' },
      ]);
      await watchStars(page);

      await completeFromSheet(page, '本を読む', kind);

      await expect.poll(() => logCount(page), { timeout: 1500 }).toBe(1);
      // 作られるなら作られている時間（約0.7秒）を過ぎるまで見てから確かめる
      await page.waitForTimeout(1000);
      expect(await starCounts(page)).toEqual({ burst: 0, sparkle: 0, total: 0 });
      expect(await logCount(page)).toBe(1);
    });
  }
});
