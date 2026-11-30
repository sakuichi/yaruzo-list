// iPhone のキーボード対策（2026-11-30 の不具合。ユーザーが選んだ案1）。
// Safari はキーボードが出ても画面の大きさを変えず、入力欄を見せるためにページ全体をスクロールさせる。
// そのため下に固定した入力欄が画面の中ほどに浮き、一覧の位置もずれる。
// ここでは ① 入力欄をキーボードの高さだけ上へ動かし、② Safari が動かしたスクロール位置を、入力欄を押す前の位置に戻す。
// 戻すのは、キーボードが実際に出たり閉じたりしたとき（見えている範囲の大きさが変わったとき）だけ。
// キーボードが出ているあいだに利用者が自分でスクロールした分や、ボタンを押しただけのとき（PC など）は、引き戻さない。

/** キーボードで隠れている高さ（画面の高さ − 見えている範囲の高さ − 見えている範囲の上端のずれ） */
export function keyboardInset(layoutHeight: number, viewportHeight: number, viewportOffsetTop: number): number {
  return Math.max(0, Math.round(layoutHeight - viewportHeight - viewportOffsetTop));
}

export interface KeyboardEnv {
  visualViewport: EventTarget & { height: number; offsetTop: number };
  innerHeight(): number;
  scrollY(): number;
  scrollTo(x: number, y: number): void;
}

/** Safari の自動スクロールを戻すあいだ（キーボードが出る・閉じる動きのあいだ） */
const GUARD_MS = 500;

/** 入力欄（dock）に取り付ける。外すための関数を返す。visualViewport が無いブラウザでは何もしない */
export function installKeyboardFix(dock: HTMLElement, env?: KeyboardEnv): () => void {
  const vv = env?.visualViewport ?? window.visualViewport;
  if (!vv) return () => {};
  const e: KeyboardEnv = env ?? {
    visualViewport: vv,
    innerHeight: () => window.innerHeight,
    scrollY: () => window.scrollY,
    scrollTo: (x, y) => window.scrollTo(x, y),
  };

  /** 入力欄を押す前のスクロール位置。入力欄を使っていないときは null */
  let saved: number | null = null;
  /** true のあいだのスクロールは Safari の自動スクロールとみなして戻す */
  let guard = false;
  let guardTimer: number | undefined;
  let clearTimer: number | undefined;
  /** 文字の欄に移ってから、キーボードが出るまでのあいだ（この間の Safari のスクロールで覚えた位置を上書きしない） */
  let awaiting = false;
  let awaitTimer: number | undefined;
  const timers: number[] = [];

  const inDock = (el: EventTarget | null) => el instanceof Node && dock.contains(el);
  /** キーボードが出る欄（文字を打つ欄）か */
  const isTextField = (el: EventTarget | null): boolean =>
    el instanceof HTMLTextAreaElement ||
    (el instanceof HTMLInputElement && !['button', 'checkbox', 'radio', 'submit', 'reset', 'file', 'range', 'color'].includes(el.type));
  const keyboardOpen = () => keyboardInset(e.innerHeight(), vv.height, vv.offsetTop) > 0;
  const restore = () => {
    if (saved !== null && e.scrollY() !== saved) e.scrollTo(0, saved);
  };
  /** いま・少しあと・もう少しあとに戻す（Safari のスクロールは少し遅れて動くため） */
  const restoreSoon = () => {
    guard = true;
    window.clearTimeout(guardTimer);
    guardTimer = window.setTimeout(() => (guard = false), GUARD_MS);
    restore();
    for (const ms of [60, 250]) timers.push(window.setTimeout(restore, ms));
  };
  const place = () => {
    const inset = keyboardInset(e.innerHeight(), vv.height, vv.offsetTop);
    dock.style.transform = inset > 0 ? `translateY(${-inset}px)` : '';
  };

  // 文字の欄を押した瞬間の位置を覚える（フォーカスが移るとすぐ Safari がスクロールするため、その前に）
  const onPress = (ev: Event) => {
    if (isTextField(ev.target) && !(inDock(document.activeElement) && isTextField(document.activeElement))) saved = e.scrollY();
  };
  const onFocusIn = (ev: FocusEvent) => {
    if (!isTextField(ev.target)) return; // ボタンなどでは、キーボードは出ない
    window.clearTimeout(clearTimer);
    if (saved === null) saved = e.scrollY();
    awaiting = true;
    window.clearTimeout(awaitTimer);
    awaitTimer = window.setTimeout(() => (awaiting = false), 1000);
  };
  const onFocusOut = (ev: FocusEvent) => {
    if (inDock(ev.relatedTarget) && isTextField(ev.relatedTarget)) return; // 文字の欄どうしで移っただけ
    awaiting = false;
    if (!keyboardOpen()) {
      saved = null; // キーボードが出ていなかった（PC など）
      return;
    }
    // キーボードが閉じる動きでずれた分も戻す（次の resize で）。そのあとは覚えた位置を捨てる
    guard = true;
    window.clearTimeout(guardTimer);
    guardTimer = window.setTimeout(() => (guard = false), GUARD_MS + 300);
    window.clearTimeout(clearTimer);
    clearTimer = window.setTimeout(() => (saved = null), GUARD_MS + 300);
  };
  const onResize = () => {
    place();
    awaiting = false;
    if (saved !== null) restoreSoon();
  };
  const onScroll = () => {
    place();
    // キーボードが出ているあいだに自分でスクロールした位置は、そのまま覚え直す（引き戻さない）
    if (saved !== null && !guard && !awaiting) saved = e.scrollY();
  };

  dock.addEventListener('touchstart', onPress, { capture: true, passive: true });
  dock.addEventListener('pointerdown', onPress, { capture: true });
  dock.addEventListener('focusin', onFocusIn);
  dock.addEventListener('focusout', onFocusOut);
  vv.addEventListener('resize', onResize);
  vv.addEventListener('scroll', onScroll);
  if (!env) window.addEventListener('scroll', onScroll, { passive: true });

  return () => {
    dock.removeEventListener('touchstart', onPress, { capture: true });
    dock.removeEventListener('pointerdown', onPress, { capture: true });
    dock.removeEventListener('focusin', onFocusIn);
    dock.removeEventListener('focusout', onFocusOut);
    vv.removeEventListener('resize', onResize);
    vv.removeEventListener('scroll', onScroll);
    if (!env) window.removeEventListener('scroll', onScroll);
    window.clearTimeout(guardTimer);
    window.clearTimeout(clearTimer);
    window.clearTimeout(awaitTimer);
    timers.forEach((t) => window.clearTimeout(t));
    dock.style.transform = '';
  };
}
