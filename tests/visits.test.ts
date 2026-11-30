import { describe, it, expect } from 'vitest';
import { daysFromLogs, monthGrid, recordVisit, visitScene, visitStats } from '../src/domain/visits';
import type { Log } from '../src/domain/types';

// 設計案 14：段階5 ログボ（要件 V-1〜V-5・H-5）。承認済みテスト項目 #1（場面の判定）・#2（連続・最高・通算）・#4（月のカレンダー）。
// 古いデータから開いた日を作る daysFromLogs は #5 の土台。
// 日付の例：2026-11-01 は日曜、2026-11-23 は月曜、2026-11-30 は月曜、2026-12-01 は火曜。
// 時刻はローカル時刻のコンストラクタで作る（タイムゾーンに依存しない）。

/** 受け取った配列を変えていないことを確かめるため、凍らせる（変えようとすると例外になる） */
const frozen = (days: string[]): string[] => Object.freeze([...days]) as string[];

describe('#1 visitScene：場面の判定', () => {
  it('#1 開いた日が1つも無い → first（初めて）', () => {
    expect(visitScene([], '2026-11-30')).toBe('first');
  });

  it('#1 前の日に開いている（差1） → daily', () => {
    expect(visitScene(['2026-11-28', '2026-11-29'], '2026-11-30')).toBe('daily');
  });

  it('#1 月をまたいでも前の日なら daily（11-30 → 12-01）', () => {
    expect(visitScene(['2026-11-30'], '2026-12-01')).toBe('daily');
  });

  it('#1 おやすみ1日（差2） → return', () => {
    expect(visitScene(['2026-11-28'], '2026-11-30')).toBe('return');
  });

  it('#1 おやすみ2日（差3） → return（連続は続く）', () => {
    expect(visitScene(['2026-11-24', '2026-11-27'], '2026-11-30')).toBe('return');
  });

  it('#1 おやすみ3日（差4） → restart（新しいスタート）', () => {
    expect(visitScene(['2026-11-27'], '2026-12-01')).toBe('restart');
  });

  it('#1 ずっと前（差30） → restart', () => {
    expect(visitScene(['2026-10-31'], '2026-11-30')).toBe('restart');
  });

  it('#1 今日がもう開いた日に入っている → null（場面なし）', () => {
    expect(visitScene(['2026-11-29', '2026-11-30'], '2026-11-30')).toBeNull();
    expect(visitScene(['2026-11-30'], '2026-11-30')).toBeNull();
  });
});

describe('#1 recordVisit：今日を開いた日に足す', () => {
  it('#1 空なら [今日]', () => {
    expect(recordVisit(frozen([]), '2026-11-30')).toEqual(['2026-11-30']);
  });

  it('#1 前の日の後ろに今日を足す（昇順）', () => {
    expect(recordVisit(frozen(['2026-11-27', '2026-11-29']), '2026-11-30')).toEqual(['2026-11-27', '2026-11-29', '2026-11-30']);
  });

  it('#1 今日がもうあれば同じ中身（重複させない）', () => {
    expect(recordVisit(frozen(['2026-11-29', '2026-11-30']), '2026-11-30')).toEqual(['2026-11-29', '2026-11-30']);
  });

  it('#1 受け取った配列は変えない', () => {
    const days = ['2026-11-29'];
    const result = recordVisit(days, '2026-11-30');
    expect(days).toEqual(['2026-11-29']);
    expect(result).toEqual(['2026-11-29', '2026-11-30']);
    expect(result).not.toBe(days);
  });
});

describe('#2 visitStats：連続・最高・通算', () => {
  it('#2 開いた日が無い → 連続0・最高0・通算0', () => {
    expect(visitStats([], '2026-11-30')).toEqual({ streak: 0, best: 0, total: 0 });
  });

  it('#2 毎日開いている → 連続は日数', () => {
    expect(visitStats(['2026-11-28', '2026-11-29', '2026-11-30'], '2026-11-30')).toEqual({ streak: 3, best: 3, total: 3 });
  });

  it('#2 おやすみ1日（差2）は続く', () => {
    expect(visitStats(['2026-11-28', '2026-11-30'], '2026-11-30')).toEqual({ streak: 2, best: 2, total: 2 });
  });

  it('#2 設計の例：月(11-23)・火(11-24)に開き、水木を休んで金(11-27) → 連続3（数えるのは開いた日だけ）', () => {
    expect(visitStats(['2026-11-23', '2026-11-24', '2026-11-27'], '2026-11-27')).toEqual({ streak: 3, best: 3, total: 3 });
  });

  it('#2 設計の例の続き：土日月を休んで火(12-01)（差4） → 新しい連続で1。最高3・通算4は残る', () => {
    expect(visitStats(['2026-11-23', '2026-11-24', '2026-11-27', '2026-12-01'], '2026-12-01')).toEqual({
      streak: 1,
      best: 3,
      total: 4,
    });
  });

  it('#2 今日まだ開いていなくても、最後に開いた日から差3以内なら連続は続いている', () => {
    const days = ['2026-11-23', '2026-11-24', '2026-11-27'];
    expect(visitStats(days, '2026-11-28')).toEqual({ streak: 3, best: 3, total: 3 }); // 差1
    expect(visitStats(days, '2026-11-30')).toEqual({ streak: 3, best: 3, total: 3 }); // 差3
  });

  it('#2 今日まだ開いておらず、最後に開いた日から差4 → 連続0。最高・通算は残る', () => {
    expect(visitStats(['2026-11-23', '2026-11-24', '2026-11-27'], '2026-12-01')).toEqual({ streak: 0, best: 3, total: 3 });
  });

  it('#2 最高は過去のいちばん長い連続（今の連続より長い）', () => {
    const days = ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-05', '2026-11-06', '2026-11-20', '2026-11-21'];
    // 11-01〜11-06 は差3以内で1つの連続（5日）。11-06 → 11-20 で切れて、今の連続は2日
    expect(visitStats(days, '2026-11-21')).toEqual({ streak: 2, best: 5, total: 7 });
  });

  it('#2 最高は今の連続も含む（今の連続がいちばん長い）', () => {
    const days = ['2026-11-01', '2026-11-02', '2026-11-20', '2026-11-22', '2026-11-25', '2026-11-26'];
    // 11-01・02 で2日。11-02 → 11-20 で切れて、11-20・22・25・26 が今の連続（4日）
    expect(visitStats(days, '2026-11-26')).toEqual({ streak: 4, best: 4, total: 6 });
  });

  it('#2 受け取った配列は変えない', () => {
    expect(visitStats(frozen(['2026-11-29', '2026-11-30']), '2026-11-30')).toEqual({ streak: 2, best: 2, total: 2 });
  });
});

const log = (id: string, doneAt: Date): Log => ({
  id,
  itemId: 'a',
  titleSnapshot: '本を読む',
  size: 'short',
  doneAt: doneAt.toISOString(),
  kind: 'repeat',
});

describe('#5 daysFromLogs：完了の記録の日を開いた日にする（古いデータ用）', () => {
  it('#5 記録が無い → []', () => {
    expect(daysFromLogs([], 4)).toEqual([]);
  });

  it('#5 1日の始まり（4時）で区切った日を、昇順・重複なしで返す', () => {
    const logs = [
      log('l3', new Date(2026, 11, 1, 4, 0)), // 12-01
      log('l1', new Date(2026, 10, 28, 12, 0)), // 11-28
      log('l2', new Date(2026, 11, 1, 3, 59)), // 4時より前 → 11-30
      log('l4', new Date(2026, 10, 28, 20, 0)), // 11-28（同じ日）
    ];
    expect(daysFromLogs(logs, 4)).toEqual(['2026-11-28', '2026-11-30', '2026-12-01']);
  });

  it('#5 区切りの時刻に従う：6時なら 05:59 は前の日', () => {
    const logs = [log('l1', new Date(2026, 11, 1, 5, 59)), log('l2', new Date(2026, 11, 1, 6, 0))];
    expect(daysFromLogs(logs, 6)).toEqual(['2026-11-30', '2026-12-01']);
  });
});

type Cell = { day: string; date: number; visited: boolean } | null;

/** 日付の数（null は空き）の週ごとの並びを、期待するセルにする。visited は visitedDates に入っている日だけ true */
function cells(year: number, month: number, weeks: (number | null)[][], visitedDates: number[] = []): Cell[][] {
  const mm = String(month).padStart(2, '0');
  return weeks.map((w) =>
    w.map((d) => (d === null ? null : { day: `${year}-${mm}-${String(d).padStart(2, '0')}`, date: d, visited: visitedDates.includes(d) })),
  );
}

const _ = null;

describe('#4 monthGrid：月のカレンダー', () => {
  it('#4 2026年11月・月曜はじまり：1週目は [空き×6, 1日]、最後の週は [30日, 空き×6]', () => {
    expect(monthGrid(2026, 11, 1, [])).toEqual(
      cells(2026, 11, [
        [_, _, _, _, _, _, 1],
        [2, 3, 4, 5, 6, 7, 8],
        [9, 10, 11, 12, 13, 14, 15],
        [16, 17, 18, 19, 20, 21, 22],
        [23, 24, 25, 26, 27, 28, 29],
        [30, _, _, _, _, _, _],
      ]),
    );
  });

  it('#4 2026年11月・日曜はじまり：1週目の先頭が1日、最後の週は [29日, 30日, 空き×5]', () => {
    expect(monthGrid(2026, 11, 0, [])).toEqual(
      cells(2026, 11, [
        [1, 2, 3, 4, 5, 6, 7],
        [8, 9, 10, 11, 12, 13, 14],
        [15, 16, 17, 18, 19, 20, 21],
        [22, 23, 24, 25, 26, 27, 28],
        [29, 30, _, _, _, _, _],
      ]),
    );
  });

  it('#4 2026年12月（1日が火曜・31日まで）・月曜はじまり', () => {
    expect(monthGrid(2026, 12, 1, [])).toEqual(
      cells(2026, 12, [
        [_, 1, 2, 3, 4, 5, 6],
        [7, 8, 9, 10, 11, 12, 13],
        [14, 15, 16, 17, 18, 19, 20],
        [21, 22, 23, 24, 25, 26, 27],
        [28, 29, 30, 31, _, _, _],
      ]),
    );
  });

  it('#4 2026年2月（1日が日曜・28日まで）・日曜はじまりはちょうど4週', () => {
    expect(monthGrid(2026, 2, 0, [])).toEqual(
      cells(2026, 2, [
        [1, 2, 3, 4, 5, 6, 7],
        [8, 9, 10, 11, 12, 13, 14],
        [15, 16, 17, 18, 19, 20, 21],
        [22, 23, 24, 25, 26, 27, 28],
      ]),
    );
  });

  it('#4 開いた日だけ visited=true。ほかの月の開いた日は印にしない', () => {
    const days = ['2026-10-31', '2026-11-01', '2026-11-02', '2026-11-27', '2026-11-30', '2026-12-01'];
    expect(monthGrid(2026, 11, 1, days)).toEqual(
      cells(
        2026,
        11,
        [
          [_, _, _, _, _, _, 1],
          [2, 3, 4, 5, 6, 7, 8],
          [9, 10, 11, 12, 13, 14, 15],
          [16, 17, 18, 19, 20, 21, 22],
          [23, 24, 25, 26, 27, 28, 29],
          [30, _, _, _, _, _, _],
        ],
        [1, 2, 27, 30],
      ),
    );
  });
});
