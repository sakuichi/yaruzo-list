import { describe, it, expect } from 'vitest';
import { STORAGE_KEY, createStore, initialState, loadState } from '../src/state/store';
import { FakeStorage } from './helpers/fakeStorage';

// 時間のグループの折り畳み（設計案 8 の承認済みテスト項目 #7：古いデータ・変な値の読み込み、#8：畳んだグループへの登録）

const NOW = new Date(2026, 10, 30, 12, 0, 0);

function makeStore(storage: Storage) {
  let n = 0;
  return createStore(storage, { now: () => NOW, newId: () => `id-${++n}` });
}

const ITEM = {
  id: 'a',
  title: '本を読む',
  tags: ['読書'],
  area: 'private',
  size: 'short',
  active: true,
  createdAt: '2026-11-01T03:00:00.000Z',
  when: 'any',
};

/** 段階2 の形の保存データ（prefs に collapsed が無い）。extra で prefs に足す・上書きする */
function savedData(extra: Record<string, unknown> = {}): string {
  return JSON.stringify({
    version: 1,
    items: [ITEM],
    logs: [],
    prefs: {
      area: 'work',
      sizeFilter: 'long',
      sort: 'created',
      lastArea: 'work',
      lastSize: 'long',
      dockOpen: false,
      palette: 'forest',
      installGuideDone: true,
      ...extra,
    },
  });
}

/** 保存されている prefs.collapsed を取り出す */
function savedCollapsed(storage: FakeStorage): unknown {
  return (JSON.parse(storage.getItem(STORAGE_KEY) as string) as { prefs: { collapsed: unknown } }).prefs.collapsed;
}

/** 保存データの setItem（本体のキー）の回数 */
function saveCount(storage: FakeStorage): number {
  return storage.calls.filter((c) => c.method === 'setItem' && c.key === STORAGE_KEY).length;
}

describe('#7 collapsed の無い古いデータ・変な値の読み込み', () => {
  it('#7 初期状態の collapsed は { short: false, long: false }（両方開いている）', () => {
    expect(initialState().prefs.collapsed).toEqual({ short: false, long: false });
  });

  it('#7 collapsed の無い古いデータは両方開いた状態で読み込み、項目とほかの設定はそのまま', () => {
    const storage = new FakeStorage({ [STORAGE_KEY]: savedData() });

    const s = loadState(storage, NOW);

    expect(s.prefs).toEqual({
      area: 'work',
      sizeFilter: 'long',
      sort: 'created',
      lastArea: 'work',
      lastSize: 'long',
      dockOpen: false,
      palette: 'forest',
      installGuideDone: true,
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
    expect(s.items).toEqual([ITEM]);
  });

  it.each<[string, unknown, { short: boolean; long: boolean }]>([
    ['文字列', 'x', { short: false, long: false }],
    ['数値', 1, { short: false, long: false }],
    ['true', true, { short: false, long: false }],
    ['null', null, { short: false, long: false }],
    ['配列', [true, true], { short: false, long: false }],
    ['空のオブジェクト', {}, { short: false, long: false }],
    ['short だけある', { short: true }, { short: true, long: false }],
    ['long だけある', { long: true }, { short: false, long: true }],
    ['short が文字列', { short: 'yes', long: true }, { short: false, long: true }],
    ['long が数値', { short: true, long: 1 }, { short: true, long: false }],
    ['両方 null', { short: null, long: null }, { short: false, long: false }],
  ])('#7 collapsed が %s（%o）なら %o で読み込み、項目とほかの設定はそのまま', (_label, v, expected) => {
    const storage = new FakeStorage({ [STORAGE_KEY]: savedData({ collapsed: v }) });

    const s = loadState(storage, NOW);

    expect(s.prefs.collapsed).toEqual(expected);
    expect(s.items).toEqual([ITEM]);
    expect(s.prefs.palette).toBe('forest');
    expect(s.prefs.installGuideDone).toBe(true);
    expect(s.prefs.sort).toBe('created');
    expect(s.prefs.dockOpen).toBe(false);
    expect(s.prefs.lastSize).toBe('long');
  });

  it('#7 正しい値（{ short: true, long: true }）はそのまま読み込む', () => {
    const storage = new FakeStorage({ [STORAGE_KEY]: savedData({ collapsed: { short: true, long: true } }) });

    expect(loadState(storage, NOW).prefs.collapsed).toEqual({ short: true, long: true });
  });

});

describe('#8 畳んだグループに登録すると、そのグループが開く', () => {
  /** 両方畳んだ状態の保存データ（項目1件）から始める */
  function bothCollapsed(): FakeStorage {
    return new FakeStorage({ [STORAGE_KEY]: savedData({ collapsed: { short: true, long: true } }) });
  }

  it('#8 「5分」に1件登録すると short だけ開き、long は畳んだまま。同じ保存（1回）で記録される', () => {
    const storage = bothCollapsed();
    const store = makeStore(storage);
    const before = saveCount(storage);

    store.dispatch({ type: 'add', title: '散歩', area: 'private', size: 'short' });

    expect(store.getState().prefs.collapsed).toEqual({ short: false, long: true });
    expect(store.getState().items.map((i) => i.title)).toContain('散歩');
    expect(saveCount(storage) - before).toBe(1);
    expect(savedCollapsed(storage)).toEqual({ short: false, long: true });
    expect(makeStore(storage).getState().prefs.collapsed).toEqual({ short: false, long: true });
  });

  it('#8 「時間あり」に1件登録すると long だけ開き、short は畳んだまま', () => {
    const storage = bothCollapsed();
    const store = makeStore(storage);
    const before = saveCount(storage);

    store.dispatch({ type: 'add', title: '資料を作る', area: 'work', size: 'long' });

    expect(store.getState().prefs.collapsed).toEqual({ short: true, long: false });
    expect(saveCount(storage) - before).toBe(1);
    expect(savedCollapsed(storage)).toEqual({ short: true, long: false });
  });

  it('#8 空白だけのタイトルで登録されなかったときは collapsed を変えない', () => {
    const storage = bothCollapsed();
    const store = makeStore(storage);

    store.dispatch({ type: 'add', title: '   ', area: 'private', size: 'short' });

    expect(store.getState().prefs.collapsed).toEqual({ short: true, long: true });
    expect(store.getState().items.map((i) => i.title)).toEqual(['本を読む']);
    expect(loadState(storage, NOW).prefs.collapsed).toEqual({ short: true, long: true });
  });

  it('#8 まとめて登録（addMany）で「時間あり」に登録すると long だけ開き、short は畳んだまま。同じ保存（1回）で記録される', () => {
    const storage = bothCollapsed();
    const store = makeStore(storage);
    const before = saveCount(storage);

    store.dispatch({ type: 'addMany', entries: [{ title: '資料を作る' }, { title: '記事を読む', url: 'https://example.com/a' }], area: 'work', size: 'long' });

    expect(store.getState().prefs.collapsed).toEqual({ short: true, long: false });
    expect(store.getState().items.map((i) => i.title)).toEqual(expect.arrayContaining(['資料を作る', '記事を読む']));
    expect(saveCount(storage) - before).toBe(1);
    expect(savedCollapsed(storage)).toEqual({ short: true, long: false });
  });

  it('#8 まとめて登録（addMany）で「5分」に登録すると short だけ開き、long は畳んだまま', () => {
    const storage = bothCollapsed();
    const store = makeStore(storage);

    store.dispatch({ type: 'addMany', entries: [{ title: '牛乳を買う' }], area: 'private', size: 'short' });

    expect(store.getState().prefs.collapsed).toEqual({ short: false, long: true });
    expect(savedCollapsed(storage)).toEqual({ short: false, long: true });
  });
});
