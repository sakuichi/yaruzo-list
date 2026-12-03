// 完了の記録。振り返りの画面（段階3）で見る・消す（要件 H-2）。
import type { CompleteKind, Item, Log } from './types';

/** 記録を1件足す。時間ありの項目が所要時間を持つときは、その時点の分数を写す（あとで項目を変えても記録は変わらない） */
export function addLog(logs: Log[], item: Item, kind: CompleteKind, now: Date, id: string): Log[] {
  const log: Log = { id, itemId: item.id, titleSnapshot: item.title, size: item.size, doneAt: now.toISOString(), kind };
  if (item.size === 'long' && item.minutes !== undefined) log.minutes = item.minutes;
  return [...logs, log];
}

/**
 * その項目のいちばん新しい記録か（「間違えて完了にした」で一覧に戻すかどうかに使う）。
 * 時刻が同じ記録があるときは、あとから記録した方（配列の後ろ）を新しいとみなす
 */
export function isLatestLog(logs: Log[], log: Log): boolean {
  const t = new Date(log.doneAt).getTime();
  const idx = logs.findIndex((l) => l.id === log.id);
  return !logs.some((l, i) => {
    if (l.itemId !== log.itemId || l.id === log.id) return false;
    const u = new Date(l.doneAt).getTime();
    return u > t || (u === t && i > idx);
  });
}

/** 記録に写真を付ける（付け直すと入れ替わる）。photoId が undefined なら写真を外す（プロパティごと消す）。無い id なら何もしない */
export function setLogPhoto(logs: Log[], logId: string, photoId: string | undefined): Log[] {
  return logs.map((l) => {
    if (l.id !== logId) return l;
    if (photoId !== undefined) return { ...l, photoId };
    const { photoId: _drop, ...rest } = l;
    return rest;
  });
}

/** 記録を1件消す（無い id なら何もしない） */
export function deleteLog(logs: Log[], logId: string): Log[] {
  return logs.filter((l) => l.id !== logId);
}

/**
 * 項目のタイトルを直したとき、その項目の記録の名前（完了したときに控えた名前）もそろえる（43章 A1。打ち間違いの直しを振り返りにも出すため）。
 * 前後の空白を取る。空白だけなら何も変えない。時間（size・minutes）は変えない（B1）
 */
export function renameLogs(logs: Log[], itemId: string, title: string): Log[] {
  const t = title.trim();
  if (t === '') return [...logs];
  return logs.map((l) => (l.itemId === itemId ? { ...l, titleSnapshot: t } : l));
}
