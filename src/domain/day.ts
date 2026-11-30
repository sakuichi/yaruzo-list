// 日付の計算。「1日」の区切りの時刻と週の始まりは設定で変えられる（要件 N-9。初期値は朝4時・月曜）。
// 時刻はすべて端末のローカル時刻で扱う。

export const DEFAULT_DAY_START_HOUR = 4;
/** 週の始まり。0＝日曜、1＝月曜 */
export type WeekStart = 0 | 1;

const fmt = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** 区切りの時刻（dayStartHour 時）で分けた日付を 'YYYY-MM-DD' で返す。区切りより前は前日扱い。 */
export function logicalDay(date: Date, dayStartHour: number = DEFAULT_DAY_START_HOUR): string {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  if (date.getHours() < dayStartHour) d.setDate(d.getDate() - 1);
  return fmt(d);
}

function dayNumber(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
}

/** iso の日時から now までに、区切りの時刻で分けた日付が何日進んだか。 */
export function daysSince(iso: string, now: Date, dayStartHour: number = DEFAULT_DAY_START_HOUR): number {
  return dayNumber(logicalDay(now, dayStartHour)) - dayNumber(logicalDay(new Date(iso), dayStartHour));
}

/** now の日付（区切りの時刻で分けたもの）を含む週の、最初の日付 'YYYY-MM-DD'。 */
export function weekStartDay(now: Date, dayStartHour: number = DEFAULT_DAY_START_HOUR, weekStart: WeekStart = 1): string {
  const [y, m, d] = logicalDay(now, dayStartHour).split('-').map(Number);
  const day = new Date(y, m - 1, d);
  day.setDate(day.getDate() - ((day.getDay() - weekStart + 7) % 7));
  return fmt(day);
}
