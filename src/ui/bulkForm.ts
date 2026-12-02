// まとめて登録（要件 B-1〜B-12。29章）。「5分あったら」「時間があったら」の2つの欄に、1行＝1項目で書く。
// 行の中に「#読書」のように書くとタグになる。欄は見出しを押すと畳める（畳み方はアプリを開いているあいだ覚える）。
import { MAX_BULK_LINES, parseBulkSections, type BulkEntry } from '../domain/bulkParse';
import { MAX_TAGS } from '../domain/tags';
import type { Area, Item, Size } from '../domain/types';
import { icons } from './icons';

export interface BulkOptions {
  items: Item[];
  /** 今のタブ。'all' のときだけ分野を選ぶ */
  tab: 'all' | Area;
  /** 入力欄で選んでいた区分（その欄にカーソルを置く） */
  size: Size;
  area: Area;
  /** entries は行ごとの区分つき。size は「最後に使った区分」（片方の欄だけならその区分）。skipped：飛ばした行の数（トーストで知らせる） */
  onSubmit(entries: (BulkEntry & { size: Size })[], area: Area, size: Size, skipped: number): void;
}

/** 欄の開き方（アプリを開いているあいだだけ覚える。初めては両方開く。29章の決めごと A） */
const openState: Record<Size, boolean> = { short: true, long: true };

const SECTION_LABEL: Record<Size, string> = { short: '5分あったら', long: '時間があったら' };
const PLACEHOLDER: Record<Size, string> = {
  short: '本棚の整理&#10;気になってた記事 https://…&#10;ストレッチ #健康',
  long: '確定申告の書類を集める&#10;資格の勉強 #学び',
};

export function openBulkForm(behind: HTMLElement, opts: BulkOptions): void {
  behind.inert = true;
  let area: Area = opts.tab === 'all' ? opts.area : opts.tab;
  // 選んでいた区分の欄は開く（そこにカーソルを置くため）
  openState[opts.size] = true;

  const shade = document.createElement('div');
  shade.className = 'shade';
  const sheet = document.createElement('div');
  sheet.className = 'sheet bulk';
  sheet.dataset.testid = 'bulk-sheet';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-label', 'まとめて登録');
  const section = (s: Size) => `
    <div class="bulk-section" data-testid="bulk-section-${s}">
      <button type="button" class="bulk-toggle" data-testid="bulk-toggle-${s}" data-size="${s}" aria-expanded="${openState[s]}" aria-controls="bulk-body-${s}">
        <span class="chev" aria-hidden="true">${icons.down(16)}</span><span class="label">${SECTION_LABEL[s]}</span><span class="n" data-testid="bulk-count-${s}"></span>
      </button>
      <div class="bulk-body" id="bulk-body-${s}" ${openState[s] ? '' : 'hidden'}>
        <textarea data-testid="bulk-text-${s}" data-size="${s}" rows="4" aria-label="${SECTION_LABEL[s]}やること（1行に1つ）" placeholder="${PLACEHOLDER[s]}"></textarea>
      </div>
    </div>`;
  sheet.innerHTML = `
    <div class="sheet-head"><h2>まとめて登録</h2><button type="button" class="close-btn" data-testid="bulk-close" aria-label="閉じる">×</button></div>
    <div class="field area-field" ${opts.tab === 'all' ? '' : 'hidden'}><span>分野</span><div class="seg area" role="group" aria-label="分野">
      <button type="button" class="wk" data-testid="bulk-area-work" data-area="work">${icons.bag(13)}仕事・学校</button>
      <button type="button" class="pv" data-testid="bulk-area-private" data-area="private">${icons.home(13)}プライベート</button></div></div>
    ${section('short')}
    ${section('long')}
    <p class="hint">1行に1つずつ書きます。行の中の「#読書」のような文字はタグになります（3つまで）。行頭の「・」「-」「1.」などは自動で取り、空の行は無視します。</p>
    <p class="count" data-testid="bulk-count" aria-live="polite"></p>
    <p class="count warn" data-testid="bulk-tags-over" aria-live="polite" hidden></p>
    <p class="error" data-testid="bulk-error" hidden></p>
    <button type="button" class="primary" data-testid="bulk-submit">登録</button>`;

  const texts: Record<Size, HTMLTextAreaElement> = {
    short: sheet.querySelector('[data-testid="bulk-text-short"]') as HTMLTextAreaElement,
    long: sheet.querySelector('[data-testid="bulk-text-long"]') as HTMLTextAreaElement,
  };
  const count = sheet.querySelector('[data-testid="bulk-count"]') as HTMLElement;
  const error = sheet.querySelector('[data-testid="bulk-error"]') as HTMLElement;
  const tagsOver = sheet.querySelector('[data-testid="bulk-tags-over"]') as HTMLElement;
  const submit = sheet.querySelector('[data-testid="bulk-submit"]') as HTMLButtonElement;
  let parsed = parseBulkSections('', '', opts.items);

  /** 書いた行に合わせて欄を伸ばす（最初は4行。29章の決めごと B） */
  const grow = (t: HTMLTextAreaElement) => {
    t.style.height = 'auto';
    t.style.height = `${t.scrollHeight + 2}px`;
  };

  const paint = () => {
    parsed = parseBulkSections(texts.short.value, texts.long.value, opts.items);
    sheet.querySelectorAll<HTMLButtonElement>('button[data-area]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.area === area)));
    (sheet.querySelector('[data-testid="bulk-count-short"]') as HTMLElement).textContent = parsed.short > 0 ? `${parsed.short}件` : '';
    (sheet.querySelector('[data-testid="bulk-count-long"]') as HTMLElement).textContent = parsed.long > 0 ? `${parsed.long}件` : '';
    const n = parsed.entries.length;
    // 飛ばす理由ごとに件数を出す（要件 B-4）
    const reasons = [
      parsed.skippedRegistered > 0 ? `${parsed.skippedRegistered}件は登録済み` : '',
      parsed.skippedDuplicate > 0 ? `${parsed.skippedDuplicate}件は入力の中で重複` : '',
      parsed.skippedEmpty > 0 ? `${parsed.skippedEmpty}件は記号だけの行` : '',
      parsed.skippedNoTitle > 0 ? `${parsed.skippedNoTitle}件はタイトルが無い` : '',
    ].filter(Boolean);
    count.textContent =
      parsed.lineCount === 0
        ? '登録したいことを1行に1つずつ書いてください'
        : `${n}件を登録します` + (reasons.length ? `（${reasons.join('、')}のため飛ばします）` : '');
    // タグが4つ以上の行は先頭の3つだけ付けるので、登録する前に知らせる（2026-12-02 ユーザーの依頼）
    tagsOver.hidden = parsed.tagsOver === 0;
    tagsOver.textContent = parsed.tagsOver > 0 ? `タグは1行に${MAX_TAGS}つまでです。${parsed.tagsOver}件は先頭の${MAX_TAGS}つだけ付けます` : '';
    error.hidden = !parsed.tooMany;
    error.textContent = parsed.tooMany ? `1回に登録できるのは${MAX_BULK_LINES}行までです（今は${parsed.lineCount}行）` : '';
    submit.disabled = n === 0 || parsed.tooMany;
    submit.textContent = n > 0 && !parsed.tooMany ? `${n}件を登録` : '登録';
  };

  // 見出しを押すと、その欄を畳む・開く
  sheet.querySelectorAll<HTMLButtonElement>('.bulk-toggle').forEach((b) =>
    b.addEventListener('click', () => {
      const s = b.dataset.size as Size;
      openState[s] = !openState[s];
      b.setAttribute('aria-expanded', String(openState[s]));
      (sheet.querySelector(`#bulk-body-${s}`) as HTMLElement).hidden = !openState[s];
      if (openState[s]) texts[s].focus();
    }),
  );
  sheet.querySelectorAll<HTMLButtonElement>('button[data-area]').forEach((b) =>
    b.addEventListener('click', () => {
      area = b.dataset.area as Area;
      paint();
    }),
  );

  const doSubmit = () => {
    if (submit.disabled) return;
    close();
    // 片方の欄だけに書いたときは、その区分を「最後に使った区分」にする（入力欄の区分もそろう）
    const size: Size = parsed.short > 0 && parsed.long === 0 ? 'short' : parsed.long > 0 && parsed.short === 0 ? 'long' : opts.size;
    opts.onSubmit(parsed.entries, area, size, parsed.skipped);
  };
  submit.addEventListener('click', doSubmit);
  for (const t of Object.values(texts)) {
    t.addEventListener('input', () => {
      grow(t);
      paint();
    });
    // PC：Enter は改行、Ctrl+Enter（Mac は ⌘+Enter）で登録（要件 B-9）。どちらの欄でも
    t.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing && e.keyCode !== 229) {
        e.preventDefault();
        doSubmit();
      }
    });
  }

  // 文字を書いた状態では、背景のタップや Escape では閉じない（書いたものを誤って失わないため。×では閉じる）
  const closeIfEmpty = () => {
    if (texts.short.value.trim() === '' && texts.long.value.trim() === '') close();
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
  texts[opts.size].focus();
}
