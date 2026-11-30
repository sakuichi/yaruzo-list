import { describe, it, expect } from 'vitest';
import { STORAGE_KEY, createStore } from '../src/state/store';
import { FakeStorage } from './helpers/fakeStorage';

// 単発の完了の記録を消したとき（「間違えて完了にした」。2026-11-30 の案1）：
// 完了済みの項目の、いちばん新しい完了の記録を消したら、項目を一覧に戻す（完了の前に戻す）。古い完了の記録を消したときは完了のまま。

const T1 = new Date(2026, 10, 28, 9, 0, 0);
const T2 = new Date(2026, 10, 29, 9, 0, 0);

function makeStore(storage: FakeStorage) {
  let n = 0;
  let now = T1;
  const store = createStore(storage, { now: () => now, newId: () => `id-${++n}` });
  return { store, setNow: (d: Date) => (now = d) };
}

const savedItems = (storage: FakeStorage) =>
  (JSON.parse(storage.getItem(STORAGE_KEY) as string) as { items: { active: boolean }[] }).items;

describe('単発の完了の記録を消す', () => {
  it('その項目のただ1件の単発の記録を消すと、項目がリストに戻り（active:true）、最終実施日も消える。保存内容も同じ', () => {
    const storage = new FakeStorage();
    const { store } = makeStore(storage);
    store.dispatch({ type: 'add', title: '本を返す', area: 'private', size: 'short' });
    store.dispatch({ type: 'complete', itemId: 'id-1', kind: 'once' });
    expect(store.getState().items[0].active).toBe(false); // 前提

    store.dispatch({ type: 'deleteLog', logId: 'id-2' });

    const it0 = store.getState().items[0];
    expect(store.getState().logs).toEqual([]);
    expect(it0.active).toBe(true);
    expect(it0.lastDoneAt).toBeUndefined();
    expect(it0.lastCompleteKind).toBeUndefined();
    expect(savedItems(storage)[0].active).toBe(true);
  });

  it('元に戻すと、記録も項目の完了の状態も戻る', () => {
    const storage = new FakeStorage();
    const { store } = makeStore(storage);
    store.dispatch({ type: 'add', title: '本を返す', area: 'private', size: 'short' });
    store.dispatch({ type: 'complete', itemId: 'id-1', kind: 'once' });
    const before = JSON.parse(JSON.stringify(store.getState()));

    store.dispatch({ type: 'deleteLog', logId: 'id-2' });
    store.undo();

    expect(store.getState()).toEqual(before);
    expect(savedItems(storage)[0].active).toBe(false);
  });

  it('リストに戻して再び単発で完了した項目の、最新の完了の記録を消すと、前の完了の記録があっても一覧に戻る（「間違えて完了にした」。2026-11-30 に変更）', () => {
    const storage = new FakeStorage();
    const { store, setNow } = makeStore(storage);
    store.dispatch({ type: 'add', title: '本を返す', area: 'private', size: 'short' });
    store.dispatch({ type: 'complete', itemId: 'id-1', kind: 'once' }); // 記録 id-2（T1）
    store.dispatch({ type: 'restore', itemId: 'id-1' });
    setNow(T2);
    store.dispatch({ type: 'complete', itemId: 'id-1', kind: 'once' }); // 記録 id-3（T2）

    store.dispatch({ type: 'deleteLog', logId: 'id-3' });

    const it0 = store.getState().items[0];
    expect(it0.active).toBe(true);
    expect(it0.lastDoneAt).toBe(T1.toISOString());
    expect(it0.lastCompleteKind).toBe('once');
    expect(store.getState().logs.map((l) => l.id)).toEqual(['id-2']);
  });

  it('またやるの項目の記録を消しても、active:true のまま（今までどおり）', () => {
    const storage = new FakeStorage();
    const { store } = makeStore(storage);
    store.dispatch({ type: 'add', title: 'ストレッチ', area: 'private', size: 'short' });
    store.dispatch({ type: 'complete', itemId: 'id-1', kind: 'repeat' });

    store.dispatch({ type: 'deleteLog', logId: 'id-2' });

    expect(store.getState().items[0].active).toBe(true);
  });

  it('リストに戻したグループが畳まれていたら開く（登録・リストに戻すと同じ）', () => {
    const storage = new FakeStorage();
    const { store } = makeStore(storage);
    store.dispatch({ type: 'add', title: '本を返す', area: 'private', size: 'long' });
    store.dispatch({ type: 'complete', itemId: 'id-1', kind: 'once' });
    store.dispatch({ type: 'setPrefs', patch: { collapsed: { short: false, long: true } } });

    store.dispatch({ type: 'deleteLog', logId: 'id-2' });

    expect(store.getState().prefs.collapsed).toEqual({ short: false, long: false });
  });
});
