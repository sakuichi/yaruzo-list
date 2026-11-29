// 編集画面（要件 E-8・E-9）。完了シートの「編集する」から開く。削除もここに置く。
import { isLinkableUrl } from '../domain/bulkParse';
import type { ItemPatch } from '../domain/items';
import type { Area, Item, Size } from '../domain/types';
import { icons } from './icons';
import { createTagEditor } from './tagEditor';

export interface DetailHandlers {
  suggestTags(area: Area, query: string, chosen: string[]): string[];
  onSave(patch: ItemPatch): void;
  onDelete(): void;
}

export function openDetailView(item: Item, behind: HTMLElement, handlers: DetailHandlers): void {
  behind.inert = true;
  let size: Size = item.size;
  let area: Area = item.area;

  const shade = document.createElement('div');
  shade.className = 'shade';
  const sheet = document.createElement('div');
  sheet.className = 'sheet detail';
  sheet.dataset.testid = 'detail-view';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-label', '項目の編集');
  sheet.innerHTML = `
    <div class="sheet-head"><h2>編集</h2><button type="button" class="close-btn" data-testid="detail-close" aria-label="閉じる">×</button></div>
    <label class="field"><span>タイトル</span><input type="text" data-testid="detail-title" autocomplete="off"></label>
    <div class="field"><span>時間</span><div class="seg" role="group" aria-label="時間">
      <button type="button" data-testid="detail-size-short" data-size="short">5分あったら</button>
      <button type="button" data-testid="detail-size-long" data-size="long">時間があったら</button></div></div>
    <div class="field"><span>分野</span><div class="seg area" role="group" aria-label="分野">
      <button type="button" class="wk" data-testid="detail-area-work" data-area="work">${icons.bag(13)}仕事・学校</button>
      <button type="button" class="pv" data-testid="detail-area-private" data-area="private">${icons.home(13)}プライベート</button></div></div>
    <div class="field"><span>タグ</span><div class="tags-slot"></div></div>
    <label class="field"><span>URL</span><span class="url-row"><input type="url" data-testid="detail-url" placeholder="https://" autocomplete="off" inputmode="url"><a data-testid="detail-url-open" target="_blank" rel="noopener noreferrer">開く</a></span></label>
    <button type="button" class="primary" data-testid="detail-save">保存</button>
    <button type="button" class="danger-link" data-testid="detail-delete">この項目を削除</button>`;

  const title = sheet.querySelector('[data-testid="detail-title"]') as HTMLInputElement;
  const url = sheet.querySelector('[data-testid="detail-url"]') as HTMLInputElement;
  const open = sheet.querySelector('[data-testid="detail-url-open"]') as HTMLAnchorElement;
  const save = sheet.querySelector('[data-testid="detail-save"]') as HTMLButtonElement;
  title.value = item.title;
  url.value = item.url ?? '';
  const tagEditor = createTagEditor(sheet.querySelector('.tags-slot') as HTMLElement, 'detail', (q, chosen) =>
    handlers.suggestTags(area, q, chosen),
  );
  tagEditor.setTags(item.tags);

  const paint = () => {
    sheet.querySelectorAll<HTMLButtonElement>('button[data-size]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.size === size)));
    sheet.querySelectorAll<HTMLButtonElement>('button[data-area]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.area === area)));
    save.disabled = title.value.trim() === '';
    const u = url.value.trim();
    // http(s) で始まるものだけをリンクにする（javascript: などを開かないため）
    if (isLinkableUrl(u)) open.href = u;
    else open.removeAttribute('href');
    open.hidden = !isLinkableUrl(u);
  };

  sheet.querySelectorAll<HTMLButtonElement>('button[data-size]').forEach((b) =>
    b.addEventListener('click', () => {
      size = b.dataset.size as Size;
      paint();
    }),
  );
  sheet.querySelectorAll<HTMLButtonElement>('button[data-area]').forEach((b) =>
    b.addEventListener('click', () => {
      area = b.dataset.area as Area;
      paint();
      tagEditor.refresh();
    }),
  );
  title.addEventListener('input', paint);
  url.addEventListener('input', paint);

  // 変更した状態では、背景のタップや Escape では閉じない（書いたものを誤って失わないため。×では閉じる）
  const isDirty = () =>
    title.value !== item.title ||
    url.value !== (item.url ?? '') ||
    size !== item.size ||
    area !== item.area ||
    tagEditor.getTags().join('\n') !== item.tags.join('\n');
  const closeIfClean = () => {
    if (!isDirty()) close();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') closeIfClean();
  };
  function close() {
    behind.inert = false;
    shade.remove();
    sheet.remove();
    document.removeEventListener('keydown', onKey);
  }
  save.addEventListener('click', () => {
    if (save.disabled) return;
    close();
    handlers.onSave({ title: title.value, size, area, tags: tagEditor.getTags(), url: url.value });
  });
  sheet.querySelector('[data-testid="detail-delete"]')!.addEventListener('click', () => {
    close();
    handlers.onDelete();
  });
  sheet.querySelector('[data-testid="detail-close"]')!.addEventListener('click', close);
  shade.addEventListener('click', closeIfClean);
  document.addEventListener('keydown', onKey);

  paint();
  document.body.append(shade, sheet);
  title.focus();
}
