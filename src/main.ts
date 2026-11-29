// エントリ。状態（store）を作り、画面の各部品をつなぐ。
import './styles.css';
import { STORAGE_KEY, createStore } from './state/store';
import type { CompleteKind, Item } from './domain/types';
import { createListView } from './ui/listView';
import { createEntryForm } from './ui/entryForm';
import { openCompleteSheet } from './ui/completeSheet';
import { createToast } from './ui/toast';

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

  const list = createListView(app.querySelector('.main') as HTMLElement, {
    setPrefs: (patch) => store.dispatch({ type: 'setPrefs', patch }),
    openSheet: (item) => {
      toast.hide(); // シートの上にトーストが重ならないように
      openCompleteSheet(item, app, {
        onComplete: (kind) => complete(item, kind, true),
        onDelete: () => {
          store.dispatch({ type: 'delete', itemId: item.id });
          toast.show(`「${item.title}」を削除しました`, () => store.undo());
        },
      });
    },
    swipeComplete: (item, kind) => complete(item, kind, false),
  });

  const entry = createEntryForm(app.querySelector('.entry') as HTMLElement, {
    add: (title, area, size) => store.dispatch({ type: 'add', title, area, size }),
    setPrefs: (patch) => store.dispatch({ type: 'setPrefs', patch }),
  });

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
