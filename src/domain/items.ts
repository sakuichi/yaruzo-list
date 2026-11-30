// 項目の追加・編集・完了・削除。どれも純粋関数で、受け取った配列は変更せず新しい配列を返す。
import { isValidMinutes } from './duration';
import { normalizeTags } from './tags';
import type { Area, CompleteKind, Item, Size } from './types';

export interface ItemPatch {
  title?: string;
  size?: Size;
  area?: Area;
  tags?: string[];
  url?: string;
  /** 時間ありの所要時間。5分の項目には付けない */
  minutes?: number;
}

export function addItem(
  items: Item[],
  input: { title: string; area: Area; size: Size; tags?: string[]; url?: string; minutes?: number },
  now: Date,
  id: string,
): Item[] {
  const title = input.title.trim();
  if (title === '') return [...items];
  const item: Item = {
    id,
    title,
    tags: normalizeTags(input.tags ?? []),
    area: input.area,
    size: input.size,
    active: true,
    createdAt: now.toISOString(),
    when: 'any',
  };
  const url = input.url?.trim();
  if (url) item.url = url;
  if (input.size === 'long' && isValidMinutes(input.minutes)) item.minutes = input.minutes;
  return [...items, item];
}

/** 編集。タイトルが空白だけなら何も変えない。URL を空にすると URL を消す */
export function editItem(items: Item[], itemId: string, patch: ItemPatch): Item[] {
  if (patch.title !== undefined && patch.title.trim() === '') return [...items];
  return items.map((item) => {
    if (item.id !== itemId) return item;
    const next: Item = { ...item };
    if (patch.title !== undefined) next.title = patch.title.trim();
    if (patch.size !== undefined) next.size = patch.size;
    if (patch.area !== undefined) next.area = patch.area;
    if (patch.tags !== undefined) next.tags = normalizeTags(patch.tags);
    if (patch.url !== undefined) {
      const url = patch.url.trim();
      if (url) next.url = url;
      else delete next.url;
    }
    // 所要時間は時間ありの項目だけが持つ（5分にしたら消す。無効な値は無視）
    if (next.size === 'short') delete next.minutes;
    else if (isValidMinutes(patch.minutes)) next.minutes = patch.minutes;
    return next;
  });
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
