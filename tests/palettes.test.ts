import { describe, it, expect } from 'vitest';
import { PALETTES, DEFAULT_PALETTE, isPaletteId } from '../src/domain/palettes';

// 段階2：配色5種の一覧と、配色の値の判定（承認済みテスト項目 #1・#2 のロジック側）

describe('配色の一覧（PALETTES）', () => {
  // #1 5種すべて選べる（設定画面に並ぶ順番と名前）
  it('#1 5種が 標準・くっきり・森・華やか・ナチュラル の順に並ぶ', () => {
    expect(PALETTES.map((p) => p.id)).toEqual(['standard', 'vivid', 'forest', 'gorgeous', 'natural']);
    expect(PALETTES.map((p) => p.name)).toEqual(['標準', 'くっきり', '森', '華やか', 'ナチュラル']);
  });

  it('#1 標準の themeColor は仕事・学校の色 #1F7A8C', () => {
    expect(PALETTES.find((p) => p.id === 'standard')?.themeColor).toBe('#1F7A8C');
  });
});

describe('配色の初期値と値の判定', () => {
  // #2
  it('#2 初期値は standard', () => {
    expect(DEFAULT_PALETTE).toBe('standard');
  });

  it.each(['standard', 'vivid', 'forest', 'gorgeous', 'natural'])('#2 %s は配色の値として認める', (v) => {
    expect(isPaletteId(v)).toBe(true);
  });

  it.each([
    ['知らない名前', 'pink'],
    ['大文字違い', 'Standard'],
    ['空文字', ''],
    ['数値', 1],
    ['null', null],
    ['undefined', undefined],
    ['オブジェクト', { id: 'standard' }],
  ])('#2 %s（%o）は配色の値として認めない', (_label, v) => {
    expect(isPaletteId(v)).toBe(false);
  });
});
