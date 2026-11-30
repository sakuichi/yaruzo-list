import { describe, it, expect } from 'vitest';
import { editItem, type ItemPatch } from '../src/domain/items';
import { STORAGE_KEY, createStore, initialState, loadState } from '../src/state/store';
import type { Item } from '../src/domain/types';
import { FakeStorage } from './helpers/fakeStorage';

// 設計案 11：段階4-1 テーマと平日・休日の保存データ。
// 承認済みテスト項目 #4（古いデータ・変な値の読み込み）。あわせて #3（setThemes で保存）・#5（when の編集の保存）・
// #6・#8（offDay・themeBarCollapsed の保存）の、保存データ側の土台を確かめる。

const NOW = new Date(2026, 10, 30, 12, 0, 0);

function makeStore(storage: Storage) {
  let n = 0;
  return createStore(storage, { now: () => NOW, newId: () => `id-${++n}` });
}

type SavedJson = { items: Record<string, unknown>[]; logs: Record<string, unknown>[]; themes: Record<string, unknown>[]; prefs: Record<string, unknown> };
const saved = (storage: FakeStorage): SavedJson => JSON.parse(storage.getItem(STORAGE_KEY) as string);

const ITEM = {
  id: 'a',
  title: '本を読む',
  tags: ['読書'],
  area: 'private',
  size: 'short',
  active: true,
  createdAt: '2026-11-01T01:00:00.000Z',
  when: 'holiday',
};
const LOG = {
  id: 'l1',
  itemId: 'a',
  titleSnapshot: '本を読む',
  size: 'short',
  doneAt: '2026-11-29T01:00:00.000Z',
  kind: 'repeat',
};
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
};

/** 段階3までの形の保存データ（themes・themeBarCollapsed・offDay が無い）に、extra を足したもの */
function oldData(extra: Record<string, unknown> = {}, prefsExtra: Record<string, unknown> = {}): FakeStorage {
  return new FakeStorage({
    [STORAGE_KEY]: JSON.stringify({ version: 1, items: [ITEM], logs: [LOG], prefs: { ...OLD_PREFS, ...prefsExtra }, ...extra }),
  });
}

/** ほかのデータ（items・logs・ほかの prefs）がそのまま読めていること */
function expectOtherDataKept(state: ReturnType<typeof loadState>) {
  expect(state.items).toEqual([ITEM]);
  expect(state.logs).toEqual([LOG]);
  expect(state.prefs).toMatchObject(OLD_PREFS);
}

describe('#4 initialState：テーマは空、テーマの1行は畳んだ状態、「今日は休み」は持たない', () => {
  it('#4 themes は []、prefs.themeBarCollapsed は true、prefs に offDay は無い', () => {
    const s = initialState();
    expect(s.themes).toEqual([]);
    expect(s.prefs.themeBarCollapsed).toBe(true);
    expect(s.prefs.offDay).toBeUndefined();
    expect('offDay' in s.prefs).toBe(false);
  });
});

describe('#4 古いデータ（themes・themeBarCollapsed・offDay が無い）は初期値で読み、ほかのデータはそのまま', () => {
  it('#4 loadState：themes=[]・themeBarCollapsed=true・offDay なし。items・logs・ほかの prefs はそのまま', () => {
    const state = loadState(oldData(), NOW);
    expect(state.themes).toEqual([]);
    expect(state.prefs.themeBarCollapsed).toBe(true);
    expect(state.prefs.offDay).toBeUndefined();
    expectOtherDataKept(state);
  });

  it('#4 createStore でも同じ', () => {
    const state = makeStore(oldData()).getState();
    expect(state.themes).toEqual([]);
    expect(state.prefs.themeBarCollapsed).toBe(true);
    expect(state.prefs.offDay).toBeUndefined();
    expectOtherDataKept(state);
  });
});

describe('#4 themes が変な値', () => {
  it.each([
    ['オブジェクト', { work: ['a'] }],
    ['文字列', 'テーマ'],
    ['null', null],
    ['数', 3],
  ])('#4 themes が配列でない（%s）→ []。ほかのデータはそのまま', (_label, themes) => {
    const storage = oldData({ themes });
    for (const state of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(state.themes).toEqual([]);
      expectOtherDataKept(state);
    }
  });

  it('#4 形の変な要素だけ捨て、正しい要素は順番どおり残る。ほかのデータはそのまま', () => {
    const storage = oldData({
      themes: [
        { id: 'w1', area: 'work', text: '定時で帰る' },
        { id: 1, area: 'work', text: 'id が数' },
        { id: 'x2', area: 'work', text: 123 },
        { id: 'x3', area: 'home', text: '分野が変' },
        { id: 'x4', area: 'private', text: '   ' },
        { area: 'private', text: 'id が無い' },
        { id: 'x5', area: 'private' },
        null,
        'テーマ',
        { id: 'p1', area: 'private', text: '毎日歩く' },
      ],
    });
    for (const state of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(state.themes).toEqual([
        { id: 'w1', area: 'work', text: '定時で帰る' },
        { id: 'p1', area: 'private', text: '毎日歩く' },
      ]);
      expectOtherDataKept(state);
    }
  });

  it('#4 分野ごとに先頭3件まで（4件目以降は捨てる。ほかの分野は数えない）', () => {
    const storage = oldData({
      themes: [
        { id: 'w1', area: 'work', text: 'w1' },
        { id: 'p1', area: 'private', text: 'p1' },
        { id: 'w2', area: 'work', text: 'w2' },
        { id: 'w3', area: 'work', text: 'w3' },
        { id: 'w4', area: 'work', text: 'w4' },
        { id: 'p2', area: 'private', text: 'p2' },
      ],
    });
    for (const state of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(state.themes.filter((t) => t.area === 'work').map((t) => t.id)).toEqual(['w1', 'w2', 'w3']);
      expect(state.themes.filter((t) => t.area === 'private').map((t) => t.id)).toEqual(['p1', 'p2']);
      expect(state.themes).toHaveLength(5);
      expectOtherDataKept(state);
    }
  });
});

describe('#4 themeBarCollapsed・offDay が変な値', () => {
  it.each([
    ['文字列 "false"', 'false'],
    ['数 0', 0],
    ['null', null],
    ['オブジェクト', {}],
  ])('#4 themeBarCollapsed が boolean でない（%s）→ true。ほかのデータはそのまま', (_label, v) => {
    const storage = oldData({}, { themeBarCollapsed: v });
    for (const state of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(state.prefs.themeBarCollapsed).toBe(true);
      expectOtherDataKept(state);
    }
  });

  it('#4 themeBarCollapsed=false はそのまま false で読む', () => {
    const storage = oldData({}, { themeBarCollapsed: false });
    expect(loadState(storage, NOW).prefs.themeBarCollapsed).toBe(false);
    expect(makeStore(storage).getState().prefs.themeBarCollapsed).toBe(false);
  });

  it.each([
    ['数', 20261130],
    ['スラッシュ区切り', '2026/11/30'],
    ['日付でない文字列', 'today'],
    ['空文字', ''],
    ['時刻つき', '2026-11-30T10:00:00'],
    ['true', true],
  ])('#4 offDay が YYYY-MM-DD の形でない（%s）→ 持たない。ほかのデータはそのまま', (_label, v) => {
    const storage = oldData({}, { offDay: v });
    for (const state of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(state.prefs.offDay).toBeUndefined();
      expectOtherDataKept(state);
    }
  });

  it("#4 offDay='2026-11-30' はそのまま読む", () => {
    const storage = oldData({}, { offDay: '2026-11-30' });
    expect(loadState(storage, NOW).prefs.offDay).toBe('2026-11-30');
    expect(makeStore(storage).getState().prefs.offDay).toBe('2026-11-30');
  });
});

describe('#4 setPrefs・resetAll', () => {
  it('#4 setPrefs で offDay・themeBarCollapsed を書き換えると保存され、読み直しても残る', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);

    store.dispatch({ type: 'setPrefs', patch: { offDay: '2026-11-30', themeBarCollapsed: false } });

    expect(store.getState().prefs.offDay).toBe('2026-11-30');
    expect(store.getState().prefs.themeBarCollapsed).toBe(false);
    expect(saved(storage).prefs.offDay).toBe('2026-11-30');
    expect(saved(storage).prefs.themeBarCollapsed).toBe(false);
    const again = makeStore(storage).getState();
    expect(again.prefs.offDay).toBe('2026-11-30');
    expect(again.prefs.themeBarCollapsed).toBe(false);
  });

  it('#4 テーマ・offDay・themeBarCollapsed を入れたあと resetAll すると initialState() と等しい（読み直しても）', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);
    store.dispatch({ type: 'setThemes', area: 'work', texts: ['定時で帰る'] });
    store.dispatch({ type: 'setPrefs', patch: { offDay: '2026-11-30', themeBarCollapsed: false } });

    store.resetAll();

    expect(store.getState()).toEqual(initialState());
    expect(makeStore(storage).getState()).toEqual(initialState());
  });
});

describe('#3 store：setThemes で書き換えて保存する', () => {
  it('#3 setThemes は空欄を捨て・前後の空白を取り・3件までにして保存し、id は newId で作る。読み直しても同じ', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);

    store.dispatch({ type: 'setThemes', area: 'work', texts: ['  定時で帰る ', '', '英語で会議', '後輩が頼れる存在になる', '4件目'] });

    const expected = [
      { id: 'id-1', area: 'work', text: '定時で帰る' },
      { id: 'id-2', area: 'work', text: '英語で会議' },
      { id: 'id-3', area: 'work', text: '後輩が頼れる存在になる' },
    ];
    expect(store.getState().themes).toEqual(expected);
    expect(saved(storage).themes).toEqual(expected);
    expect(makeStore(storage).getState().themes).toEqual(expected);
  });

  it('#3 ほかの分野の setThemes は、すでにある分野のテーマを変えない', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);
    store.dispatch({ type: 'setThemes', area: 'work', texts: ['定時で帰る'] });

    store.dispatch({ type: 'setThemes', area: 'private', texts: ['毎日歩く', '本を月2冊'] });

    const themes = store.getState().themes;
    expect(themes.filter((t) => t.area === 'work')).toEqual([{ id: 'id-1', area: 'work', text: '定時で帰る' }]);
    expect(themes.filter((t) => t.area === 'private')).toEqual([
      { id: 'id-2', area: 'private', text: '毎日歩く' },
      { id: 'id-3', area: 'private', text: '本を月2冊' },
    ]);
    expect(makeStore(storage).getState().themes).toEqual(themes);
  });

  it('#3 setThemes で全部空欄にすると、その分野のテーマが消えて保存される', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);
    store.dispatch({ type: 'setThemes', area: 'work', texts: ['定時で帰る', '英語で会議'] });

    store.dispatch({ type: 'setThemes', area: 'work', texts: ['', ' ', ''] });

    expect(store.getState().themes).toEqual([]);
    expect(saved(storage).themes).toEqual([]);
  });
});

describe('#5 「いつ」の編集（editItem・store の edit）', () => {
  const base: Item = {
    id: 'a',
    title: '本を読む',
    tags: [],
    area: 'private',
    size: 'short',
    active: true,
    createdAt: '2026-11-01T01:00:00.000Z',
    when: 'any',
  };

  it("#5 editItem：when を 'weekday'・'holiday'・'any' に書き換えられ、ほかは変わらない", () => {
    const weekday = editItem([base], 'a', { when: 'weekday' });
    expect(weekday).toEqual([{ ...base, when: 'weekday' }]);
    const holiday = editItem(weekday, 'a', { when: 'holiday' });
    expect(holiday).toEqual([{ ...base, when: 'holiday' }]);
    expect(editItem(holiday, 'a', { when: 'any' })).toEqual([{ ...base, when: 'any' }]);
  });

  it("#5 editItem：3つ以外の when（'xx'）は無視する", () => {
    const patch = { when: 'xx' } as unknown as ItemPatch;
    expect(editItem([{ ...base, when: 'holiday' }], 'a', patch)).toEqual([{ ...base, when: 'holiday' }]);
  });

  it("#5 store：edit の patch.when='holiday' で保存され、読み直しても 'holiday'", () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);
    store.dispatch({ type: 'add', title: '洗車', area: 'private', size: 'long' });

    store.dispatch({ type: 'edit', itemId: 'id-1', patch: { when: 'holiday' } });

    expect(store.getState().items[0].when).toBe('holiday');
    expect(saved(storage).items[0].when).toBe('holiday');
    expect(makeStore(storage).getState().items[0].when).toBe('holiday');
  });
});
