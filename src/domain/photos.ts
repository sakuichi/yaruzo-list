// 写真（段階8。要件 P-3・P-6・P-7。20章）の純粋関数。写真の本体は src/state/photoStore.ts（IndexedDB）。

/** 保存してある写真のうち、どこからも使われていないもの（次に開いたときに消す。20章の案A）。storedIds の並びのまま */
export function unusedPhotoIds(storedIds: string[], inUse: string[]): string[] {
  const used = new Set(inUse);
  return storedIds.filter((id) => !used.has(id));
}

/** 長辺が max 以下になるよう、縦横比を保って縮める（拡大はしない。四捨五入、最小1） */
export function fitSize(width: number, height: number, max: number): { width: number; height: number } {
  const long = Math.max(width, height);
  if (long <= max) return { width, height };
  const r = max / long;
  return { width: Math.max(1, Math.round(width * r)), height: Math.max(1, Math.round(height * r)) };
}

/** 設定画面の「写真 32枚・6MB」（要件 P-7） */
export function formatPhotoUsage(count: number, bytes: number): string {
  if (count === 0) return '写真 0枚';
  const kb = Math.round(bytes / 1024);
  let size: string;
  if (kb < 1024) {
    size = `${Math.max(1, kb)}KB`;
  } else {
    const mb = bytes / 1048576;
    size = `${mb < 10 ? String(Math.round(mb * 10) / 10) : Math.round(mb)}MB`;
  }
  return `写真 ${count}枚・${size}`;
}
