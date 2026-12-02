// 振り返り（要件 H-1・H-4・L-7）：日ごとのまとめ、今週の件数、積み上げ時間。
import { DEFAULT_DAY_START_HOUR, logicalDay, weekStartDay, type WeekStart } from './day';
import { logMinutes } from './duration';
import type { Log } from './types';

export interface DayGroup {
  /** 区切りの時刻で分けた日付 'YYYY-MM-DD' */
  day: string;
  /** 見出し：今日／昨日／11月28日（金）／2025年11月28日（金） */
  label: string;
  /** 新しい順 */
  logs: Log[];
}

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

function shiftDay(day: string, delta: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return logicalDay(new Date(y, m - 1, d + delta, 12), 0);
}

function dayLabel(day: string, today: string): string {
  if (day === today) return '今日';
  if (day === shiftDay(today, -1)) return '昨日';
  const [y, m, d] = day.split('-').map(Number);
  const w = WEEKDAYS[new Date(y, m - 1, d).getDay()];
  const year = y === Number(today.slice(0, 4)) ? '' : `${y}年`;
  return `${year}${m}月${d}日（${w}）`;
}

/** 記録を日付ごとにまとめる。新しい日が先、日の中も新しい順 */
export function groupByDay(logs: Log[], now: Date, dayStartHour: number = DEFAULT_DAY_START_HOUR): DayGroup[] {
  const today = logicalDay(now, dayStartHour);
  const sorted = [...logs].sort((a, b) => new Date(b.doneAt).getTime() - new Date(a.doneAt).getTime());
  const groups: DayGroup[] = [];
  for (const log of sorted) {
    const day = logicalDay(new Date(log.doneAt), dayStartHour);
    let g = groups.find((x) => x.day === day);
    if (!g) {
      g = { day, label: dayLabel(day, today), logs: [] };
      groups.push(g);
    }
    g.logs.push(log);
  }
  return groups.sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
}

/** 今週（週の始まりの日から今日まで）の記録の数。単発・またやるの両方を数える */
export function countThisWeek(
  logs: Log[],
  now: Date,
  dayStartHour: number = DEFAULT_DAY_START_HOUR,
  weekStart: WeekStart = 1,
): number {
  const from = weekStartDay(now, dayStartHour, weekStart);
  const today = logicalDay(now, dayStartHour);
  return logs.filter((l) => {
    const day = logicalDay(new Date(l.doneAt), dayStartHour);
    return day >= from && day <= today;
  }).length;
}

/** 今日（1日の区切りの時刻から）の記録の数。単発・またやるの両方を数える（35章） */
export function countToday(logs: Log[], now: Date, dayStartHour: number = DEFAULT_DAY_START_HOUR): number {
  const today = logicalDay(now, dayStartHour);
  return logs.filter((l) => logicalDay(new Date(l.doneAt), dayStartHour) === today).length;
}

/** 積み上げ時間（分）。5分の記録は5分、時間ありは完了した時点の所要時間 */
export function totalMinutes(logs: Log[]): number {
  return logs.reduce((sum, l) => sum + logMinutes(l), 0);
}
