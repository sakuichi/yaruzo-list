// エントリ。状態（store）を作り、画面の各部品をつなぐ。
import './styles.css';
import { STORAGE_KEY, createStore } from './state/store';
import type { CompleteKind, Item } from './domain/types';
import { createListView, lastDoneText } from './ui/listView';
import { createEntryForm } from './ui/entryForm';
import { openCompleteSheet } from './ui/completeSheet';
import { openDetailView } from './ui/detailView';
import { openBulkForm } from './ui/bulkForm';
import { createToast } from './ui/toast';
import { suggestTags } from './domain/tags';
import { PALETTES } from './domain/palettes';
import { shouldShowInstallGuide } from './domain/platform';
import { parseShareParams } from './domain/shareParams';
import { openSettings, type SettingsView } from './ui/settingsView';
import { makeBackup, readBackup } from './domain/backup';
import { parseStateValue } from './state/store';
import { base64ToBlob, blobToBase64 } from './ui/backupFile';
import { openBackupConfirm, openBackupReady } from './ui/backupSheets';
import { pickFile } from './ui/photoPick';
import { saveFile } from './ui/shareSend';
import { openHistory, type HistoryView } from './ui/historyView';
import { openInstallGuide } from './ui/installGuide';
import { createThemeBar } from './ui/themeBar';
import { createAvoidView } from './ui/avoidView';
import { createBanner } from './ui/banner';
import { installKeyboardFix, installSheetKeyboardFix } from './ui/keyboard';
import { logicalDay } from './domain/day';
import { isAvoidedToday } from './domain/avoids';
import { isValidDaypartStarts } from './domain/daypart';
import { visitScene, visitStats } from './domain/visits';
import { greeting } from './domain/messages';
import { stampArrived, todayStamp } from './domain/stamps';
import { stampSvg } from './ui/stampArt';
import { firstScreen } from './domain/onboarding';
import { MAX_THEMES } from './domain/themes';
import { openTutorial } from './ui/tutorial';
import { showCheckHint } from './ui/checkHint';
import { nextShareWorkOn, shareRows } from './domain/shareText';
import { openShareSheet } from './ui/shareSheet';
import { openOmakaseSheet } from './ui/omakaseSheet';
import { SPARKLE_LEAD_MS, celebrate, collapseRow, markArrived, markAvoided, slideOut } from './ui/motion';
import { openTagManager, type TagManagerView } from './ui/tagManager';
import { MAX_FAVORITE_TAGS } from './domain/tags';
import { saveImage } from './ui/shareSend';
import { todayMinutesByRow } from './domain/shareCard';
import type { Area, Log, Size } from './domain/types';
import { createPhotoStore } from './state/photoStore';
import { unusedPhotoIds } from './domain/photos';
import { pickPhoto } from './ui/photoPick';
import { shrinkPhoto } from './ui/photoShrink';
import { openPhotoViewer } from './ui/photoViewer';
import { icons } from './ui/icons';

/** Android などでブラウザがインストールを許したときに届くイベント（型が標準に無いため最小限を書く） */
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
}

const app = document.querySelector<HTMLDivElement>('#app');
if (app) {
  app.className = 'app';
  app.innerHTML = `
    <header class="head"><div class="title"><h1 class="name">やるぞリスト</h1><span class="sub"><span class="tagline" hidden>すきま時間に見るリスト</span><span class="week" data-testid="today-count"></span><span class="week" data-testid="week-count"></span></span></div><span class="head-icons"><button type="button" class="gear" data-testid="history-open" aria-label="振り返り">${icons.calendar()}</button><button type="button" class="gear" data-testid="settings-open" aria-label="設定">${icons.gear()}</button></span></header>
    <div class="banner-slot"></div>
    <main class="main"></main>
    <div class="entry"></div>`;

  const toast = createToast(document.body);
  /** 保存に失敗した回数（写真を付けたあと、失敗を「写真を付けました」で上書きしないため） */
  let saveErrors = 0;
  const store = createStore(window.localStorage, {
    onSaveError: () => {
      saveErrors++;
      toast.show('保存できませんでした。端末の空き容量を確認してください');
    },
  });

  // ほかのタブで保存されたら読み直す（あとから保存した方が、ほかのタブの変更を消さないように）
  window.addEventListener('storage', (e) => {
    if (e.storageArea === window.localStorage && e.key === STORAGE_KEY) store.reload();
  });

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- 段階8：写真（20章）。本体は IndexedDB（src/state/photoStore.ts）、記録には写真のIDだけ ----
  const photos = createPhotoStore();
  const newPhotoId = () =>
    typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

  /** 記録に写真を付ける。押した処理の中で呼ぶこと（選択画面はボタンを押した直後でないと開かない端末があるため） */
  const attachPhoto = (logId: string) =>
    pickPhoto(async (file) => {
      try {
        const { full, thumb } = await shrinkPhoto(file);
        // 初めての写真（保存してある写真が0枚）なら、案内を出し、消えにくくするよう要求する（P-9・20章の案F）
        const first = (await photos.ids()).length === 0;
        const id = newPhotoId();
        await photos.put({ id, full, thumb, createdAt: new Date().toISOString() });
        if (!store.getState().logs.some((l) => l.id === logId)) return; // 選んでいるあいだに記録が消えた（写真は次に開いたときに片づく）
        const errorsBefore = saveErrors;
        store.dispatch({ type: 'setLogPhoto', logId, photoId: id });
        if (saveErrors !== errorsBefore) return; // 「保存できませんでした」を出したまま（写真のIDが残らないため）
        if (first) void navigator.storage?.persist?.().catch(() => false);
        toast.show(
          first ? '写真を付けました。アプリで撮った写真はこのアプリの中だけに残ります。残したい写真はアルバムから選ぶのがおすすめです' : '写真を付けました',
        );
      } catch {
        toast.show('写真を保存できませんでした。別の写真で試すか、端末の空き容量を確認してください');
      }
    });

  /** 写真を読み込んでいるあいだに、もう一度押されても2枚開かないように */
  let openingPhoto = false;
  const openPhoto = async (log: Log) => {
    if (openingPhoto || document.querySelector('[data-testid="photo-viewer"]')) return;
    openingPhoto = true;
    const blob = log.photoId ? await photos.getFull(log.photoId).catch(() => undefined) : undefined;
    openingPhoto = false;
    const behind = document.querySelector<HTMLElement>('[data-testid="history"]');
    if (!behind || !blob) {
      toast.show('写真を読み込めませんでした');
      return;
    }
    openPhotoViewer(behind, blob, log.titleSnapshot, {
      // 写真アプリに保存（P-9。21章の決めごと E）。押した直後に共有メニューを開くため、本体は読み込み済みのものを使う
      onSave: async () => {
        const day = logicalDay(new Date(log.doneAt), store.getState().prefs.dayStartHour);
        const r = await saveImage(new File([blob], `yaruzo-list-${day}.jpg`, { type: 'image/jpeg' }));
        if (r === 'downloaded') toast.show('写真をダウンロードしました');
        else if (r === 'failed') toast.show('写真を保存できませんでした');
      },
      onRemove: () => {
        store.dispatch({ type: 'setLogPhoto', logId: log.id });
        toast.show('写真を外しました', () => store.undo());
      },
    });
  };

  /**
   * 動きを見せるあいだ保存を待っている完了（項目ID → 保存する関数。32章 レビュー）。
   * 待っているあいだに一覧が描き直されても同じ項目をもう一度完了しないように、また画面を離れたらすぐ保存するために持つ
   */
  const pendingComplete = new Map<string, () => void>();
  const flushPendingComplete = () => {
    for (const save of [...pendingComplete.values()]) save();
  };
  // アプリを切り替えたとき・閉じるとき：動きの終わりを待たずに保存する（OS に閉じられても記録を失わないように）
  window.addEventListener('pagehide', flushPendingComplete);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushPendingComplete();
  });

  const complete = (item: Item, kind: CompleteKind, animate: boolean) => {
    if (pendingComplete.has(item.id)) return; // 保存を待っている項目は、もう一度完了しない
    const run = () => {
      const before = store.getState().logs.length;
      store.dispatch({ type: 'complete', itemId: item.id, kind });
      const logs = store.getState().logs;
      // 完了で記録が増えたときだけ、その記録に📷を付けられる（項目が消えていて完了しなかったときに、別の記録へ付けないため）
      const logId = logs.length > before ? logs[logs.length - 1].id : undefined;
      toast.show(
        kind === 'once' ? `「${item.title}」完了。やりましたね！` : `「${item.title}」またやるに残しました。いい調子です`,
        () => store.undo(),
        logId ? { onClick: () => attachPhoto(logId) } : undefined,
      );
    };
    const rowOf = () => app.querySelector<HTMLElement>(`[data-testid="item-row"][data-id="${CSS.escape(item.id)}"]`);
    const row = rowOf();
    // 動きを減らす設定の端末では、今までどおりすぐ切り替える（32章）
    if (reduceMotion || !row) return run();
    /** 保存は1回だけ（動きの終わり・画面を離れたときの、先に来た方） */
    let saved = false;
    const save = () => {
      if (saved) return;
      saved = true;
      pendingComplete.delete(item.id);
      run();
    };
    pendingComplete.set(item.id, save);
    /** 保存したあと：またやるなら、新しい位置に移った行を一瞬にじませる */
    const after = () => {
      if (saved) return; // 画面を離れたときに保存済み
      save();
      if (kind === 'repeat') markArrived(rowOf());
    };
    /** 単発は行が縮み終わってから保存する（下の行がなめらかに上がってくるように）。またやるはすぐ */
    const finish = () => {
      if (saved) return;
      if (kind === 'once') void collapseRow(row).then(save);
      else after();
    };
    if (!animate) {
      // スワイプ：後ろの印から星が弾け（37章 案C）、行を指の向きのまま画面の外へ抜いてから（33章 案1）、
      // 単発は星が出始めるのを待って縮む・またやるは保存してにじむ
      void slideOut(row, kind === 'once' ? 1 : -1).then(() => {
        if (kind === 'once') window.setTimeout(finish, SPARKLE_LEAD_MS);
        else finish();
      });
      // 星は保存の予約のあとに出す（演出で何かあっても保存は進むように）。位置は行の後ろの印から取る
      celebrate(row, row.closest('.row-wrap')?.querySelector(kind === 'once' ? '.row-bg.once svg' : '.row-bg.repeat svg') ?? null);
      return;
    }
    // 完了シートから：チェックが付き、行が分野の色で満たされる様子を見せてから（要件 D-3。32章 案A）
    row.classList.add('completing');
    window.setTimeout(finish, 320);
    celebrate(row, row.querySelector('.check')); // チェックから星が弾ける（37章 案C。保存の予約のあとに出す）
  };

  const tagSuggest = (area: Parameters<typeof suggestTags>[1], query: string, chosen: string[]) =>
    suggestTags(store.getState().items, area, query, chosen, store.getState().prefs.recentTags);

  /** いつもの編集画面。behind は後ろの画面（振り返りから開くときは振り返り。43章） */
  const openDetail = (item: Item, behind: HTMLElement = app) =>
    openDetailView(item, behind, {
      suggestTags: tagSuggest,
      onSave: (patch) => {
        store.dispatch({ type: 'edit', itemId: item.id, patch });
        // 記録の名前もそろえたときだけ、取り消せるように知らせる（43章）
        const after = store.getState().items.find((i) => i.id === item.id);
        if (store.canUndo() && after) toast.show(`記録の名前も「${after.title}」にそろえました`, () => store.undo());
      },
      onDelete: () => {
        store.dispatch({ type: 'delete', itemId: item.id });
        toast.show(`「${item.title}」を削除しました`, () => store.undo());
      },
    });

  /** いつもの完了シートを開く（行を押したとき・おまかせの「これにする」） */
  const openComplete = (item: Item) => {
    if (pendingComplete.has(item.id)) return; // 完了の動きの途中（保存を待っている）項目は開かない
    toast.hide(); // シートの上にトーストが重ならないように
    openCompleteSheet(item, app, {
      onComplete: (kind) => complete(item, kind, true),
      onEdit: () => openDetail(item),
    });
  };

  const list = createListView(app.querySelector('.main') as HTMLElement, {
    setPrefs: (patch) => store.dispatch({ type: 'setPrefs', patch }),
    openSheet: openComplete,
    editItem: (item) => {
      toast.hide();
      openDetail(item);
    },
    toggleFavoriteTag: (tag) => toggleFavoriteTag(tag),
    omakase: (candidates) => {
      toast.hide();
      const now = new Date();
      const dayStartHour = store.getState().prefs.dayStartHour;
      openOmakaseSheet(app, candidates, now, dayStartHour, (item) => lastDoneText(item, now, dayStartHour), { choose: openComplete });
    },
    swipeComplete: (item, kind) => complete(item, kind, false),
  }, {
    // アプリ名の下の小さい文字（28章）
    today: app.querySelector('.head [data-testid="today-count"]') as HTMLElement,
    week: app.querySelector('.head [data-testid="week-count"]') as HTMLElement,
    tagline: app.querySelector('.head .tagline') as HTMLElement,
  });

  // ---- 段階4-1：テーマの1行（タブの上） ----
  const themeBar = createThemeBar(app.querySelector('.theme-slot') as HTMLElement, app, {
    setPrefs: (patch) => store.dispatch({ type: 'setPrefs', patch }),
    setThemes: (area, texts) => store.dispatch({ type: 'setThemes', area, texts }),
  });

  // ---- 段階4-2：やらないこと（やらないことのタブのときだけ、一覧の所に出す） ----
  const avoidView = createAvoidView(app.querySelector('.avoid-slot') as HTMLElement, app, {
    toggle: (a) => {
      store.dispatch({ type: 'toggleAvoidDay', avoidId: a.id }); // 保存は動きを待たない
      // 印を付けたときだけ、描き直した行に動きと星を付ける（外したとき・動きを減らす設定では付けない。41章 案B）
      const s = store.getState();
      const updated = s.avoids.find((x) => x.id === a.id);
      if (reduceMotion || !updated || !isAvoidedToday(updated, new Date(), s.prefs.dayStartHour)) return;
      const row = app.querySelector<HTMLElement>(`.avoid-slot [data-testid="avoid-row"][data-id="${CSS.escape(a.id)}"]`);
      if (!row) return;
      markAvoided(row);
      celebrate(row, row.querySelector('[data-testid="avoid-check"]'));
    },
    graduate: (a) => {
      store.dispatch({ type: 'graduateAvoid', avoidId: a.id });
      toast.show(`「${a.title}」を卒業しました。よく続けましたね`, () => store.undo());
    },
    restore: (a) => {
      store.dispatch({ type: 'restoreAvoid', avoidId: a.id });
      toast.show(`「${a.title}」を一覧に戻しました`, () => store.undo());
    },
    edit: (a, title) => store.dispatch({ type: 'editAvoid', avoidId: a.id, title }),
    setShare: (a, share) => store.dispatch({ type: 'setAvoidShare', avoidId: a.id, share }),
    remove: (a) => {
      store.dispatch({ type: 'deleteAvoid', avoidId: a.id });
      toast.show(`「${a.title}」を削除しました`, () => store.undo());
    },
    onOpenSheet: () => toast.hide(),
  });

  /** まとめて登録の画面を開く（入力欄の「まとめて登録」と、チュートリアルの「まとめて書く」から） */
  const openBulk = (area: Area, size: Size) => {
    toast.hide();
    const state = store.getState();
    openBulkForm(app, {
      items: state.items,
      tab: state.prefs.area === 'avoid' ? 'all' : state.prefs.area,
      area,
      size,
      onSubmit: (entries, a, s, skipped) => {
        store.dispatch({ type: 'addMany', entries, area: a, size: s });
        toast.show(`${entries.length}件登録しました` + (skipped > 0 ? `（${skipped}件は飛ばしました）` : ''), () => store.undo());
      },
    });
  };

  const entry = createEntryForm(app.querySelector('.entry') as HTMLElement, {
    add: (input) => store.dispatch({ type: 'add', ...input }),
    addAvoid: (title) => store.dispatch({ type: 'addAvoid', title }),
    setPrefs: (patch) => store.dispatch({ type: 'setPrefs', patch }),
    suggestTags: tagSuggest,
    openBulk,
    notify: (message) => toast.show(message),
  });

  // ---- 段階2：設定画面・ホーム画面追加の案内・インストール ----
  let installPrompt: InstallPromptEvent | null = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // ブラウザの案内を出さず、設定画面の「インストールする」から出す（要件 O-2）
    installPrompt = e as InstallPromptEvent;
  });
  window.addEventListener('appinstalled', () => {
    installPrompt = null;
  });

  /** afterClose：閉じたあとに続けること（初回は、まだならチュートリアル。要件 O-1） */
  const showInstallGuide = (afterClose?: () => void) => {
    toast.hide();
    openInstallGuide(app, () => {
      if (!store.getState().prefs.installGuideDone) store.dispatch({ type: 'setPrefs', patch: { installGuideDone: true } });
      afterClose?.();
    });
  };

  // ---- 段階6：チュートリアル（要件 O-3・O-4） ----
  const startTutorial = () => {
    toast.hide();
    openTutorial(app, {
      // 選んだ分野が最初に開くタブになる。「すべて」タブで登録するときの分野もそろえる
      chooseArea: (area) =>
        store.dispatch({ type: 'setPrefs', patch: area === 'all' ? { area } : { area, lastArea: area } }),
      addTheme: (area, text) => {
        const current = store.getState().themes.filter((t) => t.area === area).map((t) => t.text);
        // テーマは分野ごとに3つまで。埋まっているときは黙って捨てずに知らせる（設定から開き直したとき）
        if (current.length >= MAX_THEMES) {
          toast.show(`テーマは分野ごとに${MAX_THEMES}つまでです。テーマの1行の「編集」から書き換えられます`);
          return;
        }
        store.dispatch({ type: 'setThemes', area, texts: [...current, text] });
      },
      addFirst: (title, area) => {
        // 登録した項目が見えるようにする（設定から開き直したとき、「やらないこと」やほかの分野のタブ、「時間あり」の絞り込みのままだと見えないため）
        const p = store.getState().prefs;
        const view: Partial<typeof p> = {};
        if (p.area !== 'all' && p.area !== area) view.area = area;
        if (p.sizeFilter === 'long') view.sizeFilter = 'all';
        if (Object.keys(view).length > 0) store.dispatch({ type: 'setPrefs', patch: view });
        store.dispatch({ type: 'add', title, area, size: 'short', tags: [] });
        const state = store.getState();
        if (state.prefs.checkHintDone) return;
        // 登録した行の □ に「やったらここをタップ」を1回だけ出す（要件 O-4）
        const item = state.items[state.items.length - 1];
        const check = app.querySelector<HTMLElement>(`[data-testid="item-row"][data-id="${CSS.escape(item.id)}"] [data-testid="item-check"]`);
        if (check) showCheckHint(check, () => store.dispatch({ type: 'setPrefs', patch: { checkHintDone: true } }));
      },
      openBulk: (area) => openBulk(area, 'short'),
      finish: () => {
        if (!store.getState().prefs.tutorialDone) store.dispatch({ type: 'setPrefs', patch: { tutorialDone: true } });
      },
    });
  };

  // ---- タグの整理・お気に入りタグ（27章） ----
  /** お気に入りに付け外し。5つまで（27章の決めごと D） */
  function toggleFavoriteTag(tag: string): void {
    const favs = store.getState().prefs.favoriteTags;
    if (favs.includes(tag)) {
      store.dispatch({ type: 'setPrefs', patch: { favoriteTags: favs.filter((t) => t !== tag) } });
      return;
    }
    if (favs.length >= MAX_FAVORITE_TAGS) {
      toast.show(`お気に入りは${MAX_FAVORITE_TAGS}つまでです`);
      return;
    }
    store.dispatch({ type: 'setPrefs', patch: { favoriteTags: [...favs, tag] } });
  }
  let tagManagerView: TagManagerView | null = null;
  const showTagManager = () => {
    toast.hide();
    const behind = document.querySelector<HTMLElement>('[data-testid="settings"]') ?? app;
    tagManagerView = openTagManager(
      behind,
      {
        rename: (from, to) => {
          store.dispatch({ type: 'renameTag', from, to });
          toast.show(`#${from} を #${to} に変えました`, () => store.undo());
        },
        remove: (tag) => {
          store.dispatch({ type: 'deleteTag', tag });
          toast.show(`#${tag} を外しました`, () => store.undo());
        },
        toggleFavorite: toggleFavoriteTag,
      },
      () => {
        tagManagerView = null;
      },
    );
    tagManagerView.render(store.getState());
  };

  // ---- バックアップ（24章） ----
  let settingsView: SettingsView | null = null;
  /** シートの後ろ（設定画面が開いていればそれ） */
  const backupBehind = () => document.querySelector<HTMLElement>('[data-testid="settings"]') ?? app;
  const pad2 = (n: number) => String(n).padStart(2, '0');
  /** ファイル名の日付（端末の暦の今日） */
  const ymd = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  /** 「2026年12月1日 10:30」 */
  const dateTimeLabel = (iso: string) => {
    const d = new Date(iso);
    return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${d.getHours()}:${pad2(d.getMinutes())}`;
  };

  /** 書き出し。ファイルを作ってから「保存する」のシートを出す（2段。iPhone は押した直後でないと共有メニューが開かないため） */
  const exportBackup = async (includePhotos: boolean) => {
    let file: File;
    try {
      let list: Awaited<ReturnType<typeof photos.all>> = [];
      if (includePhotos) {
        try {
          list = await photos.all();
        } catch {
          // 写真なしで黙って書き出さない（機種変更で使ったときに写真が無いと気づくのが遅れるため。レビューの指摘）
          toast.show('写真を読み出せなかったため、バックアップを作れませんでした。「写真も含める」を外すと、写真なしで書き出せます');
          return;
        }
      }
      const photoData = await Promise.all(
        list.map(async (p) => ({ id: p.id, createdAt: p.createdAt, type: p.full.type || 'image/jpeg', full: await blobToBase64(p.full), thumb: await blobToBase64(p.thumb) })),
      );
      const now = new Date();
      file = new File([makeBackup(store.getState(), photoData, now)], `yaruzo-list-backup-${ymd(now)}.json`, { type: 'application/json' });
    } catch {
      toast.show('バックアップを作れませんでした');
      return;
    }
    openBackupReady(backupBehind(), async () => {
      const r = await saveFile(file);
      if (r === 'canceled') return false;
      if (r === 'failed') {
        toast.show('バックアップを保存できませんでした');
        return false;
      }
      const at = new Date().toISOString();
      store.dispatch({ type: 'setPrefs', patch: { lastBackupAt: at } });
      settingsView?.setLastBackup(at);
      toast.show(r === 'shared' ? 'バックアップを書き出しました' : 'バックアップをダウンロードしました');
      return true;
    });
  };

  /** 戻す。ファイルを選び、確かめて、確認シートを出す（置き換えは元に戻せないため。24章の決めごと C） */
  const importBackup = () =>
    pickFile('application/json,.json', 'backup-input', async (file) => {
      const unreadable = () => toast.show('このファイルは読み込めませんでした');
      let text: string;
      try {
        text = await file.text();
      } catch {
        return unreadable();
      }
      const read = readBackup(text);
      if (!read.ok) {
        if (read.reason === 'newer') toast.show('アプリを最新にしてから読み込んでください');
        else unreadable();
        return;
      }
      const next = parseStateValue(read.data);
      if (!next) return unreadable();
      const cur = store.getState();
      const nowPhotos = (await photos.ids().catch(() => [])).length;
      openBackupConfirm(
        backupBehind(),
        {
          exportedLabel: dateTimeLabel(read.exportedAt),
          file: { items: next.items.length, logs: next.logs.length, photos: read.photos.length },
          now: { items: cur.items.length, logs: cur.logs.length, photos: nowPhotos },
          unsavedBroken: store.unsavedBrokenData(),
        },
        {
          exportFirst: () => void exportBackup(settingsView?.includePhotos() ?? true),
          restore: async () => {
            const keepPhotos = !store.photoCleanupAllowed(); // 読めなかったデータの控えがあれば、その写真を守る
            let photoInputs: { id: string; createdAt: string; full: Blob; thumb: Blob }[];
            try {
              photoInputs = read.photos.map((p) => ({ id: p.id, createdAt: p.createdAt, full: base64ToBlob(p.full, p.type), thumb: base64ToBlob(p.thumb, p.type) }));
            } catch {
              toast.show('このファイルの写真を読み込めなかったため、戻せませんでした。今のデータのままです');
              return;
            }
            // 先に保存データを置き換える（保存できなければ何も変えない）。最後に書き出した日は、ファイルを書き出した日時にする
            const prev = store.getState();
            if (!store.replaceAll({ ...next, prefs: { ...next.prefs, lastBackupAt: read.exportedAt } })) {
              toast.show('保存できなかったため、戻せませんでした。今のデータのままです');
              return;
            }
            // ファイルに写真があれば写真を置き換える。失敗したら保存データも元に戻す（写真は1つの取引なので元のまま）。
            // 写真が無ければ今の写真はそのまま（24章の決めごと F）
            if (photoInputs.length > 0) {
              try {
                await photos.replaceAll(photoInputs, { keepExisting: keepPhotos });
              } catch {
                store.replaceAll(prev);
                toast.show('写真を保存できなかったため、戻せませんでした。今のデータのままです');
                return;
              }
            }
            settingsView?.close();
            settingsView = null;
            toast.show('バックアップから戻しました');
          },
        },
      );
    });

  app.querySelector('[data-testid="settings-open"]')!.addEventListener('click', () => {
    toast.hide();
    const prompt = installPrompt;
    settingsView = openSettings(store.getState(), app, {
      setPalette: (palette) => store.dispatch({ type: 'setPrefs', patch: { palette } }),
      setDayStart: (dayStartHour) => store.dispatch({ type: 'setPrefs', patch: { dayStartHour } }),
      setWeekStart: (weekStart) => store.dispatch({ type: 'setPrefs', patch: { weekStart } }),
      // 順の崩れた区切りは保存しない（画面では選べないが念のため。40-2章）
      setDaypartStarts: (daypartStarts) => {
        if (daypartStarts === undefined || isValidDaypartStarts(daypartStarts)) store.dispatch({ type: 'setPrefs', patch: { daypartStarts } });
      },
      setOrigin: (origin) => store.dispatch({ type: 'setPrefs', patch: { origin } }),
      openInstallGuide: () => showInstallGuide(),
      openTutorial: startTutorial,
      install: prompt
        ? () => {
            // 同じ案内は1回しか出せないので、使ったら捨てる（設定画面も閉じる）
            installPrompt = null;
            prompt.prompt().catch(() => toast.show('インストールの案内を出せませんでした。ブラウザのメニューから追加してください'));
          }
        : undefined,
      deleteAll: () => {
        store.resetAll();
        // 写真の DB（yaruzo-list）も消す。ほかのアプリの DB には触らない
        photos.deleteAll().then(
          () => toast.show('このアプリのデータを削除しました'),
          () => toast.show('データを削除しました。写真はほかのタブ・アプリを閉じると消えます'),
        );
      },
      loadPhotoUsage: () => photos.usage(),
      exportBackup: (includePhotos) => void exportBackup(includePhotos),
      openTagManager: showTagManager,
      importBackup,
    });
  });

  // ---- 段階3：振り返り ----
  let historyView: HistoryView | null = null;
  app.querySelector('[data-testid="history-open"]')!.addEventListener('click', () => {
    toast.hide();
    const view = openHistory(app, {
      deleteLog: (log) => {
        const wasDone = store.getState().items.find((i) => i.id === log.itemId)?.active === false;
        store.dispatch({ type: 'deleteLog', logId: log.id });
        const item = store.getState().items.find((i) => i.id === log.itemId);
        // 単発の完了の記録を消して項目がリストに戻ったときは、そう伝える
        const message = wasDone && item?.active ? `記録を消し、「${item.title}」をリストに戻しました` : '記録を消しました';
        toast.show(message, () => store.undo());
      },
      deleteLogAndItem: (log, item) => {
        store.dispatch({ type: 'deleteLogAndItem', logId: log.id });
        toast.show(`「${item.title}」の記録と項目を消しました`, () => store.undo());
      },
      restore: (item) => {
        store.dispatch({ type: 'restore', itemId: item.id });
        toast.show(`「${item.title}」をリストに戻しました`, () => store.undo());
      },
      editItem: (item) => openDetail(item, document.querySelector<HTMLElement>('[data-testid="history"]') ?? app),
      onOpenSheet: () => toast.hide(),
      attachPhoto: (log) => attachPhoto(log.id),
      openPhoto: (log) => void openPhoto(log),
      loadThumb: (photoId) => photos.getThumb(photoId),
      // 今日やったことのシェア（段階7。19章）
      share: () => {
        const s = store.getState();
        const now = new Date();
        const rows = shareRows(s, now);
        const behind = document.querySelector<HTMLElement>('[data-testid="history"]');
        if (rows.length === 0 || !behind) return;
        toast.hide();
        openShareSheet(behind, rows, logicalDay(now, s.prefs.dayStartHour), {
          loadThumb: (id) => photos.getThumb(id),
          loadFull: (id) => photos.getFull(id),
          // 画像カードの数字：今日の記録の分（行ごと。カードには✓の行の分だけを足す）と、振り返りと同じ連続日数
          cardStats: {
            minutesByKey: todayMinutesByRow(s, now),
            streak: visitStats(s.visit.days, logicalDay(now, s.prefs.dayStartHour)).streak,
            stamp: todayStamp(s.visit.days, logicalDay(now, s.prefs.dayStartHour)),
          },
          initialMode: s.prefs.shareMode,
          onDone: (result, finalRows, mode) => {
            // 仕事の項目に✓を付けたか（S-2）と、シェアの形（22章）を覚えておく。共有・コピー・ダウンロードできたときだけ
            const prefs = store.getState().prefs;
            const patch: Partial<typeof prefs> = {};
            const workOn = nextShareWorkOn(finalRows, prefs.shareWorkOn);
            if (workOn !== prefs.shareWorkOn) patch.shareWorkOn = workOn;
            if (mode !== prefs.shareMode) patch.shareMode = mode;
            if (Object.keys(patch).length > 0) store.dispatch({ type: 'setPrefs', patch });
            const NO_PHOTOS = '。写真は一緒に送れないため入っていません';
            const messages: Record<typeof result, string> = {
              shared: 'シェアしました',
              copied: 'コピーしました。貼り付けて送れます',
              'copied-text-only': '写真は送れないため、文章だけをコピーしました',
              'copied-share-failed': '共有メニューを開けなかったため、文章だけをコピーしました',
              downloaded: '画像をダウンロードしました',
              'downloaded-no-photos': `画像をダウンロードしました${NO_PHOTOS}`,
              'downloaded-copied': '画像をダウンロードし、文章をコピーしました',
              'downloaded-copied-no-photos': `画像をダウンロードし、文章をコピーしました${NO_PHOTOS}`,
              'downloaded-not-copied': '画像をダウンロードしました。文章はコピーできませんでした',
              'downloaded-not-copied-no-photos': `画像をダウンロードしました。文章はコピーできませんでした${NO_PHOTOS}`,
            };
            toast.show(messages[result]);
          },
        });
      },
      onClose: () => {
        historyView = null;
      },
    });
    historyView = view;
    view.render(store.getState(), new Date());
  });

  // iPhone でキーボードが出たときに、入力欄をキーボードの上へ動かし、一覧の位置がずれないようにする（2026-11-30 の不具合。案1）
  const dockForKeyboard = app.querySelector<HTMLElement>('.dock');
  if (dockForKeyboard) {
    installKeyboardFix(dockForKeyboard, {
      // キーボードが出ているあいだは、一覧の先頭より上には戻さない（ヘッダー・テーマ・タブ・フィルタを画面の外へ出す。2026-11-30 の案1）
      minScroll: () => {
        const list = app.querySelector<HTMLElement>('.avoid-slot:not([hidden])') ?? app.querySelector<HTMLElement>('.list');
        return list ? list.getBoundingClientRect().top + window.scrollY : 0;
      },
      // 一覧が短くても、キーボードが出ているあいだは一覧の先頭までスクロールできる長さにする（2026-12-02 の不具合）
      setMinHeight: (px) => {
        document.body.style.minHeight = px === null ? '' : `${px}px`;
      },
    });
  }

  // 下から出るシート（タグ・やらないこと・テーマなど）の欄も、キーボードの上へ動かす（2026-12-02 の不具合）
  installSheetKeyboardFix();

  // トーストを入力欄のすぐ上に出すため、入力欄の高さ（分野の行や「＋詳細」で変わる）を CSS に渡す
  const dockEl = app.querySelector<HTMLElement>('.dock');
  if (dockEl && 'ResizeObserver' in window) {
    new ResizeObserver(() => document.body.style.setProperty('--dock-h', `${dockEl.offsetHeight}px`)).observe(dockEl);
  }

  // 配色は html の data-palette で切り替える（色の値は styles.css）。ブラウザのツールバーの色も合わせる
  const themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  const applyPalette = (id: string) => {
    if (document.documentElement.dataset.palette !== id) document.documentElement.dataset.palette = id;
    const p = PALETTES.find((x) => x.id === id);
    if (themeMeta && p) themeMeta.content = p.themeColor;
  };

  const render = () => {
    const state = store.getState();
    applyPalette(state.prefs.palette);
    // 戻す先が無くなった（タブの切り替えなど）ら、効かない「元に戻す」を残さない
    if (!store.canUndo()) toast.hideUndo();
    // トーストを入力欄の上に出すため、入力欄が開いているかを body に示す
    document.body.classList.toggle('dock-open', state.prefs.dockOpen);
    const now = new Date();
    list.render(state, now);
    themeBar.render(state);
    avoidView.render(state, now);
    entry.render(state);
    // 振り返りを開いているあいだも、記録の削除・元に戻すなどで描き直す
    historyView?.render(state, now);
    tagManagerView?.render(state);
  };
  store.subscribe(render);
  render();
  // 起動時の片づけ：どの記録にも付いていない写真を消す（記録を消した・写真を外した・付け直したあと。20章の案A）
  // 保存データが読めなかったとき・その退避キーが残っているあいだは片づけない（退避した記録の写真を消さないため）
  if (store.photoCleanupAllowed())
    photos
      .ids()
      .then((ids) => photos.remove(unusedPhotoIds(ids, store.photoIdsInUse())))
      .catch(() => {
      // 写真の DB を開けない環境（一部のプライベートブラウズなど）では何もしない
    });

  // ---- 段階5：ログボ。その日初めて開いたら「開いた日」を記録し、あいさつの帯を出す（要件 V-1・V-5） ----
  const banner = createBanner(app.querySelector('.banner-slot') as HTMLElement);
  /** silent：あいさつの帯は出さずに、開いた日だけ記録する（チュートリアルを出す日。「はじめまして」が重なるため） */
  const greet = (silent = false) => {
    const state = store.getState();
    const today = logicalDay(new Date(), state.prefs.dayStartHour);
    const scene = visitScene(state.visit.days, today);
    if (!scene) return; // 今日はもう記録済み
    const before = visitStats(state.visit.days, today).total;
    store.dispatch({ type: 'recordVisit' });
    if (silent) return;
    const stats = visitStats(store.getState().visit.days, today);
    // 通算の開いた日数が節目に届いたら、新しいスタンプを帯で知らせる（31章）
    const stamp = stampArrived(before, stats.total);
    banner.show({ ...greeting(scene, stats.streak), stamp: stamp ? { name: stamp.name, color: stamp.color, svg: stampSvg(stamp.id, 18) } : undefined });
  };
  // 起動したときに最初に出すもの（共有から開いた → なし／iPhone の Safari で初回 → 案内のあとチュートリアル／初回 → チュートリアル）
  const shared = parseShareParams(location.search);
  const needInstallGuide =
    !store.getState().prefs.installGuideDone &&
    shouldShowInstallGuide({
      userAgent: navigator.userAgent,
      maxTouchPoints: navigator.maxTouchPoints,
      standalone: (navigator as Navigator & { standalone?: boolean }).standalone,
    });
  const start = firstScreen({ shared: shared !== null, installGuide: needInstallGuide, tutorialDone: store.getState().prefs.tutorialDone });
  // チュートリアルを出す日は、あいさつの帯を出さない（開いた日は記録する。2026-12-01 の案1）
  greet(!shared && !store.getState().prefs.tutorialDone);

  // ホーム画面から開き直したとき・PC でタブに戻ったとき（日付が変わっていることがある）に、その日を数えて描き直す。
  // 「今日は休み」は翌日の1日の始まりで自動で戻り、「最終 ◯日前」も進む（要件 W-2・V-1）
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    // チュートリアルを開いたまま日付をまたいで戻ったときは、帯を出さない（チュートリアルの裏に出てしまうため）
    greet(document.querySelector('[data-testid="tutorial"]') !== null);
    render();
  });

  // 共有で開かれたとき（Android の共有先。?title=&text=&url=）は、入力欄に入れてアドレスから引数を消す。チュートリアルは次に開いたとき（O-5）
  if (location.search) history.replaceState(null, '', location.pathname + location.hash);
  if (shared) {
    // 共有で届いたものは、やりたいこととして入れる（やらないことのタブなら「すべて」に切り替える）
    if (store.getState().prefs.area === 'avoid') store.dispatch({ type: 'setPrefs', patch: { area: 'all' } });
    entry.prefill(shared.title, shared.url);
  } else if (start === 'guide') {
    // iPhone の Safari で初めて開いたときは、ホーム画面追加の案内を先に出し、閉じたらチュートリアル（要件 O-1）
    showInstallGuide(() => {
      if (!store.getState().prefs.tutorialDone) startTutorial();
    });
  } else if (start === 'tutorial') {
    startTutorial();
  }
}

// Service Worker（オフラインで動くため。要件 N-4）。開発サーバーでは登録しない。範囲はこのアプリのパスだけ
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch(() => {
      // 登録できなくても（LAN の http など）アプリはそのまま使える
    });
  });
}
