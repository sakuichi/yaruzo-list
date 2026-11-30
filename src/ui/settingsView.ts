// 設定画面（要件 7章・L-12・N-10）。右上の⚙から全画面で開く。
import { PALETTES, type PaletteId } from '../domain/palettes';
import type { AppState } from '../domain/types';
import { icons } from './icons';

export interface SettingsHandlers {
  setPalette(id: PaletteId): void;
  openInstallGuide(): void;
  /** Android などでブラウザがインストールを許しているとき（beforeinstallprompt を受け取ったとき）だけ渡す */
  install?: () => void;
  deleteAll(): void;
}

export function openSettings(state: AppState, behind: HTMLElement, handlers: SettingsHandlers): { close(): void } {
  behind.inert = true;
  const view = document.createElement('div');
  view.className = 'settings';
  view.dataset.testid = 'settings';
  view.setAttribute('role', 'dialog');
  view.setAttribute('aria-modal', 'true');
  view.setAttribute('aria-label', '設定');

  const pals = PALETTES.map(
    (p) => `
    <button type="button" class="pal" role="radio" data-testid="palette-${p.id}" data-pal="${p.id}" aria-checked="${p.id === state.prefs.palette}">
      <span class="mini" data-palette="${p.id}" aria-hidden="true"><span class="t"><span class="w">${icons.bag(10)}仕事</span><span class="p">${icons.home(10)}プライベート</span></span><span class="r"><i class="w"></i><i class="p"></i></span></span>
      <span class="txt"><b>${p.name}</b><small>${p.desc}</small></span>
      <span class="mark">${icons.check(13)}</span>
    </button>`,
  ).join('');
  const homeRow = handlers.install
    ? `<button type="button" class="link-row" data-testid="settings-install">このアプリをインストールする<span class="chev">${icons.chevron()}</span></button>`
    : `<button type="button" class="link-row" data-testid="settings-install-guide">ホーム画面に追加する方法を見る<span class="chev">${icons.chevron()}</span></button>`;
  view.innerHTML = `
    <div class="bar"><h2>設定</h2><button type="button" data-testid="settings-close" aria-label="設定を閉じる">×</button></div>
    <p class="note" data-testid="settings-local-note">${icons.lock(14)}<span>データはこの端末の中だけに保存され、外部には送信されません。ほかの端末とは同期しません。</span></p>
    <h3>配色</h3>
    <div class="group" role="radiogroup" aria-label="配色"><p>仕事・学校とプライベートの色。どれも、色の見え方にかかわらず見分けやすい組み合わせです。</p>${pals}</div>
    <h3>ホーム画面</h3>
    <div class="group">${homeRow}</div>
    <h3>データ</h3>
    <div class="group"><button type="button" class="link-row danger" data-testid="settings-delete">このアプリのデータをすべて削除</button></div>
    <p class="small">項目・やった記録・設定（読み込めなかったデータの控えも含む）を消します。ほかのアプリのデータは消えません。</p>`;

  const paint = (id: PaletteId) =>
    view.querySelectorAll<HTMLElement>('.pal').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.pal === id)));

  const onKey = (e: KeyboardEvent) => {
    // 確認シートが上に出ているときは、そちらが先に閉じる
    if (e.key === 'Escape' && !document.querySelector('[data-testid="delete-confirm"]')) close();
  };
  function close() {
    behind.inert = false;
    view.remove();
    document.removeEventListener('keydown', onKey);
  }

  view.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const pal = t.closest<HTMLElement>('[data-pal]');
    if (pal) {
      const id = pal.dataset.pal as PaletteId;
      paint(id);
      handlers.setPalette(id);
      return;
    }
    if (t.closest('[data-testid="settings-close"]')) close();
    else if (t.closest('[data-testid="settings-install-guide"]')) {
      close();
      handlers.openInstallGuide();
    } else if (t.closest('[data-testid="settings-install"]')) {
      close();
      handlers.install?.();
    }
    else if (t.closest('[data-testid="settings-delete"]')) openDeleteConfirm(state, view, () => {
      close();
      handlers.deleteAll();
    });
  });
  document.addEventListener('keydown', onKey);
  document.body.append(view);
  (view.querySelector('[data-testid="settings-close"]') as HTMLButtonElement).focus();
  return { close };
}

function openDeleteConfirm(state: AppState, behind: HTMLElement, onDelete: () => void): void {
  behind.inert = true;
  const shade = document.createElement('div');
  shade.className = 'shade';
  const sheet = document.createElement('div');
  sheet.className = 'sheet';
  sheet.dataset.testid = 'delete-confirm';
  sheet.setAttribute('role', 'alertdialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-label', 'データの削除');
  sheet.innerHTML = `
    <h2>このアプリのデータをすべて削除しますか？</h2>
    <p class="lead">項目 <b>${state.items.length}件</b>、やった記録 <b>${state.logs.length}件</b>、設定（読み込めなかったデータの控えも含む）を削除します。<b>元に戻せません。</b></p>
    <p class="safe">ほかのアプリのデータは消えません。</p>
    <div class="pair"><button type="button" class="quiet" data-testid="delete-cancel">やめる</button><button type="button" class="del" data-testid="delete-ok">削除する</button></div>`;
  const close = () => {
    behind.inert = false;
    shade.remove();
    sheet.remove();
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
  };
  shade.addEventListener('click', close);
  sheet.querySelector('[data-testid="delete-cancel"]')!.addEventListener('click', close);
  sheet.querySelector('[data-testid="delete-ok"]')!.addEventListener('click', () => {
    close();
    onDelete();
  });
  document.addEventListener('keydown', onKey);
  document.body.append(shade, sheet);
  (sheet.querySelector('[data-testid="delete-cancel"]') as HTMLButtonElement).focus();
}
