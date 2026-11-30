import { describe, it, expect } from 'vitest';
import {
  addAvoid,
  avoidDaysThisWeek,
  deleteAvoid,
  editAvoid,
  graduateAvoid,
  isAvoidedToday,
  restoreAvoid,
  toggleAvoidDay,
} from '../src/domain/avoids';
import type { Avoid } from '../src/domain/types';

// 設計案 13：段階4-2 やらないこと（要件 A-2〜A-4・A-6・N-9）。承認済みテスト項目 #1・#2・#3。
// すべてローカル時刻のコンストラクタで作る（タイムゾーンに依存しない）。
// 2026-11-29 は日曜、2026-11-30 は月曜、2026-12-01 は火曜、2026-12-06 は日曜、2026-12-07 は月曜。

const at = (y: number, mo: number, d: number, h: number, mi = 0) => new Date(y, mo - 1, d, h, mi);
const NOW = at(2026, 11, 30, 12);

/** 受け取った配列を変えていないことを確かめるため、中まで凍らせる（変えようとすると例外になる） */
function deepFreeze<T>(v: T): T {
  if (v && typeof v === 'object') {
    for (const x of Object.values(v as Record<string, unknown>)) deepFreeze(x);
    Object.freeze(v);
  }
  return v;
}

const A: Avoid = { id: 'a', title: '二度寝', createdAt: '2026-11-01T01:00:00.000Z', days: ['2026-11-28', '2026-11-30'] };
const B: Avoid = { id: 'b', title: '間食', createdAt: '2026-11-02T01:00:00.000Z', days: [] };
const G: Avoid = {
  id: 'g',
  title: '夜更かし',
  createdAt: '2026-11-03T01:00:00.000Z',
  graduatedAt: '2026-11-20T01:00:00.000Z',
  days: ['2026-11-10'],
};

/** 毎回新しく作って凍らせた [A, B, G] と、比べるための写し */
function fixture(): { input: Avoid[]; copy: Avoid[] } {
  const copy = structuredClone([A, B, G]);
  return { input: deepFreeze(structuredClone([A, B, G])), copy };
}

describe('#1 addAvoid：前後の空白を取って末尾に足す。空は足さない', () => {
  it('#1 タイトルの前後の空白を取り、末尾に {id, title, createdAt: now.toISOString(), days: []} を足す', () => {
    const { input, copy } = fixture();

    const out = addAvoid(input, '  ゲームを夜中まで  ', NOW, 'new-1');

    expect(out).toStrictEqual([...copy, { id: 'new-1', title: 'ゲームを夜中まで', createdAt: NOW.toISOString(), days: [] }]);
    expect(out[3]).not.toHaveProperty('graduatedAt');
    expect(input).toEqual(copy);
  });

  it('#1 空の配列にも足せる', () => {
    expect(addAvoid(deepFreeze([] as Avoid[]), '二度寝', NOW, 'x')).toStrictEqual([
      { id: 'x', title: '二度寝', createdAt: NOW.toISOString(), days: [] },
    ]);
  });

  it.each([
    ['空文字', ''],
    ['空白だけ', '   '],
    ['全角空白・改行・タブだけ', '　\n\t '],
  ])('#1 タイトルが%sなら何も足さない（同じ中身の新しい配列）', (_label, title) => {
    const { input, copy } = fixture();

    const out = addAvoid(input, title, NOW, 'new-1');

    expect(out).toEqual(copy);
    expect(out).toHaveLength(3);
    expect(out).not.toBe(input);
    expect(input).toEqual(copy);
  });
});

describe('#1 toggleAvoidDay：その日が無ければ足し（昇順を保つ）、あれば外す', () => {
  it('#1 無い日を足すと昇順の位置に入る（間・先頭・末尾）。ほかの項目は変わらない', () => {
    const { input, copy } = fixture();

    const mid = toggleAvoidDay(input, 'a', '2026-11-29');
    expect(mid[0].days).toEqual(['2026-11-28', '2026-11-29', '2026-11-30']);
    expect(mid[1]).toEqual(copy[1]);
    expect(mid[2]).toEqual(copy[2]);
    expect(mid[0]).toEqual({ ...copy[0], days: ['2026-11-28', '2026-11-29', '2026-11-30'] });

    expect(toggleAvoidDay(input, 'a', '2026-11-01')[0].days).toEqual(['2026-11-01', '2026-11-28', '2026-11-30']);
    expect(toggleAvoidDay(input, 'a', '2026-12-01')[0].days).toEqual(['2026-11-28', '2026-11-30', '2026-12-01']);
    expect(toggleAvoidDay(input, 'b', '2026-11-30')[1].days).toEqual(['2026-11-30']);
    expect(input).toEqual(copy);
  });

  it('#1 ある日を渡すと外す。もう一度渡すと戻る', () => {
    const { input, copy } = fixture();

    const off = toggleAvoidDay(input, 'a', '2026-11-30');
    expect(off[0]).toEqual({ ...copy[0], days: ['2026-11-28'] });
    expect(input).toEqual(copy);

    const on = toggleAvoidDay(deepFreeze(off), 'a', '2026-11-30');
    expect(on[0]).toEqual(copy[0]);
  });

  it('#1 無い id なら変えない', () => {
    const { input, copy } = fixture();
    expect(toggleAvoidDay(input, 'zzz', '2026-11-29')).toEqual(copy);
    expect(input).toEqual(copy);
  });
});

describe('#1 graduateAvoid・restoreAvoid：卒業と戻す', () => {
  it('#1 graduateAvoid は graduatedAt = now.toISOString() を付け、ほかは変えない', () => {
    const { input, copy } = fixture();

    const out = graduateAvoid(input, 'b', NOW);

    expect(out).toStrictEqual([copy[0], { ...copy[1], graduatedAt: NOW.toISOString() }, copy[2]]);
    expect(input).toEqual(copy);
  });

  it('#1 graduateAvoid：無い id なら変えない', () => {
    const { input, copy } = fixture();
    expect(graduateAvoid(input, 'zzz', NOW)).toEqual(copy);
  });

  it('#1 restoreAvoid は graduatedAt をプロパティごと消し、ほかは変えない', () => {
    const { input, copy } = fixture();

    const out = restoreAvoid(input, 'g');

    expect(out[2]).toStrictEqual({ id: 'g', title: '夜更かし', createdAt: '2026-11-03T01:00:00.000Z', days: ['2026-11-10'] });
    expect('graduatedAt' in out[2]).toBe(false);
    expect(out[0]).toEqual(copy[0]);
    expect(out[1]).toEqual(copy[1]);
    expect(input).toEqual(copy);
    expect(input[2].graduatedAt).toBe('2026-11-20T01:00:00.000Z');
  });

  it('#1 restoreAvoid：無い id なら変えない', () => {
    const { input, copy } = fixture();
    expect(restoreAvoid(input, 'zzz')).toEqual(copy);
  });
});

describe('#1 editAvoid：名前の変更', () => {
  it('#1 前後の空白を取って title を書き換え、ほかは変えない', () => {
    const { input, copy } = fixture();

    const out = editAvoid(input, 'a', '  朝の二度寝 ');

    expect(out).toStrictEqual([{ ...copy[0], title: '朝の二度寝' }, copy[1], copy[2]]);
    expect(input).toEqual(copy);
  });

  it.each([
    ['空文字', ''],
    ['空白だけ', '  　 '],
  ])('#1 新しい名前が%sなら変えない', (_label, title) => {
    const { input, copy } = fixture();
    expect(editAvoid(input, 'a', title)).toEqual(copy);
    expect(input).toEqual(copy);
  });

  it('#1 無い id なら変えない', () => {
    const { input, copy } = fixture();
    expect(editAvoid(input, 'zzz', '新しい名前')).toEqual(copy);
  });
});

describe('#1 deleteAvoid：削除', () => {
  it('#1 その id の項目だけを取り除く（順番は保つ）', () => {
    const { input, copy } = fixture();

    expect(deleteAvoid(input, 'b')).toEqual([copy[0], copy[2]]);
    expect(deleteAvoid(input, 'g')).toEqual([copy[0], copy[1]]);
    expect(input).toEqual(copy);
  });

  it('#1 無い id なら変えない', () => {
    const { input, copy } = fixture();
    expect(deleteAvoid(input, 'zzz')).toEqual(copy);
  });
});

describe('#2 isAvoidedToday：今日の印は「1日の始まり」で区切った日で見る', () => {
  const avoid: Avoid = { id: 'a', title: '二度寝', createdAt: '2026-11-01T01:00:00.000Z', days: ['2026-11-30'] };

  it('#2 区切り4時：11-30 に印。11-30 の 04:00・昼・23:59 は true、12-01 の 03:59 もまだ 11-30 扱いで true', () => {
    expect(isAvoidedToday(avoid, at(2026, 11, 30, 4, 0), 4)).toBe(true);
    expect(isAvoidedToday(avoid, at(2026, 11, 30, 12), 4)).toBe(true);
    expect(isAvoidedToday(avoid, at(2026, 11, 30, 23, 59), 4)).toBe(true);
    expect(isAvoidedToday(avoid, at(2026, 12, 1, 3, 59), 4)).toBe(true);
  });

  it('#2 区切り4時：11-30 の 03:59 は 11-29 扱いで false。次の日（12-01）の 04:00 以降は印が無い状態（false）', () => {
    expect(isAvoidedToday(avoid, at(2026, 11, 30, 3, 59), 4)).toBe(false);
    expect(isAvoidedToday(avoid, at(2026, 12, 1, 4, 0), 4)).toBe(false);
    expect(isAvoidedToday(avoid, at(2026, 12, 1, 12), 4)).toBe(false);
  });

  it('#2 区切り0時：暦どおり。11-30 23:59 は true、12-01 00:00 は false、11-30 00:00 は true', () => {
    expect(isAvoidedToday(avoid, at(2026, 11, 30, 0, 0), 0)).toBe(true);
    expect(isAvoidedToday(avoid, at(2026, 11, 30, 23, 59), 0)).toBe(true);
    expect(isAvoidedToday(avoid, at(2026, 12, 1, 0, 0), 0)).toBe(false);
  });

  it('#2 区切り12時：12-01 11:59 は 11-30 扱いで true、12-01 12:00 は false', () => {
    expect(isAvoidedToday(avoid, at(2026, 12, 1, 11, 59), 12)).toBe(true);
    expect(isAvoidedToday(avoid, at(2026, 12, 1, 12, 0), 12)).toBe(false);
  });

  it('#2 days が空なら false', () => {
    expect(isAvoidedToday({ ...avoid, days: [] }, at(2026, 11, 30, 12), 4)).toBe(false);
  });
});

describe('#3 avoidDaysThisWeek：今週（週の始まり〜今日）のやらなかった日の数', () => {
  // 先週の月（11-23）・先週の日（11-29）・今週の月（11-30）・火（12-01）・木（12-03）・この先の土（12-05）
  const avoid: Avoid = {
    id: 'a',
    title: '二度寝',
    createdAt: '2026-11-01T01:00:00.000Z',
    days: ['2026-11-23', '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-03', '2026-12-05'],
  };

  it('#3 週の始まり＝月曜：木曜 12-03 の昼は 11-30〜12-03 の3日（先週の日・まだ来ていない日は数えない）', () => {
    expect(avoidDaysThisWeek(avoid, at(2026, 12, 3, 12), 4, 1)).toBe(3);
  });

  it('#3 週の始まり＝日曜：木曜 12-03 の昼は 11-29〜12-03 の4日', () => {
    expect(avoidDaysThisWeek(avoid, at(2026, 12, 3, 12), 4, 0)).toBe(4);
  });

  it('#3 週の始まり＝月曜：月曜 11-30 の昼は 11-30 の1日だけ（前の日曜 11-29 は先週）', () => {
    expect(avoidDaysThisWeek(avoid, at(2026, 11, 30, 12), 4, 1)).toBe(1);
  });

  it('#3 区切り4時・月曜始まり：月曜 11-30 の 03:59 はまだ日曜（11-29）で、週は 11-23〜11-29 の2日。04:00 で新しい週の1日', () => {
    expect(avoidDaysThisWeek(avoid, at(2026, 11, 30, 3, 59), 4, 1)).toBe(2);
    expect(avoidDaysThisWeek(avoid, at(2026, 11, 30, 4, 0), 4, 1)).toBe(1);
  });

  it('#3 区切り0時・月曜始まり：日曜 11-29 23:59 は 11-23〜11-29 の2日、月曜 11-30 00:00 は1日', () => {
    expect(avoidDaysThisWeek(avoid, at(2026, 11, 29, 23, 59), 0, 1)).toBe(2);
    expect(avoidDaysThisWeek(avoid, at(2026, 11, 30, 0, 0), 0, 1)).toBe(1);
  });

  it('#3 次の週（月曜 12-07 の昼）は、先週の日を数えず0日', () => {
    expect(avoidDaysThisWeek(avoid, at(2026, 12, 7, 12), 4, 1)).toBe(0);
  });

  it('#3 日曜始まりで日曜 12-06 の昼は 12-06 だけが今週なので0日。土曜 12-05 の昼は 11-29〜12-05 の5日', () => {
    expect(avoidDaysThisWeek(avoid, at(2026, 12, 6, 12), 4, 0)).toBe(0);
    expect(avoidDaysThisWeek(avoid, at(2026, 12, 5, 12), 4, 0)).toBe(5);
  });

  it('#3 days が空なら0日', () => {
    expect(avoidDaysThisWeek({ ...avoid, days: [] }, at(2026, 12, 3, 12), 4, 1)).toBe(0);
  });
});
