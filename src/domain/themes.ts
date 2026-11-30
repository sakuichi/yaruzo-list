// テーマ（要件 T-1〜T-4。レベル1：表示と編集だけ）。分野ごとに3つまで。順番は配列の並び。
import type { Area, Theme } from './types';

export const MAX_THEMES = 3;

/** その分野のテーマを texts で置き換える。空欄は捨て、前後の空白を取り、先頭から3つまで。ほかの分野はそのまま */
export function setAreaThemes(themes: Theme[], area: Area, texts: string[], newId: () => string): Theme[] {
  const old = themes.filter((t) => t.area === area);
  const next = texts
    .map((t) => t.trim())
    .filter((t) => t !== '')
    .slice(0, MAX_THEMES)
    .map((text, i): Theme => ({ id: old[i]?.id ?? newId(), area, text }));
  return [...themes.filter((t) => t.area !== area), ...next];
}

/** 表示する分野のテーマ。「すべて」では仕事のテーマを先に、そのあとプライベート */
export function themesFor(themes: Theme[], area: 'all' | Area): Theme[] {
  if (area !== 'all') return themes.filter((t) => t.area === area);
  return [...themes.filter((t) => t.area === 'work'), ...themes.filter((t) => t.area === 'private')];
}
