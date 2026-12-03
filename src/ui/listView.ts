// 一覧・分野タブ・時間フィルタ・並び順・スワイプ（要件 L-1〜L-8、D-5、N-10、N-11）。平日・休日（要件 W-2〜W-4）。
import { daysSince, logicalDay } from '../domain/day';
import { isWeekend, todayKind, type DayKind } from '../domain/dayKind';
import { currentDaypart, type Daypart } from '../domain/daypart';
import { omakaseCandidates } from '../domain/omakase';
import { installLongPress } from './longPress';
import { countThisWeek, countToday } from '../domain/history';
import { isLinkableUrl } from '../domain/bulkParse';
import { durationLabel, itemMinutes } from '../domain/duration';
import { queryItems, type Section } from '../domain/listQuery';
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
  /** 「おまかせ」（要件 L-10。25章）。候補は、今の一覧に出ていて今日に合う項目（一覧の並び順） */
  omakase(candidates: Item[]): void;
  /** 行を長押し（26章）：完了シートを通さずに編集画面を開く */
  editItem(item: Item): void;
  /** お気に入りのタグに付け外し（絞り込みのバーの☆。27章） */
  toggleFavoriteTag(tag: string): void;
}

const SECTION_TITLE: Record<Size, string> = { short: '5分あったらやること', long: '時間があったらやること' };
/** 今日に合わない項目の見出し（今日が平日なら休日の項目が、休日なら平日の項目が入る） */
const LATER_TITLE: Record<DayKind, string> = { weekday: '休日にやること', holiday: '平日にやること' };
const WHEN_LABEL: Record<Item['when'], string> = { any: '', weekday: '平日', holiday: '休日' };
const DAYPART_LABEL: Record<Daypart, string> = { morning: '朝', noon: '昼', night: '夜' };

/** 利用者が入力した文字を HTML に埋め込むときは必ずこれを通す */
function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}

function lastDoneLabel(iso: string, now: Date, dayStartHour: number): string {
  const d = daysSince(iso, now, dayStartHour);
  return d <= 0 ? '最終 今日' : d === 1 ? '最終 昨日' : `最終 ${d}日前`;
}

/** 最終実施の文（おまかせのシート用。まだやっていなければ「まだやっていません」） */
export function lastDoneText(item: Item, now: Date, dayStartHour: number): string {
  return item.lastDoneAt ? lastDoneLabel(item.lastDoneAt, now, dayStartHour) : 'まだやっていません';
}

/** アプリ名の下の小さい文字（今日・今週やった数。やらないことのタブではキャッチコピー。28章・35章） */
export interface ListHeaderSlots {
  today: HTMLElement;
  week: HTMLElement;
  tagline: HTMLElement;
}

export function createListView(root: HTMLElement, handlers: ListHandlers, header?: ListHeaderSlots) {
  let current: AppState | null = null;
  let lastNow = new Date();
  let suppressClickUntil = 0;
  /** 一覧のタグをタップしたときの絞り込み。記録しない（再読み込みで解除。要件 L-6） */
  let tagFilter: string | undefined;
  /** 畳んだ項目の見出しを開いたもの（'later-short'・'othertime-long' のように「種類-区分」）。記録しない（読み直すと畳む。要件 W-3・40章） */
  const openLater = new Set<string>();

  // テーマの1行（src/ui/themeBar.ts）はタブの上の theme-slot に入る
  // やらないことの一覧（src/ui/avoidView.ts）は avoid-slot に入る。そのタブではフィルタなどと一覧を隠す（要件 A-2）
  root.innerHTML = `
    <div class="theme-slot"></div>
    <div class="tabs" role="tablist" aria-label="分野"></div>
    <div class="filters"></div>
    <div class="dayrow"></div>
    <div class="tagbar"></div>
    <div class="list"></div>
    <div class="avoid-slot" hidden></div>`;
  const tabsEl = root.querySelector('.tabs') as HTMLElement;
  const filtersEl = root.querySelector('.filters') as HTMLElement;
  const dayrowEl = root.querySelector('.dayrow') as HTMLElement;
  const tagbarEl = root.querySelector('.tagbar') as HTMLElement;
  const listEl = root.querySelector('.list') as HTMLElement;

  const rerender = () => {
    if (current) view.render(current, lastNow);
  };
  tagbarEl.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('[data-testid="tag-filter-clear"]')) {
      tagFilter = undefined;
      rerender();
      return;
    }
    if (t.closest('[data-testid="tag-filter-fav"]') && tagFilter) {
      handlers.toggleFavoriteTag(tagFilter);
      // 描き直しで☆が作り直されるので、キーボードで操作している人のためにフォーカスを戻す
      tagbarEl.querySelector<HTMLElement>('[data-testid="tag-filter-fav"]')?.focus();
    }
  });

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
    if (t.closest('[data-testid="list-omakase"]') && current) {
      // 「おまかせ」（25章）：一覧と同じ絞り込み（タブ・時間・タグ・今日）。「今日じゃないもの」に畳んだ項目は入れない（決めごと A）
      const p = current.prefs;
      if (p.area === 'avoid') return;
      const today = todayKind(lastNow, p.dayStartHour, p.offDay);
      handlers.omakase(omakaseCandidates(current.items, { ...p, area: p.area, tag: tagFilter, today, daypart: currentDaypart(lastNow, p.daypartStarts) }));
    }
  });

  // 「今日は休み」：その日だけ休日の並びにする。もう一度押すと戻す（要件 W-2）
  dayrowEl.addEventListener('click', (e) => {
    // お気に入りのタグ（27章。28章で「今日は休み」と同じ行へ）：押すとそのタグで絞り込み、もう一度押すと解除
    const favBtn = (e.target as HTMLElement).closest<HTMLElement>('[data-testid="fav-tag"]');
    if (favBtn) {
      tagFilter = tagFilter === favBtn.dataset.tag ? undefined : favBtn.dataset.tag;
      rerender();
      dayrowEl.querySelector<HTMLElement>(`[data-testid="fav-tag"][data-tag="${CSS.escape(favBtn.dataset.tag as string)}"]`)?.focus();
      return;
    }
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-testid="off-day-toggle"]');
    if (!b || b.disabled || !current) return;
    const today = logicalDay(lastNow, current.prefs.dayStartHour);
    handlers.setPrefs({ offDay: current.prefs.offDay === today ? undefined : today });
  });

  // 行のタップ・チェック → 完了シート
  listEl.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    if (Date.now() < suppressClickUntil) {
      e.preventDefault(); // スワイプの直後に、リンクが開いたりシートが開いたりしないように
      return;
    }
    // 今日に合わない項目の見出し：開く／畳む（記録しない。要件 W-3）
    const later = target.closest<HTMLElement>('[data-later]');
    if (later) {
      const key = later.dataset.later as string;
      if (openLater.has(key)) openLater.delete(key);
      else openLater.add(key);
      rerender();
      listEl.querySelector<HTMLElement>(`[data-later="${key}"]`)?.focus();
      return;
    }
    // グループの見出し：そのグループだけ畳む／開く（要件 L-13）
    const fold = target.closest<HTMLElement>('[data-fold]');
    if (fold && current) {
      const size = fold.dataset.fold as Size;
      handlers.setPrefs({ collapsed: { ...current.prefs.collapsed, [size]: !current.prefs.collapsed[size] } });
      // 描き直しで見出しのボタンが作り直されるので、キーボードで操作している人のためにフォーカスを戻す
      listEl.querySelector<HTMLElement>(`[data-fold="${size}"]`)?.focus();
      return;
    }
    // 🔗 はリンクを開くだけ、タグは絞り込むだけ。どちらも行のタップより優先する（要件 D-6）
    if (target.closest('[data-testid="item-link"]')) return;
    const tag = target.closest<HTMLElement>('[data-testid="item-tag"]');
    if (tag) {
      tagFilter = tag.dataset.tag;
      rerender();
      return;
    }
    const row = target.closest<HTMLElement>('[data-testid="item-row"]');
    const item = findItem(row?.dataset.id);
    if (item) handlers.openSheet(item);
  });

  // スワイプ：右へ＝完了、左へ＝またやる（Pointer Events。縦スクロールは touch-action: pan-y で妨げない）
  let drag: { row: HTMLElement; id: string; x: number; y: number; dx: number; active: boolean; pointerId: number } | null = null;

  // 行の長押しで編集画面（26章）。🔗・タグの上でも開く（決めごと C）。指を離したあとのタップは longPress.ts が打ち消す。
  // 長押しになったら、スワイプの見張りもやめる（残すと、そのあと指を動かしたときに項目が完了になる。レビューの指摘）
  installLongPress(listEl, '[data-testid="item-row"]', (row) => {
    if (drag) {
      drag.row.classList.remove('dragging');
      drag.row.style.transform = '';
      drag = null;
    }
    const item = findItem(row.dataset.id);
    if (item) handlers.editItem(item);
  });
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
      ['avoid', 'tab-avoid', 'av', 'やらないこと'],
    ];
    tabsEl.style.setProperty('--on-line', p.area === 'work' ? 'var(--work-solid)' : p.area === 'private' ? 'var(--priv-solid)' : 'var(--ink)');
    tabsEl.innerHTML = tabs
      .map(([area, id, cls, label]) => {
        const icon = area === 'work' ? icons.bag() : area === 'private' ? icons.home() : area === 'avoid' ? icons.avoid() : '';
        return `<button type="button" role="tab" class="${cls}" data-area="${area}" data-testid="${id}" aria-selected="${p.area === area}">${icon}${label}</button>`;
      })
      .join('');
  }

  function renderFilters(state: AppState, now: Date) {
    const p = state.prefs;
    // 今週やった数（要件 L-7）。アプリ名の下に出す（28章）。週の始まり・1日の始まりは設定に従う
    const week = countThisWeek(state.logs, now, p.dayStartHour, p.weekStart);
    if (header) {
      header.week.textContent = `今週やった：${week}件`;
      // 今日やった数（35章）。1日の始まりは設定に従う
      header.today.textContent = `今日やった：${countToday(state.logs, now, p.dayStartHour)}件`;
    }
    // 1行目（28章）：時間の切り替え（つながったボタン）→ おまかせ → 右端に並び順のアイコン
    const chips: [Prefs['sizeFilter'], string][] = [['all', 'すべて'], ['short', '5分'], ['long', '時間あり']];
    const sortLabel = p.sort === 'size' ? '時間順' : '登録順';
    filtersEl.innerHTML =
      `<span class="size-seg" role="group" aria-label="時間で絞り込む">${chips
        .map(([s, label]) => `<button type="button" class="chip" data-size="${s}" data-testid="filter-${s}" aria-pressed="${p.sizeFilter === s}">${label}</button>`)
        .join('')}</span>` +
      `<button type="button" class="omakase-btn" data-testid="list-omakase" aria-label="おまかせで1つ選ぶ">おまかせ</button>` +
      `<span class="spacer"></span>` +
      `<button type="button" class="sort" data-testid="sort-toggle" aria-label="並び順を切り替える（今は${sortLabel}）" title="並び順：${sortLabel}">${icons.sort(18)}</button>`;
  }

  function rowHtml(item: Item, showArea: boolean, now: Date, dayStartHour: number): string {
    const cls = item.area === 'work' ? 'wk' : 'pv';
    const meta: string[] = [];
    if (showArea) {
      const label = item.area === 'work' ? '仕事・学校' : 'プライベート';
      meta.push(`<span class="area-icon" title="${label}" aria-label="${label}">${item.area === 'work' ? icons.bag(12) : icons.home(12)}</span>`);
    }
    // 時間ありの行は所要時間を出す（隙間時間に合う物を選びやすくするため。要件 E-14）
    if (item.size === 'long') meta.push(`<span data-testid="item-minutes">約${durationLabel(itemMinutes(item))}</span>`);
    for (const t of item.tags) {
      meta.push(`<button type="button" class="tag" data-testid="item-tag" data-tag="${esc(t)}" aria-label="タグ「${esc(t)}」で絞り込む">#${esc(t)}</button>`);
    }
    // 「平日」「休日」の小さなラベル。「いつでも」は出さない（要件 W-4）
    if (item.when !== 'any') meta.push(`<span class="when" data-testid="item-when">${WHEN_LABEL[item.when]}</span>`);
    // 「朝」「昼」「夜」の小さなラベル。いつでもは出さない（40章）
    if (item.daypart) meta.push(`<span class="when" data-testid="item-daypart">${DAYPART_LABEL[item.daypart]}</span>`);
    // メモがあることだけを小さな印で示す（中身は出さない。要件 E-15）
    if (item.memo) meta.push(`<span class="memo-mark" data-testid="item-memo" role="img" aria-label="メモあり">${icons.memo()}</span>`);
    if (item.lastCompleteKind === 'repeat' && item.lastDoneAt) meta.push(`<span>またやる</span><span>${lastDoneLabel(item.lastDoneAt, now, dayStartHour)}</span>`);
    const title = esc(item.title);
    // URL は http(s) で始まるものだけリンクにする（javascript: などを開かないため）
    const link = isLinkableUrl(item.url)
      ? `<a class="link" data-testid="item-link" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer" draggable="false" aria-label="「${title}」のページを開く">${icons.link()}</a>`
      : '';
    return `<div class="row-wrap">
      <div class="row-bg once" hidden>${icons.check()}完了</div><div class="row-bg repeat" hidden>またやる${icons.repeat()}</div>
      <div class="row ${cls}" data-testid="item-row" data-id="${esc(item.id)}">
        <button type="button" class="check" data-testid="item-check" aria-label="「${title}」をやった"><i></i></button>
        <div class="body"><span class="title">${title}</span>${meta.length ? `<div class="meta">${meta.join('')}</div>` : ''}</div>
        ${link}
      </div></div>`;
  }

  function renderList(state: AppState, now: Date) {
    const p = state.prefs;
    if (p.area === 'avoid') return; // やらないことは avoidView が描く
    const today = todayKind(now, p.dayStartHour, p.offDay);
    const sections = queryItems(state.items, { ...p, area: p.area, tag: tagFilter, today, daypart: currentDaypart(now, p.daypartStarts) });
    const total = sections.reduce((n, s) => n + s.items.length + s.later.length + s.otherTime.length, 0);
    const rows = (list: Item[]) => list.map((i) => rowHtml(i, showArea, now, p.dayStartHour)).join('');
    /** 区分のいちばん下に、今日に合わない項目を畳んで出す（要件 W-3） */
    const foldHtml = (kind: 'later' | 'othertime', key: string, title: string, list: Item[]) => {
      if (list.length === 0) return '';
      const id = `${kind}-${key}`; // 開いているかの控え（openLater）と、畳む中身の id
      const open = openLater.has(id);
      return `<div class="later"><button type="button" class="later-toggle" data-testid="${kind}-toggle-${key}" data-later="${id}" aria-expanded="${open}" aria-controls="${id}">${
        open ? icons.down(14) : icons.chevron(14)
      }<span>${title}（${list.length}）</span></button><div id="${id}" class="later-rows"${open ? '' : ' hidden'}>${open ? rows(list) : ''}</div></div>`;
    };
    /** 今日に合わない項目、その下に時間帯だけ合わない項目（40章） */
    const laterHtml = (key: string, s: Section) =>
      foldHtml('later', key, LATER_TITLE[today], s.later) + foldHtml('othertime', key, 'ほかの時間帯にやること', s.otherTime);
    const showArea = p.area === 'all';
    let html = '';
    if (total === 0) {
      html += state.items.some((i) => i.active)
        ? `<p class="empty">この条件に合う項目はありません</p>`
        : `<p class="empty">まずは1つ、5分でできることを書いてみよう</p>`;
    }
    for (const s of sections) {
      if (s.items.length + s.later.length + s.otherTime.length === 0) continue; // 空の区分は見出しも出さない
      if (!s.size) {
        html += `<section data-testid="section-all"><h2 class="section-head"><span>登録の新しい順</span><span>${s.items.length}</span></h2>${rows(s.items)}${laterHtml('all', s)}</section>`;
        continue;
      }
      // 時間順のグループは、見出しを押すと畳む／開く（要件 L-13）。畳んだら見出しと件数だけ出す
      const open = !p.collapsed[s.size];
      const rowsId = `rows-${s.size}`;
      html += `<section data-testid="section-${s.size}"><h2 class="section-head foldable"><button type="button" class="fold" data-testid="section-toggle-${s.size}" data-fold="${s.size}" aria-expanded="${open}" aria-controls="${rowsId}"><span class="fold-title">${SECTION_TITLE[s.size]}</span><span class="fold-end"><span>${s.items.length}</span>${open ? icons.down(14) : icons.chevron(14)}</span></button></h2><div id="${rowsId}" class="rows"${open ? '' : ' hidden'}>${
        open ? rows(s.items) + laterHtml(s.size, s) : ''
      }</div></section>`;
    }
    html += `<p class="local-note">${icons.lock()}データはこの端末の中だけに保存され、外部には送信されません</p>`;
    listEl.innerHTML = html;
  }

  /** 「今日は休み」の切り替え。土日は「休日」と出して押せない（要件 W-2） */
  /** 2行目（28章）：「今日は休み」→ 区切り → ★お気に入りタグ。同じ形の丸いボタンで並べる */
  function renderDayrow(state: AppState, now: Date) {
    const p = state.prefs;
    // お気に入りのタグ（27章）。今のタブで一覧に出る（まだ終わっていない）項目に付いているものだけを、お気に入りの順に
    // （完了した項目や別の分野の項目にだけ付いているタグは、押しても一覧が空になるため出さない）
    const used = new Set(state.items.filter((i) => i.active && (p.area === 'all' || i.area === p.area)).flatMap((i) => i.tags));
    const favs = p.favoriteTags.filter((t) => used.has(t));
    const favHtml =
      favs.length === 0
        ? ''
        : `<span class="divider" aria-hidden="true"></span><span class="fav-tags" data-testid="fav-tags" role="group" aria-label="お気に入りのタグ">${favs
            .map((t) => `<button type="button" class="pill fav" data-testid="fav-tag" data-tag="${esc(t)}" aria-pressed="${tagFilter === t}">#${esc(t)}</button>`)
            .join('')}</span>`;
    if (isWeekend(now, p.dayStartHour)) {
      dayrowEl.innerHTML = `<button type="button" class="pill offday" data-testid="off-day-toggle" disabled>${icons.home(13)}休日</button>${favHtml}`;
      return;
    }
    const on = p.offDay === logicalDay(now, p.dayStartHour);
    dayrowEl.innerHTML = `<button type="button" class="pill offday" data-testid="off-day-toggle" aria-pressed="${on}">${on ? icons.check(13) : ''}今日は休み</button>${favHtml}`;
  }

  function renderTagbar(state: AppState) {
    const isFav = tagFilter !== undefined && state.prefs.favoriteTags.includes(tagFilter);
    tagbarEl.innerHTML =
      (tagFilter
        ? `<div class="tag-filter" data-testid="tag-filter"><span>#${esc(tagFilter)} で絞り込み中</span><button type="button" class="fav-btn" data-testid="tag-filter-fav" aria-pressed="${isFav}" aria-label="${
            isFav ? 'お気に入りから外す' : 'お気に入りにする'
          }">${isFav ? '★' : '☆'}</button><button type="button" data-testid="tag-filter-clear" aria-label="タグの絞り込みを解除">×</button></div>`
        : '');
  }

  const view = {
    render(state: AppState, now: Date) {
      current = state;
      lastNow = now;
      renderTabs(state.prefs);
      // やらないことのタブでは、時間フィルタ・今週やった・今日は休み・タグの絞り込み・やりたいことの一覧を隠す（要件 A-2）
      const avoid = state.prefs.area === 'avoid';
      filtersEl.hidden = avoid;
      dayrowEl.hidden = avoid;
      tagbarEl.hidden = avoid;
      listEl.hidden = avoid;
      renderFilters(state, now);
      renderDayrow(state, now);
      // アプリ名の下：ふだんは今週やった数、やらないことのタブではキャッチコピー（28章）
      if (header) {
        header.week.hidden = avoid;
        header.today.hidden = avoid;
        header.tagline.hidden = !avoid;
      }
      // 絞り込んでいるタグが、名前の変更・外すでどの項目にも無くなったら、絞り込みを解除する（27章）
      if (tagFilter !== undefined && !state.items.some((i) => i.tags.includes(tagFilter as string))) tagFilter = undefined;
      renderTagbar(state);
      renderList(state, now);
    },
  };
  return view;
}
