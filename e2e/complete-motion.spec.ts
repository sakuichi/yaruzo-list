import { test, expect, type Page, type Locator } from '@playwright/test';

// 設計 32章「アニメーションの強化（案A ていねい）」の E2E。承認済みテスト項目 1〜6。
// 実装の約束（この形でテストを書く）：
// - 完了シートの「完了（単発）」：行（item-row）に class completing が付き、約0.55秒で .row-wrap が縮み終わったときに保存する。
//   動いているあいだ行は押せない（pointer-events: none）。保存後にトースト「「◯◯」完了。やりましたね！」。
// - 「またやる」：completing のあと約0.32秒で保存し、新しい位置の行に class arrived が約0.6秒付く。
// - スワイプ：右＝完了（横へ抜けたあと縮んでから保存）、左＝またやる（すぐ保存）。
// - 動きを減らす設定（prefers-reduced-motion: reduce）：completing も arrived も付けず、すぐ保存する。
// - トースト：出るときに animation「toast-in」。動きを減らす設定では付けない。
// 動きを減らす設定は、アプリが起動時に読むため、page.emulateMedia を読み込みより前に呼ぶ。
// スワイプの操作は e2e/stage1-1.spec.ts と同じやり方（page.mouse で押したまま横へ動かして離す）。

const STORAGE_KEY = 'yaruzo-list:data';

// 動きを減らす設定を使わないテストは、明示的に「減らさない」で始める
test.use({ reducedMotion: 'no-preference' });

type SeedItem = { id: string; title: string };

const itemRow = (page: Page, title: string): Locator => page.getByTestId('item-row').filter({ hasText: title });

/** やりたいことを入れて読み直す（e2e/longpress.spec.ts と同じ形の保存データ） */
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

/** 行の名前を押して完了シートを開き、kind の方を押す */
async function completeFromSheet(page: Page, title: string, kind: 'once' | 'repeat'): Promise<void> {
  await itemRow(page, title).getByText(title, { exact: true }).click();
  const sheet = page.getByTestId('complete-sheet');
  await expect(sheet).toBeVisible();
  await sheet.getByTestId(kind === 'once' ? 'complete-once' : 'complete-repeat').click();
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

/** これ以降に、画面のどこかで class completing / arrived が付いたかを記録し始める */
async function watchMotionClasses(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __motionSeen: string[] };
    w.__motionSeen = [];
    const note = (el: Element) => {
      for (const c of ['completing', 'arrived']) if (el.classList.contains(c)) w.__motionSeen.push(c);
    };
    new MutationObserver((records) => {
      for (const r of records) {
        if (r.type === 'attributes' && r.target instanceof Element) note(r.target);
        for (const n of Array.from(r.addedNodes)) {
          if (!(n instanceof Element)) continue;
          note(n);
          n.querySelectorAll('.completing, .arrived').forEach(note);
        }
      }
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  });
}

/** watchMotionClasses を始めてから付いた class の一覧 */
async function motionSeen(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __motionSeen: string[] }).__motionSeen);
}

test.describe('#1 完了シートで単発完了（動きのあとに保存）', () => {
  test('#1 完了を押すと行に completing が付いて一覧に残り、約0.55秒のうちに行が消えて記録が1件になり、トーストが出る。動いているあいだに行を押しても完了シートは開かない', async ({ page }) => {
    await seedAndReload(page, [{ id: 'a', title: '本を読む' }]);
    const row = itemRow(page, '本を読む');
    const box = await row.boundingBox();
    if (!box) throw new Error('行の位置が取れない');

    await completeFromSheet(page, '本を読む', 'once');

    // 直後：行に completing が付き、行はまだ一覧にあり、押せない
    const during = await page.waitForFunction(
      () => {
        const el = document.querySelector<HTMLElement>('[data-testid="item-row"][data-id="a"]');
        if (!el || !el.classList.contains('completing')) return null;
        return { present: el.isConnected, pointerEvents: getComputedStyle(el).pointerEvents };
      },
      undefined,
      { polling: 'raf', timeout: 2000 },
    );
    expect(await during.jsonValue()).toEqual({ present: true, pointerEvents: 'none' });

    // 動いているあいだに、行のあった場所をもう一度押す
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.getByTestId('complete-sheet')).toHaveCount(0);

    // 約0.55秒のうちに（余裕を見て1.5秒まで）行が消え、記録が1件になる
    await expect(row).toHaveCount(0, { timeout: 1500 });
    await expect.poll(() => logCount(page), { timeout: 1500 }).toBe(1);

    const toast = page.getByTestId('toast');
    await expect(toast).toBeVisible();
    await expect(toast).toContainText('「本を読む」完了。やりましたね！');

    // 押し直しで二重にならない（動きが終わったあとも1件のまま。完了シートも開いていない）
    await page.waitForTimeout(600);
    expect(await logCount(page)).toBe(1);
    await expect(page.getByTestId('complete-sheet')).toHaveCount(0);
  });
});

test.describe('#2 完了シートで「またやる」', () => {
  test('#2 またやるで記録が1件増え、新しい位置の行に arrived が付き、しばらくすると外れる。行は一覧に残る', async ({ page }) => {
    await seedAndReload(page, [
      { id: 'a', title: '本を読む' },
      { id: 'b', title: '散歩する' },
    ]);
    const row = page.locator('[data-testid="item-row"][data-id="a"]');

    await completeFromSheet(page, '本を読む', 'repeat');

    await expect(row).toHaveClass(/(^|\s)arrived(\s|$)/);
    expect(await logCount(page)).toBe(1);

    // 約0.6秒で外れる（余裕を見て3秒まで待つ）
    await expect(row).not.toHaveClass(/(^|\s)arrived(\s|$)/, { timeout: 3000 });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('本を読む');
    await expect(page.getByTestId('item-row')).toHaveCount(2);
    expect(await logCount(page)).toBe(1);
  });
});

test.describe('#3 スワイプは今までどおり使える', () => {
  test('#3 行を右へスワイプすると完了し、行が一覧から消えて記録が1件になる', async ({ page }) => {
    await seedAndReload(page, [
      { id: 'a', title: '本を読む' },
      { id: 'b', title: '散歩する' },
    ]);
    const row = itemRow(page, '本を読む');

    await swipe(page, row, 100);

    await expect(row).toHaveCount(0);
    await expect.poll(() => logCount(page)).toBe(1);
    await expect(itemRow(page, '散歩する')).toHaveCount(1);
    // 動きが終わったあとも1件のまま
    await page.waitForTimeout(600);
    expect(await logCount(page)).toBe(1);
  });

  test('#3 行を左へスワイプすると「またやる」になり、記録が1件で行は一覧に残る', async ({ page }) => {
    await seedAndReload(page, [
      { id: 'a', title: '本を読む' },
      { id: 'b', title: '散歩する' },
    ]);
    const row = itemRow(page, '本を読む');

    await swipe(page, row, -100);

    await expect.poll(() => logCount(page)).toBe(1);
    await expect(page.getByTestId('toast')).toBeVisible();
    await expect(row).toHaveCount(1);
    await expect(page.getByTestId('item-row')).toHaveCount(2);
    await page.waitForTimeout(600);
    expect(await logCount(page)).toBe(1);
  });
});

test.describe('#4 動きを減らす設定（prefers-reduced-motion: reduce）', () => {
  test('#4 完了シートで完了すると completing が付かず、すぐ（200ms以内）記録が1件になって行が消える', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await seedAndReload(page, [{ id: 'a', title: '本を読む' }]);
    const row = itemRow(page, '本を読む');
    await watchMotionClasses(page);

    await completeFromSheet(page, '本を読む', 'once');

    await expect.poll(() => logCount(page), { timeout: 200, intervals: [20] }).toBe(1);
    await expect(row).toHaveCount(0);
    expect(await motionSeen(page)).not.toContain('completing');
  });

  test('#4 「またやる」でも completing と arrived が付かず、すぐ（200ms以内）記録が1件になって行は残る', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await seedAndReload(page, [
      { id: 'a', title: '本を読む' },
      { id: 'b', title: '散歩する' },
    ]);
    await watchMotionClasses(page);

    await completeFromSheet(page, '本を読む', 'repeat');

    await expect.poll(() => logCount(page), { timeout: 200, intervals: [20] }).toBe(1);
    // arrived が付くなら付いている時間（約0.6秒）を過ぎるまで見てから確かめる
    await page.waitForTimeout(800);
    const seen = await motionSeen(page);
    expect(seen).not.toContain('arrived');
    expect(seen).not.toContain('completing');
    await expect(itemRow(page, '本を読む')).toHaveCount(1);
  });
});

test.describe('#5 元に戻す（動きのあとでも）', () => {
  test('#5 完了の動きが終わって行が消えたあと、トーストの「元に戻す」で行が一覧に戻り、記録が0件になる', async ({ page }) => {
    await seedAndReload(page, [
      { id: 'a', title: '本を読む' },
      { id: 'b', title: '散歩する' },
    ]);
    const row = itemRow(page, '本を読む');

    await completeFromSheet(page, '本を読む', 'once');
    await expect(row).toHaveCount(0);
    await expect.poll(() => logCount(page)).toBe(1);

    await page.getByTestId('toast').getByTestId('toast-undo').click();

    await expect(row).toHaveCount(1);
    await expect(page.getByTestId('item-row')).toHaveCount(2);
    await expect.poll(() => logCount(page)).toBe(0);
  });
});

test.describe('#6 トーストの出る動き', () => {
  const toastAnimation = (page: Page) => page.getByTestId('toast').evaluate((el) => getComputedStyle(el).animationName);

  test('#6 完了のトーストに animation「toast-in」が付く', async ({ page }) => {
    await seedAndReload(page, [{ id: 'a', title: '本を読む' }]);

    await completeFromSheet(page, '本を読む', 'once');

    await expect(page.getByTestId('toast')).toBeVisible();
    expect(await toastAnimation(page)).toBe('toast-in');
  });

  test('#6 動きを減らす設定では、トーストに animation が付かない（none）', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await seedAndReload(page, [{ id: 'a', title: '本を読む' }]);

    await completeFromSheet(page, '本を読む', 'once');

    await expect(page.getByTestId('toast')).toBeVisible();
    expect(await toastAnimation(page)).toBe('none');
  });
});
