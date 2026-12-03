// 完了したときの動き（32章 案A ていねい）。動きを減らす設定の端末では呼ばない（main.ts が判断する）。
// - 行を包む要素（.row-wrap）の高さを縮める（単発の完了・右スワイプ）
// - 新しい位置に移った行を、一瞬だけ分野の色でにじませる（またやる）

/** 縮む時間（ms） */
export const COLLAPSE_MS = 240;
/** スワイプで行が横へ抜ける時間（ms。styles.css の .row.swipe-out と合わせる。33章） */
export const SLIDE_MS = 180;

/**
 * スワイプが決まったとき：行を指の向きのまま画面の外へ抜き、後ろの印を動かす（右＝チェックが弾む、左＝矢印が回る）。
 * 抜け終わったら resolve する（33章 案1）
 */
export function slideOut(row: HTMLElement, dir: 1 | -1): Promise<void> {
  const wrap = row.closest('.row-wrap') ?? row.parentElement;
  wrap?.querySelector(dir > 0 ? '.row-bg.once' : '.row-bg.repeat')?.classList.add(dir > 0 ? 'pop' : 'spin');
  row.classList.add('swipe-out');
  row.style.transform = `translateX(${dir * window.innerWidth}px)`;
  return new Promise((resolve) => window.setTimeout(resolve, SLIDE_MS));
}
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

/** 星の演出が光り終わるまでの目安（ms）。これを過ぎたら要素を必ず取り除く */
export const SPARKLE_MS = 1000;
/** 右スワイプで、行が抜けてから縮み始めるまで待つ時間（ms。星が出始めてから縮むように。37章） */
export const SPARKLE_LEAD_MS = 160;
const GOLD = '#f2b632';
const GOLD_LIGHT = '#ffd76a';
const STAR_SVG =
  '<svg viewBox="0 0 24 24" width="100%" height="100%" focusable="false"><path fill="currentColor" d="M12 0c.9 6.6 4.5 10.6 12 12-7.5 1.4-11.1 5.4-12 12-.9-6.6-4.5-10.6-12-12C7.5 10.6 11.1 6.6 12 0z"/></svg>';

function makeStar(kind: 'burst' | 'sparkle', x: number, y: number, size: number, color: string): HTMLElement {
  const el = document.createElement('span');
  el.className = 'fx-star';
  el.dataset.fx = kind;
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = STAR_SVG;
  el.style.left = `${x - size / 2}px`;
  el.style.top = `${y - size / 2}px`;
  el.style.width = el.style.height = `${size}px`;
  el.style.color = color;
  document.body.append(el);
  return el;
}

/**
 * 完了したときの星の演出（37章 案C）：from（後ろの印やチェック）から小さな星10個が弾けて飛び、
 * 少し遅れて行のあたりに金色の星5個がキラキラ光る。飾りなので押せない・読み上げない。動きを減らす設定では呼ばない（main.ts が判断する）
 */
export function celebrate(row: HTMLElement, from: Element | null): void {
  if (typeof document.body.animate !== 'function') return;
  const wrap = (row.closest('.row-wrap') as HTMLElement | null) ?? row;
  const area = wrap.getBoundingClientRect();
  const o = (from ?? row).getBoundingClientRect();
  const cx = o.left + o.width / 2;
  const cy = o.top + o.height / 2;
  const line = getComputedStyle(row).getPropertyValue('--c-line').trim() || GOLD;
  const stars: HTMLElement[] = [];
  // 弾ける星：中心から放射状に飛び、回りながら小さくなって消える
  for (let k = 0; k < 10; k++) {
    const el = makeStar('burst', cx, cy, 14, k % 3 === 1 ? line : GOLD);
    stars.push(el);
    const ang = (Math.PI * 2 * k) / 10 + Math.random() * 0.5;
    const dist = 26 + Math.random() * 22;
    const rot = Math.random() * 180 - 90;
    el.animate(
      [
        { transform: 'translate(0, 0) scale(.6) rotate(0deg)', opacity: 1 },
        { transform: `translate(${Math.cos(ang) * dist * 0.75}px, ${Math.sin(ang) * dist * 0.75}px) scale(1.1) rotate(${rot * 0.7}deg)`, opacity: 1, offset: 0.45 },
        { transform: `translate(${Math.cos(ang) * dist}px, ${Math.sin(ang) * dist + 6}px) scale(.3) rotate(${rot}deg)`, opacity: 0 },
      ],
      { duration: 560, easing: 'cubic-bezier(.15,.7,.3,1)', fill: 'forwards' },
    ).onfinish = () => el.remove();
  }
  // キラキラ：行のあたりに、ずれながら光っては消える
  for (let k = 0; k < 5; k++) {
    const size = 10 + Math.random() * 10;
    const x = area.left + 12 + Math.random() * Math.max(0, area.width - 24);
    const y = area.top + 4 + Math.random() * Math.max(0, area.height - 8);
    const el = makeStar('sparkle', x, y, size, k % 4 === 0 ? GOLD_LIGHT : GOLD);
    stars.push(el);
    el.animate(
      [
        { transform: 'scale(0) rotate(-45deg)', opacity: 0 },
        { transform: 'scale(1.15) rotate(0deg)', opacity: 1, offset: 0.4 },
        { transform: 'scale(.9) rotate(20deg)', opacity: 0.9, offset: 0.6 },
        { transform: 'scale(0) rotate(45deg)', opacity: 0 },
      ],
      { duration: 420, delay: 220 + k * 45 + Math.random() * 60, easing: 'ease-out', fill: 'both' },
    ).onfinish = () => el.remove();
  }
  // 画面が隠れて動きが止まっても、星が残らないように
  window.setTimeout(() => stars.forEach((el) => el.remove()), SPARKLE_MS);
}

/** やらないことに印を付けたときの動きの時間（ms。styles.css の avoid-pop・avoid-count と合わせる。41章） */
export const AVOIDED_MS = 600;

/** やらないことに印を付けたとき：四角を弾ませて✓を描き、「今週 N日」を小さく跳ねさせる（41章 案B。星は celebrate） */
export function markAvoided(row: HTMLElement): void {
  row.classList.remove('avoided');
  void row.offsetWidth; // 続けて呼ばれても、もう一度始まるように
  row.classList.add('avoided');
  window.setTimeout(() => row.classList.remove('avoided'), AVOIDED_MS + 50);
}

/** 新しい位置に移った行を、一瞬だけにじませる */
export function markArrived(row: HTMLElement | null): void {
  if (!row) return;
  row.classList.remove('arrived');
  void row.offsetWidth; // 続けて呼ばれても、もう一度始まるように
  row.classList.add('arrived');
  window.setTimeout(() => row.classList.remove('arrived'), ARRIVED_MS + 50);
}
