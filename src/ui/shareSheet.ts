// 今日やったことのシェアの確認画面（要件 S-2・S-3・S-8。19章）。
// 今日の行に✓を付け外しでき、下にシェアされる文章の見本がそのまま出る。「シェアする」で共有メニューかコピー。
// 共有メニューを閉じただけ（取り消し）なら開いたまま。どちらもできなければ「長押しでコピー」を出す。
import { shareLine, shareText, type ShareRow } from '../domain/shareText';
import { sendShare, type SendResult } from './shareSend';

export interface ShareSheetHandlers {
  /** 共有できた・コピーできたとき（画面を閉じたあと）。rows は✓の状態を反映したもの */
  onDone(result: Extract<SendResult, 'shared' | 'copied'>, rows: ShareRow[]): void;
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
  sheet.innerHTML = `
    <div class="sheet-head"><h2>今日やったことをシェア</h2><button type="button" class="close-btn" data-testid="share-close" aria-label="閉じる">×</button></div>
    <p class="share-lead">シェアする項目に✓を付けてください。メモ・タグ・URL は入りません</p>
    <ul class="share-rows">${rows
      .map(
        (r) =>
          `<li><label class="share-row" data-testid="share-row" data-key="${esc(r.key)}"><input type="checkbox" data-testid="share-check"${r.checked ? ' checked' : ''}><span class="t">${esc(shareLine(r))}</span>${
            AREA_NOTE[r.area] ? `<small>${AREA_NOTE[r.area]}</small>` : ''
          }</label></li>`,
      )
      .join('')}</ul>
    <div class="field"><span>シェアされる文章</span><pre class="share-preview" data-testid="share-preview"></pre></div>
    <button type="button" class="primary" data-testid="share-send">シェアする</button>`;
  const preview = sheet.querySelector('[data-testid="share-preview"]') as HTMLElement;
  const send = sheet.querySelector('[data-testid="share-send"]') as HTMLButtonElement;

  const paint = () => {
    preview.textContent = shareText(rows, today); // 文字は textContent で入れる（HTML として解釈させないため）
    send.disabled = !rows.some((r) => r.checked);
  };
  sheet.querySelectorAll<HTMLInputElement>('[data-testid="share-check"]').forEach((box, i) => {
    box.addEventListener('change', () => {
      rows = rows.map((r, j) => (j === i ? { ...r, checked: box.checked } : r));
      paint();
    });
  });

  /** 共有もコピーもできなかったとき：見本を選んだ状態にして、長押しでコピーしてもらう */
  const showFallback = () => {
    if (!sheet.querySelector('[data-testid="share-fallback"]')) {
      const note = document.createElement('p');
      note.className = 'share-fallback';
      note.dataset.testid = 'share-fallback';
      note.setAttribute('role', 'status');
      note.textContent = '長押しでコピーしてください';
      send.before(note);
    }
    const range = document.createRange();
    range.selectNodeContents(preview);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  };

  let sending = false;
  send.addEventListener('click', async () => {
    if (send.disabled || sending) return;
    sending = true;
    // 送る時点の行を控える（共有メニューを開いているあいだに✓を変えても、送った内容で shareWorkOn を決めるため）
    const sent = rows;
    try {
      const result = await sendShare(shareText(sent, today));
      // 共有メニューを開いているあいだに確認画面を閉じていたら、何もしない（閉じた＝やめた、として扱う）
      if (closed) return;
      if (result === 'shared' || result === 'copied') {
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
  }
  sheet.querySelector('[data-testid="share-close"]')!.addEventListener('click', close);
  shade.addEventListener('click', close);
  document.addEventListener('keydown', onKey);
  paint();
  document.body.append(shade, sheet);
  (sheet.querySelector('[data-testid="share-close"]') as HTMLButtonElement).focus();
}
