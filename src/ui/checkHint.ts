// 「やったらここをタップ」の吹き出し（要件 O-4）。チュートリアルで登録したあと、その行の □ の真上に1回だけ出す（行の文字を隠さないため）。
// 吹き出し自体は押せない（□ をふさがないため）。画面のどこかを押す・キーを押す・画面の大きさが変わると消え、二度と出ない。
// 位置は出したときに一度だけ決めるので、画面の大きさが変わって □ からずれる前に消す。
export function showCheckHint(target: HTMLElement, onDone: () => void): void {
  // 吹き出しはいつも1つだけ（設定から何度出しても重ならないように）
  document.querySelectorAll('[data-testid="check-hint"]').forEach((el) => el.remove());
  const r = target.getBoundingClientRect();
  const hint = document.createElement('div');
  hint.className = 'check-hint';
  hint.dataset.testid = 'check-hint';
  hint.setAttribute('role', 'status');
  hint.textContent = 'やったらここをタップ';
  // □ の真上に、下向きの矢印が □ の真ん中を指すように置く（ページの座標で置くので、スクロールしても行に付いてくる）
  hint.style.left = `${r.left + window.scrollX}px`;
  hint.style.top = `${r.top + window.scrollY - 8}px`;
  hint.style.setProperty('--arrow-x', `${r.width / 2}px`);
  document.body.append(hint);

  const dismiss = () => {
    document.removeEventListener('pointerdown', dismiss, true);
    document.removeEventListener('keydown', dismiss, true);
    window.removeEventListener('resize', dismiss);
    hint.remove();
    onDone();
  };
  // □ を押したときも、そのほかの所を押したときも消える。□ の操作（完了シート）はそのまま進む
  document.addEventListener('pointerdown', dismiss, true);
  document.addEventListener('keydown', dismiss, true); // キーボードだけで操作する人のため
  window.addEventListener('resize', dismiss); // 回転・ウィンドウの大きさの変更・キーボードの開閉で □ からずれるため
}
