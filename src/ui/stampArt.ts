// スタンプの絵柄の線画（31章）。アプリのアイコンと同じく線で描き、色は currentColor（絵柄の色を呼び出し側で付ける）。
// 線は SVG の path の d で持ち、画面（SVG）とシェアの画像（canvas の Path2D。42章）の両方で同じものを使う。
const ART: Record<string, string[]> = {
  me: ['M12 20v-7', 'M12 13c0-4 3-6 7-6 0 4-3 6-7 6z', 'M12 15c0-3-2-5-6-5 0 3 2 5 6 5z'],
  ha: ['M5 19C5 10 11 5 19 5c0 8-5 14-14 14z', 'M5 19l9-9'],
  hana: ['M9.6 12a2.4 2.4 0 1 0 4.8 0a2.4 2.4 0 1 0-4.8 0', 'M12 9.6c-1.4-3.2.6-5.6 0-5.6s1.4 2.4 0 5.6zM12 14.4c1.4 3.2-.6 5.6 0 5.6s-1.4-2.4 0-5.6zM9.6 12c-3.2 1.4-5.6-.6-5.6 0s2.4-1.4 5.6 0zM14.4 12c3.2-1.4 5.6.6 5.6 0s-2.4 1.4-5.6 0z'],
  tsuki: ['M16 4a8 8 0 1 0 4 13A7 7 0 0 1 16 4z'],
  hoshi: ['M12 4l2.3 5 5.2.5-4 3.6 1.2 5.2L12 15.6 7.3 18.3l1.2-5.2-4-3.6 5.2-.5z'],
  yama: ['M3 19l6-10 4 6 2-3 6 7z', 'M8 11l1-2 1.6 2.4'],
  nami: ['M3 10c3 0 3-3 6-3s3 3 6 3 3-3 6-3', 'M3 16c3 0 3-3 6-3s3 3 6 3 3-3 6-3'],
  kumo: ['M7 17h10a4 4 0 0 0 0-8 5 5 0 0 0-9.6 1.5A3.3 3.3 0 0 0 7 17z'],
  kasa: ['M4 12a8 8 0 0 1 16 0z', 'M12 12v6a2 2 0 0 1-4 0'],
  neko: ['M6 9l1-4 3 3h4l3-3 1 4v4a6 6 0 0 1-12 0z', 'M10 13h.01M14 13h.01'],
  sakana: ['M4 12c3-4 8-5 12-2l4-3v10l-4-3c-4 3-9 2-12-2z', 'M8 11h.01'],
  ocha: ['M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z', 'M16 10h2a2 2 0 0 1 0 4h-2', 'M9 6c0-1 1-1 1-2M12 6c0-1 1-1 1-2'],
};

/** 絵柄の線（path の d の並び。24×24 の中に描く。知らない絵柄は []） */
export function stampPaths(id: string): string[] {
  return [...(ART[id] ?? [])];
}

/** 絵柄の SVG（読み上げでは読まない。名前は呼び出し側で付ける） */
export function stampSvg(id: string, size: number): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${stampPaths(id).map((d) => `<path d="${d}"/>`).join('')}</svg>`;
}
