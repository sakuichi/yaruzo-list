import { describe, it, expect } from 'vitest';
import { renameLogs } from '../src/domain/logs';
import { totalMinutes } from '../src/domain/history';
import { STORAGE_KEY, createStore, initialState, loadState } from '../src/state/store';
import type { AppState, Item, Log } from '../src/domain/types';
import { FakeStorage } from './helpers/fakeStorage';

// 43章 振り返りから項目を編集する（docs/architecture.html の id="history-edit"。A1・B1）。
// 承認済みテスト項目 #3（A1：タイトルを直すと、その項目の記録の titleSnapshot がすべて新しい名前になる）・
// #4（B1：時間を直しても、記録の size・minutes と積み上げは変わらない）の単体部分。

const T1 = new Date(2026, 10, 28, 9, 0, 0);
const T2 = new Date(2026, 10, 29, 9, 0, 0);
const T3 = new Date(2026, 10, 30, 9, 0, 0);
const NOW = new Date(2026, 11, 1, 10, 0, 0);

const item = (id: string, title: string, extra: Partial<Item> = {}): Item => ({
  id,
  title,
  tags: [],
  area: 'private',
  size: 'short',
  active: true,
  createdAt: new Date(2026, 10, 1, 9, 0, 0).toISOString(),
  when: 'any',
  ...extra,
});

const log = (id: string, itemId: string, titleSnapshot: string, doneAt: Date, extra: Partial<Log> = {}): Log => ({
  id,
  itemId,
  titleSnapshot,
  size: 'short',
  doneAt: doneAt.toISOString(),
  kind: 'repeat',
  ...extra,
});

/** 保存されている JSON をそのまま取り出す */
function saved(storage: FakeStorage): { items: Record<string, unknown>[]; logs: Record<string, unknown>[] } {
  return JSON.parse(storage.getItem(STORAGE_KEY) as string);
}

/** 項目と記録を保存データに入れてからストアを作る */
function storeWith(items: Item[], logs: Log[]) {
  const state: AppState = { ...initialState(), items, logs };
  const storage = new FakeStorage({ [STORAGE_KEY]: JSON.stringify(state) });
  let n = 0;
  const store = createStore(storage, { now: () => NOW, newId: () => `id-${++n}` });
  expect(store.getState().items).toEqual(items); // 前提：入れたとおりに読めた
  expect(store.getState().logs).toEqual(logs);
  return { storage, store };
}

// ---- 純粋関数 ----

describe('#3 renameLogs（その項目の記録のタイトルを付け替える）', () => {
  it('#3 itemId が一致する記録すべての titleSnapshot を新しいタイトルにする。ほかの項目の記録と並び順はそのまま', () => {
    const logs = [
      log('l1', 'a', '本を読む', T1),
      log('l2', 'b', '散歩する', T2),
      log('l3', 'a', '本をよむ', T3, { kind: 'once', photoId: 'p1' }),
    ];

    const after = renameLogs(logs, 'a', '小説を読む');

    expect(after).toEqual([
      log('l1', 'a', '小説を読む', T1),
      log('l2', 'b', '散歩する', T2),
      log('l3', 'a', '小説を読む', T3, { kind: 'once', photoId: 'p1' }),
    ]);
  });

  it('#3 タイトルの前後の空白を取る（中の空白はそのまま）', () => {
    const after = renameLogs([log('l1', 'a', '本を読む', T1)], 'a', '  小説 を読む　');

    expect(after).toEqual([log('l1', 'a', '小説 を読む', T1)]);
  });

  it('#3 受け取った配列と記録は変えない', () => {
    const logs = [log('l1', 'a', '本を読む', T1), log('l2', 'b', '散歩する', T2)];
    const copy = JSON.parse(JSON.stringify(logs));

    const after = renameLogs(logs, 'a', '小説を読む');

    expect(logs).toEqual(copy);
    expect(after).not.toBe(logs);
    expect(after[0]).not.toBe(logs[0]);
  });

  it('#3 タイトルが空白だけなら何も変えない（新しい配列で同じ中身）', () => {
    const logs = [log('l1', 'a', '本を読む', T1), log('l2', 'b', '散歩する', T2)];

    const after = renameLogs(logs, 'a', ' 　 ');

    expect(after).toEqual([log('l1', 'a', '本を読む', T1), log('l2', 'b', '散歩する', T2)]);
    expect(after).not.toBe(logs);
  });
});

// ---- store ----

describe('#3 store：edit でタイトルを直すと、その項目の記録すべてのタイトルも直る（A1）', () => {
  it('#3 その項目の記録の titleSnapshot がすべて新しいタイトル（前後の空白を取ったもの）になり、ほかの項目の記録は変わらない。保存して読み直しても残る', () => {
    const { storage, store } = storeWith(
      [item('a', '本を読む'), item('b', '散歩する')],
      [log('l1', 'a', '本を読む', T1), log('l2', 'b', '散歩する', T2), log('l3', 'a', '本を読む', T3)],
    );

    store.dispatch({ type: 'edit', itemId: 'a', patch: { title: '  小説を読む ' } });

    const s = store.getState();
    expect(s.items.find((i) => i.id === 'a')?.title).toBe('小説を読む');
    expect(s.logs).toEqual([log('l1', 'a', '小説を読む', T1), log('l2', 'b', '散歩する', T2), log('l3', 'a', '小説を読む', T3)]);
    expect(saved(storage).logs.map((l) => [l.id, l.titleSnapshot])).toEqual([
      ['l1', '小説を読む'],
      ['l2', '散歩する'],
      ['l3', '小説を読む'],
    ]);
    expect(loadState(storage, NOW)).toEqual(s);
  });
});

describe('#4 store：edit で時間（size・minutes）を直しても、記録の size・minutes と積み上げは変わらない（B1）', () => {
  it('#4 時間ありの所要時間を変えても、その項目の記録の minutes と積み上げはそのまま', () => {
    const logs = [
      log('l1', 'a', '散歩する', T1, { size: 'long', minutes: 30 }),
      log('l2', 'a', '散歩する', T2, { size: 'long', minutes: 30 }),
      log('l3', 'b', '水を飲む', T3),
    ];
    const { storage, store } = storeWith([item('a', '散歩する', { size: 'long', minutes: 30 }), item('b', '水を飲む')], logs);
    expect(totalMinutes(store.getState().logs)).toBe(65); // 前提：30+30+5

    store.dispatch({ type: 'edit', itemId: 'a', patch: { minutes: 90 } });

    const s = store.getState();
    expect(s.items.find((i) => i.id === 'a')?.minutes).toBe(90);
    expect(s.logs).toEqual(logs);
    expect(totalMinutes(s.logs)).toBe(65);
    expect(saved(storage).logs.map((l) => [l.id, l.size, l.minutes])).toEqual([
      ['l1', 'long', 30],
      ['l2', 'long', 30],
      ['l3', 'short', undefined],
    ]);
  });

  it('#4 5分の項目を時間あり（90分）に変えても、記録は 5分（size short・minutes なし）のまま', () => {
    const logs = [log('l1', 'a', '本を読む', T1), log('l2', 'a', '本を読む', T2)];
    const { storage, store } = storeWith([item('a', '本を読む')], logs);

    store.dispatch({ type: 'edit', itemId: 'a', patch: { size: 'long', minutes: 90 } });

    const s = store.getState();
    expect(s.items[0].size).toBe('long');
    expect(s.items[0].minutes).toBe(90);
    expect(s.logs).toEqual(logs);
    expect(s.logs[0]).not.toHaveProperty('minutes');
    expect(totalMinutes(s.logs)).toBe(10);
    expect(loadState(storage, NOW).logs).toEqual(logs);
  });

  it('#4 時間ありの項目を5分に変えても、記録は時間あり（size long・minutes 60）のまま', () => {
    const logs = [log('l1', 'a', '資料を作る', T1, { size: 'long', minutes: 60 })];
    const { store } = storeWith([item('a', '資料を作る', { size: 'long', minutes: 60 })], logs);

    store.dispatch({ type: 'edit', itemId: 'a', patch: { size: 'short' } });

    expect(store.getState().items[0].size).toBe('short');
    expect(store.getState().logs).toEqual(logs);
    expect(totalMinutes(store.getState().logs)).toBe(60);
  });

  it('#4 タイトルと時間を一緒に直すと、記録はタイトルだけ変わり、size・minutes はそのまま', () => {
    const { store } = storeWith([item('a', '散歩する', { size: 'long', minutes: 30 })], [log('l1', 'a', '散歩する', T1, { size: 'long', minutes: 30 })]);

    store.dispatch({ type: 'edit', itemId: 'a', patch: { title: '公園を歩く', size: 'short' } });

    expect(store.getState().logs).toEqual([log('l1', 'a', '公園を歩く', T1, { size: 'long', minutes: 30 })]);
    expect(totalMinutes(store.getState().logs)).toBe(30);
  });
});

describe('#3 store：記録の名前を書き換えた edit は取り消せる（43章 要注意領域の判断。2026-12-03 レビュー）', () => {
  it('#3 タイトルを直して記録の名前が変わったら canUndo になり、undo で項目のタイトルも記録の名前（別々だった名前も）も元に戻る', () => {
    const { store } = storeWith(
      [item('a', '本を読む'), item('b', '散歩する')],
      [log('l1', 'a', '本を読む', T1), log('l2', 'b', '散歩する', T2), log('l3', 'a', '本をよむ', T3)],
    );
    const before = store.getState();

    store.dispatch({ type: 'edit', itemId: 'a', patch: { title: '小説を読む' } });
    expect(store.canUndo()).toBe(true);
    store.undo();

    expect(store.getState().items).toEqual(before.items);
    expect(store.getState().logs).toEqual(before.logs);
  });

  it('#3 記録の名前が変わらない edit（メモだけ・記録の無い項目のタイトル）は今までどおり取り消しを持たない', () => {
    const { store } = storeWith([item('a', '本を読む'), item('c', '水を飲む')], [log('l1', 'a', '本を読む', T1)]);

    store.dispatch({ type: 'edit', itemId: 'a', patch: { memo: 'メモ' } });
    expect(store.canUndo()).toBe(false);
    store.dispatch({ type: 'edit', itemId: 'c', patch: { title: '白湯を飲む' } });
    expect(store.canUndo()).toBe(false);
  });
});
