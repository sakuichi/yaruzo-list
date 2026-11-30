// 振り返りの画面（要件 H-1〜H-4・L-7）。右上の📅から全画面で開く。
// 記録の行を押すと下からシートが出る。ボタンは場面で書く：もう一度やる／間違えて完了にした／記録も項目も消す（2026-11-30 の案1）。
import { countThisWeek, groupByDay, totalMinutes } from '../domain/history';
import { isLatestLog } from '../domain/logs';
import { formatTotal, tripSentence } from '../domain/trip';
import type { AppState, Item, Log } from '../domain/types';
import { icons } from './icons';

export interface HistoryHandlers {
  /** 間違えて完了にした（項目が削除済みなら、記録だけ消す） */
  deleteLog(log: Log): void;
  /** 記録も項目も消す */
  deleteLogAndItem(log: Log, item: Item): void;
  /** もう一度やる（記録は残して一覧に戻す） */
  restore(item: Item): void;
  /** 記録のシートを開く直前（前のトーストを消すため） */
  onOpenSheet(): void;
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

export function openHistory(behind: HTMLElement, handlers: HistoryHandlers): HistoryView {
  let state: AppState | null = null;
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
    // 記録のシートが上に出ているときは、そちらが先に閉じる
    if (e.key === 'Escape' && !document.querySelector('[data-testid="log-sheet"]')) close();
  };
  function close() {
    behind.inert = false;
    view.remove();
    document.removeEventListener('keydown', onKey);
    handlers.onClose();
  }

  view.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('[data-testid="history-close"]')) return close();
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

  return {
    close,
    render(next, now) {
      state = next;
      const p = next.prefs;
      const week = countThisWeek(next.logs, now, p.dayStartHour, p.weekStart);
      let html = `<p class="stat" data-testid="history-week">今週は <b>${week}</b> 件やりました。</p>`;
      if (next.logs.length === 0) {
        html += `<p class="empty" data-testid="history-empty">まだ記録がありません。やったらここに並びます</p>`;
      } else {
        const total = totalMinutes(next.logs);
        html += `<div class="trip" data-testid="history-trip">積み上げ ${formatTotal(total)}。${tripSentence(total) ?? ''}<small>5分の項目は5分、時間ありは選んだ所要時間で計算</small></div>`;
        for (const g of groupByDay(next.logs, now, p.dayStartHour)) {
          html += `<h3 class="day" data-testid="history-day">${g.label}</h3>`;
          html += g.logs
            .map(
              (l) =>
                `<button type="button" class="log" data-testid="history-log" data-id="${esc(l.id)}"><span class="tm">${timeLabel(l.doneAt)}</span><span class="t">${esc(l.titleSnapshot)}</span><span class="k">${l.kind === 'once' ? '完了' : 'またやる'}</span></button>`,
            )
            .join('');
        }
      }
      body.innerHTML = html;
    },
  };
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
