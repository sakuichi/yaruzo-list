// シェア文を送る（要件 S-4・S-5）。アプリ自身はどこにも送らず、端末の共有メニューかクリップボードに渡すだけ。
// - 共有メニュー（navigator.share）があれば開く。閉じただけ（AbortError）なら取り消し
// - 共有メニューが無い・使えないときは、クリップボードにコピー
// - どちらもだめなら failed（確認画面で「長押しでコピー」を出す）

export type SendResult = 'shared' | 'copied' | 'canceled' | 'failed';

export async function sendShare(text: string): Promise<SendResult> {
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ text });
      return 'shared';
    } catch (e) {
      if ((e as { name?: unknown } | null)?.name === 'AbortError') return 'canceled';
      // そのほかのエラー（この形式は送れない など）はコピーに切り替える
    }
  }
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return 'copied';
    }
  } catch {
    // コピーできない（安全な接続でない・許可されない）ときは failed
  }
  return 'failed';
}
