// まとめて登録の行の読み取りと、タイトルとURLの分離（要件 B-1〜B-7、E-7）。
import { MAX_TAGS, cleanTag, normalizeTags } from './tags';
import type { Item, Size } from './types';

export const MAX_BULK_LINES = 50;

/** URL に使える文字（ASCII の記号・英数字）だけを URL とみなす。日本語の文の中に空白なしで書かれていても切れるように */
const URL_RE = /https?:\/\/[\x21-\x7E]+/i;

/** 行頭の記号：チェックボックス（- [ ]）、箇条書きの記号、番号（1. 1) １．）。「1.5時間」のような数字は番号とみなさない */
const LEADING_MARK_RE = /^(?:[-*]\s*\[[ xX]?\]|[・\-*•□☐■●○✓✔]|[0-9０-９]+[.)．）](?![0-9０-９]))\s*/;

export interface BulkEntry {
  title: string;
  url?: string;
  /** 行の中に書いた #タグ（要件 B-12。29章）。タグがある行だけ持つ */
  tags?: string[];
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
  /** #タグだけでタイトルが無い行（29章） */
  skippedNoTitle: number;
  /** 登録する行のうち、タグが4つ以上で先頭の3つだけ付ける行（画面で知らせる。2026-12-02） */
  tagsOver: number;
  lineCount: number;
  tooMany: boolean;
}

/** 行の中の #タグ（「#」「＃」から次の空白まで。直前が行頭か空白のときだけ。29章） */
const TAG_RE = /(^|\s)([#＃]\S+)/g;
/** タグの後ろに付いた句読点・記号（「#読書、」→ 読書。レビューの指摘） */
const TAG_TRAIL_RE = /[、。，．,.!！?？:：;；)）」』]+$/;
/** 数字だけ（「#1 会議の準備」の番号はタグにしない） */
const DIGITS_RE = /^[0-9０-９]+$/;

/** 1行を読む：行頭の記号を取り、URL を分け、残りから #タグを取り出す。タイトルが空なら URL をタイトルにする */
function parseLine(line: string): BulkEntry & { tagOnly: boolean; tagsOver: boolean } {
  const t = line.replace(LEADING_MARK_RE, '').trim();
  const m = URL_RE.exec(t);
  const url = m ? m[0] : undefined;
  // URL を除いた残り（今までの splitTitleAndUrl と同じく、前と後ろをそれぞれ整えて空白1つでつなぐ）
  const rest = m ? `${t.slice(0, m.index).trim()} ${t.slice(m.index + m[0].length).trim()}`.trim() : t;
  const raw: string[] = [];
  const withoutTags = rest.replace(TAG_RE, (all, pre: string, token: string) => {
    // 「#読書#学び」のようにつなげたものは分ける。後ろの句読点は取る。数字だけのものはタグにしない
    const parts = token
      .split(/[#＃]/)
      .map((p) => p.replace(TAG_TRAIL_RE, ''))
      .filter((p) => p !== '');
    if (parts.length === 0 || parts.every((p) => DIGITS_RE.test(p))) return all;
    raw.push(...parts.filter((p) => !DIGITS_RE.test(p)));
    return `${pre}\u0000`; // タグを取った跡（あとで空白をまとめる）
  });
  const tags = normalizeTags(raw);
  // タグを取った跡のまわりだけ、半角の空白を1つにまとめる（タグの無い行や全角スペースはそのまま。B-4 の判定が崩れないように）
  const title = (raw.length > 0 ? withoutTags.replace(/[ \t]*\u0000[ \t]*/g, ' ').replace(/ {2,}/g, ' ') : withoutTags).trim() || (url ?? '');
  // 重なりを除いて4つ以上書いたか（3つまでに減らしたことを知らせるため）
  const tagsOver = new Set(raw.map(cleanTag).filter((t) => t !== '')).size > MAX_TAGS;
  const entry: BulkEntry & { tagOnly: boolean; tagsOver: boolean } = { title, tagOnly: title === '' && tags.length > 0, tagsOver };
  if (url) entry.url = url;
  if (tags.length > 0) entry.tags = tags;
  return entry;
}

const splitLines = (text: string) => text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== '');

/** 行を順に読み、登録済み・重なり・記号だけ・タイトルが無い行を飛ばす（seen を渡すと、欄をまたいで重なりを見る） */
function readLines(lines: string[], activeTitles: Set<string>, seen: Set<string>) {
  const entries: BulkEntry[] = [];
  let skippedRegistered = 0;
  let skippedDuplicate = 0;
  let skippedEmpty = 0;
  let skippedNoTitle = 0;
  let tagsOver = 0;
  for (const line of lines) {
    const { tagOnly, tagsOver: over, ...entry } = parseLine(line);
    if (tagOnly) skippedNoTitle++;
    else if (entry.title === '') skippedEmpty++;
    else if (activeTitles.has(entry.title)) skippedRegistered++;
    else if (seen.has(entry.title)) skippedDuplicate++;
    else {
      seen.add(entry.title);
      entries.push(entry);
      if (over) tagsOver++;
    }
  }
  return { entries, skippedRegistered, skippedDuplicate, skippedEmpty, skippedNoTitle, tagsOver };
}

/** 飛ばした理由ごとの件数も返す版（画面の表示用） */
export function parseBulkDetailed(text: string, existing: Item[]): BulkParseDetail {
  const lines = splitLines(text);
  const r = readLines(lines, new Set(existing.filter((i) => i.active).map((i) => i.title)), new Set());
  return {
    ...r,
    skipped: r.skippedRegistered + r.skippedDuplicate + r.skippedEmpty + r.skippedNoTitle,
    lineCount: lines.length,
    tooMany: lines.length > MAX_BULK_LINES,
  };
}

export interface BulkSectionsDetail extends Omit<BulkParseDetail, 'entries'> {
  /** 5分の欄の行が先、時間ありの欄の行が後 */
  entries: (BulkEntry & { size: Size })[];
  short: number;
  long: number;
}

/**
 * 「5分あったら」「時間があったら」の2つの欄をまとめて読む（要件 B-11。29章）。
 * 欄をまたいで同じタイトルなら後の方（時間ありの欄）を飛ばす。50行は2つの欄の合計で数える
 */
export function parseBulkSections(shortText: string, longText: string, existing: Item[]): BulkSectionsDetail {
  const active = new Set(existing.filter((i) => i.active).map((i) => i.title));
  const seen = new Set<string>();
  const sLines = splitLines(shortText);
  const lLines = splitLines(longText);
  const a = readLines(sLines, active, seen);
  const b = readLines(lLines, active, seen);
  const sum = (k: 'skippedRegistered' | 'skippedDuplicate' | 'skippedEmpty' | 'skippedNoTitle') => a[k] + b[k];
  const lineCount = sLines.length + lLines.length;
  return {
    entries: [...a.entries.map((e) => ({ ...e, size: 'short' as const })), ...b.entries.map((e) => ({ ...e, size: 'long' as const }))],
    short: a.entries.length,
    long: b.entries.length,
    skippedRegistered: sum('skippedRegistered'),
    skippedDuplicate: sum('skippedDuplicate'),
    skippedEmpty: sum('skippedEmpty'),
    skippedNoTitle: sum('skippedNoTitle'),
    tagsOver: a.tagsOver + b.tagsOver,
    skipped: sum('skippedRegistered') + sum('skippedDuplicate') + sum('skippedEmpty') + sum('skippedNoTitle'),
    lineCount,
    tooMany: lineCount > MAX_BULK_LINES,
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
