// アプリ全体で使うデータの形。保存データ（localStorage の yaruzo-list:data）もこの形。
// 形を変えるときは version を上げ、src/state/store.ts で古い形からの移行を書く。
// ただし項目を足すだけのときは version を変えず、読み込み時に足りない所を初期値で補う（store.ts の sanitize）。

import type { WeekStart } from './day';
import type { Daypart, DaypartStarts } from './daypart';
import type { PaletteId } from './palettes';
import type { Origin } from './trip';

export type Area = 'work' | 'private';
export type Size = 'short' | 'long';
export type CompleteKind = 'once' | 'repeat';
/** シェアの形（22章）。文章・画像カード・両方 */
export type ShareMode = 'text' | 'image' | 'both';

export interface Item {
  id: string;
  title: string;
  tags: string[];
  url?: string;
  /** メモ（複数行・任意。要件 E-15）。編集画面だけで書ける。空なら持たない */
  memo?: string;
  /** 「シェアに出さない」にした項目だけ持つ（要件 S-8。初期値は出す） */
  noShare?: true;
  area: Area;
  size: Size;
  /** 時間ありの所要時間（分。要件 E-14）。無ければ60分。5分の項目は持たない */
  minutes?: number;
  /** false = 単発で完了済み（一覧に出さない） */
  active: boolean;
  /** ISO 日時 */
  createdAt: string;
  lastDoneAt?: string;
  lastCompleteKind?: CompleteKind;
  when: 'any' | 'weekday' | 'holiday';
  /** 時間帯（40章）。無ければいつでも */
  daypart?: Daypart;
}

/** テーマ（要件 T-1。分野ごとに3つまで。順番は配列の並び） */
export interface Theme {
  id: string;
  area: Area;
  text: string;
}

/**
 * テーマの歩み（17章）。テーマを書き換えた・消したとき、前のテーマを期間付きで残す。
 * from・to は 1日の区切りで分けた 'YYYY-MM-DD'。to が無い行は「今のテーマの始まりの日」の控え。
 * from が無い行は、この機能より前から書いてあったテーマ（始まりの日が分からない）。
 */
export interface ThemeLogEntry {
  area: Area;
  text: string;
  from?: string;
  to?: string;
}

/** やらないこと（要件 A-1〜A-8）。分野・時間区分は持たない */
export interface Avoid {
  id: string;
  title: string;
  createdAt: string;
  /** 卒業した日時。あれば一覧から外す（要件 A-4） */
  graduatedAt?: string;
  /** 「シェアに出す」にしたやらないことだけ持つ（要件 S-8・A-8。初期値は出さない） */
  share?: true;
  /** やらなかった日（1日の始まりで区切った 'YYYY-MM-DD'。昇順）。やってしまった日は記録しない（要件 A-6） */
  days: string[];
}

/** 開いた日の記録（要件 V-1〜V-4・H-5）。連続・最高・通算は days から毎回計算する */
export interface Visit {
  /** 開いた日（1日の始まりで区切った 'YYYY-MM-DD'。昇順・重複なし） */
  days: string[];
}

export interface Log {
  id: string;
  itemId: string;
  /** 項目を削除しても履歴に出せるように、完了時のタイトルを控える */
  titleSnapshot: string;
  size: Size;
  /** 完了した時点の所要時間（分）。無ければ size から（5分＝5、時間あり＝60） */
  minutes?: number;
  doneAt: string;
  kind: CompleteKind;
  /** 写真のID（本体は IndexedDB yaruzo-list の photos。要件 P-5。20章）。写真が無ければ持たない */
  photoId?: string;
}

export interface Prefs {
  /** 表示中のタブ。'avoid' は「やらないこと」（要件 A-1） */
  area: 'all' | Area | 'avoid';
  sizeFilter: 'all' | Size;
  sort: 'size' | 'created';
  /** 「すべて」タブで登録するときの分野の初期値 */
  lastArea: Area;
  lastSize: Size;
  dockOpen: boolean;
  /** 配色（要件 L-12）。古いデータに無いときは標準 */
  palette: PaletteId;
  /** ホーム画面追加の案内を見終えたか（要件 O-1） */
  installGuideDone: boolean;
  /** 時間順の一覧で、各グループを畳んでいるか（要件 L-13）。古いデータに無いときは両方開く */
  collapsed: Record<Size, boolean>;
  /** 1日の始まり（0〜12時。要件 N-9）。古いデータに無いときは4 */
  dayStartHour: number;
  /** 週の始まり（0＝日曜・1＝月曜。要件 N-9）。古いデータに無いときは月曜 */
  weekStart: WeekStart;
  /** テーマの1行を畳んでいるか（要件 T-2）。古いデータに無いときは畳む */
  themeBarCollapsed: boolean;
  /** 「今日は休み」にした日（要件 W-2。区切りの時刻で分けた日付 'YYYY-MM-DD'）。その日だけ休日の並びになる */
  offDay?: string;
  /** 時間帯の区切り（朝・昼・夜の始まり。40-2章）。初期値（4・11・17時）のままなら持たない */
  daypartStarts?: DaypartStarts;
  /** 最近使ったプリセット外のタグ（新しい順・3つまで。タグの候補の先頭に出す）。古いデータに無いときは項目から作る */
  recentTags: string[];
  /** チュートリアルを終えたか（スキップを含む。要件 O-3）。保存データが無い初回だけ false。古いデータに無いときは true */
  tutorialDone: boolean;
  /** 「やったらここをタップ」の吹き出しを出し終えたか（要件 O-4）。古いデータに無いときは true */
  checkHintDone: boolean;
  /** シェアで仕事の項目を✓にしたか（前回の状態。初期値・古いデータは false。要件 S-2） */
  shareWorkOn: boolean;
  /** シェアの形（前回シェアできたときの形。初期値・古いデータ・変な値は 'text'。22章） */
  shareMode: ShareMode;
  /** 最後にバックアップを書き出した日時（ISO。24章）。無ければまだ書き出していない */
  lastBackupAt?: string;
  /** お気に入りのタグ（要件 L-9。27章。並び順のまま・5つまで。初期値・古いデータは []） */
  favoriteTags: string[];
  /** 積み上げの出発地（30章。初期値・古いデータ・変な値は東京） */
  origin: Origin;
}

export interface AppState {
  version: 1;
  items: Item[];
  logs: Log[];
  /** 古いデータに無いときは [] */
  themes: Theme[];
  /** テーマの歩み。古いデータに無いときは [] */
  themeLog: ThemeLogEntry[];
  /** やらないこと。古いデータに無いときは [] */
  avoids: Avoid[];
  /** 開いた日。古いデータに無いときは、完了の記録がある日から作る */
  visit: Visit;
  prefs: Prefs;
}
