import { describe, it, expect } from 'vitest';
import { STORAGE_KEY, createStore } from '../src/state/store';
import { FakeStorage } from './helpers/fakeStorage';

// 27章 レビューの指摘（2026-12-02）：プリセットの名前に変えたら、最近のタグから外す（最近のタグはプリセット外だけを持つ）。

const NOW = new Date(2026, 11, 2, 10, 0, 0);
const item = (id: string, tags: string[]) => ({ id, title: id, tags, area: 'private', size: 'short', active: true, createdAt: '2026-11-01T01:00:00.000Z', when: 'any' });

describe('renameTag：プリセットの名前に変えたとき', () => {
  it('最近のタグから外れる（プリセット外の別の最近のタグは残る）。読み直しても同じ', () => {
    const storage = new FakeStorage({
      [STORAGE_KEY]: JSON.stringify({ version: 1, items: [item('a', ['勉強会']), item('b', ['筋トレ'])], logs: [], prefs: { recentTags: ['勉強会', '筋トレ'], tutorialDone: true } }),
    });
    const store = createStore(storage, { now: () => NOW, newId: () => 'id' });
    store.dispatch({ type: 'renameTag', from: '勉強会', to: '健康' });
    expect(store.getState().items[0].tags).toEqual(['健康']);
    expect(store.getState().prefs.recentTags).toEqual(['筋トレ']);
    const reloaded = createStore(storage, { now: () => NOW, newId: () => 'id' });
    expect(reloaded.getState().prefs.recentTags).toEqual(['筋トレ']);
  });
});
