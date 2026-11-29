// アプリ全体で使うデータの形。保存データ（localStorage の yaruzo-list:data）もこの形。
// 形を変えるときは version を上げ、src/state/store.ts で古い形からの移行を書く。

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
}

export interface AppState {
  version: 1;
  items: Item[];
  logs: Log[];
  prefs: Prefs;
}
