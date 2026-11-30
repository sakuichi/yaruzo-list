import { describe, it, expect } from 'vitest';
import { parseShareParams } from '../src/domain/shareParams';

// 段階2：共有で渡された引数（?title=&text=&url=）の読み取り（承認済みテスト項目 #6）

describe('#6 共有の引数から {title, url} を作る', () => {
  it('#6 title と、text の中の URL', () => {
    expect(parseShareParams('?title=記事&text=https://example.com/a')).toEqual({ title: '記事', url: 'https://example.com/a' });
  });

  it('#6 text の「文字 URL」は、URL を除いた残りがタイトルになる', () => {
    expect(parseShareParams('?text=見て https://example.com/b')).toEqual({ title: '見て', url: 'https://example.com/b' });
  });

  it('#6 url 引数だけなら、URL を仮のタイトルにする', () => {
    expect(parseShareParams('?url=https://example.com/c')).toEqual({ title: 'https://example.com/c', url: 'https://example.com/c' });
  });

  it('#6 http の URL も使える', () => {
    expect(parseShareParams('?title=古いページ&url=http://example.com/h')).toEqual({ title: '古いページ', url: 'http://example.com/h' });
  });

  it('#6 url 引数が http(s) なら、text の中の URL よりも url 引数を使う', () => {
    expect(parseShareParams('?title=記事&text=説明 https://example.com/x&url=https://example.com/y')).toEqual({
      title: '記事',
      url: 'https://example.com/y',
    });
  });

  it('#6 先頭の ? が無くても読める', () => {
    expect(parseShareParams('title=記事&url=https://example.com/c')).toEqual({ title: '記事', url: 'https://example.com/c' });
  });

  it('#6 title の前後の空白は除く', () => {
    expect(parseShareParams('?title=%20%20記事%20&url=https://example.com/c')).toEqual({ title: '記事', url: 'https://example.com/c' });
  });

  it('#6 パーセントエンコードされた値を元に戻して読む', () => {
    expect(parseShareParams('?title=%E8%A8%98%E4%BA%8B&url=https%3A%2F%2Fexample.com%2Fa%3Fq%3D1')).toEqual({
      title: '記事',
      url: 'https://example.com/a?q=1',
    });
  });

  it('#6 URL の無い text は、そのままタイトルになり、url は付かない', () => {
    const r = parseShareParams('?text=牛乳を買う');
    expect(r).toEqual({ title: '牛乳を買う' });
    expect(r?.url).toBeUndefined();
  });
});

describe('#6 javascript: などは URL にしない', () => {
  it('#6 url が javascript: なら URL は付けず、title だけ使う', () => {
    const r = parseShareParams('?title=メモ&url=javascript:alert(1)');
    expect(r).toEqual({ title: 'メモ' });
    expect(r?.url).toBeUndefined();
  });

  it('#6 url が javascript: でも、text の中に http(s) の URL があればそれを使う', () => {
    expect(parseShareParams('?url=javascript:alert(1)&text=https://example.com/d')).toEqual({
      title: 'https://example.com/d',
      url: 'https://example.com/d',
    });
  });

  it('#6 url が javascript: だけなら null（タイトルにする文字も無い）', () => {
    expect(parseShareParams('?url=javascript:alert(1)')).toBeNull();
  });
});

describe('#6 何も渡されていなければ null（何もしない）', () => {
  it.each([
    ['空文字', ''],
    ['? だけ', '?'],
    ['関係ない引数だけ', '?foo=1'],
    ['3つとも空', '?title=&text=&url='],
    ['空白だけ', '?title=%20%20&text=%20'],
  ])('#6 %s（%s）なら null', (_label, search) => {
    expect(parseShareParams(search)).toBeNull();
  });
});
