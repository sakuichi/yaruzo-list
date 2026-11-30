// 配色5種（要件 L-12）。色の値は src/styles.css の [data-palette] にある。ここは名前と説明と、
// ブラウザのツールバーの色（theme-color。仕事・学校の色）だけを持つ。
export type PaletteId = 'standard' | 'vivid' | 'forest' | 'gorgeous' | 'natural';

export interface Palette {
  id: PaletteId;
  name: string;
  desc: string;
  themeColor: string;
}

export const PALETTES: readonly Palette[] = [
  { id: 'standard', name: '標準', desc: '青緑と橙。明るく元気（初期設定）', themeColor: '#1F7A8C' },
  { id: 'vivid', name: 'くっきり', desc: '群青と朱。いちばん見分けやすい', themeColor: '#1F4FB0' },
  { id: 'forest', name: '森', desc: '深緑と山吹。青を使わない落ち着いた色', themeColor: '#2E6B4F' },
  { id: 'gorgeous', name: '華やか', desc: '紫と山吹。いちばん華やか', themeColor: '#7B4FB0' },
  { id: 'natural', name: 'ナチュラル', desc: '茶と空色。机の茶色と空の色', themeColor: '#8A5A2B' },
];

export const DEFAULT_PALETTE: PaletteId = 'standard';

export function isPaletteId(v: unknown): v is PaletteId {
  return typeof v === 'string' && PALETTES.some((p) => p.id === v);
}
