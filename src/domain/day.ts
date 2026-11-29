// 日付の計算。「1日」は朝4時で切り替わる（要件 N-9）。
// 時刻はすべて端末のローカル時刻で扱う。

const DAY_START_HOUR = 4;

/** 朝4時区切りの日付を 'YYYY-MM-DD' で返す。4:00 より前は前日扱い。 */
export function logicalDay(date: Date): string {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  if (date.getHours() < DAY_START_HOUR) d.setDate(d.getDate() - 1);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

function dayNumber(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
}

/** iso の日時から now までに、朝4時区切りの日付が何日進んだか。 */
export function daysSince(iso: string, now: Date): number {
  return dayNumber(logicalDay(now)) - dayNumber(logicalDay(new Date(iso)));
}
