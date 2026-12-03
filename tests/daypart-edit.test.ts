import { describe, it, expect } from 'vitest';
import { editItem, type ItemPatch } from '../src/domain/items';
import type { Daypart } from '../src/domain/daypart';
import type { Item } from '../src/domain/types';

// 設計 40：時間帯（朝・昼・夜）。承認済みテスト項目 #3（編集）。
// patch.daypart：'morning'|'noon'|'night' ならその値を付ける、'any' なら欄を消す、undefined や変な値なら変えない。
// ほかの欄（when など）は変えない。

function makeItem(over: Partial<Item> = {}): Item {
  return {
    id: 'a',
    title: '本を読む',
    tags: ['読書'],
    url: 'https://example.com/a',
    memo: '駅前の本屋で',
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

describe('#3 editItem：時間帯を付ける・消す', () => {
  it.each<Daypart>(['morning', 'noon', 'night'])('#3 時間帯の無い項目に %s を付けると daypart が付き、ほかの欄は変わらない', (daypart) => {
    const after = editItem([makeItem()], 'a', { daypart });
    expect(after).toEqual([makeItem({ daypart })]);
    expect(after[0].daypart).toBe(daypart);
  });

  it('#3 朝の項目を夜に変えられる', () => {
    const after = editItem([makeItem({ daypart: 'morning' })], 'a', { daypart: 'night' });
    expect(after).toEqual([makeItem({ daypart: 'night' })]);
  });

  it('#3 「いつでも」にすると daypart の欄が消え、ほかの欄は変わらない', () => {
    const after = editItem([makeItem({ daypart: 'night' })], 'a', { daypart: 'any' });
    expect(after).toEqual([makeItem()]);
    expect(after[0]).not.toHaveProperty('daypart');
  });

  it('#3 ほかの項目と、元の配列は変わらない', () => {
    const before: Item[] = [makeItem(), makeItem({ id: 'b', title: '別の項目', daypart: 'noon' })];
    const after = editItem(before, 'a', { daypart: 'morning' });
    expect(after).toEqual([makeItem({ daypart: 'morning' }), makeItem({ id: 'b', title: '別の項目', daypart: 'noon' })]);
    expect(before).toEqual([makeItem(), makeItem({ id: 'b', title: '別の項目', daypart: 'noon' })]);
  });
});

describe('#3 editItem：変な値・undefined は無視する', () => {
  it.each<[string, unknown]>([
    ['undefined', undefined],
    ['想定外の文字列 evening', 'evening'],
    ['大文字 Morning', 'Morning'],
    ['空文字', ''],
    ['数 1', 1],
    ['null', null],
  ])('#3 %s → 朝の項目は朝のまま、時間帯の無い項目は無いまま', (_label, value) => {
    const patch = { daypart: value } as unknown as ItemPatch;
    expect(editItem([makeItem({ daypart: 'morning' })], 'a', patch)).toEqual([makeItem({ daypart: 'morning' })]);
    const none = editItem([makeItem()], 'a', patch);
    expect(none).toEqual([makeItem()]);
    expect(none[0]).not.toHaveProperty('daypart');
  });
});

describe('#3 editItem：時間帯と平日／休日は互いに変えない', () => {
  it('#3 時間帯を変えても when（休日）は変わらない', () => {
    const after = editItem([makeItem({ when: 'holiday' })], 'a', { daypart: 'night' });
    expect(after[0].when).toBe('holiday');
    expect(after[0].daypart).toBe('night');
  });

  it('#3 when だけを変えても daypart（朝）は変わらない', () => {
    const after = editItem([makeItem({ when: 'holiday', daypart: 'morning' })], 'a', { when: 'weekday' });
    expect(after).toEqual([makeItem({ when: 'weekday', daypart: 'morning' })]);
  });

  it('#3 編集画面と同じ形の patch（daypart を含む全部の欄）で、when と daypart を同時に変えられる', () => {
    const after = editItem([makeItem()], 'a', {
      title: '本を読む',
      size: 'long',
      area: 'private',
      tags: ['読書'],
      url: 'https://example.com/a',
      minutes: 30,
      when: 'weekday',
      daypart: 'noon',
      memo: '駅前の本屋で',
      share: true,
    });
    expect(after).toEqual([makeItem({ when: 'weekday', daypart: 'noon' })]);
  });
});
