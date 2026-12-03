// 設定画面（要件 7章・L-12・N-9・N-10）。右上の⚙から全画面で開く。
import type { WeekStart } from '../domain/day';
import { DEFAULT_DAYPART_STARTS, type DaypartStarts } from '../domain/daypart';
import { PALETTES, type PaletteId } from '../domain/palettes';
import type { AppState } from '../domain/types';
import { formatPhotoUsage } from '../domain/photos';
import { ORIGINS, type Origin } from '../domain/trip';
import { versionLabel } from '../domain/version';
import { openPrivacy } from './privacyView';
import { icons } from './icons';

export interface SettingsHandlers {
  setPalette(id: PaletteId): void;
  /** 1日の始まり（0〜12時） */
  setDayStart(hour: number): void;
  setWeekStart(weekStart: WeekStart): void;
  /** 時間帯の区切り（40-2章）。初期値に戻したときは undefined */
  setDaypartStarts(starts: DaypartStarts | undefined): void;
  /** 積み上げの出発地（30章） */
  setOrigin(origin: Origin): void;
  openInstallGuide(): void;
  /** チュートリアルをもう一度見る（要件 O-3） */
  openTutorial(): void;
  /** Android などでブラウザがインストールを許しているとき（beforeinstallprompt を受け取ったとき）だけ渡す */
  install?: () => void;
  deleteAll(): void;
  /** 写真の枚数と容量（要件 P-7） */
  loadPhotoUsage(): Promise<{ count: number; bytes: number }>;
  /** バックアップを書き出す（24章）。写真を含めるか */
  exportBackup(includePhotos: boolean): void;
  /** バックアップから戻す（押した処理の中でファイルの選択画面を開く） */
  importBackup(): void;
  /** タグの整理（27章） */
  openTagManager(): void;
}

export interface SettingsView {
  close(): void;
  /** 「最後に書き出した日」を書き直す（書き出したとき） */
  setLastBackup(iso: string | undefined): void;
  /** 「写真も含める」にチェックが付いているか */
  includePhotos(): boolean;
}

/** 「最後に書き出した日：2026年12月1日」（端末の暦の日付） */
function lastBackupLabel(iso: string | undefined): string {
  if (!iso) return 'まだ書き出していません';
  const d = new Date(iso);
  return `最後に書き出した日：${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

export function openSettings(state: AppState, behind: HTMLElement, handlers: SettingsHandlers): SettingsView {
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
  const hours = Array.from({ length: 13 }, (_, h) => `<option value="${h}"${h === state.prefs.dayStartHour ? ' selected' : ''}>${h}時</option>`).join('');
  const starts = state.prefs.daypartStarts ?? DEFAULT_DAYPART_STARTS;
  const DAYPART_ROWS = [
    ['morning', '朝の始まり'],
    ['noon', '昼の始まり'],
    ['night', '夜の始まり'],
  ] as const;
  const daypartRows = DAYPART_ROWS.map(
    ([key, label]) =>
      `<label class="set-row"><span class="txt"><b>${label}</b></span><select data-testid="settings-daypart-${key}" data-daypart="${key}">${Array.from(
        { length: 24 },
        (_, h) => `<option value="${h}"${h === starts[key] ? ' selected' : ''}>${h}時</option>`,
      ).join('')}</select></label>`,
  ).join('');
  const weeks = ([[1, 'mon', '月曜'], [0, 'sun', '日曜']] as const)
    .map(([w, id, label]) => `<button type="button" role="radio" data-testid="settings-week-${id}" data-week="${w}" aria-checked="${w === state.prefs.weekStart}">${label}</button>`)
    .join('');
  const homeRow = handlers.install
    ? `<button type="button" class="link-row" data-testid="settings-install">このアプリをインストールする<span class="chev">${icons.chevron()}</span></button>`
    : `<button type="button" class="link-row" data-testid="settings-install-guide">ホーム画面に追加する方法を見る<span class="chev">${icons.chevron()}</span></button>`;
  view.innerHTML = `
    <div class="bar"><h2>設定</h2><button type="button" data-testid="settings-close" aria-label="設定を閉じる">×</button></div>
    <p class="note" data-testid="settings-local-note">${icons.lock(14)}<span>データはこの端末の中だけに保存され、外部には送信されません。ほかの端末とは同期しません。</span></p>
    <h3>配色</h3>
    <div class="group" role="radiogroup" aria-label="配色"><p>仕事・学校とプライベートの色。どれも、色の見え方にかかわらず見分けやすい組み合わせです。</p>${pals}</div>
    <h3>日付の区切り</h3>
    <div class="group">
      <label class="set-row"><span class="txt"><b>1日の始まり</b><small>この時刻より前は、前の日として数えます</small></span><select data-testid="settings-day-start">${hours}</select></label>
      <div class="set-row"><span class="txt" id="week-start-label"><b>週の始まり</b><small>「今週やった」の数え始め</small></span><span class="seg" role="radiogroup" aria-labelledby="week-start-label">${weeks}</span></div>
    </div>
    <h3>時間帯の区切り</h3>
    <div class="group"><p>項目に付けた朝・昼・夜を、どの時刻から数えるか。夜は翌日の朝の始まりまで続きます</p>${daypartRows}</div>
    <h3>振り返り</h3>
    <div class="group">
      <label class="set-row"><span class="txt"><b>積み上げの出発地</b><small>振り返りの「新幹線なら、◯◯から…」の出発地</small></span><select data-testid="settings-origin">${ORIGINS.map(
        (o) => `<option value="${o.id}"${o.id === state.prefs.origin ? ' selected' : ''}>${o.label}</option>`,
      ).join('')}</select></label>
    </div>
    <h3>ホーム画面</h3>
    <div class="group">${homeRow}<button type="button" class="link-row" data-testid="settings-tutorial">チュートリアルをもう一度見る<span class="chev">${icons.chevron()}</span></button></div>
    <h3>タグ</h3>
    <div class="group"><button type="button" class="link-row" data-testid="settings-tags">タグの整理<span class="chev">${icons.chevron()}</span></button></div>
    <h3>データ</h3>
    <div class="group"><div class="set-row photos"><span class="txt"><b>この端末に保存した写真</b><small>縮小して、撮影場所などの情報を取り除いて保存しています</small></span><span class="v" data-testid="settings-photos">写真 …</span></div><button type="button" class="link-row danger" data-testid="settings-delete">このアプリのデータをすべて削除</button></div>
    <p class="small">項目・やった記録・写真・設定（読み込めなかったデータの控えも含む）を消します。ほかのアプリのデータは消えません。</p>
    <h3>バックアップ</h3>
    <div class="group">
      <p>データはこの端末の中だけにあります。機種変更やブラウザのデータ削除に備えて、ときどきファイルに書き出してください。</p>
      <label class="set-row check-row"><input type="checkbox" data-testid="settings-backup-photos" checked><span class="txt"><b data-backup-photos-label>写真も含める（写真 …）</b></span></label>
      <button type="button" class="link-row" data-testid="settings-backup-export">バックアップを書き出す</button>
      <p class="last" data-testid="settings-backup-last"></p>
      <button type="button" class="link-row" data-testid="settings-backup-import">バックアップから戻す</button>
    </div>
    <div class="group privacy-link"><button type="button" class="link-row" data-testid="settings-privacy">プライバシーと注意事項<span class="chev">${icons.chevron()}</span></button></div>
    <p class="version" data-testid="settings-version"></p>`;
  // いま動いているアプリのバージョン（公開したものが反映されたか確かめる用。38章）
  (view.querySelector('[data-testid="settings-version"]') as HTMLElement).textContent = `バージョン ${versionLabel(__APP_BUILD__)}`;
  const lastEl = view.querySelector('[data-testid="settings-backup-last"]') as HTMLElement;
  lastEl.textContent = lastBackupLabel(state.prefs.lastBackupAt);
  const includeBox = view.querySelector('[data-testid="settings-backup-photos"]') as HTMLInputElement;
  const includeLabel = view.querySelector('[data-backup-photos-label]') as HTMLElement;
  const usage = view.querySelector('[data-testid="settings-photos"]') as HTMLElement;
  handlers.loadPhotoUsage().then(
    (u) => {
      usage.textContent = formatPhotoUsage(u.count, u.bytes);
      includeLabel.textContent = `写真も含める（${formatPhotoUsage(u.count, u.bytes)}）`;
    },
    () => {
      usage.textContent = '写真 —';
      includeLabel.textContent = '写真も含める';
    },
  );

  const paint = (id: PaletteId) =>
    view.querySelectorAll<HTMLElement>('.pal').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.pal === id)));

  const onKey = (e: KeyboardEvent) => {
    // 確認シートが上に出ているときは、そちらが先に閉じる
    if (e.key === 'Escape' && !document.querySelector('[data-testid="delete-confirm"], [data-testid="backup-ready"], [data-testid="backup-confirm"], [data-testid="tag-manager"], [data-testid="privacy-view"]')) close();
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
    const week = t.closest<HTMLElement>('[data-week]');
    if (week) {
      const w = Number(week.dataset.week) as WeekStart;
      view.querySelectorAll<HTMLElement>('[data-week]').forEach((b) => b.setAttribute('aria-checked', String(b === week)));
      handlers.setWeekStart(w);
      return;
    }
    if (t.closest('[data-testid="settings-close"]')) close();
    else if (t.closest('[data-testid="settings-tutorial"]')) {
      close();
      handlers.openTutorial();
    } else if (t.closest('[data-testid="settings-install-guide"]')) {
      close();
      handlers.openInstallGuide();
    } else if (t.closest('[data-testid="settings-install"]')) {
      close();
      handlers.install?.();
    }
    else if (t.closest('[data-testid="settings-tags"]')) handlers.openTagManager();
    else if (t.closest('[data-testid="settings-privacy"]')) openPrivacy(view); // 文だけなので設定画面から直接開く（39章）
    else if (t.closest('[data-testid="settings-backup-export"]')) handlers.exportBackup(includeBox.checked);
    else if (t.closest('[data-testid="settings-backup-import"]')) handlers.importBackup();
    else if (t.closest('[data-testid="settings-delete"]')) openDeleteConfirm(state, view, () => {
      close();
      handlers.deleteAll();
    });
  });
  view.querySelector<HTMLSelectElement>('[data-testid="settings-origin"]')!.addEventListener('change', (e) =>
    handlers.setOrigin((e.target as HTMLSelectElement).value as Origin),
  );
  view.querySelector<HTMLSelectElement>('[data-testid="settings-day-start"]')!.addEventListener('change', (e) =>
    handlers.setDayStart(Number((e.target as HTMLSelectElement).value)),
  );
  // 時間帯の区切り：朝 < 昼 < 夜 の順を崩す時刻は選べなくする（40-2章）
  const daypartSelects = [...view.querySelectorAll<HTMLSelectElement>('select[data-daypart]')];
  const readStarts = (): DaypartStarts => {
    const v = (key: keyof DaypartStarts) => Number(daypartSelects.find((s) => s.dataset.daypart === key)!.value);
    return { morning: v('morning'), noon: v('noon'), night: v('night') };
  };
  const paintDaypart = () => {
    const s = readStarts();
    for (const sel of daypartSelects) {
      for (const o of sel.options) {
        const h = Number(o.value);
        const key = sel.dataset.daypart;
        o.disabled = key === 'morning' ? h >= s.noon : key === 'noon' ? h <= s.morning || h >= s.night : h <= s.noon;
      }
    }
  };
  paintDaypart();
  for (const sel of daypartSelects) {
    sel.addEventListener('change', () => {
      paintDaypart();
      const s = readStarts();
      const isDefault = s.morning === DEFAULT_DAYPART_STARTS.morning && s.noon === DEFAULT_DAYPART_STARTS.noon && s.night === DEFAULT_DAYPART_STARTS.night;
      handlers.setDaypartStarts(isDefault ? undefined : s);
    });
  }
  document.addEventListener('keydown', onKey);
  document.body.append(view);
  (view.querySelector('[data-testid="settings-close"]') as HTMLButtonElement).focus();
  return {
    close,
    setLastBackup: (iso) => (lastEl.textContent = lastBackupLabel(iso)),
    includePhotos: () => includeBox.checked,
  };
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
    <p class="lead">項目 <b>${state.items.length}件</b>、やった記録 <b>${state.logs.length}件</b>、写真、設定（読み込めなかったデータの控えも含む）を削除します。<b>元に戻せません。</b></p>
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
