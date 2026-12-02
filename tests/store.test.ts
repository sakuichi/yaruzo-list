import { describe, it, expect } from 'vitest';
import { STORAGE_KEY, initialState, loadState, saveState, createStore } from '../src/state/store';
import type { AppState } from '../src/domain/types';
import { FakeStorage } from './helpers/fakeStorage';

const NOW = new Date(2026, 10, 28, 12, 0, 0);

function makeStore(storage: Storage) {
  let n = 0;
  return createStore(storage, { now: () => NOW, newId: () => `id-${++n}` });
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

describe('initialState', () => {
  // #6（「初期状態」の中身）
  it('#6 初期状態は items/logs が空、prefs が既定値', () => {
    expect(initialState()).toEqual({
      version: 1,
      items: [],
      logs: [],
      themes: [],
      themeLog: [],
      avoids: [],
      visit: { days: [] },
      prefs: {
        area: 'all',
        sizeFilter: 'all',
        sort: 'size',
        lastArea: 'private',
        lastSize: 'short',
        dockOpen: true,
        palette: 'standard',
        installGuideDone: false,
        collapsed: { short: false, long: false },
        dayStartHour: 4,
        weekStart: 1,
        themeBarCollapsed: true,
        recentTags: [],
        tutorialDone: false,
        checkHintDone: false,
        shareWorkOn: false,
        shareMode: 'text',
        favoriteTags: [],
        origin: 'tokyo',
      },
    });
  });
});

describe('store：登録', () => {
  // #1
  it('#1 add で、trim 済みタイトル・分野・時間区分・登録日時を持つ項目が1件増える', () => {
    const store = makeStore(new FakeStorage());
    store.dispatch({ type: 'add', title: '  洗濯する ', area: 'private', size: 'long' });

    const { items } = store.getState();
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe('洗濯する');
    expect(items[0].area).toBe('private');
    expect(items[0].size).toBe('long');
    expect(items[0].createdAt).toBe(NOW.toISOString());
    expect(items[0].active).toBe(true);
  });

  // #2
  it('#2 空白だけのタイトルは登録されない', () => {
    const store = makeStore(new FakeStorage());
    store.dispatch({ type: 'add', title: '    ', area: 'work', size: 'short' });
    expect(store.getState().items).toEqual([]);
  });
});

describe('store：完了', () => {
  // #3
  it('#3 once で完了すると active=false になり、Log が1件増える（kind=once）', () => {
    const store = makeStore(new FakeStorage());
    store.dispatch({ type: 'add', title: '本を返す', area: 'private', size: 'short' });
    const id = store.getState().items[0].id;

    store.dispatch({ type: 'complete', itemId: id, kind: 'once' });

    const s = store.getState();
    const item = s.items.find((i) => i.id === id)!;
    expect(item.active).toBe(false);
    expect(item.lastDoneAt).toBe(NOW.toISOString());
    expect(item.lastCompleteKind).toBe('once');
    expect(s.logs).toHaveLength(1);
    expect(s.logs[0].itemId).toBe(id);
    expect(s.logs[0].kind).toBe('once');
    expect(s.logs[0].titleSnapshot).toBe('本を返す');
    expect(s.logs[0].doneAt).toBe(NOW.toISOString());
  });

  it('#3 repeat で完了すると active のまま lastDoneAt が更新され、Log が1件増える（kind=repeat）', () => {
    const store = makeStore(new FakeStorage());
    store.dispatch({ type: 'add', title: 'ストレッチ', area: 'private', size: 'short' });
    const id = store.getState().items[0].id;

    store.dispatch({ type: 'complete', itemId: id, kind: 'repeat' });

    const s = store.getState();
    const item = s.items.find((i) => i.id === id)!;
    expect(item.active).toBe(true);
    expect(item.lastDoneAt).toBe(NOW.toISOString());
    expect(item.lastCompleteKind).toBe('repeat');
    expect(s.logs).toHaveLength(1);
    expect(s.logs[0].itemId).toBe(id);
    expect(s.logs[0].kind).toBe('repeat');
  });
});

describe('store：undo', () => {
  // #4
  it('#4 完了の直後に undo すると直前の状態に戻り、記録も消える（保存内容も戻る）', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);
    store.dispatch({ type: 'add', title: 'メール整理', area: 'work', size: 'short' });
    const id = store.getState().items[0].id;
    const before = clone(store.getState());

    store.dispatch({ type: 'complete', itemId: id, kind: 'once' });
    expect(store.canUndo()).toBe(true);
    store.undo();

    expect(store.getState()).toEqual(before);
    expect(store.getState().logs).toEqual([]);
    expect(loadState(storage, NOW)).toEqual(before);
  });

  it('#4 削除の直後に undo すると直前の状態に戻る（保存内容も戻る）', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);
    store.dispatch({ type: 'add', title: '日記を書く', area: 'private', size: 'long' });
    const id = store.getState().items[0].id;
    store.dispatch({ type: 'complete', itemId: id, kind: 'repeat' });
    const before = clone(store.getState());

    store.dispatch({ type: 'delete', itemId: id });
    expect(store.canUndo()).toBe(true);
    store.undo();

    expect(store.getState()).toEqual(before);
    expect(store.getState().items.map((i) => i.id)).toEqual([id]);
    expect(store.getState().logs).toHaveLength(1);
    expect(loadState(storage, NOW)).toEqual(before);
  });
});

describe('store：保存と読み込み', () => {
  // #5
  const state: AppState = {
    version: 1,
    items: [
      {
        id: 'i1',
        title: '英単語',
        tags: ['勉強'],
        url: 'https://example.com/a',
        area: 'private',
        size: 'short',
        active: true,
        createdAt: new Date(2026, 10, 1, 9, 0).toISOString(),
        lastDoneAt: new Date(2026, 10, 20, 21, 0).toISOString(),
        lastCompleteKind: 'repeat',
        when: 'holiday',
      },
      {
        id: 'i2',
        title: '資料作成',
        tags: [],
        area: 'work',
        size: 'long',
        active: false,
        createdAt: new Date(2026, 10, 2, 10, 0).toISOString(),
        lastDoneAt: new Date(2026, 10, 21, 15, 0).toISOString(),
        lastCompleteKind: 'once',
        when: 'weekday',
      },
    ],
    logs: [
      { id: 'l1', itemId: 'i1', titleSnapshot: '英単語', size: 'short', doneAt: new Date(2026, 10, 20, 21, 0).toISOString(), kind: 'repeat' },
      { id: 'l2', itemId: 'i2', titleSnapshot: '資料作成', size: 'long', doneAt: new Date(2026, 10, 21, 15, 0).toISOString(), kind: 'once' },
    ],
    themes: [],
    themeLog: [],
    avoids: [],
    visit: { days: [] },
    prefs: {
      area: 'work',
      sizeFilter: 'long',
      sort: 'created',
      lastArea: 'work',
      lastSize: 'long',
      dockOpen: false,
      palette: 'standard',
      installGuideDone: false,
      collapsed: { short: false, long: false },
      dayStartHour: 4,
      weekStart: 1,
      themeBarCollapsed: true,
      recentTags: [],
      tutorialDone: true,
      checkHintDone: true,
      shareWorkOn: false,
      shareMode: 'text',
      favoriteTags: [],
      origin: 'tokyo',
    },
  };

  it('#5 saveState → loadState で items・logs・prefs がすべて同じに戻る', () => {
    const storage = new FakeStorage();
    saveState(storage, clone(state));
    expect(loadState(storage, NOW)).toEqual(state);
  });

  it('#5 store で操作した内容は、同じ storage で createStore し直すと同じに戻る', () => {
    const storage = new FakeStorage();
    const store1 = makeStore(storage);
    store1.dispatch({ type: 'add', title: '散歩', area: 'private', size: 'short' });
    store1.dispatch({ type: 'add', title: '見積もり', area: 'work', size: 'long' });
    const id = store1.getState().items.find((i) => i.title === '散歩')!.id;
    store1.dispatch({ type: 'complete', itemId: id, kind: 'repeat' });
    store1.dispatch({ type: 'setPrefs', patch: { area: 'work', sizeFilter: 'long', sort: 'created', dockOpen: false } });
    const saved = clone(store1.getState());

    const store2 = makeStore(storage);
    expect(store2.getState()).toEqual(saved);
    expect(store2.getState().prefs).toMatchObject({ area: 'work', sizeFilter: 'long', sort: 'created', dockOpen: false });
    expect(store2.getState().items).toHaveLength(2);
    expect(store2.getState().logs).toHaveLength(1);
  });

  // #6
  it('#6 保存データが JSON として読めないときは初期状態を返し、元の文字列を yaruzo-list:data-broken- で始まる別キーへ退避する', () => {
    const broken = '{"version":1,"items":[{"id":';
    const storage = new FakeStorage({ [STORAGE_KEY]: broken });

    const loaded = loadState(storage, NOW);

    expect(loaded).toEqual(initialState());
    const backupKeys = storage.keys().filter((k) => k.startsWith('yaruzo-list:data-broken-'));
    expect(backupKeys).toHaveLength(1);
    expect(storage.getItem(backupKeys[0])).toBe(broken);
  });

  it('#6 保存データが壊れていても createStore は初期状態で起動する', () => {
    const broken = 'not json at all';
    const storage = new FakeStorage({ [STORAGE_KEY]: broken });

    const store = makeStore(storage);

    expect(store.getState()).toEqual(initialState());
    const backupKeys = storage.keys().filter((k) => k.startsWith('yaruzo-list:data-broken-'));
    expect(backupKeys).toHaveLength(1);
    expect(storage.getItem(backupKeys[0])).toBe(broken);
  });
});

describe('store：他アプリのキーに触れない', () => {
  // #7
  it('#7 保存・読み込み・undo の一連の操作で yaruzo-list: 以外のキーを変更・削除せず、clear() を呼ばない', () => {
    const otherValue = '[{"date":"2026-11-27","score":3}]';
    const storage = new FakeStorage({ 'neko-wakai:records': otherValue });

    const store = makeStore(storage);
    store.dispatch({ type: 'add', title: 'A', area: 'work', size: 'short' });
    store.dispatch({ type: 'add', title: 'B', area: 'private', size: 'long' });
    const [a, b] = store.getState().items;
    store.dispatch({ type: 'complete', itemId: a.id, kind: 'once' });
    store.undo();
    store.dispatch({ type: 'delete', itemId: b.id });
    store.undo();
    store.dispatch({ type: 'setPrefs', patch: { sort: 'created' } });
    // store が実際に保存している（記録が空で素通りしていない）こと
    const writesByStore = storage.calls.filter((c) => c.method === 'setItem').length;
    saveState(storage, store.getState());
    loadState(storage, NOW);
    makeStore(storage);

    // 壊れたデータの退避の経路も通す
    storage.setItem(STORAGE_KEY, '{broken');
    loadState(storage, NOW);
    makeStore(storage);

    expect(storage.getItem('neko-wakai:records')).toBe(otherValue);
    expect(writesByStore).toBeGreaterThan(0);
    expect(storage.calls.filter((c) => c.method === 'clear')).toHaveLength(0);
    const touched = storage.calls.filter((c) => c.method !== 'clear').map((c) => c.key as string);
    expect(touched.filter((k) => !k.startsWith('yaruzo-list:'))).toEqual([]);
  });
});

describe('store：削除と記録', () => {
  // #11
  it('#11 削除すると項目は消えるが、その項目の過去の Log は残る', () => {
    const store = makeStore(new FakeStorage());
    store.dispatch({ type: 'add', title: '筋トレ', area: 'private', size: 'short' });
    const id = store.getState().items[0].id;
    store.dispatch({ type: 'complete', itemId: id, kind: 'repeat' });
    store.dispatch({ type: 'complete', itemId: id, kind: 'repeat' });

    store.dispatch({ type: 'delete', itemId: id });

    const s = store.getState();
    expect(s.items).toEqual([]);
    expect(s.logs).toHaveLength(2);
    expect(s.logs.every((l) => l.itemId === id && l.titleSnapshot === '筋トレ')).toBe(true);
  });
});
