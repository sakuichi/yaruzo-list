import { describe, it, expect } from 'vitest';
import { editItem } from '../src/domain/items';
import { STORAGE_KEY, createStore, loadState } from '../src/state/store';
import type { Item } from '../src/domain/types';
import { FakeStorage } from './helpers/fakeStorage';

// 設計 18：項目のメモ欄（要件 E-15）。承認済みテスト項目 #1（編集でメモを書く）・#2（古いデータ・変な値の読み込み）。

const NOW = new Date(2026, 11, 1, 12, 0, 0);

function makeItem(over: Partial<Item> = {}): Item {
  return {
    id: 'a',
    title: '本を読む',
    tags: ['読書'],
    url: 'https://example.com/a',
    area: 'private',
    size: 'long',
    minutes: 30,
    active: true,
    createdAt: new Date(2026, 10, 1, 9, 0, 0).toISOString(),
    lastDoneAt: new Date(2026, 10, 20, 21, 0, 0).toISOString(),
    lastCompleteKind: 'repeat',
    when: 'holiday',
    ...over,
  };
}

function makeStore(storage: Storage) {
  let n = 0;
  return createStore(storage, { now: () => NOW, newId: () => `id-${++n}` });
}

/** 保存されている JSON をそのまま取り出す */
function saved(storage: FakeStorage): { items: Record<string, unknown>[] } {
  return JSON.parse(storage.getItem(STORAGE_KEY) as string);
}

// ---- #1 編集でメモを書く ----

describe('#1 editItem：メモを書く・書き換える・消す', () => {
  it('#1 メモの無い項目にメモを書ける。前後の空白・改行は取り、中の改行はそのまま。ほかの欄・ほかの項目は変わらない', () => {
    const before: Item[] = [makeItem({ id: 'a' }), makeItem({ id: 'b', title: '別の項目' })];

    const after = editItem(before, 'a', { memo: '  \n駅前の本屋で\n文庫を探す\n  ' });

    expect(after).toEqual([makeItem({ id: 'a', memo: '駅前の本屋で\n文庫を探す' }), makeItem({ id: 'b', title: '別の項目' })]);
    // 元の配列は変更しない
    expect(before[0]).toEqual(makeItem({ id: 'a' }));
    expect(before[0]).not.toHaveProperty('memo');
  });

  it('#1 中の空行や、行の頭の空白は残す（前後だけ取る）', () => {
    const after = editItem([makeItem()], 'a', { memo: '\n\n  一行目\n\n  二行目  \n\n' });
    expect(after[0].memo).toBe('一行目\n\n  二行目');
  });

  it('#1 メモのある項目のメモを書き換えられる', () => {
    const after = editItem([makeItem({ memo: '古いメモ' })], 'a', { memo: '新しいメモ\n2行目' });
    expect(after).toEqual([makeItem({ memo: '新しいメモ\n2行目' })]);
  });

  it.each<[string, string]>([
    ['空文字', ''],
    ['空白だけ', '   '],
    ['改行と空白だけ', ' \n\t\n  '],
  ])('#1 メモを%sにすると、memo のプロパティごと消える', (_label, memo) => {
    const after = editItem([makeItem({ memo: '消すメモ' })], 'a', { memo });
    expect(after[0]).not.toHaveProperty('memo');
    expect(after[0]).toEqual(makeItem());
  });

  it('#1 ほかの欄だけの編集では、メモは変わらない（patch に memo が無い）', () => {
    const after = editItem([makeItem({ memo: '残すメモ\n2行目' })], 'a', { title: '資料を読む', area: 'work' });
    expect(after).toEqual([makeItem({ memo: '残すメモ\n2行目', title: '資料を読む', area: 'work' })]);
  });

  it('#1 patch の memo が undefined なら、メモは変わらない（編集画面と同じ形の patch）', () => {
    const after = editItem([makeItem({ memo: '残すメモ' })], 'a', {
      title: '本を読む',
      size: 'long',
      area: 'private',
      tags: ['読書'],
      url: 'https://example.com/a',
      minutes: 30,
      when: 'holiday',
      memo: undefined,
    });
    expect(after).toEqual([makeItem({ memo: '残すメモ' })]);
  });

  it('#1 メモの無い項目でほかの欄を編集しても、memo のプロパティは付かない', () => {
    const after = editItem([makeItem()], 'a', { title: '資料を読む' });
    expect(after[0]).not.toHaveProperty('memo');
    expect(after[0].title).toBe('資料を読む');
  });
});

describe('#1 store：edit でメモが保存され、読み直しても残る', () => {
  it('#1 メモを書くと保存データに入り、読み直しても同じ。空にすると保存データからも消える', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);
    store.dispatch({ type: 'add', title: '本を読む', area: 'private', size: 'short' });
    const id = store.getState().items[0].id;
    // 登録しただけではメモを持たない
    expect(saved(storage).items[0]).not.toHaveProperty('memo');

    store.dispatch({ type: 'edit', itemId: id, patch: { memo: '  駅前の本屋で\n文庫を探す ' } });

    expect(store.getState().items[0].memo).toBe('駅前の本屋で\n文庫を探す');
    expect(saved(storage).items[0].memo).toBe('駅前の本屋で\n文庫を探す');
    expect(loadState(storage, NOW).items[0].memo).toBe('駅前の本屋で\n文庫を探す');
    expect(makeStore(storage).getState().items[0].memo).toBe('駅前の本屋で\n文庫を探す');

    // ほかの欄だけ編集してもメモは残る
    store.dispatch({ type: 'edit', itemId: id, patch: { title: '文庫を読む' } });
    expect(saved(storage).items[0].memo).toBe('駅前の本屋で\n文庫を探す');
    expect(saved(storage).items[0].title).toBe('文庫を読む');

    store.dispatch({ type: 'edit', itemId: id, patch: { memo: '' } });

    expect(store.getState().items[0]).not.toHaveProperty('memo');
    expect(saved(storage).items[0]).not.toHaveProperty('memo');
    expect(saved(storage).items[0].title).toBe('文庫を読む');
    expect(loadState(storage, NOW).items[0]).not.toHaveProperty('memo');
  });
});

// ---- #2 古いデータ・変な値の読み込み ----

const PREFS = {
  area: 'work',
  sizeFilter: 'all',
  sort: 'created',
  lastArea: 'work',
  lastSize: 'long',
  dockOpen: false,
  palette: 'forest',
  installGuideDone: true,
  collapsed: { short: true, long: false },
  dayStartHour: 5,
  weekStart: 0,
  themeBarCollapsed: false,
  recentTags: ['読書'],
  tutorialDone: true,
  checkHintDone: true,
  shareWorkOn: false,
  shareMode: 'text',
  favoriteTags: [],
  origin: 'tokyo',
};

const OLD_ITEMS = [
  { id: 'a', title: '本を読む', tags: ['読書'], area: 'private', size: 'short', active: true, createdAt: '2026-11-01T03:00:00.000Z', when: 'any' },
  { id: 'b', title: '部屋の片付け', tags: [], url: 'https://example.com/b', area: 'private', size: 'long', minutes: 45, active: true, createdAt: '2026-11-02T03:00:00.000Z', when: 'holiday', lastDoneAt: '2026-11-20T03:00:00.000Z', lastCompleteKind: 'repeat' },
];

const LOGS = [
  { id: 'l1', itemId: 'a', titleSnapshot: '本を読む', size: 'short', doneAt: '2026-11-10T03:00:00.000Z', kind: 'once' },
  { id: 'l2', itemId: 'b', titleSnapshot: '部屋の片付け', size: 'long', minutes: 45, doneAt: '2026-11-20T03:00:00.000Z', kind: 'repeat' },
];

const THEMES = [{ id: 't1', area: 'work', text: '資格を取る' }];
const AVOIDS = [{ id: 'v1', title: '夜更かし', createdAt: '2026-11-05T03:00:00.000Z', days: ['2026-11-28'] }];
const VISIT = { days: ['2026-11-28', '2026-11-29'] };

function storageWith(items: unknown[]): FakeStorage {
  return new FakeStorage({
    [STORAGE_KEY]: JSON.stringify({ version: 1, items, logs: LOGS, themes: THEMES, avoids: AVOIDS, visit: VISIT, prefs: PREFS }),
  });
}

describe('#2 memo の無い古いデータ', () => {
  it('#2 そのまま読め、どの項目も memo を持たない。項目・記録・テーマ・やらないこと・開いた日はそのまま', () => {
    const storage = storageWith(OLD_ITEMS);

    const s = loadState(storage, NOW);

    expect(s.items).toEqual(OLD_ITEMS);
    expect(s.items[0]).not.toHaveProperty('memo');
    expect(s.items[1]).not.toHaveProperty('memo');
    expect(s.logs).toEqual(LOGS);
    expect(s.themes).toEqual(THEMES);
    expect(s.avoids).toEqual(AVOIDS);
    expect(s.visit).toEqual(VISIT);
    expect(s.prefs).toEqual(PREFS);
    expect(storage.keys()).toEqual([STORAGE_KEY]);
  });
});

describe('#2 memo が文字列のとき', () => {
  it('#2 改行を含む文字列はそのまま読む', () => {
    const items = [OLD_ITEMS[0], { ...OLD_ITEMS[1], memo: '棚の上から\n順番に' }];

    const s = loadState(storageWith(items), NOW);

    expect(s.items).toEqual(items);
    expect(s.items[1].memo).toBe('棚の上から\n順番に');
  });
});

describe('#2 memo が文字列でないときは、memo だけを取り除いて読む', () => {
  it.each<[string, unknown]>([
    ['数 123', 123],
    ['null', null],
    ['true', true],
    ['オブジェクト', { text: 'メモ' }],
    ['配列', ['メモ']],
  ])('#2 %s → memo なし。項目自体・ほかの項目・ほかのデータは残り、退避キーも作らない', (_label, memo) => {
    const bad = { ...OLD_ITEMS[1], memo };
    const storage = storageWith([OLD_ITEMS[0], bad]);

    const s = loadState(storage, NOW);

    expect(s.items).toHaveLength(2);
    expect(s.items[0]).toEqual(OLD_ITEMS[0]);
    expect(s.items[1]).toEqual(OLD_ITEMS[1]);
    expect(s.items[1]).not.toHaveProperty('memo');
    // memo が無い同じデータを読んだときと、状態全体が同じ
    expect(s).toEqual(loadState(storageWith(OLD_ITEMS), NOW));
    expect(s.logs).toEqual(LOGS);
    expect(s.themes).toEqual(THEMES);
    expect(s.avoids).toEqual(AVOIDS);
    expect(s.visit).toEqual(VISIT);
    expect(s.prefs).toEqual(PREFS);
    expect(storage.keys()).toEqual([STORAGE_KEY]);
  });
});

// レビューの指摘（2026-12-01）：保存データの memo が空白だけのときも、メモ無しとして読む（一覧に「メモあり」の印を出さない）
describe('#2 補足：保存データのメモが空白・改行だけなら、メモ無しとして読む', () => {
  it.each([['空白だけ', '   '], ['改行と空白だけ', ' \n \n']])('%s', (_label, memo) => {
    const storage = new FakeStorage({
      [STORAGE_KEY]: JSON.stringify({
        version: 1,
        items: [{ id: 'a', title: '本を読む', tags: [], area: 'private', size: 'short', active: true, createdAt: '2026-11-01T00:00:00.000Z', when: 'any', memo }],
        logs: [],
        prefs: {},
      }),
    });
    const item = loadState(storage, new Date('2026-12-01T01:00:00.000Z')).items[0];
    expect('memo' in item).toBe(false);
    expect(item.title).toBe('本を読む');
  });
});
