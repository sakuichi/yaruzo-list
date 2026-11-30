// タグの整えと候補（要件 E-5・E-6）。候補には最近使ったプリセット外のタグを出す（2026-11-30）。
import type { Area, Item } from './types';

export const MAX_TAGS = 3;
/** 候補の先頭に出す、最近使ったプリセット外のタグの数 */
export const MAX_RECENT_TAGS = 3;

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

/** どちらかの分野のプリセットにあるタグか */
export function isPresetTag(tag: string): boolean {
  return TAG_PRESETS.work.includes(tag) || TAG_PRESETS.private.includes(tag);
}

/** 最近使ったタグを更新する。プリセット外のタグを渡した順のまま先頭へ（すでにあれば先頭へ移す）。3つまで */
export function rememberTags(recent: string[], tags: string[]): string[] {
  const fresh: string[] = [];
  for (const raw of tags) {
    const t = cleanTag(raw);
    if (t !== '' && !isPresetTag(t) && !fresh.includes(t)) fresh.push(t);
  }
  return [...fresh, ...recent.filter((t) => !fresh.includes(t))].slice(0, MAX_RECENT_TAGS);
}

/** 項目から最近のタグを作る（古いデータの読み込み用）。登録の新しい順に、プリセット外のタグを3つまで */
export function recentFromItems(items: Item[]): string[] {
  const out: string[] = [];
  for (const item of [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt))) {
    for (const raw of item.tags) {
      if (out.length === MAX_RECENT_TAGS) return out;
      // 手で直した保存データなどに備えて、整えてから集める（空の候補を出さないため）
      const t = cleanTag(raw);
      if (t !== '' && !isPresetTag(t) && !out.includes(t)) out.push(t);
    }
  }
  return out;
}

/**
 * タグの候補。すでに付けたタグは除く。
 * - 文字が空：最近使ったプリセット外のタグ（新しい順・3つまで）、続けてその分野のプリセット（全部出すと見づらいため）。
 *   最近のタグは、いまどれかの項目に付いているものだけ（直したタグや、消した項目のタグを残さないため。2026-11-30 の案1）
 * - 文字を打ったとき：この端末で使ったタグ全部をよく使う順（同数は文字の順）、続けてその分野のプリセットから、その文字を含むもの（昔のタグも探せるように）
 */
export function suggestTags(items: Item[], area: Area, query: string, chosen: string[], recent: string[] = recentFromItems(items)): string[] {
  const counts = new Map<string, number>();
  for (const item of items) for (const t of item.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
  const q = cleanTag(query);
  if (q === '') {
    const inUse = recent.filter((t) => !isPresetTag(t) && counts.has(t)).slice(0, MAX_RECENT_TAGS);
    return [...inUse, ...TAG_PRESETS[area]].filter((t) => !chosen.includes(t));
  }
  const used = [...counts.keys()].sort((a, b) => (counts.get(b) as number) - (counts.get(a) as number) || byText(a, b));
  const all = [...used, ...TAG_PRESETS[area].filter((t) => !counts.has(t))];
  return all.filter((t) => !chosen.includes(t) && t.includes(q));
}
