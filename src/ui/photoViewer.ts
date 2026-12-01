// 写真の大きい表示（要件 P-6・P-9）。振り返りの行のサムネイルから開く。写真アプリに保存できる。写真だけを外せる。
export interface PhotoViewerHandlers {
  /** 「写真アプリに保存」（P-9）。押した処理の中で共有メニューを開く */
  onSave(): Promise<void>;
  /** 「写真を外す」（記録は残す） */
  onRemove(): void;
}

export function openPhotoViewer(behind: HTMLElement, photo: Blob, title: string, handlers: PhotoViewerHandlers): void {
  behind.inert = true;
  const url = URL.createObjectURL(photo);
  const view = document.createElement('div');
  view.className = 'photo-viewer';
  view.dataset.testid = 'photo-viewer';
  view.setAttribute('role', 'dialog');
  view.setAttribute('aria-modal', 'true');
  view.setAttribute('aria-label', `「${title}」の写真`);
  view.innerHTML = `
    <div class="bar"><span class="t"></span><button type="button" class="close-btn" data-testid="photo-close" aria-label="閉じる">×</button></div>
    <div class="frame"><img data-testid="photo-viewer-img" alt=""></div>
    <div class="actions"><button type="button" class="save" data-testid="photo-save">写真アプリに保存</button><button type="button" class="quiet danger" data-testid="photo-remove">写真を外す</button></div>`;
  (view.querySelector('.t') as HTMLElement).textContent = title;
  const img = view.querySelector('img') as HTMLImageElement;
  img.alt = `「${title}」の写真`;
  img.src = url;

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
  };
  function close() {
    behind.inert = false;
    view.remove();
    URL.revokeObjectURL(url);
    document.removeEventListener('keydown', onKey);
  }
  view.querySelector('[data-testid="photo-close"]')!.addEventListener('click', close);
  // 保存しても開いたまま（続けて見たり外したりできるように）
  // 共有メニューを開いているあいだにもう一度押されても、2回目を開かない（2回目がダウンロードに落ちないように。レビューの指摘）
  const save = view.querySelector('[data-testid="photo-save"]') as HTMLButtonElement;
  let saving = false;
  save.addEventListener('click', () => {
    if (saving) return;
    saving = true;
    save.setAttribute('aria-busy', 'true');
    void handlers.onSave().finally(() => {
      saving = false;
      save.removeAttribute('aria-busy');
    });
  });
  view.querySelector('[data-testid="photo-remove"]')!.addEventListener('click', () => {
    close();
    handlers.onRemove();
  });
  document.addEventListener('keydown', onKey);
  document.body.append(view);
  (view.querySelector('[data-testid="photo-close"]') as HTMLButtonElement).focus();
}
