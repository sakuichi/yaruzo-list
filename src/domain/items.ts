// 項目の追加・完了・削除。どれも純粋関数で、受け取った配列は変更せず新しい配列を返す。
import type { Area, CompleteKind, Item, Size } from './types';

export function addItem(
  items: Item[],
  input: { title: string; area: Area; size: Size },
  now: Date,
  id: string,
): Item[] {
  const title = input.title.trim();
  if (title === '') return [...items];
  const item: Item = {
    id,
    title,
    tags: [],
    area: input.area,
    size: input.size,
    active: true,
    createdAt: now.toISOString(),
    when: 'any',
  };
  return [...items, item];
}

export function completeItem(items: Item[], itemId: string, kind: CompleteKind, now: Date): Item[] {
  return items.map((item) =>
    item.id === itemId
      ? { ...item, active: kind === 'repeat', lastDoneAt: now.toISOString(), lastCompleteKind: kind }
      : item,
  );
}

export function deleteItem(items: Item[], itemId: string): Item[] {
  return items.filter((item) => item.id !== itemId);
}
