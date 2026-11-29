// 段階1-2 のレビュー指摘の再現テスト（URL の安全な扱い・日本語の中の URL・飛ばした理由）。
import { describe, it, expect } from 'vitest';
import { isLinkableUrl, parseBulkDetailed, splitTitleAndUrl } from '../src/domain/bulkParse';

describe('isLinkableUrl（指摘6）', () => {
  it('http:// と https:// で始まるものだけリンクにできる', () => {
    expect(isLinkableUrl('https://example.com/a')).toBe(true);
    expect(isLinkableUrl('http://example.com/a')).toBe(true);
    expect(isLinkableUrl('HTTPS://EXAMPLE.COM')).toBe(true);
  });

  it('javascript: や data: など、それ以外はリンクにしない', () => {
    expect(isLinkableUrl('javascript:alert(1)')).toBe(false);
    expect(isLinkableUrl('JavaScript:alert(1)')).toBe(false);
    expect(isLinkableUrl('data:text/html,<b>x</b>')).toBe(false);
    expect(isLinkableUrl(' https://example.com')).toBe(false);
    expect(isLinkableUrl('//example.com')).toBe(false);
    expect(isLinkableUrl('')).toBe(false);
    expect(isLinkableUrl(undefined)).toBe(false);
  });
});

describe('日本語の文の中の URL（指摘11）', () => {
  it('空白が無くても、日本語の文字は URL に含めない', () => {
    expect(splitTitleAndUrl('記事https://a.jp/xです').url).toBe('https://a.jp/x');
    expect(splitTitleAndUrl('（https://a.jp/y）を読む').url).toBe('https://a.jp/y');
  });
});

describe('飛ばした理由ごとの件数（指摘10）', () => {
  it('登録済み・入力の中の重複・記号だけの行を分けて数える', () => {
    const existing = [
      { id: 'e1', title: '牛乳を買う', tags: [], area: 'private' as const, size: 'short' as const, active: true, createdAt: '2026-11-01T00:00:00.000Z', when: 'any' as const },
    ];
    const r = parseBulkDetailed('牛乳を買う\n本を返す\n本を返す\n・\nメールを返す', existing);
    expect(r.entries.map((e) => e.title)).toEqual(['本を返す', 'メールを返す']);
    expect(r.skippedRegistered).toBe(1);
    expect(r.skippedDuplicate).toBe(1);
    expect(r.skippedEmpty).toBe(1);
    expect(r.skipped).toBe(3);
  });
});
