import { describe, it, expect } from 'vitest';
import { DEFAULT_DAY_START_HOUR, daysSince, logicalDay, weekStartDay } from '../src/domain/day';

// 設計案 10 ②：1日の始まり・週の始まりを設定で変える（要件 N-9）。
// 承認済みテスト項目 #1（logicalDay・daysSince の区切り）・#2（weekStartDay）。
// すべてローカル時刻のコンストラクタで作る（タイムゾーンに依存しない）。
// 2026-11-29 は日曜、2026-11-30 は月曜。

const at = (y: number, mo: number, d: number, h: number, mi = 0) => new Date(y, mo - 1, d, h, mi);

describe('#1 logicalDay：区切りの時刻を引数で変える', () => {
  it('#1 区切り0時：23:59 はその日、0:00 は次の日（暦どおり）', () => {
    expect(logicalDay(at(2026, 11, 28, 23, 59), 0)).toBe('2026-11-28');
    expect(logicalDay(at(2026, 11, 29, 0, 0), 0)).toBe('2026-11-29');
    expect(logicalDay(at(2026, 11, 29, 3, 59), 0)).toBe('2026-11-29');
  });

  it('#1 区切り4時：3:59 は前日、4:00 は当日', () => {
    expect(logicalDay(at(2026, 11, 28, 3, 59), 4)).toBe('2026-11-27');
    expect(logicalDay(at(2026, 11, 28, 4, 0), 4)).toBe('2026-11-28');
  });

  it('#1 区切り12時：11:59 は前日、12:00 は当日', () => {
    expect(logicalDay(at(2026, 11, 28, 11, 59), 12)).toBe('2026-11-27');
    expect(logicalDay(at(2026, 11, 28, 12, 0), 12)).toBe('2026-11-28');
  });

  it('#1 区切り12時：月初の 11:59 は前の月の末日', () => {
    expect(logicalDay(at(2026, 12, 1, 11, 59), 12)).toBe('2026-11-30');
    expect(logicalDay(at(2026, 12, 1, 12, 0), 12)).toBe('2026-12-01');
  });

  it('#1 引数なしは今までどおり4時区切り（DEFAULT_DAY_START_HOUR=4）', () => {
    expect(DEFAULT_DAY_START_HOUR).toBe(4);
    expect(logicalDay(at(2026, 11, 28, 3, 59))).toBe('2026-11-27');
    expect(logicalDay(at(2026, 11, 28, 4, 0))).toBe('2026-11-28');
  });
});

describe('#1 daysSince：区切りの時刻を引数で変える', () => {
  it('#1 区切り0時：23:59 にやって 0:00 に見ると 1日前。区切り4時なら 0日前', () => {
    const iso = at(2026, 11, 28, 23, 59).toISOString();
    const now = at(2026, 11, 29, 0, 0);
    expect(daysSince(iso, now, 0)).toBe(1);
    expect(daysSince(iso, now, 4)).toBe(0);
  });

  it('#1 区切り4時：3:59 にやって 4:00 に見ると 1日前', () => {
    const iso = at(2026, 11, 28, 3, 59).toISOString();
    expect(daysSince(iso, at(2026, 11, 28, 4, 0), 4)).toBe(1);
    expect(daysSince(iso, at(2026, 11, 28, 3, 59), 4)).toBe(0);
  });

  it('#1 区切り12時：11:59 にやって 12:00 に見ると 1日前。12:00 にやって翌日 11:59 に見ると 0日前', () => {
    const before = at(2026, 11, 28, 11, 59).toISOString();
    expect(daysSince(before, at(2026, 11, 28, 12, 0), 12)).toBe(1);
    expect(daysSince(before, at(2026, 11, 28, 12, 0), 4)).toBe(0);

    const just = at(2026, 11, 28, 12, 0).toISOString();
    expect(daysSince(just, at(2026, 11, 29, 11, 59), 12)).toBe(0);
    expect(daysSince(just, at(2026, 11, 29, 12, 0), 12)).toBe(1);
  });

  it('#1 引数なしは今までどおり4時区切り', () => {
    const iso = at(2026, 11, 28, 3, 59).toISOString();
    expect(daysSince(iso, at(2026, 11, 28, 4, 0))).toBe(1);
    expect(daysSince(iso, at(2026, 11, 28, 3, 59))).toBe(0);
  });
});

describe('#2 weekStartDay：月曜始まり', () => {
  it('#2 区切り4時：日曜23:00 と 月曜3:59 は前の週（11-23 始まり）、月曜4:00 からその週（11-30 始まり）', () => {
    expect(weekStartDay(at(2026, 11, 29, 23, 0), 4, 1)).toBe('2026-11-23');
    expect(weekStartDay(at(2026, 11, 30, 3, 59), 4, 1)).toBe('2026-11-23');
    expect(weekStartDay(at(2026, 11, 30, 4, 0), 4, 1)).toBe('2026-11-30');
  });

  it('#2 区切り0時：日曜23:59 は前の週、月曜0:00 と 月曜3:59 はその週', () => {
    expect(weekStartDay(at(2026, 11, 29, 23, 59), 0, 1)).toBe('2026-11-23');
    expect(weekStartDay(at(2026, 11, 30, 0, 0), 0, 1)).toBe('2026-11-30');
    expect(weekStartDay(at(2026, 11, 30, 3, 59), 0, 1)).toBe('2026-11-30');
  });

  it('#2 区切り12時：月曜11:59 は前の週、月曜12:00 からその週', () => {
    expect(weekStartDay(at(2026, 11, 30, 11, 59), 12, 1)).toBe('2026-11-23');
    expect(weekStartDay(at(2026, 11, 30, 12, 0), 12, 1)).toBe('2026-11-30');
  });

  it('#2 週の途中（土曜）と週の終わり（日曜）は、その週の月曜', () => {
    expect(weekStartDay(at(2026, 12, 5, 10, 0), 4, 1)).toBe('2026-11-30');
    expect(weekStartDay(at(2026, 12, 6, 10, 0), 4, 1)).toBe('2026-11-30');
  });

  it('#2 月をまたぐ週：12-02(水) の週は 11-30(月) 始まり', () => {
    expect(weekStartDay(at(2026, 12, 2, 10, 0), 4, 1)).toBe('2026-11-30');
  });

  it('#2 年をまたぐ週：2027-01-01(金) の週は 2026-12-28(月) 始まり。1/1 3:00 は 12/31 扱いで同じ週', () => {
    expect(weekStartDay(at(2027, 1, 1, 10, 0), 4, 1)).toBe('2026-12-28');
    expect(weekStartDay(at(2027, 1, 1, 3, 0), 4, 1)).toBe('2026-12-28');
  });

  it('#2 引数なしは今までどおり（区切り4時・月曜始まり）', () => {
    expect(weekStartDay(at(2026, 11, 30, 3, 59))).toBe('2026-11-23');
    expect(weekStartDay(at(2026, 11, 30, 4, 0))).toBe('2026-11-30');
  });
});

describe('#2 weekStartDay：日曜始まり', () => {
  it('#2 区切り4時：土曜23:00 と 日曜3:59 は前の週（11-22 始まり）、日曜4:00 からその週（11-29 始まり）', () => {
    expect(weekStartDay(at(2026, 11, 28, 23, 0), 4, 0)).toBe('2026-11-22');
    expect(weekStartDay(at(2026, 11, 29, 3, 59), 4, 0)).toBe('2026-11-22');
    expect(weekStartDay(at(2026, 11, 29, 4, 0), 4, 0)).toBe('2026-11-29');
  });

  it('#2 区切り4時：日曜23:00・月曜3:59 は日曜始まりの週（11-29）', () => {
    expect(weekStartDay(at(2026, 11, 29, 23, 0), 4, 0)).toBe('2026-11-29');
    expect(weekStartDay(at(2026, 11, 30, 3, 59), 4, 0)).toBe('2026-11-29');
  });

  it('#2 区切り0時：土曜23:59 は前の週、日曜0:00 からその週', () => {
    expect(weekStartDay(at(2026, 11, 28, 23, 59), 0, 0)).toBe('2026-11-22');
    expect(weekStartDay(at(2026, 11, 29, 0, 0), 0, 0)).toBe('2026-11-29');
  });

  it('#2 月をまたぐ週：12-01(火) の週は 11-29(日) 始まり', () => {
    expect(weekStartDay(at(2026, 12, 1, 10, 0), 4, 0)).toBe('2026-11-29');
  });

  it('#2 年をまたぐ週：2027-01-01(金) の週は 2026-12-27(日) 始まり', () => {
    expect(weekStartDay(at(2027, 1, 1, 10, 0), 4, 0)).toBe('2026-12-27');
  });
});
