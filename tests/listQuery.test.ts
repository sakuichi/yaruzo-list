import { describe, it, expect } from 'vitest';
import { queryItems } from '../src/domain/listQuery';
import type { Area, Item, Size } from '../src/domain/types';

function iso(month: number, day: number): string {
  // month は 1始まりで書く
  return new Date(2026, month - 1, day, 9, 0, 0).toISOString();
}

function makeItem(id: string, area: Area, size: Size, createdAt: string, over: Partial<Item> = {}): Item {
  return {
    id,
    title: id,
    tags: [],
    area,
    size,
    active: true,
    createdAt,
    when: 'any',
    ...over,
  };
}

function ids(sections: { size: Size | null; items: Item[] }[]): string[] {
  return sections.flatMap((s) => s.items.map((i) => i.id));
}

describe('queryItems：絞り込み', () => {
  // #8
  const items: Item[] = [
    makeItem('ws', 'work', 'short', iso(11, 1)),
    makeItem('wl', 'work', 'long', iso(11, 2)),
    makeItem('ps', 'private', 'short', iso(11, 3)),
    makeItem('pl', 'private', 'long', iso(11, 4)),
    makeItem('ws-done', 'work', 'short', iso(11, 5), { active: false, lastDoneAt: iso(11, 6), lastCompleteKind: 'once' }),
    makeItem('pl-done', 'private', 'long', iso(11, 7), { active: false, lastDoneAt: iso(11, 8), lastCompleteKind: 'once' }),
  ];

  const cases: { area: 'all' | Area; sizeFilter: 'all' | Size; expected: string[] }[] = [
    { area: 'all', sizeFilter: 'all', expected: ['pl', 'ps', 'wl', 'ws'] },
    { area: 'all', sizeFilter: 'short', expected: ['ps', 'ws'] },
    { area: 'all', sizeFilter: 'long', expected: ['pl', 'wl'] },
    { area: 'work', sizeFilter: 'all', expected: ['wl', 'ws'] },
    { area: 'work', sizeFilter: 'short', expected: ['ws'] },
    { area: 'work', sizeFilter: 'long', expected: ['wl'] },
    { area: 'private', sizeFilter: 'all', expected: ['pl', 'ps'] },
    { area: 'private', sizeFilter: 'short', expected: ['ps'] },
    { area: 'private', sizeFilter: 'long', expected: ['pl'] },
  ];

  it.each(cases)('#8 area=$area sizeFilter=$sizeFilter で正しく絞り込まれ、active=false は出ない', ({ area, sizeFilter, expected }) => {
    // 並び順の検証は #9 で行うため、ここでは集合として比べる
    const result = queryItems(items, { area, sizeFilter, sort: 'created' });
    expect(ids(result).sort()).toEqual([...expected].sort());
  });

  it('#8 sort=size で sizeFilter=long のときはセクションが long の1つだけ', () => {
    const result = queryItems(items, { area: 'all', sizeFilter: 'long', sort: 'size' });
    expect(result.map((s) => s.size)).toEqual(['long']);
    expect(result[0].items.map((i) => i.id).sort()).toEqual(['pl', 'wl']);
  });

  it('#8 sort=size で sizeFilter=short のときはセクションが short の1つだけ', () => {
    const result = queryItems(items, { area: 'all', sizeFilter: 'short', sort: 'size' });
    expect(result.map((s) => s.size)).toEqual(['short']);
    expect(result[0].items.map((i) => i.id).sort()).toEqual(['ps', 'ws']);
  });
});

describe('queryItems：並び順', () => {
  // #9
  const items: Item[] = [
    makeItem('s1', 'work', 'short', iso(11, 1)),
    makeItem('s2', 'private', 'short', iso(11, 3)),
    makeItem('s3', 'work', 'short', iso(10, 1), { lastDoneAt: iso(11, 20), lastCompleteKind: 'repeat' }),
    makeItem('s4', 'private', 'short', iso(10, 2), { lastDoneAt: iso(11, 10), lastCompleteKind: 'repeat' }),
    makeItem('l1', 'work', 'long', iso(11, 2)),
    makeItem('l2', 'private', 'long', iso(11, 4), { lastDoneAt: iso(11, 15), lastCompleteKind: 'repeat' }),
    makeItem('l3', 'work', 'long', iso(11, 5)),
  ];

  it('#9 sort=size：short → long の順。各セクションは未実施を登録の新しい順、その後に実施済みを lastDoneAt の古い順', () => {
    const result = queryItems(items, { area: 'all', sizeFilter: 'all', sort: 'size' });
    expect(result.map((s) => s.size)).toEqual(['short', 'long']);
    expect(result[0].items.map((i) => i.id)).toEqual(['s2', 's1', 's4', 's3']);
    expect(result[1].items.map((i) => i.id)).toEqual(['l3', 'l1', 'l2']);
  });

  it('#9 sort=size：該当が無い区分も空のセクションとして返す', () => {
    const onlyLong = items.filter((i) => i.size === 'long');
    const result = queryItems(onlyLong, { area: 'all', sizeFilter: 'all', sort: 'size' });
    expect(result).toHaveLength(2);
    expect(result[0]).toEqual({ size: 'short', items: [], later: [], otherTime: [] });
    expect(result[1].size).toBe('long');
    expect(result[1].items.map((i) => i.id)).toEqual(['l3', 'l1', 'l2']);
  });

  it('#9 sort=created：セクション1つ（size=null）に全区分を登録の新しい順', () => {
    const result = queryItems(items, { area: 'all', sizeFilter: 'all', sort: 'created' });
    expect(result).toHaveLength(1);
    expect(result[0].size).toBeNull();
    expect(result[0].items.map((i) => i.id)).toEqual(['l3', 'l2', 's2', 'l1', 's1', 's4', 's3']);
  });
});
