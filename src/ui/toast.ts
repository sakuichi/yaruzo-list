// トースト。「元に戻す」付きで数秒表示する。新しいトーストが出たら前のものは置き換える。
const SHOW_MS = 5000;

export interface Toast {
  show(message: string, onUndo?: () => void): void;
  hide(): void;
  /** 「元に戻す」付きのトーストだけを閉じる（戻す先が無くなったとき用） */
  hideUndo(): void;
}

export function createToast(root: HTMLElement): Toast {
  let el: HTMLElement | null = null;
  let hasUndo = false;
  let timer: number | undefined;

  const hide = () => {
    window.clearTimeout(timer);
    el?.remove();
    el = null;
    hasUndo = false;
  };

  return {
    hide,
    hideUndo() {
      if (hasUndo) hide();
    },
    show(message, onUndo) {
      hide();
      el = document.createElement('div');
      el.className = 'toast';
      el.dataset.testid = 'toast';
      el.setAttribute('role', 'status');
      const text = document.createElement('span');
      text.textContent = message;
      el.append(text);
      if (onUndo) {
        hasUndo = true;
        const undo = document.createElement('button');
        undo.type = 'button';
        undo.dataset.testid = 'toast-undo';
        undo.textContent = '元に戻す';
        undo.addEventListener('click', () => {
          hide();
          onUndo();
        });
        el.append(undo);
      }
      root.append(el);
      timer = window.setTimeout(hide, SHOW_MS);
    },
  };
}
