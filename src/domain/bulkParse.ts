// まとめて登録の行の読み取りと、タイトルとURLの分離（要件 B-1〜B-7、E-7）。
import type { Item } from './types';

export const MAX_BULK_LINES = 50;

/** URL に使える文字（ASCII の記号・英数字）だけを URL とみなす。日本語の文の中に空白なしで書かれていても切れるように */
const URL_RE = /https?:\/\/[\x21-\x7E]+/i;

/** 行頭の記号：チェックボックス（- [ ]）、箇条書きの記号、番号（1. 1) １．）。「1.5時間」のような数字は番号とみなさない */
const LEADING_MARK_RE = /^(?:[-*]\s*\[[ xX]?\]|[・\-*•□☐■●○✓✔]|[0-9０-９]+[.)．）](?![0-9０-９]))\s*/;

export interface BulkEntry {
  title: string;
  url?: string;
}

/** 最初の http(s):// から URL に使える文字が続くところまでを URL にし、残りをタイトルにする。タイトルが空なら URL をタイトルにする */
export function splitTitleAndUrl(text: string): BulkEntry {
  const t = text.trim();
  const m = URL_RE.exec(t);
  if (!m) return { title: t };
  const url = m[0];
  const title = `${t.slice(0, m.index).trim()} ${t.slice(m.index + url.length).trim()}`.trim();
  return { title: title || url, url };
}

export interface BulkParseDetail {
  entries: BulkEntry[];
  /** 飛ばした行の合計 */
  skipped: number;
  /** リストにある有効な項目と同じタイトル */
  skippedRegistered: number;
  /** 入力の中で重なった行 */
  skippedDuplicate: number;
  /** 記号だけの行 */
  skippedEmpty: number;
  lineCount: number;
  tooMany: boolean;
}

/** 飛ばした理由ごとの件数も返す版（画面の表示用） */
export function parseBulkDetailed(text: string, existing: Item[]): BulkParseDetail {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== '');
  const activeTitles = new Set(existing.filter((i) => i.active).map((i) => i.title));
  const seen = new Set<string>();
  const entries: BulkEntry[] = [];
  let skippedRegistered = 0;
  let skippedDuplicate = 0;
  let skippedEmpty = 0;
  for (const line of lines) {
    const entry = splitTitleAndUrl(line.replace(LEADING_MARK_RE, ''));
    if (entry.title === '') skippedEmpty++;
    else if (activeTitles.has(entry.title)) skippedRegistered++;
    else if (seen.has(entry.title)) skippedDuplicate++;
    else {
      seen.add(entry.title);
      entries.push(entry);
    }
  }
  return {
    entries,
    skipped: skippedRegistered + skippedDuplicate + skippedEmpty,
    skippedRegistered,
    skippedDuplicate,
    skippedEmpty,
    lineCount: lines.length,
    tooMany: lines.length > MAX_BULK_LINES,
  };
}

export function parseBulk(
  text: string,
  existing: Item[],
): { entries: BulkEntry[]; skipped: number; lineCount: number; tooMany: boolean } {
  const { entries, skipped, lineCount, tooMany } = parseBulkDetailed(text, existing);
  return { entries, skipped, lineCount, tooMany };
}

/** 安全にリンクにできる URL か（javascript: などを開かないため） */
export function isLinkableUrl(url: string | undefined): url is string {
  return !!url && /^https?:\/\//i.test(url);
}
