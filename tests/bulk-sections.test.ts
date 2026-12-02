import { describe, it, expect } from 'vitest';
import { parseBulkDetailed, parseBulkSections } from '../src/domain/bulkParse';
import { createStore, loadState } from '../src/state/store';
import type { Item } from '../src/domain/types';
import { FakeStorage } from './helpers/fakeStorage';

// 29章 まとめて登録の改善（B-11 時間区分ごとに書く・B-12 行の中のタグ）。
// 承認済みテスト項目 #1（#タグの読み取り）・#2（parseBulkSections）・#3（store の addMany）。

const NOW = new Date(2026, 11, 2, 12, 0, 0);

function makeItem(id: string, title: string, over: Partial<Item> = {}): Item {
  return {
    id,
    title,
    tags: [],
    area: 'private',
    size: 'short',
    active: true,
    createdAt: new Date(2026, 10, 1, 9, 0, 0).toISOString(),
    when: 'any',
    ...over,
  };
}

function makeStore(storage: Storage) {
  let n = 0;
  return createStore(storage, { now: () => NOW, newId: () => `id-${++n}` });
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

const lines = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`).join('\n');

describe('#1 #タグの読み取り（parseBulkDetailed）', () => {
  it('#1 「本を読む #読書 #学び」はタイトル「本を読む」・タグ 読書・学び', () => {
    const r = parseBulkDetailed('本を読む #読書 #学び', []);
    expect(r.entries).toEqual([{ title: '本を読む', tags: ['読書', '学び'] }]);
    expect(r.skipped).toBe(0);
    expect(r.skippedNoTitle).toBe(0);
    expect(r.lineCount).toBe(1);
  });

  it('#1 全角の「＃」もタグとして読む', () => {
    const r = parseBulkDetailed('散歩する ＃健康 #朝', []);
    expect(r.entries).toEqual([{ title: '散歩する', tags: ['健康', '朝'] }]);
  });

  it('#1 URL の中の # はタグにしない（URL はそのまま、URL の外の #読む だけがタグ）', () => {
    const r = parseBulkDetailed('記事 https://a.com/p#x #読む', []);
    expect(r.entries).toEqual([{ title: '記事', url: 'https://a.com/p#x', tags: ['読む'] }]);
  });

  it('#1 「abc#def」のように # の直前が行頭でも空白でもないものはタグにしない（タグが無い行は tags を持たない）', () => {
    const r = parseBulkDetailed('abc#def', []);
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0].title).toBe('abc#def');
    expect(r.entries[0]).not.toHaveProperty('tags');
  });

  it('#1 タグは3つまで（4つ目以降は捨て、タイトルには残らない）', () => {
    const r = parseBulkDetailed('片付ける #a #b #c #d', []);
    expect(r.entries).toEqual([{ title: '片付ける', tags: ['a', 'b', 'c'] }]);
  });

  it('#1 同じタグの重なりは1つにする（# と ＃ の違いも同じタグ）', () => {
    const r = parseBulkDetailed('本を読む #読書 #読書 ＃読書 #学び', []);
    expect(r.entries).toEqual([{ title: '本を読む', tags: ['読書', '学び'] }]);
  });

  it('#1 タグだけの行は「タイトルが無い」として飛ばし skippedNoTitle を数える。記号だけの行は今までどおり skippedEmpty', () => {
    const r = parseBulkDetailed('#読書 #学び\n・\n本を読む\n- ＃健康', []);
    expect(r.entries).toEqual([{ title: '本を読む' }]);
    expect(r.skippedNoTitle).toBe(2);
    expect(r.skippedEmpty).toBe(1);
    expect(r.skippedRegistered).toBe(0);
    expect(r.skippedDuplicate).toBe(0);
    expect(r.skipped).toBe(3);
    expect(r.lineCount).toBe(4);
  });
});

describe('#2 parseBulkSections（5分の欄と時間ありの欄をまとめて読む）', () => {
  it('#2 欄ごとの size が付く（5分の欄は short、時間ありの欄は long）。URL・タグも読む', () => {
    const r = parseBulkSections('牛乳を買う\n本を読む #読書', '部屋を片付ける\n記事 https://example.com/a', []);
    expect(r.entries).toEqual([
      { title: '牛乳を買う', size: 'short' },
      { title: '本を読む', tags: ['読書'], size: 'short' },
      { title: '部屋を片付ける', size: 'long' },
      { title: '記事', url: 'https://example.com/a', size: 'long' },
    ]);
    expect(r.short).toBe(2);
    expect(r.long).toBe(2);
    expect(r.skipped).toBe(0);
    expect(r.lineCount).toBe(4);
    expect(r.tooMany).toBe(false);
  });

  it('#2 並びは5分の欄の行が先、時間ありの欄の行が後（それぞれ書いた行の順）', () => {
    const r = parseBulkSections('c\na\nb', 'z\nx\ny', []);
    expect(r.entries.map((e) => [e.title, e.size])).toEqual([
      ['c', 'short'],
      ['a', 'short'],
      ['b', 'short'],
      ['z', 'long'],
      ['x', 'long'],
      ['y', 'long'],
    ]);
  });

  it('#2 2つの欄をまたいで同じタイトルなら、後の方（時間ありの欄）を重なりとして飛ばす', () => {
    const r = parseBulkSections('本を返す\n牛乳を買う', '本を返す\n資料を作る', []);
    expect(r.entries).toEqual([
      { title: '本を返す', size: 'short' },
      { title: '牛乳を買う', size: 'short' },
      { title: '資料を作る', size: 'long' },
    ]);
    expect(r.skippedDuplicate).toBe(1);
    expect(r.skipped).toBe(1);
    expect(r.short).toBe(2);
    expect(r.long).toBe(1);
    expect(r.lineCount).toBe(4);
  });

  it('#2 50行は2つの欄の合計で数える（30行＋20行は登録できる）', () => {
    const r = parseBulkSections(lines('短', 30), lines('長', 20), []);
    expect(r.lineCount).toBe(50);
    expect(r.tooMany).toBe(false);
    expect(r.entries).toHaveLength(50);
    expect(r.short).toBe(30);
    expect(r.long).toBe(20);
  });

  it('#2 50行は2つの欄の合計で数える（30行＋21行は多すぎる）', () => {
    const r = parseBulkSections(lines('短', 30), lines('長', 21), []);
    expect(r.lineCount).toBe(51);
    expect(r.tooMany).toBe(true);
  });

  it('#2 short・long は飛ばした行を除いた、それぞれの欄から登録する件数。飛ばした理由ごとの件数は2つの欄の合計', () => {
    const existing = [makeItem('e1', '牛乳を買う')];
    const r = parseBulkSections(
      '牛乳を買う\n本を返す\n本を返す\n・',
      '資料を作る\n#読書\n記事 https://example.com/a\n本を返す',
      existing,
    );
    expect(r.entries.map((e) => [e.title, e.size])).toEqual([
      ['本を返す', 'short'],
      ['資料を作る', 'long'],
      ['記事', 'long'],
    ]);
    expect(r.short).toBe(1);
    expect(r.long).toBe(2);
    expect(r.skippedRegistered).toBe(1);
    expect(r.skippedDuplicate).toBe(2);
    expect(r.skippedEmpty).toBe(1);
    expect(r.skippedNoTitle).toBe(1);
    expect(r.skipped).toBe(5);
    expect(r.lineCount).toBe(8);
    expect(r.tooMany).toBe(false);
  });
});

describe('#3 store の addMany（行ごとの size とタグ）', () => {
  it('#3 entries の size があればそれを使い、無ければ action の size を使う。タグは整えて項目の tags になる', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);
    store.dispatch({
      type: 'addMany',
      entries: [
        { title: '本を読む', size: 'short', tags: ['読書'] },
        { title: '記事', url: 'https://example.com/a', size: 'long', tags: ['#学び', '調査'] },
        { title: '牛乳を買う' },
      ],
      area: 'private',
      size: 'long',
    });

    const items = store.getState().items;
    expect(items).toHaveLength(3);
    const byTitle = (t: string) => items.find((i) => i.title === t)!;
    expect(byTitle('本を読む')).toMatchObject({ area: 'private', size: 'short', tags: ['読書'], active: true, when: 'any' });
    expect(byTitle('本を読む').url).toBeUndefined();
    expect(byTitle('記事')).toMatchObject({ area: 'private', size: 'long', tags: ['学び', '調査'], url: 'https://example.com/a' });
    expect(byTitle('牛乳を買う')).toMatchObject({ area: 'private', size: 'long', tags: [] });
    expect(loadState(storage, NOW).items).toEqual(items);
  });

  it('#3 プリセット外のタグは最近のタグ（recentTags）に入る（プリセットのタグは入らない）。保存もされる', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);
    store.dispatch({ type: 'add', title: '前からある', area: 'private', size: 'short', tags: ['読書会'] });
    expect(store.getState().prefs.recentTags).toEqual(['読書会']); // 前提

    store.dispatch({
      type: 'addMany',
      entries: [
        { title: 'A', size: 'short', tags: ['写真', '健康'] },
        { title: 'B', size: 'long' },
        { title: 'C', size: 'long', tags: ['写真'] },
      ],
      area: 'private',
      size: 'short',
    });

    expect(store.getState().prefs.recentTags).toEqual(['写真', '読書会']);
    expect(loadState(storage, NOW).prefs.recentTags).toEqual(['写真', '読書会']);
  });

  it('#3 「元に戻す」で、2つの区分・タグ付きでまとめて登録した全件が消え、最近のタグも戻る（保存内容も戻る）', () => {
    const storage = new FakeStorage();
    const store = makeStore(storage);
    store.dispatch({ type: 'add', title: '前からある', area: 'private', size: 'short', tags: ['読書会'] });
    const before = clone(store.getState());

    store.dispatch({
      type: 'addMany',
      entries: [
        { title: 'A', size: 'short', tags: ['写真'] },
        { title: 'B', size: 'long', tags: ['映画'] },
        { title: 'C', size: 'long' },
      ],
      area: 'work',
      size: 'short',
    });
    expect(store.getState().items).toHaveLength(4); // 前提
    expect(store.canUndo()).toBe(true);

    store.undo();

    expect(store.getState()).toEqual(before);
    expect(store.getState().items.map((i) => i.title)).toEqual(['前からある']);
    expect(store.getState().prefs.recentTags).toEqual(['読書会']);
    expect(loadState(storage, NOW)).toEqual(before);
    expect(store.canUndo()).toBe(false);
  });
});
