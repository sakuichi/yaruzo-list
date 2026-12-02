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
  /**
   * キーボードが出ているあいだ、これより上には戻さない位置（一覧の先頭）。省略時は 0。
   * 一番上で押したときに、ヘッダー・テーマ・タブ・フィルタが残って一覧が見えなくならないように（2026-11-30 の案1）
   */
  minScroll?(): number;
  /**
   * ページの最低の高さを決める（null で外す）。キーボードが出ているあいだ「一覧の先頭 + 画面の高さ」にして、一覧が短くても
   * 戻す先（一覧の先頭）まで必ずスクロールできるようにする（2026-12-02 の不具合：やらないことのタブで入力欄が隠れた）
   */
  setMinHeight?(px: number | null): void;
}

/** Safari の自動スクロールを戻すあいだ（キーボードが出る・閉じる動きのあいだ） */
const GUARD_MS = 500;

/**
 * 入力欄（dock）に取り付ける。外すための関数を返す。visualViewport が無いブラウザでは何もしない。
 * env で渡さなかった項目は本物（window）を使う。テストでは visualViewport などを作り物にして渡す
 */
export function installKeyboardFix(dock: HTMLElement, env: Partial<KeyboardEnv> = {}): () => void {
  const vv = env.visualViewport ?? window.visualViewport;
  if (!vv) return () => {};
  /** 本物のページで動いているか（そのときだけ window のスクロールも見張る） */
  const real = env.visualViewport === undefined;
  const e: KeyboardEnv = {
    visualViewport: vv,
    innerHeight: env.innerHeight ?? (() => window.innerHeight),
    scrollY: env.scrollY ?? (() => window.scrollY),
    scrollTo: env.scrollTo ?? ((x, y) => window.scrollTo(x, y)),
    minScroll: env.minScroll,
    setMinHeight: env.setMinHeight,
  };
  /** いま付けている最低の高さ（同じ値で何度も付け直さないため） */
  let minHeight: number | null = null;
  const applyMinHeight = (px: number | null) => {
    if (px === minHeight) return;
    minHeight = px;
    e.setMinHeight?.(px);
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
  /** 戻す先：キーボードが出ているあいだは一覧の先頭より上には戻さない。閉じたら押す前の位置 */
  const target = (): number | null => {
    if (saved === null) return null;
    return keyboardOpen() ? Math.max(saved, Math.round(e.minScroll?.() ?? 0)) : saved;
  };
  const restore = () => {
    const y = target();
    if (y !== null && e.scrollY() !== y) e.scrollTo(0, y);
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
    // 入力欄を使っていてキーボードが出ているあいだは、一覧の先頭まで届く長さをページに持たせる（スクロールで戻す前に）
    applyMinHeight(inset > 0 && saved !== null ? Math.round((e.minScroll?.() ?? 0) + e.innerHeight()) : null);
    dock.style.transform = inset > 0 ? `translateY(${-inset}px)` : '';
    // キーボードが出ているあいだは、入力欄の下の空白（ホームバーの分）を詰める（styles.css の .dock.kb-open）
    dock.classList.toggle('kb-open', inset > 0);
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
    // （キーボードで一覧の先頭まで動かした分は、押す前の位置として覚え直さない）
    if (saved !== null && !guard && !awaiting && e.scrollY() !== target()) saved = e.scrollY();
  };

  dock.addEventListener('touchstart', onPress, { capture: true, passive: true });
  dock.addEventListener('pointerdown', onPress, { capture: true });
  dock.addEventListener('focusin', onFocusIn);
  dock.addEventListener('focusout', onFocusOut);
  vv.addEventListener('resize', onResize);
  vv.addEventListener('scroll', onScroll);
  if (real) window.addEventListener('scroll', onScroll, { passive: true });

  return () => {
    dock.removeEventListener('touchstart', onPress, { capture: true });
    dock.removeEventListener('pointerdown', onPress, { capture: true });
    dock.removeEventListener('focusin', onFocusIn);
    dock.removeEventListener('focusout', onFocusOut);
    vv.removeEventListener('resize', onResize);
    vv.removeEventListener('scroll', onScroll);
    if (real) window.removeEventListener('scroll', onScroll);
    window.clearTimeout(guardTimer);
    window.clearTimeout(clearTimer);
    window.clearTimeout(awaitTimer);
    timers.forEach((t) => window.clearTimeout(t));
    dock.style.transform = '';
    dock.classList.remove('kb-open');
    applyMinHeight(null);
  };
}

/**
 * 下から出るシート（.sheet。画面の下に固定）のキーボード対策（2026-12-02 の不具合：タグのシートの欄がキーボードに隠れた）。
 * シートの中の文字の欄を使っているあいだ、キーボードの高さだけシートを上へ動かし、見えている範囲に収まる高さにする（中でスクロール）。
 * キーボードが閉じたら元に戻す。visualViewport が無いブラウザでは何もしない。テストでは env に作り物を渡す
 */
export function installSheetKeyboardFix(env: { visualViewport?: KeyboardEnv['visualViewport']; innerHeight?: () => number } = {}): () => void {
  const vv = env.visualViewport ?? window.visualViewport;
  if (!vv) return () => {};
  const innerHeight = env.innerHeight ?? (() => window.innerHeight);
  /** 上の余白（シートが画面の上端にくっつかないように） */
  const TOP_GAP = 12;
  const isTextField = (el: EventTarget | null): el is HTMLElement =>
    el instanceof HTMLTextAreaElement ||
    (el instanceof HTMLInputElement && !['button', 'checkbox', 'radio', 'submit', 'reset', 'file', 'range', 'color'].includes(el.type));
  /** 動かす対象のシート（シートの中の文字の欄を最後に使ったもの） */
  let active: HTMLElement | null = null;
  /** いま動かしているシート */
  let moved: HTMLElement | null = null;

  const reset = () => {
    if (!moved) return;
    moved.style.transform = '';
    moved.style.maxHeight = '';
    moved.classList.remove('kb-open');
    moved = null;
  };
  const place = () => {
    // いまフォーカスのある文字の欄からも、対象のシートを決める（focusin が届かない場合に備えて）
    const focused = document.activeElement;
    if (isTextField(focused)) active = focused.closest<HTMLElement>('.sheet');
    const inset = keyboardInset(innerHeight(), vv.height, vv.offsetTop);
    if (inset <= 0) {
      reset();
      active = null; // キーボードが閉じたら、次に欄を押すまで動かさない
      return;
    }
    if (!active || !active.isConnected) {
      reset();
      return;
    }
    if (moved && moved !== active) reset();
    moved = active;
    active.style.transform = `translateY(${-inset}px)`;
    active.style.maxHeight = `${Math.max(0, Math.round(vv.height - TOP_GAP))}px`;
    active.classList.add('kb-open');
  };
  const onFocusIn = (e: FocusEvent) => {
    if (!isTextField(e.target)) return; // ボタンへ移っただけなら、そのまま
    active = (e.target as HTMLElement).closest<HTMLElement>('.sheet');
    place();
  };
  document.addEventListener('focusin', onFocusIn);
  vv.addEventListener('resize', place);
  vv.addEventListener('scroll', place);
  return () => {
    document.removeEventListener('focusin', onFocusIn);
    vv.removeEventListener('resize', place);
    vv.removeEventListener('scroll', place);
    reset();
    active = null;
  };
}
