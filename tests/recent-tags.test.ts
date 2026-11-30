import { describe, it, expect } from 'vitest';
import { MAX_RECENT_TAGS, TAG_PRESETS, isPresetTag, recentFromItems, rememberTags, suggestTags } from '../src/domain/tags';
import type { Item } from '../src/domain/types';

// 設計案 12：タグの候補に、最近使ったタグを出す（要件 E-5 の変更）。
// 承認済みテスト項目 #1（文字が空のときの候補）・#2（最近のタグの更新）・#4（項目から最近のタグを作る）・#5（文字を打ったときの候補）。

function makeItem(id: string, tags: string[], createdAt: string, over: Partial<Item> = {}): Item {
  return {
    id,
    title: id,
    tags,
    area: 'private',
    size: 'short',
    active: true,
    createdAt,
    when: 'any',
    ...over,
  };
}

const PRIVATE = ['健康', 'お金', '暮らし', '趣味', 'おでかけ', '買い物', '人づきあい', '学び'];
const WORK = ['企画', '資料', '調査', '連絡', '改善', '整理', '学び', '課題'];

describe('定数', () => {
  it('#1 最近のタグは3つまで（MAX_RECENT_TAGS=3）', () => {
    expect(MAX_RECENT_TAGS).toBe(3);
  });
});

describe('#2 isPresetTag：どちらかの分野のプリセットなら true', () => {
  it.each(['健康', '人づきあい', '企画', '課題', '学び'])('#2 「%s」はプリセット', (t) => {
    expect(isPresetTag(t)).toBe(true);
  });

  it.each(['読書会', '写真', '', '健康診断'])('#2 「%s」はプリセット外', (t) => {
    expect(isPresetTag(t)).toBe(false);
  });
});

describe('#2 rememberTags：最近のタグの更新', () => {
  it('#2 新しいタグは先頭へ。3つを超えたら古いもの（後ろ）から外す', () => {
    expect(rememberTags(['a', 'b', 'c'], ['d'])).toEqual(['d', 'a', 'b']);
  });

  it('#2 もう入っているものは先頭へ移す（重複しない）', () => {
    expect(rememberTags(['a', 'b', 'c'], ['c'])).toEqual(['c', 'a', 'b']);
    expect(rememberTags(['a', 'b', 'c'], ['a'])).toEqual(['a', 'b', 'c']);
  });

  it('#2 複数のタグは渡された順のまま先頭に置く', () => {
    expect(rememberTags(['a'], ['x', 'y'])).toEqual(['x', 'y', 'a']);
    expect(rememberTags(['a', 'b', 'c'], ['b', 'd'])).toEqual(['b', 'd', 'a']);
  });

  it('#2 渡されたタグが3つを超えても、先頭から3つまで', () => {
    expect(rememberTags([], ['p', 'q', 'r', 's'])).toEqual(['p', 'q', 'r']);
  });

  it('#2 プリセットのタグは入れない（どちらの分野のプリセットも）', () => {
    expect(rememberTags([], ['x', '健康', 'y'])).toEqual(['x', 'y']);
    expect(rememberTags(['a'], ['企画', '学び', 'z'])).toEqual(['z', 'a']);
    expect(rememberTags(['a', 'b'], ['健康'])).toEqual(['a', 'b']);
  });

  it('#2 タグは cleanTag で整え、空のタグは入れない', () => {
    expect(rememberTags(['a'], [' #x ', '', '  ', '＃'])).toEqual(['x', 'a']);
    expect(rememberTags(['x', 'a'], ['＃ a'])).toEqual(['a', 'x']);
  });

  it('#2 タグが無ければそのまま', () => {
    expect(rememberTags(['a'], [])).toEqual(['a']);
    expect(rememberTags([], [])).toEqual([]);
  });

  it('#2 受け取った配列は変えない（新しい配列を返す）', () => {
    const recent = ['a', 'b', 'c'];
    const tags = ['d', '健康'];
    const out = rememberTags(recent, tags);
    expect(out).toEqual(['d', 'a', 'b']);
    expect(recent).toEqual(['a', 'b', 'c']);
    expect(tags).toEqual(['d', '健康']);
    expect(rememberTags(recent, [])).not.toBe(recent);
  });
});

describe('#4 recentFromItems：項目の登録の新しい順に、プリセット外のタグから3つ作る', () => {
  // 配列の並びと登録日時の並びはわざとずらしてある。
  // 新しい順：B(11/10・完了済み) → D(11/08) → C(11/05) → A(11/01)
  const items: Item[] = [
    makeItem('A', ['写真', '健康'], '2026-11-01T01:00:00.000Z'),
    makeItem('B', ['読書会'], '2026-11-10T01:00:00.000Z', {
      active: false,
      lastDoneAt: '2026-11-11T01:00:00.000Z',
      lastCompleteKind: 'once',
    }),
    makeItem('C', ['カメラ', '写真', '散歩'], '2026-11-05T01:00:00.000Z'),
    makeItem('D', ['学び'], '2026-11-08T01:00:00.000Z', { area: 'work' }),
  ];

  it('#4 新しい順に、各項目のタグを付いている順に、プリセット外を重複なく3つまで（完了済みも含める）', () => {
    expect(recentFromItems(items)).toEqual(['読書会', 'カメラ', '写真']);
  });

  it('#4 重複は最初の1つだけ数える', () => {
    const dup: Item[] = [
      makeItem('x', ['写真', '散歩'], '2026-11-03T01:00:00.000Z'),
      makeItem('y', ['写真'], '2026-11-04T01:00:00.000Z'),
      makeItem('z', ['料理'], '2026-11-01T01:00:00.000Z'),
    ];
    expect(recentFromItems(dup)).toEqual(['写真', '散歩', '料理']);
  });

  it('#4 プリセット外のタグが3つに満たなければ、あるだけ', () => {
    expect(recentFromItems([makeItem('x', ['健康', '写真'], '2026-11-01T01:00:00.000Z')])).toEqual(['写真']);
    expect(recentFromItems([makeItem('x', ['健康', '企画'], '2026-11-01T01:00:00.000Z')])).toEqual([]);
    expect(recentFromItems([])).toEqual([]);
  });

  it('#4 受け取った配列は変えない', () => {
    const before = JSON.parse(JSON.stringify(items));
    recentFromItems(items);
    expect(items).toEqual(before);
  });
});

describe('#1 suggestTags（文字が空）：最近のプリセット外のタグ → その分野のプリセット8つ', () => {
  // 使ったタグ：読書 3回、さんぽ 2回、写真 1回（recent に入っていないものは文字が空のときは出ない）
  const items: Item[] = [
    makeItem('i1', ['読書', 'さんぽ'], '2026-11-01T01:00:00.000Z'),
    makeItem('i2', ['読書', 'さんぽ'], '2026-11-02T01:00:00.000Z'),
    makeItem('i3', ['読書', '写真'], '2026-11-03T01:00:00.000Z'),
    makeItem('i4', ['読書会', 'カメラ', '映画'], '2026-11-04T01:00:00.000Z', { active: false }),
  ];

  it('#1 最近のタグ（新しい順）→ private のプリセット8つ。recent に無い使用済みタグは出さない', () => {
    expect(suggestTags(items, 'private', '', [], ['映画', '読書会', 'カメラ'])).toEqual(['映画', '読書会', 'カメラ', ...PRIVATE]);
  });

  it('#1 最近のタグ → work のプリセット8つ（「学び」はプリセットの位置に1つ）', () => {
    expect(suggestTags(items, 'work', '', [], ['映画', '読書会', 'カメラ'])).toEqual(['映画', '読書会', 'カメラ', ...WORK]);
  });

  it('#1 最近のタグとプリセットで、最大11個', () => {
    expect(suggestTags(items, 'private', '', [], ['映画', '読書会', 'カメラ'])).toHaveLength(11);
  });

  it('#1 recent にプリセットのタグが入っていても先頭には出さない（プリセットの位置にだけ出る）', () => {
    expect(suggestTags(items, 'private', '', [], ['健康', '映画'])).toEqual(['映画', ...PRIVATE]);
    expect(suggestTags(items, 'work', '', [], ['企画', '学び', '映画'])).toEqual(['映画', ...WORK]);
  });

  it('#1 recent が空なら、使ったタグがあってもプリセットだけ', () => {
    expect(suggestTags(items, 'private', '', [], [])).toEqual(PRIVATE);
    expect(suggestTags(items, 'work', '', [], [])).toEqual(WORK);
  });

  it('#1 付けたタグは除く（最近のタグ・プリセットのどちらからも）', () => {
    expect(suggestTags(items, 'private', '', ['読書会', '健康'], ['映画', '読書会', 'カメラ'])).toEqual([
      '映画', 'カメラ',
      'お金', '暮らし', '趣味', 'おでかけ', '買い物', '人づきあい', '学び',
    ]);
  });

  it('#1 文字が「#」や空白だけのときも、空と同じ', () => {
    const expected = ['映画', '読書会', 'カメラ', ...PRIVATE];
    expect(suggestTags(items, 'private', '#', [], ['映画', '読書会', 'カメラ'])).toEqual(expected);
    expect(suggestTags(items, 'private', '   ', [], ['映画', '読書会', 'カメラ'])).toEqual(expected);
    expect(suggestTags(items, 'private', ' ＃ ', [], ['映画', '読書会', 'カメラ'])).toEqual(expected);
  });

  it('#1 recent を省略したときは、項目から作った最近のタグ（recentFromItems）を使う', () => {
    // 新しい順：i4（読書会・カメラ・映画）が最も新しい
    expect(suggestTags(items, 'private', '', [])).toEqual(['読書会', 'カメラ', '映画', ...PRIVATE]);
    expect(suggestTags([], 'work', '', [])).toEqual(TAG_PRESETS.work);
  });
});

describe('#5 suggestTags（文字を打ったとき）：今までどおり、使ったタグ全部とプリセットから絞り込む', () => {
  // 使用回数：読書 3、さんぽ 2、読書会 1、写真 1
  const items: Item[] = [
    makeItem('i1', ['読書', 'さんぽ'], '2026-11-01T01:00:00.000Z'),
    makeItem('i2', ['読書', 'さんぽ'], '2026-11-02T01:00:00.000Z'),
    makeItem('i3', ['読書', '写真'], '2026-11-03T01:00:00.000Z'),
    makeItem('i4', ['読書会'], '2026-11-04T01:00:00.000Z'),
  ];

  it('#5 recent に無い古いタグも出る（よく使う順）', () => {
    expect(suggestTags(items, 'private', '読', [], ['写真'])).toEqual(['読書', '読書会']);
    expect(suggestTags(items, 'private', 'さ', [], [])).toEqual(['さんぽ']);
  });

  it('#5 recent の並びは関係しない（recent に入れても前に来ない）', () => {
    expect(suggestTags(items, 'private', '読', [], ['読書会'])).toEqual(['読書', '読書会']);
  });

  it('#5 recent にだけあって項目に使われていないタグは出ない', () => {
    expect(suggestTags(items, 'private', '映', [], ['映画'])).toEqual([]);
  });

  it('#5 その分野のプリセットからも絞り込む。付けたタグは除く', () => {
    expect(suggestTags(items, 'private', 'お', [], ['写真'])).toEqual(['お金', 'おでかけ']);
    expect(suggestTags(items, 'private', '#お', ['お金'], ['写真'])).toEqual(['おでかけ']);
    expect(suggestTags(items, 'work', '資', [], ['写真'])).toEqual(['資料']);
  });

  it('#5 使ったタグ（同数は文字の順）→ プリセットの並び', () => {
    const its: Item[] = [
      makeItem('a', ['学び会'], '2026-11-01T01:00:00.000Z'),
      makeItem('b', ['お学び'], '2026-11-02T01:00:00.000Z'),
    ];
    expect(suggestTags(its, 'private', '学', [], ['学び会'])).toEqual(['お学び', '学び会', '学び']);
  });
});
