import { describe, it, expect } from 'vitest';
import { queryItems, type Section } from '../src/domain/listQuery';
import { omakaseCandidates } from '../src/domain/omakase';
import type { Daypart } from '../src/domain/daypart';
import type { Item, Size } from '../src/domain/types';

// 設計 45：今の時間帯のやることを上に寄せる（決めごと A1・B1）。承認済みテスト項目 #1〜#5。
// q.daypart を渡したとき、items の中の並びだけが変わる（later・otherTime は今までどおり）。
// - 時間順（sort='size'）：区分ごとに
//   [まだやっていない・今の時間帯の項目（登録の新しい順）]
//   → [まだやっていない・いつでもの項目（登録の新しい順）]
//   → [またやるで済んだ項目（時間帯に関係なく lastDoneAt の古い順＝最近やったほど下）]（B1）
// - 登録順（sort='created'）：[今の時間帯の項目（新しい順）] → [いつでもの項目（新しい順）]（A1）
// - q.daypart を渡さないときは今までと同じ並び。

type When = Item['when'];

function iso(month: number, day: number, hour = 9): string {
  return new Date(2026, month - 1, day, hour, 0, 0).toISOString();
}

function makeItem(id: string, size: Size, when: When, daypart: Daypart | undefined, createdAt: string, over: Partial<Item> = {}): Item {
  const item: Item = { id, title: id, tags: [], area: 'private', size, active: true, createdAt, when, ...over };
  if (daypart !== undefined) item.daypart = daypart;
  return item;
}

/** またやるで済ませた印（lastDoneAt と lastCompleteKind='repeat'） */
const doneAt = (lastDoneAt: string): Partial<Item> => ({ lastDoneAt, lastCompleteKind: 'repeat' });

const idsOf = (list: Item[]) => list.map((i) => i.id);
const summary = (sections: Section[]) =>
  sections.map((s) => ({ size: s.size, items: idsOf(s.items), later: idsOf(s.later), otherTime: idsOf(s.otherTime) }));

// id の付け方：s-/l- は区分、any はいつでも（時間帯なし）、am/noon/pm は時間帯、wd/hd は平日／休日、
// new/old は登録の新旧。いつでもの項目のほうを新しく登録しておく（新しい順だけなら上に来てしまう）。
const PLAIN: Item[] = [
  makeItem('s-am-old', 'short', 'any', 'morning', iso(11, 1)),
  makeItem('s-any-old', 'short', 'any', undefined, iso(11, 2)),
  makeItem('s-am-new', 'short', 'any', 'morning', iso(11, 3)),
  makeItem('s-wd-am', 'short', 'weekday', 'morning', iso(11, 4)),
  makeItem('s-pm', 'short', 'any', 'night', iso(11, 5)),
  makeItem('s-any-new', 'short', 'any', undefined, iso(11, 6)),
  makeItem('s-pm-new', 'short', 'any', 'night', iso(11, 7)),
  makeItem('l-pm', 'long', 'any', 'night', iso(11, 8)),
  makeItem('l-am', 'long', 'any', 'morning', iso(11, 9)),
  makeItem('l-any', 'long', 'any', undefined, iso(11, 10)),
];

describe('#1 時間順：まだやっていない項目は、今の時間帯の項目が区分の上、その下にいつでも（45章）', () => {
  it('#1 平日の朝：朝の項目（新しい順）→ いつでもの項目（新しい順）。いつでもの方が新しくても下。夜の項目は otherTime のまま', () => {
    const result = queryItems(PLAIN, { area: 'all', sizeFilter: 'all', sort: 'size', today: 'weekday', daypart: 'morning' });
    expect(summary(result)).toEqual([
      { size: 'short', items: ['s-wd-am', 's-am-new', 's-am-old', 's-any-new', 's-any-old'], later: [], otherTime: ['s-pm-new', 's-pm'] },
      { size: 'long', items: ['l-am', 'l-any'], later: [], otherTime: ['l-pm'] },
    ]);
  });

  it('#1 平日の夜：夜の項目（新しい順）→ いつでもの項目（新しい順）。朝の項目は otherTime のまま', () => {
    const result = queryItems(PLAIN, { area: 'all', sizeFilter: 'all', sort: 'size', today: 'weekday', daypart: 'night' });
    expect(summary(result)).toEqual([
      { size: 'short', items: ['s-pm-new', 's-pm', 's-any-new', 's-any-old'], later: [], otherTime: ['s-wd-am', 's-am-new', 's-am-old'] },
      { size: 'long', items: ['l-pm', 'l-any'], later: [], otherTime: ['l-am'] },
    ]);
  });

  it('#1 today を渡さず daypart だけ渡すときも、今の時間帯の項目（休日の項目も含む）が上、その下にいつでも', () => {
    const items = [
      makeItem('hd-any', 'short', 'holiday', undefined, iso(11, 4)),
      makeItem('hd-am', 'short', 'holiday', 'morning', iso(11, 1)),
      makeItem('am', 'short', 'any', 'morning', iso(11, 2)),
      makeItem('any', 'short', 'any', undefined, iso(11, 3)),
    ];
    const result = queryItems(items, { area: 'all', sizeFilter: 'short', sort: 'size', daypart: 'morning' });
    expect(summary(result)).toEqual([{ size: 'short', items: ['am', 'hd-am', 'hd-any', 'any'], later: [], otherTime: [] }]);
  });
});

describe('#2 （B1）時間順：またやるで済んだ項目は、時間帯に関係なく区分の下（最近やったものほど下）', () => {
  // 今の時間帯（朝）の済んだ項目・いつでもの済んだ項目・まだやっていない項目を混ぜる
  const ITEMS: Item[] = [
    makeItem('am-todo', 'short', 'any', 'morning', iso(11, 1)),
    makeItem('any-done-old', 'short', 'any', undefined, iso(11, 2), doneAt(iso(11, 10))),
    makeItem('any-todo', 'short', 'any', undefined, iso(11, 5)),
    makeItem('am-done-recent', 'short', 'any', 'morning', iso(11, 6), doneAt(iso(11, 20))),
    makeItem('am-done-old', 'short', 'any', 'morning', iso(11, 7), doneAt(iso(11, 15))),
    makeItem('pm-done', 'short', 'any', 'night', iso(11, 8), doneAt(iso(11, 12))),
  ];

  it('#2 平日の朝：まだやっていない朝 → まだやっていないいつでも → 済んだ項目を lastDoneAt の古い順（朝もいつでもも混ぜて）', () => {
    const result = queryItems(ITEMS, { area: 'all', sizeFilter: 'short', sort: 'size', today: 'weekday', daypart: 'morning' });
    expect(summary(result)).toEqual([
      { size: 'short', items: ['am-todo', 'any-todo', 'any-done-old', 'am-done-old', 'am-done-recent'], later: [], otherTime: ['pm-done'] },
    ]);
  });

  it('#2 今の時間帯（朝）の済んだ項目は、いつでもの未完了より下にある', () => {
    const ids = idsOf(queryItems(ITEMS, { area: 'all', sizeFilter: 'short', sort: 'size', today: 'weekday', daypart: 'morning' })[0].items);
    expect(ids.indexOf('any-todo')).toBe(1);
    expect(ids.indexOf('am-done-old')).toBe(3);
    expect(ids.indexOf('am-done-recent')).toBe(4);
  });
});

describe('#3 （A1）登録順：今の時間帯の項目が上、その下にいつでも（それぞれ新しい順）', () => {
  it('#3 平日の朝：区分は size=null の1つで、朝の項目（新しい順）→ いつでもの項目（新しい順）。夜の項目は otherTime のまま', () => {
    const result = queryItems(PLAIN, { area: 'all', sizeFilter: 'all', sort: 'created', today: 'weekday', daypart: 'morning' });
    expect(summary(result)).toEqual([
      {
        size: null,
        items: ['l-am', 's-wd-am', 's-am-new', 's-am-old', 'l-any', 's-any-new', 's-any-old'],
        later: [],
        otherTime: ['l-pm', 's-pm-new', 's-pm'],
      },
    ]);
  });

  it('#3 平日の夜：夜の項目（新しい順）→ いつでもの項目（新しい順）', () => {
    const result = queryItems(PLAIN, { area: 'all', sizeFilter: 'all', sort: 'created', today: 'weekday', daypart: 'night' });
    expect(summary(result)).toEqual([
      {
        size: null,
        items: ['l-pm', 's-pm-new', 's-pm', 'l-any', 's-any-new', 's-any-old'],
        later: [],
        otherTime: ['l-am', 's-wd-am', 's-am-new', 's-am-old'],
      },
    ]);
  });
});

describe('#4 時間帯を渡さないとき・時間帯を決めた項目が無いときは、今までと同じ並び', () => {
  // 済んだ項目も混ぜる（今まで：まだやっていない項目を登録の新しい順 → 済んだ項目を最近やったものほど下）
  const WITH_DONE: Item[] = [
    ...PLAIN,
    makeItem('s-am-done', 'short', 'any', 'morning', iso(11, 11), doneAt(iso(11, 20))),
    makeItem('s-any-done', 'short', 'any', undefined, iso(11, 12), doneAt(iso(11, 15))),
  ];

  it('#4 時間順で daypart を渡さないとき：時間帯に関係なく、まだやっていない項目を登録の新しい順 → 済んだ項目を最近やったものほど下', () => {
    const result = queryItems(WITH_DONE, { area: 'all', sizeFilter: 'all', sort: 'size', today: 'weekday' });
    expect(summary(result)).toEqual([
      {
        size: 'short',
        items: ['s-pm-new', 's-any-new', 's-pm', 's-wd-am', 's-am-new', 's-any-old', 's-am-old', 's-any-done', 's-am-done'],
        later: [],
        otherTime: [],
      },
      { size: 'long', items: ['l-any', 'l-am', 'l-pm'], later: [], otherTime: [] },
    ]);
  });

  it('#4 登録順で daypart を渡さないとき：時間帯に関係なく登録の新しい順', () => {
    const result = queryItems(WITH_DONE, { area: 'all', sizeFilter: 'all', sort: 'created', today: 'weekday' });
    expect(summary(result)).toEqual([
      {
        size: null,
        items: ['s-any-done', 's-am-done', 'l-any', 'l-am', 'l-pm', 's-pm-new', 's-any-new', 's-pm', 's-wd-am', 's-am-new', 's-any-old', 's-am-old'],
        later: [],
        otherTime: [],
      },
    ]);
  });

  // 時間帯を決めた項目が1つも無い（どれもいつでも）
  const NO_DAYPART: Item[] = [
    makeItem('a-old', 'short', 'any', undefined, iso(11, 1)),
    makeItem('a-done-recent', 'short', 'any', undefined, iso(11, 2), doneAt(iso(11, 20))),
    makeItem('a-new', 'short', 'any', undefined, iso(11, 3)),
    makeItem('a-done-old', 'short', 'any', undefined, iso(11, 4), doneAt(iso(11, 10))),
    makeItem('a-mid', 'short', 'any', undefined, iso(11, 2, 12)),
    makeItem('l-a', 'long', 'any', undefined, iso(11, 5)),
  ];

  it('#4 時間順で daypart を渡しても、時間帯を決めた項目が無ければ今までと同じ並び', () => {
    const result = queryItems(NO_DAYPART, { area: 'all', sizeFilter: 'all', sort: 'size', today: 'weekday', daypart: 'morning' });
    expect(summary(result)).toEqual([
      { size: 'short', items: ['a-new', 'a-mid', 'a-old', 'a-done-old', 'a-done-recent'], later: [], otherTime: [] },
      { size: 'long', items: ['l-a'], later: [], otherTime: [] },
    ]);
  });

  it('#4 登録順で daypart を渡しても、時間帯を決めた項目が無ければ今までと同じ並び（登録の新しい順）', () => {
    const result = queryItems(NO_DAYPART, { area: 'all', sizeFilter: 'all', sort: 'created', today: 'weekday', daypart: 'night' });
    expect(summary(result)).toEqual([
      { size: null, items: ['l-a', 'a-done-old', 'a-new', 'a-mid', 'a-done-recent', 'a-old'], later: [], otherTime: [] },
    ]);
  });
});

describe('#5 later・otherTime の中身と並び、おまかせの候補は変わらない', () => {
  // later（休日の項目）・otherTime（夜の項目）に、今の時間帯の項目・いつでもの項目・済んだ項目を混ぜる。
  // どちらの中も今までどおり：時間順はまだやっていない項目を登録の新しい順 → 済んだ項目を最近やったものほど下、登録順は登録の新しい順。
  const ITEMS: Item[] = [
    makeItem('any', 'short', 'any', undefined, iso(11, 1)),
    makeItem('hd-am', 'short', 'holiday', 'morning', iso(11, 2)),
    makeItem('hd-any', 'short', 'holiday', undefined, iso(11, 3)),
    makeItem('hd-pm', 'short', 'holiday', 'night', iso(11, 4)),
    makeItem('hd-am-done', 'short', 'holiday', 'morning', iso(11, 5), doneAt(iso(11, 20))),
    makeItem('hd-any-done', 'short', 'holiday', undefined, iso(11, 6), doneAt(iso(11, 10))),
    makeItem('pm-old', 'short', 'any', 'night', iso(11, 7)),
    makeItem('pm-new', 'short', 'any', 'night', iso(11, 8)),
    makeItem('pm-done', 'short', 'any', 'night', iso(11, 9), doneAt(iso(11, 15))),
    makeItem('am', 'short', 'any', 'morning', iso(11, 1, 12)),
  ];

  it('#5 時間順（平日の朝）：later は休日の項目をまだやっていない新しい順 → 済んだ項目を最近やったほど下（朝を上に寄せない）。otherTime も今までどおり', () => {
    const result = queryItems(ITEMS, { area: 'all', sizeFilter: 'short', sort: 'size', today: 'weekday', daypart: 'morning' });
    expect(summary(result)).toEqual([
      {
        size: 'short',
        items: ['am', 'any'],
        later: ['hd-pm', 'hd-any', 'hd-am', 'hd-any-done', 'hd-am-done'],
        otherTime: ['pm-new', 'pm-old', 'pm-done'],
      },
    ]);
  });

  it('#5 登録順（平日の朝）：later・otherTime は登録の新しい順のまま（朝を上に寄せない）', () => {
    const result = queryItems(ITEMS, { area: 'all', sizeFilter: 'short', sort: 'created', today: 'weekday', daypart: 'morning' });
    expect(summary(result)).toEqual([
      {
        size: null,
        items: ['am', 'any'],
        later: ['hd-any-done', 'hd-am-done', 'hd-pm', 'hd-any', 'hd-am'],
        otherTime: ['pm-done', 'pm-new', 'pm-old'],
      },
    ]);
  });

  it('#5 おまかせの候補は、今までどおり一覧の items に出ている項目（中身は変わらない）', () => {
    const ids = omakaseCandidates(ITEMS, { area: 'all', sizeFilter: 'all', sort: 'size', today: 'weekday', daypart: 'morning' })
      .map((i) => i.id)
      .sort();
    expect(ids).toEqual(['am', 'any']);
  });
});
