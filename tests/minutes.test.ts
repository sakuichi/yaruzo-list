import { describe, it, expect } from 'vitest';
import { addItem } from '../src/domain/items';
import { addLog } from '../src/domain/logs';
import { STORAGE_KEY, createStore, loadState } from '../src/state/store';
import type { Item } from '../src/domain/types';
import { FakeStorage } from './helpers/fakeStorage';

// 設計案 10：時間ありの所要時間（要件 E-14・H-4）と、1日・週の始まりの設定（要件 N-9）の保存データ。
// 承認済みテスト項目 #3（古いデータ・変な値の読み込み）・#4（所要時間を選んで登録）・#5（完了の記録に分数を写す）。

const NOW = new Date(2026, 10, 30, 12, 0, 0);
const LATER = new Date(2026, 10, 30, 18, 0, 0);

function makeStore(storage: Storage, now: () => Date = () => NOW) {
  let n = 0;
  return createStore(storage, { now, newId: () => `id-${++n}` });
}

/** 保存されている JSON をそのまま取り出す */
function saved(storage: FakeStorage): { items: Record<string, unknown>[]; logs: Record<string, unknown>[]; prefs: Record<string, unknown> } {
  return JSON.parse(storage.getItem(STORAGE_KEY) as string);
}

const longItem = (extra: Partial<Item> = {}): Item => ({
  id: 'item-1',
  title: '部屋の片付け',
  tags: [],
  area: 'private',
  size: 'long',
  active: true,
  createdAt: new Date(2026, 10, 1, 9, 0, 0).toISOString(),
  when: 'any',
  ...extra,
});

describe('#4 addItem：所要時間を付けて登録', () => {
  it('#4 時間ありで minutes を渡すと、その分数を持つ', () => {
    const items = addItem([], { title: '部屋の片付け', area: 'private', size: 'long', minutes: 30 }, NOW, 'a');
    expect(items).toHaveLength(1);
    expect(items[0].minutes).toBe(30);
    expect(items[0].size).toBe('long');
    expect(items[0].title).toBe('部屋の片付け');
  });

  it('#4 時間ありで minutes を渡さないと、minutes を持たない（＝60分扱い）', () => {
    const items = addItem([], { title: '部屋の片付け', area: 'private', size: 'long' }, NOW, 'a');
    expect(items[0].minutes).toBeUndefined();
  });

  it('#4 5分の項目は minutes を渡されても持たない', () => {
    const items = addItem([], { title: '本を読む', area: 'private', size: 'short', minutes: 30 }, NOW, 'a');
    expect(items).toHaveLength(1);
    expect(items[0].size).toBe('short');
    expect(items[0].minutes).toBeUndefined();
  });
});

describe('#4 store：所要時間を選んで登録すると保存される', () => {
  it('#4 時間ありを 45分で登録すると minutes=45 で保存され、読み直しても 45', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);

    store.dispatch({ type: 'add', title: '資料を作る', area: 'work', size: 'long', minutes: 45 });

    expect(store.getState().items[0].minutes).toBe(45);
    expect(saved(storage).items[0].minutes).toBe(45);
    expect(loadState(storage, NOW).items[0].minutes).toBe(45);
    expect(makeStore(storage).getState().items[0].minutes).toBe(45);
  });

  it('#4 5分の項目は minutes を渡しても保存データに minutes が無い', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);

    store.dispatch({ type: 'add', title: '本を読む', area: 'private', size: 'short', minutes: 30 });

    expect(store.getState().items[0].minutes).toBeUndefined();
    expect(saved(storage).items[0]).not.toHaveProperty('minutes');
    expect(saved(storage).items[0].title).toBe('本を読む');
  });
});

describe('#5 addLog：完了した時点の分数を記録に写す', () => {
  it('#5 minutes を持つ時間ありの項目を完了すると、記録に同じ minutes が入る', () => {
    const logs = addLog([], longItem({ minutes: 30 }), 'repeat', NOW, 'log-1');
    expect(logs).toEqual([
      {
        id: 'log-1',
        itemId: 'item-1',
        titleSnapshot: '部屋の片付け',
        size: 'long',
        doneAt: NOW.toISOString(),
        kind: 'repeat',
        minutes: 30,
      },
    ]);
  });

  it('#5 minutes を持たない時間ありの項目の記録には minutes を付けない', () => {
    const logs = addLog([], longItem(), 'once', NOW, 'log-1');
    expect(logs).toHaveLength(1);
    expect(logs[0].minutes).toBeUndefined();
    expect(logs[0].size).toBe('long');
  });

  it('#5 5分の項目の記録には minutes を付けない', () => {
    const logs = addLog([], longItem({ size: 'short' }), 'once', NOW, 'log-1');
    expect(logs[0].minutes).toBeUndefined();
    expect(logs[0].size).toBe('short');
  });
});

describe('#5 store：完了の記録の分数は、あとで項目を変えても変わらない', () => {
  it('#5 30分で完了 → 項目を90分に変える → 前の記録は30分のまま、次の完了は90分', () => {
    const storage = new FakeStorage();
    let now = NOW;
    const store = makeStore(storage, () => now);
    store.dispatch({ type: 'add', title: '散歩', area: 'private', size: 'long', minutes: 30 });
    const id = store.getState().items[0].id;

    store.dispatch({ type: 'complete', itemId: id, kind: 'repeat' });
    expect(store.getState().logs).toHaveLength(1);
    expect(store.getState().logs[0].minutes).toBe(30);

    store.dispatch({ type: 'edit', itemId: id, patch: { minutes: 90 } });
    expect(store.getState().items[0].minutes).toBe(90);
    expect(store.getState().logs[0].minutes).toBe(30);
    expect(saved(storage).logs[0].minutes).toBe(30);

    now = LATER;
    store.dispatch({ type: 'complete', itemId: id, kind: 'repeat' });
    const logs = store.getState().logs;
    expect(logs.map((l) => l.minutes)).toEqual([30, 90]);
    expect(saved(storage).logs.map((l) => l.minutes)).toEqual([30, 90]);
  });

  it('#5 5分の項目を完了した記録には minutes が無い', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);
    store.dispatch({ type: 'add', title: '本を読む', area: 'private', size: 'short' });
    const id = store.getState().items[0].id;

    store.dispatch({ type: 'complete', itemId: id, kind: 'once' });

    expect(store.getState().logs).toHaveLength(1);
    expect(store.getState().logs[0].minutes).toBeUndefined();
    expect(saved(storage).logs[0]).not.toHaveProperty('minutes');
  });
});

// ---- #3 古いデータ・変な値の読み込み ----

const OLD_PREFS = {
  area: 'work',
  sizeFilter: 'long',
  sort: 'created',
  lastArea: 'work',
  lastSize: 'long',
  dockOpen: false,
  palette: 'forest',
  installGuideDone: true,
  collapsed: { short: true, long: false },
};

const OLD_ITEMS = [
  { id: 'a', title: '本を読む', tags: ['読書'], area: 'private', size: 'short', active: true, createdAt: '2026-11-01T03:00:00.000Z', when: 'any' },
  { id: 'b', title: '部屋の片付け', tags: [], area: 'private', size: 'long', active: true, createdAt: '2026-11-02T03:00:00.000Z', when: 'any', lastDoneAt: '2026-11-20T03:00:00.000Z', lastCompleteKind: 'repeat' },
];

const OLD_LOGS = [
  { id: 'l1', itemId: 'a', titleSnapshot: '本を読む', size: 'short', doneAt: '2026-11-10T03:00:00.000Z', kind: 'once' },
  { id: 'l2', itemId: 'b', titleSnapshot: '部屋の片付け', size: 'long', doneAt: '2026-11-20T03:00:00.000Z', kind: 'repeat' },
];

function storageWith(data: { items?: unknown[]; logs?: unknown[]; prefs?: unknown }): FakeStorage {
  return new FakeStorage({
    [STORAGE_KEY]: JSON.stringify({ version: 1, items: data.items ?? OLD_ITEMS, logs: data.logs ?? OLD_LOGS, prefs: data.prefs ?? OLD_PREFS }),
  });
}

describe('#3 minutes・dayStartHour・weekStart の無い古いデータ', () => {
  it('#3 そのまま読め、dayStartHour=4・weekStart=1 で補う。項目・記録・ほかの設定はそのまま', () => {
    const storage = storageWith({});

    const s = loadState(storage, NOW);

    expect(s.prefs).toEqual({ ...OLD_PREFS, dayStartHour: 4, weekStart: 1, themeBarCollapsed: true, recentTags: ['読書'], tutorialDone: true, checkHintDone: true, shareWorkOn: false, shareMode: 'text', favoriteTags: [], origin: 'tokyo' });
    expect(s.items).toEqual(OLD_ITEMS);
    expect(s.logs).toEqual(OLD_LOGS);
    expect(storage.keys()).toEqual([STORAGE_KEY]);
  });
});

describe('#3 dayStartHour の変な値は 4 で読む', () => {
  it.each<[string, unknown]>([
    ['文字列 "6"', '6'],
    ['13', 13],
    ['-1', -1],
    ['小数 4.5', 4.5],
    ['null', null],
    ['true', true],
  ])('#3 %s → 4（ほかの設定・項目はそのまま）', (_label, v) => {
    const s = loadState(storageWith({ prefs: { ...OLD_PREFS, dayStartHour: v, weekStart: 0 } }), NOW);
    expect(s.prefs).toEqual({ ...OLD_PREFS, dayStartHour: 4, weekStart: 0, themeBarCollapsed: true, recentTags: ['読書'], tutorialDone: true, checkHintDone: true, shareWorkOn: false, shareMode: 'text', favoriteTags: [], origin: 'tokyo' });
    expect(s.items.map((i) => i.title)).toEqual(['本を読む', '部屋の片付け']);
  });

  it.each([0, 6, 12])('#3 範囲内の整数 %i はそのまま読む', (h) => {
    const s = loadState(storageWith({ prefs: { ...OLD_PREFS, dayStartHour: h } }), NOW);
    expect(s.prefs.dayStartHour).toBe(h);
  });
});

describe('#3 weekStart の変な値は 1（月曜）で読む', () => {
  it.each<[string, unknown]>([
    ['2', 2],
    ['-1', -1],
    ['文字列 "0"', '0'],
    ['小数 0.5', 0.5],
    ['null', null],
  ])('#3 %s → 1（ほかの設定・項目はそのまま）', (_label, v) => {
    const s = loadState(storageWith({ prefs: { ...OLD_PREFS, dayStartHour: 6, weekStart: v } }), NOW);
    expect(s.prefs).toEqual({ ...OLD_PREFS, dayStartHour: 6, weekStart: 1, themeBarCollapsed: true, recentTags: ['読書'], tutorialDone: true, checkHintDone: true, shareWorkOn: false, shareMode: 'text', favoriteTags: [], origin: 'tokyo' });
    expect(s.items.map((i) => i.title)).toEqual(['本を読む', '部屋の片付け']);
  });

  it('#3 0（日曜）はそのまま読む', () => {
    const s = loadState(storageWith({ prefs: { ...OLD_PREFS, weekStart: 0 } }), NOW);
    expect(s.prefs.weekStart).toBe(0);
  });
});

describe('#3 項目の minutes の変な値は、その minutes だけ取り除いて読む', () => {
  it.each<[string, Record<string, unknown>]>([
    ['0', { size: 'long', minutes: 0 }],
    ['601', { size: 'long', minutes: 601 }],
    ['文字列 "30"', { size: 'long', minutes: '30' }],
    ['小数 4.5', { size: 'long', minutes: 4.5 }],
    ['-15', { size: 'long', minutes: -15 }],
    ['null', { size: 'long', minutes: null }],
    ['5分の項目に付いた 30', { size: 'short', minutes: 30 }],
  ])('#3 %s → minutes なし。項目自体・ほかの項目は残り、退避キーも作らない', (_label, extra) => {
    const bad: Record<string, unknown> = { id: 'x', title: '変な分数', tags: ['タグ'], area: 'work', active: true, createdAt: '2026-11-03T03:00:00.000Z', when: 'any', ...extra };
    const storage = storageWith({ items: [...OLD_ITEMS, bad] });

    const s = loadState(storage, NOW);

    expect(s.items).toHaveLength(3);
    expect(s.items.slice(0, 2)).toEqual(OLD_ITEMS);
    const expected = { ...bad };
    delete expected.minutes;
    expect(s.items[2]).toEqual(expected);
    expect(s.items[2].minutes).toBeUndefined();
    expect(storage.keys()).toEqual([STORAGE_KEY]);
  });

  it('#3 時間ありの正しい minutes（15・600）はそのまま読む', () => {
    const items = [
      { ...OLD_ITEMS[1], id: 'p', minutes: 15 },
      { ...OLD_ITEMS[1], id: 'q', minutes: 600 },
    ];
    const s = loadState(storageWith({ items }), NOW);
    expect(s.items.map((i) => i.minutes)).toEqual([15, 600]);
  });
});

describe('#3 記録の minutes の変な値は、その minutes だけ取り除いて読む', () => {
  it.each<[string, Record<string, unknown>]>([
    ['0', { size: 'long', minutes: 0 }],
    ['601', { size: 'long', minutes: 601 }],
    ['文字列 "30"', { size: 'long', minutes: '30' }],
    ['小数 4.5', { size: 'long', minutes: 4.5 }],
    ['5分の記録に付いた 30', { size: 'short', minutes: 30 }],
  ])('#3 %s → minutes なし。記録自体・ほかの記録・項目は残り、退避キーも作らない', (_label, extra) => {
    const bad: Record<string, unknown> = { id: 'lx', itemId: 'b', titleSnapshot: '部屋の片付け', doneAt: '2026-11-25T03:00:00.000Z', kind: 'repeat', ...extra };
    const storage = storageWith({ logs: [...OLD_LOGS, bad] });

    const s = loadState(storage, NOW);

    expect(s.logs).toHaveLength(3);
    expect(s.logs.slice(0, 2)).toEqual(OLD_LOGS);
    const expected = { ...bad };
    delete expected.minutes;
    expect(s.logs[2]).toEqual(expected);
    expect(s.logs[2].minutes).toBeUndefined();
    expect(s.items).toEqual(OLD_ITEMS);
    expect(storage.keys()).toEqual([STORAGE_KEY]);
  });

  it('#3 時間ありの記録の正しい minutes（45）はそのまま読む', () => {
    const logs = [...OLD_LOGS, { ...OLD_LOGS[1], id: 'l3', minutes: 45 }];
    const s = loadState(storageWith({ logs }), NOW);
    expect(s.logs.map((l) => l.minutes)).toEqual([undefined, undefined, 45]);
  });
});
