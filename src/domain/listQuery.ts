// 一覧に出す項目の絞り込みと並び替え（要件 L-1〜L-4）。
import type { DayKind } from './dayKind';
import type { Daypart } from './daypart';
import type { Area, Item, Size } from './types';

export interface ListQuery {
  area: 'all' | Area;
  sizeFilter: 'all' | Size;
  sort: 'size' | 'created';
  /** 一覧のタグをタップしたときの絞り込み（記録しない） */
  tag?: string;
  /** 今日は平日か休日か。渡すと、今日に合わない項目を later に分ける（要件 W-3） */
  today?: DayKind;
  /** 今の時間帯。渡すと、今日には合うが時間帯だけ合わない項目を otherTime に分ける（40章） */
  daypart?: Daypart;
}

export interface Section {
  /** sort='created' のときは区分で分けないので null */
  size: Size | null;
  items: Item[];
  /** 今日に合わない項目（区分のいちばん下に畳んで出す。要件 W-3） */
  later: Item[];
  /** 今日には合うが、時間帯だけ合わない項目（later の下に畳んで出す。40章） */
  otherTime: Item[];
}

const byCreatedDesc = (a: Item, b: Item) => b.createdAt.localeCompare(a.createdAt);

/** 今の時間帯（daypart）を決めてある項目を、いつでもの項目より上に寄せる。それぞれの中の並びはそのまま（45章） */
function nowFirst(items: Item[], daypart: Daypart | undefined): Item[] {
  if (daypart === undefined) return items;
  return [...items.filter((i) => i.daypart === daypart), ...items.filter((i) => i.daypart !== daypart)];
}

/**
 * 時間順の区分の中：まだやっていない項目を登録の新しい順、そのあとに「またやる」で完了した項目を、最近やったものほど下にして並べる。
 * daypart を渡すと、まだやっていない項目の中で今の時間帯の項目を上に寄せる（45章 B1。完了した項目は時間帯に関係なく下のまま）。
 */
function orderInSection(items: Item[], daypart?: Daypart): Item[] {
  const notDone = nowFirst(items.filter((i) => !i.lastDoneAt).sort(byCreatedDesc), daypart);
  const done = items
    .filter((i) => i.lastDoneAt)
    .sort((a, b) => (a.lastDoneAt as string).localeCompare(b.lastDoneAt as string));
  return [...notDone, ...done];
}

/** 登録順：登録の新しい順。daypart を渡すと、今の時間帯の項目を上に寄せる（45章 A1） */
function orderCreated(items: Item[], daypart?: Daypart): Item[] {
  return nowFirst([...items].sort(byCreatedDesc), daypart);
}

export function queryItems(items: Item[], q: ListQuery): Section[] {
  const visible = items.filter(
    (i) =>
      i.active &&
      (q.area === 'all' || i.area === q.area) &&
      (q.sizeFilter === 'all' || i.size === q.sizeFilter) &&
      (q.tag === undefined || i.tags.includes(q.tag)),
  );
  const fitsDay = (i: Item) => q.today === undefined || i.when === 'any' || i.when === q.today;
  // 平日／休日が合わない項目は、時間帯に関係なく later に入れる
  const fitsTime = (i: Item) => q.daypart === undefined || i.daypart === undefined || i.daypart === q.daypart;
  // 今の時間帯を上に寄せるのは items だけ。畳んで出す later・otherTime は今までどおりの並び
  const split = (size: Size | null, list: Item[], order: (l: Item[], daypart?: Daypart) => Item[]): Section => ({
    size,
    items: order(list.filter((i) => fitsDay(i) && fitsTime(i)), q.daypart),
    later: order(list.filter((i) => !fitsDay(i))),
    otherTime: order(list.filter((i) => fitsDay(i) && !fitsTime(i))),
  });
  if (q.sort === 'created') {
    return [split(null, visible, orderCreated)];
  }
  const sizes: Size[] = q.sizeFilter === 'all' ? ['short', 'long'] : [q.sizeFilter];
  return sizes.map((size) => split(size, visible.filter((i) => i.size === size), orderInSection));
}
