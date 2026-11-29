// レビュー指摘（データを失わないため）の再現テスト。段階1-1。
import { describe, it, expect, vi } from 'vitest';
import { STORAGE_KEY, initialState, loadState, createStore } from '../src/state/store';
import { FakeStorage } from './helpers/fakeStorage';

const NOW = new Date(2026, 10, 28, 12, 0, 0);

function makeStore(storage: Storage, onSaveError?: (e: unknown) => void) {
  let n = 0;
  return createStore(storage, { now: () => NOW, newId: () => `id-${++n}`, onSaveError });
}

class FullStorage extends FakeStorage {
  failOn: (key: string) => boolean = () => true;
  setItem(key: string, value: string): void {
    if (this.failOn(key)) throw new DOMException('quota', 'QuotaExceededError');
    super.setItem(key, value);
  }
}

describe('保存に失敗したとき（指摘2）', () => {
  it('保存できないと onSaveError が呼ばれ、例外で止まらない', () => {
    const storage = new FullStorage();
    const onSaveError = vi.fn();
    const store = makeStore(storage, onSaveError);

    expect(() => store.dispatch({ type: 'add', title: '散歩', area: 'private', size: 'short' })).not.toThrow();
    expect(onSaveError).toHaveBeenCalledTimes(1);
  });

  it('壊れたデータの退避に失敗しても起動でき、元のデータを上書きしない', () => {
    const broken = '{broken';
    const storage = new FullStorage({ [STORAGE_KEY]: broken });
    storage.failOn = (key) => key !== STORAGE_KEY; // 退避キーへの書き込みだけ失敗させる
    const onSaveError = vi.fn();

    const store = makeStore(storage, onSaveError);
    expect(store.getState()).toEqual(initialState());

    store.dispatch({ type: 'add', title: '散歩', area: 'private', size: 'short' });
    expect(storage.getItem(STORAGE_KEY)).toBe(broken);
    expect(onSaveError).toHaveBeenCalled();
  });
});

describe('ほかのタブで保存されたとき（指摘3）', () => {
  it('reload() で保存内容を読み直し、元に戻す先は捨てる', () => {
    const storage = new FakeStorage();
    const tabA = makeStore(storage);
    const tabB = makeStore(storage);
    tabB.dispatch({ type: 'add', title: 'B の項目', area: 'work', size: 'short' });
    const id = tabB.getState().items[0].id;
    tabB.dispatch({ type: 'complete', itemId: id, kind: 'repeat' });
    expect(tabB.canUndo()).toBe(true);

    tabA.reload(); // 実際は storage イベントで、B の保存を受けて読み直す
    tabA.dispatch({ type: 'add', title: 'A の項目', area: 'private', size: 'long' });
    tabB.reload();

    expect(tabB.getState().items.map((i) => i.title)).toEqual(['B の項目', 'A の項目']);
    expect(tabB.canUndo()).toBe(false);
  });

  it('reload() のあとに操作しても、ほかのタブの変更を消さない', () => {
    const storage = new FakeStorage();
    const tabA = makeStore(storage);
    const tabB = makeStore(storage);
    tabA.dispatch({ type: 'add', title: 'A の項目', area: 'private', size: 'long' });
    tabB.reload();
    tabB.dispatch({ type: 'add', title: 'B の項目', area: 'work', size: 'short' });

    expect(loadState(storage, NOW).items.map((i) => i.title)).toEqual(['A の項目', 'B の項目']);
  });
});

describe('保存データの中身のチェック（指摘6・7・8）', () => {
  it('項目の中身が想定と違う（title が文字列でない）データは壊れたデータとして退避する', () => {
    const bad = JSON.stringify({ ...initialState(), items: [{ id: 'x', title: 123 }] });
    const storage = new FakeStorage({ [STORAGE_KEY]: bad });

    expect(loadState(storage, NOW)).toEqual(initialState());
    const backups = storage.keys().filter((k) => k.startsWith('yaruzo-list:data-broken-'));
    expect(backups).toHaveLength(1);
    expect(storage.getItem(backups[0])).toBe(bad);
  });

  it('prefs に想定外の値があれば、その値だけ既定値に戻す（ほかのデータは残す）', () => {
    const s = initialState();
    const raw = JSON.stringify({ ...s, prefs: { ...s.prefs, sizeFilter: '<b>x</b>', sort: 'created' } });
    const storage = new FakeStorage({ [STORAGE_KEY]: raw });

    const loaded = loadState(storage, NOW);
    expect(loaded.prefs.sizeFilter).toBe('all');
    expect(loaded.prefs.sort).toBe('created');
  });

  it('同じ中身の壊れたデータは、何度起動しても退避キーを1つしか作らない', () => {
    const storage = new FakeStorage({ [STORAGE_KEY]: '{broken' });
    loadState(storage, new Date(2026, 10, 28, 12, 0, 0));
    loadState(storage, new Date(2026, 10, 28, 12, 5, 0));
    loadState(storage, new Date(2026, 10, 29, 9, 0, 0));

    expect(storage.keys().filter((k) => k.startsWith('yaruzo-list:data-broken-'))).toHaveLength(1);
  });
});
