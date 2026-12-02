// 行の長押し（26章）。押し続けたら編集画面を開くための見張り。タップ・スワイプ・縦スクロールとぶつからないようにする。
// - 500ms 押し続けたら1回だけ呼ぶ（指が10px以上動いた・離した・2本目の指・スクロールでは取り消す）
// - 150ms たったら行に pressing を付ける（少し沈む。短いタップでは付かない）
// - 呼んだあとのタップ（指を離したときの click）は打ち消す（完了シートなどが開かないように）
// - 数えているあいだの長押しメニュー（Android の contextmenu）は出さない。マウスの右クリックは標準のまま

export const LONG_PRESS_MS = 500;
export const LONG_PRESS_TOLERANCE = 10;
const PRESSING_MS = 150;
const SUPPRESS_CLICK_MS = 800;

export function installLongPress(container: HTMLElement, selector: string, onLongPress: (el: HTMLElement) => void): () => void {
  let press: { el: HTMLElement; id: number; x: number; y: number; timer: number; pressingTimer: number } | null = null;
  /** 長押しで呼んだ時刻（このあとの click を1回だけ打ち消す） */
  let firedAt = 0;
  let swallowClick = false;

  const cancel = () => {
    if (!press) return;
    window.clearTimeout(press.timer);
    window.clearTimeout(press.pressingTimer);
    press.el.classList.remove('pressing');
    press = null;
  };

  const onDown = (e: PointerEvent) => {
    if (press) {
      // 2本目の指：長押しではない
      if (e.pointerId !== press.id) cancel();
      return;
    }
    if (e.button !== 0 || e.isPrimary === false) return;
    const el = (e.target as Element | null)?.closest?.(selector) as HTMLElement | null;
    if (!el || !container.contains(el)) return;
    const p = {
      el,
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      pressingTimer: window.setTimeout(() => el.classList.add('pressing'), PRESSING_MS),
      timer: window.setTimeout(() => {
        cancel();
        firedAt = Date.now();
        swallowClick = true;
        try {
          if (typeof navigator.vibrate === 'function') navigator.vibrate(10);
        } catch {
          // 震えない端末でも続ける
        }
        onLongPress(el);
      }, LONG_PRESS_MS),
    };
    press = p;
  };
  const onMove = (e: PointerEvent) => {
    if (!press || e.pointerId !== press.id) return;
    if (Math.abs(e.clientX - press.x) >= LONG_PRESS_TOLERANCE || Math.abs(e.clientY - press.y) >= LONG_PRESS_TOLERANCE) cancel();
  };
  const onUp = (e: PointerEvent) => {
    if (press && e.pointerId === press.id) cancel();
  };
  const onClick = (e: MouseEvent) => {
    if (!swallowClick) return;
    swallowClick = false;
    if (Date.now() - firedAt > SUPPRESS_CLICK_MS) return;
    e.stopPropagation();
    e.preventDefault();
  };
  const onContextMenu = (e: Event) => {
    if (press || Date.now() - firedAt <= SUPPRESS_CLICK_MS) e.preventDefault();
  };

  container.addEventListener('pointerdown', onDown);
  container.addEventListener('pointermove', onMove);
  container.addEventListener('pointerup', onUp);
  container.addEventListener('pointercancel', onUp);
  container.addEventListener('scroll', cancel, true);
  window.addEventListener('scroll', cancel, { passive: true });
  container.addEventListener('click', onClick, true);
  container.addEventListener('contextmenu', onContextMenu);

  return () => {
    cancel();
    container.removeEventListener('pointerdown', onDown);
    container.removeEventListener('pointermove', onMove);
    container.removeEventListener('pointerup', onUp);
    container.removeEventListener('pointercancel', onUp);
    container.removeEventListener('scroll', cancel, true);
    window.removeEventListener('scroll', cancel);
    container.removeEventListener('click', onClick, true);
    container.removeEventListener('contextmenu', onContextMenu);
  };
}
