// テーマ（要件 T-1〜T-4。レベル1：表示と編集だけ）。分野ごとに3つまで。順番は配列の並び。
import type { Area, Theme, ThemeLogEntry } from './types';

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

/**
 * テーマを保存したときに、歩み（17章）を記録する。その分野の保存前の文字（beforeTexts）と保存後の文字（afterTexts）を比べる。
 * ID ではなく文字で照らし合わせる（setAreaThemes は並び順で ID を引き継ぐので、真ん中を消すと ID がずれるため）。
 * - 無くなった文字：控え（to の無い行）があれば to に今日を入れる。控えの from が今日なら控えごと取り除く（同じ日の書き直しは残さない）。
 *   控えが無ければ（この機能より前からのテーマ）from なしで to が今日の行を足す
 * - 新しく出てきた文字：今日終わらせたばかりの同じ文字の行があれば、その行の to を外して開き直す（同じ日に書き換えて元に戻した直しを残さない）。
 *   無ければ from が今日の控えを足す
 * - 残った文字（並べ替えも）・ほかの分野：何もしない
 */
export function recordThemeLog(log: ThemeLogEntry[], area: Area, beforeTexts: string[], afterTexts: string[], today: string): ThemeLogEntry[] {
  const removed = beforeTexts.filter((t, i) => !afterTexts.includes(t) && beforeTexts.indexOf(t) === i);
  const added = afterTexts.filter((t, i) => !beforeTexts.includes(t) && afterTexts.indexOf(t) === i);
  let next = [...log];
  for (const text of removed) {
    const i = next.findIndex((e) => e.area === area && e.text === text && e.to === undefined);
    if (i < 0) {
      next.push({ area, text, to: today });
    } else if (next[i].from === today) {
      next = next.filter((_, j) => j !== i);
    } else {
      next = next.map((e, j) => (j === i ? { ...e, to: today } : e));
    }
  }
  for (const text of added) {
    const i = next.findIndex((e) => e.area === area && e.text === text && e.to === today);
    if (i < 0) {
      next.push({ area, text, from: today });
    } else {
      next = next.map((e, j) => (j === i ? (e.from !== undefined ? { area: e.area, text: e.text, from: e.from } : { area: e.area, text: e.text }) : e));
    }
  }
  return next;
}

/** 振り返りの「テーマの歩み」に並べる行 */
export interface ThemeJourneyRow {
  area: Area;
  text: string;
  from?: string;
  to?: string;
}

/**
 * 振り返りに並べるテーマの歩み。新しい順。
 * 先頭に今のテーマ（仕事→プライベート。始まりの日は控えから。控えが無ければ不明）、
 * そのあとに終わったテーマ（to の新しい順。同じなら from の新しい順。from が無いものは古い扱い）。
 */
export function themeJourney(themes: Theme[], log: ThemeLogEntry[]): ThemeJourneyRow[] {
  const current = themesFor(themes, 'all').map((t): ThemeJourneyRow => {
    const open = log.find((e) => e.area === t.area && e.text === t.text && e.to === undefined);
    return open?.from !== undefined ? { area: t.area, text: t.text, from: open.from } : { area: t.area, text: t.text };
  });
  const ended = log
    .filter((e): e is ThemeLogEntry & { to: string } => e.to !== undefined)
    .map((e, i) => ({ e, i }))
    .sort((a, b) => b.e.to.localeCompare(a.e.to) || (b.e.from ?? '').localeCompare(a.e.from ?? '') || a.i - b.i)
    .map(({ e }): ThemeJourneyRow => (e.from !== undefined ? { area: e.area, text: e.text, from: e.from, to: e.to } : { area: e.area, text: e.text, to: e.to }));
  return [...current, ...ended];
}
