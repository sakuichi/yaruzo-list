// 完了の記録。履歴の画面（段階3）より前から記録しておく。
import type { CompleteKind, Item, Log } from './types';

export function addLog(logs: Log[], item: Item, kind: CompleteKind, now: Date, id: string): Log[] {
  return [
    ...logs,
    { id, itemId: item.id, titleSnapshot: item.title, size: item.size, doneAt: now.toISOString(), kind },
  ];
}
