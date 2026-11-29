// エントリ。状態（store）を作り、画面の各部品をつなぐ。
import './styles.css';
import { STORAGE_KEY, createStore } from './state/store';
import type { CompleteKind, Item } from './domain/types';
import { createListView } from './ui/listView';
import { createEntryForm } from './ui/entryForm';
import { openCompleteSheet } from './ui/completeSheet';
import { openDetailView } from './ui/detailView';
import { openBulkForm } from './ui/bulkForm';
import { createToast } from './ui/toast';
import { suggestTags } from './domain/tags';

const app = document.querySelector<HTMLDivElement>('#app');
if (app) {
  app.className = 'app';
  app.innerHTML = `
    <header class="head"><h1 class="name">やるぞリスト<span class="sub">やりたいことリスト</span></h1></header>
    <main class="main"></main>
    <div class="entry"></div>`;

  const toast = createToast(document.body);
  const store = createStore(window.localStorage, {
    onSaveError: () => toast.show('保存できませんでした。端末の空き容量を確認してください'),
  });

  // ほかのタブで保存されたら読み直す（あとから保存した方が、ほかのタブの変更を消さないように）
  window.addEventListener('storage', (e) => {
    if (e.storageArea === window.localStorage && e.key === STORAGE_KEY) store.reload();
  });

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const complete = (item: Item, kind: CompleteKind, animate: boolean) => {
    const run = () => {
      store.dispatch({ type: 'complete', itemId: item.id, kind });
      toast.show(kind === 'once' ? `「${item.title}」完了。やりましたね！` : `「${item.title}」またやるに残しました。いい調子です`, () => store.undo());
    };
    // 完了シートから完了したときは、チェックが付く様子を少し見せてから反映する（要件 D-3）
    const row = app.querySelector<HTMLElement>(`[data-testid="item-row"][data-id="${CSS.escape(item.id)}"]`);
    if (!animate || reduceMotion || !row) return run();
    row.classList.add('completing');
    window.setTimeout(run, 220);
  };

  const tagSuggest = (area: Parameters<typeof suggestTags>[1], query: string, chosen: string[]) =>
    suggestTags(store.getState().items, area, query, chosen);

  const openDetail = (item: Item) =>
    openDetailView(item, app, {
      suggestTags: tagSuggest,
      onSave: (patch) => store.dispatch({ type: 'edit', itemId: item.id, patch }),
      onDelete: () => {
        store.dispatch({ type: 'delete', itemId: item.id });
        toast.show(`「${item.title}」を削除しました`, () => store.undo());
      },
    });

  const list = createListView(app.querySelector('.main') as HTMLElement, {
    setPrefs: (patch) => store.dispatch({ type: 'setPrefs', patch }),
    openSheet: (item) => {
      toast.hide(); // シートの上にトーストが重ならないように
      openCompleteSheet(item, app, {
        onComplete: (kind) => complete(item, kind, true),
        onEdit: () => openDetail(item),
      });
    },
    swipeComplete: (item, kind) => complete(item, kind, false),
  });

  const entry = createEntryForm(app.querySelector('.entry') as HTMLElement, {
    add: (input) => store.dispatch({ type: 'add', ...input }),
    setPrefs: (patch) => store.dispatch({ type: 'setPrefs', patch }),
    suggestTags: tagSuggest,
    openBulk: (area, size) => {
      toast.hide();
      const state = store.getState();
      openBulkForm(app, {
        items: state.items,
        tab: state.prefs.area,
        area,
        size,
        onSubmit: (entries, a, s, skipped) => {
          store.dispatch({ type: 'addMany', entries, area: a, size: s });
          toast.show(`${entries.length}件登録しました` + (skipped > 0 ? `（${skipped}件は飛ばしました）` : ''), () => store.undo());
        },
      });
    },
  });

  // トーストを入力欄のすぐ上に出すため、入力欄の高さ（分野の行や「＋詳細」で変わる）を CSS に渡す
  const dockEl = app.querySelector<HTMLElement>('.dock');
  if (dockEl && 'ResizeObserver' in window) {
    new ResizeObserver(() => document.body.style.setProperty('--dock-h', `${dockEl.offsetHeight}px`)).observe(dockEl);
  }

  const render = () => {
    const state = store.getState();
    // 戻す先が無くなった（タブの切り替えなど）ら、効かない「元に戻す」を残さない
    if (!store.canUndo()) toast.hideUndo();
    // トーストを入力欄の上に出すため、入力欄が開いているかを body に示す
    document.body.classList.toggle('dock-open', state.prefs.dockOpen);
    list.render(state, new Date());
    entry.render(state);
  };
  store.subscribe(render);
  render();
}
