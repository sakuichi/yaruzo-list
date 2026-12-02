import { describe, it, expect } from 'vitest';
import {
  DEFAULT_LONG_MINUTES,
  MINUTE_CHOICES,
  SHORT_MINUTES,
  durationLabel,
  isValidMinutes,
  itemMinutes,
  logMinutes,
} from '../src/domain/duration';

// 設計案 10 ①：時間ありの所要時間（要件 E-14・H-4）。
// 承認済みテスト項目 #5 のうち「duration.ts の各関数（境界値含む）」。

describe('#5 定数', () => {
  it('#5 選べる所要時間は 15・30・60・90・120・180・360 分（2026-12-02 承認：6時間を足し、45分を外した）、時間ありの初期値は60分、5分の項目は5分', () => {
    expect([...MINUTE_CHOICES]).toEqual([15, 30, 60, 90, 120, 180, 360]);
    expect(DEFAULT_LONG_MINUTES).toBe(60);
    expect(SHORT_MINUTES).toBe(5);
  });
});

describe('#5 isValidMinutes：1〜600 の整数だけ true', () => {
  it.each<[string, unknown]>([
    ['1（下限）', 1],
    ['600（上限）', 600],
    ['15', 15],
    ['60', 60],
    ['180', 180],
  ])('#5 %s は true', (_label, v) => {
    expect(isValidMinutes(v)).toBe(true);
  });

  it.each<[string, unknown]>([
    ['0', 0],
    ['-1', -1],
    ['601', 601],
    ['小数 4.5', 4.5],
    ['文字列 "30"', '30'],
    ['NaN', NaN],
    ['Infinity', Infinity],
    ['null', null],
    ['undefined', undefined],
  ])('#5 %s は false', (_label, v) => {
    expect(isValidMinutes(v)).toBe(false);
  });
});

describe('#5 itemMinutes：項目の所要時間', () => {
  it('#5 5分の項目は常に5（minutes が付いていても5）', () => {
    expect(itemMinutes({ size: 'short' })).toBe(5);
    expect(itemMinutes({ size: 'short', minutes: 30 })).toBe(5);
  });

  it('#5 時間ありは minutes があればその値、無ければ60', () => {
    expect(itemMinutes({ size: 'long', minutes: 90 })).toBe(90);
    expect(itemMinutes({ size: 'long', minutes: 15 })).toBe(15);
    expect(itemMinutes({ size: 'long' })).toBe(60);
  });
});

describe('#5 logMinutes：記録の所要時間', () => {
  it('#5 5分の記録は常に5（minutes が付いていても5）', () => {
    expect(logMinutes({ size: 'short' })).toBe(5);
    expect(logMinutes({ size: 'short', minutes: 30 })).toBe(5);
  });

  it('#5 時間ありの記録は minutes があればその値、無ければ60', () => {
    expect(logMinutes({ size: 'long', minutes: 45 })).toBe(45);
    expect(logMinutes({ size: 'long', minutes: 180 })).toBe(180);
    expect(logMinutes({ size: 'long' })).toBe(60);
  });
});

describe('#5 durationLabel：表示用の文字', () => {
  it.each<[number, string]>([
    [1, '1分'],
    [15, '15分'],
    [60, '60分'],
    [90, '90分'],
    [119, '119分'],
    [120, '2時間'],
    [121, '2時間1分'],
    [150, '2時間30分'],
    [180, '3時間'],
    [600, '10時間'],
  ])('#5 %i 分 →「%s」', (min, label) => {
    expect(durationLabel(min)).toBe(label);
  });
});
