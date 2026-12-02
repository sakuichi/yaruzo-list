import { describe, it, expect } from 'vitest';

// 38章 設定画面にバージョンを出す（案1：日時とコミット。2026-12-02 承認）。承認済みテスト項目 #1・#2（単体）。

// 約束した形：src/domain/version.ts の versionLabel(build: { time: string; commit: string } | null): string。
// 実装の前でも型チェック（npm run build は tests/ も見る）が通るように、import.meta.glob で取り込んで型を付ける
// （ファイルが無いうちは空のオブジェクトになり、テストは「未実装」で失敗する）。
type Build = { time: string; commit: string } | null;
type VersionLabel = (build: Build) => string;
const mods = import.meta.glob<{ versionLabel?: VersionLabel }>('../src/domain/version.ts', { eager: true });
const versionLabel: VersionLabel = (build) => {
  const fn = mods['../src/domain/version.ts']?.versionLabel;
  if (typeof fn !== 'function') throw new Error('src/domain/version.ts の versionLabel が無い（未実装）');
  return fn(build);
};

describe('#1 versionLabel：日本時間で「YYYY.MM.DD HH:mm（コミット）」', () => {
  it('#1 約束の例：UTC 13:59 → 日本時間 22:59', () => {
    expect(versionLabel({ time: '2026-12-02T13:59:00Z', commit: '6d4f4ea' })).toBe('2026.12.02 22:59（6d4f4ea）');
  });

  it('#1 UTC 15:00 は日本時間の翌日 00:00（日付・月・年をまたぐ）', () => {
    expect(versionLabel({ time: '2026-12-31T15:00:00Z', commit: 'abc1234' })).toBe('2027.01.01 00:00（abc1234）');
  });

  it('#1 1桁の月・日・時・分は0で埋める', () => {
    // UTC 2027-01-04 23:05 → 日本時間 2027-01-05 08:05
    expect(versionLabel({ time: '2027-01-04T23:05:00Z', commit: '0f1e2d3' })).toBe('2027.01.05 08:05（0f1e2d3）');
    // UTC 2026-02-28 15:01 → 日本時間 2026-03-01 00:01（2月末から3月へ）
    expect(versionLabel({ time: '2026-02-28T15:01:00Z', commit: '0f1e2d3' })).toBe('2026.03.01 00:01（0f1e2d3）');
  });
});

describe('#2 versionLabel：開発中・不明', () => {
  it('#2 build が null（開発中・テスト）→「開発中」', () => {
    expect(versionLabel(null)).toBe('開発中');
  });

  it('#2 commit が空文字 →「不明」', () => {
    expect(versionLabel({ time: '2026-12-02T13:59:00Z', commit: '' })).toBe('2026.12.02 22:59（不明）');
  });

  it('#2 commit が unknown →「不明」', () => {
    expect(versionLabel({ time: '2026-12-02T13:59:00Z', commit: 'unknown' })).toBe('2026.12.02 22:59（不明）');
  });

  it('#2 time が日時として読めない → 日時の部分が「不明」', () => {
    expect(versionLabel({ time: 'not-a-date', commit: '6d4f4ea' })).toBe('不明（6d4f4ea）');
  });
});
