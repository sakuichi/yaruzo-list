import { describe, it, expect } from 'vitest';
import { recordThemeLog, themeJourney } from '../src/domain/themes';
import { STORAGE_KEY, loadState } from '../src/state/store';
import type { Theme, ThemeLogEntry } from '../src/domain/types';
import { FakeStorage } from './helpers/fakeStorage';

// テーマの歩み（17章）のレビューの指摘（2026-12-01）を確かめるテスト。
// ① 同じ日に書き換えて元の文字に戻したら、直しは歩みに残らない（「同じ日の書き直しは残さない」の決めごと）
// ② ありえない日付や、始まりが終わりより後の行は、読み込みで捨てる

const D1130 = '2026-11-30';
const D1201 = '2026-12-01';

describe('① 同じ日に書き換えて元に戻したとき', () => {
  it('前の日からあるテーマ A を「A x」にしてから A に戻すと、A の控えは前の日からのまま。終わったテーマは出ない', () => {
    let log: ThemeLogEntry[] = [{ area: 'work', text: 'A', from: D1130 }];
    log = recordThemeLog(log, 'work', ['A'], ['A x'], D1201);
    log = recordThemeLog(log, 'work', ['A x'], ['A'], D1201);

    expect(log).toEqual([{ area: 'work', text: 'A', from: D1130 }]);
    const themes: Theme[] = [{ id: 'w1', area: 'work', text: 'A' }];
    expect(themeJourney(themes, log)).toEqual([{ area: 'work', text: 'A', from: D1130 }]);
  });

  it('この機能より前からのテーマ A（控えなし）を書き換えて同じ日に戻すと、歩みに終わったテーマは残らない', () => {
    let log: ThemeLogEntry[] = [];
    log = recordThemeLog(log, 'private', ['A'], ['A x'], D1201);
    log = recordThemeLog(log, 'private', ['A x'], ['A'], D1201);

    const themes: Theme[] = [{ id: 'p1', area: 'private', text: 'A' }];
    const rows = themeJourney(themes, log);
    expect(rows).toEqual([{ area: 'private', text: 'A' }]);
    expect(rows.some((r) => r.to !== undefined)).toBe(false);
  });

  it('前の日に終わったテーマを今日また書いたときは、前の期間を残したまま、今日からの控えを足す（同じ日の直しではないため）', () => {
    let log: ThemeLogEntry[] = [{ area: 'work', text: 'A', from: '2026-11-01', to: D1130 }];
    log = recordThemeLog(log, 'work', ['B'], ['A'], D1201);

    expect(log).toContainEqual({ area: 'work', text: 'A', from: '2026-11-01', to: D1130 });
    expect(log).toContainEqual({ area: 'work', text: 'A', from: D1201 });
  });
});

describe('② 読み込みで、ありえない日付・逆転した期間の行を捨てる', () => {
  function load(themeLog: unknown[]) {
    const storage = new FakeStorage({
      [STORAGE_KEY]: JSON.stringify({ version: 1, items: [], logs: [], themes: [], themeLog }),
    });
    return loadState(storage, new Date(2026, 11, 1, 12, 0, 0)).themeLog;
  }

  it('ありえない日付（13月・45日・2月30日）の行は捨て、正しい行は残す', () => {
    const good = { area: 'work', text: '正しい行', from: '2026-11-01', to: D1130 };
    expect(
      load([
        { area: 'work', text: '13月', from: '2026-13-01' },
        { area: 'work', text: '45日', to: '2026-11-45' },
        { area: 'private', text: '2月30日', from: '2026-02-30', to: D1201 },
        good,
      ]),
    ).toEqual([good]);
  });

  it('始まりの日が終わりの日より後の行は捨てる。同じ日は残す', () => {
    const sameDay = { area: 'private', text: '同じ日', from: D1130, to: D1130 };
    expect(load([{ area: 'work', text: '逆転', from: D1201, to: D1130 }, sameDay])).toEqual([sameDay]);
  });
});
