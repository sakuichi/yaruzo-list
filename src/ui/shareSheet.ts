// 今日やったことのシェアの確認画面（要件 S-2・S-3・S-8・P-8。19章・21章）。
// 今日の行に✓を付け外しでき、下にシェアされる文章の見本がそのまま出る。「シェアする」で共有メニューかコピー。
// 写真のある記録の行には写真が並び、写真ごとに✓を付け外しできる（最初は行の✓と同じ。21章の決めごと A）。
// 共有メニューを閉じただけ（取り消し）なら開いたまま。どちらもできなければ「長押しでコピー」を出す。
import { photoNote, shareLine, shareText, type ShareRow } from '../domain/shareText';
import { sendShare, type SendResult } from './shareSend';

export interface ShareSheetHandlers {
  /** 共有できた・コピーできたとき（画面を閉じたあと）。rows は✓の状態を反映したもの */
  onDone(result: Extract<SendResult, 'shared' | 'copied' | 'copied-text-only' | 'copied-share-failed'>, rows: ShareRow[]): void;
  /** 写真のサムネイル・本体（IndexedDB から。無ければ undefined） */
  loadThumb(photoId: string): Promise<Blob | undefined>;
  loadFull(photoId: string): Promise<Blob | undefined>;
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}

const AREA_NOTE: Record<ShareRow['area'], string> = { work: '仕事・学校', private: '', avoid: 'やらないこと' };



export function openShareSheet(behind: HTMLElement, initial: ShareRow[], today: string, handlers: ShareSheetHandlers): void {
  let rows = initial.map((r) => ({ ...r }));
  behind.inert = true;
  const shade = document.createElement('div');
  shade.className = 'shade';
  const sheet = document.createElement('div');
  sheet.className = 'sheet detail share';
  sheet.dataset.testid = 'share-sheet';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-label', '今日やったことをシェア');
  const photosHtml = (r: ShareRow) =>
    r.photoIds.length === 0
      ? ''
      : `<div class="share-photos">${r.photoIds
          .map(
            (id) =>
              `<label class="share-photo" data-testid="share-photo" data-photo="${esc(id)}"><img alt=""><input type="checkbox" data-testid="share-photo-check" aria-label="写真を送る"${
                r.checked ? ' checked' : ' disabled'
              }></label>`,
          )
          .join('')}</div>`;
  sheet.innerHTML = `
    <div class="sheet-head"><h2>今日やったことをシェア</h2><button type="button" class="close-btn" data-testid="share-close" aria-label="閉じる">×</button></div>
    <p class="share-lead">シェアする項目に✓を付けてください。メモ・タグ・URL は入りません</p>
    <ul class="share-rows">${rows
      .map(
        (r) =>
          `<li><label class="share-row" data-testid="share-row" data-key="${esc(r.key)}"><input type="checkbox" data-testid="share-check"${r.checked ? ' checked' : ''}><span class="t">${esc(shareLine(r))}</span>${
            AREA_NOTE[r.area] ? `<small>${AREA_NOTE[r.area]}</small>` : ''
          }</label>${photosHtml(r)}</li>`,
      )
      .join('')}</ul>
    <div class="field"><span>シェアされる文章</span><pre class="share-preview" data-testid="share-preview"></pre></div>
    <p class="share-photo-note" data-testid="share-photo-note" hidden></p>
    <button type="button" class="primary" data-testid="share-send">シェアする</button>`;
  const preview = sheet.querySelector('[data-testid="share-preview"]') as HTMLElement;
  const send = sheet.querySelector('[data-testid="share-send"]') as HTMLButtonElement;
  const note = sheet.querySelector('[data-testid="share-photo-note"]') as HTMLElement;
  const items = [...sheet.querySelectorAll<HTMLLIElement>('.share-rows > li')];
  /** 行ごとの写真の✓（並んだ順） */
  const photoBoxes = items.map((li) => [...li.querySelectorAll<HTMLInputElement>('[data-testid="share-photo-check"]')]);
  /** 自分で付け外しした写真の✓（触っていない写真は行の✓に従う） */
  const touched = new Set<HTMLInputElement>();
  /** 本体を読み込めなかった写真の✓（外して押せなくする。黙って抜かないため） */
  const missing = new Set<HTMLInputElement>();
  /** 読み込んだ写真の本体（「シェアする」を押したら待たずに共有メニューを開くため、先に読み込んで控える） */
  const fulls = new Map<string, Blob>();
  let loading = 0;

  /** 送る写真のID（行にも写真にも✓があるもの。並んだ順） */
  const chosenPhotos = (list: ShareRow[]) =>
    list.flatMap((r, i) => (r.checked ? r.photoIds.filter((_, k) => photoBoxes[i][k]?.checked) : []));

  const paint = () => {
    preview.textContent = shareText(rows, today); // 文字は textContent で入れる（HTML として解釈させないため）
    // 写真の本体を読み込んでいるあいだは押せない（押した直後に共有メニューを開くため。iPhone は待つと開かない）
    send.disabled = !rows.some((r) => r.checked) || loading > 0;
    const noteText = photoNote(chosenPhotos(rows).length);
    note.hidden = noteText === null;
    note.textContent = noteText ?? '';
  };
  sheet.querySelectorAll<HTMLInputElement>('[data-testid="share-check"]').forEach((box, i) => {
    box.addEventListener('change', () => {
      rows = rows.map((r, j) => (j === i ? { ...r, checked: box.checked } : r));
      for (const p of photoBoxes[i]) {
        if (missing.has(p)) continue;
        p.disabled = !box.checked;
        if (!touched.has(p)) p.checked = box.checked;
      }
      paint();
    });
  });
  photoBoxes.flat().forEach((p) =>
    p.addEventListener('change', () => {
      touched.add(p);
      paint();
    }),
  );

  // 写真のサムネイルと本体を先に読み込む（「シェアする」を押した直後に共有メニューを開くため。iPhone は押した直後でないと開かない）
  const urls: string[] = [];
  sheet.querySelectorAll<HTMLElement>('[data-testid="share-photo"]').forEach((el) => {
    const id = el.dataset.photo as string;
    const img = el.querySelector('img') as HTMLImageElement;
    const box = el.querySelector('[data-testid="share-photo-check"]') as HTMLInputElement;
    void handlers.loadThumb(id).then(
      (b) => {
        if (!b || closed) return;
        const url = URL.createObjectURL(b);
        urls.push(url);
        img.src = url;
      },
      () => undefined,
    );
    loading++;
    void handlers
      .loadFull(id)
      .catch(() => undefined)
      .then((b) => {
        loading--;
        if (closed) return;
        if (b) {
          fulls.set(id, b);
        } else {
          missing.add(box);
          box.checked = false;
          box.disabled = true;
          box.setAttribute('aria-label', '読み込めなかった写真（送れません）');
          el.classList.add('missing');
        }
        paint();
      });
  });

  /** 共有もコピーもできなかったとき：見本を選んだ状態にして、長押しでコピーしてもらう */
  const showFallback = () => {
    if (!sheet.querySelector('[data-testid="share-fallback"]')) {
      const fb = document.createElement('p');
      fb.className = 'share-fallback';
      fb.dataset.testid = 'share-fallback';
      fb.setAttribute('role', 'status');
      fb.textContent = '長押しでコピーしてください';
      send.before(fb);
    }
    const range = document.createRange();
    range.selectNodeContents(preview);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  };

  /** 送る写真を File にする（名前は yaruzo-list-1.jpg から順に）。読み込み済みのものだけなので待たない */
  const photoFiles = (ids: string[]): File[] =>
    ids.flatMap((id) => {
      const b = fulls.get(id);
      return b ? [b] : [];
    }).map((b, i) => new File([b], `yaruzo-list-${i + 1}.jpg`, { type: 'image/jpeg' }));

  let sending = false;
  send.addEventListener('click', async () => {
    if (send.disabled || sending) return;
    sending = true;
    // 送る時点の行と写真を控える（共有メニューを開いているあいだに✓を変えても、送った内容で shareWorkOn を決めるため）
    const sent = rows;
    const ids = chosenPhotos(sent);
    try {
      // ここで await しない（押した直後に共有メニューを開くため）
      const files = photoFiles(ids);
      const result = await sendShare(shareText(sent, today), files.length > 0 ? files : undefined);
      // 共有メニューを開いているあいだに確認画面を閉じていたら、何もしない（閉じた＝やめた、として扱う）
      if (closed) return;
      if (result === 'shared' || result === 'copied' || result === 'copied-text-only' || result === 'copied-share-failed') {
        close();
        handlers.onDone(result, sent);
      } else if (result === 'failed') {
        showFallback();
      }
      // canceled：共有メニューを閉じただけなので、開いたまま何もしない
    } finally {
      sending = false;
    }
  });

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
  };
  let closed = false;
  function close() {
    closed = true;
    behind.inert = false;
    shade.remove();
    sheet.remove();
    document.removeEventListener('keydown', onKey);
    for (const u of urls) URL.revokeObjectURL(u);
  }
  sheet.querySelector('[data-testid="share-close"]')!.addEventListener('click', close);
  shade.addEventListener('click', close);
  document.addEventListener('keydown', onKey);
  paint();
  document.body.append(shade, sheet);
  (sheet.querySelector('[data-testid="share-close"]') as HTMLButtonElement).focus();
}
