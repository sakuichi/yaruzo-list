// 完了したときの動き（32章 案A ていねい）。動きを減らす設定の端末では呼ばない（main.ts が判断する）。
// - 行を包む要素（.row-wrap）の高さを縮める（単発の完了・右スワイプ）
// - 新しい位置に移った行を、一瞬だけ分野の色でにじませる（またやる）

/** 縮む時間（ms） */
export const COLLAPSE_MS = 240;
/** にじむ時間（ms。styles.css の row-arrived と合わせる） */
export const ARRIVED_MS = 600;

/** 行を包む要素の高さを縮めて、終わったら resolve する（Web Animations が無い環境ではすぐ） */
export function collapseRow(row: HTMLElement): Promise<void> {
  const wrap = (row.closest('.row-wrap') as HTMLElement | null) ?? row;
  if (typeof wrap.animate !== 'function') return Promise.resolve();
  const h = wrap.offsetHeight;
  const anim = wrap.animate(
    [
      { height: `${h}px`, marginBottom: getComputedStyle(wrap).marginBottom, opacity: 1 },
      { height: '0px', marginBottom: '0px', opacity: 0 },
    ],
    { duration: COLLAPSE_MS, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' },
  );
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    anim.onfinish = finish;
    anim.oncancel = finish;
    // 画面が隠れていて動きが止まったときにも、保存が遅れすぎないように
    window.setTimeout(finish, COLLAPSE_MS + 200);
  });
}

/** 新しい位置に移った行を、一瞬だけにじませる */
export function markArrived(row: HTMLElement | null): void {
  if (!row) return;
  row.classList.remove('arrived');
  void row.offsetWidth; // 続けて呼ばれても、もう一度始まるように
  row.classList.add('arrived');
  window.setTimeout(() => row.classList.remove('arrived'), ARRIVED_MS + 50);
}
