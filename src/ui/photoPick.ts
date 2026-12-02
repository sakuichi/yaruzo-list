// 写真を選ぶ（要件 P-2）。端末標準の選択画面（「写真を撮る」「写真ライブラリ」など）を開く。
// ボタンを押した処理の中で同期的に呼ぶこと（iPhone では、押した直後でないと選択画面が開かない）。
/** 選んだら onPick にファイルを渡す。やめたときは何もしない */
export function pickPhoto(onPick: (file: File) => void): void {
  pickFile('image/*', 'photo-input', onPick);
}

/** ファイルを1つ選ぶ（写真・バックアップ。24章）。押した処理の中で同期的に呼ぶこと */
export function pickFile(accept: string, testid: string, onPick: (file: File) => void): void {
  // 前回やめたときの入力欄が残っていたら片づける（cancel を出さないブラウザがあるため）
  document.querySelectorAll(`[data-testid="${testid}"]`).forEach((el) => el.remove());
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = accept;
  input.dataset.testid = testid;
  input.hidden = true;
  const cleanup = () => input.remove();
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    cleanup();
    if (file) onPick(file);
  });
  input.addEventListener('cancel', cleanup);
  document.body.append(input);
  input.click();
}
