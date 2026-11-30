// チュートリアル 3ステップ（要件 O-3。ワイヤー 4-2・4-3）。初めて開いたときと、設定の「もう一度見る」から出す。
// 1/3 メインの分野 → 2/3 テーマを1つ → 3/3 「5分あったらやりたいこと」を1つ登録。どの段もスキップできる。
import type { Area } from '../domain/types';
import { icons } from './icons';

export type MainArea = Area | 'all';

export interface TutorialHandlers {
  /** 1/3：メインの分野（最初に開くタブ）。「両方」は 'all' */
  chooseArea(area: MainArea): void;
  /** 2/3：テーマを1つ足す */
  addTheme(area: Area, text: string): void;
  /** 3/3：5分の項目を1つ登録する */
  addFirst(title: string, area: Area): void;
  /** 3/3：まとめて書く（チュートリアルを閉じて、まとめて登録の画面を開く） */
  openBulk(area: Area): void;
  /** 閉じた（最後まで進んだ・スキップした） */
  finish(): void;
}

export function openTutorial(behind: HTMLElement, handlers: TutorialHandlers): void {
  behind.inert = true;
  /** 1/3 で選んだ分野。スキップしたときは null */
  let main: MainArea | null = null;
  /** 2/3 で「両方」（またはスキップ）のときに選ぶテーマの分野 */
  let themeArea: Area = 'work';
  let step = 1;

  const view = document.createElement('div');
  view.className = 'tutorial';
  view.dataset.testid = 'tutorial';
  view.setAttribute('role', 'dialog');
  view.setAttribute('aria-modal', 'true');
  view.setAttribute('aria-label', 'はじめに');
  view.tabIndex = -1;

  const close = () => {
    behind.inert = false;
    view.remove();
    handlers.finish();
  };
  /** 3/3 で登録する分野（両方・スキップならプライベート） */
  const itemArea = (): Area => (main === 'work' || main === 'private' ? main : 'private');

  const foot = `<p class="tut-note" data-testid="tutorial-local-note">${icons.lock()}データはこの端末の中だけに保存されます。外部には送信しません。</p>`;
  const skip = `<button type="button" class="tut-skip" data-testid="tutorial-skip">スキップ</button>`;

  function render() {
    const head = `<p class="tut-step" data-testid="tutorial-step">${step} / 3</p>`;
    if (step === 1) {
      view.innerHTML = `${head}
        <h2>はじめまして。<br>仕事・学校とプライベート、<br>どちらをメインで使いますか？</h2>
        <div class="tut-choices">
          <button type="button" class="tut-choice wk" data-testid="tutorial-area-work" data-area="work">${icons.bag(16)}仕事・学校</button>
          <button type="button" class="tut-choice pv" data-testid="tutorial-area-private" data-area="private">${icons.home(16)}プライベート</button>
          <button type="button" class="tut-choice al" data-testid="tutorial-area-all" data-area="all">両方</button>
        </div>
        <p class="tut-hint">選んだ分野が、最初に開くタブになります</p>
        ${skip}${foot}`;
      // 最初のボタンにカーソルを置くと「選ばれている」ように見えるので、画面そのものに置く（読み上げは問いかけから始まる）
      view.focus({ preventScroll: true });
      return;
    }
    if (step === 2) {
      const fixed = main === 'work' || main === 'private';
      const seg = fixed
        ? ''
        : `<div class="seg area tut-seg" role="group" aria-label="テーマの分野">
            <button type="button" class="wk" data-testid="tutorial-theme-area-work" data-theme-area="work" aria-pressed="${themeArea === 'work'}">${icons.bag(13)}仕事・学校</button>
            <button type="button" class="pv" data-testid="tutorial-theme-area-private" data-theme-area="private" aria-pressed="${themeArea === 'private'}">${icons.home(13)}プライベート</button>
          </div>`;
      view.innerHTML = `${head}
        <h2>長い目で大事にしたい<br>テーマがあれば、1つ書いてみましょう</h2>
        <p class="tut-hint">例：毎日歩く（あとからでも書けます）</p>
        ${seg}
        <input type="text" class="tut-input" data-testid="tutorial-theme" maxlength="60" autocomplete="off" aria-label="テーマ">
        <button type="button" class="tut-primary" data-testid="tutorial-next">次へ</button>
        ${skip}${foot}`;
      (view.querySelector('[data-testid="tutorial-theme"]') as HTMLInputElement).focus({ preventScroll: true });
      return;
    }
    view.innerHTML = `${head}
      <h2>まずは「5分あったら<br>やりたいこと」を<br>1つ書いてみましょう</h2>
      <input type="text" class="tut-input" data-testid="tutorial-title" placeholder="例：机の上を片付ける" autocomplete="off" aria-label="やりたいこと" enterkeyhint="done">
      <button type="button" class="tut-primary" data-testid="tutorial-add" disabled>登録してはじめる</button>
      <p class="tut-more">たくさんある？ → <button type="button" class="tut-link" data-testid="tutorial-bulk">まとめて書く</button></p>
      ${skip}${foot}`;
    (view.querySelector('[data-testid="tutorial-title"]') as HTMLInputElement).focus({ preventScroll: true });
  }

  const next = () => {
    step += 1;
    render();
  };

  view.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('[data-testid="tutorial-skip"]')) {
      if (step === 3) close();
      else next();
      return;
    }
    const area = t.closest<HTMLElement>('[data-area]');
    if (area && step === 1) {
      main = area.dataset.area as MainArea;
      handlers.chooseArea(main);
      next();
      return;
    }
    const ta = t.closest<HTMLElement>('[data-theme-area]');
    if (ta && step === 2) {
      themeArea = ta.dataset.themeArea as Area;
      view.querySelectorAll<HTMLButtonElement>('[data-theme-area]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.themeArea === themeArea)));
      return;
    }
    if (t.closest('[data-testid="tutorial-next"]')) {
      const text = (view.querySelector('[data-testid="tutorial-theme"]') as HTMLInputElement).value.trim();
      if (text) handlers.addTheme(main === 'work' || main === 'private' ? main : themeArea, text);
      next();
      return;
    }
    if (t.closest('[data-testid="tutorial-add"]')) {
      const title = (view.querySelector('[data-testid="tutorial-title"]') as HTMLInputElement).value.trim();
      if (!title) return;
      close();
      handlers.addFirst(title, itemArea());
      return;
    }
    if (t.closest('[data-testid="tutorial-bulk"]')) {
      close();
      handlers.openBulk(itemArea());
    }
  });
  view.addEventListener('input', (e) => {
    const t = e.target as HTMLElement;
    if (t.matches('[data-testid="tutorial-title"]')) {
      (view.querySelector('[data-testid="tutorial-add"]') as HTMLButtonElement).disabled = (t as HTMLInputElement).value.trim() === '';
    }
  });
  view.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
    const t = e.target as HTMLElement;
    if (t.matches('[data-testid="tutorial-theme"]')) (view.querySelector('[data-testid="tutorial-next"]') as HTMLButtonElement).click();
    if (t.matches('[data-testid="tutorial-title"]')) (view.querySelector('[data-testid="tutorial-add"]') as HTMLButtonElement).click();
  });

  document.body.append(view);
  render();
}
