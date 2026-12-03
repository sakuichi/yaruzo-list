import { describe, it, expect } from 'vitest';
import { currentDaypart, isValidDaypartStarts, DEFAULT_DAYPART_STARTS } from '../src/domain/daypart';

// 設計 40：時間帯（朝・昼・夜）。承認済みテスト項目 #1・#2。
// 40-2：時間帯の区切りは1日の始まりと切り離し、初期値は 朝4・昼11・夜17。区切りは設定で変えられる。
// 朝＝morning〜noon、昼＝noon〜night、夜＝night〜翌日の morning。
// すべてローカル時刻のコンストラクタで作る（タイムゾーンに依存しない）。2026-12-01 は火曜。

const at = (y: number, mo: number, d: number, h: number, mi = 0) => new Date(y, mo - 1, d, h, mi);

describe('#1 currentDaypart：初期値（区切りを渡さない）で 朝 4–11・昼 11–17・夜 17–翌4', () => {
  it('#1 4:00 と 10:59 は朝', () => {
    expect(currentDaypart(at(2026, 12, 1, 4, 0))).toBe('morning');
    expect(currentDaypart(at(2026, 12, 1, 10, 59))).toBe('morning');
  });

  it('#1 11:00 と 16:59 は昼', () => {
    expect(currentDaypart(at(2026, 12, 1, 11, 0))).toBe('noon');
    expect(currentDaypart(at(2026, 12, 1, 16, 59))).toBe('noon');
  });

  it('#1 17:00 と 3:59 は夜', () => {
    expect(currentDaypart(at(2026, 12, 1, 17, 0))).toBe('night');
    expect(currentDaypart(at(2026, 12, 1, 3, 59))).toBe('night');
  });
});

describe('#2 currentDaypart：区切りを変えたとき', () => {
  const STARTS = { morning: 5, noon: 10, night: 20 };

  it('#2 朝5・昼10・夜20：4:59 は夜、5:00 は朝', () => {
    expect(currentDaypart(at(2026, 12, 1, 4, 59), STARTS)).toBe('night');
    expect(currentDaypart(at(2026, 12, 1, 5, 0), STARTS)).toBe('morning');
  });

  it('#2 朝5・昼10・夜20：10:00 と 19:59 は昼', () => {
    expect(currentDaypart(at(2026, 12, 1, 10, 0), STARTS)).toBe('noon');
    expect(currentDaypart(at(2026, 12, 1, 19, 59), STARTS)).toBe('noon');
  });

  it('#2 朝5・昼10・夜20：20:00 は夜', () => {
    expect(currentDaypart(at(2026, 12, 1, 20, 0), STARTS)).toBe('night');
  });

  it('#2 朝0時（0・11・17）：0:00 は朝、23:59 は夜', () => {
    const zero = { morning: 0, noon: 11, night: 17 };
    expect(currentDaypart(at(2026, 12, 1, 0, 0), zero)).toBe('morning');
    expect(currentDaypart(at(2026, 12, 1, 23, 59), zero)).toBe('night');
  });
});

describe('#2 DEFAULT_DAYPART_STARTS と isValidDaypartStarts', () => {
  it('#2 初期値は 朝4・昼11・夜17', () => {
    expect(DEFAULT_DAYPART_STARTS).toEqual({ morning: 4, noon: 11, night: 17 });
  });

  it.each([
    ['初期値 4・11・17', { morning: 4, noon: 11, night: 17 }],
    ['5・10・20', { morning: 5, noon: 10, night: 20 }],
    ['朝0時 0・11・17', { morning: 0, noon: 11, night: 17 }],
  ])('#2 正しい：%s → true', (_label, v) => {
    expect(isValidDaypartStarts(v)).toBe(true);
  });

  it.each([
    ['整数でない（朝 4.5）', { morning: 4.5, noon: 11, night: 17 }],
    ['範囲外（朝 -1）', { morning: -1, noon: 11, night: 17 }],
    ['範囲外（夜 24）', { morning: 4, noon: 11, night: 24 }],
    ['朝＝昼', { morning: 11, noon: 11, night: 17 }],
    ['朝＞昼', { morning: 12, noon: 11, night: 17 }],
    ['昼＝夜', { morning: 4, noon: 17, night: 17 }],
    ['昼＞夜', { morning: 4, noon: 18, night: 17 }],
    ['文字列', '4,11,17'],
    ['null', null],
    ['配列', [4, 11, 17]],
  ])('#2 正しくない：%s → false', (_label, v) => {
    expect(isValidDaypartStarts(v)).toBe(false);
  });
});
