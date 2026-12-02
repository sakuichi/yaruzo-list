// 所要時間（要件 E-14・H-4）。5分の項目は常に5分、時間ありの項目は選んだ分数（無ければ60分）。
import type { Size } from './types';

/** 時間ありの項目で選べる所要時間（分）。2026-12-02 に6時間を足し、45分を外した（36章。もう45分の項目はそのまま） */
export const MINUTE_CHOICES = [15, 30, 60, 90, 120, 180, 360] as const;
export const DEFAULT_LONG_MINUTES = 60;
export const SHORT_MINUTES = 5;
const MAX_MINUTES = 600;

/** 保存してよい分数か（1〜600 の整数） */
export function isValidMinutes(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= MAX_MINUTES;
}

const minutesOf = (x: { size: Size; minutes?: number }): number =>
  x.size === 'short' ? SHORT_MINUTES : (x.minutes ?? DEFAULT_LONG_MINUTES);

/** 項目の所要時間（分） */
export const itemMinutes = minutesOf;
/** 記録の所要時間（分）。完了した時点の分数。古い記録は size から */
export const logMinutes = minutesOf;

/** 「15分」「90分」「2時間」「2時間30分」。2時間未満は分で書く */
export function durationLabel(min: number): string {
  if (min < 120) return `${min}分`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `${h}時間` : `${h}時間${m}分`;
}
