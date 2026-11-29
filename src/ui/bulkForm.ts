// まとめて登録（要件 B-1〜B-9）。複数行のテキストに1行＝1項目で書く。
import { MAX_BULK_LINES, parseBulkDetailed, type BulkEntry } from '../domain/bulkParse';
import type { Area, Item, Size } from '../domain/types';
import { icons } from './icons';

export interface BulkOptions {
  items: Item[];
  /** 今のタブ。'all' のときだけ分野を選ぶ */
  tab: 'all' | Area;
  size: Size;
  area: Area;
  /** skipped：飛ばした行の数（トーストで知らせる） */
  onSubmit(entries: BulkEntry[], area: Area, size: Size, skipped: number): void;
}

export function openBulkForm(behind: HTMLElement, opts: BulkOptions): void {
  behind.inert = true;
  let size = opts.size;
  let area: Area = opts.tab === 'all' ? opts.area : opts.tab;

  const shade = document.createElement('div');
  shade.className = 'shade';
  const sheet = document.createElement('div');
  sheet.className = 'sheet bulk';
  sheet.dataset.testid = 'bulk-sheet';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-label', 'まとめて登録');
  sheet.innerHTML = `
    <div class="sheet-head"><h2>まとめて登録</h2><button type="button" class="close-btn" data-testid="bulk-close" aria-label="閉じる">×</button></div>
    <div class="field"><span>時間（全件に適用）</span><div class="seg" role="group" aria-label="時間">
      <button type="button" data-testid="bulk-size-short" data-size="short">5分あったら</button>
      <button type="button" data-testid="bulk-size-long" data-size="long">時間があったら</button></div></div>
    <div class="field area-field" ${opts.tab === 'all' ? '' : 'hidden'}><span>分野</span><div class="seg area" role="group" aria-label="分野">
      <button type="button" class="wk" data-testid="bulk-area-work" data-area="work">${icons.bag(13)}仕事・学校</button>
      <button type="button" class="pv" data-testid="bulk-area-private" data-area="private">${icons.home(13)}プライベート</button></div></div>
    <label class="field"><span>1行に1つずつ書く</span><textarea data-testid="bulk-text" rows="8" placeholder="本棚の整理&#10;確定申告の書類を集める&#10;気になってた記事 https://…"></textarea></label>
    <p class="hint">行頭の「・」「-」「1.」などは自動で取ります。空の行は無視します。</p>
    <p class="count" data-testid="bulk-count" aria-live="polite"></p>
    <p class="error" data-testid="bulk-error" hidden></p>
    <button type="button" class="primary" data-testid="bulk-submit">登録</button>`;

  const text = sheet.querySelector('textarea') as HTMLTextAreaElement;
  const count = sheet.querySelector('[data-testid="bulk-count"]') as HTMLElement;
  const error = sheet.querySelector('[data-testid="bulk-error"]') as HTMLElement;
  const submit = sheet.querySelector('[data-testid="bulk-submit"]') as HTMLButtonElement;
  let parsed = parseBulkDetailed('', opts.items);

  const paint = () => {
    parsed = parseBulkDetailed(text.value, opts.items);
    sheet.querySelectorAll<HTMLButtonElement>('button[data-size]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.size === size)));
    sheet.querySelectorAll<HTMLButtonElement>('button[data-area]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.area === area)));
    const n = parsed.entries.length;
    // 飛ばす理由ごとに件数を出す（要件 B-4）
    const reasons = [
      parsed.skippedRegistered > 0 ? `${parsed.skippedRegistered}件は登録済み` : '',
      parsed.skippedDuplicate > 0 ? `${parsed.skippedDuplicate}件は入力の中で重複` : '',
      parsed.skippedEmpty > 0 ? `${parsed.skippedEmpty}件は記号だけの行` : '',
    ].filter(Boolean);
    count.textContent =
      parsed.lineCount === 0
        ? '登録したいことを1行に1つずつ書いてください'
        : `${n}件を登録します` + (reasons.length ? `（${reasons.join('、')}のため飛ばします）` : '');
    error.hidden = !parsed.tooMany;
    error.textContent = parsed.tooMany ? `1回に登録できるのは${MAX_BULK_LINES}行までです（今は${parsed.lineCount}行）` : '';
    submit.disabled = n === 0 || parsed.tooMany;
    submit.textContent = n > 0 && !parsed.tooMany ? `${n}件を登録` : '登録';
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
    }),
  );
  text.addEventListener('input', paint);

  const doSubmit = () => {
    if (submit.disabled) return;
    close();
    opts.onSubmit(parsed.entries, area, size, parsed.skipped);
  };
  submit.addEventListener('click', doSubmit);
  // PC：Enter は改行、Ctrl+Enter（Mac は ⌘+Enter）で登録（要件 B-9）
  text.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      doSubmit();
    }
  });

  // 文字を書いた状態では、背景のタップや Escape では閉じない（書いたものを誤って失わないため。×では閉じる）
  const closeIfEmpty = () => {
    if (text.value.trim() === '') close();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') closeIfEmpty();
  };
  function close() {
    behind.inert = false;
    shade.remove();
    sheet.remove();
    document.removeEventListener('keydown', onKey);
  }
  sheet.querySelector('[data-testid="bulk-close"]')!.addEventListener('click', close);
  shade.addEventListener('click', closeIfEmpty);
  document.addEventListener('keydown', onKey);

  paint();
  document.body.append(shade, sheet);
  text.focus();
}
