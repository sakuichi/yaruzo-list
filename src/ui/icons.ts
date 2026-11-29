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
};
