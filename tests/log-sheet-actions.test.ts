import { describe, it, expect } from 'vitest';
import { STORAGE_KEY, createStore } from '../src/state/store';
import { FakeStorage } from './helpers/fakeStorage';

// 記録のシートの操作（2026-11-30 の案1）：
// 「間違えて完了にした」は、最新の単発の完了なら一覧に戻す。古い完了の記録なら、記録だけ消す。
// 「記録も項目も消す」は、その記録と項目を消す（ほかの記録は残す）。どれも元に戻せる。

const T1 = new Date(2026, 10, 28, 9, 0, 0);
const T2 = new Date(2026, 10, 29, 9, 0, 0);

function makeStore(storage: FakeStorage) {
  let n = 0;
  let now = T1;
  const store = createStore(storage, { now: () => now, newId: () => `id-${++n}` });
  return { store, setNow: (d: Date) => (now = d) };
}

const saved = (storage: FakeStorage) =>
  JSON.parse(storage.getItem(STORAGE_KEY) as string) as { items: { id: string; active: boolean }[]; logs: { id: string }[] };

/** 単発で2回完了した項目（id-1）。記録 id-2（T1）と id-3（T2）。今は完了済み */
function completedTwice(storage: FakeStorage) {
  const { store, setNow } = makeStore(storage);
  store.dispatch({ type: 'add', title: '本を返す', area: 'private', size: 'short' });
  store.dispatch({ type: 'complete', itemId: 'id-1', kind: 'once' });
  store.dispatch({ type: 'restore', itemId: 'id-1' });
  setNow(T2);
  store.dispatch({ type: 'complete', itemId: 'id-1', kind: 'once' });
  expect(store.getState().items[0].active).toBe(false); // 前提
  return store;
}

describe('「間違えて完了にした」（deleteLog）', () => {
  it('古い方の単発の完了の記録を消しても、最新の完了は本当なので、項目は完了のまま', () => {
    const store = completedTwice(new FakeStorage());

    store.dispatch({ type: 'deleteLog', logId: 'id-2' });

    const it0 = store.getState().items[0];
    expect(it0.active).toBe(false);
    expect(it0.lastDoneAt).toBe(T2.toISOString());
    expect(store.getState().logs.map((l) => l.id)).toEqual(['id-3']);
  });
});

describe('「記録も項目も消す」（deleteLogAndItem）', () => {
  it('その記録と項目が消え、同じ項目のほかの記録は残る。保存内容も同じ', () => {
    const storage = new FakeStorage();
    const store = completedTwice(storage);

    store.dispatch({ type: 'deleteLogAndItem', logId: 'id-3' });

    expect(store.getState().items).toEqual([]);
    expect(store.getState().logs.map((l) => l.id)).toEqual(['id-2']);
    expect(saved(storage).items).toEqual([]);
    expect(saved(storage).logs.map((l) => l.id)).toEqual(['id-2']);
  });

  it('元に戻すと、記録も項目も戻る（保存内容も）', () => {
    const storage = new FakeStorage();
    const store = completedTwice(storage);
    const before = JSON.parse(JSON.stringify(store.getState()));

    store.dispatch({ type: 'deleteLogAndItem', logId: 'id-3' });
    expect(store.canUndo()).toBe(true);
    store.undo();

    expect(store.getState()).toEqual(before);
    expect(saved(storage).items.map((i) => i.id)).toEqual(['id-1']);
  });

  it('無い記録の id では何もしない', () => {
    const storage = new FakeStorage();
    const store = completedTwice(storage);
    const before = JSON.parse(JSON.stringify(store.getState()));

    store.dispatch({ type: 'deleteLogAndItem', logId: 'nope' });

    expect(store.getState()).toEqual(before);
  });

  it('項目を削除済みの記録なら、記録だけ消す', () => {
    const storage = new FakeStorage();
    const { store } = makeStore(storage);
    store.dispatch({ type: 'add', title: '古い日記', area: 'private', size: 'short' });
    store.dispatch({ type: 'complete', itemId: 'id-1', kind: 'once' });
    store.dispatch({ type: 'delete', itemId: 'id-1' });

    store.dispatch({ type: 'deleteLogAndItem', logId: 'id-2' });

    expect(store.getState().logs).toEqual([]);
    expect(store.getState().items).toEqual([]);
  });
});
