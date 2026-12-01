import { describe, it, expect } from 'vitest';
import { STORAGE_KEY, createStore } from '../src/state/store';
import { FakeStorage } from './helpers/fakeStorage';

// 段階8-1 レビューの指摘（2026-12-01）：起動時の写真の片づけで、消してはいけない写真を消さない。
// ① 保存データが読めなかった（初期状態で始めた）ときは、記録が退避キーに残っているので片づけない
// ② 読めなかったデータの退避キーが残っているあいだも片づけない（退避キーから記録を取り戻すと、写真が要るため）
// ③ ほかのタブが保存した記録の写真も「使用中」に入れる（storage イベントが届く前に片づけが走っても消さないため）

const NOW = new Date(2026, 11, 1, 12, 0, 0);
const makeStore = (storage: Storage) => {
  let n = 0;
  return createStore(storage, { now: () => NOW, newId: () => `id-${++n}` });
};
const LOG = { id: 'l1', itemId: 'a', titleSnapshot: '本を読む', size: 'short', doneAt: '2026-11-30T01:00:00.000Z', kind: 'repeat' };
const json = (logs: unknown[]) => JSON.stringify({ version: 1, items: [], logs, prefs: { tutorialDone: true } });

describe('① ② photoCleanupAllowed：片づけてよいか', () => {
  it('保存データが無い・正しく読めたときは true', () => {
    expect(makeStore(new FakeStorage()).photoCleanupAllowed()).toBe(true);
    expect(makeStore(new FakeStorage({ [STORAGE_KEY]: json([{ ...LOG, photoId: 'p1' }]) })).photoCleanupAllowed()).toBe(true);
  });

  it.each([
    ['JSON として読めない', '{"version":1,"items":[],"logs":[{"id":"l1","photoId":"p1"'],
    ['version が違う', JSON.stringify({ version: 2, items: [], logs: [{ ...LOG, photoId: 'p1' }] })],
    ['形の変な記録がある', json([{ ...LOG, photoId: 'p1' }, { id: 'l2' }])],
  ])('① 保存データが読めない（%s）ときは false。使用中の写真は [] でも片づけない', (_label, raw) => {
    const store = makeStore(new FakeStorage({ [STORAGE_KEY]: raw }));
    expect(store.photoIdsInUse()).toEqual([]);
    expect(store.photoCleanupAllowed()).toBe(false);
  });

  it('② 読めなかったデータの退避キーが残っていれば、今のデータが正しく読めても false', () => {
    const storage = new FakeStorage({ [STORAGE_KEY]: json([]), 'yaruzo-list:data-broken-1764500000000': '{"version":1,"logs":[{"photoId":"p1"' });
    expect(makeStore(storage).photoCleanupAllowed()).toBe(false);
  });

  it('② 読めなかったデータで始めて、そのあと保存しても false のまま（退避キーが残っているため）', () => {
    const storage = new FakeStorage({ [STORAGE_KEY]: '{broken' });
    const store = makeStore(storage);
    store.dispatch({ type: 'add', title: '散歩する', area: 'private', size: 'short' });
    expect(store.photoCleanupAllowed()).toBe(false);
    expect(makeStore(storage).photoCleanupAllowed()).toBe(false);
  });

  it('「データをすべて削除」のあとは true（退避キーも消えるため）', () => {
    const storage = new FakeStorage({ [STORAGE_KEY]: '{broken' });
    const store = makeStore(storage);
    store.resetAll();
    expect(store.photoCleanupAllowed()).toBe(true);
  });

  it('ほかのアプリのキー（yaruzo-list: で始まらない）は関係しない', () => {
    const storage = new FakeStorage({ [STORAGE_KEY]: json([]), 'other-app:data-broken-1': 'x' });
    expect(makeStore(storage).photoCleanupAllowed()).toBe(true);
  });
});

describe('③ photoIdsInUse：ほかのタブが保存した記録の写真も入る', () => {
  it('読み込んだあとにほかのタブが保存した記録の写真も、読み直さなくても使用中に入る（重複なし）', () => {
    const storage = new FakeStorage({ [STORAGE_KEY]: json([{ ...LOG, photoId: 'p1' }]) });
    const store = makeStore(storage);
    // ほかのタブが写真を付けて保存した（このタブにはまだ storage イベントが届いていない）
    storage.setItem(STORAGE_KEY, json([{ ...LOG, photoId: 'p1' }, { ...LOG, id: 'l2', photoId: 'p2' }]));
    expect([...store.photoIdsInUse()].sort()).toEqual(['p1', 'p2']);
    expect(store.getState().logs).toHaveLength(1); // このタブの状態は変えない
  });

  it('保存データが読めなくなっていても、今の記録の写真は入る', () => {
    const storage = new FakeStorage({ [STORAGE_KEY]: json([{ ...LOG, photoId: 'p1' }]) });
    const store = makeStore(storage);
    storage.setItem(STORAGE_KEY, '{broken');
    expect(store.photoIdsInUse()).toEqual(['p1']);
  });
});
