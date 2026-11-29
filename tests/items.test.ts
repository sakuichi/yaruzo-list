import { describe, it, expect } from 'vitest';
import { addItem, completeItem, deleteItem } from '../src/domain/items';
import type { Item } from '../src/domain/types';

const NOW = new Date(2026, 10, 28, 12, 0, 0);

function makeItem(over: Partial<Item> = {}): Item {
  return {
    id: 'a',
    title: '本を読む',
    tags: [],
    area: 'private',
    size: 'short',
    active: true,
    createdAt: new Date(2026, 10, 1, 9, 0, 0).toISOString(),
    when: 'any',
    ...over,
  };
}

describe('addItem', () => {
  // #1
  it('#1 タイトルを trim し、分野・時間区分・登録日時を持つ項目が1件増える', () => {
    const before: Item[] = [makeItem({ id: 'x' })];
    const after = addItem(before, { title: '  散歩する  ', area: 'work', size: 'long' }, NOW, 'new-1');

    expect(after).toHaveLength(2);
    const added = after.find((i) => i.id === 'new-1');
    expect(added).toEqual({
      id: 'new-1',
      title: '散歩する',
      tags: [],
      area: 'work',
      size: 'long',
      active: true,
      createdAt: NOW.toISOString(),
      when: 'any',
    });
    // 元の配列は変更しない
    expect(before).toHaveLength(1);
    expect(before[0].id).toBe('x');
  });

  // #2
  it('#2 空白だけのタイトルは登録しない（要素数も内容も変わらない）', () => {
    const before: Item[] = [makeItem({ id: 'x' })];
    const after = addItem(before, { title: '   ', area: 'work', size: 'short' }, NOW, 'new-1');

    expect(after).toHaveLength(1);
    expect(after).toEqual([makeItem({ id: 'x' })]);
  });
});

describe('completeItem', () => {
  // #3
  it('#3 once で完了すると active=false、lastDoneAt=now、lastCompleteKind=once になる', () => {
    const before: Item[] = [makeItem({ id: 'a' }), makeItem({ id: 'b' })];
    const after = completeItem(before, 'a', 'once', NOW);

    const a = after.find((i) => i.id === 'a')!;
    expect(a.active).toBe(false);
    expect(a.lastDoneAt).toBe(NOW.toISOString());
    expect(a.lastCompleteKind).toBe('once');
    // 他の項目と元の配列は変わらない
    expect(after.find((i) => i.id === 'b')).toEqual(makeItem({ id: 'b' }));
    expect(before[0]).toEqual(makeItem({ id: 'a' }));
  });

  it('#3 repeat で完了すると active=true のまま、lastDoneAt が now に更新され、lastCompleteKind=repeat になる', () => {
    const old = new Date(2026, 10, 20, 8, 0, 0).toISOString();
    const before: Item[] = [makeItem({ id: 'a', lastDoneAt: old, lastCompleteKind: 'once' })];
    const after = completeItem(before, 'a', 'repeat', NOW);

    const a = after.find((i) => i.id === 'a')!;
    expect(a.active).toBe(true);
    expect(a.lastDoneAt).toBe(NOW.toISOString());
    expect(a.lastCompleteKind).toBe('repeat');
    expect(before[0].lastDoneAt).toBe(old);
  });
});

describe('deleteItem', () => {
  // #11（項目が消える側）
  it('#11 指定した項目だけが消える', () => {
    const before: Item[] = [makeItem({ id: 'a' }), makeItem({ id: 'b' })];
    const after = deleteItem(before, 'a');

    expect(after.map((i) => i.id)).toEqual(['b']);
    expect(before.map((i) => i.id)).toEqual(['a', 'b']);
  });
});
