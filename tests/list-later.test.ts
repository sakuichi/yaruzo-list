import { describe, it, expect } from 'vitest';
import { queryItems, type Section } from '../src/domain/listQuery';
import type { Area, Item, Size } from '../src/domain/types';

// 設計案 11：段階4-1 平日・休日（要件 W-3）。承認済みテスト項目 #2。
// 今日に合わない項目は items から外して later に入れる。区分の見出しの件数＝items の数（合う項目だけ）。

type When = Item['when'];

function iso(month: number, day: number, hour = 9): string {
  return new Date(2026, month - 1, day, hour, 0, 0).toISOString();
}

function makeItem(id: string, size: Size, when: When, createdAt: string, over: Partial<Item> = {}): Item {
  const area: Area = 'private';
  return { id, title: id, tags: [], area, size, active: true, createdAt, when, ...over };
}

const idsOf = (list: Item[]) => list.map((i) => i.id);
const summary = (sections: Section[]) =>
  sections.map((s) => ({ size: s.size, items: idsOf(s.items), later: idsOf(s.later) }));

// 5分：いつでも・平日・休日 を1つずつ、時間あり：いつでも・平日・休日 を1つずつ
const mixed: Item[] = [
  makeItem('s-any', 'short', 'any', iso(11, 1)),
  makeItem('s-wd', 'short', 'weekday', iso(11, 2)),
  makeItem('s-hd', 'short', 'holiday', iso(11, 3)),
  makeItem('l-any', 'long', 'any', iso(11, 4)),
  makeItem('l-wd', 'long', 'weekday', iso(11, 5)),
  makeItem('l-hd', 'long', 'holiday', iso(11, 6)),
];

describe('#2 queryItems：今日に合う／合わないで分ける（時間順）', () => {
  it('#2 平日には「休日」の項目が later に入り、「いつでも」「平日」は items に残る', () => {
    const result = queryItems(mixed, { area: 'all', sizeFilter: 'all', sort: 'size', today: 'weekday' });
    expect(summary(result)).toEqual([
      { size: 'short', items: ['s-wd', 's-any'], later: ['s-hd'] },
      { size: 'long', items: ['l-wd', 'l-any'], later: ['l-hd'] },
    ]);
  });

  it('#2 休日には「平日」の項目が later に入り、「いつでも」「休日」は items に残る', () => {
    const result = queryItems(mixed, { area: 'all', sizeFilter: 'all', sort: 'size', today: 'holiday' });
    expect(summary(result)).toEqual([
      { size: 'short', items: ['s-hd', 's-any'], later: ['s-wd'] },
      { size: 'long', items: ['l-hd', 'l-any'], later: ['l-wd'] },
    ]);
  });

  it('#2 today を渡さないときは later は [] で、全部 items（従来どおり）', () => {
    const result = queryItems(mixed, { area: 'all', sizeFilter: 'all', sort: 'size' });
    expect(summary(result)).toEqual([
      { size: 'short', items: ['s-hd', 's-wd', 's-any'], later: [] },
      { size: 'long', items: ['l-hd', 'l-wd', 'l-any'], later: [] },
    ]);
  });

  it('#2 見出しの件数（items の数）は合う項目だけ：平日なら 5分 2件・時間あり 2件、合わない項目は 1件ずつ', () => {
    const result = queryItems(mixed, { area: 'all', sizeFilter: 'all', sort: 'size', today: 'weekday' });
    expect(result.map((s) => s.items.length)).toEqual([2, 2]);
    expect(result.map((s) => s.later.length)).toEqual([1, 1]);
  });

  it('#2 合う項目が0件で合わない項目だけの区分も、区分は残り items=[]・later に入る', () => {
    const items = [makeItem('s-any', 'short', 'any', iso(11, 1)), makeItem('l-hd', 'long', 'holiday', iso(11, 2))];
    const result = queryItems(items, { area: 'all', sizeFilter: 'all', sort: 'size', today: 'weekday' });
    expect(summary(result)).toEqual([
      { size: 'short', items: ['s-any'], later: [] },
      { size: 'long', items: [], later: ['l-hd'] },
    ]);
  });

  it('#2 sizeFilter=short のときは区分は short の1つだけで、その中で分ける', () => {
    const result = queryItems(mixed, { area: 'all', sizeFilter: 'short', sort: 'size', today: 'holiday' });
    expect(summary(result)).toEqual([{ size: 'short', items: ['s-hd', 's-any'], later: ['s-wd'] }]);
  });

  it('#2 later の中の並び：まだやっていない項目を登録の新しい順 → またやるで完了した項目を最近やったものほど下', () => {
    const items = [
      makeItem('old', 'short', 'holiday', iso(11, 1)),
      makeItem('new', 'short', 'holiday', iso(11, 3)),
      makeItem('done-recent', 'short', 'holiday', iso(11, 2), { lastDoneAt: iso(11, 20), lastCompleteKind: 'repeat' }),
      makeItem('done-old', 'short', 'holiday', iso(11, 4), { lastDoneAt: iso(11, 10), lastCompleteKind: 'repeat' }),
      makeItem('any', 'short', 'any', iso(11, 5)),
    ];
    const result = queryItems(items, { area: 'all', sizeFilter: 'all', sort: 'size', today: 'weekday' });
    expect(result[0].size).toBe('short');
    expect(idsOf(result[0].items)).toEqual(['any']);
    expect(idsOf(result[0].later)).toEqual(['new', 'old', 'done-old', 'done-recent']);
  });
});

describe('#2 queryItems：今日に合う／合わないで分ける（登録順）', () => {
  it('#2 sort=created では区分は size=null の1つで、平日には「休日」の項目が later に（どちらも登録の新しい順）', () => {
    const result = queryItems(mixed, { area: 'all', sizeFilter: 'all', sort: 'created', today: 'weekday' });
    expect(summary(result)).toEqual([{ size: null, items: ['l-wd', 'l-any', 's-wd', 's-any'], later: ['l-hd', 's-hd'] }]);
  });

  it('#2 sort=created で休日には「平日」の項目が later に', () => {
    const result = queryItems(mixed, { area: 'all', sizeFilter: 'all', sort: 'created', today: 'holiday' });
    expect(summary(result)).toEqual([{ size: null, items: ['l-hd', 'l-any', 's-hd', 's-any'], later: ['l-wd', 's-wd'] }]);
  });

  it('#2 sort=created で today を渡さないときは later は []', () => {
    const result = queryItems(mixed, { area: 'all', sizeFilter: 'all', sort: 'created' });
    expect(summary(result)).toEqual([{ size: null, items: ['l-hd', 'l-wd', 'l-any', 's-hd', 's-wd', 's-any'], later: [] }]);
  });
});
