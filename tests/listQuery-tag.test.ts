import { describe, it, expect } from 'vitest';
import { queryItems } from '../src/domain/listQuery';
import type { Area, Item, Size } from '../src/domain/types';

// 段階1-2 のテスト（承認済みテスト項目 #4：タグで絞り込み）

function iso(month: number, day: number): string {
  return new Date(2026, month - 1, day, 9, 0, 0).toISOString();
}

function makeItem(id: string, area: Area, size: Size, createdAt: string, tags: string[], over: Partial<Item> = {}): Item {
  return { id, title: id, tags, area, size, active: true, createdAt, when: 'any', ...over };
}

function ids(sections: { items: Item[] }[]): string[] {
  return sections.flatMap((s) => s.items.map((i) => i.id));
}

describe('queryItems：タグで絞り込み', () => {
  const items: Item[] = [
    makeItem('w-sanpo', 'work', 'short', iso(11, 1), ['さんぽ']),
    makeItem('p-sanpo', 'private', 'long', iso(11, 2), ['読書', 'さんぽ']),
    makeItem('p-dokusho', 'private', 'short', iso(11, 3), ['読書']),
    makeItem('p-none', 'private', 'short', iso(11, 4), []),
    makeItem('p-sanpo-done', 'private', 'short', iso(11, 5), ['さんぽ'], { active: false, lastDoneAt: iso(11, 6), lastCompleteKind: 'once' }),
  ];

  it('#4 tag を指定すると、そのタグを持つ有効な項目だけが出る', () => {
    const result = queryItems(items, { area: 'all', sizeFilter: 'all', sort: 'created', tag: 'さんぽ' });
    expect(ids(result)).toEqual(['p-sanpo', 'w-sanpo']);
  });

  it('#4 sort=size でも、各区分の中がそのタグの項目だけになる', () => {
    const result = queryItems(items, { area: 'all', sizeFilter: 'all', sort: 'size', tag: '読書' });
    expect(result.map((s) => s.size)).toEqual(['short', 'long']);
    expect(result[0].items.map((i) => i.id)).toEqual(['p-dokusho']);
    expect(result[1].items.map((i) => i.id)).toEqual(['p-sanpo']);
  });

  it('#4 分野・時間区分の絞り込みと組み合わせて効く', () => {
    expect(ids(queryItems(items, { area: 'private', sizeFilter: 'all', sort: 'created', tag: 'さんぽ' }))).toEqual(['p-sanpo']);
    expect(ids(queryItems(items, { area: 'all', sizeFilter: 'short', sort: 'created', tag: 'さんぽ' }))).toEqual(['w-sanpo']);
  });

  it('#4 tag を指定しなければ（解除すると）タグで絞り込まない', () => {
    const result = queryItems(items, { area: 'all', sizeFilter: 'all', sort: 'created' });
    expect(ids(result)).toEqual(['p-none', 'p-dokusho', 'p-sanpo', 'w-sanpo']);
  });

  it('#4 どの項目も持っていないタグを指定すると何も出ない', () => {
    const result = queryItems(items, { area: 'all', sizeFilter: 'all', sort: 'created', tag: '料理' });
    expect(ids(result)).toEqual([]);
  });
});
