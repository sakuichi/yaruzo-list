import { describe, it, expect } from 'vitest';
import { TAG_PRESETS, recentFromItems, suggestTags } from '../src/domain/tags';
import { createStore } from '../src/state/store';
import { FakeStorage } from './helpers/fakeStorage';
import type { Item } from '../src/domain/types';

// レビューの指摘（2026-11-30）：保存済みの recentTags を読むときはタグを整えるが、項目から作るときは整えていなかった。
// 手で直した保存データなどで空や「#」付きのタグがあると、空の候補ボタンが出てしまう。

function makeItem(id: string, tags: string[], createdAt: string): Item {
  return { id, title: id, tags, area: 'private', size: 'short', active: true, createdAt, when: 'any' };
}

describe('recentFromItems：タグを整えてから集める', () => {
  it('空・空白だけのタグは入れず、「#」や前後の空白は取り除き、整えたあとで重複を除く', () => {
    const items = [
      makeItem('a', ['', '  ', ' #読書会 '], '2026-11-03T00:00:00.000Z'),
      makeItem('b', ['読書会', '＃写真'], '2026-11-02T00:00:00.000Z'),
    ];
    expect(recentFromItems(items)).toEqual(['読書会', '写真']);
  });

  it('整えるとプリセットになるタグ（「#健康」）は入れない', () => {
    expect(recentFromItems([makeItem('a', ['#健康', '写真'], '2026-11-01T00:00:00.000Z')])).toEqual(['写真']);
  });
});

// ユーザーの決定（2026-11-30・案1）：文字が空のときの候補にも、いまどれかの項目に付いているタグだけを出す。
// 打ち間違えて直したタグや、項目ごと消したタグが、候補の先頭に残り続けないように。
describe('suggestTags（文字が空）：どの項目にも付いていない最近のタグは出さない', () => {
  const items = [makeItem('a', ['読書会'], '2026-11-02T00:00:00.000Z'), makeItem('b', ['写真'], '2026-11-01T00:00:00.000Z')];

  it('最近のタグのうち、項目に付いているものだけが先頭に出る（順番は最近のタグの順のまま）', () => {
    expect(suggestTags(items, 'private', '', [], ['読書かい', '写真', '読書会']).slice(0, 3)).toEqual(['写真', '読書会', '健康']);
  });

  it('最近のタグがどれも項目に付いていなければ、プリセットだけ', () => {
    expect(suggestTags(items, 'work', '', [], ['読書かい'])).toEqual(TAG_PRESETS.work);
  });
});

describe('store：タグを直したり項目を消したりすると、そのタグは候補から消える', () => {
  it('打ち間違えたタグを編集で直すと、空欄の候補に打ち間違いが出ない。項目を消すと、そのタグも出ない', () => {
    let n = 0;
    const store = createStore(new FakeStorage(), { now: () => new Date('2026-11-30T01:00:00.000Z'), newId: () => `id-${++n}` });
    store.dispatch({ type: 'add', title: '本を読む', area: 'private', size: 'short', tags: ['読書かい'] });
    store.dispatch({ type: 'add', title: '写真を撮る', area: 'private', size: 'short', tags: ['写真'] });
    const suggest = () => {
      const s = store.getState();
      return suggestTags(s.items, 'private', '', [], s.prefs.recentTags).slice(0, 2);
    };
    expect(suggest()).toEqual(['写真', '読書かい']);

    store.dispatch({ type: 'edit', itemId: 'id-1', patch: { tags: ['読書会'] } });
    expect(suggest()).toEqual(['読書会', '写真']);

    store.dispatch({ type: 'delete', itemId: 'id-2' });
    expect(suggest()).toEqual(['読書会', '健康']);
  });
});
