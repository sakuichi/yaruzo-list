// タグの整理（要件 E-10・L-9。27章）。設定から全画面で開く。使っているタグを件数つきで並べ、
// 押すとシートで「名前を変える」「お気に入りにする／外す」「このタグを外す」。
import { cleanTag, countTags } from '../domain/tags';
import type { AppState } from '../domain/types';
import { icons } from './icons';

export interface TagManagerHandlers {
  rename(from: string, to: string): void;
  remove(tag: string): void;
  toggleFavorite(tag: string): void;
}

export interface TagManagerView {
  render(state: AppState): void;
  close(): void;
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}

export function openTagManager(behind: HTMLElement, handlers: TagManagerHandlers, onClose: () => void): TagManagerView {
  let state: AppState | null = null;
  behind.inert = true;
  const view = document.createElement('div');
  view.className = 'settings tag-manager';
  view.dataset.testid = 'tag-manager';
  view.setAttribute('role', 'dialog');
  view.setAttribute('aria-modal', 'true');
  view.setAttribute('aria-label', 'タグの整理');
  view.innerHTML = `
    <div class="bar"><h2>タグの整理</h2><button type="button" data-testid="tag-manager-close" aria-label="タグの整理を閉じる">×</button></div>
    <p class="note">タグを押すと、名前を変える・お気に入りにする・外すができます。名前を変えると、付いているすべての項目で変わります。</p>
    <div class="group tag-list"></div>`;
  const list = view.querySelector('.tag-list') as HTMLElement;

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && !document.querySelector('[data-testid="tag-sheet"]')) close();
  };
  function close() {
    behind.inert = false;
    view.remove();
    document.removeEventListener('keydown', onKey);
    onClose();
  }
  view.querySelector('[data-testid="tag-manager-close"]')!.addEventListener('click', close);
  list.addEventListener('click', (e) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-testid="tag-row"]');
    if (row && state) openTagSheet(row.dataset.tag as string, state, view, handlers);
  });
  document.addEventListener('keydown', onKey);
  document.body.append(view);
  (view.querySelector('[data-testid="tag-manager-close"]') as HTMLButtonElement).focus();

  return {
    close,
    render(next) {
      state = next;
      const counts = countTags(next.items);
      // どの項目にも付いていないお気に入りも「0件」で出す（外せるように）
      const favs = next.prefs.favoriteTags;
      const rows = [...counts, ...favs.filter((t) => !counts.some((c) => c.tag === t)).map((tag) => ({ tag, count: 0 }))];
      list.innerHTML =
        rows.length === 0
          ? '<p class="empty" data-testid="tag-manager-empty">まだタグがありません</p>'
          : rows
              .map(
                (r) =>
                  `<button type="button" class="link-row tag-row" data-testid="tag-row" data-tag="${esc(r.tag)}"><span class="name" data-testid="tag-row-name">#${esc(r.tag)}</span>${
                    favs.includes(r.tag) ? '<span class="fav" data-testid="tag-row-fav" role="img" aria-label="お気に入り">★</span>' : ''
                  }<span class="count" data-testid="tag-row-count">${r.count}件</span><span class="chev">${icons.chevron()}</span></button>`,
              )
              .join('');
    },
  };
}

/** タグのシート：名前を変える・お気に入り・外す */
function openTagSheet(tag: string, state: AppState, behind: HTMLElement, handlers: TagManagerHandlers): void {
  behind.inert = true;
  const shade = document.createElement('div');
  shade.className = 'shade';
  const sheet = document.createElement('div');
  sheet.className = 'sheet detail tag-sheet';
  sheet.dataset.testid = 'tag-sheet';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-label', `#${tag}`);
  const fav = state.prefs.favoriteTags.includes(tag);
  sheet.innerHTML = `
    <div class="sheet-head"><h2></h2><button type="button" class="close-btn" data-testid="tag-sheet-close" aria-label="閉じる">×</button></div>
    <label class="field"><span>名前</span><input type="text" data-testid="tag-rename-input" autocomplete="off"></label>
    <button type="button" class="primary" data-testid="tag-rename-save">名前を変える</button>
    <button type="button" class="edit-row" data-testid="tag-fav-toggle">${fav ? 'お気に入りから外す' : 'お気に入りにする'}</button>
    <button type="button" class="danger-link" data-testid="tag-delete">このタグを外す</button>
    <button type="button" class="quiet-row" data-testid="tag-sheet-cancel">やめる</button>`;
  (sheet.querySelector('h2') as HTMLElement).textContent = `#${tag}`;
  const input = sheet.querySelector('[data-testid="tag-rename-input"]') as HTMLInputElement;
  /** すでにあるタグの名前にしたときだけ出す注記（無いときは要素ごと置かない） */
  let note: HTMLElement | null = null;
  const save = sheet.querySelector('[data-testid="tag-rename-save"]') as HTMLButtonElement;
  input.value = tag;
  const others = new Set(countTags(state.items).map((c) => c.tag).filter((t) => t !== tag));
  const paint = () => {
    const next = cleanTag(input.value);
    save.disabled = next === '' || next === tag;
    const merge = next !== '' && next !== tag && others.has(next);
    if (!merge) {
      note?.remove();
      note = null;
      return;
    }
    if (!note) {
      note = document.createElement('p');
      note.className = 'hint merge-note';
      note.dataset.testid = 'tag-merge-note';
      note.setAttribute('role', 'status');
      save.before(note);
    }
    note.textContent = `#${next} とまとめます`;
  };
  input.addEventListener('input', paint);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
  };
  function close() {
    behind.inert = false;
    shade.remove();
    sheet.remove();
    document.removeEventListener('keydown', onKey);
  }
  save.addEventListener('click', () => {
    if (save.disabled) return;
    const to = cleanTag(input.value);
    close();
    handlers.rename(tag, to);
  });
  sheet.querySelector('[data-testid="tag-fav-toggle"]')!.addEventListener('click', () => {
    close();
    handlers.toggleFavorite(tag);
  });
  sheet.querySelector('[data-testid="tag-delete"]')!.addEventListener('click', () => {
    close();
    handlers.remove(tag);
  });
  sheet.querySelector('[data-testid="tag-sheet-cancel"]')!.addEventListener('click', close);
  sheet.querySelector('[data-testid="tag-sheet-close"]')!.addEventListener('click', close);
  shade.addEventListener('click', close);
  document.addEventListener('keydown', onKey);
  paint();
  document.body.append(shade, sheet);
  input.focus({ preventScroll: true });
}
