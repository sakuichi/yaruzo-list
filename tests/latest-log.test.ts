import { describe, it, expect } from 'vitest';
import { isLatestLog } from '../src/domain/logs';
import { STORAGE_KEY, createStore } from '../src/state/store';
import type { Log } from '../src/domain/types';
import { FakeStorage } from './helpers/fakeStorage';

// 「その項目のいちばん新しい記録か」（「間違えて完了にした」で一覧に戻すかどうかに使う）。
// 時刻が同じ記録があるときは、あとから記録した方（配列の後ろ）を新しいとみなす（レビューの指摘・2026-11-30）。

const at = '2026-11-29T00:00:00.000Z';
const log = (id: string, itemId: string, doneAt: string): Log => ({ id, itemId, titleSnapshot: 't', size: 'short', doneAt, kind: 'once' });

describe('isLatestLog', () => {
  it('同じ項目で、より新しい時刻の記録があれば false、無ければ true', () => {
    const logs = [log('l1', 'a', '2026-11-28T00:00:00.000Z'), log('l2', 'a', at), log('l3', 'b', '2026-11-30T00:00:00.000Z')];
    expect(isLatestLog(logs, logs[0])).toBe(false);
    expect(isLatestLog(logs, logs[1])).toBe(true); // ほかの項目（b）の記録は関係ない
  });

  it('同じ時刻の記録が2件あるときは、あとから記録した方だけが最新', () => {
    const logs = [log('l1', 'a', at), log('l2', 'a', at)];
    expect(isLatestLog(logs, logs[0])).toBe(false);
    expect(isLatestLog(logs, logs[1])).toBe(true);
  });
});

describe('同じ時刻の完了が2件ある項目で「間違えて完了にした」', () => {
  it('先に記録した方を消しても、もう1件の完了が残っているので、項目は完了のまま', () => {
    const storage = new FakeStorage({
      [STORAGE_KEY]: JSON.stringify({
        version: 1,
        items: [{ id: 'a', title: '本を返す', tags: [], area: 'private', size: 'short', active: false, createdAt: at, when: 'any', lastDoneAt: at, lastCompleteKind: 'once' }],
        logs: [log('l1', 'a', at), log('l2', 'a', at)],
        prefs: {},
      }),
    });
    const store = createStore(storage, { now: () => new Date(at) });

    store.dispatch({ type: 'deleteLog', logId: 'l1' });

    expect(store.getState().items[0].active).toBe(false);
    expect(store.getState().logs.map((l) => l.id)).toEqual(['l2']);
  });
});
