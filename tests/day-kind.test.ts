import { describe, it, expect } from 'vitest';
import { isWeekend, todayKind } from '../src/domain/dayKind';

// 設計案 11：段階4-1 平日・休日（要件 W-2・N-9）。承認済みテスト項目 #1。
// すべてローカル時刻のコンストラクタで作る（タイムゾーンに依存しない）。
// 2026-11-30 は月曜、2026-12-05 は土曜、2026-12-06 は日曜、2026-12-07 は月曜。

const at = (y: number, mo: number, d: number, h: number, mi = 0) => new Date(y, mo - 1, d, h, mi);

describe('#1 isWeekend：区切りの時刻で分けた今日が土日なら true', () => {
  it('#1 月〜金の昼は false、土・日の昼は true（区切り4時）', () => {
    expect(isWeekend(at(2026, 11, 30, 10), 4)).toBe(false); // 月
    expect(isWeekend(at(2026, 12, 1, 10), 4)).toBe(false); // 火
    expect(isWeekend(at(2026, 12, 2, 10), 4)).toBe(false); // 水
    expect(isWeekend(at(2026, 12, 3, 10), 4)).toBe(false); // 木
    expect(isWeekend(at(2026, 12, 4, 10), 4)).toBe(false); // 金
    expect(isWeekend(at(2026, 12, 5, 10), 4)).toBe(true); // 土
    expect(isWeekend(at(2026, 12, 6, 10), 4)).toBe(true); // 日
  });

  it('#1 区切り4時：土曜 03:59 は金曜扱いで false、土曜 04:00 は true', () => {
    expect(isWeekend(at(2026, 12, 5, 3, 59), 4)).toBe(false);
    expect(isWeekend(at(2026, 12, 5, 4, 0), 4)).toBe(true);
  });

  it('#1 区切り4時：月曜 03:59 は日曜扱いで true、月曜 04:00 は false', () => {
    expect(isWeekend(at(2026, 12, 7, 3, 59), 4)).toBe(true);
    expect(isWeekend(at(2026, 12, 7, 4, 0), 4)).toBe(false);
  });

  it('#1 区切り0時：金曜 23:59 は false、土曜 00:00 は true、月曜 00:00 は false（暦どおり）', () => {
    expect(isWeekend(at(2026, 12, 4, 23, 59), 0)).toBe(false);
    expect(isWeekend(at(2026, 12, 5, 0, 0), 0)).toBe(true);
    expect(isWeekend(at(2026, 12, 6, 23, 59), 0)).toBe(true);
    expect(isWeekend(at(2026, 12, 7, 0, 0), 0)).toBe(false);
  });

  it('#1 区切り12時：土曜 11:59 は金曜扱いで false、土曜 12:00 は true、月曜 11:59 は日曜扱いで true', () => {
    expect(isWeekend(at(2026, 12, 5, 11, 59), 12)).toBe(false);
    expect(isWeekend(at(2026, 12, 5, 12, 0), 12)).toBe(true);
    expect(isWeekend(at(2026, 12, 7, 11, 59), 12)).toBe(true);
    expect(isWeekend(at(2026, 12, 7, 12, 0), 12)).toBe(false);
  });
});

describe('#1 todayKind：土日は休日、月〜金は平日', () => {
  it('#1 「今日は休み」が無いとき、月〜金は weekday、土日は holiday', () => {
    expect(todayKind(at(2026, 11, 30, 10), 4)).toBe('weekday');
    expect(todayKind(at(2026, 12, 4, 10), 4)).toBe('weekday');
    expect(todayKind(at(2026, 12, 5, 10), 4)).toBe('holiday');
    expect(todayKind(at(2026, 12, 6, 10), 4)).toBe('holiday');
  });

  it('#1 区切り4時：土曜 03:59 は weekday、土曜 04:00 は holiday、月曜 03:59 は holiday、月曜 04:00 は weekday', () => {
    expect(todayKind(at(2026, 12, 5, 3, 59), 4)).toBe('weekday');
    expect(todayKind(at(2026, 12, 5, 4, 0), 4)).toBe('holiday');
    expect(todayKind(at(2026, 12, 7, 3, 59), 4)).toBe('holiday');
    expect(todayKind(at(2026, 12, 7, 4, 0), 4)).toBe('weekday');
  });
});

describe('#1 todayKind：「今日は休み」の日だけ休日、次の日は戻る', () => {
  it('#1 offDay が今日（月曜 11-30）なら、平日でも holiday', () => {
    expect(todayKind(at(2026, 11, 30, 10), 4, '2026-11-30')).toBe('holiday');
  });

  it('#1 offDay が前日（11-30）なら、次の日（火曜 12-01）は weekday に戻る', () => {
    expect(todayKind(at(2026, 12, 1, 10), 4, '2026-11-30')).toBe('weekday');
  });

  it('#1 区切り4時：offDay=11-30 のとき、火曜 03:59 はまだ月曜扱いで holiday、火曜 04:00 で weekday に戻る', () => {
    expect(todayKind(at(2026, 12, 1, 3, 59), 4, '2026-11-30')).toBe('holiday');
    expect(todayKind(at(2026, 12, 1, 4, 0), 4, '2026-11-30')).toBe('weekday');
  });

  it('#1 区切り0時：offDay=11-30 のとき、月曜 23:59 は holiday、火曜 00:00 で weekday に戻る', () => {
    expect(todayKind(at(2026, 11, 30, 23, 59), 0, '2026-11-30')).toBe('holiday');
    expect(todayKind(at(2026, 12, 1, 0, 0), 0, '2026-11-30')).toBe('weekday');
  });

  it('#1 offDay が今日でない日付（明日）なら、今日（月曜）は weekday のまま', () => {
    expect(todayKind(at(2026, 11, 30, 10), 4, '2026-12-01')).toBe('weekday');
  });

  it('#1 土日は offDay に関係なく holiday', () => {
    expect(todayKind(at(2026, 12, 5, 10), 4, '2026-12-04')).toBe('holiday');
    expect(todayKind(at(2026, 12, 5, 10), 4, '2026-12-05')).toBe('holiday');
  });
});
