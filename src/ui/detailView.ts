// 編集画面（要件 E-8・E-9・E-14・E-15・W-1、時間帯は40章、「くわしく」の畳みは44章）。完了シートの「編集する」から開く。削除もここに置く。
import { isLinkableUrl } from '../domain/bulkParse';
import type { Daypart } from '../domain/daypart';
import { MINUTE_CHOICES, durationLabel, itemMinutes } from '../domain/duration';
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
  let when: Item['when'] = item.when;
  let daypart: 'any' | Daypart = item.daypart ?? 'any';
  /** 時間ありの所要時間。5分の項目を時間ありにしたときは60分から */
  const initialMinutes = itemMinutes({ size: 'long', minutes: item.minutes });
  let minutes = initialMinutes;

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
    <div class="field minutes-field"><span>所要時間</span><div class="seg minutes" role="group" aria-label="所要時間">${MINUTE_CHOICES.map(
      (m) => `<button type="button" data-testid="detail-minutes-${m}" data-minutes="${m}">${durationLabel(m)}</button>`,
    ).join('')}</div></div>
    <div class="field"><span>分野</span><div class="seg area" role="group" aria-label="分野">
      <button type="button" class="wk" data-testid="detail-area-work" data-area="work">${icons.bag(13)}仕事・学校</button>
      <button type="button" class="pv" data-testid="detail-area-private" data-area="private">${icons.home(13)}プライベート</button></div></div>
    <div class="field"><span>タグ</span><div class="tags-slot"></div></div>
    <div class="field memo-field">
      <button type="button" class="memo-toggle" data-testid="detail-memo-toggle" aria-expanded="false" aria-controls="detail-memo-body"><span class="chev" aria-hidden="true">${icons.down(14)}</span>メモ</button>
      <div id="detail-memo-body" hidden><textarea data-testid="detail-memo" rows="4" aria-label="メモ" placeholder="なぜやりたいか、どこまでやったか など（任意）"></textarea></div>
    </div>
    <div class="field memo-field more-field">
      <button type="button" class="memo-toggle" data-testid="detail-more-toggle" aria-expanded="false" aria-controls="detail-more-body"><span class="chev" aria-hidden="true">${icons.down(14)}</span>くわしく</button>
      <div id="detail-more-body" hidden>
        <div class="field"><span>いつ</span><div class="seg" role="group" aria-label="いつ">
          <button type="button" data-testid="detail-when-any" data-when="any">いつでも</button>
          <button type="button" data-testid="detail-when-weekday" data-when="weekday">平日</button>
          <button type="button" data-testid="detail-when-holiday" data-when="holiday">休日</button></div></div>
        <div class="field"><span>時間帯</span><div class="seg daypart" role="group" aria-label="時間帯">
          <button type="button" data-testid="detail-daypart-any" data-daypart="any">いつでも</button>
          <button type="button" data-testid="detail-daypart-morning" data-daypart="morning">朝</button>
          <button type="button" data-testid="detail-daypart-noon" data-daypart="noon">昼</button>
          <button type="button" data-testid="detail-daypart-night" data-daypart="night">夜</button></div></div>
        <label class="field"><span>URL</span><span class="url-row"><input type="url" data-testid="detail-url" placeholder="https://" autocomplete="off" inputmode="url"><a data-testid="detail-url-open" target="_blank" rel="noopener noreferrer">開く</a></span></label>
        <label class="check-field"><input type="checkbox" data-testid="detail-share"><span>シェアに出す<small>「今日やったことをシェア」の確認画面で、最初から✓を付けます</small></span></label>
      </div>
    </div>
    <button type="button" class="primary" data-testid="detail-save">保存</button>
    <button type="button" class="danger-link" data-testid="detail-delete">この項目を削除</button>`;

  const title = sheet.querySelector('[data-testid="detail-title"]') as HTMLInputElement;
  const url = sheet.querySelector('[data-testid="detail-url"]') as HTMLInputElement;
  const open = sheet.querySelector('[data-testid="detail-url-open"]') as HTMLAnchorElement;
  const save = sheet.querySelector('[data-testid="detail-save"]') as HTMLButtonElement;
  const minutesField = sheet.querySelector('.minutes-field') as HTMLElement;
  title.value = item.title;
  url.value = item.url ?? '';
  const memo = sheet.querySelector('[data-testid="detail-memo"]') as HTMLTextAreaElement;
  memo.value = item.memo ?? ''; // 文字は value で入れる（HTML として解釈させないため）
  // メモ欄は、メモが無ければ畳み、書いてあれば開いておく。開け閉めは覚えない（34章 案1）
  const memoToggle = sheet.querySelector('[data-testid="detail-memo-toggle"]') as HTMLButtonElement;
  const memoBody = sheet.querySelector('#detail-memo-body') as HTMLElement;
  const setMemoOpen = (open: boolean) => {
    memoToggle.setAttribute('aria-expanded', String(open));
    memoBody.hidden = !open;
  };
  setMemoOpen(memo.value.trim() !== '');
  memoToggle.addEventListener('click', () => {
    const open = memoToggle.getAttribute('aria-expanded') !== 'true';
    setMemoOpen(open);
    if (open) memo.focus(); // 開いたらすぐ書けるように
  });
  const share = sheet.querySelector('[data-testid="detail-share"]') as HTMLInputElement;
  share.checked = !item.noShare; // 要件 S-8。初期値は出す
  // 「くわしく」（いつ・時間帯・URL・シェア）は、どれかを設定してあれば開き、無ければ畳む。開け閉めは覚えない（44章 案2）
  const moreToggle = sheet.querySelector('[data-testid="detail-more-toggle"]') as HTMLButtonElement;
  const moreBody = sheet.querySelector('#detail-more-body') as HTMLElement;
  const setMoreOpen = (open: boolean) => {
    moreToggle.setAttribute('aria-expanded', String(open));
    moreBody.hidden = !open;
  };
  setMoreOpen(item.when !== 'any' || item.daypart !== undefined || !!item.url || item.noShare === true);
  moreToggle.addEventListener('click', () => setMoreOpen(moreToggle.getAttribute('aria-expanded') !== 'true'));
  const tagEditor = createTagEditor(sheet.querySelector('.tags-slot') as HTMLElement, 'detail', (q, chosen) =>
    handlers.suggestTags(area, q, chosen),
  );
  tagEditor.setTags(item.tags);

  const paint = () => {
    sheet.querySelectorAll<HTMLButtonElement>('button[data-size]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.size === size)));
    sheet.querySelectorAll<HTMLButtonElement>('button[data-area]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.area === area)));
    sheet.querySelectorAll<HTMLButtonElement>('button[data-when]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.when === when)));
    sheet.querySelectorAll<HTMLButtonElement>('button[data-daypart]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.daypart === daypart)));
    sheet.querySelectorAll<HTMLButtonElement>('button[data-minutes]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.minutes) === minutes)));
    minutesField.hidden = size !== 'long';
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
  sheet.querySelectorAll<HTMLButtonElement>('button[data-minutes]').forEach((b) =>
    b.addEventListener('click', () => {
      minutes = Number(b.dataset.minutes);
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
  sheet.querySelectorAll<HTMLButtonElement>('button[data-when]').forEach((b) =>
    b.addEventListener('click', () => {
      when = b.dataset.when as Item['when'];
      paint();
    }),
  );
  sheet.querySelectorAll<HTMLButtonElement>('button[data-daypart]').forEach((b) =>
    b.addEventListener('click', () => {
      daypart = b.dataset.daypart as 'any' | Daypart;
      paint();
    }),
  );
  title.addEventListener('input', paint);
  url.addEventListener('input', paint);

  // 変更した状態では、背景のタップや Escape では閉じない（書いたものを誤って失わないため。×では閉じる）
  const isDirty = () =>
    title.value !== item.title ||
    url.value !== (item.url ?? '') ||
    memo.value !== (item.memo ?? '') ||
    share.checked !== !item.noShare ||
    size !== item.size ||
    (size === 'long' && minutes !== initialMinutes) ||
    area !== item.area ||
    when !== item.when ||
    daypart !== (item.daypart ?? 'any') ||
    tagEditor.getTags().join('\n') !== item.tags.join('\n');
  /** 保存する所要時間。分数を持たない時間ありの項目で 60分のまま触らなかったときは、持たないまま（60分扱い）にする */
  const savedMinutes = (): number | undefined =>
    size === 'long' && (item.minutes !== undefined || minutes !== initialMinutes) ? minutes : undefined;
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
    handlers.onSave({ title: title.value, size, area, tags: tagEditor.getTags(), url: url.value, minutes: savedMinutes(), when, daypart, memo: memo.value, share: share.checked });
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
