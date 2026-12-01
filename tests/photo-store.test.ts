import { describe, it, expect } from 'vitest';
import { STORAGE_KEY, createStore, initialState, loadState } from '../src/state/store';
import type { Log } from '../src/domain/types';
import { FakeStorage } from './helpers/fakeStorage';

// 設計 20：段階8-1 写真の保存データ（Log.photoId。データ互換）と、store の setLogPhoto・photoIdsInUse。
// 承認済みテスト項目 #1（付ける・付け直す・外す）、#2（古いデータ・変な値）、#3（元に戻すの控えにある記録の写真は「使用中」）。
// 決めごと A（案1）：写真の本体はすぐには消さず、次に開いたときに「どの記録にも付いていない写真」を消す。
// そのため「使用中」には、今の記録に加えて元に戻す先の記録の写真も入れる。

const NOW = new Date(2026, 11, 1, 12, 0, 0);

function makeStore(storage: Storage) {
  let n = 0;
  return createStore(storage, { now: () => NOW, newId: () => `id-${++n}` });
}

type SavedJson = { logs: Record<string, unknown>[] };
const saved = (storage: FakeStorage): SavedJson => JSON.parse(storage.getItem(STORAGE_KEY) as string);

const ITEM_A = { id: 'a', title: '本を読む', tags: ['読書'], area: 'private', size: 'short', active: true, createdAt: '2026-11-01T01:00:00.000Z', when: 'any', lastDoneAt: '2026-11-30T01:00:00.000Z', lastCompleteKind: 'repeat' };
const ITEM_B = { id: 'b', title: '資料を作る', tags: [], area: 'work', size: 'long', minutes: 45, active: true, createdAt: '2026-11-02T01:00:00.000Z', when: 'weekday', lastDoneAt: '2026-11-30T03:00:00.000Z', lastCompleteKind: 'repeat' };
const L1: Log = { id: 'l1', itemId: 'a', titleSnapshot: '本を読む', size: 'short', doneAt: '2026-11-30T01:00:00.000Z', kind: 'repeat' };
const L2: Log = { id: 'l2', itemId: 'b', titleSnapshot: '資料を作る', size: 'long', minutes: 45, doneAt: '2026-11-30T03:00:00.000Z', kind: 'repeat' };
const THEMES = [{ id: 'w1', area: 'work', text: '定時で帰る' }];
const THEME_LOG = [{ area: 'work', text: '定時で帰る', from: '2026-11-20' }];
const AVOIDS = [{ id: 'v1', title: '二度寝', createdAt: '2026-11-01T01:00:00.000Z', days: ['2026-11-29'] }];
const VISIT = { days: ['2026-11-29', '2026-11-30'] };
const PREFS = { area: 'all', sizeFilter: 'all', sort: 'size', lastArea: 'private', lastSize: 'short', dockOpen: true, tutorialDone: true, checkHintDone: true };

/** 保存データ（logs だけ差し替えられる。省略時は写真の無い L1・L2） */
function data(logs: unknown[] = [L1, L2]): FakeStorage {
  return new FakeStorage({
    [STORAGE_KEY]: JSON.stringify({ version: 1, items: [ITEM_A, ITEM_B], logs, themes: THEMES, themeLog: THEME_LOG, avoids: AVOIDS, visit: VISIT, prefs: PREFS }),
  });
}

const withPhoto = (l: Log, photoId: string): Log => ({ ...l, photoId });
const sorted = (ids: string[]) => [...ids].sort();

// ---- #1 付ける ----

describe('#1 setLogPhoto：付ける', () => {
  it('#1 記録に photoId が付いて保存され、読み直しても残る。ほかの記録・データは変わらない', () => {
    const storage = data();
    const store = makeStore(storage);
    const before = store.getState();

    store.dispatch({ type: 'setLogPhoto', logId: 'l1', photoId: 'p1' });

    const expected = [withPhoto(L1, 'p1'), L2];
    expect(store.getState()).toEqual({ ...before, logs: expected });
    expect(store.getState().logs[1]).not.toHaveProperty('photoId');
    expect(saved(storage).logs).toEqual(expected);
    expect(loadState(storage, NOW).logs).toEqual(expected);
    expect(makeStore(storage).getState().logs).toEqual(expected);
  });

  it('#1 付け直すと photoId が入れ替わる（保存データも）', () => {
    const storage = data([withPhoto(L1, 'p1'), L2]);
    const store = makeStore(storage);

    store.dispatch({ type: 'setLogPhoto', logId: 'l1', photoId: 'p2' });

    expect(store.getState().logs).toEqual([withPhoto(L1, 'p2'), L2]);
    expect(saved(storage).logs).toEqual([withPhoto(L1, 'p2'), L2]);
    expect(store.photoIdsInUse()).toEqual(['p2']);
  });

  it('#1 付けても元に戻す先は作らない（元に戻す先が無いときは無いまま）', () => {
    const store = makeStore(data());

    store.dispatch({ type: 'setLogPhoto', logId: 'l1', photoId: 'p1' });

    expect(store.canUndo()).toBe(false);
  });

  it('#1 完了の直後に付けても、元に戻す先はそのまま残り、元に戻すと完了ごと戻る（付けた写真は使用中でなくなる）', () => {
    const storage = data();
    const store = makeStore(storage);
    store.dispatch({ type: 'complete', itemId: 'a', kind: 'repeat' });
    expect(store.canUndo()).toBe(true); // 前提
    expect(store.getState().logs.map((l) => l.id)).toEqual(['l1', 'l2', 'id-1']); // 前提

    store.dispatch({ type: 'setLogPhoto', logId: 'id-1', photoId: 'p1' });

    expect(store.getState().logs[2]).toMatchObject({ id: 'id-1', itemId: 'a', photoId: 'p1' });
    expect(saved(storage).logs[2]).toMatchObject({ id: 'id-1', photoId: 'p1' });
    expect(store.canUndo()).toBe(true);
    expect(store.photoIdsInUse()).toEqual(['p1']);

    store.undo();

    expect(store.getState().logs).toEqual([L1, L2]);
    expect(store.getState().items).toEqual(loadState(data(), NOW).items);
    expect(saved(storage).logs).toEqual([L1, L2]);
    expect(store.photoIdsInUse()).toEqual([]);
  });

  it('#1 元に戻す先の中に同じ記録があれば、そこにも同じ photoId が付く（ほかの操作を元に戻しても写真は外れない）', () => {
    const storage = data();
    const store = makeStore(storage);
    store.dispatch({ type: 'deleteLog', logId: 'l2' });
    expect(store.canUndo()).toBe(true); // 前提

    store.dispatch({ type: 'setLogPhoto', logId: 'l1', photoId: 'p1' });

    expect(store.getState().logs).toEqual([withPhoto(L1, 'p1')]);
    expect(store.canUndo()).toBe(true);

    store.undo();

    expect(store.getState().logs).toEqual([withPhoto(L1, 'p1'), L2]);
    expect(saved(storage).logs).toEqual([withPhoto(L1, 'p1'), L2]);
    expect(store.photoIdsInUse()).toEqual(['p1']);
  });

  it('#1 元に戻す先の中の写真も付け直したものに入れ替わる', () => {
    const store = makeStore(data([withPhoto(L1, 'p1'), L2]));
    store.dispatch({ type: 'deleteLog', logId: 'l2' });

    store.dispatch({ type: 'setLogPhoto', logId: 'l1', photoId: 'p2' });

    expect(store.photoIdsInUse()).toEqual(['p2']);
    store.undo();
    expect(store.getState().logs).toEqual([withPhoto(L1, 'p2'), L2]);
  });
});

// ---- #1 外す ----

describe('#1 setLogPhoto：外す（photoId なし）', () => {
  it('#1 記録から photoId のプロパティごと消えて保存される。元に戻すと photoId が戻る', () => {
    const storage = data([withPhoto(L1, 'p1'), withPhoto(L2, 'p2')]);
    const store = makeStore(storage);

    store.dispatch({ type: 'setLogPhoto', logId: 'l1' });

    expect(store.getState().logs).toEqual([L1, withPhoto(L2, 'p2')]);
    expect(store.getState().logs[0]).not.toHaveProperty('photoId');
    expect(saved(storage).logs).toEqual([L1, withPhoto(L2, 'p2')]);
    expect(saved(storage).logs[0]).not.toHaveProperty('photoId');
    expect(store.canUndo()).toBe(true);

    store.undo();

    expect(store.getState().logs).toEqual([withPhoto(L1, 'p1'), withPhoto(L2, 'p2')]);
    expect(saved(storage).logs).toEqual([withPhoto(L1, 'p1'), withPhoto(L2, 'p2')]);
    expect(store.canUndo()).toBe(false);
  });

  it('#3 外した写真は、元に戻せるあいだは使用中。元に戻す先が無くなる（読み直す）と使用中でなくなる', () => {
    const store = makeStore(data([withPhoto(L1, 'p1'), withPhoto(L2, 'p2')]));

    store.dispatch({ type: 'setLogPhoto', logId: 'l1' });

    expect(sorted(store.photoIdsInUse())).toEqual(['p1', 'p2']);

    store.reload();

    expect(store.photoIdsInUse()).toEqual(['p2']);
  });
});

// ---- #1 何もしないとき ----

describe('#1 setLogPhoto：何もしないとき（状態・保存データ・canUndo() は変わらない）', () => {
  it.each([
    ['無い logId に付ける', { type: 'setLogPhoto', logId: 'nope', photoId: 'p1' } as const],
    ['無い logId から外す', { type: 'setLogPhoto', logId: 'nope' } as const],
    ['写真の無い記録から外す', { type: 'setLogPhoto', logId: 'l1' } as const],
  ])('#1 %s（元に戻す先が無いとき）→ 何もしない', (_label, action) => {
    const storage = data([L1, withPhoto(L2, 'p2')]);
    const store = makeStore(storage);
    const before = store.getState();
    const raw = storage.getItem(STORAGE_KEY);
    const calls = storage.calls.length;

    store.dispatch(action);

    expect(store.getState()).toEqual(before);
    expect(storage.getItem(STORAGE_KEY)).toBe(raw);
    expect(storage.calls.length).toBe(calls);
    expect(store.canUndo()).toBe(false);
  });

  it.each([
    ['無い logId に付ける', { type: 'setLogPhoto', logId: 'nope', photoId: 'p1' } as const],
    ['無い logId から外す', { type: 'setLogPhoto', logId: 'nope' } as const],
    ['写真の無い記録から外す', { type: 'setLogPhoto', logId: 'l1' } as const],
    ['消した記録（元に戻す先にだけある）に付ける', { type: 'setLogPhoto', logId: 'l2', photoId: 'p1' } as const],
  ])('#1 %s（元に戻す先があるとき）→ 何もしない。元に戻す先も変わらず、元に戻すと消す前に戻る', (_label, action) => {
    const storage = data();
    const store = makeStore(storage);
    store.dispatch({ type: 'deleteLog', logId: 'l2' });
    const before = store.getState();
    const raw = storage.getItem(STORAGE_KEY);
    const calls = storage.calls.length;

    store.dispatch(action);

    expect(store.getState()).toEqual(before);
    expect(storage.getItem(STORAGE_KEY)).toBe(raw);
    expect(storage.calls.length).toBe(calls);
    expect(store.canUndo()).toBe(true);
    expect(store.photoIdsInUse()).toEqual([]);

    store.undo();

    expect(store.getState().logs).toEqual([L1, L2]);
    expect(store.getState().logs[1]).not.toHaveProperty('photoId');
  });
});

// ---- #3 photoIdsInUse ----

describe('#3 photoIdsInUse', () => {
  it('#3 今の記録に付いている photoId だけ（写真の無い記録は入らない）', () => {
    const L3: Log = { ...L1, id: 'l3', doneAt: '2026-11-30T05:00:00.000Z' };
    const store = makeStore(data([withPhoto(L1, 'p1'), L2, withPhoto(L3, 'p3')]));

    expect(sorted(store.photoIdsInUse())).toEqual(['p1', 'p3']);
  });

  it('#3 写真がどこにも無ければ []', () => {
    expect(makeStore(data()).photoIdsInUse()).toEqual([]);
    expect(makeStore(new FakeStorage()).photoIdsInUse()).toEqual([]);
  });

  it('#3 元に戻す先にだけある記録（消した記録）の写真も入る。今と元に戻す先の両方にある写真は1つだけ', () => {
    const store = makeStore(data([withPhoto(L1, 'p1'), withPhoto(L2, 'p2')]));

    store.dispatch({ type: 'deleteLog', logId: 'l2' });

    expect(store.getState().logs).toEqual([withPhoto(L1, 'p1')]); // 前提
    expect(sorted(store.photoIdsInUse())).toEqual(['p1', 'p2']);

    store.undo();

    expect(sorted(store.photoIdsInUse())).toEqual(['p1', 'p2']);
  });

  it('#3 記録を消したあと、元に戻す先が無くなる（読み直す）と、その写真は使用中でなくなる', () => {
    const store = makeStore(data([withPhoto(L1, 'p1'), withPhoto(L2, 'p2')]));
    store.dispatch({ type: 'deleteLog', logId: 'l2' });

    store.reload();

    expect(store.photoIdsInUse()).toEqual(['p1']);
  });
});

// ---- #2 読み込み ----

describe('#2 photoId の無い古いデータ', () => {
  it('#2 記録は photoId を持たないまま読む。ほかのデータはそのまま、退避キーも作らない', () => {
    const storage = data();

    for (const s of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(s.logs).toEqual([L1, L2]);
      for (const l of s.logs) expect(l).not.toHaveProperty('photoId');
      expect(s.themes).toEqual(THEMES);
      expect(s.themeLog).toEqual(THEME_LOG);
      expect(s.avoids).toEqual(AVOIDS);
      expect(s.visit).toEqual(VISIT);
    }
    expect(makeStore(storage).photoIdsInUse()).toEqual([]);
    expect(storage.keys()).toEqual([STORAGE_KEY]);
  });
});

describe('#2 正しい photoId はそのまま読む', () => {
  it('#2 空でない文字列の photoId は残る（写真の無い記録には付かない）', () => {
    const storage = data([withPhoto(L1, 'p1'), L2]);

    for (const s of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(s.logs).toEqual([withPhoto(L1, 'p1'), L2]);
      expect(s.logs[1]).not.toHaveProperty('photoId');
    }
    expect(makeStore(storage).photoIdsInUse()).toEqual(['p1']);
  });
});

describe('#2 変な photoId は、photoId だけを捨てて読む（記録自体・ほかのデータは失わない）', () => {
  it.each([
    ['数 1', 1],
    ['空文字', ''],
    ['null', null],
    ['true', true],
    ['オブジェクト', {}],
    ['配列', ['p1']],
  ])('#2 Log.photoId が %s → photoId だけ捨てる。ほかの記録の写真・ほかのデータは残り、退避キーも作らない', (_label, v) => {
    const storage = data([{ ...L1, photoId: v }, withPhoto(L2, 'p2')]);

    for (const s of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(s.logs).toEqual([L1, withPhoto(L2, 'p2')]);
      expect(s.logs[0]).not.toHaveProperty('photoId');
      expect(s).toEqual(loadState(data([L1, withPhoto(L2, 'p2')]), NOW));
    }
    expect(makeStore(storage).photoIdsInUse()).toEqual(['p2']);
    expect(storage.keys()).toEqual([STORAGE_KEY]);
  });
});

// ---- resetAll ----

describe('resetAll', () => {
  it('resetAll のあとは photoIdsInUse() が []（元に戻す先にあった写真も入らない）', () => {
    const storage = data([withPhoto(L1, 'p1'), withPhoto(L2, 'p2')]);
    const store = makeStore(storage);
    store.dispatch({ type: 'deleteLog', logId: 'l2' });
    expect(sorted(store.photoIdsInUse())).toEqual(['p1', 'p2']); // 前提

    store.resetAll();

    expect(store.photoIdsInUse()).toEqual([]);
    expect(store.getState()).toEqual(initialState());
    expect(storage.keys()).toEqual([]);
  });
});
