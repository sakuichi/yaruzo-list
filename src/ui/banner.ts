// あいさつの帯（要件 V-5）。その日初めて開いたとき、いちばん上に出して数秒で消す。押すとすぐ消える。画面はふさがない。
/** 新しく届いたスタンプ（31章） */
export interface BannerStamp {
  name: string;
  color: string;
  svg: string;
}

export interface Banner {
  show(message: { text: string; sub: string; stamp?: BannerStamp }): void;
  hide(): void;
}

/** 消えるまでの時間（2026-11-30 の案1） */
export const BANNER_MS = 5000;

export function createBanner(root: HTMLElement): Banner {
  let timer: number | undefined;
  root.classList.add('banner-slot');

  const hide = () => {
    window.clearTimeout(timer);
    root.replaceChildren();
  };

  return {
    show({ text, sub, stamp }) {
      hide();
      const el = document.createElement('div');
      el.className = 'greeting';
      el.dataset.testid = 'greeting-banner';
      el.setAttribute('role', 'status'); // 読み上げ機能には「お知らせ」として伝える
      const t = document.createElement('span');
      t.className = 'greeting-text';
      t.dataset.testid = 'greeting-text';
      t.textContent = text;
      const s = document.createElement('span');
      s.className = 'greeting-sub';
      s.dataset.testid = 'greeting-sub';
      s.textContent = sub;
      el.append(t, s);
      // その日、通算の開いた日数が節目に届いたら、新しいスタンプを知らせる（31章）
      if (stamp) {
        const st = document.createElement('span');
        st.className = 'greeting-stamp';
        st.dataset.testid = 'greeting-stamp';
        st.innerHTML = stamp.svg;
        (st.firstElementChild as HTMLElement | null)?.setAttribute('style', `color:${stamp.color}`);
        st.append(`新しいスタンプ「${stamp.name}」が届きました`);
        el.append(st);
      }
      el.addEventListener('click', hide);
      root.append(el);
      timer = window.setTimeout(hide, BANNER_MS);
    },
    hide,
  };
}
