import { describe, it, expect } from 'vitest';
import { STAMPS, collectedStamps, nextStamp, stampArrived, stampForDay, type Stamp } from '../src/domain/stamps';

// 設計 31章：スタンプの絵柄集め（要件 V-6。決めごとは案1、絵柄ごとに色も変える）。承認済みテスト項目 #1〜#4（単体）。
// 節目は通算の開いた日数。日ごとの絵柄は「1970-01-01 からの日数」n を使い collected[(n * 13) % collected.length]。
// （2026-12-02 ユーザー承認：7 → 13。7 だと7つ集めたときに毎日同じ柄になるため。期待値もそれに合わせて直した）

/** 12種類の並び・名前・節目（設計どおり） */
const EXPECTED: [string, string, number][] = [
  ['me', '芽', 1],
  ['ha', '葉', 3],
  ['hana', '花', 7],
  ['tsuki', '月', 14],
  ['hoshi', '星', 30],
  ['yama', '山', 50],
  ['nami', '波', 75],
  ['kumo', '雲', 100],
  ['kasa', '傘', 150],
  ['neko', '猫', 200],
  ['sakana', '魚', 300],
  ['ocha', 'お茶', 365],
];

const ids = (stamps: Stamp[]): string[] => stamps.map((s) => s.id);
const byId = (id: string): Stamp => STAMPS.find((s) => s.id === id) as Stamp;

/** WCAG の相対輝度（sRGB を直線にして 0.2126R + 0.7152G + 0.0722B） */
function luminance(hex: string): number {
  const ch = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = ch.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** 白地（相対輝度 1）とのコントラスト比 */
const contrastWithWhite = (hex: string): number => (1 + 0.05) / (luminance(hex) + 0.05);

/** 'YYYY-MM-DD' の 1970-01-01 からの日数 */
function dayNumber(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
}

describe('#1 STAMPS：絵柄の一覧', () => {
  it('#1 12種類が、設計の並び・名前・節目で並ぶ', () => {
    expect(STAMPS.map((s) => [s.id, s.name, s.at])).toEqual(EXPECTED);
  });

  it('#1 色はどれも「#」で始まる6桁', () => {
    for (const s of STAMPS) expect(s.color, s.id).toMatch(/^#[0-9a-fA-F]{6}$/);
  });

  it('#1 12色すべて違う（大文字・小文字の違いは同じ色とみなす）', () => {
    expect(new Set(STAMPS.map((s) => s.color.toLowerCase())).size).toBe(12);
  });

  it('#1 どの色も白地とのコントラスト比が 4.5 以上（相対輝度の式で計算）', () => {
    for (const s of STAMPS) expect(contrastWithWhite(s.color), `${s.id} ${s.color}`).toBeGreaterThanOrEqual(4.5);
  });

  it('#1 計算の確かめ：黒は 21、白は 1、#767676 は 4.5 以上・#777777 は 4.5 未満', () => {
    expect(contrastWithWhite('#000000')).toBeCloseTo(21, 5);
    expect(contrastWithWhite('#ffffff')).toBeCloseTo(1, 5);
    expect(contrastWithWhite('#767676')).toBeGreaterThanOrEqual(4.5);
    expect(contrastWithWhite('#777777')).toBeLessThan(4.5);
  });
});

describe('#2 collectedStamps：集めた絵柄（at <= 通算。STAMPS の並び）', () => {
  it('#2 0日 → なし', () => {
    expect(collectedStamps(0)).toEqual([]);
  });

  it('#2 1日 → 芽', () => {
    expect(ids(collectedStamps(1))).toEqual(['me']);
  });

  it('#2 2日 → 芽だけ（葉は3日）', () => {
    expect(ids(collectedStamps(2))).toEqual(['me']);
  });

  it('#2 3日 → 芽・葉', () => {
    expect(ids(collectedStamps(3))).toEqual(['me', 'ha']);
  });

  it('#2 364日 → お茶より前の11種類', () => {
    expect(ids(collectedStamps(364))).toEqual(EXPECTED.slice(0, 11).map(([id]) => id));
  });

  it('#2 365日 → 12種類すべて', () => {
    expect(ids(collectedStamps(365))).toEqual(EXPECTED.map(([id]) => id));
  });

  it('#2 1000日 → 12種類すべて（増えない）', () => {
    expect(ids(collectedStamps(1000))).toEqual(EXPECTED.map(([id]) => id));
  });

  it('#2 返す絵柄は STAMPS と同じ中身（名前・節目・色）', () => {
    expect(collectedStamps(3)).toEqual([byId('me'), byId('ha')]);
  });
});

describe('#2 nextStamp：次の絵柄と、あと何日', () => {
  it('#2 0日 → 芽・あと1日', () => {
    expect(nextStamp(0)).toEqual({ stamp: byId('me'), remaining: 1 });
  });

  it('#2 1日 → 葉・あと2日', () => {
    expect(nextStamp(1)).toEqual({ stamp: byId('ha'), remaining: 2 });
  });

  it('#2 42日 → 山・あと8日', () => {
    expect(nextStamp(42)).toEqual({ stamp: byId('yama'), remaining: 8 });
  });

  it('#2 365日（全部集めた） → null', () => {
    expect(nextStamp(365)).toBeNull();
  });
});

describe('#3 stampForDay：日ごとの絵柄', () => {
  const three = (): Stamp[] => [byId('me'), byId('ha'), byId('hana')];

  it('#3 集めた絵柄が無い → null', () => {
    expect(stampForDay('2026-12-01', [])).toBeNull();
  });

  it('#3 集めた絵柄が1つ → どの日もそれ', () => {
    for (const day of ['1970-01-01', '2026-11-30', '2026-12-01', '2026-12-02']) {
      expect(stampForDay(day, [byId('me')]), day).toEqual(byId('me'));
    }
  });

  it('#3 同じ日・同じ集めた絵柄なら、何度呼んでも同じ', () => {
    const all = collectedStamps(365);
    expect(stampForDay('2026-12-02', all)).toEqual(stampForDay('2026-12-02', all));
    expect(stampForDay('2026-12-02', three())).toEqual(stampForDay('2026-12-02', three()));
  });

  it('#3 決め方の式どおり（3つ集めたとき）：11-30(n=20787) → 芽、12-01(n=20788) → 葉、12-02(n=20789) → 花', () => {
    expect(stampForDay('2026-11-30', three())?.id).toBe('me');
    expect(stampForDay('2026-12-01', three())?.id).toBe('ha');
    expect(stampForDay('2026-12-02', three())?.id).toBe('hana');
  });

  it('#3 決め方の式どおり（12集めたとき）：1970-01-01(n=0) → 芽、1970-01-02(n=1) → 葉（1番目）、11-30 → 月（3番目）、12-02 → 山（5番目）', () => {
    const all = collectedStamps(365);
    expect(stampForDay('1970-01-01', all)?.id).toBe('me');
    expect(stampForDay('1970-01-02', all)?.id).toBe('ha');
    expect(stampForDay('2026-11-30', all)?.id).toBe('tsuki');
    expect(stampForDay('2026-12-02', all)?.id).toBe('yama');
  });

  it('#3 レビューの指摘（2026-12-02）：何種類集めていても（2〜12）、続いた日は柄が変わる（7つのとき毎日同じ柄にならない）', () => {
    for (let len = 2; len <= 12; len++) {
      const collected = STAMPS.slice(0, len);
      const days = ['2026-12-01', '2026-12-02', '2026-12-03'].map((d) => stampForDay(d, collected)?.id);
      expect(days[0], `${len}`).not.toBe(days[1]);
      expect(days[1], `${len}`).not.toBe(days[2]);
    }
  });

  it('#3 決め方の式どおり：2025-12-01〜2027-01-31 の各日（月・年のまたぎを含む）で collected[(n * 13) % 長さ]', () => {
    for (const total of [3, 7, 30, 365]) {
      const collected = collectedStamps(total);
      for (let t = Date.UTC(2025, 11, 1); t <= Date.UTC(2027, 0, 31); t += 86_400_000) {
        const day = new Date(t).toISOString().slice(0, 10);
        expect(stampForDay(day, collected), `${total} ${day}`).toEqual(collected[(dayNumber(day) * 13) % collected.length]);
      }
    }
  });
});

describe('#3 stampArrived：今日届いた絵柄', () => {
  it('#3 2日 → 3日：葉', () => {
    expect(stampArrived(2, 3)).toEqual(byId('ha'));
  });

  it('#3 6日 → 7日：花', () => {
    expect(stampArrived(6, 7)).toEqual(byId('hana'));
  });

  it('#3 7日 → 7日（増えていない）：null', () => {
    expect(stampArrived(7, 7)).toBeNull();
  });

  it('#3 0日 → 3日（芽と葉の2つ）：最後のもの＝葉', () => {
    expect(stampArrived(0, 3)).toEqual(byId('ha'));
  });
});

describe('#4 受け取った配列を変えない', () => {
  it('#4 stampForDay は collected を変えない（凍らせた配列でも動き、中身も並びもそのまま）', () => {
    const collected = [byId('me'), byId('ha'), byId('hana')];
    const before = collected.map((s) => ({ ...s }));
    const frozen = Object.freeze([...collected]) as Stamp[];

    expect(stampForDay('2026-12-01', frozen)?.id).toBe('ha');
    expect(stampForDay('2026-12-01', collected)?.id).toBe('ha');
    expect(collected).toEqual(before);
    expect(ids(collected)).toEqual(['me', 'ha', 'hana']);
  });

  it('#4 collectedStamps・nextStamp・stampArrived を呼んでも STAMPS は変わらない', () => {
    const before = STAMPS.map((s) => ({ ...s }));
    collectedStamps(1000);
    nextStamp(42);
    stampArrived(0, 365);
    expect(STAMPS.map((s) => ({ ...s }))).toEqual(before);
  });
});
