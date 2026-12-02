// 「おまかせで1つ選ぶ」のシート（要件 L-10。25章）。「これはどう？」と1つ見せ、これにする／別のにする／やめる。
import { pickOne } from '../domain/omakase';
import type { Item } from '../domain/types';

export interface OmakaseHandlers {
  /** 「これにする」（シートを閉じたあと、いつもの完了シートを開く） */
  choose(item: Item): void;
}

/** 「最終 3日前」など（一覧の行と同じ書き方は呼び出し側から渡す） */
export type LastDoneLabel = (item: Item) => string;

export function openOmakaseSheet(
  behind: HTMLElement,
  candidates: Item[],
  now: Date,
  dayStartHour: number,
  lastDone: LastDoneLabel,
  handlers: OmakaseHandlers,
): void {
  behind.inert = true;
  const shade = document.createElement('div');
  shade.className = 'shade';
  const sheet = document.createElement('div');
  sheet.className = 'sheet omakase';
  sheet.dataset.testid = 'omakase-sheet';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-label', 'おまかせで1つ選ぶ');
  sheet.innerHTML = `
    <p class="ask">これはどう？</p>
    <div class="pick" data-pick>
      <h2 data-testid="omakase-title"></h2>
      <p class="meta" data-testid="omakase-meta"></p>
    </div>
    <p class="done" data-testid="omakase-done" hidden>ほかにはありません</p>
    <p class="empty" data-testid="omakase-empty" hidden>今の一覧には、今日できる項目がありません</p>
    <button type="button" class="primary" data-testid="omakase-choose">これにする</button>
    <button type="button" class="edit-row" data-testid="omakase-another">別のにする</button>
    <button type="button" class="edit-row" data-testid="omakase-restart" hidden>最初から選び直す</button>
    <button type="button" class="quiet-row" data-testid="omakase-cancel">やめる</button>`;
  const q = (id: string) => sheet.querySelector(`[data-testid="${id}"]`) as HTMLElement;
  const ask = sheet.querySelector('.ask') as HTMLElement;
  const pickEl = sheet.querySelector('[data-pick]') as HTMLElement;
  const title = q('omakase-title');
  const meta = q('omakase-meta');
  const choose = q('omakase-choose') as HTMLButtonElement;
  const another = q('omakase-another') as HTMLButtonElement;
  const restart = q('omakase-restart') as HTMLButtonElement;

  /** このシートで出した項目（閉じたら忘れる） */
  let shown: string[] = [];
  let currentItem: Item | null = null;

  const show = () => {
    currentItem = pickOne(candidates, shown, now, dayStartHour, Math.random);
    const empty = candidates.length === 0;
    const done = !empty && currentItem === null;
    ask.hidden = currentItem === null;
    pickEl.hidden = currentItem === null;
    choose.hidden = currentItem === null;
    another.hidden = currentItem === null;
    restart.hidden = !done;
    q('omakase-done').hidden = !done;
    q('omakase-empty').hidden = !empty;
    if (currentItem) {
      shown = [...shown, currentItem.id];
      title.textContent = currentItem.title; // 文字は textContent で入れる（HTML として解釈させないため）
      meta.textContent = `${currentItem.area === 'work' ? '仕事・学校' : 'プライベート'}・${lastDone(currentItem)}`;
      pickEl.className = `pick ${currentItem.area === 'work' ? 'wk' : 'pv'}`;
    }
  };
  /** 押したボタンが隠れたときは、次に押すボタンへフォーカスを移す（フォーカスが行き場を失わないように） */
  const showAndFocus = () => {
    show();
    (currentItem ? another : restart).focus();
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
  };
  function close() {
    behind.inert = false;
    shade.remove();
    sheet.remove();
    document.removeEventListener('keydown', onKey);
  }
  choose.addEventListener('click', () => {
    const item = currentItem;
    close();
    if (item) handlers.choose(item);
  });
  another.addEventListener('click', showAndFocus);
  restart.addEventListener('click', () => {
    shown = [];
    showAndFocus();
  });
  q('omakase-cancel').addEventListener('click', close);
  shade.addEventListener('click', close);
  document.addEventListener('keydown', onKey);
  show();
  document.body.append(shade, sheet);
  ((currentItem ? choose : q('omakase-cancel')) as HTMLElement).focus();
}
