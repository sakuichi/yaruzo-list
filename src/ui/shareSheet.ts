// 今日やったことのシェアの確認画面（要件 S-2・S-3・S-8・P-8。19章・21章）。
// 今日の行に✓を付け外しでき、下にシェアされる文章の見本がそのまま出る。「シェアする」で共有メニューかコピー。
// 写真のある記録の行には写真が並び、写真ごとに✓を付け外しできる（最初は行の✓と同じ。21章の決めごと A）。
// 共有メニューを閉じただけ（取り消し）なら開いたまま。どちらもできなければ「長押しでコピー」を出す。
// 「文章／画像／両方」の切り替えで、✓の行を1枚の画像カードにして送れる（S-6。21章の決めごと F〜I・22章）。
// 最初の形は前回シェアできたときの形（22章の決めごと A）。
import { photoNote, shareLine, shareText, SHARE_TAG, SHARE_URL, type ShareRow } from '../domain/shareText';
import { cardContent, checkedMinutes, type CardContent } from '../domain/shareCard';
import { drawShareCard } from './shareCard';
import type { Stamp } from '../domain/stamps';
import { sendCard, sendShare, type SendResult } from './shareSend';
import type { ShareMode } from '../domain/types';

export interface ShareSheetHandlers {
  /** 共有できた・コピーできた・（画像カードを）ダウンロードしたとき（画面を閉じたあと）。rows は✓の状態を反映したもの */
  onDone(
    result:
      | Extract<SendResult, 'shared' | 'copied' | 'copied-text-only' | 'copied-share-failed'>
      | 'downloaded'
      | 'downloaded-no-photos'
      | 'downloaded-copied'
      | 'downloaded-copied-no-photos'
      | 'downloaded-not-copied'
      | 'downloaded-not-copied-no-photos',
    rows: ShareRow[],
    /** 送ったときの形（覚えておくため） */
    mode: ShareMode,
  ): void;
  /** 最初に選んでおく形（前回シェアできたときの形） */
  initialMode: ShareMode;
  /** 画像カードに載せる数字。今日の記録の分（行ごと。✓の行だけを足す）と連続日数。開いたときの値 */
  /** stamp はその日のスタンプ（42章。カードの右上に押す） */
  cardStats: { minutesByKey: Record<string, number>; streak: number; stamp?: Stamp | null };
  /** 写真のサムネイル・本体（IndexedDB から。無ければ undefined） */
  loadThumb(photoId: string): Promise<Blob | undefined>;
  loadFull(photoId: string): Promise<Blob | undefined>;
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}

const AREA_NOTE: Record<ShareRow['area'], string> = { work: '仕事・学校', private: '', avoid: 'やらないこと' };
/** 画像カードと一緒に渡す文（やったことは画像に入っているため。決めごと H） */
const CARD_TEXT = `${SHARE_TAG}\n${SHARE_URL}`;

/** 画像カードの代わりの文（読み上げ用）。カードに載せた文字をそのまま並べる */
function cardAlt(c: CardContent): string {
  return [`${c.title}（${c.date}）`, ...c.lines.map((l) => l.text), c.more > 0 ? `ほか ${c.more}件` : '', c.stats].filter((s) => s !== '').join('、');
}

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
    <div class="seg share-mode" role="group" aria-label="シェアの形" data-testid="share-mode"><button type="button" data-testid="share-mode-text" aria-pressed="true">文章</button><button type="button" data-testid="share-mode-image" aria-pressed="false">画像</button><button type="button" data-testid="share-mode-both" aria-pressed="false">両方</button></div>
    <ul class="share-rows">${rows
      .map(
        (r) =>
          `<li><label class="share-row" data-testid="share-row" data-key="${esc(r.key)}"><input type="checkbox" data-testid="share-check"${r.checked ? ' checked' : ''}><span class="t">${esc(shareLine(r))}</span>${
            AREA_NOTE[r.area] ? `<small>${AREA_NOTE[r.area]}</small>` : ''
          }</label>${photosHtml(r)}</li>`,
      )
      .join('')}</ul>
    <div class="field share-text-field"><span>シェアされる文章</span><pre class="share-preview" data-testid="share-preview"></pre></div>
    <div class="field share-card-field" hidden><span>シェアされる画像</span><img class="share-card" data-testid="share-card" alt=""><p class="share-card-note" data-testid="share-card-note" hidden>写真はカードのあとに別の画像として送ります</p><p class="share-card-error" data-testid="share-card-error" role="status" hidden></p></div>
    <p class="share-photo-note" data-testid="share-photo-note" hidden></p>
    <button type="button" class="primary" data-testid="share-send">シェアする</button>`;
  const preview = sheet.querySelector('[data-testid="share-preview"]') as HTMLElement;
  const send = sheet.querySelector('[data-testid="share-send"]') as HTMLButtonElement;
  const note = sheet.querySelector('[data-testid="share-photo-note"]') as HTMLElement;
  const textField = sheet.querySelector('.share-text-field') as HTMLElement;
  const cardField = sheet.querySelector('.share-card-field') as HTMLElement;
  const cardImg = sheet.querySelector('[data-testid="share-card"]') as HTMLImageElement;
  const cardNote = sheet.querySelector('[data-testid="share-card-note"]') as HTMLElement;
  const cardError = sheet.querySelector('[data-testid="share-card-error"]') as HTMLElement;
  const showCardError = (text: string) => {
    cardError.textContent = text;
    cardError.hidden = text === '';
  };
  const modeButtons = [...sheet.querySelectorAll<HTMLButtonElement>('[data-testid="share-mode"] button')];
  let mode: ShareMode = handlers.initialMode;
  const MODE_OF: Record<string, ShareMode> = { 'share-mode-text': 'text', 'share-mode-image': 'image', 'share-mode-both': 'both' };
  /** 描き終えた画像カード（「シェアする」を押した直後に共有メニューを開くため、先に作っておく） */
  let cardFile: File | null = null;
  let cardUrl: string | null = null;
  /** 描き直しの番号（古い描画の結果を捨てるため） */
  let drawing = 0;
  let rendering = false;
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
    // 画像カードを描いているあいだも押せない
    send.disabled = !rows.some((r) => r.checked) || loading > 0 || (mode !== 'text' && (rendering || cardFile === null));
    const chosen = chosenPhotos(rows).length;
    const noteText = photoNote(chosen);
    note.hidden = noteText === null;
    note.textContent = noteText ?? '';
    textField.hidden = mode === 'image';
    cardField.hidden = mode === 'text';
    cardNote.hidden = !(mode !== 'text' && chosen > 0);
    modeButtons.forEach((b) => b.setAttribute('aria-pressed', String(MODE_OF[b.dataset.testid as string] === mode)));
  };

  /** 画像カードを描き直す（✓を変えたとき・画像にしたとき） */
  const renderCard = () => {
    if (mode === 'text') return;
    const id = ++drawing;
    rendering = true;
    cardFile = null;
    showCardError('');
    const content = cardContent(rows, today, checkedMinutes(rows, handlers.cardStats.minutesByKey), handlers.cardStats.streak, handlers.cardStats.stamp);
    drawShareCard(content).then(
      (blob) => {
        if (id !== drawing || closed) return;
        if (cardUrl) URL.revokeObjectURL(cardUrl);
        cardUrl = URL.createObjectURL(blob);
        cardImg.src = cardUrl;
        cardImg.alt = cardAlt(content);
        cardFile = new File([blob], `yaruzo-list-${today}.png`, { type: 'image/png' });
        rendering = false;
        paint();
      },
      () => {
        if (id !== drawing || closed) return;
        rendering = false;
        showCardError('画像を作れませんでした。文章でシェアしてください');
        paint();
      },
    );
    paint();
  };
  modeButtons.forEach((b) =>
    b.addEventListener('click', () => {
      const next = MODE_OF[b.dataset.testid as string];
      if (next === mode) return;
      mode = next;
      if (mode !== 'text') renderCard();
      else paint();
    }),
  );
  sheet.querySelectorAll<HTMLInputElement>('[data-testid="share-check"]').forEach((box, i) => {
    box.addEventListener('change', () => {
      rows = rows.map((r, j) => (j === i ? { ...r, checked: box.checked } : r));
      for (const p of photoBoxes[i]) {
        if (missing.has(p)) continue;
        p.disabled = !box.checked;
        if (!touched.has(p)) p.checked = box.checked;
      }
      if (mode !== 'text') renderCard();
      else paint();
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
      const sentMode = mode;
      if (sentMode !== 'text' && cardFile) {
        showCardError('');
        // 「両方」ではシェア文をそのまま一緒に渡す（22章）。「画像」ではハッシュタグと URL だけ（21章の決めごと H）
        const both = sentMode === 'both';
        const r = await sendCard(cardFile, files, both ? shareText(sent, today) : CARD_TEXT, both);
        if (closed) return;
        if (r === 'shared') {
          close();
          handlers.onDone('shared', sent, sentMode);
        } else if (r === 'downloaded' || r === 'downloaded-copied' || r === 'downloaded-not-copied') {
          // ダウンロードはカードだけ。✓の写真があれば、入っていないことを伝える（黙って抜かない）
          close();
          handlers.onDone(files.length > 0 ? `${r}-no-photos` : r, sent, sentMode);
        } else if (r === 'share-failed') {
          showCardError('共有メニューを開けませんでした。もう一度「シェアする」を押してください');
        } else if (r === 'failed') {
          showCardError('画像を保存できませんでした');
        }
        // canceled：共有メニューを閉じただけなので、開いたまま何もしない
        return;
      }
      const result = await sendShare(shareText(sent, today), files.length > 0 ? files : undefined);
      // 共有メニューを開いているあいだに確認画面を閉じていたら、何もしない（閉じた＝やめた、として扱う）
      if (closed) return;
      if (result === 'shared' || result === 'copied' || result === 'copied-text-only' || result === 'copied-share-failed') {
        close();
        handlers.onDone(result, sent, 'text');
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
    if (cardUrl) URL.revokeObjectURL(cardUrl);
  }
  sheet.querySelector('[data-testid="share-close"]')!.addEventListener('click', close);
  shade.addEventListener('click', close);
  document.addEventListener('keydown', onKey);
  // 前回の形が画像・両方なら、開いたときにカードを描く
  if (mode !== 'text') renderCard();
  else paint();
  document.body.append(shade, sheet);
  (sheet.querySelector('[data-testid="share-close"]') as HTMLButtonElement).focus();
}
