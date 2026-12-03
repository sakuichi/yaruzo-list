// 今の時間帯（40章・40-2章）。朝・昼・夜それぞれの始まりの時刻で区切る（1日の始まりとは関係ない）。
// 初期値は 朝4時・昼11時・夜17時。夜は翌日の朝の始まりまで続く。区切りは設定画面で変えられる。

export type Daypart = 'morning' | 'noon' | 'night';

export const DAYPARTS: readonly Daypart[] = ['morning', 'noon', 'night'];

/** 朝・昼・夜の始まりの時刻（0〜23の整数。朝 < 昼 < 夜） */
export interface DaypartStarts {
  morning: number;
  noon: number;
  night: number;
}

export const DEFAULT_DAYPART_STARTS: DaypartStarts = { morning: 4, noon: 11, night: 17 };

const isHour = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 23;

/** 区切りとして使える値か（3つとも0〜23の整数で、朝 < 昼 < 夜） */
export function isValidDaypartStarts(v: unknown): v is DaypartStarts {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const s = v as Record<string, unknown>;
  return isHour(s.morning) && isHour(s.noon) && isHour(s.night) && s.morning < s.noon && s.noon < s.night;
}

/** 端末の時刻で、今が朝・昼・夜のどれか */
export function currentDaypart(now: Date, starts: DaypartStarts = DEFAULT_DAYPART_STARTS): Daypart {
  const h = now.getHours();
  if (h >= starts.morning && h < starts.noon) return 'morning';
  if (h >= starts.noon && h < starts.night) return 'noon';
  return 'night';
}
