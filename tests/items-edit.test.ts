import { describe, it, expect } from 'vitest';
import { addItem, editItem } from '../src/domain/items';
import type { Item } from '../src/domain/types';

// 段階1-2 のテスト（承認済みテスト項目 #1・#2・#7）

const NOW = new Date(2026, 10, 29, 12, 0, 0);

function makeItem(over: Partial<Item> = {}): Item {
  return {
    id: 'a',
    title: '本を読む',
    tags: ['読書'],
    url: 'https://example.com/old',
    area: 'private',
    size: 'short',
    active: true,
    createdAt: new Date(2026, 10, 1, 9, 0, 0).toISOString(),
    lastDoneAt: new Date(2026, 10, 20, 21, 0, 0).toISOString(),
    lastCompleteKind: 'repeat',
    when: 'holiday',
    ...over,
  };
}

describe('editItem', () => {
  // #1
  it('#1 タイトル・時間区分・分野・タグ・URLを変えると反映され、ほかの項目と他のフィールドは変わらない', () => {
    const before: Item[] = [makeItem({ id: 'a' }), makeItem({ id: 'b', title: '別の項目' })];
    const after = editItem(before, 'a', {
      title: '  資料を作る  ',
      size: 'long',
      area: 'work',
      tags: ['企画', '資料'],
      url: '  https://example.com/new  ',
    });

    expect(after).toHaveLength(2);
    expect(after.find((i) => i.id === 'a')).toEqual({
      id: 'a',
      title: '資料を作る',
      tags: ['企画', '資料'],
      url: 'https://example.com/new',
      area: 'work',
      size: 'long',
      active: true,
      createdAt: new Date(2026, 10, 1, 9, 0, 0).toISOString(),
      lastDoneAt: new Date(2026, 10, 20, 21, 0, 0).toISOString(),
      lastCompleteKind: 'repeat',
      when: 'holiday',
    });
    expect(after.find((i) => i.id === 'b')).toEqual(makeItem({ id: 'b', title: '別の項目' }));
    // 元の配列は変更しない
    expect(before[0]).toEqual(makeItem({ id: 'a' }));
  });

  it('#1 patch に無いフィールドは変わらない', () => {
    const before: Item[] = [makeItem()];
    const after = editItem(before, 'a', { size: 'long' });
    expect(after).toEqual([makeItem({ size: 'long' })]);
  });

  it('#1 空白だけのタイトルでは保存できない（ほかのフィールドも含めて何も変わらない）', () => {
    const before: Item[] = [makeItem(), makeItem({ id: 'b', title: '別の項目' })];
    const after = editItem(before, 'a', { title: '   ', size: 'long', area: 'work', tags: ['企画'], url: 'https://example.com/new' });
    expect(after).toEqual([makeItem(), makeItem({ id: 'b', title: '別の項目' })]);
  });

  it('#1 URL を空（空白だけ）にすると URL が消える', () => {
    const after = editItem([makeItem()], 'a', { url: '   ' });
    expect(after[0].url).toBeUndefined();
    expect(after[0].title).toBe('本を読む');
  });

  it('#1 URL が無い項目に URL を付けられる', () => {
    const before: Item[] = [makeItem({ url: undefined })];
    const after = editItem(before, 'a', { url: 'https://example.com/x' });
    expect(after[0].url).toBe('https://example.com/x');
  });

  // #2
  it('#2 タグは整えてから付ける（空白と先頭の「#」「＃」を除き、重複をまとめ、空を捨て、3つまで）', () => {
    const after = editItem([makeItem()], 'a', { tags: [' #散歩 ', '＃散歩', '', '読書', '#', '料理', '掃除'] });
    expect(after[0].tags).toEqual(['散歩', '読書', '料理']);
  });

  it('#2 タグを空にすると、タグが無くなる', () => {
    const after = editItem([makeItem()], 'a', { tags: [] });
    expect(after[0].tags).toEqual([]);
  });
});

describe('addItem（タグ・URL）', () => {
  // #2
  it('#2 登録時のタグも整えて付ける', () => {
    const after = addItem([], { title: '散歩する', area: 'private', size: 'short', tags: ['#健康', ' 健康 ', '  ', '＃おでかけ', '趣味', '暮らし'] }, NOW, 'new-1');
    expect(after).toHaveLength(1);
    expect(after[0].tags).toEqual(['健康', 'おでかけ', '趣味']);
  });

  it('#2 tags を渡さなければ空のタグで登録する', () => {
    const after = addItem([], { title: '散歩する', area: 'private', size: 'short' }, NOW, 'new-1');
    expect(after[0].tags).toEqual([]);
  });

  // #7
  it('#7 URL を trim して登録する', () => {
    const after = addItem([], { title: '記事', area: 'work', size: 'long', url: '  https://example.com/a  ' }, NOW, 'new-1');
    expect(after).toEqual([
      {
        id: 'new-1',
        title: '記事',
        tags: [],
        url: 'https://example.com/a',
        area: 'work',
        size: 'long',
        active: true,
        createdAt: NOW.toISOString(),
        when: 'any',
      },
    ]);
  });

  it('#7 URL が空（空白だけ）なら URL を持たない', () => {
    const after = addItem([], { title: '記事', area: 'work', size: 'long', url: '   ' }, NOW, 'new-1');
    expect(after).toHaveLength(1);
    expect(after[0].url).toBeUndefined();
  });
});
