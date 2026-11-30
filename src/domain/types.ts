// アプリ全体で使うデータの形。保存データ（localStorage の yaruzo-list:data）もこの形。
// 形を変えるときは version を上げ、src/state/store.ts で古い形からの移行を書く。

import type { PaletteId } from './palettes';

export type Area = 'work' | 'private';
export type Size = 'short' | 'long';
export type CompleteKind = 'once' | 'repeat';

export interface Item {
  id: string;
  title: string;
  tags: string[];
  url?: string;
  area: Area;
  size: Size;
  /** false = 単発で完了済み（一覧に出さない） */
  active: boolean;
  /** ISO 日時 */
  createdAt: string;
  lastDoneAt?: string;
  lastCompleteKind?: CompleteKind;
  when: 'any' | 'weekday' | 'holiday';
}

export interface Log {
  id: string;
  itemId: string;
  /** 項目を削除しても履歴に出せるように、完了時のタイトルを控える */
  titleSnapshot: string;
  size: Size;
  doneAt: string;
  kind: CompleteKind;
}

export interface Prefs {
  area: 'all' | Area;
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
}

export interface AppState {
  version: 1;
  items: Item[];
  logs: Log[];
  prefs: Prefs;
}
