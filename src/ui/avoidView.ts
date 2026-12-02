// やらないことの一覧・行のシート・編集シート（要件 A-1〜A-8）。「やらないこと」のタブのときだけ、一覧の所に出す。
// 色は使わず、墨色とアイコンで示す（要件 A-5）。数えるのは「やらなかった日」だけ（要件 A-6）。
import { installLongPress } from './longPress';
import { avoidDaysThisWeek, isAvoidedToday } from '../domain/avoids';
import type { AppState, Avoid } from '../domain/types';
import { icons } from './icons';

export interface AvoidHandlers {
  toggle(avoid: Avoid): void;
  graduate(avoid: Avoid): void;
  restore(avoid: Avoid): void;
  edit(avoid: Avoid, title: string): void;
  /** シェアに出すか（要件 S-8・A-8） */
  setShare(avoid: Avoid, share: boolean): void;
  remove(avoid: Avoid): void;
  /** シートを開く前に（前のトーストを消すなど） */
  onOpenSheet(): void;
}

/** 利用者が書いた文字を HTML に埋め込むときは必ずこれを通す */
function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}

export function createAvoidView(root: HTMLElement, behind: HTMLElement, handlers: AvoidHandlers) {
  let current: AppState | null = null;
  /** 「卒業したこと」を開いているか。記録しない（読み直すと畳む） */
  let graduatedOpen = false;

  const find = (id: string | undefined) => current?.avoids.find((a) => a.id === id);

  // 行の長押しで、シートを通さずに編集を開く（26章）。□の上でも開き、今日の印は変えない（決めごと D。印のタップは longPress.ts が打ち消す）
  installLongPress(root, '[data-testid="avoid-row"]', (row) => {
    const a = find(row.dataset.id);
    if (!a) return;
    handlers.onOpenSheet();
    openAvoidEdit(a, behind, handlers);
  });

  root.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const check = t.closest<HTMLElement>('[data-testid="avoid-check"]');
    if (check) {
      const a = find(check.closest<HTMLElement>('[data-testid="avoid-row"]')?.dataset.id);
      if (a) handlers.toggle(a);
      return;
    }
    const restore = t.closest<HTMLElement>('[data-testid="avoid-restore"]');
    if (restore) {
      const a = find(restore.dataset.id);
      if (a) handlers.restore(a);
      return;
    }
    if (t.closest('[data-testid="avoid-graduated-toggle"]')) {
      graduatedOpen = !graduatedOpen;
      if (current) view.render(current, new Date());
      root.querySelector<HTMLElement>('[data-testid="avoid-graduated-toggle"]')?.focus();
      return;
    }
    const row = t.closest<HTMLElement>('[data-testid="avoid-row"]');
    const a = find(row?.dataset.id);
    if (a) {
      handlers.onOpenSheet();
      openAvoidSheet(a, behind, handlers);
    }
  });

  const view = {
    render(state: AppState, now: Date) {
      current = state;
      if (state.prefs.area !== 'avoid') {
        root.hidden = true;
        root.innerHTML = '';
        return;
      }
      root.hidden = false;
      const p = state.prefs;
      const active = state.avoids.filter((a) => !a.graduatedAt);
      const graduated = state.avoids.filter((a) => a.graduatedAt);
      const rows = active
        .map((a) => {
          const title = esc(a.title);
          const on = isAvoidedToday(a, now, p.dayStartHour);
          return `<div class="row-wrap"><div class="row av" data-testid="avoid-row" data-id="${esc(a.id)}">
            <button type="button" class="check${on ? ' on' : ''}" data-testid="avoid-check" aria-pressed="${on}" aria-label="「${title}」を今日はやらなかった"><i>${on ? icons.check(14) : ''}</i></button>
            <button type="button" class="body" data-testid="avoid-open" aria-label="「${title}」の卒業・編集"><span class="title">${title}</span><span class="meta"><span data-testid="avoid-week">今週 ${avoidDaysThisWeek(a, now, p.dayStartHour, p.weekStart)}日</span></span></button>
          </div></div>`;
        })
        .join('');
      const empty =
        active.length === 0
          ? `<p class="empty" data-testid="avoid-empty">やめたいことを1つ書いてみよう<small>やらなかった日に、左の四角を押して印を付けます</small></p>`
          : '';
      const grad =
        graduated.length === 0
          ? ''
          : `<div class="later avoid-graduated"><button type="button" class="later-toggle" data-testid="avoid-graduated-toggle" aria-expanded="${graduatedOpen}" aria-controls="avoid-graduated">${
              graduatedOpen ? icons.down(14) : icons.chevron(14)
            }<span>卒業したこと（${graduated.length}）</span></button><div id="avoid-graduated"${graduatedOpen ? '' : ' hidden'}>${
              graduatedOpen
                ? graduated
                    .map(
                      (a) =>
                        `<div class="graduated-row" data-testid="avoid-graduated-row"><span>${esc(a.title)}</span><button type="button" class="tb" data-testid="avoid-restore" data-id="${esc(a.id)}" aria-label="「${esc(a.title)}」を一覧に戻す">戻す</button></div>`,
                    )
                    .join('')
                : ''
            }</div></div>`;
      root.innerHTML = `<div class="avoid-list" data-testid="avoid-list">${rows}${empty}${grad}</div><p class="local-note">${icons.lock()}データはこの端末の中だけに保存され、外部には送信されません</p>`;
    },
  };
  return view;
}

/** 行を押したときのシート：卒業／編集する／やめる */
function openAvoidSheet(avoid: Avoid, behind: HTMLElement, handlers: AvoidHandlers): void {
  behind.inert = true;
  const shade = document.createElement('div');
  shade.className = 'shade';
  const sheet = document.createElement('div');
  sheet.className = 'sheet';
  sheet.dataset.testid = 'avoid-sheet';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  const title = document.createElement('h2');
  title.textContent = `「${avoid.title}」`;
  sheet.setAttribute('aria-label', title.textContent);
  sheet.append(title);

  const button = (testid: string, label: string, note: string, cls: string, run: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.dataset.testid = testid;
    if (cls === 'choice') {
      b.innerHTML = '<b></b><small></small>';
      (b.querySelector('b') as HTMLElement).textContent = label;
      (b.querySelector('small') as HTMLElement).textContent = note;
    } else {
      b.innerHTML = testid === 'avoid-edit' ? `${icons.pencil()}<span></span>` : '<span></span>';
      (b.querySelector('span') as HTMLElement).textContent = label;
    }
    b.addEventListener('click', () => {
      close();
      run();
    });
    sheet.append(b);
    return b;
  };
  const first = button('avoid-graduate', '卒業', 'もう登録しておかなくても大丈夫。一覧から外す', 'choice', () => handlers.graduate(avoid));
  button('avoid-edit', '編集する', '', 'edit-row', () => openAvoidEdit(avoid, behind, handlers));
  button('avoid-sheet-cancel', 'やめる', '', 'edit-row', () => {});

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
  first.focus();
}

/** 編集シート：名前の変更と削除 */
function openAvoidEdit(avoid: Avoid, behind: HTMLElement, handlers: AvoidHandlers): void {
  behind.inert = true;
  const shade = document.createElement('div');
  shade.className = 'shade';
  const sheet = document.createElement('div');
  sheet.className = 'sheet detail';
  sheet.dataset.testid = 'avoid-edit-view';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-label', 'やらないことの編集');
  sheet.innerHTML = `
    <div class="sheet-head"><h2>編集</h2><button type="button" class="close-btn" data-testid="avoid-edit-close" aria-label="閉じる">×</button></div>
    <label class="field"><span>やめたいこと</span><input type="text" data-testid="avoid-edit-title" autocomplete="off"></label>
    <label class="check-field"><input type="checkbox" data-testid="avoid-edit-share"><span>シェアに出す<small>「今日やったことをシェア」の確認画面で、最初から✓を付けます</small></span></label>
    <button type="button" class="primary" data-testid="avoid-edit-save">保存</button>
    <button type="button" class="danger-link" data-testid="avoid-edit-delete">この項目を削除</button>`;
  const input = sheet.querySelector('[data-testid="avoid-edit-title"]') as HTMLInputElement;
  const save = sheet.querySelector('[data-testid="avoid-edit-save"]') as HTMLButtonElement;
  input.value = avoid.title; // 文字は value で入れる（HTML として解釈させないため）
  const share = sheet.querySelector('[data-testid="avoid-edit-share"]') as HTMLInputElement;
  share.checked = avoid.share === true; // 要件 A-8。初期値は出さない
  const paint = () => {
    save.disabled = input.value.trim() === '';
  };
  input.addEventListener('input', paint);
  // 書き換えた状態では、背景のタップや Escape では閉じない（×では閉じる）
  const isDirty = () => input.value !== avoid.title || share.checked !== (avoid.share === true);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && !isDirty()) close();
  };
  function close() {
    behind.inert = false;
    shade.remove();
    sheet.remove();
    document.removeEventListener('keydown', onKey);
  }
  save.addEventListener('click', () => {
    if (save.disabled) return;
    close();
    if (input.value.trim() !== avoid.title) handlers.edit(avoid, input.value);
    if (share.checked !== (avoid.share === true)) handlers.setShare(avoid, share.checked);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) save.click();
  });
  sheet.querySelector('[data-testid="avoid-edit-delete"]')!.addEventListener('click', () => {
    close();
    handlers.remove(avoid);
  });
  sheet.querySelector('[data-testid="avoid-edit-close"]')!.addEventListener('click', close);
  shade.addEventListener('click', () => {
    if (!isDirty()) close();
  });
  document.addEventListener('keydown', onKey);
  paint();
  document.body.append(shade, sheet);
  input.focus();
}
