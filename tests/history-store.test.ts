import { describe, it, expect } from 'vitest';
import { recomputeLastDone, restoreItem } from '../src/domain/items';
import { deleteLog } from '../src/domain/logs';
import { STORAGE_KEY, createStore, loadState } from '../src/state/store';
import type { AppState, Item, Log } from '../src/domain/types';
import { FakeStorage } from './helpers/fakeStorage';

// 設計案 9：段階3 履歴（要件 H-2・H-3）。記録を消す・単発の完了をリストに戻す。
// 承認済みテスト項目 #5（deleteLog・store の deleteLog）・#6（restore の単体部分）。

const T1 = new Date(2026, 10, 28, 9, 0, 0);
const T2 = new Date(2026, 10, 29, 9, 0, 0);
const T3 = new Date(2026, 10, 30, 9, 0, 0);

const clone = (s: AppState): AppState => JSON.parse(JSON.stringify(s)) as AppState;

/** 保存されている JSON をそのまま取り出す */
function saved(storage: FakeStorage): { items: Record<string, unknown>[]; logs: Record<string, unknown>[]; prefs: Record<string, unknown> } {
  return JSON.parse(storage.getItem(STORAGE_KEY) as string);
}

/** 保存データの setItem（本体のキー）の回数 */
function saveCount(storage: FakeStorage): number {
  return storage.calls.filter((c) => c.method === 'setItem' && c.key === STORAGE_KEY).length;
}

/** 時計を進められるストア。ID は id-1, id-2, … の順 */
function makeStore(storage: Storage) {
  let n = 0;
  let now = T1;
  const store = createStore(storage, { now: () => now, newId: () => `id-${++n}` });
  return { store, setNow: (d: Date) => (now = d) };
}

const item = (id: string, extra: Partial<Item> = {}): Item => ({
  id,
  title: `項目${id}`,
  tags: [],
  area: 'private',
  size: 'short',
  active: true,
  createdAt: new Date(2026, 10, 1, 9, 0, 0).toISOString(),
  when: 'any',
  ...extra,
});

const log = (id: string, itemId: string, doneAt: Date, kind: Log['kind'] = 'repeat'): Log => ({
  id,
  itemId,
  titleSnapshot: `項目${itemId}`,
  size: 'short',
  doneAt: doneAt.toISOString(),
  kind,
});

// ---- 純粋関数 ----

describe('#5 deleteLog（記録を1件消す）', () => {
  it('#5 指定した記録だけ取り除き、ほかの記録と順番はそのまま。渡した配列は変更しない', () => {
    const logs = [log('l1', 'a', T1), log('l2', 'a', T2), log('l3', 'b', T3)];
    const copy = JSON.parse(JSON.stringify(logs));

    const after = deleteLog(logs, 'l2');

    expect(after).toEqual([log('l1', 'a', T1), log('l3', 'b', T3)]);
    expect(logs).toEqual(copy);
  });

  it('#5 無い logId なら中身はそのままの新しい配列', () => {
    const logs = [log('l1', 'a', T1), log('l2', 'a', T2)];

    const after = deleteLog(logs, 'nothing');

    expect(after).toEqual([log('l1', 'a', T1), log('l2', 'a', T2)]);
    expect(after).not.toBe(logs);
  });
});

describe('#5 recomputeLastDone（最終実施日を残りの記録から計算し直す）', () => {
  it('#5 その項目の残りの記録のうち、いちばん新しいものから lastDoneAt と lastCompleteKind を入れ直す（配列の順番によらない）', () => {
    const items = [item('a', { lastDoneAt: T3.toISOString(), lastCompleteKind: 'repeat' }), item('b', { lastDoneAt: T1.toISOString(), lastCompleteKind: 'repeat' })];
    // a の T3 の記録は消した後。残りは T2（単発）と T1（またやる）。ほかの項目 b の記録 T3 は無関係
    const logs = [log('l2', 'a', T2, 'once'), log('l1', 'a', T1, 'repeat'), log('l9', 'b', T3, 'repeat')];
    const copy = JSON.parse(JSON.stringify(items));

    const after = recomputeLastDone(items, logs, 'a');

    expect(after).toEqual([
      item('a', { lastDoneAt: T2.toISOString(), lastCompleteKind: 'once' }),
      item('b', { lastDoneAt: T1.toISOString(), lastCompleteKind: 'repeat' }),
    ]);
    expect(items).toEqual(copy);
  });

  it('#5 その項目の記録が残っていなければ lastDoneAt と lastCompleteKind を取り除く。active は変えない', () => {
    const items = [
      item('a', { active: true, lastDoneAt: T2.toISOString(), lastCompleteKind: 'repeat' }),
      item('b', { active: false, lastDoneAt: T2.toISOString(), lastCompleteKind: 'once' }),
    ];
    const logs = [log('l9', 'other', T3)];

    const afterA = recomputeLastDone(items, logs, 'a');
    expect(afterA[0]).toEqual(item('a', { active: true }));
    expect(afterA[0]).not.toHaveProperty('lastDoneAt');
    expect(afterA[0]).not.toHaveProperty('lastCompleteKind');
    expect(afterA[1]).toEqual(items[1]);

    const afterB = recomputeLastDone(items, logs, 'b');
    expect(afterB[1]).toEqual(item('b', { active: false }));
    expect(afterB[1]).not.toHaveProperty('lastDoneAt');
    expect(afterB[1]).not.toHaveProperty('lastCompleteKind');
  });
});

describe('#6 restoreItem（単発で完了した項目をリストに戻す）', () => {
  it('#6 active:false の項目を active:true にし、lastDoneAt・lastCompleteKind はそのまま。ほかの項目と渡した配列は変えない', () => {
    const items = [
      item('a', { active: false, lastDoneAt: T2.toISOString(), lastCompleteKind: 'once' }),
      item('b', { active: false, lastDoneAt: T1.toISOString(), lastCompleteKind: 'once' }),
    ];
    const copy = JSON.parse(JSON.stringify(items));

    const after = restoreItem(items, 'a');

    expect(after).toEqual([
      item('a', { active: true, lastDoneAt: T2.toISOString(), lastCompleteKind: 'once' }),
      item('b', { active: false, lastDoneAt: T1.toISOString(), lastCompleteKind: 'once' }),
    ]);
    expect(items).toEqual(copy);
  });
});

// ---- store ----

describe('#5 store：deleteLog', () => {
  /** 「ストレッチ」を T1・T2 に「またやる」で完了した状態（項目 id-1、記録 id-2・id-3） */
  function twoRepeats() {
    const storage = new FakeStorage();
    const { store, setNow } = makeStore(storage);
    store.dispatch({ type: 'add', title: 'ストレッチ', area: 'private', size: 'short' });
    store.dispatch({ type: 'complete', itemId: 'id-1', kind: 'repeat' });
    setNow(T2);
    store.dispatch({ type: 'complete', itemId: 'id-1', kind: 'repeat' });
    expect(store.getState().logs.map((l) => l.id)).toEqual(['id-2', 'id-3']); // 前提
    expect(store.getState().items[0].lastDoneAt).toBe(T2.toISOString()); // 前提
    return { storage, store };
  }

  it('#5 いちばん新しい記録を消すと、記録が1件減り、またやるの lastDoneAt が残りの記録（T1）になる。保存内容も同じ', () => {
    const { storage, store } = twoRepeats();

    store.dispatch({ type: 'deleteLog', logId: 'id-3' });

    const s = store.getState();
    expect(s.logs.map((l) => l.id)).toEqual(['id-2']);
    expect(s.items).toHaveLength(1);
    expect(s.items[0].active).toBe(true);
    expect(s.items[0].lastDoneAt).toBe(T1.toISOString());
    expect(s.items[0].lastCompleteKind).toBe('repeat');
    expect(saved(storage).logs.map((l) => l.id)).toEqual(['id-2']);
    expect(saved(storage).items[0].lastDoneAt).toBe(T1.toISOString());
    expect(loadState(storage, T3)).toEqual(s);
  });

  it('#5 古い方の記録を消しても、lastDoneAt は残りのいちばん新しい記録（T2）のまま', () => {
    const { storage, store } = twoRepeats();

    store.dispatch({ type: 'deleteLog', logId: 'id-2' });

    expect(store.getState().logs.map((l) => l.id)).toEqual(['id-3']);
    expect(store.getState().items[0].lastDoneAt).toBe(T2.toISOString());
    expect(saved(storage).items[0].lastDoneAt).toBe(T2.toISOString());
  });

  it('#5 記録が無くなると lastDoneAt・lastCompleteKind が消える（保存データからも）', () => {
    const { storage, store } = twoRepeats();

    store.dispatch({ type: 'deleteLog', logId: 'id-3' });
    store.dispatch({ type: 'deleteLog', logId: 'id-2' });

    const s = store.getState();
    expect(s.logs).toEqual([]);
    expect(s.items).toHaveLength(1);
    expect(s.items[0].title).toBe('ストレッチ');
    expect(s.items[0].active).toBe(true);
    expect(s.items[0]).not.toHaveProperty('lastDoneAt');
    expect(s.items[0]).not.toHaveProperty('lastCompleteKind');
    expect(saved(storage).logs).toEqual([]);
    expect(saved(storage).items[0]).not.toHaveProperty('lastDoneAt');
    expect(saved(storage).items[0]).not.toHaveProperty('lastCompleteKind');
  });

  it('#5 消した直後に undo すると、記録も項目の lastDoneAt も戻る（保存内容も戻る）', () => {
    const { storage, store } = twoRepeats();
    const before = clone(store.getState());

    store.dispatch({ type: 'deleteLog', logId: 'id-3' });
    expect(store.getState().logs).toHaveLength(1); // 前提：消えた
    expect(store.canUndo()).toBe(true);
    store.undo();

    expect(store.getState()).toEqual(before);
    expect(store.getState().logs.map((l) => l.id)).toEqual(['id-2', 'id-3']);
    expect(store.getState().items[0].lastDoneAt).toBe(T2.toISOString());
    expect(loadState(storage, T3)).toEqual(before);
  });

  it('#5 最後の1件を消して lastDoneAt が消えたあとも、undo で記録・lastDoneAt・lastCompleteKind が戻る', () => {
    const storage = new FakeStorage();
    const { store } = makeStore(storage);
    store.dispatch({ type: 'add', title: '日記を書く', area: 'private', size: 'long', minutes: 30 });
    store.dispatch({ type: 'complete', itemId: 'id-1', kind: 'repeat' });
    const before = clone(store.getState());

    store.dispatch({ type: 'deleteLog', logId: 'id-2' });
    expect(store.getState().items[0]).not.toHaveProperty('lastDoneAt'); // 前提
    store.undo();

    expect(store.getState()).toEqual(before);
    expect(store.getState().items[0].lastDoneAt).toBe(T1.toISOString());
    expect(store.getState().items[0].lastCompleteKind).toBe('repeat');
    expect(store.getState().logs[0].minutes).toBe(30);
    expect(loadState(storage, T3)).toEqual(before);
  });
});

describe('#6 store：restore', () => {
  /** 「本を読む」（5分）を単発で完了し、5分のグループを畳んだ状態（項目 id-1、記録 id-2） */
  function completedOnce() {
    const storage = new FakeStorage();
    const { store, setNow } = makeStore(storage);
    store.dispatch({ type: 'add', title: '本を読む', area: 'private', size: 'short' });
    setNow(T2);
    store.dispatch({ type: 'complete', itemId: 'id-1', kind: 'once' });
    store.dispatch({ type: 'setPrefs', patch: { collapsed: { short: true, long: false } } });
    expect(store.getState().items[0].active).toBe(false); // 前提
    return { storage, store };
  }

  it('#6 単発で完了した項目が active:true に戻り、記録は残る。lastDoneAt・lastCompleteKind はそのまま。保存内容も同じ', () => {
    const { storage, store } = completedOnce();

    store.dispatch({ type: 'restore', itemId: 'id-1' });

    const s = store.getState();
    expect(s.items).toHaveLength(1);
    expect(s.items[0].active).toBe(true);
    expect(s.items[0].lastDoneAt).toBe(T2.toISOString());
    expect(s.items[0].lastCompleteKind).toBe('once');
    expect(s.logs.map((l) => [l.id, l.itemId, l.kind])).toEqual([['id-2', 'id-1', 'once']]);
    expect(saved(storage).items[0].active).toBe(true);
    expect(saved(storage).logs).toHaveLength(1);
    expect(loadState(storage, T3)).toEqual(s);
  });

  it('#6 その項目の時間区分のグループが畳まれていたら開く（もう一方はそのまま）', () => {
    const { storage, store } = completedOnce();

    store.dispatch({ type: 'restore', itemId: 'id-1' });

    expect(store.getState().prefs.collapsed).toEqual({ short: false, long: false });
    expect(saved(storage).prefs.collapsed).toEqual({ short: false, long: false });
  });

  it('#6 戻した直後に undo すると、項目は完了（active:false）に戻り、記録はそのまま（保存内容も戻る）', () => {
    const { storage, store } = completedOnce();

    store.dispatch({ type: 'restore', itemId: 'id-1' });
    expect(store.canUndo()).toBe(true);
    store.undo();

    expect(store.getState().items[0].active).toBe(false);
    expect(store.getState().items[0].lastDoneAt).toBe(T2.toISOString());
    expect(store.getState().logs.map((l) => l.id)).toEqual(['id-2']);
    expect(saved(storage).items[0].active).toBe(false);
    expect(saved(storage).logs).toHaveLength(1);
  });

  it('#6 またやるで完了した項目（active:true）では何もしない（状態も保存も変わらない）', () => {
    const storage = new FakeStorage();
    const { store } = makeStore(storage);
    store.dispatch({ type: 'add', title: 'ストレッチ', area: 'private', size: 'short' });
    store.dispatch({ type: 'complete', itemId: 'id-1', kind: 'repeat' });
    const before = clone(store.getState());
    const saves = saveCount(storage);

    store.dispatch({ type: 'restore', itemId: 'id-1' });

    expect(store.getState()).toEqual(before);
    expect(saveCount(storage)).toBe(saves);
  });

  it('#6 削除済みの項目（無い itemId）では何もしない（項目が増えず、記録も変わらない）', () => {
    const storage = new FakeStorage();
    const { store } = makeStore(storage);
    store.dispatch({ type: 'add', title: '本を読む', area: 'private', size: 'short' });
    store.dispatch({ type: 'complete', itemId: 'id-1', kind: 'once' });
    store.dispatch({ type: 'delete', itemId: 'id-1' });
    const before = clone(store.getState());
    expect(before.items).toEqual([]); // 前提
    expect(before.logs).toHaveLength(1); // 前提：記録は残っている
    const saves = saveCount(storage);

    store.dispatch({ type: 'restore', itemId: 'id-1' });

    expect(store.getState()).toEqual(before);
    expect(store.getState().items).toEqual([]);
    expect(saveCount(storage)).toBe(saves);
  });
});
