// 今日やったことのシェア（要件 S-1〜S-5・S-8・A-8。19章）。確認画面に並べる行と、最初の✓、シェア文を作る純粋関数。
// メモ・タグ・URL・所要時間は文に入れない（E-15）。「今日」は1日の区切りで分ける（src/domain/day.ts）。
import { logicalDay } from './day';
import type { AppState, Area, Log } from './types';

export type ShareKind = 'once' | 'repeat' | 'avoid';

/** 確認画面の1行。key は `item:<itemId>` か `avoid:<id>` */
export interface ShareRow {
  key: string;
  kind: ShareKind;
  title: string;
  area: Area | 'avoid';
  count: number;
  checked: boolean;
  /** その行の今日の記録に付いた写真のID（記録の古い順。P-8。21章）。無ければ [] */
  photoIds: string[];
  /** 「シェアに出さない」の項目の行だけ true（shareWorkOn の判定に入れないため） */
  noShare?: true;
}

export const SHARE_URL = 'https://sakuichi.github.io/yaruzo-list/';
export const SHARE_TAG = '#やるぞリスト';

/**
 * 確認画面に並べる行と、最初の✓。
 * - 今日の記録を項目ごとに1行にまとめる（今日いちばん早くやった順）。削除した項目は記録の名前で出し、プライベート扱い
 * - 最初の✓：「シェアに出さない」の項目と、削除した項目（仕事だったかもしれない）は外す。
 *   仕事の項目は前回の状態（shareWorkOn）。それ以外は付ける（S-2・S-8）
 * - そのあとに、今日の印があるやらないこと。✓は「シェアに出す」にしたものだけ（A-8）
 */
export function shareRows(state: Pick<AppState, 'items' | 'logs' | 'avoids' | 'prefs'>, now: Date): ShareRow[] {
  const { dayStartHour, shareWorkOn } = state.prefs;
  const today = logicalDay(now, dayStartHour);
  const todays = state.logs
    .filter((l) => logicalDay(new Date(l.doneAt), dayStartHour) === today)
    .sort((a, b) => Date.parse(a.doneAt) - Date.parse(b.doneAt));
  const byItem = new Map<string, Log[]>();
  for (const l of todays) byItem.set(l.itemId, [...(byItem.get(l.itemId) ?? []), l]);

  const rows: ShareRow[] = [...byItem].map(([itemId, logs]) => {
    const last = logs[logs.length - 1];
    const item = state.items.find((i) => i.id === itemId);
    const area: Area = item?.area ?? 'private';
    const checked = !item || item.noShare ? false : area === 'work' ? shareWorkOn : true;
    const photoIds = logs.flatMap((l) => (l.photoId !== undefined ? [l.photoId] : []));
    const row: ShareRow = { key: `item:${itemId}`, kind: last.kind, title: item?.title ?? last.titleSnapshot, area, count: logs.length, checked, photoIds };
    if (item?.noShare) row.noShare = true;
    return row;
  });
  for (const a of state.avoids) {
    if (!a.days.includes(today)) continue;
    rows.push({ key: `avoid:${a.id}`, kind: 'avoid', title: a.title, area: 'avoid', count: 1, checked: a.share === true, photoIds: [] });
  }
  return rows;
}

/** ✓を付けた写真の枚数の注記（21章の決めごと B）。X は 2026年11月に1回の投稿の写真が20枚までになった。20枚以下なら null */
export function photoNote(count: number): string | null {
  return count > 20 ? 'X など一部のアプリでは、20枚までになることがあります' : null;
}

/** 確認画面とシェア文で使う1行の文字（「✓ 〜」「↻ 〜 ×2」「− 〜（しなかった）」） */
export function shareLine(row: Pick<ShareRow, 'kind' | 'title' | 'count'>): string {
  if (row.kind === 'avoid') return `− ${row.title}（しなかった）`;
  const mark = row.kind === 'once' ? '✓' : '↻';
  return `${mark} ${row.title}${row.count >= 2 ? ` ×${row.count}` : ''}`;
}

/** シェア文（S-3）。✓の付いた行だけ。見出しの日付は年/月/日（月・日はゼロ埋めなし。2026-12-01 のユーザーの依頼）、最後にハッシュタグとアプリの URL */
export function shareText(rows: ShareRow[], today: string): string {
  const [y, m, d] = today.split('-').map(Number);
  const lines = rows.filter((r) => r.checked).map(shareLine);
  return [`今日やったこと（${y}/${m}/${d}）`, ...lines, '', SHARE_TAG, SHARE_URL].join('\n');
}

/**
 * シェアしたあとの shareWorkOn。仕事の行が無ければ今のまま、あれば「仕事の行に✓が1つでもあるか」（S-2）。
 * 「シェアに出さない」の仕事の行は数えない（その項目だけの日に、ほかの仕事まで外れる設定にしないため）
 */
export function nextShareWorkOn(rows: ShareRow[], current: boolean): boolean {
  const work = rows.filter((r) => r.area === 'work' && !r.noShare);
  return work.length === 0 ? current : work.some((r) => r.checked);
}
