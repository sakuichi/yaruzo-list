// プライバシーと注意事項（39章 案1）。設定画面のいちばん下から全画面で開く。文はアプリに含める（オフラインでも読める）。
// 文面は 2026-12-03 にユーザーが承認したもの。お問い合わせは載せない。

const SECTIONS: [string, string[]][] = [
  [
    '入力したことの保存先',
    [
      'やりたいこと・やった記録・写真・設定は、この端末のブラウザの中だけに保存します。',
      'アプリから外部へ送信することはありません。アカウント登録・広告・アクセス解析もありません。',
      '開発者も、あなたが入力した内容を見ることはできません。',
    ],
  ],
  [
    '配信について',
    ['このアプリは GitHub Pages で配信しています。ページを開いたときの通信の記録（IPアドレスなど）は、GitHub社の方針に従って GitHub 側に残ることがあります。'],
  ],
  [
    'シェアについて',
    [
      '「シェア」を使ったときは、あなたが選んだ内容だけを、端末の共有メニューで選んだアプリ（Xなど）に渡します。共有メニューが使えない端末では、クリップボードにコピーします。',
    ],
  ],
  [
    'データが消える場面',
    [
      'ブラウザの履歴やサイトのデータを削除したとき、機種変更したときは、データが消えます。',
      'スマホのブラウザで開いて使っている場合、しばらく使わなかったり、端末の空き容量が少なくなったりすると、ブラウザが保存データを消すことがあります。ホーム画面に追加して使うと消えにくくなります。',
      '設定の「バックアップを書き出す」で、ときどきファイルに保存してください。',
    ],
  ],
  [
    '免責',
    [
      'このアプリは無料で、現状のまま提供しています。不具合やデータの消失などで生じた損害について、開発者は責任を負いかねます。',
      '内容は予告なく変更・終了することがあります。',
    ],
  ],
];

/** 設定画面（behind）の上に開く。閉じたら設定画面に戻る */
export function openPrivacy(behind: HTMLElement): void {
  behind.inert = true;
  const view = document.createElement('div');
  view.className = 'settings privacy';
  view.dataset.testid = 'privacy-view';
  view.setAttribute('role', 'dialog');
  view.setAttribute('aria-modal', 'true');
  view.setAttribute('aria-label', 'プライバシーと注意事項');
  view.innerHTML = `
    <div class="bar"><h2>プライバシーと注意事項</h2><button type="button" data-testid="privacy-close" aria-label="プライバシーと注意事項を閉じる">×</button></div>
    <p class="note">2026年12月3日</p>
    ${SECTIONS.map(([title, lines]) => `<h3>${title}</h3><div class="group"><ul>${lines.map((l) => `<li>${l}</li>`).join('')}</ul></div>`).join('')}`;

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
    }
  };
  function close() {
    behind.inert = false;
    view.remove();
    document.removeEventListener('keydown', onKey, true);
  }
  view.querySelector('[data-testid="privacy-close"]')!.addEventListener('click', close);
  // 設定画面の Esc より先に受けて、こちらだけを閉じる
  document.addEventListener('keydown', onKey, true);
  document.body.append(view);
  (view.querySelector('[data-testid="privacy-close"]') as HTMLButtonElement).focus();
}
