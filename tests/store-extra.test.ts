import { describe, it, expect } from 'vitest';
import { STORAGE_KEY, initialState, loadState, createStore } from '../src/state/store';
import { addItem } from '../src/domain/items';
import type { AppState } from '../src/domain/types';
import { FakeStorage } from './helpers/fakeStorage';

// 段階1-1 の追加テスト（ユーザー承認済み U1〜U6）

const NOW = new Date(2026, 10, 28, 12, 0, 0);

function makeStore(storage: Storage) {
  let n = 0;
  return createStore(storage, { now: () => NOW, newId: () => `id-${++n}` });
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

describe('store：undo は直前の1段階だけ', () => {
  // U1
  it('U1 add・setPrefs のあとは canUndo() が false', () => {
    const store = makeStore(new FakeStorage());
    expect(store.canUndo()).toBe(false);

    store.dispatch({ type: 'add', title: 'A', area: 'work', size: 'short' });
    expect(store.canUndo()).toBe(false);

    const id = store.getState().items[0].id;
    store.dispatch({ type: 'complete', itemId: id, kind: 'repeat' });
    expect(store.canUndo()).toBe(true);
    store.dispatch({ type: 'add', title: 'B', area: 'private', size: 'long' });
    expect(store.canUndo()).toBe(false);

    store.dispatch({ type: 'complete', itemId: id, kind: 'repeat' });
    expect(store.canUndo()).toBe(true);
    store.dispatch({ type: 'setPrefs', patch: { sort: 'created' } });
    expect(store.canUndo()).toBe(false);
  });

  it('U1 complete を2回 → undo すると2回目だけ戻り、もう一度 undo しても何も変わらない', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);
    store.dispatch({ type: 'add', title: 'A', area: 'work', size: 'short' });
    store.dispatch({ type: 'add', title: 'B', area: 'private', size: 'long' });
    const [a, b] = store.getState().items;

    store.dispatch({ type: 'complete', itemId: a.id, kind: 'once' });
    const afterFirst = clone(store.getState());
    store.dispatch({ type: 'complete', itemId: b.id, kind: 'once' });
    expect(store.getState().logs).toHaveLength(2);

    store.undo();
    expect(store.getState()).toEqual(afterFirst);
    expect(store.getState().items.find((i) => i.id === a.id)!.active).toBe(false);
    expect(store.getState().items.find((i) => i.id === b.id)!.active).toBe(true);
    expect(store.getState().logs.map((l) => l.itemId)).toEqual([a.id]);
    expect(store.canUndo()).toBe(false);

    store.undo();
    expect(store.getState()).toEqual(afterFirst);
    expect(store.getState().logs).toHaveLength(1);
    expect(store.canUndo()).toBe(false);
    expect(loadState(storage, NOW)).toEqual(afterFirst);
  });
});

describe('store：登録時の前回の分野・時間区分', () => {
  // U2
  it('U2 add で prefs.lastArea / lastSize が登録したときの値に更新され、空白だけのタイトルでは更新されない', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);
    expect(store.getState().prefs).toMatchObject({ lastArea: 'private', lastSize: 'short' });

    store.dispatch({ type: 'add', title: '資料作成', area: 'work', size: 'long' });
    expect(store.getState().prefs).toMatchObject({ lastArea: 'work', lastSize: 'long' });

    store.dispatch({ type: 'add', title: '散歩', area: 'private', size: 'short' });
    expect(store.getState().prefs).toMatchObject({ lastArea: 'private', lastSize: 'short' });

    store.dispatch({ type: 'add', title: '   ', area: 'work', size: 'long' });
    expect(store.getState().prefs).toMatchObject({ lastArea: 'private', lastSize: 'short' });
    expect(store.getState().items).toHaveLength(2);
    expect(loadState(storage, NOW).prefs).toMatchObject({ lastArea: 'private', lastSize: 'short' });
  });
});

describe('全角スペースだけのタイトル', () => {
  // U3
  it('U3 addItem：全角スペース（U+3000）だけのタイトルは登録しない', () => {
    const after = addItem([], { title: '　　　', area: 'work', size: 'short' }, NOW, 'new-1');
    expect(after).toEqual([]);
  });

  it('U3 store：全角スペース（U+3000）だけのタイトルは登録せず、lastArea / lastSize も変わらない', () => {
    const store = makeStore(new FakeStorage());
    store.dispatch({ type: 'add', title: '　', area: 'work', size: 'long' });
    store.dispatch({ type: 'add', title: ' 　 　', area: 'work', size: 'long' });
    expect(store.getState().items).toEqual([]);
    expect(store.getState().prefs).toMatchObject({ lastArea: 'private', lastSize: 'short' });
  });
});

describe('store：subscribe', () => {
  // U4
  it('U4 subscribe した関数が dispatch・undo のたびに最新の状態で呼ばれ、戻り値の関数を呼ぶと以後呼ばれない', () => {
    const store = makeStore(new FakeStorage());
    const received: AppState[] = [];
    const unsubscribe = store.subscribe((s) => received.push(clone(s)));

    store.dispatch({ type: 'add', title: 'A', area: 'work', size: 'short' });
    expect(received).toHaveLength(1);
    expect(received[0].items.map((i) => i.title)).toEqual(['A']);

    const id = store.getState().items[0].id;
    store.dispatch({ type: 'complete', itemId: id, kind: 'once' });
    expect(received).toHaveLength(2);
    expect(received[1].items[0].active).toBe(false);

    store.undo();
    expect(received).toHaveLength(3);
    expect(received[2].items[0].active).toBe(true);
    expect(received[2].logs).toEqual([]);

    store.dispatch({ type: 'setPrefs', patch: { sort: 'created' } });
    expect(received).toHaveLength(4);
    expect(received[3].prefs.sort).toBe('created');

    unsubscribe();
    store.dispatch({ type: 'add', title: 'B', area: 'private', size: 'long' });
    store.dispatch({ type: 'complete', itemId: id, kind: 'once' });
    store.undo();
    expect(received).toHaveLength(4);
  });
});

describe('store：読み込み（保存データが無い・形が違う）', () => {
  // U5
  it('U5 保存キーが無いときは initialState を返し、setItem を呼ばない（退避キーを作らない）', () => {
    const storage = new FakeStorage();

    const loaded = loadState(storage, NOW);

    expect(loaded).toEqual(initialState());
    expect(storage.calls.filter((c) => c.method === 'setItem')).toEqual([]);
    expect(storage.keys()).toEqual([]);
  });

  // U6
  it.each([
    ['{"version":2}'],
    ['null'],
    ['[]'],
    ['{"version":1,"items":"x","logs":[],"prefs":{}}'],
  ])('U6 形が違うデータ %s は初期状態を返し、元の文字列を yaruzo-list:data-broken- で始まるキーへ退避する', (raw) => {
    const storage = new FakeStorage({ [STORAGE_KEY]: raw });

    const loaded = loadState(storage, NOW);

    expect(loaded).toEqual(initialState());
    const backupKeys = storage.keys().filter((k) => k.startsWith('yaruzo-list:data-broken-'));
    expect(backupKeys).toHaveLength(1);
    expect(storage.getItem(backupKeys[0])).toBe(raw);
  });
});
