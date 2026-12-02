// バックアップのシート（24章）。書き出しの「保存する」（2段目）と、戻す前の確認。
// 書き出しを2段にするのは、iPhone では押した直後でないと共有メニューが開かないため（ファイルを作るあいだに切れる）。

interface SheetParts {
  sheet: HTMLElement;
  close(): void;
}

function openSheet(behind: HTMLElement, testid: string, label: string, html: string, focus: string): SheetParts {
  behind.inert = true;
  const shade = document.createElement('div');
  shade.className = 'shade';
  const sheet = document.createElement('div');
  sheet.className = 'sheet backup';
  sheet.dataset.testid = testid;
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-label', label);
  sheet.innerHTML = html;
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
  };
  function close() {
    behind.inert = false;
    shade.remove();
    sheet.remove();
    document.removeEventListener('keydown', onKey);
  }
  shade.addEventListener('click', close);
  document.addEventListener('keydown', onKey);
  document.body.append(shade, sheet);
  (sheet.querySelector(`[data-testid="${focus}"]`) as HTMLElement | null)?.focus();
  return { sheet, close };
}

/** 書き出しの2段目。onSave が true を返したら閉じる（取り消しなら開いたまま） */
export function openBackupReady(behind: HTMLElement, onSave: () => Promise<boolean>): void {
  const { sheet, close } = openSheet(
    behind,
    'backup-ready',
    'バックアップの保存',
    `<h2>バックアップの用意ができました</h2>
    <p class="lead">「保存する」で、"ファイル"・iCloud Drive・Google ドライブなどに保存してください（PC ではダウンロードされます）。</p>
    <div class="pair"><button type="button" class="quiet" data-testid="backup-ready-cancel">やめる</button><button type="button" class="ok" data-testid="backup-save">保存する</button></div>`,
    'backup-save',
  );
  sheet.querySelector('[data-testid="backup-ready-cancel"]')!.addEventListener('click', close);
  const save = sheet.querySelector('[data-testid="backup-save"]') as HTMLButtonElement;
  let saving = false;
  save.addEventListener('click', () => {
    if (saving) return;
    saving = true;
    // ここで await より前に共有メニューを開く（onSave の中で最初に navigator.share を呼ぶ）
    void onSave()
      .then((done) => {
        if (done) close();
      })
      .finally(() => {
        saving = false;
      });
  });
}

export interface BackupConfirmInfo {
  /** 「2026年12月1日 10:00」 */
  exportedLabel: string;
  file: { items: number; logs: number; photos: number };
  now: { items: number; logs: number; photos: number };
  /** 読めなかった保存データを退避できていない（戻すとそれも上書きされる） */
  unsavedBroken: boolean;
}

export interface BackupConfirmHandlers {
  restore(): void;
  exportFirst(): void;
}

const counts = (c: { items: number; logs: number; photos: number }) => `項目 ${c.items}件・やった記録 ${c.logs}件・写真 ${c.photos}枚`;

/** 戻す前の確認（元に戻せないことを伝える。24章の決めごと C） */
export function openBackupConfirm(behind: HTMLElement, info: BackupConfirmInfo, handlers: BackupConfirmHandlers): void {
  const { sheet, close } = openSheet(
    behind,
    'backup-confirm',
    'バックアップから戻す',
    `<h2>このバックアップに戻しますか？</h2>
    <p class="lead" data-testid="backup-confirm-file"></p>
    <p class="warn" data-testid="backup-confirm-now"></p>${
      info.unsavedBroken ? '<p class="warn" data-testid="backup-confirm-broken">読み込めなかった保存データ（控えを作れなかったもの）も上書きされ、元に戻せません</p>' : ''
    }
    <button type="button" class="link" data-testid="backup-export-first">先に今のデータを書き出す</button>
    <div class="pair"><button type="button" class="quiet" data-testid="backup-cancel">やめる</button><button type="button" class="del" data-testid="backup-restore">戻す</button></div>`,
    'backup-cancel',
  );
  (sheet.querySelector('[data-testid="backup-confirm-file"]') as HTMLElement).textContent = `${info.exportedLabel} に書き出したバックアップ（${counts(info.file)}）`;
  (sheet.querySelector('[data-testid="backup-confirm-now"]') as HTMLElement).textContent = `今のデータ（${counts(info.now)}）は消え、元に戻せません`;
  sheet.querySelector('[data-testid="backup-cancel"]')!.addEventListener('click', close);
  sheet.querySelector('[data-testid="backup-export-first"]')!.addEventListener('click', () => {
    close();
    handlers.exportFirst();
  });
  sheet.querySelector('[data-testid="backup-restore"]')!.addEventListener('click', () => {
    close();
    handlers.restore();
  });
}
