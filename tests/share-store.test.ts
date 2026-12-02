import { describe, it, expect } from 'vitest';
import { STORAGE_KEY, createStore, initialState, loadState } from '../src/state/store';
import { editItem } from '../src/domain/items';
import { setAvoidShare } from '../src/domain/avoids';
import type { Avoid, Item } from '../src/domain/types';
import { FakeStorage } from './helpers/fakeStorage';

// 設計 19：段階7 今日やったことのシェアの保存データ（Item.noShare・Avoid.share・Prefs.shareWorkOn。データ互換）。
// 承認済みテスト項目 #5（古いデータ・変な値は初期値で読み、ほかのデータはそのまま）。
// あわせて、編集画面の「シェアに出す」（editItem の patch.share）・やらないことの setAvoidShare・setPrefs・resetAll を確かめる。

const NOW = new Date(2026, 11, 1, 12, 0, 0);

function makeStore(storage: Storage) {
  let n = 0;
  return createStore(storage, { now: () => NOW, newId: () => `id-${++n}` });
}

type SavedJson = {
  items: Record<string, unknown>[];
  avoids: Record<string, unknown>[];
  prefs: Record<string, unknown>;
};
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
  { id: 'l1', itemId: 'a', titleSnapshot: '本を読む', size: 'short', doneAt: '2026-11-30T01:00:00.000Z', kind: 'repeat' },
  { id: 'l2', itemId: 'b', titleSnapshot: '資料を作る', size: 'long', minutes: 45, doneAt: '2026-11-30T03:00:00.000Z', kind: 'once' },
];
const THEMES = [{ id: 'w1', area: 'work', text: '定時で帰る' }];
const THEME_LOG = [{ area: 'work', text: '定時で帰る', from: '2026-11-20' }];
const AVOID_1 = { id: 'v1', title: '二度寝', createdAt: '2026-11-01T01:00:00.000Z', days: ['2026-11-29', '2026-12-01'] };
const AVOID_2 = { id: 'v2', title: '間食', createdAt: '2026-11-02T01:00:00.000Z', graduatedAt: '2026-11-28T12:00:00.000Z', days: ['2026-11-27'] };
const VISIT = { days: ['2026-11-29', '2026-11-30'] };
/** この機能より前の形の設定（shareWorkOn が無い） */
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
};

/** この機能より前の形の保存データ。items・avoids・prefs を差し替えられる。prefs: null なら prefs そのものを持たない */
function oldData(over: { items?: unknown[]; avoids?: unknown[]; prefs?: Record<string, unknown> | null } = {}): FakeStorage {
  const data: Record<string, unknown> = {
    version: 1,
    items: over.items ?? [ITEM_A, ITEM_B],
    logs: LOGS,
    themes: THEMES,
    themeLog: THEME_LOG,
    avoids: over.avoids ?? [AVOID_1, AVOID_2],
    visit: VISIT,
  };
  if (over.prefs !== null) data.prefs = { ...OLD_PREFS, ...over.prefs };
  return new FakeStorage({ [STORAGE_KEY]: JSON.stringify(data) });
}

/** items・avoids・prefs.shareWorkOn 以外のデータがそのまま読めていること */
function expectOtherDataKept(state: ReturnType<typeof loadState>) {
  expect(state.logs).toEqual(LOGS);
  expect(state.themes).toEqual(THEMES);
  expect(state.themeLog).toEqual(THEME_LOG);
  expect(state.visit).toEqual(VISIT);
}

// ---- #5 古いデータ・変な値の読み込み ----

describe('#5 初期値', () => {
  it('#5 initialState() の prefs は shareWorkOn: false', () => {
    expect(initialState().prefs.shareWorkOn).toBe(false);
  });

  it('#5 保存データが無いときの loadState・createStore も shareWorkOn: false', () => {
    const storage = new FakeStorage();
    expect(loadState(storage, NOW).prefs.shareWorkOn).toBe(false);
    expect(makeStore(storage).getState().prefs.shareWorkOn).toBe(false);
  });
});

describe('#5 noShare・share・shareWorkOn の無い古いデータ', () => {
  it('#5 shareWorkOn は false で読み、項目・やらないことは noShare・share を持たないまま。ほかのデータはそのまま。退避キーは作らない', () => {
    const storage = oldData();

    for (const s of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(s.prefs).toEqual({ ...OLD_PREFS, shareWorkOn: false, shareMode: 'text', favoriteTags: [], origin: 'tokyo' });
      expect(s.items).toEqual([ITEM_A, ITEM_B]);
      for (const i of s.items) expect(i).not.toHaveProperty('noShare');
      expect(s.avoids).toEqual([AVOID_1, AVOID_2]);
      for (const a of s.avoids) expect(a).not.toHaveProperty('share');
      expectOtherDataKept(s);
    }
    expect(storage.keys()).toEqual([STORAGE_KEY]);
  });

  it('#5 prefs そのものが無い古いデータでも shareWorkOn は false。ほかのデータはそのまま', () => {
    const s = loadState(oldData({ prefs: null }), NOW);
    expect(s.prefs.shareWorkOn).toBe(false);
    expect(s.items).toEqual([ITEM_A, ITEM_B]);
    expect(s.avoids).toEqual([AVOID_1, AVOID_2]);
    expectOtherDataKept(s);
  });
});

describe('#5 正しい値はそのまま読む', () => {
  it('#5 Item.noShare: true と Avoid.share: true は残る（ほかの項目・やらないことには付かない）', () => {
    const items = [{ ...ITEM_A, noShare: true }, ITEM_B];
    const avoids = [AVOID_1, { ...AVOID_2, share: true }];

    const s = loadState(oldData({ items, avoids }), NOW);

    expect(s.items).toEqual(items);
    expect(s.items[0].noShare).toBe(true);
    expect(s.items[1]).not.toHaveProperty('noShare');
    expect(s.avoids).toEqual(avoids);
    expect(s.avoids[1].share).toBe(true);
    expect(s.avoids[0]).not.toHaveProperty('share');
    expectOtherDataKept(s);
  });

  it.each([true, false])('#5 shareWorkOn が boolean（%s）ならそのまま', (v) => {
    const s = loadState(oldData({ prefs: { shareWorkOn: v } }), NOW);
    expect(s.prefs).toEqual({ ...OLD_PREFS, shareWorkOn: v, shareMode: 'text', favoriteTags: [], origin: 'tokyo' });
    expectOtherDataKept(s);
  });
});

describe('#5 変な値は、その欄だけ初期値にして読む（項目・やらないことは失わない）', () => {
  const BAD: [string, unknown][] = [
    ['false', false],
    ['文字列 "true"', 'true'],
    ['数 1', 1],
    ['null', null],
    ['オブジェクト', {}],
    ['配列', [true]],
  ];

  it.each(BAD)('#5 Item.noShare が %s → noShare だけ捨てる。項目自体・ほかの項目・ほかのデータは残り、退避キーも作らない', (_label, v) => {
    const storage = oldData({ items: [{ ...ITEM_A, noShare: v }, ITEM_B] });

    const s = loadState(storage, NOW);

    expect(s.items).toEqual([ITEM_A, ITEM_B]);
    expect(s.items[0]).not.toHaveProperty('noShare');
    expect(s).toEqual(loadState(oldData(), NOW));
    expect(storage.keys()).toEqual([STORAGE_KEY]);
  });

  it.each(BAD)('#5 Avoid.share が %s → share だけ捨てる。やらないこと自体・ほかのデータは残る', (_label, v) => {
    const storage = oldData({ avoids: [AVOID_1, { ...AVOID_2, share: v }] });

    const s = loadState(storage, NOW);

    expect(s.avoids).toEqual([AVOID_1, AVOID_2]);
    expect(s.avoids[1]).not.toHaveProperty('share');
    expect(s).toEqual(loadState(oldData(), NOW));
    expect(storage.keys()).toEqual([STORAGE_KEY]);
  });

  it.each([
    ['文字列 "true"', 'true'],
    ['数 1', 1],
    ['数 0', 0],
    ['null', null],
    ['オブジェクト', {}],
    ['配列', []],
  ])('#5 shareWorkOn が %s → false。ほかの設定・データはそのまま', (_label, v) => {
    const storage = oldData({ prefs: { shareWorkOn: v } });

    for (const s of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(s.prefs).toEqual({ ...OLD_PREFS, shareWorkOn: false, shareMode: 'text', favoriteTags: [], origin: 'tokyo' });
      expect(s.items).toEqual([ITEM_A, ITEM_B]);
      expect(s.avoids).toEqual([AVOID_1, AVOID_2]);
      expectOtherDataKept(s);
    }
  });
});

// ---- 項目の「シェアに出す」（editItem の patch.share） ----

function makeItem(over: Partial<Item> = {}): Item {
  return { ...(ITEM_A as Item), ...over };
}

describe('editItem：patch.share', () => {
  it('share: false → noShare: true が付く。ほかの欄・ほかの項目は変わらず、元の配列も変えない', () => {
    const before = [makeItem(), makeItem({ id: 'c', title: '散歩する' })];

    const after = editItem(before, 'a', { share: false });

    expect(after).toEqual([makeItem({ noShare: true }), makeItem({ id: 'c', title: '散歩する' })]);
    expect(before[0]).not.toHaveProperty('noShare');
  });

  it('share: true → noShare のプロパティごと消える', () => {
    const after = editItem([makeItem({ noShare: true })], 'a', { share: true });
    expect(after).toEqual([makeItem()]);
    expect(after[0]).not.toHaveProperty('noShare');
  });

  it('share: true で、もともと noShare が無ければ何も付かない。share: false を2回でも noShare: true のまま', () => {
    expect(editItem([makeItem()], 'a', { share: true })).toEqual([makeItem()]);
    expect(editItem([makeItem({ noShare: true })], 'a', { share: false })).toEqual([makeItem({ noShare: true })]);
  });

  it('share が undefined（ほかの欄だけの編集）なら noShare は変わらない', () => {
    expect(editItem([makeItem({ noShare: true })], 'a', { title: '文庫を読む', share: undefined })).toEqual([makeItem({ noShare: true, title: '文庫を読む' })]);
    expect(editItem([makeItem({ noShare: true })], 'a', { memo: '別のメモ' })).toEqual([makeItem({ noShare: true, memo: '別のメモ' })]);
    const plain = editItem([makeItem()], 'a', { title: '文庫を読む' });
    expect(plain[0]).not.toHaveProperty('noShare');
  });
});

describe('store：edit の share が保存され、読み直しても残る', () => {
  it('share: false で noShare: true が保存され、読み直しても残る。share: true で保存データからも消える', () => {
    const storage = oldData();
    const store = makeStore(storage);

    store.dispatch({ type: 'edit', itemId: 'a', patch: { share: false } });

    expect(store.getState().items[0]).toEqual({ ...ITEM_A, noShare: true });
    expect(saved(storage).items[0].noShare).toBe(true);
    expect(saved(storage).items[1]).not.toHaveProperty('noShare');
    expect(loadState(storage, NOW).items[0].noShare).toBe(true);
    expect(makeStore(storage).getState().items[0].noShare).toBe(true);

    // ほかの欄だけ編集しても残る
    store.dispatch({ type: 'edit', itemId: 'a', patch: { title: '文庫を読む' } });
    expect(saved(storage).items[0].noShare).toBe(true);

    store.dispatch({ type: 'edit', itemId: 'a', patch: { share: true } });

    expect(store.getState().items[0]).not.toHaveProperty('noShare');
    expect(saved(storage).items[0]).not.toHaveProperty('noShare');
    expect(loadState(storage, NOW).items[0]).toEqual({ ...ITEM_A, title: '文庫を読む' });
  });
});

// ---- やらないことの「シェアに出す」（setAvoidShare） ----

describe('setAvoidShare（純粋関数）', () => {
  const avoids = (): Avoid[] => [{ ...AVOID_1 }, { ...AVOID_2 }];

  it('true → share: true が付く。ほかのやらないことは変わらず、元の配列も変えない', () => {
    const before = avoids();

    const after = setAvoidShare(before, 'v1', true);

    expect(after).toEqual([{ ...AVOID_1, share: true }, AVOID_2]);
    expect(before).toEqual([AVOID_1, AVOID_2]);
    expect(before[0]).not.toHaveProperty('share');
  });

  it('false → share のプロパティごと消える（卒業の日時・やらなかった日は残る）', () => {
    const after = setAvoidShare([AVOID_1, { ...AVOID_2, share: true }], 'v2', false);
    expect(after).toEqual([AVOID_1, AVOID_2]);
    expect(after[1]).not.toHaveProperty('share');
  });

  it('無い id なら中身は変わらない', () => {
    expect(setAvoidShare(avoids(), 'nope', true)).toEqual([AVOID_1, AVOID_2]);
  });
});

describe('store：setAvoidShare', () => {
  it('true で share: true が保存され、読み直しても残る。false で保存データからも消える', () => {
    const storage = oldData();
    const store = makeStore(storage);

    store.dispatch({ type: 'setAvoidShare', avoidId: 'v1', share: true });

    expect(store.getState().avoids).toEqual([{ ...AVOID_1, share: true }, AVOID_2]);
    expect(saved(storage).avoids[0].share).toBe(true);
    expect(saved(storage).avoids[1]).not.toHaveProperty('share');
    expect(loadState(storage, NOW).avoids).toEqual([{ ...AVOID_1, share: true }, AVOID_2]);

    store.dispatch({ type: 'setAvoidShare', avoidId: 'v1', share: false });

    expect(store.getState().avoids).toEqual([AVOID_1, AVOID_2]);
    expect(saved(storage).avoids[0]).not.toHaveProperty('share');
    expect(loadState(storage, NOW).avoids).toEqual([AVOID_1, AVOID_2]);
  });

  it('無い id なら何もしない（状態も保存データも変わらない）', () => {
    const storage = oldData();
    const store = makeStore(storage);
    const before = store.getState();
    const raw = storage.getItem(STORAGE_KEY);
    const calls = storage.calls.length;

    store.dispatch({ type: 'setAvoidShare', avoidId: 'nope', share: true });

    expect(store.getState()).toEqual(before);
    expect(storage.getItem(STORAGE_KEY)).toBe(raw);
    expect(storage.calls.length).toBe(calls);
  });
});

// ---- shareWorkOn は setPrefs で変える ----

describe('setPrefs で shareWorkOn を変える', () => {
  it('true にすると保存され、読み直しても true。false に戻すと false。ほかの設定はそのまま', () => {
    const storage = oldData();
    const store = makeStore(storage);

    store.dispatch({ type: 'setPrefs', patch: { shareWorkOn: true } });

    expect(saved(storage).prefs.shareWorkOn).toBe(true);
    expect(loadState(storage, NOW).prefs).toEqual({ ...OLD_PREFS, shareWorkOn: true, shareMode: 'text', favoriteTags: [], origin: 'tokyo' });

    store.dispatch({ type: 'setPrefs', patch: { shareWorkOn: false } });

    expect(saved(storage).prefs.shareWorkOn).toBe(false);
    expect(loadState(storage, NOW).prefs).toEqual({ ...OLD_PREFS, shareWorkOn: false, shareMode: 'text', favoriteTags: [], origin: 'tokyo' });
  });
});

// ---- resetAll ----

describe('resetAll', () => {
  it('resetAll のあとは initialState() と等しい（shareWorkOn は false、noShare・share の付いた項目・やらないことも消える）', () => {
    const storage = oldData({ items: [{ ...ITEM_A, noShare: true }], avoids: [{ ...AVOID_1, share: true }], prefs: { shareWorkOn: true } });
    const store = makeStore(storage);
    expect(store.getState().prefs.shareWorkOn).toBe(true); // 前提

    store.resetAll();

    expect(store.getState()).toEqual(initialState());
    expect(store.getState().prefs.shareWorkOn).toBe(false);
    expect(storage.keys()).toEqual([]);
  });
});
