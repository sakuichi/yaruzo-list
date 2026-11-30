import { describe, it, expect } from 'vitest';
import { STORAGE_KEY, createStore, initialState, loadState } from '../src/state/store';
import { FakeStorage } from './helpers/fakeStorage';

// 設計 16：段階6 チュートリアルの保存データ（Prefs の tutorialDone・checkHintDone。データ互換）。
// 承認済みテスト項目 #2：初回は false。今使っている人の古いデータ（欄が無い）は true で読み、ほかのデータはそのまま。

const NOW = new Date(2026, 11, 1, 12, 0, 0);

function makeStore(storage: Storage) {
  let n = 0;
  return createStore(storage, { now: () => NOW, newId: () => `id-${++n}` });
}

type SavedJson = {
  items: Record<string, unknown>[];
  logs: Record<string, unknown>[];
  themes: Record<string, unknown>[];
  avoids: Record<string, unknown>[];
  visit: { days: string[] };
  prefs: Record<string, unknown>;
};
const saved = (storage: FakeStorage): SavedJson => JSON.parse(storage.getItem(STORAGE_KEY) as string);

const ITEM = {
  id: 'a',
  title: '本を読む',
  tags: ['読書'],
  area: 'private',
  size: 'short',
  active: true,
  createdAt: '2026-11-01T01:00:00.000Z',
  when: 'any',
  memo: '駅前の本屋で',
};
const LOG = {
  id: 'l1',
  itemId: 'a',
  titleSnapshot: '本を読む',
  size: 'short',
  doneAt: '2026-11-30T03:00:00.000Z',
  kind: 'repeat',
};
const THEME = { id: 'w1', area: 'work', text: '定時で帰る' };
const AVOID = { id: 'v1', title: '二度寝', createdAt: '2026-11-01T01:00:00.000Z', days: ['2026-11-29'] };
const VISIT = { days: ['2026-11-29', '2026-11-30'] };
/** この機能より前の形の設定（tutorialDone・checkHintDone が無い） */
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
};

/** この機能より前の形の保存データに、prefs を上書き・追加したもの。prefs: null なら prefs そのものを持たない */
function oldData(prefs: Record<string, unknown> | null = {}): FakeStorage {
  const data: Record<string, unknown> = {
    version: 1,
    items: [ITEM],
    logs: [LOG],
    themes: [THEME],
    avoids: [AVOID],
    visit: VISIT,
  };
  if (prefs !== null) data.prefs = { ...OLD_PREFS, ...prefs };
  return new FakeStorage({ [STORAGE_KEY]: JSON.stringify(data) });
}

/** ほかのデータ（items・logs・themes・avoids・visit・prefs）がそのまま読めていること */
function expectOtherDataKept(state: ReturnType<typeof loadState>) {
  expect(state.items).toEqual([ITEM]);
  expect(state.logs).toEqual([LOG]);
  expect(state.themes).toEqual([THEME]);
  expect(state.avoids).toEqual([AVOID]);
  expect(state.visit).toEqual(VISIT);
  expect(state.prefs).toMatchObject(OLD_PREFS);
}

describe('#2 初回（保存データが無い）は false', () => {
  it('#2 initialState() の prefs は tutorialDone: false・checkHintDone: false', () => {
    expect(initialState().prefs.tutorialDone).toBe(false);
    expect(initialState().prefs.checkHintDone).toBe(false);
  });

  it('#2 保存データが無いときの loadState・createStore も false', () => {
    const storage = new FakeStorage();
    for (const state of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(state.prefs.tutorialDone).toBe(false);
      expect(state.prefs.checkHintDone).toBe(false);
    }
  });

  it('#2 初回に何かを保存すると false がはっきり書き込まれ、読み直しても false のまま（共有から初めて開いて登録した人も、次にチュートリアルが出る）', () => {
    const storage = new FakeStorage();
    makeStore(storage).dispatch({ type: 'add', title: '記事を読む', area: 'private', size: 'short' });

    expect(saved(storage).prefs.tutorialDone).toBe(false);
    expect(saved(storage).prefs.checkHintDone).toBe(false);
    for (const state of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(state.prefs.tutorialDone).toBe(false);
      expect(state.prefs.checkHintDone).toBe(false);
      expect(state.items.map((i) => i.title)).toEqual(['記事を読む']);
    }
  });

  it('#2 開いた日の記録（recordVisit）だけを保存しても、false がはっきり書き込まれる', () => {
    const storage = new FakeStorage();
    makeStore(storage).dispatch({ type: 'recordVisit' });

    expect(saved(storage).prefs.tutorialDone).toBe(false);
    expect(saved(storage).prefs.checkHintDone).toBe(false);
    expect(loadState(storage, NOW).prefs.tutorialDone).toBe(false);
    expect(loadState(storage, NOW).prefs.checkHintDone).toBe(false);
  });
});

describe('#2 今使っている人の古いデータ（欄が無い）は true で読む', () => {
  it('#2 prefs に tutorialDone・checkHintDone が無い → どちらも true。ほかのデータはそのまま（loadState・createStore とも）', () => {
    const storage = oldData();
    for (const state of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(state.prefs.tutorialDone).toBe(true);
      expect(state.prefs.checkHintDone).toBe(true);
      expectOtherDataKept(state);
    }
  });

  it('#2 prefs そのものが無い古いデータ → どちらも true。ほかのデータはそのまま', () => {
    const storage = oldData(null);
    for (const state of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(state.prefs.tutorialDone).toBe(true);
      expect(state.prefs.checkHintDone).toBe(true);
      expect(state.items).toEqual([ITEM]);
      expect(state.logs).toEqual([LOG]);
      expect(state.themes).toEqual([THEME]);
      expect(state.avoids).toEqual([AVOID]);
      expect(state.visit).toEqual(VISIT);
    }
  });

  it('#2 片方だけある：tutorialDone: false だけ → tutorialDone は false、checkHintDone は true', () => {
    const state = loadState(oldData({ tutorialDone: false }), NOW);
    expect(state.prefs.tutorialDone).toBe(false);
    expect(state.prefs.checkHintDone).toBe(true);
    expectOtherDataKept(state);
  });

  it('#2 片方だけある：checkHintDone: false だけ → tutorialDone は true、checkHintDone は false', () => {
    const state = loadState(oldData({ checkHintDone: false }), NOW);
    expect(state.prefs.tutorialDone).toBe(true);
    expect(state.prefs.checkHintDone).toBe(false);
    expectOtherDataKept(state);
  });

  it.each([
    ['null', null],
    ['文字列 "false"', 'false'],
    ['文字列 "true"', 'true'],
    ['数 0', 0],
    ['数 1', 1],
    ['配列', []],
    ['オブジェクト', {}],
  ])('#2 boolean でない（%s）→ true で補う。ほかのデータはそのまま', (_label, v) => {
    const storage = oldData({ tutorialDone: v, checkHintDone: v });
    for (const state of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(state.prefs.tutorialDone).toBe(true);
      expect(state.prefs.checkHintDone).toBe(true);
      expectOtherDataKept(state);
    }
  });

  it.each<[boolean, boolean]>([
    [false, false],
    [true, false],
    [false, true],
    [true, true],
  ])('#2 boolean ならそのまま（tutorialDone=%s・checkHintDone=%s）', (tutorialDone, checkHintDone) => {
    const state = loadState(oldData({ tutorialDone, checkHintDone }), NOW);
    expect(state.prefs.tutorialDone).toBe(tutorialDone);
    expect(state.prefs.checkHintDone).toBe(checkHintDone);
    expectOtherDataKept(state);
  });
});

describe('#2 setPrefs で書き換え、保存・読み直しで残る', () => {
  it('#2 初回（false）から setPrefs で tutorialDone を true にすると保存され、読み直しても true。checkHintDone は false のまま', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);

    store.dispatch({ type: 'setPrefs', patch: { tutorialDone: true } });

    expect(store.getState().prefs.tutorialDone).toBe(true);
    expect(store.getState().prefs.checkHintDone).toBe(false);
    expect(saved(storage).prefs.tutorialDone).toBe(true);
    expect(saved(storage).prefs.checkHintDone).toBe(false);
    const reloaded = makeStore(storage).getState();
    expect(reloaded.prefs.tutorialDone).toBe(true);
    expect(reloaded.prefs.checkHintDone).toBe(false);
  });

  it('#2 setPrefs で checkHintDone を true にすると保存され、読み直しても true', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);
    store.dispatch({ type: 'setPrefs', patch: { tutorialDone: true } });

    store.dispatch({ type: 'setPrefs', patch: { checkHintDone: true } });

    expect(saved(storage).prefs.checkHintDone).toBe(true);
    const reloaded = loadState(storage, NOW);
    expect(reloaded.prefs.tutorialDone).toBe(true);
    expect(reloaded.prefs.checkHintDone).toBe(true);
  });

  it('#2 古いデータ（true で読んだ）でも setPrefs で false にでき、読み直しても false（ほかのデータはそのまま）', () => {
    const storage = oldData();
    const store = makeStore(storage);

    store.dispatch({ type: 'setPrefs', patch: { tutorialDone: false } });

    expect(saved(storage).prefs.tutorialDone).toBe(false);
    expect(saved(storage).prefs.checkHintDone).toBe(true);
    const reloaded = loadState(storage, NOW);
    expect(reloaded.prefs.tutorialDone).toBe(false);
    expect(reloaded.prefs.checkHintDone).toBe(true);
    expectOtherDataKept(reloaded);
  });
});

describe('#2 resetAll', () => {
  it('#2 resetAll のあとは initialState() と等しい（tutorialDone・checkHintDone も false に戻る）', () => {
    const storage = oldData({ tutorialDone: true, checkHintDone: true });
    const store = makeStore(storage);

    store.resetAll();

    expect(store.getState()).toEqual(initialState());
    expect(store.getState().prefs.tutorialDone).toBe(false);
    expect(store.getState().prefs.checkHintDone).toBe(false);
  });
});
