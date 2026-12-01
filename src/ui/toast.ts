// トースト。「元に戻す」付きで数秒表示する。新しいトーストが出たら前のものは置き換える。
import { icons } from './icons';

const SHOW_MS = 5000;

/** 完了のトーストの📷（要件 P-1 ①。20章の案C）。押してもトーストは消さない */
export interface ToastPhoto {
  onClick(): void;
}

export interface Toast {
  show(message: string, onUndo?: () => void, photo?: ToastPhoto): void;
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
    show(message, onUndo, photo) {
      hide();
      el = document.createElement('div');
      el.className = 'toast';
      el.dataset.testid = 'toast';
      el.setAttribute('role', 'status');
      const text = document.createElement('span');
      text.textContent = message;
      el.append(text);
      if (photo) {
        // 「元に戻す」の左に置く。選択画面を開くので、押してもトーストは消さない
        const cam = document.createElement('button');
        cam.type = 'button';
        cam.className = 'toast-cam';
        cam.dataset.testid = 'toast-photo';
        cam.setAttribute('aria-label', '写真を付ける');
        cam.innerHTML = icons.camera(20);
        cam.addEventListener('click', () => photo.onClick());
        el.append(cam);
      }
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
