import { describe, it, expect } from 'vitest';
import { countThisWeek, groupByDay, totalMinutes } from '../src/domain/history';
import type { Log } from '../src/domain/types';

// 設計案 9：段階3 履歴（要件 H-1・H-4・L-7）。日ごとのまとめ・今週の件数・積み上げ時間。
// 承認済みテスト項目 #1（日ごとのまとめ）・#2（今週の件数）・#3（積み上げ時間）。
// すべてローカル時刻のコンストラクタで作る（タイムゾーンに依存しない）。
// 2026-11-29 は日曜、2026-11-30 は月曜。

const at = (y: number, mo: number, d: number, h: number, mi = 0) => new Date(y, mo - 1, d, h, mi);

/** 記録を1件作る。指定しない所は 5分・単発 */
function log(id: string, doneAt: Date, extra: Partial<Log> = {}): Log {
  return {
    id,
    itemId: `item-${id}`,
    titleSnapshot: `やったこと${id}`,
    size: 'short',
    doneAt: doneAt.toISOString(),
    kind: 'once',
    ...extra,
  };
}

const ids = (logs: Log[]) => logs.map((l) => l.id);

describe('#1 groupByDay：日ごとのまとめ', () => {
  const NOW = at(2026, 11, 30, 10, 0); // 月曜

  it('#1 区切り4時で日付を分け、新しい日が先、日の中も新しい順。見出しは今日／昨日／「11月28日（土）」', () => {
    const l1 = log('l1', at(2026, 11, 30, 9, 0));
    const l2 = log('l2', at(2026, 11, 30, 5, 0), { kind: 'repeat' });
    const l3 = log('l3', at(2026, 11, 30, 3, 59)); // 区切りより前 → 前日（11-29）
    const l4 = log('l4', at(2026, 11, 29, 23, 0));
    const l5 = log('l5', at(2026, 11, 28, 12, 0));
    const l6 = log('l6', at(2026, 11, 27, 4, 0));
    // わざとバラバラの順で渡す
    const input = [l5, l2, l6, l4, l1, l3];

    const groups = groupByDay(input, NOW);

    expect(groups.map((g) => g.day)).toEqual(['2026-11-30', '2026-11-29', '2026-11-28', '2026-11-27']);
    expect(groups.map((g) => g.label)).toEqual(['今日', '昨日', '11月28日（土）', '11月27日（金）']);
    expect(groups.map((g) => ids(g.logs))).toEqual([['l1', 'l2'], ['l3', 'l4'], ['l5'], ['l6']]);
    // 記録の中身はそのまま入る
    expect(groups[0].logs[1]).toEqual(l2);
  });

  it('#1 区切り4時：3:59 の記録は前日、4:00 の記録は当日のまとまりに入る', () => {
    const groups = groupByDay([log('a', at(2026, 11, 30, 3, 59)), log('b', at(2026, 11, 30, 4, 0))], NOW);

    expect(groups).toEqual([
      { day: '2026-11-30', label: '今日', logs: [log('b', at(2026, 11, 30, 4, 0))] },
      { day: '2026-11-29', label: '昨日', logs: [log('a', at(2026, 11, 30, 3, 59))] },
    ]);
  });

  it('#1 見出しの月・日は0で埋めない（11月3日（火））', () => {
    const groups = groupByDay([log('a', at(2026, 11, 3, 12, 0))], NOW);

    expect(groups).toHaveLength(1);
    expect(groups[0].day).toBe('2026-11-03');
    expect(groups[0].label).toBe('11月3日（火）');
  });

  it('#1 今が区切りの時刻より前なら、今日は前の日付になる（月曜2時に見ると、日曜20時の記録が「今日」）', () => {
    const now = at(2026, 11, 30, 2, 0);
    const groups = groupByDay([log('a', at(2026, 11, 29, 20, 0)), log('b', at(2026, 11, 28, 20, 0))], now);

    expect(groups.map((g) => [g.day, g.label])).toEqual([
      ['2026-11-29', '今日'],
      ['2026-11-28', '昨日'],
    ]);
  });

  it('#1 now と年が違う日は「2025年11月28日（金）」。年をまたいだ前日は「昨日」', () => {
    const now = at(2026, 1, 1, 10, 0); // 木曜
    const groups = groupByDay(
      [
        log('a', at(2025, 11, 28, 12, 0)),
        log('b', at(2025, 12, 31, 22, 0)),
        log('c', at(2025, 12, 30, 12, 0)),
        log('d', at(2026, 1, 1, 3, 0)), // 区切り前 → 2025-12-31
        log('e', at(2026, 1, 1, 9, 0)),
      ],
      now,
    );

    expect(groups.map((g) => [g.day, g.label])).toEqual([
      ['2026-01-01', '今日'],
      ['2025-12-31', '昨日'],
      ['2025-12-30', '2025年12月30日（火）'],
      ['2025-11-28', '2025年11月28日（金）'],
    ]);
    expect(groups.map((g) => ids(g.logs))).toEqual([['e'], ['d', 'b'], ['c'], ['a']]);
  });

  it('#1 dayStartHour=6 にすると、5:00 の記録は前日（昨日）のまとまりに入る', () => {
    const logs = [log('a', at(2026, 11, 30, 5, 0)), log('b', at(2026, 11, 30, 6, 0))];

    expect(groupByDay(logs, NOW, 4).map((g) => [g.label, ids(g.logs)])).toEqual([['今日', ['b', 'a']]]);
    expect(groupByDay(logs, NOW, 6).map((g) => [g.day, g.label, ids(g.logs)])).toEqual([
      ['2026-11-30', '今日', ['b']],
      ['2026-11-29', '昨日', ['a']],
    ]);
  });

  it('#1 dayStartHour=0 にすると、2:00 の記録は暦どおりその日（今日）に入る。4時区切りなら昨日', () => {
    const logs = [log('a', at(2026, 11, 30, 2, 0))];

    expect(groupByDay(logs, NOW, 0).map((g) => [g.day, g.label])).toEqual([['2026-11-30', '今日']]);
    expect(groupByDay(logs, NOW, 4).map((g) => [g.day, g.label])).toEqual([['2026-11-29', '昨日']]);
  });

  it('#1 記録が無ければ []', () => {
    expect(groupByDay([], NOW)).toEqual([]);
  });

  it('#1 渡した配列は並べ替えも変更もしない', () => {
    const input = [log('old', at(2026, 11, 28, 12, 0)), log('new', at(2026, 11, 30, 9, 0))];
    const copy = JSON.parse(JSON.stringify(input));

    groupByDay(input, NOW);

    expect(input).toEqual(copy);
    expect(ids(input)).toEqual(['old', 'new']);
  });
});

describe('#2 countThisWeek：今週の件数', () => {
  const MON = at(2026, 11, 30, 10, 0); // 月曜 10:00

  it('#2 月曜始まり・区切り4時：日曜23時・月曜3:59 は先週、月曜4:00 は今週', () => {
    expect(countThisWeek([log('a', at(2026, 11, 29, 23, 0))], MON)).toBe(0);
    expect(countThisWeek([log('a', at(2026, 11, 30, 3, 59))], MON)).toBe(0);
    expect(countThisWeek([log('a', at(2026, 11, 30, 4, 0))], MON)).toBe(1);
    expect(countThisWeek([log('a', at(2026, 11, 29, 23, 0)), log('b', at(2026, 11, 30, 3, 59)), log('c', at(2026, 11, 30, 4, 0))], MON, 4, 1)).toBe(1);
  });

  it('#2 週の終わり（日曜22時）に見ると、月曜4:00〜日曜の記録を数え、先週の記録は数えない。単発もまたやるも数える', () => {
    const sun = at(2026, 12, 6, 22, 0);
    const logs = [
      log('a', at(2026, 11, 30, 4, 0), { kind: 'once' }),
      log('b', at(2026, 12, 3, 12, 0), { kind: 'repeat' }),
      log('c', at(2026, 12, 6, 21, 0), { kind: 'repeat' }),
      log('d', at(2026, 11, 29, 23, 0)), // 先週の日曜
      log('e', at(2026, 11, 23, 12, 0)), // 先週の月曜
      log('f', at(2026, 11, 16, 12, 0)), // 2週前
    ];

    expect(countThisWeek(logs, sun)).toBe(3);
  });

  it('#2 日曜始まり・区切り4時：土曜23時・日曜3:59 は先週、日曜4:00 からは今週', () => {
    const logs = [
      log('a', at(2026, 11, 28, 23, 0)),
      log('b', at(2026, 11, 29, 3, 59)),
      log('c', at(2026, 11, 29, 4, 0)),
      log('d', at(2026, 11, 30, 9, 0), { kind: 'repeat' }),
    ];

    expect(countThisWeek(logs, MON, 4, 0)).toBe(2);
    // 同じ記録でも月曜始まりなら月曜の1件だけ
    expect(countThisWeek(logs, MON, 4, 1)).toBe(1);
  });

  it('#2 dayStartHour=6：月曜5:00 は先週、月曜6:00 は今週', () => {
    expect(countThisWeek([log('a', at(2026, 11, 30, 5, 0))], MON, 6, 1)).toBe(0);
    expect(countThisWeek([log('a', at(2026, 11, 30, 6, 0))], MON, 6, 1)).toBe(1);
    // 4時区切りなら月曜5:00 は今週
    expect(countThisWeek([log('a', at(2026, 11, 30, 5, 0))], MON, 4, 1)).toBe(1);
  });

  it('#2 dayStartHour=0：日曜23:59 は先週、月曜0:00 は今週', () => {
    expect(countThisWeek([log('a', at(2026, 11, 29, 23, 59))], MON, 0, 1)).toBe(0);
    expect(countThisWeek([log('a', at(2026, 11, 30, 0, 0))], MON, 0, 1)).toBe(1);
  });

  it('#2 月曜3時（区切り4時より前）に見ると、まだ先週の中：先週月曜4:00〜日曜の記録を数え、先週月曜3:00 は数えない', () => {
    const now = at(2026, 11, 30, 3, 0);
    const logs = [
      log('a', at(2026, 11, 23, 4, 0)),
      log('b', at(2026, 11, 29, 20, 0)),
      log('c', at(2026, 11, 30, 2, 0)),
      log('d', at(2026, 11, 23, 3, 0)), // 区切り前 → 11-22（前の週の日曜）扱い
    ];

    expect(countThisWeek(logs, now)).toBe(3);
  });

  it('#2 記録が無ければ 0', () => {
    expect(countThisWeek([], MON)).toBe(0);
  });
});

describe('#3 totalMinutes：積み上げ時間', () => {
  it('#3 5分の記録は5分、時間ありの記録は記録の minutes、minutes が無ければ60分で合計する', () => {
    const t = at(2026, 11, 30, 9, 0);
    const logs = [
      log('a', t, { size: 'short' }),
      log('b', t, { size: 'short', kind: 'repeat' }),
      log('c', t, { size: 'long', minutes: 30 }),
      log('d', t, { size: 'long' }),
      log('e', t, { size: 'long', minutes: 90, kind: 'repeat' }),
    ];

    expect(totalMinutes(logs)).toBe(5 + 5 + 30 + 60 + 90);
  });

  it('#3 5分の記録だけなら件数×5', () => {
    const t = at(2026, 11, 30, 9, 0);
    expect(totalMinutes([log('a', t), log('b', t), log('c', t)])).toBe(15);
  });

  it('#3 時間ありで minutes の無い記録1件は 60', () => {
    expect(totalMinutes([log('a', at(2026, 11, 30, 9, 0), { size: 'long' })])).toBe(60);
  });

  it('#3 記録が無ければ 0', () => {
    expect(totalMinutes([])).toBe(0);
  });
});
