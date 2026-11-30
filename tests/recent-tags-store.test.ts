import { describe, it, expect } from 'vitest';
import { STORAGE_KEY, createStore, initialState, loadState } from '../src/state/store';
import { FakeStorage } from './helpers/fakeStorage';

// 設計案 12：タグの候補に、最近使ったタグを出す（要件 E-5 の変更）。保存データ側。
// 承認済みテスト項目 #3（add・edit で最近のタグを覚え、保存され、読み直しても残る）・#4（古いデータ・変な値の読み込み）。

const NOW = new Date(2026, 10, 30, 12, 0, 0);

function makeStore(storage: Storage) {
  let n = 0;
  return createStore(storage, { now: () => NOW, newId: () => `id-${++n}` });
}

type SavedJson = { items: Record<string, unknown>[]; logs: Record<string, unknown>[]; prefs: Record<string, unknown> };
const saved = (storage: FakeStorage): SavedJson => JSON.parse(storage.getItem(STORAGE_KEY) as string);

/** 保存データ・読み直したあとの、どちらでも recentTags が expected になっていること */
function expectSavedRecent(storage: FakeStorage, expected: string[]) {
  expect(saved(storage).prefs.recentTags).toEqual(expected);
  expect(makeStore(storage).getState().prefs.recentTags).toEqual(expected);
  expect(loadState(storage, NOW).prefs.recentTags).toEqual(expected);
}

describe('#3 initialState：最近のタグは空', () => {
  it('#3 prefs.recentTags は []', () => {
    expect(initialState().prefs.recentTags).toEqual([]);
    expect(makeStore(new FakeStorage()).getState().prefs.recentTags).toEqual([]);
  });
});

describe('#3 add：付けたタグが最近のタグに入り、保存され、読み直しても残る', () => {
  it('#3 新しいタグを付けて登録すると先頭に入る', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);
    store.dispatch({ type: 'add', title: '本を読む', area: 'private', size: 'short', tags: ['読書会'] });
    expect(store.getState().prefs.recentTags).toEqual(['読書会']);
    expectSavedRecent(storage, ['読書会']);
  });

  it('#3 タグは整えてから覚え、プリセットのタグは入れない（付けた順のまま）', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);
    store.dispatch({ type: 'add', title: '写真を撮る', area: 'private', size: 'short', tags: [' #読書会 ', '健康', '＃カメラ'] });
    expect(store.getState().prefs.recentTags).toEqual(['読書会', 'カメラ']);
    expectSavedRecent(storage, ['読書会', 'カメラ']);
  });

  it('#3 4つ目のタグで、いちばん前に使ったものが外れる。もう入っているものは先頭へ移る', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);
    store.dispatch({ type: 'add', title: 'a', area: 'private', size: 'short', tags: ['読書会'] });
    store.dispatch({ type: 'add', title: 'b', area: 'work', size: 'long', tags: ['写真'] });
    store.dispatch({ type: 'add', title: 'c', area: 'private', size: 'short', tags: ['散歩会'] });
    expect(store.getState().prefs.recentTags).toEqual(['散歩会', '写真', '読書会']);
    store.dispatch({ type: 'add', title: 'd', area: 'private', size: 'short', tags: ['映画'] });
    expect(store.getState().prefs.recentTags).toEqual(['映画', '散歩会', '写真']);
    store.dispatch({ type: 'add', title: 'e', area: 'private', size: 'short', tags: ['写真'] });
    expect(store.getState().prefs.recentTags).toEqual(['写真', '映画', '散歩会']);
    expectSavedRecent(storage, ['写真', '映画', '散歩会']);
  });

  it('#3 タグを付けない登録では変わらない', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);
    store.dispatch({ type: 'add', title: 'a', area: 'private', size: 'short', tags: ['読書会'] });
    store.dispatch({ type: 'add', title: 'b', area: 'private', size: 'short' });
    store.dispatch({ type: 'add', title: 'c', area: 'private', size: 'short', tags: [] });
    store.dispatch({ type: 'add', title: 'd', area: 'private', size: 'short', tags: ['', '  ', '#'] });
    expect(store.getState().items).toHaveLength(4);
    expect(store.getState().prefs.recentTags).toEqual(['読書会']);
    expectSavedRecent(storage, ['読書会']);
  });

  it('#3 まとめて登録（addMany）では変わらない', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);
    store.dispatch({ type: 'add', title: 'a', area: 'private', size: 'short', tags: ['読書会'] });
    store.dispatch({ type: 'addMany', entries: [{ title: 'b' }, { title: 'c', url: 'https://example.com/' }], area: 'work', size: 'long' });
    expect(store.getState().items).toHaveLength(3);
    expect(store.getState().prefs.recentTags).toEqual(['読書会']);
    expectSavedRecent(storage, ['読書会']);
  });
});

describe('#3 edit：編集前に付いていなかったタグだけを覚える', () => {
  /** a（読書会）→ b（写真）→ c（散歩会）の順に登録。recentTags は ['散歩会', '写真', '読書会'] */
  function setup() {
    const storage = new FakeStorage();
    const store = makeStore(storage);
    store.dispatch({ type: 'add', title: 'a', area: 'private', size: 'short', tags: ['読書会'] });
    store.dispatch({ type: 'add', title: 'b', area: 'private', size: 'short', tags: ['写真'] });
    store.dispatch({ type: 'add', title: 'c', area: 'private', size: 'short', tags: ['散歩会'] });
    const id = (title: string) => store.getState().items.find((i) => i.title === title)!.id;
    expect(store.getState().prefs.recentTags).toEqual(['散歩会', '写真', '読書会']);
    return { storage, store, id };
  }

  it('#3 新しく付けたタグが先頭に入り、保存され、読み直しても残る', () => {
    const { storage, store, id } = setup();
    store.dispatch({ type: 'edit', itemId: id('a'), patch: { tags: ['読書会', '映画'] } });
    expect(store.getState().prefs.recentTags).toEqual(['映画', '散歩会', '写真']);
    expectSavedRecent(storage, ['映画', '散歩会', '写真']);
  });

  it('#3 もとから付いていたタグは「最近」にしない（タグを足したときも、新しいものだけ）', () => {
    const { storage, store, id } = setup();
    // b にもとからある「写真」は動かさず、新しく付けた「料理」だけ覚える
    store.dispatch({ type: 'edit', itemId: id('b'), patch: { tags: ['写真', '料理'] } });
    expect(store.getState().prefs.recentTags).toEqual(['料理', '散歩会', '写真']);
    expectSavedRecent(storage, ['料理', '散歩会', '写真']);
  });

  it('#3 ほかの項目で最近使ったタグでも、この項目に新しく付けたなら先頭へ移る', () => {
    const { store, id } = setup();
    store.dispatch({ type: 'edit', itemId: id('c'), patch: { tags: ['散歩会', '読書会'] } });
    expect(store.getState().prefs.recentTags).toEqual(['読書会', '散歩会', '写真']);
  });

  it('#3 タイトルだけの編集では変わらない', () => {
    const { storage, store, id } = setup();
    store.dispatch({ type: 'edit', itemId: id('a'), patch: { title: 'a2' } });
    store.dispatch({ type: 'edit', itemId: id('a2'), patch: { title: 'a3', tags: ['読書会'] } });
    store.dispatch({ type: 'edit', itemId: id('a3'), patch: { tags: [' #読書会 '] } });
    expect(store.getState().items.find((i) => i.title === 'a3')!.tags).toEqual(['読書会']);
    expect(store.getState().prefs.recentTags).toEqual(['散歩会', '写真', '読書会']);
    expectSavedRecent(storage, ['散歩会', '写真', '読書会']);
  });

  it('#3 タグを外しただけでは変わらない', () => {
    const { storage, store, id } = setup();
    store.dispatch({ type: 'edit', itemId: id('b'), patch: { tags: [] } });
    expect(store.getState().items.find((i) => i.title === 'b')!.tags).toEqual([]);
    expect(store.getState().prefs.recentTags).toEqual(['散歩会', '写真', '読書会']);
    expectSavedRecent(storage, ['散歩会', '写真', '読書会']);
  });
});

describe('#3 setPrefs で書き換えた recentTags は保存され、読み直しても残る', () => {
  it('#3 setPrefs({ recentTags })', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);
    store.dispatch({ type: 'setPrefs', patch: { recentTags: ['読書会', '写真'] } });
    expect(store.getState().prefs.recentTags).toEqual(['読書会', '写真']);
    expectSavedRecent(storage, ['読書会', '写真']);
  });
});

// ---- #4 古いデータ・変な値 ----

const ITEMS = [
  // 配列の並びと登録日時の並びはわざとずらしてある。新しい順：B(11/10・完了済み) → D(11/08) → C(11/05) → A(11/01)
  { id: 'A', title: '写真を撮る', tags: ['写真', '健康'], area: 'private', size: 'short', active: true, createdAt: '2026-11-01T01:00:00.000Z', when: 'any' },
  {
    id: 'B', title: '本を読む', tags: ['読書会'], area: 'private', size: 'short', active: false,
    createdAt: '2026-11-10T01:00:00.000Z', lastDoneAt: '2026-11-11T01:00:00.000Z', lastCompleteKind: 'once', when: 'any',
  },
  { id: 'C', title: 'カメラを買う', tags: ['カメラ', '写真', '散歩'], area: 'private', size: 'long', active: true, createdAt: '2026-11-05T01:00:00.000Z', when: 'holiday' },
  { id: 'D', title: '勉強する', tags: ['学び'], area: 'work', size: 'short', active: true, createdAt: '2026-11-08T01:00:00.000Z', when: 'weekday' },
];
const FROM_ITEMS = ['読書会', 'カメラ', '写真'];
const LOG = { id: 'l1', itemId: 'B', titleSnapshot: '本を読む', size: 'short', doneAt: '2026-11-11T01:00:00.000Z', kind: 'once' };
const THEMES = [{ id: 't1', area: 'private', text: '早く寝る' }];
const OLD_PREFS = {
  area: 'work',
  sizeFilter: 'short',
  sort: 'created',
  lastArea: 'work',
  lastSize: 'long',
  dockOpen: false,
  palette: 'standard',
  installGuideDone: true,
  collapsed: { short: true, long: false },
  dayStartHour: 6,
  weekStart: 0,
  themeBarCollapsed: false,
};

/** 段階4-1 までの形の保存データ（prefs に recentTags が無い）。prefsExtra で prefs に足す */
function oldData(prefsExtra: Record<string, unknown> = {}): FakeStorage {
  return new FakeStorage({
    [STORAGE_KEY]: JSON.stringify({ version: 1, items: ITEMS, logs: [LOG], themes: THEMES, prefs: { ...OLD_PREFS, ...prefsExtra } }),
  });
}

/** loadState と createStore の両方で読む */
const readBoth = (storage: FakeStorage) => [loadState(storage, NOW), makeStore(storage).getState()];

/** ほかのデータ（items・logs・themes・ほかの prefs）がそのまま読めていること */
function expectOtherDataKept(state: ReturnType<typeof loadState>) {
  expect(state.items).toEqual(ITEMS);
  expect(state.logs).toEqual([LOG]);
  expect(state.themes).toEqual(THEMES);
  expect(state.prefs).toMatchObject(OLD_PREFS);
}

describe('#4 古いデータ（recentTags が無い）：項目の登録の新しい順に、プリセット外のタグから3つ作る', () => {
  it('#4 recentTags が無い → 項目から作る。ほかのデータはそのまま', () => {
    for (const state of readBoth(oldData())) {
      expect(state.prefs.recentTags).toEqual(FROM_ITEMS);
      expectOtherDataKept(state);
    }
  });

  it('#4 項目にプリセット外のタグが無ければ []', () => {
    const storage = new FakeStorage({
      [STORAGE_KEY]: JSON.stringify({ version: 1, items: [ITEMS[3]], logs: [], themes: [], prefs: OLD_PREFS }),
    });
    for (const state of readBoth(storage)) {
      expect(state.prefs.recentTags).toEqual([]);
      expect(state.items).toEqual([ITEMS[3]]);
    }
  });
});

describe('#4 recentTags が文字列だけの配列なら、整えてそのまま使う', () => {
  it('#4 正しい値はそのまま', () => {
    for (const state of readBoth(oldData({ recentTags: ['映画', '料理'] }))) {
      expect(state.prefs.recentTags).toEqual(['映画', '料理']);
      expectOtherDataKept(state);
    }
  });

  it('#4 空配列 [] は（項目にタグがあっても）[] のまま', () => {
    for (const state of readBoth(oldData({ recentTags: [] }))) {
      expect(state.prefs.recentTags).toEqual([]);
      expectOtherDataKept(state);
    }
  });

  it('#4 cleanTag で整え、空・プリセット・重複を除き、先頭3つにする', () => {
    const recentTags = ['  #映画 ', '健康', '', '映画', '＃', '料理', '企画', 'ゲーム', '手芸'];
    for (const state of readBoth(oldData({ recentTags }))) {
      expect(state.prefs.recentTags).toEqual(['映画', '料理', 'ゲーム']);
      expectOtherDataKept(state);
    }
  });
});

describe('#4 recentTags が変な値 → 項目から作り直す。ほかのデータはそのまま', () => {
  it.each([
    ['文字列', '読書会'],
    ['null', null],
    ['数', 3],
    ['オブジェクト', { a: '映画' }],
    ['文字列でない要素を含む配列（数）', ['映画', 1]],
    ['文字列でない要素を含む配列（null）', [null]],
    ['文字列でない要素を含む配列（配列）', [['映画']]],
  ])('#4 %s', (_label, recentTags) => {
    for (const state of readBoth(oldData({ recentTags }))) {
      expect(state.prefs.recentTags).toEqual(FROM_ITEMS);
      expectOtherDataKept(state);
    }
  });
});
