// 完了シート（要件 D-1・D-2）。丸いチェックや行をタップしたときに下から出る。
// 前回この項目で選んだ方を濃く塗って示す。編集画面は段階1-2で作る。
import type { CompleteKind, Item } from '../domain/types';

export interface SheetHandlers {
  onComplete(kind: CompleteKind): void;
  onDelete(): void;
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

  const minor = document.createElement('div');
  minor.className = 'minor';
  const edit = document.createElement('button');
  edit.type = 'button';
  edit.dataset.testid = 'complete-edit';
  edit.textContent = '編集する';
  edit.disabled = true;
  edit.title = '編集は次の段階で使えるようになります';
  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'danger';
  del.dataset.testid = 'complete-delete';
  del.textContent = 'この項目を削除';
  del.addEventListener('click', () => {
    close();
    handlers.onDelete();
  });
  minor.append(edit, del);

  const onceBtn = choice('once', '完了', 'リストから外す');
  sheet.append(title, onceBtn, choice('repeat', 'またやる', 'リストに残す'), minor);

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
