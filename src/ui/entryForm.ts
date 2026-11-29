// 入力欄（ドック）：1件ずつの登録と、開閉（要件 E-1〜E-4、E-12）。
// 入力中の文字とフォーカスを保つため、作るのは最初の1回だけで、以後は表示の切り替えだけ行う。
import type { AppState, Area, Prefs, Size } from '../domain/types';
import { icons } from './icons';

export interface EntryHandlers {
  add(title: string, area: Area, size: Size): void;
  setPrefs(patch: Partial<Prefs>): void;
}

export function createEntryForm(root: HTMLElement, handlers: EntryHandlers) {
  let state: AppState | null = null;
  let size: Size = 'short';
  let area: Area = 'private';

  root.innerHTML = `
    <div class="dock" data-testid="dock">
      <div class="dock-inner">
        <div class="r1">
          <input type="text" data-testid="entry-title" placeholder="やりたいことを書く" aria-label="やりたいこと" enterkeyhint="done" autocomplete="off">
          <button type="button" class="add" data-testid="entry-add">追加</button>
          <button type="button" class="close" data-testid="dock-close" aria-label="入力欄を閉じる">${icons.down()}</button>
        </div>
        <div class="r2">
          <div class="seg" role="group" aria-label="時間">
            <button type="button" data-testid="entry-size-short" data-size="short">5分</button>
            <button type="button" data-testid="entry-size-long" data-size="long">時間</button>
          </div>
          <span class="area-group" hidden>
            <span class="label">分野</span>
            <span class="seg area" role="group" aria-label="分野">
              <button type="button" class="wk" data-testid="entry-area-work" data-area="work">${icons.bag(13)}仕事・学校</button>
              <button type="button" class="pv" data-testid="entry-area-private" data-area="private">${icons.home(13)}プライベート</button>
            </span>
          </span>
        </div>
      </div>
    </div>
    <button type="button" class="fab" data-testid="dock-open" aria-label="やりたいことを追加">${icons.plus()}</button>`;

  const dock = root.querySelector('.dock') as HTMLElement;
  const fab = root.querySelector('.fab') as HTMLButtonElement;
  const input = root.querySelector('input') as HTMLInputElement;
  const areaGroup = root.querySelector('.area-group') as HTMLElement;

  const paintToggles = () => {
    root.querySelectorAll<HTMLButtonElement>('button[data-size]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.size === size)));
    root.querySelectorAll<HTMLButtonElement>('button[data-area]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.area === area)));
  };

  const submit = () => {
    if (!state) return;
    const title = input.value.trim();
    if (title === '') return;
    const tab = state.prefs.area;
    handlers.add(title, tab === 'all' ? area : tab, size);
    input.value = '';
    input.focus();
  };

  root.querySelector('[data-testid="entry-add"]')!.addEventListener('click', submit);
  input.addEventListener('keydown', (e) => {
    // 日本語入力の変換確定の Enter では登録しない
    if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      submit();
    }
  });
  root.querySelectorAll<HTMLButtonElement>('button[data-size]').forEach((b) =>
    b.addEventListener('click', () => {
      size = b.dataset.size as Size;
      paintToggles();
    }),
  );
  root.querySelectorAll<HTMLButtonElement>('button[data-area]').forEach((b) =>
    b.addEventListener('click', () => {
      area = b.dataset.area as Area;
      paintToggles();
    }),
  );
  root.querySelector('[data-testid="dock-close"]')!.addEventListener('click', () => handlers.setPrefs({ dockOpen: false }));
  fab.addEventListener('click', () => {
    handlers.setPrefs({ dockOpen: true });
    input.focus();
  });

  return {
    render(next: AppState) {
      const first = state === null;
      const tabChanged = !first && state!.prefs.area !== next.prefs.area;
      state = next;
      if (first) {
        size = next.prefs.lastSize;
        area = next.prefs.lastArea;
      } else if (tabChanged && next.prefs.area === 'all') {
        // 「すべて」タブに戻ったら、分野は前回登録したもの（要件 E-2）
        area = next.prefs.lastArea;
      }
      dock.hidden = !next.prefs.dockOpen;
      fab.hidden = next.prefs.dockOpen;
      areaGroup.hidden = next.prefs.area !== 'all';
      paintToggles();
    },
  };
}
