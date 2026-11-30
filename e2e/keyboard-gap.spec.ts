import { test, expect } from '@playwright/test';

// ユーザーの依頼（2026-12-01、iPhone のスクリーンショット）：キーボードが出ているとき、入力欄とキーボードのあいだ
// （キーボードの上の「∧ ∨ ✓」の帯のあたり）に後ろの一覧が透けて見え、入力欄が浮いて見える。
// キーボードが出ているあいだ（入力欄に kb-open が付いているあいだ）は、入力欄の下を背景色で埋める。
// iPhone のキーボードはテストでは出せないので、src/ui/keyboard.ts が付ける kb-open を手で付けて確かめる。

test('キーボードが出ているあいだは、入力欄のすぐ下から下の端まで背景色で埋まる', async ({ page }) => {
  await page.goto('./');
  const dock = page.getByTestId('dock');
  await expect(dock).toBeVisible();

  const fill = () =>
    dock.evaluate((el) => {
      const after = getComputedStyle(el, '::after');
      return {
        content: after.content,
        top: parseFloat(after.top),
        height: parseFloat(after.height),
        background: after.backgroundColor,
        dockBackground: getComputedStyle(el).backgroundColor,
        dockHeight: el.clientHeight, // 線（border）を除いた内側の高さ。::after の top: 100% はここから数える
      };
    });

  // ふだん（キーボードなし）は何も足さない
  expect((await fill()).content).toMatch(/^(none|normal)$/);

  await dock.evaluate((el) => el.classList.add('kb-open'));
  const f = await fill();
  expect(f.content).not.toMatch(/^(none|normal)$/);
  expect(f.top).toBeCloseTo(f.dockHeight, 0); // 入力欄のすぐ下から
  expect(f.height).toBeGreaterThanOrEqual(page.viewportSize()!.height); // 画面の高さ以上（キーボードの上まで必ず届く）
  expect(f.background).toBe(f.dockBackground); // 入力欄と同じ背景色
});
