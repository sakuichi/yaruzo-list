import { describe, it, expect } from 'vitest';
import { STORAGE_KEY, createStore, initialState, loadState } from '../src/state/store';
import { FakeStorage } from './helpers/fakeStorage';

// 設計 17（A）：テーマの歩みの保存データ（AppState.themeLog）。
// 承認済みテスト項目 #1（store の setThemes で歩みが記録される）・#2（古いデータ・変な値は捨てて読み、ほかのデータはそのまま）。
// あわせて resetAll 後は themeLog: [] になることを確かめる。

const DAY1 = new Date(2026, 10, 30, 12, 0, 0); // 2026-11-30(月) 12:00
const DAY2 = new Date(2026, 11, 1, 12, 0, 0); // 2026-12-01(火) 12:00

/** now を差し替えられる store（日をまたいだ書き換えを確かめるため） */
function makeStore(storage: Storage, clock: { now: Date } = { now: DAY1 }) {
  let n = 0;
  return createStore(storage, { now: () => clock.now, newId: () => `id-${++n}` });
}

type SavedJson = { themes: Record<string, unknown>[]; themeLog: Record<string, unknown>[] };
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
};
const LOG = {
  id: 'l1',
  itemId: 'a',
  titleSnapshot: '本を読む',
  size: 'short',
  doneAt: '2026-11-29T01:00:00.000Z',
  kind: 'repeat',
};
const THEMES = [
  { id: 'w1', area: 'work', text: '後輩が頼れる存在になる' },
  { id: 'p1', area: 'private', text: '毎日歩く' },
];
const AVOID = { id: 'v1', title: '二度寝', createdAt: '2026-11-01T01:00:00.000Z', days: ['2026-11-29'] };
const VISIT = { days: ['2026-11-29', '2026-11-30'] };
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
  dayStartHour: 4,
  weekStart: 0,
  themeBarCollapsed: false,
  recentTags: ['散歩'],
  tutorialDone: true,
  checkHintDone: true,
};

/** この機能より前の形の保存データ（themeLog が無い）に、extra を足したもの */
function oldData(extra: Record<string, unknown> = {}): FakeStorage {
  return new FakeStorage({
    [STORAGE_KEY]: JSON.stringify({
      version: 1,
      items: [ITEM],
      logs: [LOG],
      themes: THEMES,
      avoids: [AVOID],
      visit: VISIT,
      prefs: OLD_PREFS,
      ...extra,
    }),
  });
}

/** ほかのデータ（items・logs・themes・avoids・visit・prefs）がそのまま読めていること */
function expectOtherDataKept(state: ReturnType<typeof loadState>) {
  expect(state.items).toEqual([ITEM]);
  expect(state.logs).toEqual([LOG]);
  expect(state.themes).toEqual(THEMES);
  expect(state.avoids).toEqual([AVOID]);
  expect(state.visit).toEqual(VISIT);
  expect(state.prefs).toMatchObject(OLD_PREFS);
}

describe('initialState：歩みは空', () => {
  it('#2 initialState().themeLog は []', () => {
    expect(initialState().themeLog).toEqual([]);
  });
});

describe('#1 store：setThemes で歩みが記録され、保存・読み直しても残る', () => {
  it('#1 初めて書くと from=今日の控えが付き、翌日の書き換えで消した文字に to、新しい文字に from が付く。残した文字は変わらない', () => {
    const storage = new FakeStorage();
    const clock = { now: DAY1 };
    const store = makeStore(storage, clock);
    store.dispatch({ type: 'setThemes', area: 'work', texts: ['後輩が頼れる存在になる', '定時で帰る'] });
    expect(store.getState().themeLog).toEqual([
      { area: 'work', text: '後輩が頼れる存在になる', from: '2026-11-30' },
      { area: 'work', text: '定時で帰る', from: '2026-11-30' },
    ]);

    clock.now = DAY2;
    store.dispatch({ type: 'setThemes', area: 'work', texts: ['英語で会議', '後輩が頼れる存在になる'] });

    const expected = [
      { area: 'work', text: '後輩が頼れる存在になる', from: '2026-11-30' },
      { area: 'work', text: '定時で帰る', from: '2026-11-30', to: '2026-12-01' },
      { area: 'work', text: '英語で会議', from: '2026-12-01' },
    ];
    expect(store.getState().themeLog).toEqual(expected);
    expect(saved(storage).themeLog).toEqual(expected);
    expect(loadState(storage, DAY2).themeLog).toEqual(expected);
    expect(makeStore(storage, clock).getState().themeLog).toEqual(expected);
  });

  it('#1 記録する文字は保存後のテーマと同じ（空欄は捨て・前後の空白を取り・先頭から3つまで）', () => {
    const store = makeStore(new FakeStorage());

    store.dispatch({ type: 'setThemes', area: 'work', texts: ['  定時で帰る ', '', '   ', '英語で会議', '後輩が頼れる存在になる', '4件目'] });

    expect(store.getState().themeLog).toEqual([
      { area: 'work', text: '定時で帰る', from: '2026-11-30' },
      { area: 'work', text: '英語で会議', from: '2026-11-30' },
      { area: 'work', text: '後輩が頼れる存在になる', from: '2026-11-30' },
    ]);
  });

  it('#1 全部空欄にして消すと、翌日なら各控えに to=今日が入る', () => {
    const clock = { now: DAY1 };
    const store = makeStore(new FakeStorage(), clock);
    store.dispatch({ type: 'setThemes', area: 'private', texts: ['毎日歩く', '本を月2冊'] });

    clock.now = DAY2;
    store.dispatch({ type: 'setThemes', area: 'private', texts: ['', ' ', ''] });

    expect(store.getState().themes).toEqual([]);
    expect(store.getState().themeLog).toEqual([
      { area: 'private', text: '毎日歩く', from: '2026-11-30', to: '2026-12-01' },
      { area: 'private', text: '本を月2冊', from: '2026-11-30', to: '2026-12-01' },
    ]);
  });

  it('#1 同じまま・並べ替えだけで保存しても、歩みは変わらない', () => {
    const clock = { now: DAY1 };
    const store = makeStore(new FakeStorage(), clock);
    store.dispatch({ type: 'setThemes', area: 'work', texts: ['後輩が頼れる存在になる', '定時で帰る'] });
    const before = [
      { area: 'work', text: '後輩が頼れる存在になる', from: '2026-11-30' },
      { area: 'work', text: '定時で帰る', from: '2026-11-30' },
    ];

    clock.now = DAY2;
    store.dispatch({ type: 'setThemes', area: 'work', texts: ['後輩が頼れる存在になる', '定時で帰る'] });
    expect(store.getState().themeLog).toEqual(before);

    store.dispatch({ type: 'setThemes', area: 'work', texts: ['定時で帰る', '後輩が頼れる存在になる'] });
    expect(store.getState().themeLog).toEqual(before);
  });

  it('#1 ほかの分野の setThemes は、すでにある分野の歩みを変えない', () => {
    const clock = { now: DAY1 };
    const store = makeStore(new FakeStorage(), clock);
    store.dispatch({ type: 'setThemes', area: 'work', texts: ['定時で帰る'] });
    store.dispatch({ type: 'setThemes', area: 'private', texts: ['定時で帰る', '毎日歩く'] });

    clock.now = DAY2;
    store.dispatch({ type: 'setThemes', area: 'private', texts: ['毎日歩く'] });

    expect(store.getState().themeLog).toEqual([
      { area: 'work', text: '定時で帰る', from: '2026-11-30' },
      { area: 'private', text: '定時で帰る', from: '2026-11-30', to: '2026-12-01' },
      { area: 'private', text: '毎日歩く', from: '2026-11-30' },
    ]);
  });

  it('#1 同じ日に書いて直したものは残らない（新しい文字の控えだけが残る）', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);
    store.dispatch({ type: 'setThemes', area: 'work', texts: ['定時に帰る'] });

    store.dispatch({ type: 'setThemes', area: 'work', texts: ['定時で帰る'] });

    const expected = [{ area: 'work', text: '定時で帰る', from: '2026-11-30' }];
    expect(store.getState().themeLog).toEqual(expected);
    expect(saved(storage).themeLog).toEqual(expected);
  });

  it('#1 古いデータ（歩みに控えの無い今のテーマ）を書き換えると、前の文字は from なし・to=今日で残り、新しい文字は from=今日', () => {
    const storage = oldData();
    const store = makeStore(storage, { now: DAY2 });

    store.dispatch({ type: 'setThemes', area: 'work', texts: ['定時で帰る'] });

    const log = store.getState().themeLog;
    expect(log).toHaveLength(2);
    expect(log).toContainEqual({ area: 'work', text: '後輩が頼れる存在になる', to: '2026-12-01' });
    expect(log).toContainEqual({ area: 'work', text: '定時で帰る', from: '2026-12-01' });
    expect(log.find((e) => e.text === '後輩が頼れる存在になる')).not.toHaveProperty('from');
    expect(saved(storage).themeLog).toEqual(log);
  });
});

describe('#2 古いデータ・変な値の読み込み', () => {
  it('#2 themeLog が無い古いデータは themeLog=[] で読み、ほかのデータはそのまま（loadState・createStore）', () => {
    const storage = oldData();
    for (const state of [loadState(storage, DAY1), makeStore(storage).getState()]) {
      expect(state.themeLog).toEqual([]);
      expectOtherDataKept(state);
    }
  });

  it.each([
    ['オブジェクト', { work: [{ text: '定時で帰る' }] }],
    ['文字列', '定時で帰る'],
    ['null', null],
    ['数', 3],
    ['true', true],
  ])('#2 themeLog が配列でない（%s）→ []。ほかのデータはそのまま', (_label, themeLog) => {
    const storage = oldData({ themeLog });
    for (const state of [loadState(storage, DAY1), makeStore(storage).getState()]) {
      expect(state.themeLog).toEqual([]);
      expectOtherDataKept(state);
    }
  });

  it('#2 変な行（分野・文字・from・to が変）だけ捨て、正しい行は順番どおり残る。ほかのデータはそのまま', () => {
    const storage = oldData({
      themeLog: [
        { area: 'work', text: '後輩が頼れる存在になる', from: '2026-10-01', to: '2026-11-30' },
        { area: 'home', text: '分野が変', from: '2026-10-01' },
        { text: '分野が無い', from: '2026-10-01' },
        { area: 'work', text: 123, from: '2026-10-01' },
        { area: 'work', from: '2026-10-01' },
        { area: 'private', text: '', from: '2026-10-01' },
        { area: 'private', text: '   ', from: '2026-10-01' },
        { area: 'work', text: 'from がスラッシュ', from: '2026/10/01' },
        { area: 'work', text: 'from が数', from: 20261001 },
        { area: 'work', text: 'to が時刻つき', from: '2026-10-01', to: '2026-11-30T10:00:00' },
        { area: 'work', text: 'to が空文字', to: '' },
        { area: 'work', text: 'to が null', to: null },
        null,
        '定時で帰る',
        42,
        { area: 'private', text: '早く寝る', to: '2026-11-20' },
        { area: 'work', text: '定時で帰る', from: '2026-11-30' },
        { area: 'private', text: '控えも期間も無い' },
      ],
    });
    for (const state of [loadState(storage, DAY1), makeStore(storage).getState()]) {
      expect(state.themeLog).toEqual([
        { area: 'work', text: '後輩が頼れる存在になる', from: '2026-10-01', to: '2026-11-30' },
        { area: 'private', text: '早く寝る', to: '2026-11-20' },
        { area: 'work', text: '定時で帰る', from: '2026-11-30' },
        { area: 'private', text: '控えも期間も無い' },
      ]);
      expectOtherDataKept(state);
    }
  });
});

describe('resetAll で歩みも消える', () => {
  it('#1 テーマを書いて書き換えたあと resetAll すると themeLog=[]（読み直しても）', () => {
    const storage = new FakeStorage();
    const clock = { now: DAY1 };
    const store = makeStore(storage, clock);
    store.dispatch({ type: 'setThemes', area: 'work', texts: ['後輩が頼れる存在になる'] });
    clock.now = DAY2;
    store.dispatch({ type: 'setThemes', area: 'work', texts: ['定時で帰る'] });
    expect(store.getState().themeLog).toHaveLength(2); // 前提

    store.resetAll();

    expect(store.getState().themeLog).toEqual([]);
    expect(makeStore(storage, clock).getState().themeLog).toEqual([]);
  });
});
