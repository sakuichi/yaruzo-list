import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { installLongPress } from '../src/ui/longPress';

// 設計 26章「行を長押しで編集画面（やること・やらないこと）」の単体テスト。承認済みテスト項目 #1〜#7。
// 長押しの見張り（src/ui/longPress.ts）を、作り物の行に付けて、時計を進めて確かめる。
// 決めごと（すべて案1）：0.5秒・10px。押し続けているあいだは pressing（150ms から）。対応端末は震える。右クリックは標準のまま。

/** ポインターのイベントを作る（happy-dom の PointerEvent。無ければ MouseEvent に pointerId・isPrimary を足す） */
function pointer(
  type: string,
  opts: { x?: number; y?: number; pointerId?: number; isPrimary?: boolean; button?: number; pointerType?: string } = {},
): Event {
  const init = {
    bubbles: true,
    cancelable: true,
    clientX: opts.x ?? 100,
    clientY: opts.y ?? 100,
    button: opts.button ?? 0,
    pointerId: opts.pointerId ?? 1,
    isPrimary: opts.isPrimary ?? true,
    pointerType: opts.pointerType ?? 'touch',
  };
  if (typeof PointerEvent !== 'undefined') return new PointerEvent(type, init);
  const e = new MouseEvent(type, init);
  Object.defineProperty(e, 'pointerId', { value: init.pointerId });
  Object.defineProperty(e, 'isPrimary', { value: init.isPrimary });
  Object.defineProperty(e, 'pointerType', { value: init.pointerType });
  return e;
}

/** click（取り消せる・親へ伝わる） */
function click(): MouseEvent {
  return new MouseEvent('click', { bubbles: true, cancelable: true });
}

describe('installLongPress', () => {
  let container: HTMLElement;
  let row: HTMLElement;
  let text: HTMLElement;
  let other: HTMLElement;
  let onLongPress: ReturnType<typeof vi.fn>;
  let uninstall: () => void;

  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = `
      <div id="list">
        <div class="row" data-testid="row"><span class="title">本を読む</span></div>
        <div class="other">見出し</div>
      </div>`;
    container = document.getElementById('list') as HTMLElement;
    row = container.querySelector('.row') as HTMLElement;
    text = row.querySelector('.title') as HTMLElement;
    other = container.querySelector('.other') as HTMLElement;
    onLongPress = vi.fn();
    uninstall = installLongPress(container, '.row', onLongPress as unknown as (el: HTMLElement) => void);
  });
  afterEach(() => {
    uninstall();
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  describe('#1 500ms 押し続けたら1回だけ呼ぶ', () => {
    it('499ms では呼ばず、500ms で行の要素を渡して1回呼ぶ', () => {
      text.dispatchEvent(pointer('pointerdown'));
      vi.advanceTimersByTime(499);
      expect(onLongPress).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(onLongPress).toHaveBeenCalledTimes(1);
      expect(onLongPress).toHaveBeenCalledWith(row);
    });

    it('押したまま 1000ms たっても、2回目は呼ばない', () => {
      text.dispatchEvent(pointer('pointerdown'));
      vi.advanceTimersByTime(1000);
      expect(onLongPress).toHaveBeenCalledTimes(1);
      text.dispatchEvent(pointer('pointerup'));
      vi.advanceTimersByTime(1000);
      expect(onLongPress).toHaveBeenCalledTimes(1);
    });
  });

  describe('#2 次の場合は呼ばない', () => {
    it('500ms より前に pointerup した', () => {
      text.dispatchEvent(pointer('pointerdown'));
      vi.advanceTimersByTime(300);
      text.dispatchEvent(pointer('pointerup'));
      vi.advanceTimersByTime(1000);
      expect(onLongPress).not.toHaveBeenCalled();
    });

    it('pointercancel が起きた', () => {
      text.dispatchEvent(pointer('pointerdown'));
      vi.advanceTimersByTime(300);
      text.dispatchEvent(pointer('pointercancel'));
      vi.advanceTimersByTime(1000);
      expect(onLongPress).not.toHaveBeenCalled();
    });

    it('横に 10px 動いた', () => {
      text.dispatchEvent(pointer('pointerdown', { x: 100, y: 100 }));
      vi.advanceTimersByTime(200);
      text.dispatchEvent(pointer('pointermove', { x: 110, y: 100 }));
      vi.advanceTimersByTime(1000);
      expect(onLongPress).not.toHaveBeenCalled();
    });

    it('縦に 10px 動いた', () => {
      text.dispatchEvent(pointer('pointerdown', { x: 100, y: 100 }));
      vi.advanceTimersByTime(200);
      text.dispatchEvent(pointer('pointermove', { x: 100, y: 90 }));
      vi.advanceTimersByTime(1000);
      expect(onLongPress).not.toHaveBeenCalled();
    });

    it('境目：縦横 9px の動きなら、長押しとして呼ぶ', () => {
      text.dispatchEvent(pointer('pointerdown', { x: 100, y: 100 }));
      vi.advanceTimersByTime(200);
      text.dispatchEvent(pointer('pointermove', { x: 109, y: 91 }));
      vi.advanceTimersByTime(300);
      expect(onLongPress).toHaveBeenCalledTimes(1);
      expect(onLongPress).toHaveBeenCalledWith(row);
    });

    it('2本目の指（別の pointerId）が置かれた', () => {
      text.dispatchEvent(pointer('pointerdown', { pointerId: 1, isPrimary: true }));
      vi.advanceTimersByTime(200);
      text.dispatchEvent(pointer('pointerdown', { pointerId: 2, isPrimary: false }));
      vi.advanceTimersByTime(1000);
      expect(onLongPress).not.toHaveBeenCalled();
    });

    it('container が scroll した', () => {
      text.dispatchEvent(pointer('pointerdown'));
      vi.advanceTimersByTime(200);
      container.dispatchEvent(new Event('scroll'));
      vi.advanceTimersByTime(1000);
      expect(onLongPress).not.toHaveBeenCalled();
    });

    it('window が scroll した', () => {
      text.dispatchEvent(pointer('pointerdown'));
      vi.advanceTimersByTime(200);
      window.dispatchEvent(new Event('scroll'));
      vi.advanceTimersByTime(1000);
      expect(onLongPress).not.toHaveBeenCalled();
    });

    it('selector に合わない要素の上で押した', () => {
      other.dispatchEvent(pointer('pointerdown'));
      vi.advanceTimersByTime(1000);
      expect(onLongPress).not.toHaveBeenCalled();
      expect(other.classList.contains('pressing')).toBe(false);
    });

    it('マウスの右ボタン（button 2）で押した', () => {
      text.dispatchEvent(pointer('pointerdown', { button: 2, pointerType: 'mouse' }));
      vi.advanceTimersByTime(1000);
      expect(onLongPress).not.toHaveBeenCalled();
      expect(row.classList.contains('pressing')).toBe(false);
    });
  });

  describe('#3 押しているあいだの pressing', () => {
    it('150ms で pressing が付き（その前は付かない）、呼んだあとは外れている', () => {
      text.dispatchEvent(pointer('pointerdown'));
      vi.advanceTimersByTime(149);
      expect(row.classList.contains('pressing')).toBe(false);
      vi.advanceTimersByTime(1);
      expect(row.classList.contains('pressing')).toBe(true);
      vi.advanceTimersByTime(350);
      expect(onLongPress).toHaveBeenCalledTimes(1);
      expect(row.classList.contains('pressing')).toBe(false);
    });

    it('取り消したら（500ms より前に離した）pressing は外れる', () => {
      text.dispatchEvent(pointer('pointerdown'));
      vi.advanceTimersByTime(300);
      expect(row.classList.contains('pressing')).toBe(true);
      text.dispatchEvent(pointer('pointerup'));
      expect(row.classList.contains('pressing')).toBe(false);
      vi.advanceTimersByTime(1000);
      expect(row.classList.contains('pressing')).toBe(false);
    });

    it('取り消したら（10px 動いた）pressing は外れる', () => {
      text.dispatchEvent(pointer('pointerdown', { x: 100, y: 100 }));
      vi.advanceTimersByTime(300);
      expect(row.classList.contains('pressing')).toBe(true);
      text.dispatchEvent(pointer('pointermove', { x: 100, y: 120 }));
      expect(row.classList.contains('pressing')).toBe(false);
    });
  });

  describe('#4 長押しのあとの click は1回だけ打ち消す', () => {
    let clicks: MouseEvent[];
    beforeEach(() => {
      clicks = [];
      container.addEventListener('click', (e) => clicks.push(e));
    });

    it('長押しのあとの1回目の click は container のリスナーまで届かず、既定の動作も止める。2回目の click は届く', () => {
      text.dispatchEvent(pointer('pointerdown'));
      vi.advanceTimersByTime(500);
      text.dispatchEvent(pointer('pointerup'));
      const first = click();
      text.dispatchEvent(first);
      expect(clicks).toHaveLength(0);
      expect(first.defaultPrevented).toBe(true);

      const second = click();
      text.dispatchEvent(second);
      expect(clicks).toHaveLength(1);
      expect(second.defaultPrevented).toBe(false);
    });

    it('呼んでから 800ms たったあとの click は届く', () => {
      text.dispatchEvent(pointer('pointerdown'));
      vi.advanceTimersByTime(500);
      text.dispatchEvent(pointer('pointerup'));
      vi.advanceTimersByTime(801);
      const late = click();
      text.dispatchEvent(late);
      expect(clicks).toHaveLength(1);
      expect(late.defaultPrevented).toBe(false);
    });

    it('長押しでない短いタップの click は届く', () => {
      text.dispatchEvent(pointer('pointerdown'));
      vi.advanceTimersByTime(100);
      text.dispatchEvent(pointer('pointerup'));
      const tap = click();
      text.dispatchEvent(tap);
      expect(clicks).toHaveLength(1);
      expect(tap.defaultPrevented).toBe(false);
      expect(onLongPress).not.toHaveBeenCalled();
    });
  });

  describe('#5 contextmenu（Android の長押しメニュー）', () => {
    it('数えているあいだの contextmenu は既定の動作を止める', () => {
      text.dispatchEvent(pointer('pointerdown'));
      vi.advanceTimersByTime(300);
      const menu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      text.dispatchEvent(menu);
      expect(menu.defaultPrevented).toBe(true);
    });

    it('押していないときの contextmenu は止めない', () => {
      const menu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      text.dispatchEvent(menu);
      expect(menu.defaultPrevented).toBe(false);
    });
  });

  describe('#6 震え（navigator.vibrate）', () => {
    afterEach(() => {
      delete (navigator as unknown as Record<string, unknown>).vibrate;
    });

    it('navigator.vibrate があれば、呼ぶときに 10 で1回震わせる', () => {
      const vibrate = vi.fn(() => true);
      Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true, writable: true });
      text.dispatchEvent(pointer('pointerdown'));
      vi.advanceTimersByTime(499);
      expect(vibrate).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(vibrate).toHaveBeenCalledTimes(1);
      expect(vibrate).toHaveBeenCalledWith(10);
    });

    it('navigator.vibrate が無くても例外にならず、長押しとして呼ぶ', () => {
      expect('vibrate' in navigator).toBe(false);
      text.dispatchEvent(pointer('pointerdown'));
      expect(() => vi.advanceTimersByTime(500)).not.toThrow();
      expect(onLongPress).toHaveBeenCalledTimes(1);
      expect(onLongPress).toHaveBeenCalledWith(row);
    });
  });

  describe('#7 uninstall のあとは何もしない', () => {
    it('数えている途中で uninstall すると、時間がたっても呼ばない', () => {
      text.dispatchEvent(pointer('pointerdown'));
      vi.advanceTimersByTime(200);
      expect(row.classList.contains('pressing')).toBe(true);
      uninstall();
      uninstall = () => {}; // afterEach で二度外さない
      vi.advanceTimersByTime(1000);
      expect(onLongPress).not.toHaveBeenCalled();
      expect(row.classList.contains('pressing')).toBe(false);
    });

    it('uninstall のあとに押し続けても呼ばず、pressing も付かず、click・contextmenu も止めない', () => {
      uninstall();
      uninstall = () => {}; // afterEach で二度外さない
      const clicks: MouseEvent[] = [];
      container.addEventListener('click', (e) => clicks.push(e));
      text.dispatchEvent(pointer('pointerdown'));
      vi.advanceTimersByTime(300);
      expect(row.classList.contains('pressing')).toBe(false);
      const menu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      text.dispatchEvent(menu);
      expect(menu.defaultPrevented).toBe(false);
      vi.advanceTimersByTime(700);
      text.dispatchEvent(pointer('pointerup'));
      const c = click();
      text.dispatchEvent(c);
      expect(onLongPress).not.toHaveBeenCalled();
      expect(clicks).toHaveLength(1);
      expect(c.defaultPrevented).toBe(false);
    });
  });
});
