import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { installKeyboardFix, keyboardInset } from '../src/ui/keyboard';

// 不具合（2026-11-30、iPhone の動画で確認）：入力欄を押してキーボードが出ると、Safari が画面全体をスクロールさせて一覧が上に動き、
// 下に固定した入力欄が画面の中ほどに浮く。キーボードを閉じても一覧の位置が戻りきらない。
// 直し方（ユーザーが選んだ案1）：キーボードの高さだけ入力欄を上へ動かし、Safari が動かしたスクロール位置を押す前の位置に戻す。
// iPhone のキーボードはテストでは出せないので、visualViewport（見えている範囲）を作り物にして、キーボードが出た状態を真似る。

describe('keyboardInset：キーボードで隠れている高さ', () => {
  it('見えている範囲が画面の高さと同じなら 0（キーボードが出ていない）', () => {
    expect(keyboardInset(800, 800, 0)).toBe(0);
  });
  it('見えている範囲が縮んだ分だけ（キーボードの高さ）', () => {
    expect(keyboardInset(800, 460, 0)).toBe(340);
  });
  it('見えている範囲が下へずれていれば、その分を引く', () => {
    expect(keyboardInset(800, 460, 100)).toBe(240);
  });
  it('負にはならない', () => {
    expect(keyboardInset(800, 820, 0)).toBe(0);
  });
});

/** 作り物の visualViewport（高さと上端のずれを変えて resize を起こせる） */
class FakeViewport extends EventTarget {
  height = 800;
  offsetTop = 0;
  set(height: number, offsetTop = 0) {
    this.height = height;
    this.offsetTop = offsetTop;
    this.dispatchEvent(new Event('resize'));
  }
}

describe('installKeyboardFix：キーボードが出ても一覧が動かない', () => {
  let vv: FakeViewport;
  let dock: HTMLElement;
  let input: HTMLInputElement;
  let outside: HTMLButtonElement;
  let scrollY = 0;
  let scrollTo: ReturnType<typeof vi.fn>;
  let uninstall: () => void;

  beforeEach(() => {
    vi.useFakeTimers();
    vv = new FakeViewport();
    document.body.innerHTML = '<div class="dock"><input type="text"></div><button type="button">外</button>';
    dock = document.querySelector('.dock') as HTMLElement;
    input = dock.querySelector('input') as HTMLInputElement;
    outside = document.querySelector('body > button') as HTMLButtonElement;
    scrollY = 1200; // 一覧を下までスクロールして見ている
    scrollTo = vi.fn((_x: number, y: number) => {
      scrollY = y;
    });
    uninstall = installKeyboardFix(dock, {
      visualViewport: vv,
      innerHeight: () => 800,
      scrollY: () => scrollY,
      scrollTo: scrollTo as unknown as (x: number, y: number) => void,
    });
  });
  afterEach(() => {
    uninstall();
    vi.useRealTimers();
  });

  it('キーボードが出たら、入力欄をキーボードの高さだけ上へ動かす。閉じたら元に戻す', () => {
    input.focus();
    vv.set(460);
    expect(dock.style.transform).toBe('translateY(-340px)');
    input.blur();
    vv.set(800);
    expect(dock.style.transform).toBe('');
  });

  it('入力欄を押したときに Safari がスクロールさせても、押す前の位置に戻す', () => {
    dock.dispatchEvent(new Event('touchstart'));
    input.focus();
    scrollY = 1500; // Safari が入力欄を見せようとして動かした
    vv.set(460);
    vi.advanceTimersByTime(400);
    expect(scrollY).toBe(1200);
  });

  it('キーボードを閉じたときに位置がずれても、押す前の位置に戻す', () => {
    dock.dispatchEvent(new Event('touchstart'));
    input.focus();
    vv.set(460);
    vi.advanceTimersByTime(400);
    input.blur();
    scrollY = 900; // 閉じるときにずれた
    vv.set(800);
    vi.advanceTimersByTime(400);
    expect(scrollY).toBe(1200);
  });

  it('入力欄を使っていないとき（ほかの所の操作）は、スクロール位置に触らない', () => {
    outside.focus();
    scrollY = 300;
    vv.set(700);
    vi.advanceTimersByTime(400);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(scrollY).toBe(300);
  });

  it('キーボードが出ているあいだに利用者が一覧をスクロールしても、引き戻さない', () => {
    dock.dispatchEvent(new Event('touchstart'));
    input.focus();
    vv.set(460);
    vi.advanceTimersByTime(400);
    scrollTo.mockClear();
    scrollY = 600; // 自分でスクロールした
    vv.dispatchEvent(new Event('scroll'));
    vi.advanceTimersByTime(400);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(scrollY).toBe(600);
  });
});

describe('installKeyboardFix：キーボードが出ないとき（PC・ボタンを押しただけ）は何もしない', () => {
  it('入力欄の中のボタン（「＋詳細」など）を押した直後に一覧をスクロールしても、引き戻さない', () => {
    vi.useFakeTimers();
    const vv = new FakeViewport();
    document.body.innerHTML = '<div class="dock"><input type="text"><button type="button">＋詳細</button></div>';
    const dock = document.querySelector('.dock') as HTMLElement;
    const button = dock.querySelector('button') as HTMLButtonElement;
    let scrollY = 0;
    const scrollTo = vi.fn((_x: number, y: number) => {
      scrollY = y;
    });
    const uninstall = installKeyboardFix(dock, { visualViewport: vv, innerHeight: () => 800, scrollY: () => scrollY, scrollTo });
    dock.dispatchEvent(new Event('pointerdown'));
    button.focus();
    scrollY = 1000; // すぐにスクロールした
    vv.dispatchEvent(new Event('scroll'));
    vi.advanceTimersByTime(400);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(scrollY).toBe(1000);
    uninstall();
    vi.useRealTimers();
  });

  it('文字の欄に移っても、キーボードが出なければ（見えている範囲が変わらなければ）スクロールに触らない', () => {
    vi.useFakeTimers();
    const vv = new FakeViewport();
    document.body.innerHTML = '<div class="dock"><input type="text"></div>';
    const dock = document.querySelector('.dock') as HTMLElement;
    const input = dock.querySelector('input') as HTMLInputElement;
    let scrollY = 200;
    const scrollTo = vi.fn((_x: number, y: number) => {
      scrollY = y;
    });
    const uninstall = installKeyboardFix(dock, { visualViewport: vv, innerHeight: () => 800, scrollY: () => scrollY, scrollTo });
    input.focus();
    scrollY = 700; // テストの道具などが要素を見せるためにスクロールした
    vv.dispatchEvent(new Event('scroll'));
    vi.advanceTimersByTime(400);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(scrollY).toBe(700);
    uninstall();
    vi.useRealTimers();
  });
});

// ユーザーの依頼（2026-11-30、案1）：一覧の一番上で入力欄を押すと、ヘッダー・テーマ・タブ・フィルタが残って一覧が見えなかった。
// キーボードが出ているあいだは、一覧の先頭より上には戻さない（ヘッダーなどを画面の外へ出す）。閉じたら押す前の位置に戻す。
// また、キーボードが出ているあいだは入力欄の下の空白（ホームバーの分）を詰めるため、入力欄に kb-open を付ける。
describe('installKeyboardFix：キーボードが出ているあいだは一覧の先頭を見せる', () => {
  function setup(start: number) {
    vi.useFakeTimers();
    const vv = new FakeViewport();
    document.body.innerHTML = '<div class="dock"><input type="text"></div>';
    const dock = document.querySelector('.dock') as HTMLElement;
    const input = dock.querySelector('input') as HTMLInputElement;
    const pos = { y: start };
    const scrollTo = vi.fn((_x: number, y: number) => {
      pos.y = y;
    });
    const uninstall = installKeyboardFix(dock, {
      visualViewport: vv,
      innerHeight: () => 800,
      scrollY: () => pos.y,
      scrollTo,
      minScroll: () => 400, // 一覧の先頭の位置
    });
    return { vv, dock, input, pos, uninstall };
  }
  afterEach(() => vi.useRealTimers());

  it('一番上（0）で押すと、キーボードが出たら一覧の先頭（400）までスクロールし、閉じたら 0 に戻す', () => {
    const { vv, input, pos, uninstall } = setup(0);
    input.focus();
    vv.set(460);
    vi.advanceTimersByTime(400);
    expect(pos.y).toBe(400);
    input.blur();
    vv.set(800);
    vi.advanceTimersByTime(400);
    expect(pos.y).toBe(0);
    uninstall();
  });

  it('一覧の途中（1200）で押したときは、今までどおりその位置のまま', () => {
    const { vv, input, pos, uninstall } = setup(1200);
    input.focus();
    pos.y = 1500; // Safari が動かした
    vv.set(460);
    vi.advanceTimersByTime(400);
    expect(pos.y).toBe(1200);
    uninstall();
  });

  it('キーボードが出ているあいだだけ、入力欄に kb-open が付く', () => {
    const { vv, dock, input, uninstall } = setup(0);
    expect(dock.classList.contains('kb-open')).toBe(false);
    input.focus();
    vv.set(460);
    expect(dock.classList.contains('kb-open')).toBe(true);
    input.blur();
    vv.set(800);
    expect(dock.classList.contains('kb-open')).toBe(false);
    uninstall();
  });
});
