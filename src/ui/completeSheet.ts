// 完了シート（要件 D-1・D-2）。丸いチェックや行をタップしたときに下から出る。
// 前回この項目で選んだ方を濃く塗って示す。「編集する」で編集画面へ（削除は編集画面にある）。
import type { CompleteKind, Item } from '../domain/types';
import { icons } from './icons';

export interface SheetHandlers {
  onComplete(kind: CompleteKind): void;
  onEdit(): void;
}

/** behind：シートの後ろにある画面。開いている間は操作できないようにする（二重に開くのを防ぐ） */
export function openCompleteSheet(item: Item, behind: HTMLElement, handlers: SheetHandlers): void {
  behind.inert = true;
  const shade = document.createElement('div');
  shade.className = 'shade';
  const sheet = document.createElement('div');
  sheet.className = 'sheet';
  sheet.dataset.testid = 'complete-sheet';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');

  const picked: CompleteKind = item.lastCompleteKind ?? 'once';
  const title = document.createElement('h2');
  title.textContent = `「${item.title}」やりましたね`;
  sheet.setAttribute('aria-label', title.textContent);

  const choice = (kind: CompleteKind, label: string, note: string) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'choice' + (kind === picked ? ' pick' : '');
    b.dataset.testid = kind === 'once' ? 'complete-once' : 'complete-repeat';
    b.innerHTML = `<b></b><small></small>`;
    (b.querySelector('b') as HTMLElement).textContent = label;
    (b.querySelector('small') as HTMLElement).textContent = note + (kind === item.lastCompleteKind ? '（前回もこちら）' : '');
    b.addEventListener('click', () => {
      close();
      handlers.onComplete(kind);
    });
    return b;
  };

  // 「編集する」は横いっぱいのボタン（小さな文字だと押しづらかったため）。完了と区別できるよう薄い灰色にする
  const edit = document.createElement('button');
  edit.type = 'button';
  edit.className = 'edit-row';
  edit.dataset.testid = 'complete-edit';
  edit.innerHTML = `${icons.pencil()}<span>編集する</span>`;
  edit.addEventListener('click', () => {
    close();
    handlers.onEdit();
  });
  const onceBtn = choice('once', '完了', 'リストから外す');
  sheet.append(title, onceBtn, choice('repeat', 'またやる', 'リストに残す'), edit);

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
  };
  function close() {
    behind.inert = false;
    shade.remove();
    sheet.remove();
    document.removeEventListener('keydown', onKey);
  }
  shade.addEventListener('click', close);
  document.addEventListener('keydown', onKey);
  document.body.append(shade, sheet);
  (sheet.querySelector('.choice.pick') as HTMLButtonElement | null)?.focus();
}
