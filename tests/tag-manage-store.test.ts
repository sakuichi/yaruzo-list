import { describe, it, expect } from 'vitest';
import { STORAGE_KEY, createStore, initialState, loadState } from '../src/state/store';
import type { AppState, Item } from '../src/domain/types';
import { FakeStorage } from './helpers/fakeStorage';

// 設計 27章：タグの整理（名前の変更・削除。要件 E-10）とお気に入りタグ（要件 L-9）。保存データ側。
// 承認済みテスト項目 #4（store の renameTag・deleteTag。元に戻す。変わらないときは何もしない）・
// #5（Prefs.favoriteTags の初期値・古いデータ・変な値・6つ以上・setPrefs で保存）。
// 書き方は tests/history-store.test.ts（元に戻す）・tests/share-mode-store.test.ts（データ互換）に合わせる。
// 最近のタグ（recentTags）はプリセット外のタグだけを持つので、ここではプリセット外の名前（勉強会・輪読会など）を使う。

const NOW = new Date(2026, 11, 2, 12, 0, 0);

function makeStore(storage: Storage) {
  let n = 0;
  return createStore(storage, { now: () => NOW, newId: () => `id-${++n}` });
}

const clone = (s: AppState): AppState => JSON.parse(JSON.stringify(s)) as AppState;

type SavedJson = { items: Record<string, unknown>[]; prefs: Record<string, unknown> };
const saved = (storage: FakeStorage): SavedJson => JSON.parse(storage.getItem(STORAGE_KEY) as string);

/** 保存データの setItem（本体のキー）の回数 */
function saveCount(storage: FakeStorage): number {
  return storage.calls.filter((c) => c.method === 'setItem' && c.key === STORAGE_KEY).length;
}

const item = (id: string, tags: string[], extra: Partial<Item> = {}): Item => ({
  id,
  title: `項目${id}`,
  tags,
  area: 'private',
  size: 'short',
  active: true,
  createdAt: new Date(2026, 10, 1, 9, 0, 0).toISOString(),
  when: 'any',
  ...extra,
});

const DONE: Partial<Item> = { active: false, lastDoneAt: new Date(2026, 10, 30, 9, 0, 0).toISOString(), lastCompleteKind: 'once' };

/**
 * タグの付いた項目が3件ある保存データ。
 * a：勉強会・健康　b（完了済み）：勉強会・読書会　c：散歩
 * 最近のタグ：勉強会・読書会　お気に入り：勉強会・健康・眠りの記録（どの項目にも付いていない）
 */
function seeded(): { storage: FakeStorage; store: ReturnType<typeof makeStore> } {
  const storage = new FakeStorage({
    [STORAGE_KEY]: JSON.stringify({
      version: 1,
      items: [item('a', ['勉強会', '健康']), item('b', ['勉強会', '読書会'], DONE), item('c', ['散歩'])],
      logs: [],
      prefs: {
        tutorialDone: true,
        checkHintDone: true,
        recentTags: ['勉強会', '読書会'],
        favoriteTags: ['勉強会', '健康', '眠りの記録'],
      },
    }),
  });
  const store = makeStore(storage);
  // 前提
  expect(store.getState().items.map((i) => i.tags)).toEqual([['勉強会', '健康'], ['勉強会', '読書会'], ['散歩']]);
  expect(store.getState().prefs.recentTags).toEqual(['勉強会', '読書会']);
  expect(store.getState().prefs.favoriteTags).toEqual(['勉強会', '健康', '眠りの記録']);
  return { storage, store };
}

// ---- renameTag ----

describe('#4 store：renameTag（タグの名前を変える）', () => {
  it('#4 項目・最近のタグ・お気に入りで付け替わる。ほかの項目はそのまま。保存され、読み直しても同じ', () => {
    const { storage, store } = seeded();

    store.dispatch({ type: 'renameTag', from: '勉強会', to: '輪読会' });

    const s = store.getState();
    expect(s.items).toEqual([item('a', ['輪読会', '健康']), item('b', ['輪読会', '読書会'], DONE), item('c', ['散歩'])]);
    expect(s.prefs.recentTags).toEqual(['輪読会', '読書会']);
    expect(s.prefs.favoriteTags).toEqual(['輪読会', '健康', '眠りの記録']);
    expect(saved(storage).items.map((i) => i.tags)).toEqual([['輪読会', '健康'], ['輪読会', '読書会'], ['散歩']]);
    expect(saved(storage).prefs.recentTags).toEqual(['輪読会', '読書会']);
    expect(saved(storage).prefs.favoriteTags).toEqual(['輪読会', '健康', '眠りの記録']);
    expect(loadState(storage, NOW)).toEqual(s);
  });

  it('#4 すでにあるタグの名前にすると、まとまる（両方付いていた項目は1つ。最近のタグ・お気に入りにも重なりを作らない）', () => {
    const { storage, store } = seeded();

    store.dispatch({ type: 'renameTag', from: '勉強会', to: '読書会' });

    const s = store.getState();
    expect(s.items.map((i) => i.tags)).toEqual([['読書会', '健康'], ['読書会'], ['散歩']]);
    expect(s.prefs.recentTags).toEqual(['読書会']);
    expect(s.prefs.favoriteTags).toEqual(['読書会', '健康', '眠りの記録']);
    expect(loadState(storage, NOW)).toEqual(s);
  });

  it('#4 お気に入りにある名前にまとめると、お気に入りは重ならない（to の位置に残る）', () => {
    const { storage, store } = seeded();

    store.dispatch({ type: 'renameTag', from: '勉強会', to: '健康' });

    const s = store.getState();
    expect(s.items.map((i) => i.tags)).toEqual([['健康'], ['健康', '読書会'], ['散歩']]);
    expect(s.prefs.favoriteTags).toEqual(['健康', '眠りの記録']);
    expect(saved(storage).prefs.favoriteTags).toEqual(['健康', '眠りの記録']);
  });

  it('#4 to は整えてから使う（「＃輪読会 」→ 輪読会）。最近のタグ・お気に入りも整えた名前になる', () => {
    const { storage, store } = seeded();

    store.dispatch({ type: 'renameTag', from: '勉強会', to: ' ＃輪読会 ' });

    const s = store.getState();
    expect(s.items.map((i) => i.tags)).toEqual([['輪読会', '健康'], ['輪読会', '読書会'], ['散歩']]);
    expect(s.prefs.recentTags).toEqual(['輪読会', '読書会']);
    expect(s.prefs.favoriteTags).toEqual(['輪読会', '健康', '眠りの記録']);
    expect(loadState(storage, NOW)).toEqual(s);
  });

  it('#4 どの項目にも付いていないお気に入り（0件）の名前も変えられる。元に戻せる', () => {
    const { storage, store } = seeded();
    const before = clone(store.getState());

    store.dispatch({ type: 'renameTag', from: '眠りの記録', to: '睡眠' });

    expect(store.getState().items).toEqual(before.items);
    expect(store.getState().prefs.favoriteTags).toEqual(['勉強会', '健康', '睡眠']);
    expect(saved(storage).prefs.favoriteTags).toEqual(['勉強会', '健康', '睡眠']);
    expect(store.canUndo()).toBe(true);
  });

  it('#4 変えた直後に undo すると、項目・最近のタグ・お気に入りが戻る（保存内容も戻る）', () => {
    const { storage, store } = seeded();
    const before = clone(store.getState());

    store.dispatch({ type: 'renameTag', from: '勉強会', to: '読書会' });
    expect(store.getState().items[1].tags).toEqual(['読書会']); // 前提：まとまった
    expect(store.canUndo()).toBe(true);
    store.undo();

    expect(store.getState()).toEqual(before);
    expect(store.getState().items.map((i) => i.tags)).toEqual([['勉強会', '健康'], ['勉強会', '読書会'], ['散歩']]);
    expect(store.getState().prefs.recentTags).toEqual(['勉強会', '読書会']);
    expect(store.getState().prefs.favoriteTags).toEqual(['勉強会', '健康', '眠りの記録']);
    expect(loadState(storage, NOW)).toEqual(before);
    expect(store.canUndo()).toBe(false);
  });

  it.each([
    ['to が空文字', '勉強会', ''],
    ['to が空白と # だけ', '勉強会', '  # '],
    ['to が from と同じ', '勉強会', '勉強会'],
    ['to が整えると from と同じ', '勉強会', '＃勉強会 '],
    ['from がどの項目にも・最近のタグにも・お気に入りにも無い', '料理', '料理会'],
  ])('#4 変わらないとき（%s）は何もしない：状態も保存も canUndo（false のまま）も変わらない', (_label, from, to) => {
    const { storage, store } = seeded();
    const before = clone(store.getState());
    const saves = saveCount(storage);
    expect(store.canUndo()).toBe(false); // 前提

    store.dispatch({ type: 'renameTag', from, to });

    expect(store.getState()).toEqual(before);
    expect(saveCount(storage)).toBe(saves);
    expect(store.canUndo()).toBe(false);
  });

  it('#4 変わらないときは、直前の完了の「元に戻す」を消さない（canUndo は true のまま、undo で完了が戻る）', () => {
    const { storage, store } = seeded();
    const beforeComplete = clone(store.getState());
    store.dispatch({ type: 'complete', itemId: 'a', kind: 'once' });
    expect(store.canUndo()).toBe(true); // 前提
    const afterComplete = clone(store.getState());
    const saves = saveCount(storage);

    store.dispatch({ type: 'renameTag', from: '勉強会', to: '' });

    expect(store.getState()).toEqual(afterComplete);
    expect(saveCount(storage)).toBe(saves);
    expect(store.canUndo()).toBe(true);
    store.undo();
    expect(store.getState().items).toEqual(beforeComplete.items);
    expect(store.getState().logs).toEqual([]);
  });
});

// ---- deleteTag ----

describe('#4 store：deleteTag（タグを外す）', () => {
  it('#4 項目・最近のタグ・お気に入りから外れる。項目は残り、ほかのタグはそのまま。保存され、読み直しても同じ', () => {
    const { storage, store } = seeded();

    store.dispatch({ type: 'deleteTag', tag: '勉強会' });

    const s = store.getState();
    expect(s.items).toEqual([item('a', ['健康']), item('b', ['読書会'], DONE), item('c', ['散歩'])]);
    expect(s.prefs.recentTags).toEqual(['読書会']);
    expect(s.prefs.favoriteTags).toEqual(['健康', '眠りの記録']);
    expect(saved(storage).items.map((i) => i.tags)).toEqual([['健康'], ['読書会'], ['散歩']]);
    expect(saved(storage).prefs.recentTags).toEqual(['読書会']);
    expect(saved(storage).prefs.favoriteTags).toEqual(['健康', '眠りの記録']);
    expect(loadState(storage, NOW)).toEqual(s);
  });

  it('#4 どの項目にも付いていないお気に入り（0件）も外せる', () => {
    const { storage, store } = seeded();
    const before = clone(store.getState());

    store.dispatch({ type: 'deleteTag', tag: '眠りの記録' });

    expect(store.getState().items).toEqual(before.items);
    expect(store.getState().prefs.favoriteTags).toEqual(['勉強会', '健康']);
    expect(saved(storage).prefs.favoriteTags).toEqual(['勉強会', '健康']);
    expect(store.canUndo()).toBe(true);
  });

  it('#4 外した直後に undo すると、項目・最近のタグ・お気に入りが戻る（保存内容も戻る）', () => {
    const { storage, store } = seeded();
    const before = clone(store.getState());

    store.dispatch({ type: 'deleteTag', tag: '勉強会' });
    expect(store.getState().items[0].tags).toEqual(['健康']); // 前提：外れた
    expect(store.canUndo()).toBe(true);
    store.undo();

    expect(store.getState()).toEqual(before);
    expect(store.getState().items.map((i) => i.tags)).toEqual([['勉強会', '健康'], ['勉強会', '読書会'], ['散歩']]);
    expect(store.getState().prefs.recentTags).toEqual(['勉強会', '読書会']);
    expect(store.getState().prefs.favoriteTags).toEqual(['勉強会', '健康', '眠りの記録']);
    expect(loadState(storage, NOW)).toEqual(before);
    expect(store.canUndo()).toBe(false);
  });

  it('#4 どの項目にも・最近のタグにも・お気に入りにも無いタグでは何もしない：状態も保存も canUndo も変わらない', () => {
    const { storage, store } = seeded();
    const before = clone(store.getState());
    const saves = saveCount(storage);

    store.dispatch({ type: 'deleteTag', tag: '料理' });

    expect(store.getState()).toEqual(before);
    expect(saveCount(storage)).toBe(saves);
    expect(store.canUndo()).toBe(false);
  });

  it('#4 何もしないときは、直前の完了の「元に戻す」を消さない（canUndo は true のまま）', () => {
    const { storage, store } = seeded();
    store.dispatch({ type: 'complete', itemId: 'c', kind: 'repeat' });
    expect(store.canUndo()).toBe(true); // 前提
    const afterComplete = clone(store.getState());
    const saves = saveCount(storage);

    store.dispatch({ type: 'deleteTag', tag: '料理' });

    expect(store.getState()).toEqual(afterComplete);
    expect(saveCount(storage)).toBe(saves);
    expect(store.canUndo()).toBe(true);
  });
});

// ---- favoriteTags（データ互換） ----

const ITEM = {
  id: 'a',
  title: '本を読む',
  tags: ['読書会'],
  area: 'private',
  size: 'short',
  active: true,
  createdAt: '2026-11-01T01:00:00.000Z',
  when: 'any',
};
const LOGS = [{ id: 'l1', itemId: 'a', titleSnapshot: '本を読む', size: 'short', doneAt: '2026-11-30T01:00:00.000Z', kind: 'repeat' }];
/** この機能より前の形の設定（favoriteTags が無い。shareMode などは初期値以外にして、ほかの設定が残ることを確かめる） */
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
  recentTags: ['読書会'],
  tutorialDone: true,
  checkHintDone: true,
  shareWorkOn: true,
  shareMode: 'both',
};

/** この機能より前の形の保存データ。prefs を差し替えられる。prefs: null なら prefs そのものを持たない */
function oldData(over: { prefs?: Record<string, unknown> | null } = {}): FakeStorage {
  const data: Record<string, unknown> = { version: 1, items: [ITEM], logs: LOGS };
  if (over.prefs !== null) data.prefs = { ...OLD_PREFS, ...over.prefs };
  return new FakeStorage({ [STORAGE_KEY]: JSON.stringify(data) });
}

describe('#5 favoriteTags の初期値', () => {
  it('#5 initialState() の prefs は favoriteTags: []', () => {
    expect(initialState().prefs.favoriteTags).toEqual([]);
  });

  it('#5 保存データが無いときの loadState・createStore も favoriteTags: []', () => {
    const storage = new FakeStorage();
    expect(loadState(storage, NOW).prefs.favoriteTags).toEqual([]);
    expect(makeStore(storage).getState().prefs.favoriteTags).toEqual([]);
  });
});

describe('#5 favoriteTags の無い古いデータ', () => {
  it('#5 favoriteTags は [] で読み、ほかの設定・データはそのまま。退避キーは作らない', () => {
    const storage = oldData();

    for (const s of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(s.prefs).toEqual({ ...OLD_PREFS, favoriteTags: [], origin: 'tokyo' });
      expect(s.items).toEqual([ITEM]);
      expect(s.logs).toEqual(LOGS);
    }
    expect(storage.keys()).toEqual([STORAGE_KEY]);
  });

  it('#5 prefs そのものが無い古いデータでも favoriteTags は []。退避キーは作らない', () => {
    const storage = oldData({ prefs: null });

    const s = loadState(storage, NOW);

    expect(s.prefs.favoriteTags).toEqual([]);
    expect(s.items).toEqual([ITEM]);
    expect(storage.keys()).toEqual([STORAGE_KEY]);
  });
});

describe('#5 正しい値はそのまま読む', () => {
  it('#5 文字列の配列は並びのまま読む（プリセットのタグ・どの項目にも付いていないタグも残る）。ほかの設定もそのまま', () => {
    const storage = oldData({ prefs: { favoriteTags: ['読書会', '学び', '眠りの記録'] } });

    for (const s of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(s.prefs).toEqual({ ...OLD_PREFS, favoriteTags: ['読書会', '学び', '眠りの記録'], origin: 'tokyo' });
    }
  });

  it('#5 5つちょうどならそのまま', () => {
    const storage = oldData({ prefs: { favoriteTags: ['a', 'b', 'c', 'd', 'e'] } });

    expect(loadState(storage, NOW).prefs.favoriteTags).toEqual(['a', 'b', 'c', 'd', 'e']);
  });
});

describe('#5 変な値は直して読む（ほかのデータは失わない）', () => {
  it.each([
    ['文字列 "学び"', '学び'],
    ['数 1', 1],
    ['true', true],
    ['null', null],
    ['オブジェクト', { 0: '学び' }],
  ])('#5 配列でない（%s）→ []。ほかの設定・データはそのまま。退避キーは作らない', (_label, v) => {
    const storage = oldData({ prefs: { favoriteTags: v } });

    for (const s of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(s.prefs).toEqual({ ...OLD_PREFS, favoriteTags: [], origin: 'tokyo' });
      expect(s.items).toEqual([ITEM]);
    }
    expect(storage.keys()).toEqual([STORAGE_KEY]);
  });

  it('#5 文字列でない要素は捨て、文字列だけを残す（並びはそのまま）', () => {
    const storage = oldData({ prefs: { favoriteTags: [1, '学び', null, { tag: '健康' }, '読書会', true, ['散歩']] } });

    expect(loadState(storage, NOW).prefs.favoriteTags).toEqual(['学び', '読書会']);
  });

  it('#5 前後の空白と先頭の # を取り除く（cleanTag）', () => {
    const storage = oldData({ prefs: { favoriteTags: [' #学び ', '＃ 読書会', '健康'] } });

    expect(loadState(storage, NOW).prefs.favoriteTags).toEqual(['学び', '読書会', '健康']);
  });

  it('#5 整えると空になるもの（空文字・空白・# だけ）は捨てる', () => {
    const storage = oldData({ prefs: { favoriteTags: ['', '学び', '   ', '#', ' ＃ ', '健康'] } });

    expect(loadState(storage, NOW).prefs.favoriteTags).toEqual(['学び', '健康']);
  });

  it('#5 重なりは最初の1つだけ残す（整えたあとで同じものも重なりとみなす）', () => {
    const storage = oldData({ prefs: { favoriteTags: ['学び', '健康', '#学び', ' 学び ', '健康'] } });

    expect(loadState(storage, NOW).prefs.favoriteTags).toEqual(['学び', '健康']);
  });

  it('#5 6つ以上あるときは先頭から5つだけ残す', () => {
    const storage = oldData({ prefs: { favoriteTags: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] } });

    for (const s of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(s.prefs.favoriteTags).toEqual(['a', 'b', 'c', 'd', 'e']);
    }
  });

  it('#5 5つの数え方は、文字列でないもの・空・重なりを捨てたあとで数える', () => {
    const storage = oldData({ prefs: { favoriteTags: ['a', 1, 'a', '', 'b', '#', '#b', 'c', null, 'd', 'e', 'f'] } });

    expect(loadState(storage, NOW).prefs.favoriteTags).toEqual(['a', 'b', 'c', 'd', 'e']);
  });
});

describe('#5 setPrefs で favoriteTags を変える', () => {
  it('#5 付けると保存され、読み直しても残る。外すとそれも保存される。ほかの設定はそのまま', () => {
    const storage = oldData();
    const store = makeStore(storage);

    store.dispatch({ type: 'setPrefs', patch: { favoriteTags: ['学び', '読書会'] } });

    expect(store.getState().prefs.favoriteTags).toEqual(['学び', '読書会']);
    expect(saved(storage).prefs.favoriteTags).toEqual(['学び', '読書会']);
    expect(loadState(storage, NOW).prefs).toEqual({ ...OLD_PREFS, favoriteTags: ['学び', '読書会'], origin: 'tokyo' });
    expect(makeStore(storage).getState().prefs.favoriteTags).toEqual(['学び', '読書会']);

    store.dispatch({ type: 'setPrefs', patch: { favoriteTags: ['読書会'] } });

    expect(store.getState().prefs.favoriteTags).toEqual(['読書会']);
    expect(saved(storage).prefs.favoriteTags).toEqual(['読書会']);
    expect(loadState(storage, NOW).prefs).toEqual({ ...OLD_PREFS, favoriteTags: ['読書会'], origin: 'tokyo' });
    expect(storage.keys()).toEqual([STORAGE_KEY]);
  });

  it('#5 ほかの設定だけ setPrefs しても favoriteTags は変わらない', () => {
    const storage = oldData({ prefs: { favoriteTags: ['学び', '健康'] } });
    const store = makeStore(storage);

    store.dispatch({ type: 'setPrefs', patch: { shareWorkOn: false } });

    expect(saved(storage).prefs.favoriteTags).toEqual(['学び', '健康']);
    expect(loadState(storage, NOW).prefs).toEqual({ ...OLD_PREFS, shareWorkOn: false, favoriteTags: ['学び', '健康'], origin: 'tokyo' });
  });
});
