// 入力欄（ドック）：1件ずつの登録、「＋詳細」（所要時間・タグ・URL）、まとめて登録への入口、開閉（要件 E-1〜E-7、E-12〜E-14、B-1）。
// 入力中の文字とフォーカスを保つため、作るのは最初の1回だけで、以後は表示の切り替えだけ行う。
import { splitTitleAndUrl } from '../domain/bulkParse';
import { DEFAULT_LONG_MINUTES, MINUTE_CHOICES, durationLabel } from '../domain/duration';
import type { AppState, Area, Prefs, Size } from '../domain/types';
import { icons } from './icons';
import { createTagEditor } from './tagEditor';

export interface EntryHandlers {
  add(input: { title: string; area: Area; size: Size; tags: string[]; url?: string; minutes?: number }): void;
  /** やらないことのタブで登録したとき（要件 A-2。タイトルだけ） */
  addAvoid(title: string): void;
  setPrefs(patch: Partial<Prefs>): void;
  suggestTags(area: Area, query: string, chosen: string[]): string[];
  openBulk(area: Area, size: Size): void;
  /** 📋 で読めなかったときなどの案内をトーストで出す */
  notify(message: string): void;
}

export function createEntryForm(root: HTMLElement, handlers: EntryHandlers) {
  let state: AppState | null = null;
  let size: Size = 'short';
  let area: Area = 'private';
  /** 時間ありの所要時間（要件 E-14）。登録したら60分に戻す */
  let minutes: number = DEFAULT_LONG_MINUTES;

  root.innerHTML = `
    <div class="dock" data-testid="dock">
      <div class="dock-inner">
        <div class="r1">
          <span class="field">
            <input type="text" data-testid="entry-title" placeholder="やりたいことを書く" aria-label="やりたいこと" enterkeyhint="done" autocomplete="off">
            <button type="button" class="paste-in" data-testid="entry-paste" aria-label="コピーした文字を貼り付ける" hidden>${icons.clipboard()}</button>
          </span>
          <button type="button" class="add" data-testid="entry-add">追加</button>
          <button type="button" class="close" data-testid="dock-close" aria-label="入力欄を閉じる">${icons.down()}</button>
        </div>
        <div class="r2">
          <div class="seg" role="group" aria-label="時間">
            <button type="button" data-testid="entry-size-short" data-size="short">5分</button>
            <button type="button" data-testid="entry-size-long" data-size="long">時間あり</button>
          </div>
          <span class="tools">
            <button type="button" class="tb" data-testid="entry-more" aria-expanded="false">＋詳細</button>
            <button type="button" class="tb" data-testid="entry-bulk">まとめて登録</button>
          </span>
        </div>
        <div class="r3 area-group" hidden>
          <span class="label">分野</span>
          <span class="seg area" role="group" aria-label="分野">
            <button type="button" class="wk" data-testid="entry-area-work" data-area="work">${icons.bag(13)}仕事・学校</button>
            <button type="button" class="pv" data-testid="entry-area-private" data-area="private">${icons.home(13)}プライベート</button>
          </span>
        </div>
        <div class="more" hidden>
          <div class="minutes-row" data-testid="entry-minutes"><span class="label">所要時間</span><span class="seg minutes" role="group" aria-label="所要時間">${MINUTE_CHOICES.map(
            (m) => `<button type="button" data-testid="entry-minutes-${m}" data-minutes="${m}">${durationLabel(m)}</button>`,
          ).join('')}</span></div>
          <div class="tags-slot"></div>
          <input type="url" class="url" data-testid="entry-url" placeholder="URL（任意）https://" aria-label="URL" autocomplete="off" inputmode="url">
        </div>
      </div>
    </div>
    <button type="button" class="fab" data-testid="dock-open" aria-label="やりたいことを追加">${icons.plus()}</button>`;

  const dock = root.querySelector('.dock') as HTMLElement;
  const fab = root.querySelector('.fab') as HTMLButtonElement;
  const input = root.querySelector('[data-testid="entry-title"]') as HTMLInputElement;
  const urlInput = root.querySelector('[data-testid="entry-url"]') as HTMLInputElement;
  const areaGroup = root.querySelector('.area-group') as HTMLElement;
  const more = root.querySelector('.more') as HTMLElement;
  const moreBtn = root.querySelector('[data-testid="entry-more"]') as HTMLButtonElement;
  const minutesRow = root.querySelector('[data-testid="entry-minutes"]') as HTMLElement;
  const row2 = root.querySelector('.r2') as HTMLElement;
  /** やらないことのタブか（タイトルだけを登録する） */
  const avoidMode = () => state?.prefs.area === 'avoid';

  const targetArea = (): Area => (state && (state.prefs.area === 'work' || state.prefs.area === 'private') ? state.prefs.area : area);
  const tagEditor = createTagEditor(root.querySelector('.tags-slot') as HTMLElement, 'entry', (q, chosen) =>
    handlers.suggestTags(targetArea(), q, chosen),
  );

  const paintToggles = () => {
    root.querySelectorAll<HTMLButtonElement>('button[data-size]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.size === size)));
    root.querySelectorAll<HTMLButtonElement>('button[data-area]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.area === area)));
    root.querySelectorAll<HTMLButtonElement>('button[data-minutes]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.minutes) === minutes)));
    // 所要時間は「時間あり」のときだけ選べる
    minutesRow.hidden = size !== 'long';
  };

  /** 「＋詳細」を URL の貼り付け・📋・共有で自動で開いたか（自分で開いたときは false）。要件 E-13 */
  let openedByUrl = false;
  /** URL を URL 欄へ移したときに開く。すでに開いていれば（自分で開いていれば）そのまま */
  const openMore = () => {
    if (more.hidden) openedByUrl = true;
    more.hidden = false;
    moreBtn.setAttribute('aria-expanded', 'true');
    moreBtn.textContent = '－詳細';
    tagEditor.refresh();
  };
  const closeMore = () => {
    openedByUrl = false;
    more.hidden = true;
    moreBtn.setAttribute('aria-expanded', 'false');
    moreBtn.textContent = '＋詳細';
  };

  const submit = () => {
    if (!state) return;
    if (avoidMode()) {
      // やらないことはタイトルだけ。URL を分けたりはしない
      if (input.value.trim() === '') return;
      handlers.addAvoid(input.value);
      input.value = '';
      input.focus({ preventScroll: true });
      return;
    }
    const typedUrl = urlInput.value.trim();
    if (input.value.trim() === '' && typedUrl === '') return;
    // URL欄に書いてあれば、タイトルはそのまま使う（タイトルの中のURLを捨てないため）。
    // URL欄が空なら、タイトルの中のURLを分ける（要件 E-7）。タイトルが空なら URL を仮のタイトルにする
    const { title, url } = typedUrl
      ? { title: input.value.trim() || typedUrl, url: typedUrl }
      : splitTitleAndUrl(input.value);
    handlers.add({ title, area: targetArea(), size, tags: tagEditor.getTags(), url, minutes: size === 'long' ? minutes : undefined });
    minutes = DEFAULT_LONG_MINUTES;
    paintToggles();
    input.value = '';
    urlInput.value = '';
    tagEditor.setTags([]);
    // 貼り付けなどで自動で開いた「＋詳細」だけ、登録したら閉じる。自分で開いたときは開いたまま（要件 E-13）
    if (openedByUrl) closeMore();
    input.focus({ preventScroll: true });
  };

  root.querySelector('[data-testid="entry-add"]')!.addEventListener('click', submit);
  // タイトル欄に URL 付きの文字を貼り付けたら、URL は URL 欄へ移し「＋詳細」を開く（要件 E-7）
  // iPhone でコピーした URL は text/plain に入っていないことがあるため、text/uri-list も読む
  /** text/uri-list の最初の URL（# で始まるコメント行と空行は飛ばす） */
  const firstUri = (list: string): string => list.split(/\r?\n/).find((l) => l.trim() !== '' && !l.startsWith('#')) ?? '';
  const pastedText = (dt: DataTransfer | null): string => {
    if (!dt) return '';
    const plain = dt.getData('text/plain') || dt.getData('text');
    if (plain) return plain;
    return firstUri(dt.getData('text/uri-list'));
  };
  /**
   * 📋 でクリップボードを読む。Safari の共有シートの「コピー」は URL を text/uri-list だけに入れるので（2026-12-02 の不具合）、
   * read() が使えれば text/plain と text/uri-list の両方を見る。read() が無い・失敗した・文字が無いときは readText で読む
   */
  const readClipboard = async (): Promise<string> => {
    if (typeof navigator.clipboard?.read === 'function') {
      try {
        const items = await navigator.clipboard.read();
        for (const type of ['text/plain', 'text/uri-list']) {
          for (const item of items) {
            if (!item.types.includes(type)) continue;
            const raw = await (await item.getType(type)).text();
            const text = type === 'text/uri-list' ? firstUri(raw) : raw;
            if (text.trim() !== '') return text;
          }
        }
      } catch {
        // 許可されない・未対応：readText で読み直す
      }
    }
    if (!navigator.clipboard?.readText) throw new Error('readText がない（https でない、または未対応）');
    return navigator.clipboard.readText();
  };
  input.addEventListener('paste', (e) => {
    if (avoidMode()) return; // やらないことのタブでは、貼り付けた文字をそのまま入れる
    const split = splitTitleAndUrl(pastedText(e.clipboardData));
    if (!split.url || urlInput.value.trim() !== '') return;
    e.preventDefault();
    const rest = split.title === split.url ? '' : split.title;
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? input.value.length;
    input.value = input.value.slice(0, start) + rest + input.value.slice(end);
    input.setSelectionRange(start + rest.length, start + rest.length);
    urlInput.value = split.url;
    openMore();
  });
  // タイトルと URL を入力欄に入れて「＋詳細」を開く（📋 と、共有で開かれたとき）。URL だけならタイトル欄は空にする
  const fill = (title: string, url: string | undefined) => {
    if (url) {
      input.value = title === url ? '' : title;
      urlInput.value = url;
      openMore();
    } else {
      input.value = title;
    }
    input.focus({ preventScroll: true });
  };

  // 📋：スマホ（指で操作する端末）だけに出す（要件6章：iPhone の貼り付け）
  const pasteBtn = root.querySelector('[data-testid="entry-paste"]') as HTMLButtonElement;
  pasteBtn.hidden = !window.matchMedia?.('(pointer: coarse)').matches;
  pasteBtn.addEventListener('click', async () => {
    const failed = '貼り付けできませんでした。タイトル欄を長押しして「ペースト」を選んでください';
    let text: string;
    try {
      text = await readClipboard();
    } catch {
      handlers.notify(failed);
      return;
    }
    if (text.trim() === '') {
      handlers.notify('コピーした文字がありません');
      return;
    }
    // 打ちかけのタイトルは消さず、URL 以外の文字だけをカーソルの位置に入れる。
    // やらないことのタブはタイトルだけなので、URL も分けずにそのまま入れる（要件 A-2）
    const split = avoidMode() ? { title: text.trim(), url: undefined } : splitTitleAndUrl(text);
    const rest = split.url && split.title === split.url ? '' : split.title;
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? input.value.length;
    input.value = input.value.slice(0, start) + rest + input.value.slice(end);
    if (split.url) {
      urlInput.value = split.url;
      openMore();
    }
    input.focus({ preventScroll: true });
    input.setSelectionRange(start + rest.length, start + rest.length);
  });

  // 貼り付けイベントから中身を読めなかったとき（ブラウザがそのまま貼り付けたとき）は、貼り付けた部分だけから URL を分ける。
  // 貼り付ける前の欄の中身と選択範囲を覚えておき、増えた部分を「貼り付けた文字」とみなす
  let beforePaste: { value: string; start: number; end: number } | null = null;
  input.addEventListener('beforeinput', (e) => {
    beforePaste =
      e.inputType === 'insertFromPaste'
        ? { value: input.value, start: input.selectionStart ?? input.value.length, end: input.selectionEnd ?? input.value.length }
        : null;
  });
  input.addEventListener('input', (e) => {
    const before = beforePaste;
    beforePaste = null;
    if ((e as InputEvent).inputType !== 'insertFromPaste' || urlInput.value.trim() !== '' || avoidMode()) return;
    // beforeinput が届かなかったとき（古いブラウザ）は、どこが貼り付けた部分か分からないので欄の全文から分ける
    const b = before ?? { value: '', start: 0, end: 0 };
    const tailLen = b.value.length - b.end;
    const pasted = input.value.slice(b.start, input.value.length - tailLen);
    const split = splitTitleAndUrl(pasted);
    if (!split.url) return;
    const rest = split.title === split.url ? '' : split.title;
    input.value = b.value.slice(0, b.start) + rest + b.value.slice(b.end);
    input.setSelectionRange(b.start + rest.length, b.start + rest.length);
    urlInput.value = split.url;
    openMore();
  });
  input.addEventListener('keydown', (e) => {
    // 日本語入力の変換確定の Enter では登録しない
    if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      submit();
    }
  });
  root.querySelectorAll<HTMLButtonElement>('button[data-size]').forEach((b) =>
    b.addEventListener('click', () => {
      size = b.dataset.size as Size;
      paintToggles();
    }),
  );
  root.querySelectorAll<HTMLButtonElement>('button[data-minutes]').forEach((b) =>
    b.addEventListener('click', () => {
      minutes = Number(b.dataset.minutes);
      paintToggles();
    }),
  );
  root.querySelectorAll<HTMLButtonElement>('button[data-area]').forEach((b) =>
    b.addEventListener('click', () => {
      area = b.dataset.area as Area;
      paintToggles();
      tagEditor.refresh();
    }),
  );
  moreBtn.addEventListener('click', () => {
    openedByUrl = false; // 自分で開いた（または閉じた）
    more.hidden = !more.hidden;
    moreBtn.setAttribute('aria-expanded', String(!more.hidden));
    moreBtn.textContent = more.hidden ? '＋詳細' : '－詳細';
    tagEditor.refresh();
  });
  root.querySelector('[data-testid="entry-bulk"]')!.addEventListener('click', () => handlers.openBulk(area, size));
  root.querySelector('[data-testid="dock-close"]')!.addEventListener('click', () => handlers.setPrefs({ dockOpen: false }));
  fab.addEventListener('click', () => {
    handlers.setPrefs({ dockOpen: true });
    input.focus({ preventScroll: true });
  });

  return {
    /** 共有で開かれたときに、渡されたタイトルと URL を入れる（入力欄が閉じていたら開く） */
    prefill(title: string, url: string | undefined) {
      if (state && !state.prefs.dockOpen) handlers.setPrefs({ dockOpen: true });
      fill(title, url);
    },
    render(next: AppState) {
      const first = state === null;
      const tabChanged = !first && state!.prefs.area !== next.prefs.area;
      const lastChanged = !first && (state!.prefs.lastArea !== next.prefs.lastArea || state!.prefs.lastSize !== next.prefs.lastSize);
      state = next;
      if (first) {
        size = next.prefs.lastSize;
        area = next.prefs.lastArea;
      } else if (tabChanged && next.prefs.area === 'all') {
        // 「すべて」タブに戻ったら、分野は前回登録したもの（要件 E-2）
        area = next.prefs.lastArea;
      } else if (lastChanged) {
        // まとめて登録などで前回値が変わったら合わせる（分野は「すべて」タブのときだけ使う）
        size = next.prefs.lastSize;
        if (next.prefs.area === 'all') area = next.prefs.lastArea;
      }
      dock.hidden = !next.prefs.dockOpen;
      fab.hidden = next.prefs.dockOpen;
      areaGroup.hidden = next.prefs.area !== 'all';
      // やらないことのタブでは、時間区分・＋詳細・まとめて登録・分野を隠し、タイトルだけにする（要件 A-2）
      const avoid = next.prefs.area === 'avoid';
      row2.hidden = avoid;
      if (avoid) {
        areaGroup.hidden = true;
        more.hidden = true;
      } else if (tabChanged && moreBtn.getAttribute('aria-expanded') === 'true') {
        more.hidden = false; // 「＋詳細」を開いていたら、やらないことのタブから戻ったときに開き直す
      }
      input.placeholder = avoid ? 'やめたいことを書く' : 'やりたいことを書く';
      fab.setAttribute('aria-label', avoid ? 'やめたいことを追加' : 'やりたいことを追加');
      input.setAttribute('aria-label', avoid ? 'やめたいこと' : 'やりたいこと');
      paintToggles();
      if (tabChanged) tagEditor.refresh();
    },
  };
}
