import { describe, it, expect } from 'vitest';
import { omakaseWeight, pickOne } from '../src/domain/omakase';
import type { Item } from '../src/domain/types';

// 設計 25章「おまかせで1つ選ぶ」（要件 L-10）の単体テスト。承認済みテスト項目 #1〜#4。
// 時刻はすべてローカル時刻のコンストラクタで作る（タイムゾーンに依存しない）。
// 今は 2026-12-02（水）12:00。1日の区切りは朝4時（特に書いていないとき）。

const NOW = new Date(2026, 11, 2, 12, 0);
const DAY_START = 4;

/** ローカル時刻で ISO 文字列を作る。month は 1始まりで書く */
function at(month: number, day: number, hour: number, minute = 0): string {
  return new Date(2026, month - 1, day, hour, minute).toISOString();
}

function makeItem(id: string, lastDoneAt?: string): Item {
  return {
    id,
    title: id,
    tags: [],
    area: 'private',
    size: 'short',
    active: true,
    createdAt: at(11, 1, 9),
    when: 'any',
    ...(lastDoneAt ? { lastDoneAt, lastCompleteKind: 'repeat' as const } : {}),
  };
}

/** 重みの例：まだやっていない（4）・7日前（3）・2日前（2）・昨日（1）・今日（0.5） */
const NEVER = makeItem('never');
const WEEK = makeItem('week', at(11, 25, 12)); // 7日前
const TWO = makeItem('two', at(11, 30, 12)); // 2日前
const YESTERDAY = makeItem('yesterday', at(12, 1, 12)); // 昨日
const TODAY = makeItem('today', at(12, 2, 9)); // 今日

describe('#2 omakaseWeight：重みの境目', () => {
  const cases: { label: string; lastDoneAt?: string; expected: number }[] = [
    { label: 'まだやっていない（lastDoneAt 無し）', lastDoneAt: undefined, expected: 4 },
    { label: '今日（12/2 09:00）', lastDoneAt: at(12, 2, 9), expected: 0.5 },
    { label: '昨日（12/1 12:00）', lastDoneAt: at(12, 1, 12), expected: 1 },
    { label: '2日前（11/30 12:00）', lastDoneAt: at(11, 30, 12), expected: 2 },
    { label: '6日前（11/26 12:00）', lastDoneAt: at(11, 26, 12), expected: 2 },
    { label: '7日前（11/25 12:00）', lastDoneAt: at(11, 25, 12), expected: 3 },
  ];

  it.each(cases)('#2 $label → $expected', ({ lastDoneAt, expected }) => {
    expect(omakaseWeight(makeItem('x', lastDoneAt), NOW, DAY_START)).toBe(expected);
  });

  it('#2 朝4時区切りで、今日の3時にやった → 昨日扱いで 1', () => {
    expect(omakaseWeight(makeItem('x', at(12, 2, 3)), NOW, 4)).toBe(1);
  });

  it('#2 同じ「今日の3時」でも、0時区切りなら今日扱いで 0.5', () => {
    expect(omakaseWeight(makeItem('x', at(12, 2, 3)), NOW, 0)).toBe(0.5);
  });

  it('#2 今が区切りより前（12/2 03:00）なら、前日 12/1 05:00 にやったものは今日扱いで 0.5', () => {
    const now = new Date(2026, 11, 2, 3, 0);
    expect(omakaseWeight(makeItem('x', at(12, 1, 5)), now, 4)).toBe(0.5);
  });

  it('#2 今が区切りより前（12/2 03:00）なら、11/30 05:00 にやったものは昨日扱いで 1', () => {
    const now = new Date(2026, 11, 2, 3, 0);
    expect(omakaseWeight(makeItem('x', at(11, 30, 5)), now, 4)).toBe(1);
  });
});

describe('#1 pickOne：候補の中からだけ選ぶ', () => {
  const a = makeItem('a');
  const b = makeItem('b');
  const c = makeItem('c');

  it('#1 rand をいろいろ変えても、返すのは候補の中の項目で、shownIds の項目は選ばない', () => {
    const candidates = [a, b, c];
    for (let i = 0; i < 100; i++) {
      const v = i / 100;
      const picked = pickOne(candidates, ['b'], NOW, DAY_START, () => v);
      expect(picked).not.toBeNull();
      expect(['a', 'c']).toContain(picked?.id);
    }
  });

  it('#1 shownIds に a・b があれば、rand が 0 でも 0.99 でも c', () => {
    expect(pickOne([a, b, c], ['a', 'b'], NOW, DAY_START, () => 0)?.id).toBe('c');
    expect(pickOne([a, b, c], ['a', 'b'], NOW, DAY_START, () => 0.99)?.id).toBe('c');
  });

  it('#1 候補が空なら null', () => {
    expect(pickOne([], [], NOW, DAY_START, () => 0)).toBeNull();
  });

  it('#1 全部出し終えたら null', () => {
    expect(pickOne([a, b, c], ['a', 'b', 'c'], NOW, DAY_START, () => 0)).toBeNull();
    expect(pickOne([a, b, c], ['c', 'a', 'b'], NOW, DAY_START, () => 0.5)).toBeNull();
  });

  it('#1 受け取った配列（candidates・shownIds）と項目を変えない', () => {
    const candidates = [makeItem('a'), makeItem('b', at(12, 1, 12)), makeItem('c', at(11, 20, 12))];
    const shownIds = ['a'];
    const candidatesCopy = structuredClone(candidates);
    const shownCopy = [...shownIds];
    const picked = pickOne(candidates, shownIds, NOW, DAY_START, () => 0.7);
    expect(picked).not.toBeNull();
    expect(candidates).toEqual(candidatesCopy);
    expect(candidates.map((i) => i.id)).toEqual(['a', 'b', 'c']);
    expect(shownIds).toEqual(shownCopy);
  });

  it('#1 凍結した配列を渡しても動く（書き換えようとしない）', () => {
    const candidates = Object.freeze([Object.freeze(makeItem('a')), Object.freeze(makeItem('b'))]) as unknown as Item[];
    const shownIds = Object.freeze(['a']) as unknown as string[];
    expect(pickOne(candidates, shownIds, NOW, DAY_START, () => 0)?.id).toBe('b');
  });
});

describe('#3 pickOne：rand で選び方が決まる', () => {
  // 重み [4, 0.5]（total 4.5）。1つ目の範囲は r < 4、2つ目は 4 ≤ r < 4.5
  const candidates = [NEVER, TODAY];

  it('#3 rand = 0.88（r = 3.96）→ 1つ目', () => {
    expect(pickOne(candidates, [], NOW, DAY_START, () => 0.88)?.id).toBe('never');
  });

  it('#3 rand = 0.9（r = 4.05）→ 2つ目', () => {
    expect(pickOne(candidates, [], NOW, DAY_START, () => 0.9)?.id).toBe('today');
  });

  it('#3 rand = 0 → 先頭（重みが小さい項目が先頭でも）', () => {
    expect(pickOne([TODAY, NEVER, WEEK], [], NOW, DAY_START, () => 0)?.id).toBe('today');
    expect(pickOne([NEVER, TODAY, WEEK], [], NOW, DAY_START, () => 0)?.id).toBe('never');
  });

  it('#3 rand が 1 に近い（0.9999999）→ 最後（重みが小さい項目が最後でも）', () => {
    expect(pickOne([NEVER, WEEK, TODAY], [], NOW, DAY_START, () => 0.9999999)?.id).toBe('today');
    expect(pickOne([TODAY, NEVER, WEEK], [], NOW, DAY_START, () => 0.9999999)?.id).toBe('week');
  });
});

describe('#4 pickOne：しばらくやっていないものほど選ばれやすい', () => {
  it('#4 rand を 0〜1 で等間隔に1000回まわすと、まだやっていない＞7日前＞2日前＞昨日＞今日 の順に多く、まだやっていないは今日の約8倍', () => {
    // 重み 4・3・2・1・0.5（total 10.5）。rand は (i + 0.5) / 1000（i = 0〜999）
    const candidates = [NEVER, WEEK, TWO, YESTERDAY, TODAY];
    const counts: Record<string, number> = { never: 0, week: 0, two: 0, yesterday: 0, today: 0 };
    for (let i = 0; i < 1000; i++) {
      const v = (i + 0.5) / 1000;
      const picked = pickOne(candidates, [], NOW, DAY_START, () => v);
      if (!picked) throw new Error('候補があるのに null が返った');
      counts[picked.id] += 1;
    }
    expect(counts).toEqual({ never: 381, week: 286, two: 190, yesterday: 95, today: 48 });
    const ratio = counts.never / counts.today;
    expect(ratio).toBeGreaterThan(7.5);
    expect(ratio).toBeLessThan(8.5);
  });

  it('#4 まだやっていない項目と今日やった項目の2つなら、889回と111回（約8倍）', () => {
    let never = 0;
    let today = 0;
    for (let i = 0; i < 1000; i++) {
      const v = (i + 0.5) / 1000;
      const picked = pickOne([NEVER, TODAY], [], NOW, DAY_START, () => v);
      if (picked?.id === 'never') never += 1;
      else if (picked?.id === 'today') today += 1;
    }
    expect(never).toBe(889);
    expect(today).toBe(111);
  });
});
