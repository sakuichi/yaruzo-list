import { describe, it, expect } from 'vitest';
import { createStore, loadState } from '../src/state/store';
import { queryItems } from '../src/domain/listQuery';
import { FakeStorage } from './helpers/fakeStorage';

// 段階1-2 のテスト（承認済みテスト項目 #1・#2・#7・#9）

const NOW = new Date(2026, 10, 29, 12, 0, 0);

function makeStore(storage: Storage, now: () => Date = () => NOW) {
  let n = 0;
  return createStore(storage, { now, newId: () => `id-${++n}` });
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

const msLater = (ms: number) => new Date(NOW.getTime() + ms).toISOString();

describe('store：編集（edit）', () => {
  // #1
  it('#1 edit でタイトル・時間区分・分野・タグ・URLが反映され、保存される', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);
    store.dispatch({ type: 'add', title: '本を読む', area: 'private', size: 'short' });
    const id = store.getState().items[0].id;

    store.dispatch({
      type: 'edit',
      itemId: id,
      patch: { title: ' 資料を読む ', size: 'long', area: 'work', tags: ['#資料', '調査'], url: ' https://example.com/doc ' },
    });

    const item = store.getState().items[0];
    expect(item).toEqual({
      id,
      title: '資料を読む',
      tags: ['資料', '調査'],
      url: 'https://example.com/doc',
      area: 'work',
      size: 'long',
      active: true,
      createdAt: NOW.toISOString(),
      when: 'any',
    });
    expect(loadState(storage, NOW)).toEqual(store.getState());
  });

  it('#1 空白だけのタイトルで edit しても何も変わらない', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);
    store.dispatch({ type: 'add', title: '本を読む', area: 'private', size: 'short' });
    const id = store.getState().items[0].id;
    const before = clone(store.getState());

    store.dispatch({ type: 'edit', itemId: id, patch: { title: '   ', size: 'long' } });

    expect(store.getState()).toEqual(before);
    expect(loadState(storage, NOW)).toEqual(before);
  });

  // 2026-12-03 ユーザー承認で書き換え：記録の名前もそろえる edit（43章）は取り消せるようになったため、記録の無い項目で確かめる。
  // 記録のある項目の場合は tests/history-edit.test.ts で確かめる
  it('#1 記録の無い項目の edit のあとは元に戻せない（canUndo() が false）', () => {
    const store = makeStore(new FakeStorage());
    store.dispatch({ type: 'add', title: 'A', area: 'work', size: 'short' });
    store.dispatch({ type: 'add', title: 'X', area: 'work', size: 'short' });
    const id = store.getState().items.find((i) => i.title === 'A')!.id;
    const other = store.getState().items.find((i) => i.title === 'X')!.id;
    store.dispatch({ type: 'complete', itemId: other, kind: 'repeat' });
    expect(store.canUndo()).toBe(true);

    store.dispatch({ type: 'edit', itemId: id, patch: { title: 'B' } });

    expect(store.canUndo()).toBe(false);
    expect(store.getState().items.find((i) => i.id === id)!.title).toBe('B');
  });
});

describe('store：登録（タグ・URL）', () => {
  // #2・#7
  it('#2 #7 add でタグ（整えたもの）と URL（trim したもの）を付けて登録できる', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);
    store.dispatch({
      type: 'add',
      title: '記事',
      area: 'work',
      size: 'short',
      tags: ['#調査', ' 調査', '学び', '資料', '企画'],
      url: '  https://example.com/a ',
    });

    const item = store.getState().items[0];
    expect(item.tags).toEqual(['調査', '学び', '資料']);
    expect(item.url).toBe('https://example.com/a');
    expect(loadState(storage, NOW)).toEqual(store.getState());
  });
});

describe('store：まとめて登録（addMany）', () => {
  // #9
  it('#9 各行を登録し、1行目がいちばん新しくなるよう登録日時を1ミリ秒ずつずらす', () => {
    const store = makeStore(new FakeStorage());
    store.dispatch({
      type: 'addMany',
      entries: [{ title: '牛乳を買う' }, { title: '記事', url: 'https://example.com/a' }, { title: '本を返す' }],
      area: 'work',
      size: 'long',
    });

    const { items } = store.getState();
    expect(items).toHaveLength(3);
    const byTitle = (t: string) => items.find((i) => i.title === t)!;
    expect(byTitle('牛乳を買う').createdAt).toBe(msLater(2));
    expect(byTitle('記事').createdAt).toBe(msLater(1));
    expect(byTitle('本を返す').createdAt).toBe(msLater(0));
    expect(byTitle('記事').url).toBe('https://example.com/a');
    expect(byTitle('牛乳を買う').url).toBeUndefined();
    for (const i of items) {
      expect(i).toMatchObject({ area: 'work', size: 'long', active: true, tags: [], when: 'any' });
    }
    expect(new Set(items.map((i) => i.id)).size).toBe(3);
  });

  it('#9 まとめて登録した項目は「登録順」でも「時間順」でも書いた行の順に並ぶ（前からある項目より上）', () => {
    let t = new Date(2026, 10, 29, 11, 0, 0);
    const store = makeStore(new FakeStorage(), () => t);
    store.dispatch({ type: 'add', title: '前からある', area: 'private', size: 'short' });
    t = NOW;
    store.dispatch({
      type: 'addMany',
      entries: [{ title: '1行目' }, { title: '2行目' }, { title: '3行目' }, { title: '4行目' }],
      area: 'private',
      size: 'short',
    });

    const items = store.getState().items;
    const created = queryItems(items, { area: 'all', sizeFilter: 'all', sort: 'created' });
    expect(created[0].items.map((i) => i.title)).toEqual(['1行目', '2行目', '3行目', '4行目', '前からある']);
    const bySize = queryItems(items, { area: 'all', sizeFilter: 'all', sort: 'size' });
    expect(bySize[0].size).toBe('short');
    expect(bySize[0].items.map((i) => i.title)).toEqual(['1行目', '2行目', '3行目', '4行目', '前からある']);
  });

  it('#9 分野・時間区分の前回値（lastArea / lastSize）を更新する', () => {
    const store = makeStore(new FakeStorage());
    expect(store.getState().prefs).toMatchObject({ lastArea: 'private', lastSize: 'short' });

    store.dispatch({ type: 'addMany', entries: [{ title: 'A' }, { title: 'B' }], area: 'work', size: 'long' });

    expect(store.getState().prefs).toMatchObject({ lastArea: 'work', lastSize: 'long' });
  });

  it('#9 登録した内容は保存される', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);
    store.dispatch({ type: 'addMany', entries: [{ title: 'A' }, { title: 'B' }], area: 'work', size: 'short' });

    expect(loadState(storage, NOW)).toEqual(store.getState());
    expect(loadState(storage, NOW).items.map((i) => i.title).sort()).toEqual(['A', 'B']);
  });

  it('#9 「元に戻す」で、まとめて登録した全件が取り消される（保存内容も戻る）', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);
    store.dispatch({ type: 'add', title: '前からある', area: 'private', size: 'short' });
    const before = clone(store.getState());

    store.dispatch({
      type: 'addMany',
      entries: [{ title: 'A' }, { title: 'B' }, { title: 'C' }],
      area: 'work',
      size: 'long',
    });
    expect(store.getState().items).toHaveLength(4);
    expect(store.canUndo()).toBe(true);

    store.undo();

    expect(store.getState()).toEqual(before);
    expect(store.getState().items.map((i) => i.title)).toEqual(['前からある']);
    expect(loadState(storage, NOW)).toEqual(before);
    expect(store.canUndo()).toBe(false);
  });

  it('#9 entries が空なら何もしない（状態・保存・元に戻す先が変わらない）', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);
    store.dispatch({ type: 'add', title: 'A', area: 'private', size: 'short' });
    const id = store.getState().items[0].id;
    store.dispatch({ type: 'complete', itemId: id, kind: 'repeat' });
    const before = clone(store.getState());
    const writes = storage.calls.length;

    store.dispatch({ type: 'addMany', entries: [], area: 'work', size: 'long' });

    expect(store.getState()).toEqual(before);
    expect(storage.calls.length).toBe(writes);
    expect(store.canUndo()).toBe(true);
  });
});
