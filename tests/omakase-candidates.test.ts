import { describe, it, expect } from 'vitest';
import { omakaseCandidates } from '../src/domain/omakase';
import type { Item } from '../src/domain/types';

// おまかせ レビューの指摘（2026-12-02）：候補の作り方を domain に移し、設計25章のテスト項目 #3（単体）を足す。タグの絞り込みも確かめる。
// 候補＝一覧に今出ていて、今日に合う項目（queryItems の items をつないだもの。「今日じゃないもの」に畳んだ later は入れない）。

const item = (id: string, over: Partial<Item> = {}): Item => ({
  id,
  title: id,
  tags: [],
  area: 'private',
  size: 'short',
  active: true,
  createdAt: `2026-11-0${id.length}T00:00:00.000Z`,
  when: 'any',
  ...over,
});

const ITEMS: Item[] = [
  item('p5', { area: 'private', size: 'short', tags: ['読書'] }),
  item('w5', { area: 'work', size: 'short' }),
  item('pL', { area: 'private', size: 'long', tags: ['読書'] }),
  item('wkday', { area: 'private', size: 'short', when: 'weekday' }),
  item('done', { area: 'private', size: 'short', active: false }),
];
const base = { area: 'all' as const, sizeFilter: 'all' as const, sort: 'size' as const };
const ids = (list: Item[]) => list.map((i) => i.id).sort();

describe('omakaseCandidates：一覧の絞り込みと今日に従う', () => {
  it('すべて・平日：単発で完了した項目だけが入らない', () => {
    expect(ids(omakaseCandidates(ITEMS, { ...base, today: 'weekday' }))).toEqual(['p5', 'pL', 'w5', 'wkday']);
  });
  it('分野のタブに従う（仕事タブなら仕事の項目だけ）', () => {
    expect(ids(omakaseCandidates(ITEMS, { ...base, area: 'work', today: 'weekday' }))).toEqual(['w5']);
  });
  it('時間の絞り込みに従う（5分なら時間ありは入らない）', () => {
    expect(ids(omakaseCandidates(ITEMS, { ...base, sizeFilter: 'short', today: 'weekday' }))).toEqual(['p5', 'w5', 'wkday']);
  });
  it('タグの絞り込みに従う', () => {
    expect(ids(omakaseCandidates(ITEMS, { ...base, tag: '読書', today: 'weekday' }))).toEqual(['p5', 'pL']);
  });
  it('今日に合わない項目（休日に平日のみの項目）は入らない', () => {
    expect(ids(omakaseCandidates(ITEMS, { ...base, today: 'holiday' }))).toEqual(['p5', 'pL', 'w5']);
  });
  it('項目が無ければ []。受け取った配列を変えない', () => {
    const before = JSON.parse(JSON.stringify(ITEMS));
    omakaseCandidates(ITEMS, { ...base, today: 'weekday' });
    expect(ITEMS).toEqual(before);
    expect(omakaseCandidates([], { ...base, today: 'weekday' })).toEqual([]);
  });
});
