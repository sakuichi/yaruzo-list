import { describe, it, expect } from 'vitest';
import { STORAGE_KEY, createStore, initialState, loadState } from '../src/state/store';
import { FakeStorage } from './helpers/fakeStorage';

// 設計案 14：段階5 ログボの保存データ（要件 V-1・H-5・データ互換）。
// 承認済みテスト項目 #5（保存・古いデータ・元に戻す）と、#1 の「1日の始まりの前後」（store の recordVisit で確かめる）。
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
};
const log = (id: string, doneAt: Date) => ({
  id,
  itemId: 'a',
  titleSnapshot: '本を読む',
  size: 'short',
  doneAt: doneAt.toISOString(),
  kind: 'repeat',
});
/**
 * 完了の記録（順番はばらばら）。1日の始まりが6時なら、開いた日は 11-28・11-29・11-30。
 * l2 は 11-30 の 05:00 なので、6時区切りでは 11-29 になる（4時区切りなら 11-30）。
 */
const LOGS = [
  log('l3', new Date(2026, 10, 30, 9, 0)),
  log('l1', new Date(2026, 10, 28, 12, 0)),
  log('l2', new Date(2026, 10, 30, 5, 0)),
  log('l4', new Date(2026, 10, 28, 20, 0)),
];
const DAYS_FROM_LOGS = ['2026-11-28', '2026-11-29', '2026-11-30'];
const THEME = { id: 'w1', area: 'work', text: '定時で帰る' };
const AVOID = { id: 'v1', title: '二度寝', createdAt: '2026-11-01T01:00:00.000Z', days: ['2026-11-29'] };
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

/** 段階4-2までの形の保存データ（visit が無い）に、extra を足したもの */
function oldData(
  extra: Record<string, unknown> = {},
  opts: { logs?: unknown[]; items?: unknown[]; prefs?: Record<string, unknown> } = {},
): FakeStorage {
  return new FakeStorage({
    [STORAGE_KEY]: JSON.stringify({
      version: 1,
      items: opts.items ?? [ITEM],
      logs: opts.logs ?? LOGS,
      themes: [THEME],
      avoids: [AVOID],
      prefs: { ...OLD_PREFS, ...(opts.prefs ?? {}) },
      ...extra,
    }),
  });
}

/** ほかのデータ（items・logs・themes・avoids・prefs）がそのまま読めていること */
function expectOtherDataKept(state: ReturnType<typeof loadState>) {
  expect(state.items).toEqual([ITEM]);
  expect(state.logs).toEqual(LOGS);
  expect(state.themes).toEqual([THEME]);
  expect(state.avoids).toEqual([AVOID]);
  expect(state.prefs).toMatchObject(OLD_PREFS);
}

describe('#5 initialState：開いた日は空', () => {
  it('#5 visit は { days: [] }', () => {
    expect(initialState().visit).toEqual({ days: [] });
  });

  it('#5 保存データが無いときの loadState・createStore も visit は { days: [] }', () => {
    const storage = new FakeStorage();
    expect(loadState(storage, NOW).visit).toEqual({ days: [] });
    expect(makeStore(storage).getState().visit).toEqual({ days: [] });
  });
});

describe('#5 store：recordVisit（今日＝opts.now と prefs.dayStartHour で区切った日）', () => {
  it('#5 今日が開いた日に入って保存され、読み直しても残る', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);

    store.dispatch({ type: 'recordVisit' });

    expect(store.getState().visit).toEqual({ days: ['2026-11-30'] });
    expect(saved(storage).visit).toEqual({ days: ['2026-11-30'] });
    expect(loadState(storage, NOW).visit).toEqual({ days: ['2026-11-30'] });
    expect(makeStore(storage).getState().visit).toEqual({ days: ['2026-11-30'] });
  });

  it('#5 前に開いた日の後ろに足す（昇順）', () => {
    const storage = oldData({ visit: { days: ['2026-11-27', '2026-11-29'] } });
    const store = makeStore(storage);

    store.dispatch({ type: 'recordVisit' });

    expect(store.getState().visit.days).toEqual(['2026-11-27', '2026-11-29', '2026-11-30']);
    expect(saved(storage).visit.days).toEqual(['2026-11-27', '2026-11-29', '2026-11-30']);
  });

  it('#5 同じ日に2回目は何もしない（保存もしない）', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);
    store.dispatch({ type: 'recordVisit' });
    const callsBefore = storage.calls.length;

    store.dispatch({ type: 'recordVisit' });

    expect(store.getState().visit.days).toEqual(['2026-11-30']);
    expect(storage.calls.length).toBe(callsBefore);
  });

  it('#5 読み直したあとでも、同じ日なら足さない（保存もしない）', () => {
    const storage = new FakeStorage();
    makeStore(storage).dispatch({ type: 'recordVisit' });
    const callsBefore = storage.calls.length;

    const store = makeStore(storage, { now: new Date(2026, 10, 30, 23, 0) });
    store.dispatch({ type: 'recordVisit' });

    expect(store.getState().visit.days).toEqual(['2026-11-30']);
    expect(storage.calls.length).toBe(callsBefore);
  });

  it('#1 区切り4時：火曜 12-01 の 03:59 は月曜 11-30 扱い（記録済みなら何もしない）。04:00 で 12-01 が入る', () => {
    const storage = oldData({ visit: { days: ['2026-11-30'] } }, { prefs: { dayStartHour: 4 } });
    const clock = { now: new Date(2026, 11, 1, 3, 59) };
    const store = makeStore(storage, clock);
    const callsBefore = storage.calls.length;

    store.dispatch({ type: 'recordVisit' });
    expect(store.getState().visit.days).toEqual(['2026-11-30']);
    expect(storage.calls.length).toBe(callsBefore);

    clock.now = new Date(2026, 11, 1, 4, 0);
    store.dispatch({ type: 'recordVisit' });
    expect(store.getState().visit.days).toEqual(['2026-11-30', '2026-12-01']);
    expect(saved(storage).visit.days).toEqual(['2026-11-30', '2026-12-01']);
  });

  it('#1 区切り4時：開いた日が無いとき、火曜 12-01 の 03:59 に開くと 11-30 が入る', () => {
    const storage = oldData({ visit: { days: [] } }, { prefs: { dayStartHour: 4 } });
    const store = makeStore(storage, { now: new Date(2026, 11, 1, 3, 59) });

    store.dispatch({ type: 'recordVisit' });

    expect(store.getState().visit.days).toEqual(['2026-11-30']);
  });

  it('#1 prefs.dayStartHour に従う：区切り6時なら火曜 12-01 の 05:59 は 11-30 扱い', () => {
    const storage = oldData({ visit: { days: ['2026-11-29'] } }, { prefs: { dayStartHour: 6 } });
    const store = makeStore(storage, { now: new Date(2026, 11, 1, 5, 59) });

    store.dispatch({ type: 'recordVisit' });

    expect(store.getState().visit.days).toEqual(['2026-11-29', '2026-11-30']);
  });
});

describe('#5 元に戻すとの関係：開いた日は戻さない', () => {
  it('#5 complete の直後に recordVisit しても、undo で完了を戻せる', () => {
    const storage = oldData({ visit: { days: ['2026-11-29'] } }, { logs: [] });
    const store = makeStore(storage);
    store.dispatch({ type: 'complete', itemId: 'a', kind: 'once' });
    expect(store.getState().logs).toHaveLength(1); // 前提

    store.dispatch({ type: 'recordVisit' });

    expect(store.getState().visit.days).toEqual(['2026-11-29', '2026-11-30']);
    expect(store.canUndo()).toBe(true);
    store.undo();
    expect(store.getState().logs).toEqual([]);
    expect(store.getState().items).toEqual([ITEM]);
  });

  it('#5 complete →（日付が変わって）recordVisit → undo のあと、今日（12-01）が visit.days に残る（保存も）', () => {
    const storage = oldData({ visit: { days: ['2026-11-30'] } }, { logs: [], prefs: { dayStartHour: 4 } });
    const clock = { now: new Date(2026, 10, 30, 23, 0) };
    const store = makeStore(storage, clock);
    store.dispatch({ type: 'complete', itemId: 'a', kind: 'once' });

    clock.now = new Date(2026, 11, 1, 10, 0);
    store.dispatch({ type: 'recordVisit' });
    store.undo();

    expect(store.getState().logs).toEqual([]);
    expect(store.getState().items).toEqual([ITEM]);
    expect(store.getState().visit.days).toEqual(['2026-11-30', '2026-12-01']);
    expect(saved(storage).logs).toEqual([]);
    expect(saved(storage).visit.days).toEqual(['2026-11-30', '2026-12-01']);
  });
});

describe('#5 古いデータ（visit が無い）は、完了の記録の日から作る', () => {
  it('#5 loadState・createStore とも、記録の日（prefs.dayStartHour=6 で区切る）を昇順・重複なしで入れる。ほかのデータはそのまま', () => {
    const storage = oldData();
    for (const state of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(state.visit).toEqual({ days: DAYS_FROM_LOGS });
      expectOtherDataKept(state);
    }
  });

  it('#5 区切り4時なら 11-30 05:00 の記録は 11-30 になる', () => {
    const storage = oldData({}, { prefs: { dayStartHour: 4 } });
    expect(loadState(storage, NOW).visit).toEqual({ days: ['2026-11-28', '2026-11-30'] });
  });

  it('#5 記録も無ければ []', () => {
    const storage = oldData({}, { logs: [] });
    expect(loadState(storage, NOW).visit).toEqual({ days: [] });
  });
});

describe('#5 visit が変な値', () => {
  it.each([
    ['null', null],
    ['文字列', '2026-11-30'],
    ['数', 3],
    ['true', true],
    ['配列', ['2026-11-30']],
  ])('#5 visit がオブジェクトでない（%s）→ 完了の記録の日から作る。ほかのデータはそのまま', (_label, visit) => {
    const storage = oldData({ visit });
    for (const state of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(state.visit).toEqual({ days: DAYS_FROM_LOGS });
      expectOtherDataKept(state);
    }
  });

  it.each([
    ['無い', {}],
    ['文字列', { days: '2026-11-30' }],
    ['null', { days: null }],
    ['オブジェクト', { days: { '2026-11-30': true } }],
    ['数', { days: 3 }],
  ])('#5 days が配列でない（%s）→ 完了の記録の日から作る。ほかのデータはそのまま', (_label, visit) => {
    const storage = oldData({ visit });
    for (const state of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(state.visit).toEqual({ days: DAYS_FROM_LOGS });
      expectOtherDataKept(state);
    }
  });

  it('#5 days の中の YYYY-MM-DD の形でないものは捨て、昇順・重複なしにする。ほかのデータはそのまま', () => {
    const storage = oldData({
      visit: {
        days: [
          '2026-11-30',
          '2026/11/29',
          20261129,
          '',
          '2026-11-29T10:00:00',
          null,
          'today',
          true,
          { d: '2026-11-29' },
          '2026-11-20',
          '2026-11-30',
        ],
      },
    });
    for (const state of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(state.visit).toEqual({ days: ['2026-11-20', '2026-11-30'] });
      expectOtherDataKept(state);
    }
  });
});

describe('#5 resetAll', () => {
  it('#5 resetAll のあとは initialState() と等しい（visit も空）', () => {
    const storage = oldData({ visit: { days: ['2026-11-29', '2026-11-30'] } });
    const store = makeStore(storage);

    store.resetAll();

    expect(store.getState()).toEqual(initialState());
    expect(store.getState().visit).toEqual({ days: [] });
  });
});
