// シェア文・写真を送る（要件 S-4・S-5・P-8・P-9）。アプリ自身はどこにも送らず、端末の共有メニュー・クリップボード・ダウンロードに渡すだけ。
// - 共有メニュー（navigator.share）があれば開く。閉じただけ（AbortError）なら取り消し
// - 共有メニューが無い・使えないときは、クリップボードにコピー（写真は送れないので文章だけ）
// - どちらもだめなら failed（確認画面で「長押しでコピー」を出す）
// iPhone では押した直後でないと共有メニューが開かないため、navigator.share は await より前に呼ぶ。

/**
 * copied-text-only：写真を渡せない環境なので文章だけコピーした。
 * copied-share-failed：写真付きの共有メニューが開けなかった（押した直後の扱いが切れた など）ので文章だけコピーした
 */
export type SendResult = 'shared' | 'copied' | 'copied-text-only' | 'copied-share-failed' | 'canceled' | 'failed';

const isAbort = (e: unknown) => (e as { name?: unknown } | null)?.name === 'AbortError';

/** その写真を共有メニューに渡せるか（canShare が無いブラウザは渡せないとみなす） */
function canShareFiles(data: ShareData): boolean {
  try {
    return typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare(data);
  } catch {
    return false;
  }
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // コピーできない（安全な接続でない・許可されない）
  }
  return false;
}

export async function sendShare(text: string, files?: File[]): Promise<SendResult> {
  const withFiles = files !== undefined && files.length > 0;
  if (withFiles) {
    // 写真付き（P-8）。渡せない環境では文章だけをコピーする（21章の決めごと C）
    if (canShareFiles({ text, files })) {
      try {
        await navigator.share({ text, files });
        return 'shared';
      } catch (e) {
        if (isAbort(e)) return 'canceled';
        // 写真は渡せる端末なので「写真は送れない」とは言わない（レビューの指摘）
        return (await copyText(text)) ? 'copied-share-failed' : 'failed';
      }
    }
    return (await copyText(text)) ? 'copied-text-only' : 'failed';
  }
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ text });
      return 'shared';
    } catch (e) {
      if (isAbort(e)) return 'canceled';
      // そのほかのエラー（この形式は送れない など）はコピーに切り替える
    }
  }
  return (await copyText(text)) ? 'copied' : 'failed';
}

/** ファイルをダウンロードする（共有メニューに渡せない環境用） */
function download(file: File): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.hidden = true;
  document.body.append(a);
  a.click();
  a.remove();
  // すぐに解放するとダウンロードが始まらないブラウザがあるため、少し待ってから解放する
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * 画像カードを送る（S-6。21章の決めごと G・H・I）。カードのあとに✓の写真を別の画像として付ける。
 * 渡せない環境ではカードだけをダウンロードする。渡せる環境で共有メニューが開けなかった（押した直後の扱いが切れた など）ときは
 * ダウンロードもたぶん止められるので、share-failed を返してもう一度押してもらう（2026-12-01 ユーザーの決定）
 */
export async function sendCard(
  card: File,
  photos: File[],
  text: string,
  /** 「両方」（22章）：ダウンロードに切り替えたとき、文章もコピーする */
  copyTextOnDownload = false,
): Promise<'shared' | 'downloaded' | 'downloaded-copied' | 'downloaded-not-copied' | 'canceled' | 'share-failed' | 'failed'> {
  const files = [card, ...photos];
  if (canShareFiles({ text, files })) {
    try {
      await navigator.share({ text, files });
      return 'shared';
    } catch (e) {
      return isAbort(e) ? 'canceled' : 'share-failed';
    }
  }
  try {
    download(card);
    // 「両方」で文章をコピーできなかったときは、そう伝えるために分ける（黙って抜かない。レビューの指摘）
    if (copyTextOnDownload) return (await copyText(text)) ? 'downloaded-copied' : 'downloaded-not-copied';
    return 'downloaded';
  } catch {
    return 'failed';
  }
}

/** 画像を写真アプリなどに保存する（P-9。21章の決めごと E）。共有メニューに渡せなければダウンロード */
export const saveImage = (file: File) => saveFile(file);

/** ファイルを保存する（写真・バックアップ。24章の決めごと D）。共有メニューに渡せる端末は共有メニュー、渡せなければダウンロード */
export async function saveFile(file: File): Promise<'shared' | 'downloaded' | 'canceled' | 'failed'> {
  if (canShareFiles({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (e) {
      if (isAbort(e)) return 'canceled';
    }
  }
  try {
    download(file);
    return 'downloaded';
  } catch {
    return 'failed';
  }
}
