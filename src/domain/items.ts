// 項目の追加・編集・完了・削除。どれも純粋関数で、受け取った配列は変更せず新しい配列を返す。
import { DAYPARTS, type Daypart } from './daypart';
import { isValidMinutes } from './duration';
import { normalizeTags } from './tags';
import type { Area, CompleteKind, Item, Log, Size } from './types';

export interface ItemPatch {
  title?: string;
  size?: Size;
  area?: Area;
  tags?: string[];
  url?: string;
  /** 時間ありの所要時間。5分の項目には付けない */
  minutes?: number;
  /** メモ（要件 E-15）。前後の空白を取り、空なら消す。undefined なら変えない */
  memo?: string;
  /** いつやるか（要件 W-1） */
  when?: Item['when'];
  /** 時間帯（40章）。'any' なら欄を消す。undefined・変な値なら変えない */
  daypart?: 'any' | Daypart;
  /** シェアに出すか（要件 S-8）。false なら noShare を付け、true なら外す。undefined なら変えない */
  share?: boolean;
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
    if (patch.when === 'any' || patch.when === 'weekday' || patch.when === 'holiday') next.when = patch.when;
    if (patch.daypart === 'any') delete next.daypart;
    else if ((DAYPARTS as readonly unknown[]).includes(patch.daypart)) next.daypart = patch.daypart as Daypart;
    if (patch.tags !== undefined) next.tags = normalizeTags(patch.tags);
    if (patch.share === false) next.noShare = true;
    else if (patch.share === true) delete next.noShare;
    if (typeof patch.memo === 'string') {
      const memo = patch.memo.trim(); // 中の改行や行の頭の空白はそのまま
      if (memo) next.memo = memo;
      else delete next.memo;
    }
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

/** 単発で完了した項目をリストに戻す（要件 H-3）。最終実施日などはそのまま */
export function restoreItem(items: Item[], itemId: string): Item[] {
  return items.map((item) => (item.id === itemId ? { ...item, active: true } : item));
}

/**
 * 最終実施日を、残っている記録のうち最も新しいものから入れ直す（記録を消したとき用。要件 H-2）。
 * 記録が無くなったら最終実施日を消す。active は変えない（単発で完了した項目は完了のまま）
 */
export function recomputeLastDone(items: Item[], logs: Log[], itemId: string): Item[] {
  const latest = logs
    .filter((l) => l.itemId === itemId)
    .reduce<Log | undefined>((a, l) => (!a || new Date(l.doneAt).getTime() > new Date(a.doneAt).getTime() ? l : a), undefined);
  return items.map((item) => {
    if (item.id !== itemId) return item;
    const next: Item = { ...item };
    if (latest) {
      next.lastDoneAt = latest.doneAt;
      next.lastCompleteKind = latest.kind;
    } else {
      delete next.lastDoneAt;
      delete next.lastCompleteKind;
    }
    return next;
  });
}
