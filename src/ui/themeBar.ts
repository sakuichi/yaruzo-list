// テーマの1行と、テーマを書くシート（要件 T-1〜T-4。レベル1：表示と編集だけ）。
// タブの上に、表示中の分野のテーマだけを出す（「すべて」では両方。仕事が先）。畳むと1件目と「ほか◯件」。
import { MAX_THEMES, themesFor } from '../domain/themes';
import type { AppState, Area, Prefs } from '../domain/types';
import { icons } from './icons';

export interface ThemeBarHandlers {
  setPrefs(patch: Partial<Prefs>): void;
  setThemes(area: Area, texts: string[]): void;
}

const AREA_LABEL: Record<Area, string> = { work: '仕事・学校', private: 'プライベート' };
const areaClass = (a: Area) => (a === 'work' ? 'wk' : 'pv');

/** 利用者が書いた文字を HTML に埋め込むときは必ずこれを通す */
function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}

export function createThemeBar(root: HTMLElement, behind: HTMLElement, handlers: ThemeBarHandlers) {
  let current: AppState | null = null;
  root.classList.add('theme-bar');
  root.dataset.testid = 'theme-bar';

  root.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (!current) return;
    if (t.closest('[data-testid="theme-toggle"]')) {
      handlers.setPrefs({ themeBarCollapsed: !current.prefs.themeBarCollapsed });
      // 描き直しでボタンが作り直されるので、キーボードで操作している人のためにフォーカスを戻す
      root.querySelector<HTMLElement>('[data-testid="theme-toggle"]')?.focus();
      return;
    }
    if (t.closest('[data-testid="theme-add"], [data-testid="theme-edit"]')) openThemeSheet(current, behind, handlers);
  });

  return {
    render(state: AppState) {
      current = state;
      // やらないことのタブでは出さない（テーマは分野ごとのもののため）
      root.hidden = state.prefs.area === 'avoid';
      if (state.prefs.area === 'avoid') {
        root.innerHTML = '';
        return;
      }
      const list = themesFor(state.themes, state.prefs.area);
      if (list.length === 0) {
        root.innerHTML = `<button type="button" class="theme-add" data-testid="theme-add">＋ テーマを書く</button>`;
        return;
      }
      const open = !state.prefs.themeBarCollapsed;
      const first = list[0];
      const head = open
        ? `<span class="theme-label">テーマ</span><span class="theme-fill"></span>${icons.down(15)}`
        : `<i class="${areaClass(first.area)}"></i><span class="theme-label">テーマ</span><span class="theme-first" data-testid="theme-first">${esc(first.text)}</span>${
            list.length > 1 ? `<span class="theme-more" data-testid="theme-more">ほか${list.length - 1}件</span>` : ''
          }${icons.chevron(15)}`;
      root.innerHTML = `<button type="button" class="theme-toggle" data-testid="theme-toggle" aria-expanded="${open}" aria-controls="theme-list">${head}</button>
        <div id="theme-list" class="theme-list"${open ? '' : ' hidden'}>${list
          .map((t) => `<p class="theme-item ${areaClass(t.area)}" data-testid="theme-item"><i></i><span>${esc(t.text)}</span></p>`)
          .join('')}<button type="button" class="theme-edit" data-testid="theme-edit">${icons.pencil()}編集</button></div>`;
    },
  };
}

/** テーマを書くシート。「すべて」タブでは両方の分野、分野のタブではその分野の欄だけ。空欄はテーマなし */
function openThemeSheet(state: AppState, behind: HTMLElement, handlers: ThemeBarHandlers): void {
  behind.inert = true;
  const areas: Area[] = state.prefs.area === 'work' || state.prefs.area === 'private' ? [state.prefs.area] : ['work', 'private'];
  const shade = document.createElement('div');
  shade.className = 'shade';
  const sheet = document.createElement('div');
  sheet.className = 'sheet theme-sheet';
  sheet.dataset.testid = 'theme-sheet';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-label', 'テーマを書く');
  sheet.innerHTML = `
    <div class="sheet-head"><h2>テーマ</h2><button type="button" class="close-btn" data-testid="theme-close" aria-label="閉じる">×</button></div>
    <p class="hint">分野ごとに${MAX_THEMES}つまで。空欄はテーマなし</p>
    ${areas
      .map(
        (a) => `<fieldset class="theme-area ${areaClass(a)}"><legend>${a === 'work' ? icons.bag(13) : icons.home(13)}${AREA_LABEL[a]}</legend>${Array.from(
          { length: MAX_THEMES },
          (_, n) => `<input type="text" data-testid="theme-input-${a}-${n}" aria-label="${AREA_LABEL[a]}のテーマ${n + 1}" maxlength="60" autocomplete="off">`,
        ).join('')}</fieldset>`,
      )
      .join('')}
    <button type="button" class="primary" data-testid="theme-save">保存</button>`;

  // 既存のテーマは value で入れる（HTML として解釈させないため）
  const initial = new Map<string, string>();
  for (const a of areas) {
    const texts = state.themes.filter((t) => t.area === a).map((t) => t.text);
    for (let n = 0; n < MAX_THEMES; n++) {
      const input = sheet.querySelector<HTMLInputElement>(`[data-testid="theme-input-${a}-${n}"]`) as HTMLInputElement;
      input.value = texts[n] ?? '';
      initial.set(input.dataset.testid as string, input.value);
    }
  }
  const inputs = () => [...sheet.querySelectorAll<HTMLInputElement>('input[type="text"]')];
  // 書き換えた状態では、背景のタップや Escape では閉じない（書いたものを誤って失わないため。×では閉じる）
  const isDirty = () => inputs().some((i) => i.value !== initial.get(i.dataset.testid as string));

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && !isDirty()) close();
  };
  function close() {
    behind.inert = false;
    shade.remove();
    sheet.remove();
    document.removeEventListener('keydown', onKey);
  }
  sheet.querySelector('[data-testid="theme-save"]')!.addEventListener('click', () => {
    const values = areas.map((a) => ({
      area: a,
      texts: Array.from({ length: MAX_THEMES }, (_, n) => sheet.querySelector<HTMLInputElement>(`[data-testid="theme-input-${a}-${n}"]`)!.value),
    }));
    close();
    for (const v of values) handlers.setThemes(v.area, v.texts);
  });
  sheet.querySelector('[data-testid="theme-close"]')!.addEventListener('click', close);
  shade.addEventListener('click', () => {
    if (!isDirty()) close();
  });
  document.addEventListener('keydown', onKey);
  document.body.append(shade, sheet);
  inputs()[0]?.focus();
}
