// タグの整えと候補（要件 E-5・E-6）。
import type { Area, Item } from './types';

export const MAX_TAGS = 3;

/** 分野ごとのプリセット（要件 2.6） */
export const TAG_PRESETS: Record<Area, string[]> = {
  work: ['企画', '資料', '調査', '連絡', '改善', '整理', '学び', '課題'],
  private: ['健康', 'お金', '暮らし', '趣味', 'おでかけ', '買い物', '人づきあい', '学び'],
};

/** 前後の空白と、先頭の「#」「＃」（間の空白も）を取り除く */
export function cleanTag(s: string): string {
  return s.trim().replace(/^[#＃\s]+/, '').trim();
}

/** 空を捨て、重複をまとめ（最初の1つを残す）、先頭から3つまでにする */
export function normalizeTags(tags: string[]): string[] {
  const out: string[] = [];
  for (const raw of tags) {
    const t = cleanTag(raw);
    if (t === '' || out.includes(t)) continue;
    out.push(t);
    if (out.length === MAX_TAGS) break;
  }
  return out;
}

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * タグの候補：この端末で使ったタグをよく使う順（同数は文字の順）、続けてその分野のプリセット。
 * 入力中の文字を含むものだけにし、すでに付けたタグは除く。
 */
export function suggestTags(items: Item[], area: Area, query: string, chosen: string[]): string[] {
  const counts = new Map<string, number>();
  for (const item of items) for (const t of item.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
  const used = [...counts.keys()].sort((a, b) => (counts.get(b) as number) - (counts.get(a) as number) || byText(a, b));
  const all = [...used, ...TAG_PRESETS[area].filter((t) => !counts.has(t))];
  const q = cleanTag(query);
  return all.filter((t) => !chosen.includes(t) && (q === '' || t.includes(q)));
}
