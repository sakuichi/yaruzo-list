import { describe, it, expect } from 'vitest';
import * as history from '../src/domain/history';
import type { Log } from '../src/domain/types';

// 35章 「今日やった」の件数も出す（案1。2026-12-02 承認）。承認済みテスト項目 #1・#2（単体）。
// すべてローカル時刻のコンストラクタで作る（タイムゾーンに依存しない）。
// 2026-11-29 は日曜、2026-11-30 は月曜。

// 約束した形：countToday(logs, now, dayStartHour = DEFAULT_DAY_START_HOUR): number。
// 実装の前でも型チェック（npm run build は tests/ も見る）が通るように、モジュールから取り出して型を付ける。
type CountToday = (logs: Log[], now: Date, dayStartHour?: number) => number;
const countToday: CountToday = (logs, now, ...rest) =>
  (history as unknown as { countToday: CountToday }).countToday(logs, now, ...rest);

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

const MON = at(2026, 11, 30, 10, 0); // 月曜 10:00

describe('#1 countToday：今日の区切りより後の記録だけを数える', () => {
  it('#1 区切りは初期値の朝4時：月曜3:59 は前日（日曜）扱いで数えず、月曜4:00 は今日として数える', () => {
    expect(countToday([log('a', at(2026, 11, 30, 3, 59))], MON)).toBe(0);
    expect(countToday([log('a', at(2026, 11, 30, 4, 0))], MON)).toBe(1);
    expect(countToday([log('a', at(2026, 11, 29, 23, 0))], MON)).toBe(0);
    expect(
      countToday([log('a', at(2026, 11, 29, 23, 0)), log('b', at(2026, 11, 30, 3, 59)), log('c', at(2026, 11, 30, 4, 0)), log('d', at(2026, 11, 30, 9, 30))], MON),
    ).toBe(2);
  });

  it('#1 dayStartHour を省いたときは 4 を渡したときと同じ数え方', () => {
    const logs = [log('a', at(2026, 11, 30, 3, 59)), log('b', at(2026, 11, 30, 4, 0)), log('c', at(2026, 11, 30, 5, 0))];

    expect(countToday(logs, MON)).toBe(2);
    expect(countToday(logs, MON, 4)).toBe(2);
  });

  it('#1 dayStartHour=6：月曜5:00 は前日扱いで数えず、月曜6:00 は数える（4時区切りなら5:00 も今日）', () => {
    expect(countToday([log('a', at(2026, 11, 30, 5, 0))], MON, 6)).toBe(0);
    expect(countToday([log('a', at(2026, 11, 30, 6, 0))], MON, 6)).toBe(1);
    expect(countToday([log('a', at(2026, 11, 30, 5, 0))], MON, 4)).toBe(1);
  });

  it('#1 dayStartHour=0：日曜23:59 は数えず、月曜0:00 は数える（4時区切りなら0:00 は前日扱い）', () => {
    expect(countToday([log('a', at(2026, 11, 29, 23, 59))], MON, 0)).toBe(0);
    expect(countToday([log('a', at(2026, 11, 30, 0, 0))], MON, 0)).toBe(1);
    expect(countToday([log('a', at(2026, 11, 30, 0, 0))], MON, 4)).toBe(0);
  });

  it('#1 月曜3時（区切り4時より前）に見ると、今日はまだ日曜：日曜4:00〜月曜3:00 の記録を数え、日曜3:59 は数えない', () => {
    const now = at(2026, 11, 30, 3, 0);
    const logs = [
      log('a', at(2026, 11, 29, 4, 0)),
      log('b', at(2026, 11, 29, 20, 0)),
      log('c', at(2026, 11, 30, 2, 0)),
      log('d', at(2026, 11, 29, 3, 59)), // 区切り前 → 土曜扱い
    ];

    expect(countToday(logs, now)).toBe(3);
  });
});

describe('#2 countToday：単発・またやるの両方を数える', () => {
  it('#2 今日の単発・またやる（5分・時間ありとも）をすべて数える', () => {
    const logs = [
      log('a', at(2026, 11, 30, 7, 0), { kind: 'once' }),
      log('b', at(2026, 11, 30, 8, 0), { kind: 'repeat' }),
      log('c', at(2026, 11, 30, 9, 0), { kind: 'repeat', size: 'long', minutes: 30 }),
      log('d', at(2026, 11, 30, 9, 30), { kind: 'once', size: 'long', minutes: 360 }),
      log('e', at(2026, 11, 29, 12, 0), { kind: 'repeat' }), // 昨日
    ];

    expect(countToday(logs, MON)).toBe(4);
  });

  it('#2 記録が無ければ 0', () => {
    expect(countToday([], MON)).toBe(0);
    expect(countToday([], MON, 6)).toBe(0);
  });
});
