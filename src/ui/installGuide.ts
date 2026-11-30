// ホーム画面追加の案内（要件 O-1）。iPhone の Safari で初めて開いたときと、設定画面から開いたときに出す。
import { icons } from './icons';

export function openInstallGuide(behind: HTMLElement, onLater: () => void): void {
  behind.inert = true;
  const shade = document.createElement('div');
  shade.className = 'shade';
  const sheet = document.createElement('div');
  sheet.className = 'sheet guide';
  sheet.dataset.testid = 'install-guide';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-label', 'ホーム画面に追加して使いましょう');
  sheet.innerHTML = `
    <h2>ホーム画面に追加して使いましょう</h2>
    <p class="why">ホーム画面から開くと、アプリのように全画面で使えて、電波がなくても開けます。Safariで登録した項目はホーム画面版に引き継がれないので、最初に追加するのがおすすめです。</p>
    <ol>
      <li><span>画面の下の<span class="glyph" aria-label="共有">${icons.share()}</span>をタップ<small>見当たらないときは「…」の中にあります</small></span></li>
      <li><span><span class="glyph">${icons.plusSquare()}</span>「ホーム画面に追加」を選ぶ<small>なければメニューを下へスクロール</small></span></li>
      <li><span>右上の「追加」をタップし、ホーム画面の「やるぞリスト」から開く</span></li>
    </ol>
    <p class="lock">${icons.lock()}データはこの端末の中だけに保存され、外部には送信されません</p>
    <button type="button" class="later" data-testid="install-guide-later">Safariのまま使う</button>`;

  const close = () => {
    behind.inert = false;
    shade.remove();
    sheet.remove();
    document.removeEventListener('keydown', onKey);
    onLater();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
  };
  sheet.querySelector('[data-testid="install-guide-later"]')!.addEventListener('click', close);
  document.addEventListener('keydown', onKey);
  document.body.append(shade, sheet);
  (sheet.querySelector('.later') as HTMLButtonElement).focus();
}
