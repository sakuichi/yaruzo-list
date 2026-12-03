import { describe, it, expect } from 'vitest';
import { queryItems, type Section } from '../src/domain/listQuery';
import { omakaseCandidates } from '../src/domain/omakase';
import type { Daypart } from '../src/domain/daypart';
import type { Item, Size } from '../src/domain/types';

// 設計 40：時間帯（朝・昼・夜）。承認済みテスト項目 #4（絞り込み）・#5（おまかせ）。
// 振り分け：今日（平日／休日）に合わない → later（時間帯のずれは関係なく later）。
//           それ以外で、時間帯があって今の時間帯と違う → otherTime。それ以外 → items。
// 並び順は items・later と同じ規則（区分内は orderInSection、sort='created' は登録の新しい順）。
// ただし items だけは、45章で今の時間帯の項目をいつでもの項目より上に寄せる（tests/daypart-first.test.ts）。

type When = Item['when'];

function iso(month: number, day: number, hour = 9): string {
  return new Date(2026, month - 1, day, hour, 0, 0).toISOString();
}

function makeItem(id: string, size: Size, when: When, daypart: Daypart | undefined, createdAt: string, over: Partial<Item> = {}): Item {
  const item: Item = { id, title: id, tags: [], area: 'private', size, active: true, createdAt, when, ...over };
  if (daypart !== undefined) item.daypart = daypart;
  return item;
}

const idsOf = (list: Item[]) => list.map((i) => i.id);
const summary = (sections: Section[]) =>
  sections.map((s) => ({ size: s.size, items: idsOf(s.items), later: idsOf(s.later), otherTime: idsOf(s.otherTime) }));

// id の付け方：s-/l- は区分、any/wd/hd は平日／休日、am/noon/pm は時間帯（無ければいつでも）
const mixed: Item[] = [
  makeItem('s-any', 'short', 'any', undefined, iso(11, 1)),
  makeItem('s-am', 'short', 'any', 'morning', iso(11, 2)),
  makeItem('s-pm', 'short', 'any', 'night', iso(11, 3)),
  makeItem('s-wd-am', 'short', 'weekday', 'morning', iso(11, 4)),
  makeItem('s-wd-pm', 'short', 'weekday', 'night', iso(11, 5)),
  makeItem('s-hd-pm', 'short', 'holiday', 'night', iso(11, 6)),
  makeItem('s-hd-am', 'short', 'holiday', 'morning', iso(11, 7)),
  makeItem('s-hd', 'short', 'holiday', undefined, iso(11, 8)),
  makeItem('l-any', 'long', 'any', undefined, iso(11, 9)),
  makeItem('l-noon', 'long', 'any', 'noon', iso(11, 10)),
  makeItem('l-hd-noon', 'long', 'holiday', 'noon', iso(11, 11)),
];

describe('#4 queryItems：時間帯だけずれた項目は otherTime、平日／休日がずれた項目は later（時間順）', () => {
  it('#4 平日の朝：時間帯だけずれた項目は otherTime、休日の項目は時間帯に関係なく later、両方合う・いつでもは items', () => {
    const result = queryItems(mixed, { area: 'all', sizeFilter: 'all', sort: 'size', today: 'weekday', daypart: 'morning' });
    expect(summary(result)).toEqual([
      { size: 'short', items: ['s-wd-am', 's-am', 's-any'], later: ['s-hd', 's-hd-am', 's-hd-pm'], otherTime: ['s-wd-pm', 's-pm'] },
      { size: 'long', items: ['l-any'], later: ['l-hd-noon'], otherTime: ['l-noon'] },
    ]);
  });

  it('#4 平日の夜：夜の項目が items に、朝の項目が otherTime に入る', () => {
    const result = queryItems(mixed, { area: 'all', sizeFilter: 'all', sort: 'size', today: 'weekday', daypart: 'night' });
    expect(summary(result)).toEqual([
      { size: 'short', items: ['s-wd-pm', 's-pm', 's-any'], later: ['s-hd', 's-hd-am', 's-hd-pm'], otherTime: ['s-wd-am', 's-am'] },
      { size: 'long', items: ['l-any'], later: ['l-hd-noon'], otherTime: ['l-noon'] },
    ]);
  });

  it('#4 休日の昼：平日の項目は later、休日・いつでもで時間帯がずれた項目は otherTime', () => {
    const result = queryItems(mixed, { area: 'all', sizeFilter: 'all', sort: 'size', today: 'holiday', daypart: 'noon' });
    expect(summary(result)).toEqual([
      { size: 'short', items: ['s-hd', 's-any'], later: ['s-wd-pm', 's-wd-am'], otherTime: ['s-hd-am', 's-hd-pm', 's-pm', 's-am'] },
      { size: 'long', items: ['l-hd-noon', 'l-noon', 'l-any'], later: [], otherTime: [] },
    ]);
  });

  it('#4 daypart を渡さないときは otherTime は [] で、時間帯は見ない（平日／休日だけで分ける）', () => {
    const result = queryItems(mixed, { area: 'all', sizeFilter: 'all', sort: 'size', today: 'weekday' });
    expect(summary(result)).toEqual([
      { size: 'short', items: ['s-wd-pm', 's-wd-am', 's-pm', 's-am', 's-any'], later: ['s-hd', 's-hd-am', 's-hd-pm'], otherTime: [] },
      { size: 'long', items: ['l-noon', 'l-any'], later: ['l-hd-noon'], otherTime: [] },
    ]);
  });

  it('#4 today を渡さず daypart だけ渡すときは later は [] で、時間帯だけで分ける（items の並びは45章：今の時間帯の項目が上）', () => {
    const result = queryItems(mixed, { area: 'all', sizeFilter: 'all', sort: 'size', daypart: 'morning' });
    expect(summary(result)).toEqual([
      // 45章（2026-12-04 ユーザー承認）で items の並びだけ変更。変更前は ['s-hd', 's-hd-am', 's-wd-am', 's-am', 's-any']
      { size: 'short', items: ['s-hd-am', 's-wd-am', 's-am', 's-hd', 's-any'], later: [], otherTime: ['s-hd-pm', 's-wd-pm', 's-pm'] },
      { size: 'long', items: ['l-any'], later: [], otherTime: ['l-hd-noon', 'l-noon'] },
    ]);
  });

  it('#4 otherTime の中の並び：まだやっていない項目を登録の新しい順 → またやるで完了した項目を最近やったものほど下', () => {
    const items = [
      makeItem('old', 'short', 'any', 'night', iso(11, 1)),
      makeItem('new', 'short', 'any', 'night', iso(11, 3)),
      makeItem('done-recent', 'short', 'any', 'night', iso(11, 2), { lastDoneAt: iso(11, 20), lastCompleteKind: 'repeat' }),
      makeItem('done-old', 'short', 'any', 'night', iso(11, 4), { lastDoneAt: iso(11, 10), lastCompleteKind: 'repeat' }),
      makeItem('am', 'short', 'any', 'morning', iso(11, 5)),
    ];
    const result = queryItems(items, { area: 'all', sizeFilter: 'all', sort: 'size', today: 'weekday', daypart: 'morning' });
    expect(result[0].size).toBe('short');
    expect(idsOf(result[0].items)).toEqual(['am']);
    expect(idsOf(result[0].later)).toEqual([]);
    expect(idsOf(result[0].otherTime)).toEqual(['new', 'old', 'done-old', 'done-recent']);
  });
});

describe('#4 queryItems：時間帯で分ける（登録順）', () => {
  // 45章（決めごと A1・ユーザー承認済み）で items の期待値を変更：登録順でも今の時間帯（朝）の項目を上に寄せ、その下にいつでも（それぞれ新しい順）。
  // 変更前は items も登録の新しい順で ['l-any', 's-wd-am', 's-am', 's-any'] だった。later・otherTime は変えていない。
  it('#4 sort=created では区分は size=null の1つで、items は今の時間帯の項目が上（45章 A1）、later・otherTime は登録の新しい順', () => {
    const result = queryItems(mixed, { area: 'all', sizeFilter: 'all', sort: 'created', today: 'weekday', daypart: 'morning' });
    expect(summary(result)).toEqual([
      {
        size: null,
        items: ['s-wd-am', 's-am', 'l-any', 's-any'],
        later: ['l-hd-noon', 's-hd', 's-hd-am', 's-hd-pm'],
        otherTime: ['l-noon', 's-wd-pm', 's-pm'],
      },
    ]);
  });
});

// ---- #5 おまかせ ----

const OMAKASE_ITEMS: Item[] = [
  makeItem('any', 'short', 'any', undefined, iso(11, 1)),
  makeItem('am', 'short', 'any', 'morning', iso(11, 2)),
  makeItem('pm', 'long', 'any', 'night', iso(11, 3)),
  makeItem('wd-pm', 'short', 'weekday', 'night', iso(11, 4)),
  makeItem('hd-am', 'short', 'holiday', 'morning', iso(11, 5)),
];
const base = { area: 'all' as const, sizeFilter: 'all' as const, sort: 'size' as const };
const sortedIds = (list: Item[]) => list.map((i) => i.id).sort();

describe('#5 omakaseCandidates：時間帯がずれた項目は候補に入らない', () => {
  it('#5 平日の朝：夜の項目（いつでも・夜／平日・夜）は入らない。休日の項目も入らない', () => {
    expect(sortedIds(omakaseCandidates(OMAKASE_ITEMS, { ...base, today: 'weekday', daypart: 'morning' }))).toEqual(['am', 'any']);
  });

  it('#5 平日の夜：朝の項目は入らず、夜の項目といつでもの項目が入る', () => {
    expect(sortedIds(omakaseCandidates(OMAKASE_ITEMS, { ...base, today: 'weekday', daypart: 'night' }))).toEqual(['any', 'pm', 'wd-pm']);
  });

  it('#5 平日の昼：時間帯の付いた項目はどれも入らず、いつでもの項目だけ', () => {
    expect(sortedIds(omakaseCandidates(OMAKASE_ITEMS, { ...base, today: 'weekday', daypart: 'noon' }))).toEqual(['any']);
  });
});
