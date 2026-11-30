// 今日は平日か休日か（要件 W-2）。区切りの時刻（1日の始まり）で分けた今日が土日なら休日。
// 祝日・有休などは「今日は休み」（prefs.offDay にその日の日付を入れる）で休日にする。翌日になれば自動で戻る。
import { logicalDay } from './day';

export type DayKind = 'weekday' | 'holiday';

/** 区切りの時刻で分けた今日が土曜・日曜か */
export function isWeekend(now: Date, dayStartHour: number): boolean {
  const [y, m, d] = logicalDay(now, dayStartHour).split('-').map(Number);
  const dow = new Date(y, m - 1, d).getDay();
  return dow === 0 || dow === 6;
}

export function todayKind(now: Date, dayStartHour: number, offDay?: string): DayKind {
  if (isWeekend(now, dayStartHour)) return 'holiday';
  return offDay !== undefined && offDay === logicalDay(now, dayStartHour) ? 'holiday' : 'weekday';
}
