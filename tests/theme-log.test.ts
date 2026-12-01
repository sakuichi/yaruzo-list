import { describe, it, expect } from 'vitest';
import { recordThemeLog, themeJourney } from '../src/domain/themes';
import { createStore } from '../src/state/store';
import type { Theme, ThemeLogEntry } from '../src/domain/types';
import { FakeStorage } from './helpers/fakeStorage';

// 設計 17（A）：テーマの歩み。承認済みテスト項目 #1（書き換え・消す・足す・同じまま・並べ替え／ほかの分野は変わらない／
// 同じ日に書いて直したものは残らない）。recordThemeLog・themeJourney の単体と、日付の区切り（朝4時前は前日）を store 経由で1件。

const D1130 = '2026-11-30';
const D1201 = '2026-12-01';

/** 引数を書き換えていないことを確かめるため、配列も中の行も凍らせる */
function frozen<T extends object>(rows: T[]): T[] {
  return Object.freeze(rows.map((r) => Object.freeze({ ...r }))) as T[];
}

describe('#1 recordThemeLog：書き換え・消す・足す・同じまま・並べ替え', () => {
  it('#1 書き換え：前の文字の控えに to=今日が入り、新しい文字が from=今日で末尾に足される', () => {
    const log: ThemeLogEntry[] = [{ area: 'work', text: '後輩が頼れる存在になる', from: D1130 }];

    const next = recordThemeLog(log, 'work', ['後輩が頼れる存在になる'], ['定時で帰る'], D1201);

    expect(next).toEqual([
      { area: 'work', text: '後輩が頼れる存在になる', from: D1130, to: D1201 },
      { area: 'work', text: '定時で帰る', from: D1201 },
    ]);
  });

  it('#1 消す：消した文字の控えにだけ to=今日が入り、残した文字の控えは変わらない', () => {
    const log: ThemeLogEntry[] = [
      { area: 'work', text: '後輩が頼れる存在になる', from: D1130 },
      { area: 'work', text: '定時で帰る', from: D1130 },
    ];

    const next = recordThemeLog(log, 'work', ['後輩が頼れる存在になる', '定時で帰る'], ['後輩が頼れる存在になる'], D1201);

    expect(next).toEqual([
      { area: 'work', text: '後輩が頼れる存在になる', from: D1130 },
      { area: 'work', text: '定時で帰る', from: D1130, to: D1201 },
    ]);
  });

  it('#1 消す（控えが無い＝この機能より前からのテーマ）：from なしで to=今日の行が末尾に足される', () => {
    const log: ThemeLogEntry[] = [{ area: 'work', text: '定時で帰る', from: D1130 }];

    const next = recordThemeLog(log, 'work', ['後輩が頼れる存在になる', '定時で帰る'], ['定時で帰る'], D1201);

    expect(next).toEqual([
      { area: 'work', text: '定時で帰る', from: D1130 },
      { area: 'work', text: '後輩が頼れる存在になる', to: D1201 },
    ]);
    expect('from' in next[1]).toBe(false);
  });

  it('#1 消す：to のある（もう終わった）同じ文字の行は控えとして扱わず、to の無い控えにだけ to=今日が入る', () => {
    const log: ThemeLogEntry[] = [
      { area: 'work', text: '定時で帰る', from: '2026-10-01', to: '2026-10-20' },
      { area: 'work', text: '定時で帰る', from: '2026-11-10' },
    ];

    const next = recordThemeLog(log, 'work', ['定時で帰る'], [], D1201);

    expect(next).toEqual([
      { area: 'work', text: '定時で帰る', from: '2026-10-01', to: '2026-10-20' },
      { area: 'work', text: '定時で帰る', from: '2026-11-10', to: D1201 },
    ]);
  });

  it('#1 足す：新しい文字だけが from=今日で末尾に足される（書いた順）', () => {
    const log: ThemeLogEntry[] = [{ area: 'work', text: '後輩が頼れる存在になる', from: D1130 }];

    const next = recordThemeLog(log, 'work', ['後輩が頼れる存在になる'], ['後輩が頼れる存在になる', '定時で帰る', '英語で会議'], D1201);

    expect(next).toEqual([
      { area: 'work', text: '後輩が頼れる存在になる', from: D1130 },
      { area: 'work', text: '定時で帰る', from: D1201 },
      { area: 'work', text: '英語で会議', from: D1201 },
    ]);
  });

  it('#1 足す（空から）：すべて from=今日で足される', () => {
    expect(recordThemeLog([], 'private', [], ['毎日歩く', '本を月2冊'], D1130)).toEqual([
      { area: 'private', text: '毎日歩く', from: D1130 },
      { area: 'private', text: '本を月2冊', from: D1130 },
    ]);
  });

  it('#1 書き換え（控えが無い前の文字）：to=今日の行（from なし）と、新しい文字の from=今日の行が1件ずつ足される', () => {
    const next = recordThemeLog([], 'work', ['後輩が頼れる存在になる'], ['定時で帰る'], D1201);

    expect(next).toHaveLength(2);
    expect(next).toContainEqual({ area: 'work', text: '後輩が頼れる存在になる', to: D1201 });
    expect(next).toContainEqual({ area: 'work', text: '定時で帰る', from: D1201 });
  });

  it('#1 同じまま：歩みは変わらない', () => {
    const log: ThemeLogEntry[] = [
      { area: 'work', text: '後輩が頼れる存在になる', from: D1130 },
      { area: 'work', text: '定時で帰る', from: D1130 },
    ];

    const next = recordThemeLog(log, 'work', ['後輩が頼れる存在になる', '定時で帰る'], ['後輩が頼れる存在になる', '定時で帰る'], D1201);

    expect(next).toEqual([
      { area: 'work', text: '後輩が頼れる存在になる', from: D1130 },
      { area: 'work', text: '定時で帰る', from: D1130 },
    ]);
  });

  it('#1 同じまま（控えが無いテーマ）：何も足さない', () => {
    expect(recordThemeLog([], 'work', ['定時で帰る'], ['定時で帰る'], D1201)).toEqual([]);
  });

  it('#1 並べ替えだけ：歩みは変わらない', () => {
    const log: ThemeLogEntry[] = [
      { area: 'work', text: '後輩が頼れる存在になる', from: D1130 },
      { area: 'work', text: '定時で帰る', from: D1130 },
      { area: 'work', text: '英語で会議', from: D1130 },
    ];

    const next = recordThemeLog(
      log,
      'work',
      ['後輩が頼れる存在になる', '定時で帰る', '英語で会議'],
      ['英語で会議', '後輩が頼れる存在になる', '定時で帰る'],
      D1201,
    );

    expect(next).toEqual([
      { area: 'work', text: '後輩が頼れる存在になる', from: D1130 },
      { area: 'work', text: '定時で帰る', from: D1130 },
      { area: 'work', text: '英語で会議', from: D1130 },
    ]);
  });
});

describe('#1 recordThemeLog：ほかの分野は変わらない', () => {
  it('#1 仕事を書き換えても、プライベートの行（同じ文字の控えも）は変わらない', () => {
    const log: ThemeLogEntry[] = [
      { area: 'private', text: '早く寝る', from: '2026-11-01', to: '2026-11-15' },
      { area: 'private', text: '定時で帰る', from: '2026-11-20' },
      { area: 'work', text: '定時で帰る', from: D1130 },
      { area: 'private', text: '毎日歩く', from: '2026-11-20' },
    ];

    const next = recordThemeLog(log, 'work', ['定時で帰る'], ['英語で会議'], D1201);

    expect(next).toEqual([
      { area: 'private', text: '早く寝る', from: '2026-11-01', to: '2026-11-15' },
      { area: 'private', text: '定時で帰る', from: '2026-11-20' },
      { area: 'work', text: '定時で帰る', from: D1130, to: D1201 },
      { area: 'private', text: '毎日歩く', from: '2026-11-20' },
      { area: 'work', text: '英語で会議', from: D1201 },
    ]);
  });

  it('#1 プライベートで消した文字と同じ文字の仕事の控えには、to が入らない', () => {
    const log: ThemeLogEntry[] = [{ area: 'work', text: '早く寝る', from: D1130 }];

    const next = recordThemeLog(log, 'private', ['早く寝る'], [], D1201);

    expect(next).toEqual([
      { area: 'work', text: '早く寝る', from: D1130 },
      { area: 'private', text: '早く寝る', to: D1201 },
    ]);
  });
});

describe('#1 recordThemeLog：同じ日に書いて直したものは残らない', () => {
  it('#1 今日書いたテーマを今日書き直すと、前の控えは取り除かれ、新しい文字の控えだけが残る', () => {
    const log: ThemeLogEntry[] = [{ area: 'work', text: '定時に帰る', from: D1201 }];

    const next = recordThemeLog(log, 'work', ['定時に帰る'], ['定時で帰る'], D1201);

    expect(next).toEqual([{ area: 'work', text: '定時で帰る', from: D1201 }]);
  });

  it('#1 今日書いたテーマを今日消すと、控えごと無くなる（ほかの行はそのまま）', () => {
    const log: ThemeLogEntry[] = [
      { area: 'work', text: '後輩が頼れる存在になる', from: D1130 },
      { area: 'work', text: '書き間違い', from: D1201 },
      { area: 'private', text: '毎日歩く', from: D1130 },
    ];

    const next = recordThemeLog(log, 'work', ['後輩が頼れる存在になる', '書き間違い'], ['後輩が頼れる存在になる'], D1201);

    expect(next).toEqual([
      { area: 'work', text: '後輩が頼れる存在になる', from: D1130 },
      { area: 'private', text: '毎日歩く', from: D1130 },
    ]);
  });

  it('#1 前の日からのテーマは、同じ日に何度直しても to=今日で残る（その日に書いて直したものだけが消える）', () => {
    let log: ThemeLogEntry[] = [{ area: 'work', text: '後輩が頼れる存在になる', from: D1130 }];
    log = recordThemeLog(log, 'work', ['後輩が頼れる存在になる'], ['定時に帰る'], D1201);
    log = recordThemeLog(log, 'work', ['定時に帰る'], ['定時で帰る'], D1201);

    expect(log).toEqual([
      { area: 'work', text: '後輩が頼れる存在になる', from: D1130, to: D1201 },
      { area: 'work', text: '定時で帰る', from: D1201 },
    ]);
  });
});

describe('#1 recordThemeLog：引数を書き換えない', () => {
  it('#1 書き換え・消す・足すをしても、渡した log・beforeTexts・afterTexts は変わらない', () => {
    const rows: ThemeLogEntry[] = [
      { area: 'work', text: '後輩が頼れる存在になる', from: D1130 },
      { area: 'work', text: '定時で帰る', from: D1130 },
      { area: 'private', text: '毎日歩く', from: D1130 },
    ];
    const snapshot = JSON.parse(JSON.stringify(rows));
    const log = frozen(rows);
    const before = Object.freeze(['後輩が頼れる存在になる', '定時で帰る']) as string[];
    const after = Object.freeze(['定時で帰る', '英語で会議']) as string[];

    const next = recordThemeLog(log, 'work', before, after, D1201);

    expect(next).toEqual([
      { area: 'work', text: '後輩が頼れる存在になる', from: D1130, to: D1201 },
      { area: 'work', text: '定時で帰る', from: D1130 },
      { area: 'private', text: '毎日歩く', from: D1130 },
      { area: 'work', text: '英語で会議', from: D1201 },
    ]);
    expect(log).toEqual(snapshot);
    expect(before).toEqual(['後輩が頼れる存在になる', '定時で帰る']);
    expect(after).toEqual(['定時で帰る', '英語で会議']);
  });
});

describe('#1 themeJourney：振り返りに並べる行', () => {
  const theme = (id: string, area: Theme['area'], text: string): Theme => ({ id, area, text });

  it('#1 今のテーマが先頭（仕事→プライベート、各分野は themes の並び）。from は to の無い控えから、控えが無ければ from なし', () => {
    const themes = [
      theme('p1', 'private', '毎日歩く'),
      theme('w1', 'work', '後輩が頼れる存在になる'),
      theme('p2', 'private', '本を月2冊'),
      theme('w2', 'work', '定時で帰る'),
    ];
    const log: ThemeLogEntry[] = [
      { area: 'private', text: '本を月2冊', from: '2026-11-15' },
      { area: 'work', text: '定時で帰る', from: '2026-11-28' },
      { area: 'private', text: '毎日歩く', from: '2026-11-20' },
    ];

    const rows = themeJourney(themes, log);

    expect(rows).toEqual([
      { area: 'work', text: '後輩が頼れる存在になる' },
      { area: 'work', text: '定時で帰る', from: '2026-11-28' },
      { area: 'private', text: '毎日歩く', from: '2026-11-20' },
      { area: 'private', text: '本を月2冊', from: '2026-11-15' },
    ]);
    expect('from' in rows[0]).toBe(false);
    for (const r of rows) expect(r.to).toBeUndefined();
  });

  it('#1 今のテーマのあとに、終わったもの（to あり）を to の新しい順、同じ to なら from の新しい順（from なしは古い扱い）で並べる', () => {
    const log: ThemeLogEntry[] = [
      { area: 'work', text: '資格を取る', from: '2026-10-01', to: '2026-10-15' },
      { area: 'private', text: '早く寝る', to: D1201 },
      { area: 'work', text: '朝型にする', from: '2026-11-01', to: '2026-11-20' },
      { area: 'private', text: '毎日歩く', from: '2026-11-10', to: D1201 },
      { area: 'work', text: '英語で会議', from: '2026-11-25', to: D1201 },
      { area: 'work', text: '定時で帰る', from: D1201 },
    ];

    expect(themeJourney([theme('w1', 'work', '定時で帰る')], log)).toEqual([
      { area: 'work', text: '定時で帰る', from: D1201 },
      { area: 'work', text: '英語で会議', from: '2026-11-25', to: D1201 },
      { area: 'private', text: '毎日歩く', from: '2026-11-10', to: D1201 },
      { area: 'private', text: '早く寝る', to: D1201 },
      { area: 'work', text: '朝型にする', from: '2026-11-01', to: '2026-11-20' },
      { area: 'work', text: '資格を取る', from: '2026-10-01', to: '2026-10-15' },
    ]);
  });

  it('#1 to の無い控えで今のテーマに無いものは出さない', () => {
    const log: ThemeLogEntry[] = [
      { area: 'work', text: '消えた控え', from: '2026-11-01' },
      { area: 'work', text: '定時で帰る', from: D1130 },
      { area: 'private', text: '定時で帰る', from: '2026-11-02' },
    ];

    expect(themeJourney([theme('w1', 'work', '定時で帰る')], log)).toEqual([{ area: 'work', text: '定時で帰る', from: D1130 }]);
  });

  it('#1 今のテーマと同じ文字の、前に終わった行は別に出る（今のテーマの from は to の無い控えから）', () => {
    const log: ThemeLogEntry[] = [
      { area: 'work', text: '定時で帰る', from: '2026-10-01', to: '2026-10-20' },
      { area: 'work', text: '定時で帰る', from: '2026-11-10' },
    ];

    expect(themeJourney([theme('w1', 'work', '定時で帰る')], log)).toEqual([
      { area: 'work', text: '定時で帰る', from: '2026-11-10' },
      { area: 'work', text: '定時で帰る', from: '2026-10-01', to: '2026-10-20' },
    ]);
  });

  it('#1 テーマも歩みも無いときは []', () => {
    expect(themeJourney([], [])).toEqual([]);
  });
});

describe('#1 日付の区切り：朝4時前は前日扱い（store 経由）', () => {
  it('#1 2026-12-01 03:30 に setThemes すると、from は前日の 2026-11-30（1日の始まりは初期値の朝4時）', () => {
    let n = 0;
    const store = createStore(new FakeStorage(), { now: () => new Date(2026, 11, 1, 3, 30, 0), newId: () => `id-${++n}` });

    store.dispatch({ type: 'setThemes', area: 'work', texts: ['定時で帰る'] });

    expect(store.getState().themeLog).toEqual([{ area: 'work', text: '定時で帰る', from: '2026-11-30' }]);
  });
});
