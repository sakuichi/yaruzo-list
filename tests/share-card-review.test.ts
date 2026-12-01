import { describe, it, expect } from 'vitest';
import { checkedMinutes, todayMinutesByRow } from '../src/domain/shareCard';
import { initialState } from '../src/state/store';
import type { ShareRow } from '../src/domain/shareText';
import type { Log } from '../src/domain/types';

// 段階8-2b レビューの指摘（2026-12-01 ユーザーの決定）：画像カードの「今日 N分」は、✓の付いた行の記録だけを合計する
// （✓を外した行・「シェアに出さない」行の時間を外に出さないため）。

const NOW = new Date(2026, 11, 1, 10, 0, 0); // 2026-12-01 10:00（1日の区切りは朝4時）
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).toISOString();
const log = (id: string, itemId: string, doneAt: string, over: Partial<Log> = {}): Log => ({ id, itemId, titleSnapshot: itemId, size: 'short', doneAt, kind: 'repeat', ...over });
const state = (logs: Log[], dayStartHour = 4) => ({ logs, prefs: { ...initialState().prefs, dayStartHour } });
const row = (key: string, checked: boolean): ShareRow => ({ key, kind: 'repeat', title: key, area: 'private', count: 1, checked, photoIds: [] });

describe('todayMinutesByRow：今日の記録の分を行（item:<id>）ごとに合計', () => {
  it('5分の記録は5分、時間ありは記録の minutes か60。同じ項目は足す。昨日・1日の区切りより前の記録は入らない', () => {
    const s = state([
      log('l1', 'a', at(1, 9)),
      log('l2', 'a', at(1, 9, 30)),
      log('l3', 'w', at(1, 8), { size: 'long', minutes: 45 }),
      log('l4', 'x', at(1, 7), { size: 'long' }),
      log('l5', 'a', at(30, 23)),
      log('l6', 'a', at(1, 3)), // 朝4時より前は前の日
    ]);
    expect(todayMinutesByRow(s, NOW)).toEqual({ 'item:a': 10, 'item:w': 45, 'item:x': 60 });
  });

  it('今日の記録が無ければ {}。受け取った状態を変えない', () => {
    const s = state([log('l5', 'a', at(30, 23))]);
    const before = JSON.parse(JSON.stringify(s));
    expect(todayMinutesByRow(s, NOW)).toEqual({});
    expect(s).toEqual(before);
  });
});

describe('checkedMinutes：✓の付いた行の分だけを合計', () => {
  const byKey = { 'item:a': 10, 'item:w': 45, 'item:x': 60 };
  it('✓の行だけを足す。表に無い行（やらないこと）は0', () => {
    expect(checkedMinutes([row('item:a', true), row('item:w', false), row('item:x', true), row('avoid:v1', true)], byKey)).toBe(70);
  });
  it('✓が無ければ0', () => {
    expect(checkedMinutes([row('item:a', false)], byKey)).toBe(0);
    expect(checkedMinutes([], byKey)).toBe(0);
  });
});
