// 完了の記録。履歴の画面（段階3）より前から記録しておく。
import type { CompleteKind, Item, Log } from './types';

/** 記録を1件足す。時間ありの項目が所要時間を持つときは、その時点の分数を写す（あとで項目を変えても記録は変わらない） */
export function addLog(logs: Log[], item: Item, kind: CompleteKind, now: Date, id: string): Log[] {
  const log: Log = { id, itemId: item.id, titleSnapshot: item.title, size: item.size, doneAt: now.toISOString(), kind };
  if (item.size === 'long' && item.minutes !== undefined) log.minutes = item.minutes;
  return [...logs, log];
}
