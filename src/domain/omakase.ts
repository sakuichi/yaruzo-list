// 「おまかせで1つ選ぶ」（要件 L-10。25章）。しばらくやっていない項目ほど出やすくして、候補から1つ選ぶ純粋関数。
import { daysSince } from './day';
import { queryItems, type ListQuery } from './listQuery';
import type { Item } from './types';

/** 候補：一覧に今出ていて、今日に合う項目（一覧の並び順。「今日じゃないもの」に畳んだ項目は入れない。25章の決めごと A） */
export function omakaseCandidates(items: Item[], query: ListQuery): Item[] {
  return queryItems(items, query).flatMap((s) => s.items);
}

/** 選ばれやすさ（25章の目安）。まだやっていない 4、7日以上前 3、2〜6日前 2、昨日 1、今日 0.5（全部が今日でも選べる） */
export function omakaseWeight(item: Item, now: Date, dayStartHour: number): number {
  if (!item.lastDoneAt) return 4;
  const d = daysSince(item.lastDoneAt, now, dayStartHour);
  if (d <= 0) return 0.5;
  if (d === 1) return 1;
  if (d <= 6) return 2;
  return 3;
}

/** 候補のうち、まだ出していない項目から重みに従って1つ選ぶ。残りが無ければ null。rand は 0 以上 1 未満 */
export function pickOne(candidates: Item[], shownIds: string[], now: Date, dayStartHour: number, rand: () => number): Item | null {
  const rest = candidates.filter((i) => !shownIds.includes(i.id));
  if (rest.length === 0) return null;
  const weights = rest.map((i) => omakaseWeight(i, now, dayStartHour));
  const total = weights.reduce((a, b) => a + b, 0);
  const r = rand() * total;
  let sum = 0;
  for (let k = 0; k < rest.length; k++) {
    sum += weights[k];
    if (r < sum) return rest[k];
  }
  return rest[rest.length - 1]; // 小数の誤差で届かなかったとき
}
