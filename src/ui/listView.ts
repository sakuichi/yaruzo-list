// 一覧・分野タブ・時間フィルタ・並び順・スワイプ（要件 L-1〜L-8、D-5、N-10、N-11）。
import { daysSince } from '../domain/day';
import { queryItems } from '../domain/listQuery';
import type { AppState, CompleteKind, Item, Prefs, Size } from '../domain/types';
import { icons } from './icons';

/** これ以上横に動かして離すとスワイプが確定する（px） */
export const SWIPE_COMMIT_PX = 80;
/** これ以上横に動いたらスワイプとみなす（縦スクロールと区別するため） */
const SWIPE_START_PX = 10;

export interface ListHandlers {
  setPrefs(patch: Partial<Prefs>): void;
  openSheet(item: Item): void;
  swipeComplete(item: Item, kind: CompleteKind): void;
}

const SECTION_TITLE: Record<Size, string> = { short: '5分あったらやること', long: '時間があったらやること' };

/** 利用者が入力した文字を HTML に埋め込むときは必ずこれを通す */
function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}

function lastDoneLabel(iso: string, now: Date): string {
  const d = daysSince(iso, now);
  return d <= 0 ? '最終 今日' : d === 1 ? '最終 昨日' : `最終 ${d}日前`;
}

export function createListView(root: HTMLElement, handlers: ListHandlers) {
  let current: AppState | null = null;
  let suppressClickUntil = 0;

  root.innerHTML = `
    <div class="tabs" role="tablist" aria-label="分野"></div>
    <div class="filters"></div>
    <div class="list"></div>`;
  const tabsEl = root.querySelector('.tabs') as HTMLElement;
  const filtersEl = root.querySelector('.filters') as HTMLElement;
  const listEl = root.querySelector('.list') as HTMLElement;

  const findItem = (id: string | undefined) => current?.items.find((i) => i.id === id);

  // タブ・フィルタ・並び順
  tabsEl.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-area]');
    if (b) handlers.setPrefs({ area: b.dataset.area as Prefs['area'] });
  });
  filtersEl.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const chip = t.closest<HTMLButtonElement>('button[data-size]');
    if (chip) handlers.setPrefs({ sizeFilter: chip.dataset.size as Prefs['sizeFilter'] });
    if (t.closest('button.sort') && current) handlers.setPrefs({ sort: current.prefs.sort === 'size' ? 'created' : 'size' });
  });

  // 行のタップ・チェック → 完了シート
  listEl.addEventListener('click', (e) => {
    if (Date.now() < suppressClickUntil) return;
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-testid="item-row"]');
    const item = findItem(row?.dataset.id);
    if (item) handlers.openSheet(item);
  });

  // スワイプ：右へ＝完了、左へ＝またやる（Pointer Events。縦スクロールは touch-action: pan-y で妨げない）
  let drag: { row: HTMLElement; id: string; x: number; y: number; dx: number; active: boolean; pointerId: number } | null = null;
  listEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || drag) return; // 2本目の指は無視する
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-testid="item-row"]');
    if (!row?.dataset.id) return;
    drag = { row, id: row.dataset.id, x: e.clientX, y: e.clientY, dx: 0, active: false, pointerId: e.pointerId };
  });
  listEl.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.active) {
      if (Math.abs(dy) > SWIPE_START_PX && Math.abs(dy) > Math.abs(dx)) {
        drag = null; // 縦スクロールとみなす
        return;
      }
      if (Math.abs(dx) < SWIPE_START_PX) return;
      drag.active = true;
      drag.row.classList.add('dragging');
      drag.row.setPointerCapture?.(e.pointerId);
    }
    drag.dx = dx;
    drag.row.style.transform = `translateX(${dx}px)`;
    const wrap = drag.row.parentElement as HTMLElement;
    wrap.querySelector<HTMLElement>('.row-bg.once')!.hidden = dx <= 0;
    wrap.querySelector<HTMLElement>('.row-bg.repeat')!.hidden = dx >= 0;
  });
  const endDrag = (cancelled: boolean) => {
    if (!drag) return;
    const { row, id, dx, active } = drag;
    drag = null;
    if (!active) return;
    suppressClickUntil = Date.now() + 400;
    row.classList.remove('dragging');
    const item = findItem(id);
    if (!cancelled && item && Math.abs(dx) >= SWIPE_COMMIT_PX) {
      handlers.swipeComplete(item, dx > 0 ? 'once' : 'repeat');
    } else {
      row.style.transform = '';
    }
  };
  listEl.addEventListener('pointerup', () => endDrag(false));
  listEl.addEventListener('pointercancel', () => endDrag(true));

  function renderTabs(p: Prefs) {
    const tabs: [Prefs['area'], string, string, string][] = [
      ['all', 'tab-all', 'al', 'すべて'],
      ['work', 'tab-work', 'wk', '仕事・学校'],
      ['private', 'tab-private', 'pv', 'プライベート'],
    ];
    tabsEl.style.setProperty('--on-line', p.area === 'work' ? 'var(--work-solid)' : p.area === 'private' ? 'var(--priv-solid)' : 'var(--ink)');
    tabsEl.innerHTML = tabs
      .map(([area, id, cls, label]) => {
        const icon = area === 'work' ? icons.bag() : area === 'private' ? icons.home() : '';
        return `<button type="button" role="tab" class="${cls}" data-area="${area}" data-testid="${id}" aria-selected="${p.area === area}">${icon}${label}</button>`;
      })
      .join('');
  }

  function renderFilters(p: Prefs) {
    const chips: [Prefs['sizeFilter'], string][] = [['all', 'すべて'], ['short', '5分'], ['long', '時間あり']];
    filtersEl.innerHTML =
      chips
        .map(([s, label]) => `<button type="button" class="chip" data-size="${s}" data-testid="filter-${s}" aria-pressed="${p.sizeFilter === s}">${label}</button>`)
        .join('') +
      `<button type="button" class="sort" data-testid="sort-toggle" aria-label="並び順を切り替える（今は${p.sort === 'size' ? '時間順' : '登録順'}）">${icons.sort()}${p.sort === 'size' ? '時間順' : '登録順'}</button>`;
  }

  function rowHtml(item: Item, showArea: boolean, now: Date): string {
    const cls = item.area === 'work' ? 'wk' : 'pv';
    const meta: string[] = [];
    if (showArea) {
      const label = item.area === 'work' ? '仕事・学校' : 'プライベート';
      meta.push(`<span class="area-icon" title="${label}" aria-label="${label}">${item.area === 'work' ? icons.bag(12) : icons.home(12)}</span>`);
    }
    if (item.lastCompleteKind === 'repeat' && item.lastDoneAt) meta.push(`<span>またやる</span><span>${lastDoneLabel(item.lastDoneAt, now)}</span>`);
    const title = esc(item.title);
    return `<div class="row-wrap">
      <div class="row-bg once" hidden>${icons.check()}完了</div><div class="row-bg repeat" hidden>またやる${icons.repeat()}</div>
      <div class="row ${cls}" data-testid="item-row" data-id="${esc(item.id)}">
        <button type="button" class="check" data-testid="item-check" aria-label="「${title}」をやった"><i></i></button>
        <div class="body"><span class="title">${title}</span>${meta.length ? `<div class="meta">${meta.join('')}</div>` : ''}</div>
      </div></div>`;
  }

  function renderList(state: AppState, now: Date) {
    const p = state.prefs;
    const sections = queryItems(state.items, p);
    const total = sections.reduce((n, s) => n + s.items.length, 0);
    const showArea = p.area === 'all';
    let html = '';
    if (total === 0) {
      html += state.items.some((i) => i.active)
        ? `<p class="empty">この条件に合う項目はありません</p>`
        : `<p class="empty">まずは1つ、5分でできることを書いてみよう</p>`;
    }
    for (const s of sections) {
      if (s.items.length === 0) continue; // 空の区分は見出しも出さない
      const testid = s.size ? `section-${s.size}` : 'section-all';
      const head = s.size ? SECTION_TITLE[s.size] : '登録の新しい順';
      html += `<section data-testid="${testid}"><h2 class="section-head"><span>${head}</span><span>${s.items.length}</span></h2>${s.items
        .map((i) => rowHtml(i, showArea, now))
        .join('')}</section>`;
    }
    html += `<p class="local-note">${icons.lock()}データはこの端末の中だけに保存され、外部には送信されません</p>`;
    listEl.innerHTML = html;
  }

  return {
    render(state: AppState, now: Date) {
      current = state;
      renderTabs(state.prefs);
      renderFilters(state.prefs);
      renderList(state, now);
    },
  };
}
