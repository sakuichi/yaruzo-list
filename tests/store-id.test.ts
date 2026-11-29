// 不具合の再現テスト：安全でない接続（スマホから LAN の http で開いたとき）では crypto.randomUUID が無く、
// 既定のID生成でエラーになって登録できなかった。
import { describe, it, expect, afterEach } from 'vitest';
import { createStore } from '../src/state/store';
import { FakeStorage } from './helpers/fakeStorage';

describe('crypto.randomUUID が使えない環境', () => {
  afterEach(() => {
    delete (globalThis.crypto as unknown as Record<string, unknown>).randomUUID;
  });

  it('既定のID生成でも登録でき、IDは重ならない', () => {
    Object.defineProperty(globalThis.crypto, 'randomUUID', { value: undefined, configurable: true });
    const store = createStore(new FakeStorage());

    expect(() => {
      store.dispatch({ type: 'add', title: 'A', area: 'private', size: 'short' });
      store.dispatch({ type: 'add', title: 'B', area: 'private', size: 'short' });
    }).not.toThrow();

    const ids = store.getState().items.map((i) => i.id);
    expect(ids).toHaveLength(2);
    expect(ids[0]).not.toBe(ids[1]);
    expect(ids.every((id) => typeof id === 'string' && id.length >= 16)).toBe(true);
  });
});
