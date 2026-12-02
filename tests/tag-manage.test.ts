import { describe, it, expect } from 'vitest';
import { MAX_FAVORITE_TAGS, countTags, removeTagFromItems, renameInList, renameTagInItems } from '../src/domain/tags';
import type { Item } from '../src/domain/types';

// 設計 27章：タグの整理（名前の変更・削除。要件 E-10）とお気に入りタグ（要件 L-9）。純粋関数の部分。
// 承認済みテスト項目 #1（countTags）・#2（renameTagInItems）・#3（removeTagFromItems・renameInList）。
// 書き方は tests/tags.test.ts に合わせる。

function makeItem(id: string, tags: string[], over: Partial<Item> = {}): Item {
  return {
    id,
    title: id,
    tags,
    area: 'private',
    size: 'short',
    active: true,
    createdAt: new Date(2026, 10, 1, 9, 0, 0).toISOString(),
    when: 'any',
    ...over,
  };
}

const done = { active: false, lastDoneAt: new Date(2026, 10, 2).toISOString(), lastCompleteKind: 'once' as const };

describe('#1 countTags（タグの数え上げ）', () => {
  it('#1 件数の多い順に [{tag, count}] で返す。同数は文字の順', () => {
    // 読書 3、さんぽ 2、そうじ 2、学び 1
    const items = [
      makeItem('i1', ['読書', 'さんぽ']),
      makeItem('i2', ['そうじ', '読書']),
      makeItem('i3', ['そうじ', 'さんぽ', '読書']),
      makeItem('i4', ['学び'], { area: 'work' }),
      makeItem('i5', []),
    ];

    expect(countTags(items)).toEqual([
      { tag: '読書', count: 3 },
      { tag: 'さんぽ', count: 2 },
      { tag: 'そうじ', count: 2 },
      { tag: '学び', count: 1 },
    ]);
  });

  it('#1 同数のタグは、項目の並び・付けた順によらず文字の順', () => {
    const items = [makeItem('i1', ['c', 'a']), makeItem('i2', ['b']), makeItem('i3', ['e', 'd'])];

    expect(countTags(items)).toEqual([
      { tag: 'a', count: 1 },
      { tag: 'b', count: 1 },
      { tag: 'c', count: 1 },
      { tag: 'd', count: 1 },
      { tag: 'e', count: 1 },
    ]);
  });

  it('#1 完了した項目（active: false）のタグも数える', () => {
    const items = [
      makeItem('i1', ['読書']),
      makeItem('i2', ['読書', 'そうじ'], done),
      makeItem('i3', ['そうじ'], done),
      makeItem('i4', ['料理'], done),
    ];

    expect(countTags(items)).toEqual([
      { tag: 'そうじ', count: 2 },
      { tag: '読書', count: 2 },
      { tag: '料理', count: 1 },
    ]);
  });

  it('#1 どの項目にも付いていないタグ（使っていないプリセットなど）は出さない。項目が無ければ []', () => {
    const items = [makeItem('i1', ['読書']), makeItem('i2', [])];

    const result = countTags(items);

    expect(result).toEqual([{ tag: '読書', count: 1 }]);
    expect(result.map((r) => r.tag)).not.toContain('健康');
    expect(result.map((r) => r.tag)).not.toContain('学び');
    expect(countTags([])).toEqual([]);
    expect(countTags([makeItem('i1', []), makeItem('i2', [], done)])).toEqual([]);
  });

  it('#1 渡した配列は変更しない', () => {
    const items = [makeItem('i1', ['b', 'a']), makeItem('i2', ['a'])];
    const copy = JSON.parse(JSON.stringify(items));

    countTags(items);

    expect(items).toEqual(copy);
  });
});

describe('#2 renameTagInItems（タグの名前を変える）', () => {
  it('#2 from を持つすべての項目（完了した項目も）で、from が to に付け替わる', () => {
    const items = [
      makeItem('a', ['勉強', '健康']),
      makeItem('b', ['勉強'], done),
      makeItem('c', ['散歩']),
    ];

    const after = renameTagInItems(items, '勉強', '学習');

    expect(after).toEqual([
      makeItem('a', ['学習', '健康']),
      makeItem('b', ['学習'], done),
      makeItem('c', ['散歩']),
    ]);
  });

  it('#2 付け替えたタグは元の位置のまま（先頭・まん中・末尾）', () => {
    const items = [
      makeItem('a', ['勉強', '健康', '散歩']),
      makeItem('b', ['健康', '勉強', '散歩']),
      makeItem('c', ['健康', '散歩', '勉強']),
    ];

    const after = renameTagInItems(items, '勉強', '学習');

    expect(after.map((i) => i.tags)).toEqual([
      ['学習', '健康', '散歩'],
      ['健康', '学習', '散歩'],
      ['健康', '散歩', '学習'],
    ]);
  });

  it('#2 すでにあるタグの名前にすると、そのタグにまとまる。両方付いていた項目では1つになる（先に出てくる位置に残る）', () => {
    const items = [
      makeItem('a', ['勉強', '学び']),
      makeItem('b', ['健康', '勉強', '学び']),
      makeItem('c', ['学び', '健康', '勉強']),
      makeItem('d', ['勉強']),
      makeItem('e', ['学び']),
    ];

    const after = renameTagInItems(items, '勉強', '学び');

    expect(after.map((i) => i.tags)).toEqual([
      ['学び'],
      ['健康', '学び'],
      ['学び', '健康'],
      ['学び'],
      ['学び'],
    ]);
  });

  it('#2 付け替えたあとのタグは3つまで（4つ以上ある古いデータでも、先頭から3つ）', () => {
    const items = [makeItem('a', ['散歩', '健康', '勉強', '料理'])];

    const after = renameTagInItems(items, '勉強', '学習');

    expect(after[0].tags).toEqual(['散歩', '健康', '学習']);
  });

  it.each([
    ['空文字', ''],
    ['空白だけ', '   '],
    ['「#」だけ', '#'],
    ['「＃」と空白だけ', ' ＃ '],
  ])('#2 to が%sなら、元の配列をそのまま返す', (_label, to) => {
    const items = [makeItem('a', ['勉強', '健康']), makeItem('b', ['散歩'])];

    const after = renameTagInItems(items, '勉強', to);

    expect(after).toBe(items);
    expect(after[0].tags).toEqual(['勉強', '健康']);
  });

  it.each([
    ['同じ文字', '勉強'],
    ['# 付き', '#勉強'],
    ['前後に空白と ＃', ' ＃勉強 '],
  ])('#2 to が from と同じ名前（%s）なら、元の配列をそのまま返す', (_label, to) => {
    const items = [makeItem('a', ['勉強', '健康']), makeItem('b', ['散歩'])];

    const after = renameTagInItems(items, '勉強', to);

    expect(after).toBe(items);
  });

  it.each([
    ['先頭の #', '#学習'],
    ['先頭の ＃', '＃学習'],
    ['前後の空白と # のあとの空白', '  # 学習  '],
  ])('#2 to は整えてから付ける（%s）', (_label, to) => {
    const items = [makeItem('a', ['勉強', '健康'])];

    const after = renameTagInItems(items, '勉強', to);

    expect(after[0].tags).toEqual(['学習', '健康']);
  });

  it('#2 # 付きの名前で、すでにあるタグにまとめることもできる', () => {
    const items = [makeItem('a', ['勉強', '学び'])];

    const after = renameTagInItems(items, '勉強', '＃学び');

    expect(after[0].tags).toEqual(['学び']);
  });

  it('#2 from を持たない項目は、同じオブジェクトのまま', () => {
    const items = [makeItem('a', ['勉強']), makeItem('b', ['散歩']), makeItem('c', [], done), makeItem('d', ['健康', '勉強'])];

    const after = renameTagInItems(items, '勉強', '学習');

    expect(after[1]).toBe(items[1]);
    expect(after[2]).toBe(items[2]);
    expect(after[0]).not.toBe(items[0]);
    expect(after[3]).not.toBe(items[3]);
  });

  it('#2 渡した配列と項目は変更しない', () => {
    const items = [makeItem('a', ['勉強', '学び']), makeItem('b', ['勉強']), makeItem('c', ['散歩'])];
    const copy = JSON.parse(JSON.stringify(items));

    renameTagInItems(items, '勉強', '学び');

    expect(items).toEqual(copy);
  });
});

describe('#3 removeTagFromItems（タグを外す）', () => {
  it('#3 その tag を持つすべての項目（完了した項目も）から外す。ほかのタグと並びはそのまま。項目は残る', () => {
    const items = [
      makeItem('a', ['散歩', '勉強', '健康']),
      makeItem('b', ['勉強'], done),
      makeItem('c', ['健康']),
    ];

    const after = removeTagFromItems(items, '勉強');

    expect(after).toEqual([
      makeItem('a', ['散歩', '健康']),
      makeItem('b', [], done),
      makeItem('c', ['健康']),
    ]);
  });

  it('#3 その tag を持たない項目は、同じオブジェクトのまま', () => {
    const items = [makeItem('a', ['勉強']), makeItem('b', ['散歩']), makeItem('c', [])];

    const after = removeTagFromItems(items, '勉強');

    expect(after[0]).not.toBe(items[0]);
    expect(after[1]).toBe(items[1]);
    expect(after[2]).toBe(items[2]);
  });

  it('#3 どの項目にも無いタグなら、項目はすべてそのまま', () => {
    const items = [makeItem('a', ['勉強']), makeItem('b', ['散歩'])];

    const after = removeTagFromItems(items, '料理');

    expect(after).toEqual([makeItem('a', ['勉強']), makeItem('b', ['散歩'])]);
    expect(after[0]).toBe(items[0]);
    expect(after[1]).toBe(items[1]);
  });

  it('#3 渡した配列と項目は変更しない', () => {
    const items = [makeItem('a', ['勉強', '健康']), makeItem('b', ['散歩'])];
    const copy = JSON.parse(JSON.stringify(items));

    removeTagFromItems(items, '勉強');

    expect(items).toEqual(copy);
  });
});

describe('#3 renameInList（最近のタグ・お気に入りの中で名前を変える）', () => {
  it('#3 from を to にする。並びはそのまま', () => {
    expect(renameInList(['散歩会', '勉強', '写真'], '勉強', '学習')).toEqual(['散歩会', '学習', '写真']);
    expect(renameInList(['勉強', '写真'], '勉強', '学習')).toEqual(['学習', '写真']);
    expect(renameInList(['写真', '勉強'], '勉強', '学習')).toEqual(['写真', '学習']);
  });

  it('#3 to がすでにあれば、from を取り除くだけ（重なりを作らない）。to の位置はそのまま', () => {
    expect(renameInList(['散歩会', '勉強', '学習'], '勉強', '学習')).toEqual(['散歩会', '学習']);
    expect(renameInList(['学習', '散歩会', '勉強'], '勉強', '学習')).toEqual(['学習', '散歩会']);
    expect(renameInList(['勉強', '学習'], '勉強', '学習')).toEqual(['学習']);
  });

  it('#3 from が無ければ、中身はそのまま', () => {
    expect(renameInList(['散歩会', '写真'], '勉強', '学習')).toEqual(['散歩会', '写真']);
    expect(renameInList([], '勉強', '学習')).toEqual([]);
  });

  it('#3 渡した配列は変更しない', () => {
    const list = ['散歩会', '勉強', '学習'];

    renameInList(list, '勉強', '学習');

    expect(list).toEqual(['散歩会', '勉強', '学習']);
  });
});

describe('#5 お気に入りの上限', () => {
  it('#5 MAX_FAVORITE_TAGS は 5', () => {
    expect(MAX_FAVORITE_TAGS).toBe(5);
  });
});
