import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { installKeyboardFix } from '../src/ui/keyboard';

// 不具合（2026-12-02、iPhone のスクリーンショットで確認）：やらないことのタブ（一覧が短い）で入力欄を押すと、入力欄がキーボードに隠れる。
// 原因：一覧が短く、ページが「一覧の先頭」（minScroll）までスクロールできるだけの長さが無い。戻す先まで届かず、
// Safari が見えている範囲のほうをずらすため、入力欄の位置合わせが崩れる（項目の多いタブでは届くので起きない）。
// 直し方：キーボードが出ているあいだだけ、ページの最低の高さを「一覧の先頭の位置 + 画面の高さ」にして、戻す先まで必ず届くようにする。
// iPhone のキーボードはテストでは出せないので、見えている範囲とスクロールを作り物にして真似る。

class FakeViewport extends EventTarget {
  height = 800;
  offsetTop = 0;
  set(height: number, offsetTop = 0) {
    this.height = height;
    this.offsetTop = offsetTop;
    this.dispatchEvent(new Event('resize'));
  }
}

describe('一覧が短いときも、キーボードが出たら一覧の先頭まで届く', () => {
  let vv: FakeViewport;
  let dock: HTMLElement;
  let input: HTMLInputElement;
  let scrollY = 0;
  /** ページの長さ（これより下へはスクロールできない） */
  let docHeight = 900;
  let minHeights: (number | null)[];
  let uninstall: () => void;

  beforeEach(() => {
    vi.useFakeTimers();
    vv = new FakeViewport();
    document.body.innerHTML = '<div class="dock"><input type="text"></div>';
    dock = document.querySelector('.dock') as HTMLElement;
    input = dock.querySelector('input') as HTMLInputElement;
    scrollY = 0;
    docHeight = 900; // 画面（800）より少し長いだけ。一覧の先頭（300）まではスクロールできない
    minHeights = [];
    uninstall = installKeyboardFix(dock, {
      visualViewport: vv,
      innerHeight: () => 800,
      scrollY: () => scrollY,
      // 本物と同じく、ページの長さを超えてはスクロールできない
      scrollTo: (_x: number, y: number) => {
        scrollY = Math.max(0, Math.min(y, docHeight - 800));
      },
      minScroll: () => 300,
      setMinHeight: (px: number | null) => {
        minHeights.push(px);
        if (px !== null) docHeight = Math.max(docHeight, px);
        else docHeight = 900;
      },
    });
  });
  afterEach(() => {
    uninstall();
    vi.useRealTimers();
  });

  it('キーボードが出たら、ページの最低の高さを「一覧の先頭 + 画面の高さ」（1100）にし、一覧の先頭（300）までスクロールできる', () => {
    dock.dispatchEvent(new Event('touchstart'));
    input.focus();
    vv.set(460);
    vi.advanceTimersByTime(400);
    expect(minHeights).toContain(1100);
    expect(scrollY).toBe(300);
    expect(dock.style.transform).toBe('translateY(-340px)');
  });

  it('キーボードを閉じたら、最低の高さを外し（null）、押す前の位置（0）に戻る', () => {
    dock.dispatchEvent(new Event('touchstart'));
    input.focus();
    vv.set(460);
    vi.advanceTimersByTime(400);
    input.blur();
    vv.set(800);
    vi.advanceTimersByTime(400);
    expect(minHeights[minHeights.length - 1]).toBeNull();
    expect(scrollY).toBe(0);
    expect(dock.style.transform).toBe('');
  });

  it('入力欄を使っていないときは、最低の高さを付けない', () => {
    vv.set(700);
    vi.advanceTimersByTime(400);
    expect(minHeights.filter((h) => h !== null)).toEqual([]);
  });
});
