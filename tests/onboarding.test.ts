import { describe, it, expect } from 'vitest';
import { firstScreen, type FirstScreen } from '../src/domain/onboarding';

// 設計 16：段階6 チュートリアル（要件 O-1・O-3・O-5）。承認済みテスト項目 #1（最初に出すものの判定）。
// shared＝共有から開いた／installGuide＝iPhone の Safari でホーム画面追加の案内をまだ見ていない／tutorialDone＝チュートリアル済み

describe('#1 firstScreen：最初に出すもの', () => {
  it('#1 共有から開いた → なし（登録を優先し、チュートリアルは次に開いたとき。O-5）', () => {
    expect(firstScreen({ shared: true, installGuide: false, tutorialDone: false })).toBe('none');
  });

  it('#1 iPhone の Safari で案内がまだ → 案内（案内のあとにチュートリアル。O-1）', () => {
    expect(firstScreen({ shared: false, installGuide: true, tutorialDone: false })).toBe('guide');
  });

  it('#1 チュートリアル済み → なし', () => {
    expect(firstScreen({ shared: false, installGuide: false, tutorialDone: true })).toBe('none');
  });

  it('#1 それ以外（共有でない・案内なし・チュートリアルがまだ）→ チュートリアル（O-3）', () => {
    expect(firstScreen({ shared: false, installGuide: false, tutorialDone: false })).toBe('tutorial');
  });

  // 3つの組み合わせをすべて確かめる（優先順位：共有 → 案内 → チュートリアル）
  it.each<[boolean, boolean, boolean, FirstScreen]>([
    [true, true, true, 'none'],
    [true, true, false, 'none'],
    [true, false, true, 'none'],
    [true, false, false, 'none'],
    [false, true, true, 'guide'],
    [false, true, false, 'guide'],
    [false, false, true, 'none'],
    [false, false, false, 'tutorial'],
  ])('#1 shared=%s・installGuide=%s・tutorialDone=%s → %s', (shared, installGuide, tutorialDone, expected) => {
    expect(firstScreen({ shared, installGuide, tutorialDone })).toBe(expected);
  });
});
