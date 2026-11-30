import { describe, it, expect } from 'vitest';
import { MAX_TAGS, TAG_PRESETS, normalizeTags, suggestTags } from '../src/domain/tags';
import type { Area, Item } from '../src/domain/types';

// 段階1-2 のテスト（承認済みテスト項目 #2・#3）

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

describe('タグの定数', () => {
  it('#2 タグは3つまで（MAX_TAGS=3）', () => {
    expect(MAX_TAGS).toBe(3);
  });

  it('#3 分野ごとのプリセット', () => {
    expect(TAG_PRESETS.work).toEqual(['企画', '資料', '調査', '連絡', '改善', '整理', '学び', '課題']);
    expect(TAG_PRESETS.private).toEqual(['健康', 'お金', '暮らし', '趣味', 'おでかけ', '買い物', '人づきあい', '学び']);
  });
});

describe('normalizeTags', () => {
  // #2
  it('#2 前後の空白を取り除く', () => {
    expect(normalizeTags(['  散歩  ', '\t読書 '])).toEqual(['散歩', '読書']);
  });

  it('#2 先頭の「#」「＃」を取り除く（複数でも）。取り除いたあとの空白も取り除く', () => {
    expect(normalizeTags(['#散歩', '＃読書', '##料理'])).toEqual(['散歩', '読書', '料理']);
    expect(normalizeTags([' # 散歩 ', '＃＃ 読書', '#＃掃除'])).toEqual(['散歩', '読書', '掃除']);
  });

  it('#2 空のタグ（空文字・空白だけ・「#」だけ）は付けない', () => {
    expect(normalizeTags(['', '   ', '#', '＃＃', ' # '])).toEqual([]);
    expect(normalizeTags(['', '散歩', '  ', '#'])).toEqual(['散歩']);
  });

  it('#2 同じタグは1つにまとめる（最初の1つを残す）。「#」の有無や空白の違いも同じタグとみなす', () => {
    expect(normalizeTags(['散歩', '読書', '散歩'])).toEqual(['散歩', '読書']);
    expect(normalizeTags(['#散歩', ' 散歩 ', '＃散歩', '読書'])).toEqual(['散歩', '読書']);
  });

  it('#2 4つ以上あるときは先頭から3つだけ残す', () => {
    expect(normalizeTags(['a', 'b', 'c', 'd', 'e'])).toEqual(['a', 'b', 'c']);
  });

  it('#2 3つまでの数え方は、空のタグと重複を除いたあとで数える', () => {
    expect(normalizeTags(['a', '', 'a', '#', 'b', '#a', 'c', 'd'])).toEqual(['a', 'b', 'c']);
  });

  it('#2 元の配列は変更しない', () => {
    const input = [' #散歩 ', '散歩', 'b', 'c', 'd'];
    normalizeTags(input);
    expect(input).toEqual([' #散歩 ', '散歩', 'b', 'c', 'd']);
  });
});

describe('suggestTags', () => {
  // #3
  // 使用回数：読書 3、さんぽ 2、そうじ 2、学び 1（active=false の項目も数える）
  const items: Item[] = [
    makeItem('i1', ['読書', 'さんぽ']),
    makeItem('i2', ['そうじ', '読書'], { active: false, lastDoneAt: new Date(2026, 10, 2).toISOString(), lastCompleteKind: 'once' }),
    makeItem('i3', ['そうじ', 'さんぽ', '読書']),
    makeItem('i4', ['学び'], { area: 'work' }),
    makeItem('i5', []),
  ];

  // 2026-11-30 の変更：文字が空のときは、使ったタグ全部ではなく、最近使ったプリセット外のタグ（3つまで）とその分野のプリセット全部
  // （第5引数を省くと、項目の登録の新しい順に作る。この items は登録日時が同じなので並び順のまま：読書・さんぽ・そうじ）
  it('#3 文字が空のときは、最近使ったプリセット外のタグ（3つまで）、そのあとにその分野のプリセット全部（重複なし）', () => {
    expect(suggestTags(items, 'private', '', [])).toEqual([
      '読書', 'さんぽ', 'そうじ',
      '健康', 'お金', '暮らし', '趣味', 'おでかけ', '買い物', '人づきあい', '学び',
    ]);
    expect(suggestTags(items, 'work', '', [])).toEqual([
      '読書', 'さんぽ', 'そうじ',
      '企画', '資料', '調査', '連絡', '改善', '整理', '学び', '課題',
    ]);
  });

  it.each<Area>(['work', 'private'])('#3 タグをまだ使っていないときは、%s のプリセットだけが出る', (area) => {
    expect(suggestTags([], area, '', [])).toEqual(TAG_PRESETS[area]);
    expect(suggestTags([makeItem('x', [])], area, '', [])).toEqual(TAG_PRESETS[area]);
  });

  it('#3 入力中の文字を含むものだけに絞り込む（部分一致。使ったタグにもプリセットにも効く）', () => {
    expect(suggestTags(items, 'private', 'お', [])).toEqual(['お金', 'おでかけ']);
    expect(suggestTags(items, 'private', 'かけ', [])).toEqual(['おでかけ']);
    expect(suggestTags(items, 'private', 'さ', [])).toEqual(['さんぽ']);
    expect(suggestTags(items, 'work', '学', [])).toEqual(['学び']);
    expect(suggestTags(items, 'private', '該当なし', [])).toEqual([]);
  });

  it('#3 入力中の文字の先頭の「#」「＃」と空白は除いて絞り込む', () => {
    expect(suggestTags(items, 'private', '#お', [])).toEqual(['お金', 'おでかけ']);
    expect(suggestTags(items, 'private', '＃さ', [])).toEqual(['さんぽ']);
    expect(suggestTags(items, 'private', '  # お', [])).toEqual(['お金', 'おでかけ']);
  });

  it('#3 入力中の文字が「#」や空白だけのときは絞り込まない（全部出る）', () => {
    const all = suggestTags(items, 'private', '', []);
    expect(suggestTags(items, 'private', '#', [])).toEqual(all);
    expect(suggestTags(items, 'private', '   ', [])).toEqual(all);
  });

  it('#3 すでに付けたタグは候補に出さない（使ったタグ・プリセットのどちらからも除く）', () => {
    expect(suggestTags(items, 'private', '', ['読書', '健康'])).toEqual([
      'さんぽ', 'そうじ',
      'お金', '暮らし', '趣味', 'おでかけ', '買い物', '人づきあい', '学び',
    ]);
  });

  it('#3 絞り込みと「すでに付けたタグ」の除外は両方効く', () => {
    expect(suggestTags(items, 'private', 'お', ['お金'])).toEqual(['おでかけ']);
  });
});
