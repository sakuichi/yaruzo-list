// 一覧に出す項目の絞り込みと並び替え（要件 L-1〜L-4）。
import type { Area, Item, Size } from './types';

export interface ListQuery {
  area: 'all' | Area;
  sizeFilter: 'all' | Size;
  sort: 'size' | 'created';
  /** 一覧のタグをタップしたときの絞り込み（記録しない） */
  tag?: string;
}

export interface Section {
  /** sort='created' のときは区分で分けないので null */
  size: Size | null;
  items: Item[];
}

const byCreatedDesc = (a: Item, b: Item) => b.createdAt.localeCompare(a.createdAt);

/** 時間順の区分の中：まだやっていない項目を登録の新しい順、そのあとに「またやる」で完了した項目を、最近やったものほど下にして並べる。 */
function orderInSection(items: Item[]): Item[] {
  const notDone = items.filter((i) => !i.lastDoneAt).sort(byCreatedDesc);
  const done = items
    .filter((i) => i.lastDoneAt)
    .sort((a, b) => (a.lastDoneAt as string).localeCompare(b.lastDoneAt as string));
  return [...notDone, ...done];
}

export function queryItems(items: Item[], q: ListQuery): Section[] {
  const visible = items.filter(
    (i) =>
      i.active &&
      (q.area === 'all' || i.area === q.area) &&
      (q.sizeFilter === 'all' || i.size === q.sizeFilter) &&
      (q.tag === undefined || i.tags.includes(q.tag)),
  );
  if (q.sort === 'created') {
    return [{ size: null, items: [...visible].sort(byCreatedDesc) }];
  }
  const sizes: Size[] = q.sizeFilter === 'all' ? ['short', 'long'] : [q.sizeFilter];
  return sizes.map((size) => ({ size, items: orderInSection(visible.filter((i) => i.size === size)) }));
}
