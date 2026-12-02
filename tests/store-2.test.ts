import { describe, it, expect, vi } from 'vitest';
import { STORAGE_KEY, createStore, initialState, loadState } from '../src/state/store';
import type { PaletteId } from '../src/domain/palettes';
import { FakeStorage } from './helpers/fakeStorage';

// 段階2 の store のテスト（承認済みテスト項目 #2：配色の設定の読み込み、#3：全削除）

const NOW = new Date(2026, 10, 30, 12, 0, 0);

function makeStore(storage: Storage) {
  let n = 0;
  return createStore(storage, { now: () => NOW, newId: () => `id-${++n}` });
}

/** 段階1 の形の保存データ（prefs に palette・installGuideDone が無い） */
function stage1Data(prefs: Record<string, unknown> = {}): string {
  return JSON.stringify({
    version: 1,
    items: [
      {
        id: 'a',
        title: '本を読む',
        tags: ['読書'],
        area: 'private',
        size: 'short',
        active: true,
        createdAt: '2026-11-01T03:00:00.000Z',
        when: 'any',
      },
    ],
    logs: [],
    prefs: { area: 'work', sizeFilter: 'long', sort: 'created', lastArea: 'work', lastSize: 'long', dockOpen: false, ...prefs },
  });
}

describe('#2 配色・案内表示済みの設定の読み込み', () => {
  it('#2 初期状態の配色は standard、案内表示済みは false', () => {
    expect(initialState().prefs.palette).toBe('standard');
    expect(initialState().prefs.installGuideDone).toBe(false);
  });

  it('#2 配色の設定がない古いデータ（段階1）は standard・false で補い、項目とほかの設定はそのまま', () => {
    const storage = new FakeStorage({ [STORAGE_KEY]: stage1Data() });

    const s = loadState(storage, NOW);

    expect(s.prefs).toEqual({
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
      recentTags: ['読書'],
      tutorialDone: true,
      checkHintDone: true,
      shareWorkOn: false,
      shareMode: 'text',
      favoriteTags: [],
      origin: 'tokyo',
    });
    expect(s.items.map((i) => i.title)).toEqual(['本を読む']);
  });

  it.each([
    ['知らない名前', 'pink'],
    ['大文字違い', 'Standard'],
    ['空文字', ''],
    ['数値', 3],
    ['null', null],
    ['オブジェクト', { id: 'forest' }],
  ])('#2 配色が %s（%o）なら standard になり、項目は失わない', (_label, v) => {
    const storage = new FakeStorage({ [STORAGE_KEY]: stage1Data({ palette: v, installGuideDone: true }) });

    const s = loadState(storage, NOW);

    expect(s.prefs.palette).toBe('standard');
    expect(s.prefs.installGuideDone).toBe(true);
    expect(s.items.map((i) => i.title)).toEqual(['本を読む']);
    expect(s.prefs.dockOpen).toBe(false);
  });

  it.each([
    ['文字列の true', 'true'],
    ['数値の 1', 1],
    ['null', null],
  ])('#2 案内表示済みが boolean でない（%s）なら false になる', (_label, v) => {
    const storage = new FakeStorage({ [STORAGE_KEY]: stage1Data({ palette: 'forest', installGuideDone: v }) });

    const s = loadState(storage, NOW);

    expect(s.prefs.installGuideDone).toBe(false);
    expect(s.prefs.palette).toBe('forest');
  });

  it.each<PaletteId>(['standard', 'vivid', 'forest', 'gorgeous', 'natural'])(
    '#2 setPrefs で配色 %s を選ぶと保存され、読み直しても同じ',
    (palette) => {
      const storage = new FakeStorage();
      const store = makeStore(storage);

      store.dispatch({ type: 'setPrefs', patch: { palette } });

      expect(store.getState().prefs.palette).toBe(palette);
      expect(loadState(storage, NOW).prefs.palette).toBe(palette);
      expect(makeStore(storage).getState().prefs.palette).toBe(palette);
    },
  );

  it('#2 setPrefs で案内表示済み（true）が保存され、読み直しても true', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);

    store.dispatch({ type: 'setPrefs', patch: { installGuideDone: true } });

    expect(store.getState().prefs.installGuideDone).toBe(true);
    expect(loadState(storage, NOW).prefs.installGuideDone).toBe(true);
  });
});

describe('#3 全削除（resetAll）', () => {
  const OTHER_APPS = {
    'neko-wakai:records': '[{"id":1,"name":"たま"}]',
    'memo:yaruzo-list:copy': 'ほかのアプリが yaruzo-list: を含む名前で保存したもの',
    'yaruzo-list-old-style': '接頭辞がコロンでない（このアプリのキーではない）',
  };

  /** このアプリのキー（本体・バックアップ2つ・将来のキー）と他アプリのキーが混ざった storage */
  function mixedStorage(): FakeStorage {
    return new FakeStorage({
      'neko-wakai:records': OTHER_APPS['neko-wakai:records'],
      [STORAGE_KEY]: stage1Data(),
      'yaruzo-list:data-broken-1764000000000': '{broken1',
      'memo:yaruzo-list:copy': OTHER_APPS['memo:yaruzo-list:copy'],
      'yaruzo-list:data-broken-1764000000001': '{broken2',
      'yaruzo-list-old-style': OTHER_APPS['yaruzo-list-old-style'],
      'yaruzo-list:future': 'x',
    });
  }

  it('#3 yaruzo-list: で始まるキー（バックアップも含む）だけを removeItem で消し、他アプリのキーは中身ごと残る', () => {
    const storage = mixedStorage();
    const store = makeStore(storage);

    store.resetAll();

    const keys = storage.keys();
    expect(keys.filter((k) => k.startsWith('yaruzo-list:data-broken-'))).toEqual([]);
    expect(keys.filter((k) => k.startsWith('yaruzo-list:') && k !== STORAGE_KEY)).toEqual([]);
    for (const [k, v] of Object.entries(OTHER_APPS)) {
      expect(storage.getItem(k)).toBe(v);
    }
    const removed = storage.calls.filter((c) => c.method === 'removeItem').map((c) => c.key);
    expect([...new Set(removed)].sort()).toEqual(
      [STORAGE_KEY, 'yaruzo-list:data-broken-1764000000000', 'yaruzo-list:data-broken-1764000000001', 'yaruzo-list:future'].sort(),
    );
  });

  it('#3 clear() は呼ばない', () => {
    const storage = mixedStorage();
    const store = makeStore(storage);

    store.resetAll();

    expect(storage.calls.filter((c) => c.method === 'clear')).toEqual([]);
  });

  it('#3 消したあとの状態は initialState() と等しく、保存内容を読み直しても項目は残っていない', () => {
    const storage = mixedStorage();
    const store = makeStore(storage);
    store.dispatch({ type: 'add', title: '散歩', area: 'private', size: 'short' });
    store.dispatch({ type: 'setPrefs', patch: { palette: 'vivid', installGuideDone: true } });

    store.resetAll();

    expect(store.getState()).toEqual(initialState());
    expect(loadState(storage, NOW)).toEqual(initialState());
    expect(makeStore(storage).getState()).toEqual(initialState());
  });

  it('#3 読み込み時に作られたバックアップ（yaruzo-list:data-broken-<時刻>）も消える', () => {
    const storage = new FakeStorage({ [STORAGE_KEY]: '{broken', 'neko-wakai:records': '1' });
    const store = makeStore(storage);
    expect(storage.keys().some((k) => k.startsWith('yaruzo-list:data-broken-'))).toBe(true); // 前提：退避された

    store.resetAll();

    expect(storage.keys().filter((k) => k.startsWith('yaruzo-list:data-broken-'))).toEqual([]);
    expect(storage.getItem('neko-wakai:records')).toBe('1');
    expect(store.getState()).toEqual(initialState());
  });

  it('#3 消したあとは元に戻せない（canUndo() が false）', () => {
    const store = makeStore(new FakeStorage());
    store.dispatch({ type: 'add', title: 'A', area: 'work', size: 'short' });
    const id = store.getState().items[0].id;
    store.dispatch({ type: 'complete', itemId: id, kind: 'repeat' });
    expect(store.canUndo()).toBe(true);

    store.resetAll();

    expect(store.canUndo()).toBe(false);
    store.undo();
    expect(store.getState()).toEqual(initialState());
  });

  it('#3 subscribe した関数に初期状態が通知される', () => {
    const store = makeStore(mixedStorage());
    const fn = vi.fn();
    store.subscribe(fn);

    store.resetAll();

    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn.mock.calls[0][0]).toEqual(initialState());
  });
});
