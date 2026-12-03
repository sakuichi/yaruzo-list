// 状態の保持と保存。localStorage に読み書きするのはこのファイルだけ。
// 決まりごと：キーは必ず `yaruzo-list:` で始める。clear() は使わない（同じドメインの他のアプリのデータまで消えるため）。
import { addItem, completeItem, deleteItem, editItem, recomputeLastDone, restoreItem, type ItemPatch } from '../domain/items';
import { DEFAULT_DAY_START_HOUR } from '../domain/day';
import { isValidMinutes } from '../domain/duration';
import { DAYPARTS, isValidDaypartStarts } from '../domain/daypart';
import { addLog, deleteLog, isLatestLog, renameLogs, setLogPhoto } from '../domain/logs';
import { addAvoid, deleteAvoid, editAvoid, graduateAvoid, restoreAvoid, setAvoidShare, toggleAvoidDay } from '../domain/avoids';
import { logicalDay } from '../domain/day';
import { daysFromLogs, recordVisit } from '../domain/visits';
import { DEFAULT_PALETTE, isPaletteId } from '../domain/palettes';
import { ORIGINS } from '../domain/trip';
import { MAX_THEMES, recordThemeLog, setAreaThemes } from '../domain/themes';
import {
  isPresetTag,
  MAX_FAVORITE_TAGS,
  MAX_RECENT_TAGS,
  cleanTag,
  recentFromItems,
  rememberTags,
  removeTagFromItems,
  renameInList,
  renameTagInItems,
} from '../domain/tags';
import type { AppState, Area, Avoid, CompleteKind, Item, Log, Prefs, Size, Theme, ThemeLogEntry, Visit } from '../domain/types';

/** このアプリのキーの接頭辞。全削除で消すのはこれで始まるキーだけ */
export const KEY_PREFIX = 'yaruzo-list:';
export const STORAGE_KEY = 'yaruzo-list:data';
const BROKEN_KEY_PREFIX = 'yaruzo-list:data-broken-';

export type Action =
  | { type: 'add'; title: string; area: Area; size: Size; tags?: string[]; url?: string; minutes?: number }
  | { type: 'addMany'; entries: { title: string; url?: string; tags?: string[]; size?: Size }[]; area: Area; size: Size }
  | { type: 'edit'; itemId: string; patch: ItemPatch }
  | { type: 'complete'; itemId: string; kind: CompleteKind }
  | { type: 'delete'; itemId: string }
  /** 完了の記録を1件消す（要件 H-2。「間違えて完了にした」）。完了済みの項目の最新の完了なら一覧に戻す。元に戻せる */
  | { type: 'deleteLog'; logId: string }
  /** 完了の記録と、その項目を消す（「記録も項目も消す」）。ほかの記録は残す。元に戻せる */
  | { type: 'deleteLogAndItem'; logId: string }
  /** 単発で完了した項目をリストに戻す（要件 H-3）。元に戻せる */
  | { type: 'restore'; itemId: string }
  /** その分野のテーマを書き換える（要件 T-1。空欄は消す） */
  | { type: 'setThemes'; area: Area; texts: string[] }
  /** やらないこと（要件 A-1〜A-8）。卒業・戻す・削除は元に戻せる */
  | { type: 'addAvoid'; title: string }
  | { type: 'toggleAvoidDay'; avoidId: string }
  | { type: 'graduateAvoid'; avoidId: string }
  | { type: 'restoreAvoid'; avoidId: string }
  | { type: 'editAvoid'; avoidId: string; title: string }
  /** やらないことをシェアに出すか（要件 S-8・A-8） */
  | { type: 'setAvoidShare'; avoidId: string; share: boolean }
  | { type: 'deleteAvoid'; avoidId: string }
  /** 記録に写真を付ける・付け直す（photoId あり）、外す（photoId なし。元に戻せる）。要件 P-1・P-6。20章 */
  | { type: 'setLogPhoto'; logId: string; photoId?: string }
  /** 今日を「開いた日」に記録する（要件 V-1）。元に戻すの対象にしない */
  | { type: 'recordVisit' }
  /** タグの名前を変える（要件 E-10。27章）。すべての項目・最近のタグ・お気に入りで付け替え、既にあるタグならまとまる。元に戻せる */
  | { type: 'renameTag'; from: string; to: string }
  /** タグをすべての項目・最近のタグ・お気に入りから外す（項目は残る）。元に戻せる */
  | { type: 'deleteTag'; tag: string }
  | { type: 'setPrefs'; patch: Partial<Prefs> };

export interface Store {
  getState(): AppState;
  dispatch(action: Action): void;
  undo(): void;
  canUndo(): boolean;
  /** 保存内容を読み直す（ほかのタブで保存されたとき用）。元に戻す先は捨てる */
  reload(): void;
  subscribe(fn: (s: AppState) => void): () => void;
  /** 使っている写真のID（今の記録と、元に戻す先の記録に付いているもの。重複なし）。起動時の片づけで、これ以外の写真を消す（20章の案A） */
  photoIdsInUse(): string[];
  /**
   * 起動時の写真の片づけをしてよいか。保存データが読めなかった（初期状態で始めた）ときと、
   * 読めなかったデータの退避キーが残っているあいだは false（退避キーの記録が写真を使っているかもしれないため。レビューの指摘）
   */
  photoCleanupAllowed(): boolean;
  /**
   * 保存データを丸ごと置き換える（バックアップから戻す。24章）。元に戻す先は捨てる。ほかのアプリのキー・退避キーには触らない。
   * 保存できなかったら状態を変えずに false を返す（写真だけが新しい半端な状態にしないため。レビューの指摘）
   */
  replaceAll(next: AppState): boolean;
  /** 読めなかった保存データを退避できず、保存を止めているか（戻すとそのデータも上書きされるので、確認で知らせる） */
  unsavedBrokenData(): boolean;
  /** このアプリのデータをすべて消す（`yaruzo-list:` で始まるキーだけを removeItem。元に戻せない） */
  resetAll(): void;
}

const defaultPrefs = (): Prefs => ({
  area: 'all',
  sizeFilter: 'all',
  sort: 'size',
  lastArea: 'private',
  lastSize: 'short',
  dockOpen: true,
  palette: DEFAULT_PALETTE,
  installGuideDone: false,
  collapsed: { short: false, long: false },
  dayStartHour: DEFAULT_DAY_START_HOUR,
  weekStart: 1,
  themeBarCollapsed: true,
  recentTags: [],
  // 保存データが無い初回だけ false（チュートリアルと吹き出しを出す）。古いデータに無いときは true で読む（sanitizePrefs）
  tutorialDone: false,
  checkHintDone: false,
  shareWorkOn: false,
  shareMode: 'text',
  favoriteTags: [],
  origin: 'tokyo',
});

export function initialState(): AppState {
  return { version: 1, items: [], logs: [], themes: [], themeLog: [], avoids: [], visit: { days: [] }, prefs: defaultPrefs() };
}

// ---- 保存データの形のチェック ----
const isStr = (v: unknown): v is string => typeof v === 'string';
const isOneOf = <T extends string>(v: unknown, list: readonly T[]): v is T => isStr(v) && (list as readonly string[]).includes(v);
const AREAS = ['work', 'private'] as const;
const SIZES = ['short', 'long'] as const;
const KINDS = ['once', 'repeat'] as const;
const WHENS = ['any', 'weekday', 'holiday'] as const;

function isItem(v: unknown): v is Item {
  if (typeof v !== 'object' || v === null) return false;
  const i = v as Record<string, unknown>;
  return (
    isStr(i.id) && isStr(i.title) && Array.isArray(i.tags) && i.tags.every(isStr) &&
    (i.url === undefined || isStr(i.url)) && isOneOf(i.area, AREAS) && isOneOf(i.size, SIZES) &&
    typeof i.active === 'boolean' && isStr(i.createdAt) && (i.lastDoneAt === undefined || isStr(i.lastDoneAt)) &&
    (i.lastCompleteKind === undefined || isOneOf(i.lastCompleteKind, KINDS)) && isOneOf(i.when, WHENS)
  );
}

function isLog(v: unknown): v is Log {
  if (typeof v !== 'object' || v === null) return false;
  const l = v as Record<string, unknown>;
  return isStr(l.id) && isStr(l.itemId) && isStr(l.titleSnapshot) && isOneOf(l.size, SIZES) && isStr(l.doneAt) && isOneOf(l.kind, KINDS);
}

/** 設定は1つずつ確かめ、想定外の値だけ既定値に戻す（設定のせいで項目まで失わないため） */
function sanitizePrefs(v: unknown, items: Item[]): Prefs {
  const d = defaultPrefs();
  const p = (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>;
  return {
    area: isOneOf(p.area, ['all', ...AREAS, 'avoid'] as const) ? p.area : d.area,
    sizeFilter: isOneOf(p.sizeFilter, ['all', ...SIZES] as const) ? p.sizeFilter : d.sizeFilter,
    sort: isOneOf(p.sort, ['size', 'created'] as const) ? p.sort : d.sort,
    lastArea: isOneOf(p.lastArea, AREAS) ? p.lastArea : d.lastArea,
    lastSize: isOneOf(p.lastSize, SIZES) ? p.lastSize : d.lastSize,
    dockOpen: typeof p.dockOpen === 'boolean' ? p.dockOpen : d.dockOpen,
    palette: isPaletteId(p.palette) ? p.palette : d.palette,
    installGuideDone: typeof p.installGuideDone === 'boolean' ? p.installGuideDone : d.installGuideDone,
    collapsed: sanitizeCollapsed(p.collapsed),
    dayStartHour: isDayStartHour(p.dayStartHour) ? p.dayStartHour : d.dayStartHour,
    weekStart: p.weekStart === 0 || p.weekStart === 1 ? p.weekStart : d.weekStart,
    themeBarCollapsed: typeof p.themeBarCollapsed === 'boolean' ? p.themeBarCollapsed : d.themeBarCollapsed,
    offDay: isStr(p.offDay) && /^\d{4}-\d{2}-\d{2}$/.test(p.offDay) ? p.offDay : undefined,
    // 時間帯の区切りは、使える値のときだけ3つの時刻を残す（変な値は欄ごと捨てて初期値。40-2章）
    ...(isValidDaypartStarts(p.daypartStarts)
      ? { daypartStarts: { morning: p.daypartStarts.morning, noon: p.daypartStarts.noon, night: p.daypartStarts.night } }
      : {}),
    recentTags: sanitizeRecentTags(p.recentTags, items),
    // この機能より前から使っている人（欄が無い）には、今さらチュートリアルや吹き出しを出さない（2026-12-01 の設計）
    tutorialDone: typeof p.tutorialDone === 'boolean' ? p.tutorialDone : true,
    checkHintDone: typeof p.checkHintDone === 'boolean' ? p.checkHintDone : true,
    shareWorkOn: p.shareWorkOn === true,
    shareMode: isOneOf(p.shareMode, ['text', 'image', 'both'] as const) ? p.shareMode : d.shareMode,
    favoriteTags: sanitizeFavoriteTags(p.favoriteTags),
    origin: ORIGINS.find((o) => o.id === p.origin)?.id ?? d.origin,
    // 最後にバックアップを書き出した日時。日時として読めるときだけ残す（変な値は欄ごと捨てる）
    ...(isStr(p.lastBackupAt) && !Number.isNaN(Date.parse(p.lastBackupAt)) ? { lastBackupAt: p.lastBackupAt } : {}),
  };
}

/** お気に入りのタグ。配列でなければ []。文字列だけを整えて残し、空・重なりを捨て、5つまで（27章） */
function sanitizeFavoriteTags(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const raw of v) {
    if (!isStr(raw)) continue;
    const t = cleanTag(raw);
    if (t !== '' && !out.includes(t)) out.push(t);
    if (out.length === MAX_FAVORITE_TAGS) break;
  }
  return out;
}

/** 最近のタグ。文字列だけの配列なら整えて使い、無い・変な値なら項目から作る */
function sanitizeRecentTags(v: unknown, items: Item[]): string[] {
  if (!Array.isArray(v) || !v.every(isStr)) return recentFromItems(items);
  const out: string[] = [];
  for (const raw of v) {
    const t = cleanTag(raw);
    if (t !== '' && !isPresetTag(t) && !out.includes(t)) out.push(t);
  }
  return out.slice(0, MAX_RECENT_TAGS);
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 開いた日。無い・変な値なら、完了の記録がある日から作る（2026-11-30 の案1）。変な日付は捨て、昇順・重複なしにする */
function sanitizeVisit(v: unknown, logs: Log[], dayStartHour: number): Visit {
  const days = typeof v === 'object' && v !== null ? (v as Record<string, unknown>).days : undefined;
  if (!Array.isArray(days)) return { days: daysFromLogs(logs, dayStartHour) };
  return { days: [...new Set(days.filter((d): d is string => isStr(d) && DAY_RE.test(d)))].sort() };
}

/** やらないことは1件ずつ確かめ、形の変なものだけ捨てる。やらなかった日の変な日付も捨てる（ほかのデータを失わないため） */
function sanitizeAvoids(v: unknown): Avoid[] {
  if (!Array.isArray(v)) return [];
  const out: Avoid[] = [];
  for (const x of v) {
    if (typeof x !== 'object' || x === null) continue;
    const a = x as Record<string, unknown>;
    if (!isStr(a.id) || !isStr(a.title) || !isStr(a.createdAt) || !(a.graduatedAt === undefined || isStr(a.graduatedAt))) continue;
    const days = Array.isArray(a.days) ? [...new Set(a.days.filter((d): d is string => isStr(d) && DAY_RE.test(d)))].sort() : [];
    const avoid: Avoid = { id: a.id, title: a.title, createdAt: a.createdAt, days };
    if (isStr(a.graduatedAt)) avoid.graduatedAt = a.graduatedAt;
    if (a.share === true) avoid.share = true;
    out.push(avoid);
  }
  return out;
}

/** テーマは1件ずつ確かめ、形の変なものだけ捨てる。分野ごとに先頭3件まで（テーマのせいでほかのデータを失わないため） */
function sanitizeThemes(v: unknown): Theme[] {
  if (!Array.isArray(v)) return [];
  const ok = v.filter((t): t is Theme => {
    if (typeof t !== 'object' || t === null) return false;
    const x = t as Record<string, unknown>;
    return isStr(x.id) && isOneOf(x.area, AREAS) && isStr(x.text) && x.text.trim() !== '';
  });
  return AREAS.flatMap((a) => ok.filter((t) => t.area === a).slice(0, MAX_THEMES)).map((t) => ({ id: t.id, area: t.area, text: t.text }));
}

/** 'YYYY-MM-DD' の形で、暦にある日付か（2026-13-01・2026-02-30 などは false） */
const isDay = (v: unknown): v is string => {
  if (!isStr(v) || !DAY_RE.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
};

/** テーマの歩み（17章）。配列でなければ []。分野・文字・日付（有るなら暦にある 'YYYY-MM-DD'。両方あれば始まり ≦ 終わり）の正しい行だけ残す */
function sanitizeThemeLog(v: unknown): ThemeLogEntry[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((t): ThemeLogEntry[] => {
    if (typeof t !== 'object' || t === null) return [];
    const x = t as Record<string, unknown>;
    if (!isOneOf(x.area, AREAS) || !isStr(x.text) || x.text.trim() === '') return [];
    if ((x.from !== undefined && !isDay(x.from)) || (x.to !== undefined && !isDay(x.to))) return [];
    if (isStr(x.from) && isStr(x.to) && x.from > x.to) return [];
    const e: ThemeLogEntry = { area: x.area, text: x.text };
    if (x.from !== undefined) e.from = x.from as string;
    if (x.to !== undefined) e.to = x.to as string;
    return [e];
  });
}

/** 1日の始まりとして選べる時刻（0〜12時の整数。要件 N-9） */
const isDayStartHour = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 12;

/**
 * 項目・記録の所要時間は、時間ありで正しい分数のときだけ残す。
 * 変な値は分数だけを取り除いて読む（そのせいで項目や記録まで失わないため）
 */
function dropBadMinutes<T extends { size: Size; minutes?: unknown }>(x: T): T {
  if (!('minutes' in x) || (x.size === 'long' && isValidMinutes(x.minutes))) return x;
  const { minutes: _drop, ...rest } = x;
  return rest as T;
}

/** 記録の写真のIDは中身のある文字列のときだけ残す。変な値は写真のIDだけを取り除いて読む（そのせいで記録を失わないため。P-5） */
function dropBadPhotoId(log: Log): Log {
  if (!('photoId' in log) || (typeof log.photoId === 'string' && log.photoId !== '')) return log;
  const { photoId: _drop, ...rest } = log;
  return rest as Log;
}

/** 項目のメモは中身のある文字列のときだけ残す。変な値・空白だけはメモだけを取り除いて読む（そのせいで項目を失わないため。要件 E-15） */
function dropBadMemo(item: Item): Item {
  if (!('memo' in item) || (typeof item.memo === 'string' && item.memo.trim() !== '')) return item;
  const { memo: _drop, ...rest } = item;
  return rest as Item;
}

/** 「シェアに出さない」の印は true のときだけ残す。変な値は印だけを取り除いて読む（要件 S-8） */
function dropBadNoShare(item: Item): Item {
  if (!('noShare' in item) || item.noShare === true) return item;
  const { noShare: _drop, ...rest } = item;
  return rest as Item;
}

/** 時間帯は朝・昼・夜のときだけ残す。変な値は欄だけを取り除いて読む（そのせいで項目を失わないため。40章） */
function dropBadDaypart(item: Item): Item {
  if (!('daypart' in item) || isOneOf(item.daypart, DAYPARTS)) return item;
  const { daypart: _drop, ...rest } = item;
  return rest as Item;
}

/** 畳んだグループ。short・long を1つずつ確かめ、boolean でなければ開いている（false）にする */
function sanitizeCollapsed(v: unknown): Prefs['collapsed'] {
  const c = (typeof v === 'object' && v !== null && !Array.isArray(v) ? v : {}) as Record<string, unknown>;
  return { short: c.short === true, long: c.long === true };
}

/** 登録先のグループが畳まれていたら開く（登録した項目が見えず「入らなかった」と思わないように） */
const openGroup = (prefs: Prefs, size: Size): Prefs['collapsed'] => ({ ...prefs.collapsed, [size]: false });

function parseState(raw: string): AppState | null {
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  return parseStateValue(v);
}

/** 保存データの形を確かめて読む（JSON を読んだあとの値から。バックアップの読み込みでも使う。24章）。読めなければ null */
export function parseStateValue(v: unknown): AppState | null {
  if (typeof v !== 'object' || v === null) return null;
  const s = v as Record<string, unknown>;
  if (s.version !== 1 || !Array.isArray(s.items) || !Array.isArray(s.logs)) return null;
  if (!s.items.every(isItem) || !s.logs.every(isLog)) return null;
  const items = s.items.map(dropBadMinutes).map(dropBadMemo).map(dropBadNoShare).map(dropBadDaypart);
  const logs = s.logs.map(dropBadMinutes).map(dropBadPhotoId);
  const prefs = sanitizePrefs(s.prefs, items);
  return {
    version: 1,
    items,
    logs,
    themes: sanitizeThemes(s.themes),
    themeLog: sanitizeThemeLog(s.themeLog),
    avoids: sanitizeAvoids(s.avoids),
    visit: sanitizeVisit(s.visit, logs, prefs.dayStartHour),
    prefs,
  };
}

/** 壊れたデータを別キーへ退避する。同じ中身の退避キーが既にあれば作らない。成功したら true */
function backupBroken(storage: Storage, raw: string, now: Date): boolean {
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key?.startsWith(BROKEN_KEY_PREFIX) && storage.getItem(key) === raw) return true;
  }
  try {
    storage.setItem(BROKEN_KEY_PREFIX + now.getTime(), raw);
    return true;
  } catch {
    return false;
  }
}

/** 読み込みの結果。退避に失敗したときは、元のデータを上書きしないよう保存を止める（canSave=false）。broken は読めなかったとき true */
function load(storage: Storage, now: Date): { state: AppState; canSave: boolean; broken: boolean } {
  const raw = storage.getItem(STORAGE_KEY);
  if (raw === null) return { state: initialState(), canSave: true, broken: false };
  const parsed = parseState(raw);
  if (parsed) return { state: parsed, canSave: true, broken: false };
  return { state: initialState(), canSave: backupBroken(storage, raw, now), broken: true };
}

/**
 * 保存データを読む。無ければ初期状態。
 * 読めない・形が違うときは、元の文字列を消さずに別キーへ退避してから初期状態で始める（データを失わないため）。
 */
export function loadState(storage: Storage, now: Date = new Date()): AppState {
  return load(storage, now).state;
}

export function saveState(storage: Storage, state: AppState): void {
  storage.setItem(STORAGE_KEY, JSON.stringify(state));
}

const clone = (s: AppState): AppState => JSON.parse(JSON.stringify(s)) as AppState;

/**
 * 項目・記録のIDを作る。crypto.randomUUID は安全な接続（https・localhost）でしか使えないため、
 * スマホから LAN の http で開いたときなどは、どこでも使える crypto.getRandomValues で作る。
 */
function makeId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function createStore(
  storage: Storage,
  opts: { now?: () => Date; newId?: () => string; onSaveError?: (e: unknown) => void } = {},
): Store {
  const now = opts.now ?? (() => new Date());
  const newId = opts.newId ?? makeId;
  const onSaveError = opts.onSaveError ?? (() => {});
  let { state, canSave, broken } = load(storage, now());
  /** 「元に戻す」で戻す先。直前の完了・削除・記録の削除・リストに戻すの1段階だけ持つ */
  let undoSnapshot: AppState | null = null;
  const listeners = new Set<(s: AppState) => void>();
  const notify = () => listeners.forEach((fn) => fn(state));

  const commit = (next: AppState) => {
    state = next;
    if (!canSave) {
      onSaveError(new Error('壊れた保存データを退避できなかったため、上書きしないよう保存を止めています'));
    } else {
      try {
        saveState(storage, state);
      } catch (e) {
        onSaveError(e);
      }
    }
    notify();
  };

  return {
    getState: () => state,

    dispatch(action) {
      switch (action.type) {
        case 'add': {
          const items = addItem(state.items, action, now(), newId());
          if (items.length === state.items.length) return;
          undoSnapshot = null;
          const added = items[items.length - 1];
          commit({
            ...state,
            items,
            prefs: {
              ...state.prefs,
              lastArea: action.area,
              lastSize: action.size,
              collapsed: openGroup(state.prefs, action.size),
              // 付けたプリセット外のタグを、タグの候補の先頭に出す
              recentTags: rememberTags(state.prefs.recentTags, added.tags),
            },
          });
          return;
        }
        case 'addMany': {
          // まとめて登録。書いた行の順に並ぶよう、1行目がいちばん新しくなるよう登録日時を1ミリ秒ずつずらす（要件 B-10）
          const n = action.entries.length;
          if (n === 0) return;
          const base = now().getTime();
          // 行ごとの区分（29章。無ければ action の区分）と、行の中の #タグ（B-12）
          const items = action.entries.reduce(
            (acc, e, i) =>
              addItem(acc, { title: e.title, url: e.url, tags: e.tags, area: action.area, size: e.size ?? action.size }, new Date(base + (n - 1 - i)), newId()),
            state.items,
          );
          // 付けたプリセット外のタグを最近のタグへ（1件ずつ登録したときと同じく、行の順に覚える）
          const recentTags = action.entries.reduce((r, e) => rememberTags(r, e.tags ?? []), state.prefs.recentTags);
          let collapsed = openGroup(state.prefs, action.size);
          for (const e of action.entries) if (e.size) collapsed = { ...collapsed, [e.size]: false };
          undoSnapshot = clone(state); // まとめて取り消せる（要件 B-8）
          commit({
            ...state,
            items,
            prefs: { ...state.prefs, lastArea: action.area, lastSize: action.size, collapsed, recentTags },
          });
          return;
        }
        case 'edit': {
          if (action.patch.title !== undefined && action.patch.title.trim() === '') return;
          const before = state.items.find((i) => i.id === action.itemId);
          if (!before) return;
          undoSnapshot = null;
          const items = editItem(state.items, action.itemId, action.patch);
          const after = items.find((i) => i.id === action.itemId) as Item;
          // 新しく付けたタグだけを最近のタグにする（タイトルだけ直したときに、もとからのタグが「最近」にならないように）
          const newTags = after.tags.filter((t) => !before.tags.includes(t));
          // タイトルを直したら、その項目の記録の名前もそろえる（43章 A1。一覧・振り返りのどちらから直しても）。記録の時間は変えない（B1）。
          // 記録の名前が変わるときは、元の名前に戻せるように取り消しを持つ（ほかの直しは今までどおり持たない）
          const renamed = state.logs.some((l) => l.itemId === action.itemId && l.titleSnapshot !== after.title);
          if (renamed) undoSnapshot = clone(state);
          const logs = renamed ? renameLogs(state.logs, action.itemId, after.title) : state.logs;
          commit({ ...state, items, logs, prefs: { ...state.prefs, recentTags: rememberTags(state.prefs.recentTags, newTags) } });
          return;
        }
        case 'complete': {
          const item = state.items.find((i) => i.id === action.itemId);
          if (!item) return;
          const at = now();
          undoSnapshot = clone(state);
          commit({
            ...state,
            items: completeItem(state.items, item.id, action.kind, at),
            logs: addLog(state.logs, item, action.kind, at, newId()),
          });
          return;
        }
        case 'delete': {
          if (!state.items.some((i) => i.id === action.itemId)) return;
          undoSnapshot = clone(state);
          commit({ ...state, items: deleteItem(state.items, action.itemId) });
          return;
        }
        case 'deleteLog': {
          const log = state.logs.find((l) => l.id === action.logId);
          if (!log) return;
          const logs = deleteLog(state.logs, log.id);
          undoSnapshot = clone(state);
          // 項目が残っていれば、最終実施日を残りの記録から計算し直す
          let items = recomputeLastDone(state.items, logs, log.itemId);
          let prefs = state.prefs;
          // 「間違えて完了にした」：完了済みの項目の、最新の完了の記録を消したら、完了の前に戻す（一覧に戻す。2026-11-30 の案1）。
          // 古い完了の記録を消したときは、最新の完了は本当なので完了のまま
          const item = items.find((i) => i.id === log.itemId);
          if (item && !item.active && isLatestLog(state.logs, log)) {
            items = restoreItem(items, item.id);
            prefs = { ...prefs, collapsed: openGroup(prefs, item.size) };
          }
          commit({ ...state, logs, items, prefs });
          return;
        }
        case 'deleteLogAndItem': {
          // 「記録も項目も消す」：誤って登録した項目を、完了の記録ごと片づける。同じ項目のほかの記録は残す（2026-11-30 の案1）
          const log = state.logs.find((l) => l.id === action.logId);
          if (!log) return;
          undoSnapshot = clone(state);
          commit({ ...state, logs: deleteLog(state.logs, log.id), items: deleteItem(state.items, log.itemId) });
          return;
        }
        case 'restore': {
          const item = state.items.find((i) => i.id === action.itemId);
          if (!item || item.active) return;
          undoSnapshot = clone(state);
          commit({
            ...state,
            items: restoreItem(state.items, item.id),
            prefs: { ...state.prefs, collapsed: openGroup(state.prefs, item.size) },
          });
          return;
        }
        case 'setThemes': {
          undoSnapshot = null;
          const themes = setAreaThemes(state.themes, action.area, action.texts, newId);
          const textsOf = (list: Theme[]) => list.filter((t) => t.area === action.area).map((t) => t.text);
          // テーマの歩み（17章）。保存前と保存後の文字を比べ、1日の区切りで分けた今日で記録する
          const today = logicalDay(now(), state.prefs.dayStartHour);
          const themeLog = recordThemeLog(state.themeLog, action.area, textsOf(state.themes), textsOf(themes), today);
          commit({ ...state, themes, themeLog });
          return;
        }
        case 'addAvoid': {
          const avoids = addAvoid(state.avoids, action.title, now(), newId());
          if (avoids.length === state.avoids.length) return;
          undoSnapshot = null;
          commit({ ...state, avoids });
          return;
        }
        case 'toggleAvoidDay': {
          if (!state.avoids.some((a) => a.id === action.avoidId)) return;
          // もう一度押せば戻るので、元に戻す先は持たない
          undoSnapshot = null;
          commit({ ...state, avoids: toggleAvoidDay(state.avoids, action.avoidId, logicalDay(now(), state.prefs.dayStartHour)) });
          return;
        }
        case 'graduateAvoid': {
          if (!state.avoids.some((a) => a.id === action.avoidId)) return;
          undoSnapshot = clone(state);
          commit({ ...state, avoids: graduateAvoid(state.avoids, action.avoidId, now()) });
          return;
        }
        case 'restoreAvoid': {
          if (!state.avoids.some((a) => a.id === action.avoidId)) return;
          undoSnapshot = clone(state);
          commit({ ...state, avoids: restoreAvoid(state.avoids, action.avoidId) });
          return;
        }
        case 'setAvoidShare': {
          if (!state.avoids.some((a) => a.id === action.avoidId)) return;
          undoSnapshot = null;
          commit({ ...state, avoids: setAvoidShare(state.avoids, action.avoidId, action.share) });
          return;
        }
        case 'editAvoid': {
          if (action.title.trim() === '' || !state.avoids.some((a) => a.id === action.avoidId)) return;
          undoSnapshot = null;
          commit({ ...state, avoids: editAvoid(state.avoids, action.avoidId, action.title) });
          return;
        }
        case 'deleteAvoid': {
          if (!state.avoids.some((a) => a.id === action.avoidId)) return;
          undoSnapshot = clone(state);
          commit({ ...state, avoids: deleteAvoid(state.avoids, action.avoidId) });
          return;
        }
        case 'setLogPhoto': {
          const log = state.logs.find((l) => l.id === action.logId);
          if (!log) return;
          if (action.photoId === undefined) {
            if (log.photoId === undefined) return;
            // 写真を外す：元に戻せる（本体は次に開いたときに片づける。20章の案A）
            undoSnapshot = clone(state);
          } else if (undoSnapshot) {
            // 写真を付ける：元に戻す先はそのまま（完了のトーストの「元に戻す」を効かせたまま）。
            // 元に戻す先にも同じ記録があれば同じ写真を付ける（ほかの操作を元に戻したときに、付けた写真が外れないように）
            undoSnapshot = { ...undoSnapshot, logs: setLogPhoto(undoSnapshot.logs, log.id, action.photoId) };
          }
          commit({ ...state, logs: setLogPhoto(state.logs, log.id, action.photoId) });
          return;
        }
        case 'recordVisit': {
          const today = logicalDay(now(), state.prefs.dayStartHour);
          if (state.visit.days.includes(today)) return;
          // 元に戻す先はそのまま（開いただけで、直前の完了などを戻せなくならないように）
          commit({ ...state, visit: { days: recordVisit(state.visit.days, today) } });
          return;
        }
        case 'renameTag': {
          const to = cleanTag(action.to);
          const items = renameTagInItems(state.items, action.from, to);
          // 最近のタグはプリセット外だけ（プリセットの名前に変えたときは最近のタグから外す。読み直したときと食い違わないように）
          const recentTags = renameInList(state.prefs.recentTags, action.from, to).filter((t) => !isPresetTag(t));
          const favoriteTags = renameInList(state.prefs.favoriteTags, action.from, to);
          const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((t, k) => t === b[k]);
          // 何も変わらないときは何もしない（直前の「元に戻す」も残す）
          if (items.every((i, k) => i === state.items[k]) && sameList(recentTags, state.prefs.recentTags) && sameList(favoriteTags, state.prefs.favoriteTags)) return;
          undoSnapshot = clone(state);
          commit({ ...state, items, prefs: { ...state.prefs, recentTags, favoriteTags } });
          return;
        }
        case 'deleteTag': {
          const items = removeTagFromItems(state.items, action.tag);
          const recentTags = state.prefs.recentTags.filter((t) => t !== action.tag);
          const favoriteTags = state.prefs.favoriteTags.filter((t) => t !== action.tag);
          const changed =
            items.some((i, k) => i !== state.items[k]) ||
            recentTags.length !== state.prefs.recentTags.length ||
            favoriteTags.length !== state.prefs.favoriteTags.length;
          if (!changed) return;
          undoSnapshot = clone(state);
          commit({ ...state, items, prefs: { ...state.prefs, recentTags, favoriteTags } });
          return;
        }
        case 'setPrefs': {
          undoSnapshot = null;
          commit({ ...state, prefs: { ...state.prefs, ...action.patch } });
          return;
        }
      }
    },

    undo() {
      if (!undoSnapshot) return;
      const prev = undoSnapshot;
      undoSnapshot = null;
      // 開いた日の記録は戻さない（日付が変わってから戻しても、今日の記録が消えないように）
      commit({ ...prev, visit: state.visit });
    },

    canUndo: () => undoSnapshot !== null,

    photoIdsInUse() {
      // 保存データ（ほかのタブがあとから保存したものかもしれない）の記録も入れる。storage イベントが届く前に片づけが走っても消さないため
      const raw = storage.getItem(STORAGE_KEY);
      const savedLogs = (raw !== null && parseState(raw)?.logs) || [];
      const ids = new Set<string>();
      for (const l of [...state.logs, ...(undoSnapshot?.logs ?? []), ...savedLogs]) if (l.photoId !== undefined) ids.add(l.photoId);
      return [...ids];
    },

    photoCleanupAllowed() {
      if (broken) return false;
      for (let i = 0; i < storage.length; i++) if (storage.key(i)?.startsWith(BROKEN_KEY_PREFIX)) return false;
      return true;
    },

    reload() {
      ({ state, canSave, broken } = load(storage, now()));
      undoSnapshot = null;
      notify();
    },

    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    replaceAll(next) {
      try {
        saveState(storage, next);
      } catch {
        return false;
      }
      state = next;
      // 利用者が戻すと決めた（確認で知らせた）ので、壊れたデータの退避に失敗して止めていた保存も再開する
      canSave = true;
      broken = false;
      undoSnapshot = null;
      notify();
      return true;
    },

    unsavedBrokenData: () => !canSave,

    resetAll() {
      // 先にキーを集めてから消す（消しながら数えると番号がずれるため）。clear() は使わない
      const keys: string[] = [];
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (k !== null && k.startsWith(KEY_PREFIX)) keys.push(k);
      }
      for (const k of keys) storage.removeItem(k);
      state = initialState();
      // 利用者が消すと決めたので、壊れたデータの退避に失敗して止めていた保存も再開する
      canSave = true;
      broken = false;
      undoSnapshot = null;
      notify();
    },
  };
}
