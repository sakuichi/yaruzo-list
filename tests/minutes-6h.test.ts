import { describe, it, expect } from 'vitest';
import { MINUTE_CHOICES, durationLabel } from '../src/domain/duration';

// 36章 所要時間に「6時間」を足す（案1。2026-12-02 承認）。承認済みテスト項目 #1（単体）。
// 選択肢の並びそのものは tests/duration.test.ts の「#5 定数」で確かめる（360 を足した並びに書き換え済み）。

describe('#1 6時間の選択肢', () => {
  it('#1 選択肢の最後は 360 分で、ラベルは「6時間」', () => {
    expect(MINUTE_CHOICES[MINUTE_CHOICES.length - 1]).toBe(360);
    expect(durationLabel(360)).toBe('6時間');
  });
});
