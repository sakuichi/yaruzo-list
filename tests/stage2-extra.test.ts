import { describe, it, expect, vi } from 'vitest';
import { STORAGE_KEY, createStore } from '../src/state/store';
import { parseShareParams } from '../src/domain/shareParams';
import { FakeStorage } from './helpers/fakeStorage';

// 段階2 の追加テスト（test-writer の提案のうち、ユーザーが承認したもの）。

const NOW = new Date(2026, 10, 30, 12, 0, 0);

/** 決めたキーへの書き込みだけ失敗する storage（容量不足などの再現） */
class FailingStorage extends FakeStorage {
  failOn: (key: string) => boolean = () => false;
  setItem(key: string, value: string): void {
    if (this.failOn(key)) throw new DOMException('quota', 'QuotaExceededError');
    super.setItem(key, value);
  }
}

describe('全削除のあとも保存できる', () => {
  it('壊れたデータを退避できず保存を止めていても、全削除のあとは登録が保存される', () => {
    const storage = new FailingStorage({ [STORAGE_KEY]: '{broken' });
    storage.failOn = (key) => key !== STORAGE_KEY; // 退避キーへの書き込みだけ失敗させる
    const onSaveError = vi.fn();
    let n = 0;
    const store = createStore(storage, { now: () => NOW, newId: () => `id-${++n}`, onSaveError });

    // 前提：保存が止まっていて、壊れたデータは上書きされない
    store.dispatch({ type: 'add', title: '前', area: 'private', size: 'short' });
    expect(onSaveError).toHaveBeenCalledTimes(1);
    expect(storage.getItem(STORAGE_KEY)).toBe('{broken');

    store.resetAll();
    store.dispatch({ type: 'add', title: '散歩', area: 'private', size: 'short' });

    expect(onSaveError).toHaveBeenCalledTimes(1);
    const saved = JSON.parse(storage.getItem(STORAGE_KEY)!);
    expect(saved.items.map((i: { title: string }) => i.title)).toEqual(['散歩']);
  });

  it('ふつうに使っていたときも、全削除のあとの登録が保存され、読み直すとその1件だけがある', () => {
    const storage = new FakeStorage();
    let n = 0;
    const store = createStore(storage, { now: () => NOW, newId: () => `id-${++n}` });
    store.dispatch({ type: 'add', title: '前', area: 'work', size: 'long' });

    store.resetAll();
    store.dispatch({ type: 'add', title: '後', area: 'private', size: 'short' });

    const again = createStore(storage, { now: () => NOW });
    expect(again.getState().items.map((i) => i.title)).toEqual(['後']);
  });
});

describe('共有の text に javascript: が入っていても URL にしない', () => {
  it('text が javascript: だけなら、ただの文字としてタイトルにし、URL は付けない', () => {
    const r = parseShareParams('?text=javascript:alert(1)');
    expect(r).not.toBeNull();
    expect(r!.title).toBe('javascript:alert(1)');
    expect(r!.url).toBeUndefined();
  });

  it('title があり text が javascript: なら、URL は付けない', () => {
    const r = parseShareParams('?title=' + encodeURIComponent('メモ') + '&text=javascript:alert(1)');
    expect(r).not.toBeNull();
    expect(r!.url).toBeUndefined();
  });

  it('text に javascript: と https の URL の両方があれば、https の URL だけを使う', () => {
    const r = parseShareParams('?text=' + encodeURIComponent('javascript:alert(1) https://example.com/a'));
    expect(r!.url).toBe('https://example.com/a');
  });
});
