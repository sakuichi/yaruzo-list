// バックアップのファイルの形（24章）。作る・読む（形を確かめる）純粋関数。中身（data）の形の確かめは src/state/store.ts の parseStateValue。
import type { AppState } from './types';

/** ファイルの形式の番号。形を変えたら上げ、読み込みで古い形から移す */
export const BACKUP_FORMAT = 1;

export interface BackupPhoto {
  id: string;
  createdAt: string;
  type: string;
  /** 本体・サムネイル（base64。data: の前置きなし） */
  full: string;
  thumb: string;
}

export type ReadBackupResult =
  | { ok: true; data: unknown; photos: BackupPhoto[]; exportedAt: string }
  | { ok: false; reason: 'not-backup' | 'newer' | 'broken' };

export function makeBackup(state: AppState, photos: BackupPhoto[], now: Date): string {
  return JSON.stringify({ app: 'yaruzo-list', format: BACKUP_FORMAT, exportedAt: now.toISOString(), data: state, photos });
}

const isStr = (v: unknown): v is string => typeof v === 'string';

function isPhoto(v: unknown): v is BackupPhoto {
  if (typeof v !== 'object' || v === null) return false;
  const p = v as Record<string, unknown>;
  return isStr(p.id) && p.id !== '' && isStr(p.createdAt) && isStr(p.type) && isStr(p.full) && p.full !== '' && isStr(p.thumb);
}

export function readBackup(text: string): ReadBackupResult {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'broken' };
  }
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return { ok: false, reason: 'not-backup' };
  const b = v as Record<string, unknown>;
  if (b.app !== 'yaruzo-list') return { ok: false, reason: 'not-backup' };
  // 新しい形式（整数で今より大きい）。1.5 のような整数でない番号は壊れたファイルとして扱う
  if (Number.isInteger(b.format) && (b.format as number) > BACKUP_FORMAT) return { ok: false, reason: 'newer' };
  if (b.format !== BACKUP_FORMAT) return { ok: false, reason: 'broken' };
  if (!isStr(b.exportedAt) || Number.isNaN(Date.parse(b.exportedAt))) return { ok: false, reason: 'broken' };
  if (!Array.isArray(b.photos) || !b.photos.every(isPhoto)) return { ok: false, reason: 'broken' };
  return {
    ok: true,
    data: b.data,
    photos: b.photos.map((p) => ({ id: p.id, createdAt: p.createdAt, type: p.type, full: p.full, thumb: p.thumb })),
    exportedAt: b.exportedAt,
  };
}
