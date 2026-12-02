import { test, expect, type Page, type Locator } from '@playwright/test';

// 設計 33章「スワイプしたときの動き」案1（抜けていく。2026-12-02 ユーザー承認）の E2E。承認済みテスト項目 1〜6。
// 実装の約束（この形でテストを書く）：
// - 決まる距離は今までどおり（swipe(page,row,±100) で決まる。±20 では決まらない）。
// - 決まる距離で指を離すと、行（item-row）に class swipe-out が付き、行は指の向きへ画面の外まで抜ける（約0.18秒。inline の transform で translateX）。
//   - 右（完了・単発）：.row-bg.once に class pop。抜け終わったら .row-wrap が縮み（約0.24秒）、縮み終わってから保存する。
//     指を離した直後は記録0件。約0.5秒のうち（テストでは1.5秒まで待つ）に行が消えて記録1件、トースト「「◯◯」完了。やりましたね！」。
//   - 左（またやる）：.row-bg.repeat に class spin。抜け終わったら保存し（直後は記録0件）、行は一覧に残って新しい位置で class arrived（約0.6秒で外れる）。
// - 決まる距離に届かないスワイプ：swipe-out は付かず、行は元の位置へ戻り（inline transform が空）、記録は0件のまま。
// - 抜けている途中に pagehide → すぐ保存して記録1件。二重に保存しない。visibilitychange で描き直させても記録は1件だけ。
// - 動きを減らす設定（reduce）：swipe-out・pop・spin（・arrived）は付かず、すぐ（200ms以内）記録1件。
// - 長押し・元に戻すは今までどおり。
// 動きを減らす設定は、アプリが起動時に読むため、page.emulateMedia を読み込みより前に呼ぶ。
// スワイプの操作は e2e/complete-motion.spec.ts と同じやり方（page.mouse で押したまま横へ動かして離す）。

const STORAGE_KEY = 'yaruzo-list:data';

// 動きを減らす設定を使わないテストは、明示的に「減らさない」で始める
test.use({ reducedMotion: 'no-preference' });

type SeedItem = { id: string; title: string };

const itemRow = (page: Page, title: string): Locator => page.getByTestId('item-row').filter({ hasText: title });

/** やりたいことを入れて読み直す（e2e/complete-motion.spec.ts と同じ形の保存データ） */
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

/** 行の上でポインターを押したまま横へ dx px 動かして離す（e2e/complete-motion.spec.ts と同じ） */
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

/**
 * これ以降に、画面のどこかで class swipe-out / pop / spin / arrived が付いたかを記録し始める
 * （e2e/complete-motion.spec.ts の watchMotionClasses を広げたもの）。
 * 記録は「class名@場所」。場所は item-row（行）・once（.row-bg.once）・repeat（.row-bg.repeat）・other。
 * あわせて、id の行の inline transform に入った translateX の値（px）を記録する（抜ける距離を見るため）。
 */
async function watchMotionClasses(page: Page, id: string): Promise<void> {
  await page.evaluate((id) => {
    const w = window as unknown as {
      __motionSeen: string[];
      __slideTx: number[];
      __rowBase: { left: number; right: number; width: number };
    };
    w.__motionSeen = [];
    w.__slideTx = [];
    const base = document.querySelector<HTMLElement>(`[data-testid="item-row"][data-id="${id}"]`)!.getBoundingClientRect();
    w.__rowBase = { left: base.left, right: base.right, width: base.width };
    const place = (el: Element): string =>
      el.matches('[data-testid="item-row"]') ? 'item-row' : el.matches('.row-bg.once') ? 'once' : el.matches('.row-bg.repeat') ? 'repeat' : 'other';
    const note = (el: Element) => {
      for (const c of ['swipe-out', 'pop', 'spin', 'arrived']) if (el.classList.contains(c)) w.__motionSeen.push(`${c}@${place(el)}`);
    };
    /** inline transform の translateX / translate / translate3d の横の値を px で取り出す（% は行の幅で換算） */
    const noteTx = (el: HTMLElement) => {
      const m = /translate(?:X|3d)?\(\s*(-?[\d.]+)(px|%)?/.exec(el.style.transform);
      if (!m) return;
      const v = parseFloat(m[1]);
      w.__slideTx.push(m[2] === '%' ? (v / 100) * el.offsetWidth : v);
    };
    const isTarget = (el: Element): el is HTMLElement => el instanceof HTMLElement && el.matches(`[data-testid="item-row"][data-id="${id}"]`);
    new MutationObserver((records) => {
      for (const r of records) {
        if (r.type === 'attributes' && r.target instanceof Element) {
          if (r.attributeName === 'class') note(r.target);
          if (r.attributeName === 'style' && isTarget(r.target)) noteTx(r.target);
        }
        for (const n of Array.from(r.addedNodes)) {
          if (!(n instanceof Element)) continue;
          note(n);
          n.querySelectorAll('.swipe-out, .pop, .spin, .arrived').forEach(note);
        }
      }
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style'] });
  }, id);
}

/** watchMotionClasses を始めてから付いた class の一覧（「class名@場所」） */
async function motionSeen(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __motionSeen: string[] }).__motionSeen);
}

/** 抜ける動きの記録：行の元の位置・画面の幅・inline transform に入った translateX の値（px） */
async function slideRecord(page: Page): Promise<{ left: number; right: number; viewport: number; txs: number[] }> {
  return page.evaluate(() => {
    const w = window as unknown as { __slideTx: number[]; __rowBase: { left: number; right: number } };
    return { left: w.__rowBase.left, right: w.__rowBase.right, viewport: window.innerWidth, txs: w.__slideTx };
  });
}

const ROW_A = (page: Page) => page.locator('[data-testid="item-row"][data-id="a"]');

test.describe('#1 右スワイプ（完了）：行が右へ抜けて、チェックが弾み、縮んでから保存', () => {
  test('#1 行に swipe-out が付いて画面の右の外まで抜け、.row-bg.once に pop が付く。直後は記録0件、そのあと行が消えて記録1件・トーストが出る', async ({ page }) => {
    await seedAndReload(page, [
      { id: 'a', title: '本を読む' },
      { id: 'b', title: '散歩する' },
    ]);
    await watchMotionClasses(page, 'a');

    await swipe(page, ROW_A(page), 100);

    // 指を離した直後：まだ保存されていない
    expect(await logCount(page)).toBe(0);

    // 約0.5秒のうちに（余裕を見て1.5秒まで）行が消え、記録が1件になる
    await expect(ROW_A(page)).toHaveCount(0, { timeout: 1500 });
    await expect.poll(() => logCount(page), { timeout: 1500 }).toBe(1);

    const toast = page.getByTestId('toast');
    await expect(toast).toBeVisible();
    await expect(toast).toContainText('「本を読む」完了。やりましたね！');

    const seen = await motionSeen(page);
    expect(seen).toContain('swipe-out@item-row');
    expect(seen).toContain('pop@once');

    // 行の左端が画面の右端より外まで動いた（inline の transform の translateX で）
    const slide = await slideRecord(page);
    expect(slide.txs.length).toBeGreaterThan(0);
    expect(slide.left + Math.max(...slide.txs)).toBeGreaterThanOrEqual(slide.viewport);

    await expect(itemRow(page, '散歩する')).toHaveCount(1);
  });
});

test.describe('#2 左スワイプ（またやる）：行が左へ抜けて、矢印が回り、新しい位置でにじむ', () => {
  test('#2 行に swipe-out が付いて画面の左の外まで抜け、.row-bg.repeat に spin が付く。直後は記録0件、そのあと記録1件で行は残り、arrived が付いて外れる', async ({ page }) => {
    await seedAndReload(page, [
      { id: 'a', title: '本を読む' },
      { id: 'b', title: '散歩する' },
    ]);
    await watchMotionClasses(page, 'a');

    await swipe(page, ROW_A(page), -100);

    // 指を離した直後：まだ保存されていない
    expect(await logCount(page)).toBe(0);

    await expect.poll(() => logCount(page), { timeout: 1500 }).toBe(1);
    await expect(ROW_A(page)).toHaveCount(1);
    await expect(ROW_A(page)).toContainText('本を読む');
    await expect(page.getByTestId('item-row')).toHaveCount(2);

    // 新しい位置で arrived が付き、約0.6秒で外れる（余裕を見て3秒まで待つ）
    await expect.poll(() => motionSeen(page), { timeout: 1500 }).toContain('arrived@item-row');
    await expect(ROW_A(page)).not.toHaveClass(/(^|\s)arrived(\s|$)/, { timeout: 3000 });

    const seen = await motionSeen(page);
    expect(seen).toContain('swipe-out@item-row');
    expect(seen).toContain('spin@repeat');

    // 行の右端が画面の左端より外まで動いた（inline の transform の translateX で）
    const slide = await slideRecord(page);
    expect(slide.txs.length).toBeGreaterThan(0);
    expect(slide.right + Math.min(...slide.txs)).toBeLessThanOrEqual(0);

    // 動きが終わったあとも1件のまま
    expect(await logCount(page)).toBe(1);
  });
});

test.describe('#3 決まる距離に届かないスワイプは元に戻る', () => {
  for (const dx of [20, -20]) {
    test(`#3 ${dx > 0 ? '右' : '左'}へ ${Math.abs(dx)}px だけスワイプすると swipe-out は付かず、行は元の位置へ戻り（inline transform が空）、記録は0件のまま`, async ({ page }) => {
      await seedAndReload(page, [
        { id: 'a', title: '本を読む' },
        { id: 'b', title: '散歩する' },
      ]);
      await watchMotionClasses(page, 'a');

      await swipe(page, ROW_A(page), dx);

      await expect.poll(() => ROW_A(page).evaluate((el) => (el as HTMLElement).style.transform)).toBe('');
      // 決まっていれば保存される時間（約0.5秒）を過ぎるまで見てから確かめる
      await page.waitForTimeout(800);
      expect(await logCount(page)).toBe(0);
      await expect(ROW_A(page)).toHaveCount(1);
      expect(await ROW_A(page).evaluate((el) => (el as HTMLElement).style.transform)).toBe('');
      expect(await motionSeen(page)).not.toContain('swipe-out@item-row');
    });
  }
});

test.describe('#4 抜けている途中に画面を離れても、記録は1件だけ', () => {
  for (const dx of [100, -100]) {
    test(`#4 ${dx > 0 ? '右' : '左'}スワイプで抜けている途中に pagehide を送ると、すぐ記録1件になり、0.9秒待っても1件のまま`, async ({ page }) => {
      await seedAndReload(page, [
        { id: 'a', title: '本を読む' },
        { id: 'b', title: '散歩する' },
      ]);

      await swipe(page, ROW_A(page), dx);
      // 抜けている途中（まだ保存していない）ことの確認と pagehide を、ページの中で続けて行う
      // （2回に分けると、またやるの保存（約0.18秒）より遅れて、遅い端末でたまに落ちるため。2026-12-02 ユーザー承認）
      const counts = await page.evaluate((key) => {
        const n = () => (JSON.parse(localStorage.getItem(key) as string) as { logs: unknown[] }).logs.length;
        const before = n();
        window.dispatchEvent(new Event('pagehide'));
        return { before, after: n() };
      }, STORAGE_KEY);
      // 送る前は0件、送った直後に（動きの終わりを待たずに）1件
      expect(counts).toEqual({ before: 0, after: 1 });

      await page.waitForTimeout(900);
      expect(await logCount(page)).toBe(1); // 動きの終わりで二重に保存しない
    });
  }

  test('#4 右スワイプで抜けている途中に visibilitychange で一覧を描き直させても、記録は最後に1件だけ', async ({ page }) => {
    await seedAndReload(page, [
      { id: 'a', title: '本を読む' },
      { id: 'b', title: '散歩する' },
    ]);

    await swipe(page, ROW_A(page), 100);
    expect(await logCount(page)).toBe(0);

    // 画面に戻ったときと同じく描き直させる（行が作り直される）
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

    await expect.poll(() => logCount(page), { timeout: 3000 }).toBe(1);
    await page.waitForTimeout(900);
    expect(await logCount(page)).toBe(1);
  });
});

test.describe('#5 動きを減らす設定（prefers-reduced-motion: reduce）', () => {
  test('#5 右スワイプで swipe-out も pop も spin も付かず、すぐ（200ms以内）記録1件になって行が消える', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await seedAndReload(page, [
      { id: 'a', title: '本を読む' },
      { id: 'b', title: '散歩する' },
    ]);
    await watchMotionClasses(page, 'a');

    await swipe(page, ROW_A(page), 100);

    await expect.poll(() => logCount(page), { timeout: 200, intervals: [20] }).toBe(1);
    await expect(ROW_A(page)).toHaveCount(0);
    // 付くなら付いている時間を過ぎるまで見てから確かめる
    await page.waitForTimeout(800);
    const classes = (await motionSeen(page)).map((s) => s.split('@')[0]);
    expect(classes).not.toContain('swipe-out');
    expect(classes).not.toContain('pop');
    expect(classes).not.toContain('spin');
    expect(await logCount(page)).toBe(1);
  });

  test('#5 左スワイプで swipe-out も spin も pop も arrived も付かず、すぐ（200ms以内）記録1件になって行は残る', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await seedAndReload(page, [
      { id: 'a', title: '本を読む' },
      { id: 'b', title: '散歩する' },
    ]);
    await watchMotionClasses(page, 'a');

    await swipe(page, ROW_A(page), -100);

    await expect.poll(() => logCount(page), { timeout: 200, intervals: [20] }).toBe(1);
    // arrived が付くなら付いている時間（約0.6秒）を過ぎるまで見てから確かめる
    await page.waitForTimeout(800);
    const classes = (await motionSeen(page)).map((s) => s.split('@')[0]);
    expect(classes).not.toContain('swipe-out');
    expect(classes).not.toContain('spin');
    expect(classes).not.toContain('pop');
    expect(classes).not.toContain('arrived');
    await expect(ROW_A(page)).toHaveCount(1);
    await expect(page.getByTestId('item-row')).toHaveCount(2);
    expect(await logCount(page)).toBe(1);
  });
});

test.describe('#6 右スワイプのあとの元に戻す', () => {
  test('#6 右スワイプで完了して行が消えたあと、トーストの「元に戻す」で行が一覧に戻り、記録が0件になる', async ({ page }) => {
    await seedAndReload(page, [
      { id: 'a', title: '本を読む' },
      { id: 'b', title: '散歩する' },
    ]);

    await swipe(page, ROW_A(page), 100);
    await expect(ROW_A(page)).toHaveCount(0, { timeout: 1500 });
    await expect.poll(() => logCount(page), { timeout: 1500 }).toBe(1);

    await page.getByTestId('toast').getByTestId('toast-undo').click();

    await expect(ROW_A(page)).toHaveCount(1);
    await expect(ROW_A(page)).toContainText('本を読む');
    await expect(page.getByTestId('item-row')).toHaveCount(2);
    await expect.poll(() => logCount(page)).toBe(0);
  });
});
