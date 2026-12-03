// 画像カード（要件 S-6。21章の決めごと F）に載せる中身を作る純粋関数。描くのは src/ui/shareCard.ts。
import { logicalDay } from './day';
import { logMinutes } from './duration';
import { shareLine, SHARE_URL, type ShareRow } from './shareText';
import { formatTotal } from './trip';
import type { Stamp } from './stamps';
import type { AppState, Area } from './types';

export interface CardLine {
  /** shareLine と同じ文字（✓ 〜／↻ 〜 ×2／− 〜（しなかった）） */
  text: string;
  area: Area | 'avoid';
}

export interface CardContent {
  title: string;
  /** 2026/12/1（シェア文と同じ形） */
  date: string;
  lines: CardLine[];
  /** 載せきれなかった✓の行の数（「ほか N件」） */
  more: number;
  /** 「今日 1時間5分・連続3日目」 */
  stats: string;
  footer: string;
  /** その日のスタンプ（右上にはんこのように押す。42章）。無ければ押さない */
  stamp?: { id: string; name: string; color: string };
}

/** カードに載せる行の上限（これを超えたら「ほか N件」） */
export const CARD_MAX_LINES = 8;

/** 今日（1日の区切りで分けた日）の記録の分を、確認画面の行（item:<id>）ごとに合計する（5分は5分、時間ありは記録の分か60） */
export function todayMinutesByRow(state: Pick<AppState, 'logs' | 'prefs'>, now: Date): Record<string, number> {
  const { dayStartHour } = state.prefs;
  const today = logicalDay(now, dayStartHour);
  const out: Record<string, number> = {};
  for (const l of state.logs) {
    if (logicalDay(new Date(l.doneAt), dayStartHour) !== today) continue;
    const key = `item:${l.itemId}`;
    out[key] = (out[key] ?? 0) + logMinutes(l);
  }
  return out;
}

/** ✓の付いた行の分だけを合計する（✓を外した行の時間をカードに出さないため。2026-12-01 ユーザーの決定） */
export function checkedMinutes(rows: ShareRow[], byKey: Record<string, number>): number {
  return rows.reduce((sum, r) => sum + (r.checked ? (byKey[r.key] ?? 0) : 0), 0);
}

/** ✓の付いた行・今日・今日の積み上げ（分）・連続日数・その日のスタンプから、カードの中身を作る */
export function cardContent(rows: ShareRow[], today: string, todayMinutes: number, streak: number, stamp?: Stamp | null): CardContent {
  const [y, m, d] = today.split('-').map(Number);
  const checked = rows.filter((r) => r.checked);
  const parts = [todayMinutes > 0 ? `今日 ${formatTotal(todayMinutes)}` : '', streak > 0 ? `連続${streak}日目` : ''].filter((s) => s !== '');
  return {
    title: '今日やったこと',
    date: `${y}/${m}/${d}`,
    lines: checked.slice(0, CARD_MAX_LINES).map((r) => ({ text: shareLine(r), area: r.area })),
    more: Math.max(0, checked.length - CARD_MAX_LINES),
    stats: parts.join('・'),
    footer: `やるぞリスト　${SHARE_URL}`,
    ...(stamp ? { stamp: { id: stamp.id, name: stamp.name, color: stamp.color } } : {}),
  };
}
