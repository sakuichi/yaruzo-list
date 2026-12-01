// やらないこと（要件 A-1〜A-8）。やめたいことを登録し、やらなかった日にだけ印を付ける（やってしまった日は記録しない）。
// どれも純粋関数で、受け取った配列は変えず新しい配列を返す。日付は 1日の始まりで区切ったもの（src/domain/day.ts）。
import { logicalDay, weekStartDay, type WeekStart } from './day';
import type { Avoid } from './types';

export function addAvoid(avoids: Avoid[], title: string, now: Date, id: string): Avoid[] {
  const t = title.trim();
  if (t === '') return [...avoids];
  return [...avoids, { id, title: t, createdAt: now.toISOString(), days: [] }];
}

/** その日の「今日はやらなかった」の印を付ける／外す（要件 A-3） */
export function toggleAvoidDay(avoids: Avoid[], id: string, day: string): Avoid[] {
  return avoids.map((a) => {
    if (a.id !== id) return a;
    const days = a.days.includes(day) ? a.days.filter((d) => d !== day) : [...a.days, day].sort();
    return { ...a, days };
  });
}

/** 卒業（もう登録しておかなくても大丈夫。要件 A-4） */
export function graduateAvoid(avoids: Avoid[], id: string, now: Date): Avoid[] {
  return avoids.map((a) => (a.id === id ? { ...a, graduatedAt: now.toISOString() } : a));
}

/** 卒業したものを一覧に戻す */
export function restoreAvoid(avoids: Avoid[], id: string): Avoid[] {
  return avoids.map((a) => {
    if (a.id !== id) return a;
    const { graduatedAt: _drop, ...rest } = a;
    return rest;
  });
}

export function editAvoid(avoids: Avoid[], id: string, title: string): Avoid[] {
  const t = title.trim();
  if (t === '') return [...avoids];
  return avoids.map((a) => (a.id === id ? { ...a, title: t } : a));
}

/** シェアに出すか（要件 S-8・A-8）。true なら share を付け、false なら外す。無い id なら何もしない */
export function setAvoidShare(avoids: Avoid[], id: string, share: boolean): Avoid[] {
  return avoids.map((a) => {
    if (a.id !== id) return a;
    if (share) return { ...a, share: true };
    const { share: _drop, ...rest } = a;
    return rest;
  });
}

export function deleteAvoid(avoids: Avoid[], id: string): Avoid[] {
  return avoids.filter((a) => a.id !== id);
}

export function isAvoidedToday(avoid: Avoid, now: Date, dayStartHour: number): boolean {
  return avoid.days.includes(logicalDay(now, dayStartHour));
}

/** 今週やらなかった日の数（要件 A-6。週の始まり・1日の始まりは設定に従う） */
export function avoidDaysThisWeek(avoid: Avoid, now: Date, dayStartHour: number, weekStart: WeekStart): number {
  const from = weekStartDay(now, dayStartHour, weekStart);
  const to = logicalDay(now, dayStartHour);
  return avoid.days.filter((d) => d >= from && d <= to).length;
}
