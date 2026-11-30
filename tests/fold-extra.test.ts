import { describe, it, expect } from 'vitest';
import { createStore } from '../src/state/store';
import { FakeStorage } from './helpers/fakeStorage';

// 折り畳みの追加の単体テスト（test-writer の提案のうち、ユーザーが OK したもの）。

const NOW = new Date(2026, 10, 30, 12, 0, 0);

describe('畳んだ状態の保存', () => {
  it.each([
    [{ short: true, long: false }],
    [{ short: false, long: true }],
    [{ short: true, long: true }],
  ])('setPrefs で %o にすると保存され、createStore し直しても同じ', (collapsed) => {
    const storage = new FakeStorage();
    const store = createStore(storage, { now: () => NOW });

    store.dispatch({ type: 'setPrefs', patch: { collapsed } });

    expect(store.getState().prefs.collapsed).toEqual(collapsed);
    expect(createStore(storage, { now: () => NOW }).getState().prefs.collapsed).toEqual(collapsed);
  });
});
