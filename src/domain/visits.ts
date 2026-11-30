// ログボ（要件 V-1〜V-5・H-5）：開いた日の記録・あいさつの場面・連続／最高／通算・月のカレンダー。
// 連続は「実際に開いた日」だけを数え、おやすみは2日まで（開いた日どうしの差が3日以内）なら続く（要件 V-2・V-3）。
import { logicalDay } from './day';
import type { Log } from './types';

export type Scene = 'first' | 'daily' | 'return' | 'restart';

/** 開いた日どうしの差がこれ以内なら、同じ連続（おやすみ2日まで） */
export const MAX_GAP = 3;

const dayNumber = (day: string): number => {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
};
const diff = (from: string, to: string) => dayNumber(to) - dayNumber(from);

/** その日初めて開いたときの場面。今日がもう記録済みなら null */
export function visitScene(days: string[], today: string): Scene | null {
  if (days.includes(today)) return null;
  const before = days.filter((d) => d < today);
  if (before.length === 0) return days.length === 0 ? 'first' : 'daily';
  const gap = diff(before[before.length - 1], today);
  if (gap <= 1) return 'daily';
  return gap <= MAX_GAP ? 'return' : 'restart';
}

/** 今日を開いた日に足す（昇順・重複なし） */
export function recordVisit(days: string[], today: string): string[] {
  return [...new Set([...days, today])].sort();
}

/** 連続（今の連続の日数）・最高・通算。最後に開いた日から今日まで4日以上あいていれば、連続は0 */
export function visitStats(days: string[], today: string): { streak: number; best: number; total: number } {
  const sorted = [...new Set(days)].sort();
  let best = 0;
  let run = 0;
  for (let i = 0; i < sorted.length; i++) {
    run = i > 0 && diff(sorted[i - 1], sorted[i]) <= MAX_GAP ? run + 1 : 1;
    best = Math.max(best, run);
  }
  const last = sorted[sorted.length - 1];
  const streak = last !== undefined && diff(last, today) <= MAX_GAP ? run : 0;
  return { streak, best, total: sorted.length };
}

/** 完了の記録がある日（古いデータの「開いた日」を作るのに使う。完了したなら開いていたため） */
export function daysFromLogs(logs: Log[], dayStartHour: number): string[] {
  return [...new Set(logs.map((l) => logicalDay(new Date(l.doneAt), dayStartHour)))].sort();
}

export type CalendarCell = { day: string; date: number; visited: boolean } | null;

/** 月のカレンダー（週ごとに7つ。月の外は null）。週の始まりは設定に従う（1＝月曜、0＝日曜） */
export function monthGrid(year: number, month: number, weekStart: 0 | 1, days: string[]): CalendarCell[][] {
  const visited = new Set(days);
  const first = new Date(year, month - 1, 1);
  const lastDate = new Date(year, month, 0).getDate();
  const lead = (first.getDay() - weekStart + 7) % 7;
  const cells: CalendarCell[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= lastDate; d++) {
    const day = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    cells.push({ day, date: d, visited: visited.has(day) });
  }
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: CalendarCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}
