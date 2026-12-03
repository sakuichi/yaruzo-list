// 振り返りの画面（要件 H-1〜H-5・L-7）。右上の📅から全画面で開く。
// 記録の行を押すと下からシートが出る。ボタンは場面で書く：もう一度やる／間違えて完了にした／記録も項目も消す（2026-11-30 の案1）。
import { logicalDay } from '../domain/day';
import { countThisWeek, groupByDay, totalMinutes } from '../domain/history';
import { monthGrid, visitStats } from '../domain/visits';
import { isLatestLog } from '../domain/logs';
import { formatTotal, tripSentence } from '../domain/trip';
import { themeJourney } from '../domain/themes';
import { shareRows } from '../domain/shareText';
import type { AppState, Item, Log } from '../domain/types';
import { icons } from './icons';
import { collectedStamps, nextStamp, stampForDay, STAMPS, type Stamp } from '../domain/stamps';
import { stampSvg } from './stampArt';

export interface HistoryHandlers {
  /** 間違えて完了にした（項目が削除済みなら、記録だけ消す） */
  deleteLog(log: Log): void;
  /** 記録も項目も消す */
  deleteLogAndItem(log: Log, item: Item): void;
  /** もう一度やる（記録は残して一覧に戻す） */
  restore(item: Item): void;
  /** 項目を編集する（いつもの編集画面を振り返りの上に開く。43章） */
  editItem(item: Item): void;
  /** 記録のシートを開く直前（前のトーストを消すため） */
  onOpenSheet(): void;
  /** 「今日やったことをシェア」（要件 S-1。19章） */
  share(): void;
  /** 記録のシートの「写真を付ける／付け直す」（要件 P-1 ②。押した処理の中で選択画面を開く） */
  attachPhoto(log: Log): void;
  /** 行のサムネイルを押した（大きい表示） */
  openPhoto(log: Log): void;
  /** サムネイルの画像（無ければ undefined） */
  loadThumb(photoId: string): Promise<Blob | undefined>;
  onClose(): void;
}

export interface HistoryView {
  render(state: AppState, now: Date): void;
  close(): void;
}

/** 利用者が入力した文字を HTML に埋め込むときは必ずこれを通す */
function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}

/** 'YYYY-MM-DD' → 「2026年11月30日」 */
function dayLabel(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return `${y}年${m}月${d}日`;
}

/**
 * テーマの歩み（17章）。終わったテーマが1件も無ければ出さない（今のテーマはテーマの帯で見えているため）。
 * 分野は色の短い線と文字の両方で示す（色だけに頼らない：N-11）
 */
function themeJourneyHtml(state: AppState): string {
  const rows = themeJourney(state.themes, state.themeLog);
  if (!rows.some((r) => r.to !== undefined)) return '';
  const li = rows
    .map((r) => {
      const period = `${r.from !== undefined ? dayLabel(r.from) : ''}〜${r.to !== undefined ? dayLabel(r.to) : '今'}`;
      return `<li class="tj ${r.area === 'work' ? 'wk' : 'pv'}" data-testid="history-theme" data-area="${r.area}"><span class="a" data-testid="history-theme-area">${r.area === 'work' ? '仕事' : 'プライベート'}</span><span class="t" data-testid="history-theme-text">${esc(r.text)}</span><span class="p" data-testid="history-theme-period">${period}</span></li>`;
    })
    .join('');
  return `<section class="journey" data-testid="history-themes"><h3>テーマの歩み</h3><ul>${li}</ul></section>`;
}

/** 「7:40」「20:00」（時は0で埋めない） */
function timeLabel(iso: string): string {
  const d = new Date(iso);
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** 記録のシートで選べること（2026-11-30 の案1：ボタンの名前を場面で書く） */
interface LogChoices {
  /** 項目が残っていればその項目 */
  item?: Item;
  /** 単発の完了で、項目が完了のまま（一覧に無い）か */
  completedOnce: boolean;
  /** その項目のいちばん新しい記録か（「間違えて完了にした」で一覧に戻るのはこのときだけ） */
  latest: boolean;
}

function choicesFor(state: AppState, log: Log): LogChoices {
  const item = state.items.find((i) => i.id === log.itemId);
  return { item, completedOnce: log.kind === 'once' && !!item && !item.active, latest: isLatestLog(state.logs, log) };
}

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

/** 訪問のカレンダー（要件 H-5）。開いた日に印、今日は枠。週の始まりは設定に従う */
/** 開いた日に押すスタンプ（31章。集めた絵柄の中から日付で決まる1つ。色は絵柄ごと） */
function calStamp(day: string, collected: Stamp[]): string {
  const s = stampForDay(day, collected);
  return s ? `<span class="cal-stamp" data-testid="history-cal-stamp" data-stamp="${s.id}" style="color:${s.color}">${stampSvg(s.id, 30)}</span>` : '';
}

/** スタンプ帳（31章）：集めた絵柄と、まだの絵柄（あと何日で届くか） */
function stampBookHtml(total: number): string {
  const got = collectedStamps(total);
  const items = STAMPS.map((s) => {
    const has = s.at <= total;
    return `<li class="stamp-item${has ? '' : ' locked'}" data-testid="stamp-item" data-stamp="${s.id}" data-collected="${has}"><span class="art"${has ? ` style="color:${s.color}"` : ''}>${stampSvg(s.id, 26)}</span><b>${s.name}</b><small>${has ? `${s.at}日` : `あと${s.at - total}日`}</small></li>`;
  }).join('');
  const next = nextStamp(total);
  return `<section class="stamp-book" data-testid="history-stamps"><h3 data-testid="history-stamps-count">スタンプ ${got.length} / ${STAMPS.length}</h3>${
    next ? `<p class="next">次の「${next.stamp.name}」まで、あと${next.remaining}日（開いた日の通算）</p>` : '<p class="next">ぜんぶ集まりました</p>'
  }<ul>${items}</ul></section>`;
}

function calendarHtml(year: number, month: number, today: string, days: string[], weekStart: 0 | 1, isCurrent: boolean, collected: Stamp[] = []): string {
  const head = Array.from({ length: 7 }, (_, i) => `<span class="wd" data-testid="history-cal-weekday">${WEEKDAYS[(i + weekStart) % 7]}</span>`).join('');
  const cells = monthGrid(year, month, weekStart, days)
    .flat()
    .map((c) =>
      c
        ? `<span class="cd${c.visited ? ' on' : ''}${c.day === today ? ' today' : ''}" data-testid="history-cal-day" data-day="${c.day}" data-visited="${c.visited}"${
            c.day === today ? ' data-today="true"' : ''
          } aria-label="${month}月${c.date}日${c.visited ? '　開いた日' : ''}${c.day === today ? '（今日）' : ''}"><span class="n">${c.date}</span>${c.visited ? calStamp(c.day, collected) : ''}</span>`
        : '<span class="cd blank" aria-hidden="true"></span>',
    )
    .join('');
  return `<div class="cal" data-testid="history-calendar">
    <div class="cal-head"><button type="button" class="cal-nav" data-testid="history-cal-prev" aria-label="前の月">‹</button><span class="cal-month" data-testid="history-cal-month">${year}年${month}月</span><button type="button" class="cal-nav" data-testid="history-cal-next" aria-label="次の月"${
      isCurrent ? ' disabled' : ''
    }>›</button></div>
    <div class="cal-grid">${head}${cells}</div>
    <p class="cal-note"><span class="mini" style="color:${STAMPS[0].color}">${stampSvg(STAMPS[0].id, 14)}</span>スタンプは開いた日</p>
  </div>`;
}

export function openHistory(behind: HTMLElement, handlers: HistoryHandlers): HistoryView {
  let state: AppState | null = null;
  let lastNow = new Date();
  /** カレンダーで今月から何か月前を見ているか（0＝今月）。記録しない */
  let monthBack = 0;
  behind.inert = true;
  const view = document.createElement('div');
  view.className = 'history';
  view.dataset.testid = 'history';
  view.setAttribute('role', 'dialog');
  view.setAttribute('aria-modal', 'true');
  view.setAttribute('aria-label', '振り返り');
  view.innerHTML = `
    <div class="bar"><button type="button" class="back" data-testid="history-close">${icons.back()}戻る</button></div>
    <h2>振り返り</h2>
    <div class="body"></div>`;
  const body = view.querySelector('.body') as HTMLElement;

  const onKey = (e: KeyboardEvent) => {
    // 記録のシート・シェアの確認画面・写真の大きい表示・編集画面が上に出ているときは、そちらが先に閉じる
    if (e.key === 'Escape' && !document.querySelector('[data-testid="log-sheet"], [data-testid="share-sheet"], [data-testid="photo-viewer"], [data-testid="detail-view"]')) close();
  };
  /** サムネイルの画像（写真のID → object URL）。描き直しのたびに読み直さないよう、開いているあいだ控える */
  const thumbs = new Map<string, Promise<string | null>>();
  function close() {
    behind.inert = false;
    view.remove();
    document.removeEventListener('keydown', onKey);
    for (const p of thumbs.values()) void p.then((url) => url && URL.revokeObjectURL(url));
    thumbs.clear();
    handlers.onClose();
  }

  /** 行のサムネイルに画像を入れる（読み込みは IndexedDB から非同期） */
  const fillThumbs = () => {
    view.querySelectorAll<HTMLImageElement>('img[data-photo]').forEach((img) => {
      const id = img.dataset.photo as string;
      let p = thumbs.get(id);
      if (!p) {
        p = handlers.loadThumb(id).then(
          (b) => (b ? URL.createObjectURL(b) : null),
          () => null,
        );
        thumbs.set(id, p);
      }
      void p.then((url) => {
        if (url && img.isConnected) img.src = url;
      });
    });
  };

  view.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('[data-testid="history-close"]')) return close();
    if (t.closest('[data-testid="history-share"]')) return handlers.share();
    const photo = t.closest<HTMLElement>('[data-testid="history-photo"]');
    const photoLog = photo && state?.logs.find((l) => l.id === photo.dataset.id);
    if (photoLog) {
      handlers.onOpenSheet();
      return handlers.openPhoto(photoLog);
    }
    // カレンダーの月を移る（今月より先には進まない）
    const nav = t.closest<HTMLButtonElement>('[data-testid="history-cal-prev"], [data-testid="history-cal-next"]');
    if (nav && !nav.disabled && state) {
      const prev = nav.dataset.testid === 'history-cal-prev';
      monthBack = Math.max(0, monthBack + (prev ? 1 : -1));
      api.render(state, lastNow);
      view.querySelector<HTMLElement>(`[data-testid="${nav.dataset.testid}"]`)?.focus();
      return;
    }
    const row = t.closest<HTMLElement>('[data-testid="history-log"]');
    const log = row && state?.logs.find((l) => l.id === row.dataset.id);
    if (log && state) {
      handlers.onOpenSheet();
      openLogSheet(log, choicesFor(state, log), view, handlers);
    }
  });

  document.addEventListener('keydown', onKey);
  document.body.append(view);
  (view.querySelector('[data-testid="history-close"]') as HTMLButtonElement).focus();

  const api: HistoryView = {
    close,
    render(next, now) {
      state = next;
      lastNow = now;
      const p = next.prefs;
      const week = countThisWeek(next.logs, now, p.dayStartHour, p.weekStart);
      // 連続・通算・最高（要件 H-5・V-2〜V-4）。「今週は…」の行は今までどおり残す
      const today = logicalDay(now, p.dayStartHour);
      const v = visitStats(next.visit.days, today);
      let html = `<p class="stat" data-testid="history-visit">連続 <b>${v.streak}</b> 日目。通算 <b>${v.total}</b> 日、これまでの最高は <b>${v.best}</b> 日です。</p>`;
      html += `<p class="stat" data-testid="history-week">今週は <b>${week}</b> 件やりました。</p>`;
      // 今日やったことのシェア（S-1）。今日の記録も今日の印のやらないことも無ければ押せない（19章の案1）
      const canShare = shareRows(next, now).length > 0;
      html += `<div class="share-line"><button type="button" class="share-btn" data-testid="history-share"${canShare ? '' : ' disabled'}>${icons.share(16)}今日やったことをシェア</button>${
        canShare ? '' : '<small data-testid="history-share-note">今日やったことがまだありません</small>'
      }</div>`;
      const [ty, tm] = today.split('-').map(Number);
      const shown = new Date(ty, tm - 1 - monthBack, 1);
      const collected = collectedStamps(v.total);
      html += calendarHtml(shown.getFullYear(), shown.getMonth() + 1, today, next.visit.days, p.weekStart, monthBack === 0, collected);
      html += stampBookHtml(v.total);
      if (next.logs.length === 0) {
        html += `<p class="empty" data-testid="history-empty">まだ記録がありません。やったらここに並びます</p>`;
      } else {
        const total = totalMinutes(next.logs);
        html += `<div class="trip" data-testid="history-trip">積み上げ ${formatTotal(total)}。${tripSentence(total, p.origin) ?? ''}<small>5分の項目は5分、時間ありは選んだ所要時間で計算</small></div>`;
        for (const g of groupByDay(next.logs, now, p.dayStartHour)) {
          html += `<h3 class="day" data-testid="history-day">${g.label}</h3>`;
          html += g.logs
            .map((l) => {
              const row = `<button type="button" class="log" data-testid="history-log" data-id="${esc(l.id)}"><span class="tm">${timeLabel(l.doneAt)}</span><span class="t">${esc(l.titleSnapshot)}</span><span class="k">${l.kind === 'once' ? '完了' : 'またやる'}</span></button>`;
              if (l.photoId === undefined) return row;
              // 写真のある記録だけ、行の右にサムネイル（押すと大きい表示。要件 P-6）
              return `<div class="log-wrap">${row}<button type="button" class="thumb" data-testid="history-photo" data-id="${esc(l.id)}" aria-label="「${esc(l.titleSnapshot)}」の写真を見る"><img data-photo="${esc(l.photoId)}" alt=""></button></div>`;
            })
            .join('');
        }
      }
      html += themeJourneyHtml(next);
      body.innerHTML = html;
      fillThumbs();
    },
  };
  return api;
}

/** 記録を押したときのシート：もう一度やる／間違えて完了にした（項目が削除済みなら「この記録を消す」）／記録も項目も消す／やめる */
function openLogSheet(log: Log, c: LogChoices, behind: HTMLElement, handlers: HistoryHandlers): void {
  behind.inert = true;
  const shade = document.createElement('div');
  shade.className = 'shade';
  const sheet = document.createElement('div');
  sheet.className = 'sheet';
  sheet.dataset.testid = 'log-sheet';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  const title = document.createElement('h2');
  title.textContent = `「${log.titleSnapshot}」の記録`;
  sheet.setAttribute('aria-label', title.textContent);
  sheet.append(title);

  const button = (testid: string, label: string, note: string, cls: string, onClick: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.dataset.testid = testid;
    if (note) {
      b.innerHTML = '<b></b><small></small>';
      (b.querySelector('b') as HTMLElement).textContent = label;
      (b.querySelector('small') as HTMLElement).textContent = note;
    } else {
      b.textContent = label;
    }
    b.addEventListener('click', () => {
      close();
      onClick();
    });
    sheet.append(b);
    return b;
  };
  const { item } = c;
  if (c.completedOnce && item) {
    button('log-restore', 'もう一度やる', 'やった記録は残して、一覧に戻す', 'choice', () => handlers.restore(item));
  }
  const del = item
    ? button(
        'log-delete',
        '間違えて完了にした',
        c.completedOnce && c.latest ? 'この記録を消して、一覧に戻す' : log.kind === 'repeat' && c.latest ? 'この記録を消して、「最終」の日付を前の記録に戻す' : 'この記録を消す',
        'choice',
        () => handlers.deleteLog(log),
      )
    : button('log-delete', 'この記録を消す', '項目はもう削除してあります', 'choice danger', () => handlers.deleteLog(log));
  // 項目を編集する（43章）。リストに戻さずに直せる（記録と写真はそのまま）。項目を削除してあれば出さない
  if (item) button('log-edit', '項目を編集する', 'タグ・メモ・URL などを直す', 'choice', () => handlers.editItem(item));
  // 写真を付ける・付け直す（要件 P-1 ②。20章の案B・案E：過去の記録にも付けられる）。押した処理の中で選択画面を開く
  button('log-photo', log.photoId ? '写真を付け直す' : '写真を付ける', log.photoId ? '今の写真と入れ替える' : 'この記録に写真を1枚添える', 'choice', () => handlers.attachPhoto(log));
  if (c.completedOnce && item) {
    button('log-delete-item', '記録も項目も消す', '間違えて登録した項目を片づける', 'choice danger', () => handlers.deleteLogAndItem(log, item));
  }
  button('log-sheet-cancel', 'やめる', '', 'edit-row', () => {});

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
  ((sheet.querySelector('[data-testid="log-restore"]') as HTMLButtonElement | null) ?? del).focus();
}
