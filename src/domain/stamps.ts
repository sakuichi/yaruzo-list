// スタンプの絵柄集め（要件 V-6。31章）。通算の開いた日数の節目で絵柄が増える。保存はせず、開いた日から毎回計算する。
// 色は絵柄ごとに変える（はんこのインクのような落ち着いた色。どれも白地とのコントラスト比 4.5 以上）。絵柄の形でも見分けられる（N-11）
import { visitStats } from './visits';

export interface Stamp {
  id: string;
  name: string;
  /** 通算の開いた日数がこの日数に届いたら集まる */
  at: number;
  color: string;
}

export const STAMPS: readonly Stamp[] = [
  { id: 'me', name: '芽', at: 1, color: '#3f7d3a' },
  { id: 'ha', name: '葉', at: 3, color: '#2f6b4f' },
  { id: 'hana', name: '花', at: 7, color: '#b0446b' },
  { id: 'tsuki', name: '月', at: 14, color: '#8a6a12' },
  { id: 'hoshi', name: '星', at: 30, color: '#a35a00' },
  { id: 'yama', name: '山', at: 50, color: '#4a5a8a' },
  { id: 'nami', name: '波', at: 75, color: '#1f5f8b' },
  { id: 'kumo', name: '雲', at: 100, color: '#5b6573' },
  { id: 'kasa', name: '傘', at: 150, color: '#7a3f8f' },
  { id: 'neko', name: '猫', at: 200, color: '#8a4b2a' },
  { id: 'sakana', name: '魚', at: 300, color: '#1d6f73' },
  { id: 'ocha', name: 'お茶', at: 365, color: '#6b6b1f' },
];

/** 集めた絵柄（節目に届いたもの。STAMPS の並び） */
export function collectedStamps(total: number): Stamp[] {
  return STAMPS.filter((s) => s.at <= total);
}

/** 次に集まる絵柄と、あと何日か。全部集めたら null */
export function nextStamp(total: number): { stamp: Stamp; remaining: number } | null {
  const stamp = STAMPS.find((s) => s.at > total);
  return stamp ? { stamp, remaining: stamp.at - total } : null;
}

/** 'YYYY-MM-DD' の 1970-01-01 からの日数 */
function dayNumber(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

/**
 * その日のカレンダーに押す絵柄（集めた中から日付で決まる1つ。31章の決めごと B）。集めたものが無ければ null。
 * 掛ける数は 13（1〜12 のどれとも割り切れない数。7 だと7つ集めたときに毎日同じ柄になった。2026-12-02 レビュー）
 */
export function stampForDay(day: string, collected: Stamp[]): Stamp | null {
  if (collected.length === 0) return null;
  const n = dayNumber(day);
  return collected[(((n * 13) % collected.length) + collected.length) % collected.length];
}

/** 通算日数が prevTotal から nowTotal になったときに届いた絵柄（2つ以上なら最後のもの）。無ければ null */
export function stampArrived(prevTotal: number, nowTotal: number): Stamp | null {
  const arrived = STAMPS.filter((s) => s.at > prevTotal && s.at <= nowTotal);
  return arrived.length > 0 ? arrived[arrived.length - 1] : null;
}

/** 今日のスタンプ（振り返りのカレンダーで今日に押すものと同じ。シェアの画像カードに押す。42章）。今日がまだ開いた日に入っていなければ null（カレンダーも押さない） */
export function todayStamp(visitDays: string[], today: string): Stamp | null {
  if (!visitDays.includes(today)) return null;
  return stampForDay(today, collectedStamps(visitStats(visitDays, today).total));
}
