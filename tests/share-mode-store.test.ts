import { describe, it, expect } from 'vitest';
import { STORAGE_KEY, createStore, initialState, loadState } from '../src/state/store';
import { FakeStorage } from './helpers/fakeStorage';

// 設計 22：シェアの形に「両方」を足し、前回の選択を覚える（Prefs.shareMode。データ互換）。
// 承認済みテスト項目 #1：shareMode の初期値・古いデータ・変な値は 'text'。'image'・'both' は残る。
// ほかのデータはそのまま、退避キーを作らない。setPrefs で保存され、読み直しても残る。
// 書き方は tests/share-store.test.ts（shareWorkOn のデータ互換）に合わせる。

const NOW = new Date(2026, 11, 2, 12, 0, 0);

function makeStore(storage: Storage) {
  let n = 0;
  return createStore(storage, { now: () => NOW, newId: () => `id-${++n}` });
}

type SavedJson = { prefs: Record<string, unknown> };
const saved = (storage: FakeStorage): SavedJson => JSON.parse(storage.getItem(STORAGE_KEY) as string);

const ITEM_A = {
  id: 'a',
  title: '本を読む',
  tags: ['読書'],
  url: 'https://example.com/a',
  memo: '駅前の本屋で',
  area: 'private',
  size: 'short',
  active: true,
  createdAt: '2026-11-01T01:00:00.000Z',
  when: 'any',
  noShare: true,
};
const ITEM_B = {
  id: 'b',
  title: '資料を作る',
  tags: [],
  area: 'work',
  size: 'long',
  minutes: 45,
  active: false,
  createdAt: '2026-11-02T01:00:00.000Z',
  when: 'weekday',
  lastDoneAt: '2026-11-30T03:00:00.000Z',
  lastCompleteKind: 'once',
};
const LOGS = [
  { id: 'l1', itemId: 'a', titleSnapshot: '本を読む', size: 'short', doneAt: '2026-11-30T01:00:00.000Z', kind: 'repeat', photoId: 'p1' },
  { id: 'l2', itemId: 'b', titleSnapshot: '資料を作る', size: 'long', minutes: 45, doneAt: '2026-11-30T03:00:00.000Z', kind: 'once' },
];
const THEMES = [{ id: 'w1', area: 'work', text: '定時で帰る' }];
const THEME_LOG = [{ area: 'work', text: '定時で帰る', from: '2026-11-20' }];
const AVOIDS = [
  { id: 'v1', title: '二度寝', createdAt: '2026-11-01T01:00:00.000Z', days: ['2026-11-29', '2026-12-01'], share: true },
  { id: 'v2', title: '間食', createdAt: '2026-11-02T01:00:00.000Z', graduatedAt: '2026-11-28T12:00:00.000Z', days: ['2026-11-27'] },
];
const VISIT = { days: ['2026-11-29', '2026-11-30'] };
/** この機能より前の形の設定（shareMode が無い。shareWorkOn は true にして、ほかの設定が残ることを確かめる） */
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
  recentTags: ['散歩'],
  tutorialDone: true,
  checkHintDone: true,
  shareWorkOn: true,
};

/** この機能より前の形の保存データ。prefs を差し替えられる。prefs: null なら prefs そのものを持たない */
function oldData(over: { prefs?: Record<string, unknown> | null } = {}): FakeStorage {
  const data: Record<string, unknown> = {
    version: 1,
    items: [ITEM_A, ITEM_B],
    logs: LOGS,
    themes: THEMES,
    themeLog: THEME_LOG,
    avoids: AVOIDS,
    visit: VISIT,
  };
  if (over.prefs !== null) data.prefs = { ...OLD_PREFS, ...over.prefs };
  return new FakeStorage({ [STORAGE_KEY]: JSON.stringify(data) });
}

/** prefs 以外のデータがそのまま読めていること */
function expectOtherDataKept(state: ReturnType<typeof loadState>) {
  expect(state.items).toEqual([ITEM_A, ITEM_B]);
  expect(state.logs).toEqual(LOGS);
  expect(state.themes).toEqual(THEMES);
  expect(state.themeLog).toEqual(THEME_LOG);
  expect(state.avoids).toEqual(AVOIDS);
  expect(state.visit).toEqual(VISIT);
}

// ---- 初期値 ----

describe('#1 shareMode の初期値', () => {
  it("#1 initialState() の prefs は shareMode: 'text'", () => {
    expect(initialState().prefs.shareMode).toBe('text');
  });

  it("#1 保存データが無いときの loadState・createStore も shareMode: 'text'", () => {
    const storage = new FakeStorage();
    expect(loadState(storage, NOW).prefs.shareMode).toBe('text');
    expect(makeStore(storage).getState().prefs.shareMode).toBe('text');
  });
});

// ---- 古いデータ ----

describe('#1 shareMode の無い古いデータ', () => {
  it("#1 shareMode は 'text' で読み、ほかの設定・データはそのまま。退避キーは作らない", () => {
    const storage = oldData();

    for (const s of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(s.prefs).toEqual({ ...OLD_PREFS, shareMode: 'text', favoriteTags: [], origin: 'tokyo' });
      expectOtherDataKept(s);
    }
    expect(storage.keys()).toEqual([STORAGE_KEY]);
  });

  it("#1 prefs そのものが無い古いデータでも shareMode は 'text'。ほかのデータはそのまま。退避キーは作らない", () => {
    const storage = oldData({ prefs: null });

    const s = loadState(storage, NOW);

    expect(s.prefs.shareMode).toBe('text');
    expectOtherDataKept(s);
    expect(storage.keys()).toEqual([STORAGE_KEY]);
  });
});

// ---- 正しい値はそのまま ----

describe('#1 正しい値はそのまま読む', () => {
  it.each(['text', 'image', 'both'])("#1 shareMode が '%s' ならそのまま。ほかの設定・データもそのまま", (v) => {
    const storage = oldData({ prefs: { shareMode: v } });

    for (const s of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(s.prefs).toEqual({ ...OLD_PREFS, shareMode: v, favoriteTags: [], origin: 'tokyo' });
      expectOtherDataKept(s);
    }
    expect(storage.keys()).toEqual([STORAGE_KEY]);
  });
});

// ---- 変な値 ----

describe("#1 変な値は 'text' にして読む（ほかのデータは失わない）", () => {
  it.each([
    ['大文字 "IMAGE"', 'IMAGE'],
    ['大文字 "Both"', 'Both'],
    ['知らない文字列 "video"', 'video'],
    ['空文字', ''],
    ['数 1', 1],
    ['数 0', 0],
    ['true', true],
    ['null', null],
    ['オブジェクト', { mode: 'image' }],
    ['配列', ['image']],
  ])("#1 shareMode が %s → 'text'。ほかの設定・データはそのまま。退避キーは作らない", (_label, v) => {
    const storage = oldData({ prefs: { shareMode: v } });

    for (const s of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(s.prefs).toEqual({ ...OLD_PREFS, shareMode: 'text', favoriteTags: [], origin: 'tokyo' });
      expectOtherDataKept(s);
    }
    expect(storage.keys()).toEqual([STORAGE_KEY]);
  });
});

// ---- setPrefs で変える ----

describe('#1 setPrefs で shareMode を変える', () => {
  it("#1 'image' → 'both' → 'text' と変えると、そのたびに保存され、読み直しても残る。ほかの設定はそのまま", () => {
    const storage = oldData();
    const store = makeStore(storage);

    store.dispatch({ type: 'setPrefs', patch: { shareMode: 'image' } });

    expect(store.getState().prefs.shareMode).toBe('image');
    expect(saved(storage).prefs.shareMode).toBe('image');
    expect(loadState(storage, NOW).prefs).toEqual({ ...OLD_PREFS, shareMode: 'image', favoriteTags: [], origin: 'tokyo' });
    expect(makeStore(storage).getState().prefs.shareMode).toBe('image');

    store.dispatch({ type: 'setPrefs', patch: { shareMode: 'both' } });

    expect(store.getState().prefs.shareMode).toBe('both');
    expect(saved(storage).prefs.shareMode).toBe('both');
    expect(loadState(storage, NOW).prefs).toEqual({ ...OLD_PREFS, shareMode: 'both', favoriteTags: [], origin: 'tokyo' });
    expect(makeStore(storage).getState().prefs.shareMode).toBe('both');

    store.dispatch({ type: 'setPrefs', patch: { shareMode: 'text' } });

    expect(store.getState().prefs.shareMode).toBe('text');
    expect(saved(storage).prefs.shareMode).toBe('text');
    expect(loadState(storage, NOW).prefs).toEqual({ ...OLD_PREFS, shareMode: 'text', favoriteTags: [], origin: 'tokyo' });
    expectOtherDataKept(loadState(storage, NOW));
    expect(storage.keys()).toEqual([STORAGE_KEY]);
  });

  it("#1 ほかの設定だけ setPrefs しても shareMode は変わらない（'both' のまま保存される）", () => {
    const storage = oldData({ prefs: { shareMode: 'both' } });
    const store = makeStore(storage);

    store.dispatch({ type: 'setPrefs', patch: { shareWorkOn: false } });

    expect(saved(storage).prefs.shareMode).toBe('both');
    expect(loadState(storage, NOW).prefs).toEqual({ ...OLD_PREFS, shareWorkOn: false, shareMode: 'both', favoriteTags: [], origin: 'tokyo' });
  });
});
