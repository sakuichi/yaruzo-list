import { describe, it, expect } from 'vitest';
import { STORAGE_KEY, createStore } from '../src/state/store';
import { FakeStorage } from './helpers/fakeStorage';
import type { AppState } from '../src/domain/types';

// バックアップ レビューの指摘（2026-12-02）。
// ① replaceAll は保存できなかったら状態を変えずに false を返す（写真だけが新しい半端な状態にしないため）
// ② 読めなかった保存データを退避できなかったとき（保存を止めているとき）を知らせる（戻すとそのデータも上書きされるため）

const NOW = new Date(2026, 11, 2, 10, 0, 0);
const makeStore = (storage: Storage) => createStore(storage, { now: () => NOW, newId: () => 'id' });
const ITEM = { id: 'a', title: '本を読む', tags: [], area: 'private', size: 'short', active: true, createdAt: '2026-11-01T01:00:00.000Z', when: 'any' };
const DATA = JSON.stringify({ version: 1, items: [ITEM], logs: [], prefs: { tutorialDone: true } });

/** このアプリの保存データ（と退避キー）への書き込みだけ失敗する Storage */
class FullStorage extends FakeStorage {
  failData = false;
  failBroken = false;
  setItem(key: string, value: string): void {
    if ((this.failData && key === STORAGE_KEY) || (this.failBroken && key.startsWith('yaruzo-list:data-broken-'))) {
      throw new DOMException('full', 'QuotaExceededError');
    }
    super.setItem(key, value);
  }
}

describe('① replaceAll は保存できたかを返す', () => {
  it('保存できたら true で、状態が置き換わる', () => {
    const storage = new FullStorage({ [STORAGE_KEY]: DATA });
    const store = makeStore(storage);
    const next: AppState = { ...store.getState(), items: [] };
    expect(store.replaceAll(next)).toBe(true);
    expect(store.getState().items).toEqual([]);
  });

  it('保存できなければ false で、状態も保存データも変わらない（通知もしない）', () => {
    const storage = new FullStorage({ [STORAGE_KEY]: DATA });
    const store = makeStore(storage);
    const before = store.getState();
    let notified = 0;
    store.subscribe(() => notified++);
    storage.failData = true;
    expect(store.replaceAll({ ...before, items: [] })).toBe(false);
    expect(store.getState()).toBe(before);
    expect(storage.getItem(STORAGE_KEY)).toBe(DATA);
    expect(notified).toBe(0);
  });
});

describe('② unsavedBrokenData：読めなかったデータを退避できず、保存を止めているか', () => {
  it('ふつうは false', () => {
    expect(makeStore(new FullStorage({ [STORAGE_KEY]: DATA })).unsavedBrokenData()).toBe(false);
    expect(makeStore(new FullStorage()).unsavedBrokenData()).toBe(false);
  });

  it('読めなかったデータを退避できたときは false（退避キーに残っている）', () => {
    expect(makeStore(new FullStorage({ [STORAGE_KEY]: '{broken' })).unsavedBrokenData()).toBe(false);
  });

  it('読めなかったデータを退避できなかったときは true。replaceAll で上書きしたら false', () => {
    const storage = new FullStorage({ [STORAGE_KEY]: '{broken' });
    storage.failBroken = true;
    const store = makeStore(storage);
    expect(store.unsavedBrokenData()).toBe(true);
    expect(store.replaceAll({ ...store.getState(), items: [] })).toBe(true);
    expect(store.unsavedBrokenData()).toBe(false);
  });
});
