import { describe, it, expect } from 'vitest';
import { MAX_THEMES, setAreaThemes, themesFor } from '../src/domain/themes';
import type { Theme } from '../src/domain/types';

// 設計案 11：段階4-1 テーマ（要件 T-1・T-2）。承認済みテスト項目 #3。
// テーマは配列の順が順番（order は持たない）。分野ごとに3つまで。

function idMaker(prefix = 'new') {
  let n = 0;
  const fn = () => `${prefix}-${++n}`;
  return { fn, count: () => n };
}

const texts = (themes: Theme[], area: Theme['area']) => themes.filter((t) => t.area === area).map((t) => t.text);

describe('#3 setAreaThemes：分野ごとに3つまで・空欄は消す・前後の空白を取る・順番を保つ', () => {
  it('#3 MAX_THEMES は 3', () => {
    expect(MAX_THEMES).toBe(3);
  });

  it('#3 空の配列に3件書くと、その分野のテーマが書いた順に3件でき、id は newId() で作る', () => {
    const ids = idMaker();
    const result = setAreaThemes([], 'work', ['後輩が頼れる存在になる', '定時で帰る', '英語で会議'], ids.fn);
    expect(result).toEqual([
      { id: 'new-1', area: 'work', text: '後輩が頼れる存在になる' },
      { id: 'new-2', area: 'work', text: '定時で帰る' },
      { id: 'new-3', area: 'work', text: '英語で会議' },
    ]);
  });

  it('#3 4件以上書いても、先頭から3件まで', () => {
    const result = setAreaThemes([], 'private', ['a', 'b', 'c', 'd', 'e'], idMaker().fn);
    expect(texts(result, 'private')).toEqual(['a', 'b', 'c']);
    expect(result).toHaveLength(3);
  });

  it('#3 前後の空白を取る。空欄・空白だけの欄は捨てる', () => {
    const result = setAreaThemes([], 'work', ['  定時で帰る  ', '', '   ', '\t英語で会議\n'], idMaker().fn);
    expect(texts(result, 'work')).toEqual(['定時で帰る', '英語で会議']);
  });

  it('#3 空欄を捨ててから先頭3件を取る（空欄が混ざっても、書いた中身が3件残る）', () => {
    const result = setAreaThemes([], 'work', ['', 'a', ' ', 'b', '', 'c', 'd'], idMaker().fn);
    expect(texts(result, 'work')).toEqual(['a', 'b', 'c']);
  });

  it('#3 順番は texts の順（並べ替えない）', () => {
    const result = setAreaThemes([], 'private', ['c', 'a', 'b'], idMaker().fn);
    expect(texts(result, 'private')).toEqual(['c', 'a', 'b']);
  });

  it('#3 全部空欄なら、その分野のテーマは無くなる。ほかの分野は残る', () => {
    const before: Theme[] = [
      { id: 'w1', area: 'work', text: '定時で帰る' },
      { id: 'p1', area: 'private', text: '毎日歩く' },
    ];
    const result = setAreaThemes(before, 'work', ['', '  ', ''], idMaker().fn);
    expect(result).toEqual([{ id: 'p1', area: 'private', text: '毎日歩く' }]);
  });

  it('#3 ほかの分野のテーマはそのまま残る（id・文字・順番とも）', () => {
    const before: Theme[] = [
      { id: 'p1', area: 'private', text: '毎日歩く' },
      { id: 'p2', area: 'private', text: '本を月2冊' },
    ];
    const result = setAreaThemes(before, 'work', ['定時で帰る'], idMaker().fn);
    expect(result.filter((t) => t.area === 'private')).toEqual([
      { id: 'p1', area: 'private', text: '毎日歩く' },
      { id: 'p2', area: 'private', text: '本を月2冊' },
    ]);
    expect(texts(result, 'work')).toEqual(['定時で帰る']);
  });

  it('#3 同じ分野の同じ位置に既存のテーマがあればその id を使い回し、足りない分だけ newId() で作る', () => {
    const before: Theme[] = [
      { id: 'w1', area: 'work', text: '定時で帰る' },
      { id: 'p1', area: 'private', text: '毎日歩く' },
      { id: 'w2', area: 'work', text: '英語で会議' },
    ];
    const ids = idMaker();
    const result = setAreaThemes(before, 'work', ['定時で帰る！', '英語で会議', '後輩が頼れる存在になる'], ids.fn);
    expect(result.filter((t) => t.area === 'work')).toEqual([
      { id: 'w1', area: 'work', text: '定時で帰る！' },
      { id: 'w2', area: 'work', text: '英語で会議' },
      { id: 'new-1', area: 'work', text: '後輩が頼れる存在になる' },
    ]);
    expect(ids.count()).toBe(1);
  });

  it('#3 件数を減らすと、残った位置の id を使い回し、あふれた分は消える', () => {
    const before: Theme[] = [
      { id: 'w1', area: 'work', text: 'a' },
      { id: 'w2', area: 'work', text: 'b' },
      { id: 'w3', area: 'work', text: 'c' },
    ];
    const ids = idMaker();
    const result = setAreaThemes(before, 'work', ['x'], ids.fn);
    expect(result).toEqual([{ id: 'w1', area: 'work', text: 'x' }]);
    expect(ids.count()).toBe(0);
  });

  it('#3 受け取った配列は変更しない', () => {
    const before: Theme[] = [
      { id: 'w1', area: 'work', text: 'a' },
      { id: 'p1', area: 'private', text: 'b' },
    ];
    const snapshot = JSON.parse(JSON.stringify(before));
    const inputTexts = ['  x  ', '', 'y'];
    const result = setAreaThemes(before, 'work', inputTexts, idMaker().fn);
    expect(before).toEqual(snapshot);
    expect(inputTexts).toEqual(['  x  ', '', 'y']);
    expect(result).not.toBe(before);
  });
});

describe('#3 themesFor：表示中の分野のテーマ（「すべて」は仕事が先）', () => {
  const saved: Theme[] = [
    { id: 'p1', area: 'private', text: '毎日歩く' },
    { id: 'w1', area: 'work', text: '定時で帰る' },
    { id: 'p2', area: 'private', text: '本を月2冊' },
    { id: 'w2', area: 'work', text: '英語で会議' },
  ];

  it("#3 'all' は仕事のテーマを先に、そのあとプライベート（各分野の中は保存順）", () => {
    expect(themesFor(saved, 'all').map((t) => t.id)).toEqual(['w1', 'w2', 'p1', 'p2']);
  });

  it("#3 'work' は仕事のテーマだけ、'private' はプライベートのテーマだけ（保存順）", () => {
    expect(themesFor(saved, 'work').map((t) => t.id)).toEqual(['w1', 'w2']);
    expect(themesFor(saved, 'private').map((t) => t.id)).toEqual(['p1', 'p2']);
  });

  it('#3 テーマが無い分野は []', () => {
    const onlyPrivate: Theme[] = [{ id: 'p1', area: 'private', text: '毎日歩く' }];
    expect(themesFor(onlyPrivate, 'work')).toEqual([]);
    expect(themesFor([], 'all')).toEqual([]);
  });
});
