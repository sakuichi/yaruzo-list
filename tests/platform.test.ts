import { describe, it, expect } from 'vitest';
import { shouldShowInstallGuide } from '../src/domain/platform';

// 段階2：ホーム画面追加の案内を出す端末かの判定（承認済みテスト項目 #9）
// 案内を出すのは「iPhone/iPod/iPad の Safari（iPadOS の Safari を含む）で、ホーム画面から開いていない（standalone === false）」ときだけ。

const UA = {
  iPhoneSafari:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  iPodSafari:
    'Mozilla/5.0 (iPod touch; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.0 Mobile/15E148 Safari/604.1',
  iPadSafari:
    'Mozilla/5.0 (iPad; CPU OS 12_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1 Mobile/15E148 Safari/604.1',
  /** iPadOS の Safari と Mac の Safari は同じ UA（Macintosh）。違いは maxTouchPoints */
  macintoshSafari:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
  iPhoneChrome:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0.6723.90 Mobile/15E148 Safari/604.1',
  iPhoneFirefox:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/132.0 Mobile/15E148 Safari/605.1.15',
  iPhoneEdge:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 EdgiOS/130.0.2849.80 Mobile/15E148 Safari/605.1.15',
  iPhoneLine:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.18.0',
  androidChrome:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
  windowsChrome:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
};

describe('#9 案内を出す（true）', () => {
  it.each([
    ['iPhone の Safari', UA.iPhoneSafari, 5],
    ['iPod の Safari', UA.iPodSafari, 5],
    ['iPad の Safari（古い iOS の UA）', UA.iPadSafari, 5],
    ['iPadOS の Safari（UA が Macintosh で maxTouchPoints > 1）', UA.macintoshSafari, 5],
  ])('#9 %s で、ホーム画面から開いていない（standalone=false）', (_label, userAgent, maxTouchPoints) => {
    expect(shouldShowInstallGuide({ userAgent, maxTouchPoints, standalone: false })).toBe(true);
  });
});

describe('#9 案内を出さない（false）', () => {
  it('#9 iPhone の Safari でも、ホーム画面から開いた（standalone=true）なら出さない', () => {
    expect(shouldShowInstallGuide({ userAgent: UA.iPhoneSafari, maxTouchPoints: 5, standalone: true })).toBe(false);
  });

  it('#9 iPadOS の Safari でも、ホーム画面から開いた（standalone=true）なら出さない', () => {
    expect(shouldShowInstallGuide({ userAgent: UA.macintoshSafari, maxTouchPoints: 5, standalone: true })).toBe(false);
  });

  it('#9 iPhone の Safari の UA でも、standalone が判定できない（undefined）なら出さない', () => {
    expect(shouldShowInstallGuide({ userAgent: UA.iPhoneSafari, maxTouchPoints: 5, standalone: undefined })).toBe(false);
  });

  // standalone=false を渡しても、UA で弾かれることを確かめる
  it.each([
    ['iPhone の Chrome（CriOS）', UA.iPhoneChrome, 5],
    ['iPhone の Firefox（FxiOS）', UA.iPhoneFirefox, 5],
    ['iPhone の Edge（EdgiOS）', UA.iPhoneEdge, 5],
    ['LINE のアプリ内ブラウザ（Line/）', UA.iPhoneLine, 5],
    ['Android の Chrome', UA.androidChrome, 5],
    ['Windows の Chrome', UA.windowsChrome, 0],
    ['Mac の Safari（Macintosh で maxTouchPoints 0）', UA.macintoshSafari, 0],
  ])('#9 %s では出さない', (_label, userAgent, maxTouchPoints) => {
    expect(shouldShowInstallGuide({ userAgent, maxTouchPoints, standalone: false })).toBe(false);
  });

  it.each([
    ['Android の Chrome', UA.androidChrome, 5],
    ['Windows の Chrome', UA.windowsChrome, 0],
  ])('#9 %s（standalone が無い＝undefined）では出さない', (_label, userAgent, maxTouchPoints) => {
    expect(shouldShowInstallGuide({ userAgent, maxTouchPoints, standalone: undefined })).toBe(false);
  });
});
