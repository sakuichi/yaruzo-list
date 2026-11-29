import { describe, it, expect } from 'vitest';
import { logicalDay, daysSince } from '../src/domain/day';

// すべてローカル時刻のコンストラクタで作る（タイムゾーンに依存しない）
describe('logicalDay（朝4時区切り）', () => {
  // #10
  it('#10 03:59 は前日扱い', () => {
    expect(logicalDay(new Date(2026, 10, 28, 3, 59))).toBe('2026-11-27');
  });

  it('#10 04:00 は当日扱い', () => {
    expect(logicalDay(new Date(2026, 10, 28, 4, 0))).toBe('2026-11-28');
  });
});

describe('daysSince（論理日の差）', () => {
  const now = new Date(2026, 10, 28, 12, 0);

  // #10
  it('#10 lastDoneAt が 11/28 03:59 なら、11/28 12:00 時点で 1日前', () => {
    const iso = new Date(2026, 10, 28, 3, 59).toISOString();
    expect(daysSince(iso, now)).toBe(1);
  });

  it('#10 lastDoneAt が 11/28 04:00 なら、11/28 12:00 時点で 0日前', () => {
    const iso = new Date(2026, 10, 28, 4, 0).toISOString();
    expect(daysSince(iso, now)).toBe(0);
  });

  it('#10 now 側も4時区切り：11/28 04:00 に実施 → 11/29 03:59 は 0日前、11/29 04:00 は 1日前', () => {
    const iso = new Date(2026, 10, 28, 4, 0).toISOString();
    expect(daysSince(iso, new Date(2026, 10, 29, 3, 59))).toBe(0);
    expect(daysSince(iso, new Date(2026, 10, 29, 4, 0))).toBe(1);
  });
});
