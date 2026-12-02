// 線で描いたアイコン（絵文字は使わない）。色は currentColor に従う。
const svg = (size: number, body: string) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

export const icons = {
  bag: (s = 14) => svg(s, '<rect x="3.5" y="7.5" width="17" height="12" rx="2"/><path d="M9 7.5V5.8A1.8 1.8 0 0 1 10.8 4h2.4A1.8 1.8 0 0 1 15 5.8v1.7M3.5 12.5h17"/>'),
  home: (s = 14) => svg(s, '<path d="M4 11l8-6.5 8 6.5M6 9.5V19.5h12V9.5"/>'),
  plus: (s = 24) => svg(s, '<path d="M12 5v14M5 12h14" stroke-width="2.4"/>'),
  down: (s = 20) => svg(s, '<path d="M7 10l5 5 5-5"/>'),
  sort: (s = 16) => svg(s, '<path d="M8 5v14M8 19l-3-3M8 19l3-3M16 19V5M16 5l-3 3M16 5l3 3"/>'),
  check: (s = 18) => svg(s, '<path d="M5 12.5l4.5 4.5L19 7.5" stroke-width="2.4"/>'),
  repeat: (s = 18) => svg(s, '<path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.6L4 15.5M4 20v-4.5h4.5"/>'),
  link: (s = 16) => svg(s, '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
  lock: (s = 13) => svg(s, '<rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>'),
  // ---- 段階2 ----
  gear: (s = 22) => svg(s, '<path d="M9.9 5.8L10.1 3.2L13.9 3.2L14.1 5.8L16.3 7L18.7 6L20.6 9.2L18.5 10.7L18.5 13.3L20.6 14.8L18.7 18L16.3 17L14.1 18.2L13.9 20.8L10.1 20.8L9.9 18.2L7.7 17L5.3 18L3.4 14.8L5.5 13.3L5.5 10.7L3.4 9.2L5.3 6L7.7 7Z" stroke-width="1.7"/><circle cx="12" cy="12" r="2.8" stroke-width="1.7"/>'),
  clipboard: (s = 18) => svg(s, '<rect x="6" y="4.5" width="12" height="16" rx="2"/><path d="M9.5 4.5V3.8c0-.7.5-1.3 1.2-1.3h2.6c.7 0 1.2.6 1.2 1.3v.7M9 10h6M9 14h4" stroke-width="1.8"/>'),
  // ---- 段階3 ----
  /** 振り返り（カレンダー） */
  calendar: (s = 22) => svg(s, '<rect x="4" y="5.5" width="16" height="14.5" rx="2.5" stroke-width="1.7"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" stroke-width="1.7"/>'),
  /** 戻る（左向きの矢印） */
  back: (s = 18) => svg(s, '<path d="M19 12H5M11 6l-6 6 6 6"/>'),
  /** 編集（鉛筆） */
  pencil: (s = 16) => svg(s, '<path d="M15.5 5.5l3 3L9 18H6v-3z" stroke-width="1.8"/><path d="M13.5 7.5l3 3" stroke-width="1.8"/>'),
  /** メモあり（紙に線） */
  memo: (s = 12) => svg(s, '<path d="M6 3.5h9l3.5 3.5v13.5H6z" stroke-width="1.8"/><path d="M9 11h6M9 14.5h6M9 18h3.5" stroke-width="1.8"/>'),
  // ---- 段階4-2 ----
  /** やらないこと（丸に斜線） */
  avoid: (s = 14) => svg(s, '<circle cx="12" cy="12" r="8"/><path d="M6.5 17.5l11-11"/>'),
  chevron: (s = 16) => svg(s, '<path d="M9 6l6 6-6 6"/>'),
  /** Safari の共有ボタン（四角から上向きの矢印） */
  share: (s = 18) => svg(s, '<path d="M12 3.5v11M8 7l4-3.5L16 7M7 10.5H5.5v9.5h13v-9.5H17" stroke-width="1.8"/>'),
  /** Safari の「ホーム画面に追加」 */
  plusSquare: (s = 18) => svg(s, '<rect x="4" y="4" width="16" height="16" rx="3.5"/><path d="M12 8.5v7M8.5 12h7" stroke-width="1.8"/>'),
  // ---- おまかせ（25章） ----
  /** おまかせ（サイコロ） */
  dice: (s = 14) => svg(s, '<rect x="4" y="4" width="16" height="16" rx="3.5"/><circle cx="9" cy="9" r="1.2" fill="currentColor" stroke="none"/><circle cx="15" cy="15" r="1.2" fill="currentColor" stroke="none"/><circle cx="15" cy="9" r="1.2" fill="currentColor" stroke="none"/><circle cx="9" cy="15" r="1.2" fill="currentColor" stroke="none"/>'),
  // ---- 段階8 ----
  /** 写真を付ける（カメラ） */
  camera: (s = 18) => svg(s, '<path d="M4 8.5h3.2L8.8 6h6.4l1.6 2.5H20v10.5H4z" stroke-width="1.8"/><circle cx="12" cy="13.5" r="3.2" stroke-width="1.8"/>'),
};
