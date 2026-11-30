import { describe, it, expect } from 'vitest';
import { STORAGE_KEY, createStore, initialState, loadState } from '../src/state/store';
import { countThisWeek, groupByDay, totalMinutes } from '../src/domain/history';
import { FakeStorage } from './helpers/fakeStorage';

// 設計案 13：段階4-2 やらないことの保存データ（要件 A-1〜A-8）。
// 承認済みテスト項目 #4（古いデータ・変な値の読み込み）・#5（今週やった数・積み上げ時間・振り返りに入らない）。
// あわせて #1・#2 の store 側（各 Action の保存・元に戻す・今日の日付で印を付ける）を確かめる。
// 時刻はローカル時刻のコンストラクタで作る。2026-11-30 は月曜、2026-12-01 は火曜。

const NOW = new Date(2026, 10, 30, 12, 0, 0);

/** 時刻を差し替えられる store。clock.now を書き換えると、その後の dispatch の時刻が変わる */
function makeStore(storage: Storage, clock: { now: Date } = { now: NOW }) {
  let n = 0;
  return createStore(storage, { now: () => clock.now, newId: () => `id-${++n}` });
}

type SavedJson = {
  items: Record<string, unknown>[];
  logs: Record<string, unknown>[];
  themes: Record<string, unknown>[];
  avoids: Record<string, unknown>[];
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
};
/** 今週（月曜 11-30 の朝9時・ローカル時刻）の記録。5分の項目なので積み上げは5分 */
const LOG = {
  id: 'l1',
  itemId: 'a',
  titleSnapshot: '本を読む',
  size: 'short',
  doneAt: new Date(2026, 10, 30, 9, 0, 0).toISOString(),
  kind: 'repeat',
};
const THEME = { id: 'w1', area: 'work', text: '定時で帰る' };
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
  recentTags: [],
};

/** 段階4-1までの形の保存データ（avoids が無い）に、extra を足したもの */
function oldData(extra: Record<string, unknown> = {}, prefsExtra: Record<string, unknown> = {}): FakeStorage {
  return new FakeStorage({
    [STORAGE_KEY]: JSON.stringify({
      version: 1,
      items: [ITEM],
      logs: [LOG],
      themes: [THEME],
      prefs: { ...OLD_PREFS, ...prefsExtra },
      ...extra,
    }),
  });
}

/** ほかのデータ（items・logs・themes・ほかの prefs）がそのまま読めていること */
function expectOtherDataKept(state: ReturnType<typeof loadState>, prefs: Record<string, unknown> = OLD_PREFS) {
  expect(state.items).toEqual([ITEM]);
  expect(state.logs).toEqual([LOG]);
  expect(state.themes).toEqual([THEME]);
  expect(state.prefs).toMatchObject(prefs);
}

const { area: _area, ...PREFS_WITHOUT_AREA } = OLD_PREFS;

const GOOD = { id: 'v1', title: '二度寝', createdAt: '2026-11-01T01:00:00.000Z', days: ['2026-11-29', '2026-11-30'] };
const GOOD_GRADUATED = {
  id: 'v2',
  title: '夜更かし',
  createdAt: '2026-11-02T01:00:00.000Z',
  graduatedAt: '2026-11-20T01:00:00.000Z',
  days: [],
};

describe('#4 initialState：やらないことは空', () => {
  it('#4 avoids は []', () => {
    expect(initialState().avoids).toEqual([]);
  });
});

describe('#4 古いデータ（avoids が無い）は [] で読み、ほかのデータはそのまま', () => {
  it('#4 loadState・createStore とも avoids=[]。items・logs・themes・prefs はそのまま', () => {
    const storage = oldData();
    for (const state of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(state.avoids).toEqual([]);
      expectOtherDataKept(state);
    }
  });
});

describe('#4 avoids が変な値', () => {
  it.each([
    ['オブジェクト', { v1: GOOD }],
    ['文字列', '二度寝'],
    ['null', null],
    ['数', 3],
  ])('#4 avoids が配列でない（%s）→ []。ほかのデータはそのまま', (_label, avoids) => {
    const storage = oldData({ avoids });
    for (const state of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(state.avoids).toEqual([]);
      expectOtherDataKept(state);
    }
  });

  it('#4 正しい形の要素（卒業したものも）は、そのまま順番どおり読む', () => {
    const storage = oldData({ avoids: [GOOD, GOOD_GRADUATED] });
    for (const state of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(state.avoids).toEqual([GOOD, GOOD_GRADUATED]);
      expectOtherDataKept(state);
    }
  });

  it('#4 形の変な要素だけ捨て、正しい要素は順番どおり残る。ほかのデータはそのまま', () => {
    const storage = oldData({
      avoids: [
        GOOD,
        { id: 1, title: 'id が数', createdAt: '2026-11-01T01:00:00.000Z', days: [] },
        { title: 'id が無い', createdAt: '2026-11-01T01:00:00.000Z', days: [] },
        { id: 'x1', title: 123, createdAt: '2026-11-01T01:00:00.000Z', days: [] },
        { id: 'x2', createdAt: '2026-11-01T01:00:00.000Z', days: [] },
        { id: 'x3', title: 'createdAt が数', createdAt: 20261101, days: [] },
        { id: 'x4', title: 'createdAt が無い', days: [] },
        { id: 'x5', title: 'graduatedAt が数', createdAt: '2026-11-01T01:00:00.000Z', graduatedAt: 1, days: [] },
        { id: 'x6', title: 'graduatedAt が null', createdAt: '2026-11-01T01:00:00.000Z', graduatedAt: null, days: [] },
        { id: 'x7', title: 'graduatedAt が true', createdAt: '2026-11-01T01:00:00.000Z', graduatedAt: true, days: [] },
        null,
        '二度寝',
        42,
        GOOD_GRADUATED,
      ],
    });
    for (const state of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(state.avoids).toEqual([GOOD, GOOD_GRADUATED]);
      expectOtherDataKept(state);
    }
  });

  it.each([
    ['無い', undefined],
    ['文字列', '2026-11-30'],
    ['null', null],
    ['オブジェクト', { '2026-11-30': true }],
    ['数', 3],
  ])('#4 days が配列でない（%s）→ その要素は残し、days=[]。ほかのデータはそのまま', (_label, days) => {
    const storage = oldData({ avoids: [{ id: 'v1', title: '二度寝', createdAt: '2026-11-01T01:00:00.000Z', days }] });
    for (const state of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(state.avoids).toEqual([{ id: 'v1', title: '二度寝', createdAt: '2026-11-01T01:00:00.000Z', days: [] }]);
      expectOtherDataKept(state);
    }
  });

  it('#4 days の中の YYYY-MM-DD の形でないものだけ捨てる。ほかのデータはそのまま', () => {
    const storage = oldData({
      avoids: [
        {
          id: 'v1',
          title: '二度寝',
          createdAt: '2026-11-01T01:00:00.000Z',
          days: ['2026-11-28', '2026/11/29', 20261129, '', '2026-11-29T10:00:00', null, 'today', true, { d: '2026-11-29' }, '2026-11-30'],
        },
      ],
    });
    for (const state of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(state.avoids).toEqual([
        { id: 'v1', title: '二度寝', createdAt: '2026-11-01T01:00:00.000Z', days: ['2026-11-28', '2026-11-30'] },
      ]);
      expectOtherDataKept(state);
    }
  });
});

describe("#4 prefs.area='avoid' も読める", () => {
  it("#4 prefs.area='avoid' はそのまま 'avoid' で読む。ほかのデータはそのまま", () => {
    const storage = oldData({ avoids: [GOOD] }, { area: 'avoid' });
    for (const state of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(state.prefs.area).toBe('avoid');
      expect(state.avoids).toEqual([GOOD]);
      expectOtherDataKept(state, PREFS_WITHOUT_AREA);
    }
  });

  it("#4 prefs.area が変な値（'avoids'）なら従来どおり 'all'。ほかのデータはそのまま", () => {
    const storage = oldData({ avoids: [GOOD] }, { area: 'avoids' });
    for (const state of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(state.prefs.area).toBe('all');
      expect(state.avoids).toEqual([GOOD]);
      expectOtherDataKept(state, PREFS_WITHOUT_AREA);
    }
  });

  it("#4 setPrefs で area='avoid' にすると保存され、読み直しても 'avoid'", () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);

    store.dispatch({ type: 'setPrefs', patch: { area: 'avoid' } });

    expect(store.getState().prefs.area).toBe('avoid');
    expect(saved(storage).prefs.area).toBe('avoid');
    expect(makeStore(storage).getState().prefs.area).toBe('avoid');
  });
});

describe('#1 store：addAvoid', () => {
  it('#1 前後の空白を取って登録し、id は newId・createdAt は now。保存され、読み直しても同じ', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);

    store.dispatch({ type: 'addAvoid', title: '  二度寝 ' });

    const expected = [{ id: 'id-1', title: '二度寝', createdAt: NOW.toISOString(), days: [] }];
    expect(store.getState().avoids).toEqual(expected);
    expect(saved(storage).avoids).toEqual(expected);
    expect(makeStore(storage).getState().avoids).toEqual(expected);
  });

  it('#1 2件目は末尾に足す', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);
    store.dispatch({ type: 'addAvoid', title: '二度寝' });

    store.dispatch({ type: 'addAvoid', title: '間食' });

    expect(store.getState().avoids.map((a) => [a.id, a.title])).toEqual([
      ['id-1', '二度寝'],
      ['id-2', '間食'],
    ]);
  });

  it('#1 空白だけのタイトルは登録しない（保存もしない）', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);
    store.dispatch({ type: 'addAvoid', title: '二度寝' });
    const callsBefore = storage.calls.length;

    store.dispatch({ type: 'addAvoid', title: '   ' });

    expect(store.getState().avoids).toHaveLength(1);
    expect(storage.calls.length).toBe(callsBefore);
  });

  it('#1 登録すると、元に戻す先は消える', () => {
    const storage = oldData({ avoids: [] });
    const store = makeStore(storage);
    store.dispatch({ type: 'delete', itemId: 'a' });
    expect(store.canUndo()).toBe(true); // 前提

    store.dispatch({ type: 'addAvoid', title: '二度寝' });

    expect(store.canUndo()).toBe(false);
  });
});

describe('#1 #2 store：toggleAvoidDay（今日＝opts.now と prefs.dayStartHour で区切った日）', () => {
  it('#1 押すと今日の日付が付き、もう一度押すと外れる。どちらも保存される', () => {
    const storage = oldData({ avoids: [GOOD] }, { dayStartHour: 4 });
    const store = makeStore(storage, { now: new Date(2026, 11, 1, 12, 0) }); // 火曜 12-01 の昼

    store.dispatch({ type: 'toggleAvoidDay', avoidId: 'v1' });
    expect(store.getState().avoids[0].days).toEqual(['2026-11-29', '2026-11-30', '2026-12-01']);
    expect(saved(storage).avoids[0].days).toEqual(['2026-11-29', '2026-11-30', '2026-12-01']);

    store.dispatch({ type: 'toggleAvoidDay', avoidId: 'v1' });
    expect(store.getState().avoids[0].days).toEqual(['2026-11-29', '2026-11-30']);
    expect(saved(storage).avoids[0].days).toEqual(['2026-11-29', '2026-11-30']);
  });

  it('#2 区切り4時：火曜 12-01 の 03:59 に押すと、月曜 11-30 の印になる（外れる）。04:00 に押すと 12-01 に付く', () => {
    const clock = { now: new Date(2026, 11, 1, 3, 59) };
    const store = makeStore(oldData({ avoids: [GOOD] }, { dayStartHour: 4 }), clock);

    store.dispatch({ type: 'toggleAvoidDay', avoidId: 'v1' });
    expect(store.getState().avoids[0].days).toEqual(['2026-11-29']);

    clock.now = new Date(2026, 11, 1, 4, 0);
    store.dispatch({ type: 'toggleAvoidDay', avoidId: 'v1' });
    expect(store.getState().avoids[0].days).toEqual(['2026-11-29', '2026-12-01']);
  });

  it('#2 prefs.dayStartHour に従う：区切り6時なら火曜 12-01 の 05:59 は 11-30 扱い', () => {
    const store = makeStore(
      oldData({ avoids: [{ ...GOOD, days: [] }] }, { dayStartHour: 6 }),
      { now: new Date(2026, 11, 1, 5, 59) },
    );

    store.dispatch({ type: 'toggleAvoidDay', avoidId: 'v1' });

    expect(store.getState().avoids[0].days).toEqual(['2026-11-30']);
  });

  it('#1 印を付けると、元に戻す先は消える', () => {
    const store = makeStore(oldData({ avoids: [GOOD] }));
    store.dispatch({ type: 'delete', itemId: 'a' });
    expect(store.canUndo()).toBe(true); // 前提

    store.dispatch({ type: 'toggleAvoidDay', avoidId: 'v1' });

    expect(store.canUndo()).toBe(false);
  });
});

describe('#1 store：graduateAvoid・restoreAvoid', () => {
  it('#1 卒業すると graduatedAt=now が保存され、undo で卒業前に戻る（保存も）', () => {
    const storage = oldData({ avoids: [GOOD] });
    const store = makeStore(storage);

    store.dispatch({ type: 'graduateAvoid', avoidId: 'v1' });

    expect(store.getState().avoids).toEqual([{ ...GOOD, graduatedAt: NOW.toISOString() }]);
    expect(saved(storage).avoids).toEqual([{ ...GOOD, graduatedAt: NOW.toISOString() }]);
    expect(store.canUndo()).toBe(true);

    store.undo();

    expect(store.getState().avoids).toEqual([GOOD]);
    expect('graduatedAt' in store.getState().avoids[0]).toBe(false);
    expect(saved(storage).avoids).toEqual([GOOD]);
  });

  it('#1 戻すと graduatedAt が消えて保存され、undo で卒業した状態に戻る', () => {
    const storage = oldData({ avoids: [GOOD_GRADUATED] });
    const store = makeStore(storage);

    store.dispatch({ type: 'restoreAvoid', avoidId: 'v2' });

    const { graduatedAt: _g, ...restored } = GOOD_GRADUATED;
    expect(store.getState().avoids).toEqual([restored]);
    expect('graduatedAt' in store.getState().avoids[0]).toBe(false);
    expect('graduatedAt' in saved(storage).avoids[0]).toBe(false);
    expect(store.canUndo()).toBe(true);

    store.undo();

    expect(store.getState().avoids).toEqual([GOOD_GRADUATED]);
    expect(saved(storage).avoids).toEqual([GOOD_GRADUATED]);
  });
});

describe('#1 store：editAvoid', () => {
  it('#1 前後の空白を取って名前を変え、保存する', () => {
    const storage = oldData({ avoids: [GOOD] });
    const store = makeStore(storage);

    store.dispatch({ type: 'editAvoid', avoidId: 'v1', title: ' 朝の二度寝  ' });

    expect(store.getState().avoids).toEqual([{ ...GOOD, title: '朝の二度寝' }]);
    expect(saved(storage).avoids).toEqual([{ ...GOOD, title: '朝の二度寝' }]);
  });

  it('#1 空白だけの名前なら何もしない（保存もしない）', () => {
    const storage = oldData({ avoids: [GOOD] });
    const store = makeStore(storage);
    const callsBefore = storage.calls.length;

    store.dispatch({ type: 'editAvoid', avoidId: 'v1', title: '  　 ' });

    expect(store.getState().avoids).toEqual([GOOD]);
    expect(storage.calls.length).toBe(callsBefore);
  });
});

describe('#1 store：deleteAvoid', () => {
  it('#1 削除すると保存され、undo で戻る（順番も、保存も）', () => {
    const storage = oldData({ avoids: [GOOD, GOOD_GRADUATED] });
    const store = makeStore(storage);

    store.dispatch({ type: 'deleteAvoid', avoidId: 'v1' });

    expect(store.getState().avoids).toEqual([GOOD_GRADUATED]);
    expect(saved(storage).avoids).toEqual([GOOD_GRADUATED]);
    expect(store.canUndo()).toBe(true);

    store.undo();

    expect(store.getState().avoids).toEqual([GOOD, GOOD_GRADUATED]);
    expect(saved(storage).avoids).toEqual([GOOD, GOOD_GRADUATED]);
  });
});

describe('#1 store：無い id のときはどれも何もしない（保存もしない・元に戻す先も変えない）', () => {
  const actions = [
    { type: 'toggleAvoidDay', avoidId: 'zzz' },
    { type: 'graduateAvoid', avoidId: 'zzz' },
    { type: 'restoreAvoid', avoidId: 'zzz' },
    { type: 'editAvoid', avoidId: 'zzz', title: '新しい名前' },
    { type: 'deleteAvoid', avoidId: 'zzz' },
  ] as const;

  it.each(actions)('#1 $type：状態・保存は変わらず、元に戻す先（直前の項目の削除）は残る', (action) => {
    const storage = oldData({ avoids: [GOOD, GOOD_GRADUATED] });
    const store = makeStore(storage);
    store.dispatch({ type: 'delete', itemId: 'a' });
    const before = structuredClone(store.getState());
    const callsBefore = storage.calls.length;

    store.dispatch(action);

    expect(store.getState()).toEqual(before);
    expect(storage.calls.length).toBe(callsBefore);
    expect(store.canUndo()).toBe(true);
    store.undo();
    expect(store.getState().items).toEqual([ITEM]); // 元に戻す先は直前の項目の削除のまま
  });

  it.each(actions)('#1 $type：元に戻す先が無いときは、無いまま', (action) => {
    const store = makeStore(oldData({ avoids: [GOOD, GOOD_GRADUATED] }));

    store.dispatch(action);

    expect(store.canUndo()).toBe(false);
  });
});

describe('#5 やらないことは、今週やった数・積み上げ時間・振り返り（logs）に入らない', () => {
  it('#5 登録・印・卒業・戻す・名前の変更をしても logs は増えず、今週やった数・積み上げ時間・日ごとのまとめは変わらない', () => {
    const storage = oldData({}, { dayStartHour: 4, weekStart: 1 });
    const store = makeStore(storage);
    const s0 = store.getState();
    // 前提：今週の記録が1件（5分）
    expect(countThisWeek(s0.logs, NOW, 4, 1)).toBe(1);
    expect(totalMinutes(s0.logs)).toBe(5);
    const groupsBefore = groupByDay(s0.logs, NOW, 4);

    store.dispatch({ type: 'addAvoid', title: '二度寝' });
    store.dispatch({ type: 'addAvoid', title: '間食' });
    store.dispatch({ type: 'toggleAvoidDay', avoidId: 'id-1' });
    store.dispatch({ type: 'toggleAvoidDay', avoidId: 'id-2' });
    store.dispatch({ type: 'graduateAvoid', avoidId: 'id-2' });
    store.dispatch({ type: 'restoreAvoid', avoidId: 'id-2' });
    store.dispatch({ type: 'editAvoid', avoidId: 'id-1', title: '朝の二度寝' });

    const s = store.getState();
    expect(s.avoids.map((a) => a.days)).toEqual([['2026-11-30'], ['2026-11-30']]); // 前提：印は付いている
    expect(s.logs).toEqual([LOG]);
    expect(saved(storage).logs).toEqual([LOG]);
    expect(s.items).toEqual([ITEM]);
    expect(countThisWeek(s.logs, NOW, 4, 1)).toBe(1);
    expect(totalMinutes(s.logs)).toBe(5);
    expect(groupByDay(s.logs, NOW, 4)).toEqual(groupsBefore);
  });

  it('#5 やらないことを削除しても logs は変わらない', () => {
    const storage = oldData({ avoids: [GOOD] });
    const store = makeStore(storage);

    store.dispatch({ type: 'deleteAvoid', avoidId: 'v1' });

    expect(store.getState().logs).toEqual([LOG]);
    expect(saved(storage).logs).toEqual([LOG]);
  });
});
