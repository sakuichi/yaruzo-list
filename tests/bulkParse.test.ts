import { describe, it, expect } from 'vitest';
import { MAX_BULK_LINES, parseBulk, splitTitleAndUrl } from '../src/domain/bulkParse';
import type { Item } from '../src/domain/types';

// 段階1-2 のテスト（承認済みテスト項目 #5・#6・#7・#8）

function makeItem(id: string, title: string, over: Partial<Item> = {}): Item {
  return {
    id,
    title,
    tags: [],
    area: 'private',
    size: 'short',
    active: true,
    createdAt: new Date(2026, 10, 1, 9, 0, 0).toISOString(),
    when: 'any',
    ...over,
  };
}

const titles = (r: { entries: { title: string }[] }) => r.entries.map((e) => e.title);

describe('splitTitleAndUrl', () => {
  // #7
  it('#7 「タイトル https://…」はタイトルとURLに分ける', () => {
    expect(splitTitleAndUrl('記事 https://example.com/a')).toEqual({ title: '記事', url: 'https://example.com/a' });
  });

  it('#7 http:// でも分けられ、URLが先にあってもよい。タイトルの前後の空白は取り除く', () => {
    expect(splitTitleAndUrl('http://example.com/p?q=1 あとで読む')).toEqual({ title: 'あとで読む', url: 'http://example.com/p?q=1' });
    expect(splitTitleAndUrl('  記事  https://example.com/a  ')).toEqual({ title: '記事', url: 'https://example.com/a' });
  });

  it('#7 URLだけのときは、URLを仮のタイトルにする', () => {
    expect(splitTitleAndUrl('https://example.com/a')).toEqual({ title: 'https://example.com/a', url: 'https://example.com/a' });
    expect(splitTitleAndUrl('  https://example.com/a  ')).toEqual({ title: 'https://example.com/a', url: 'https://example.com/a' });
  });

  it('#7 URLが無いときは、タイトルだけで url は持たない', () => {
    const r = splitTitleAndUrl('  牛乳を買う ');
    expect(r.title).toBe('牛乳を買う');
    expect(r.url).toBeUndefined();
  });
});

describe('parseBulk：1行1項目', () => {
  // #5
  it('#5 1行を1項目にし、各行の前後の空白を取り除く', () => {
    const r = parseBulk('牛乳を買う\n  本を返す  \nメールを返す', []);
    expect(titles(r)).toEqual(['牛乳を買う', '本を返す', 'メールを返す']);
    expect(r.skipped).toBe(0);
    expect(r.lineCount).toBe(3);
    expect(r.tooMany).toBe(false);
  });

  it('#5 改行は \\r\\n でも分ける', () => {
    const r = parseBulk('牛乳を買う\r\n本を返す\r\nメールを返す\r\n', []);
    expect(titles(r)).toEqual(['牛乳を買う', '本を返す', 'メールを返す']);
    expect(r.lineCount).toBe(3);
  });

  it('#5 空の行（空白だけの行も）は無視し、行数にも数えない', () => {
    const r = parseBulk('\n牛乳を買う\n\n   \n本を返す\n\t\n', []);
    expect(titles(r)).toEqual(['牛乳を買う', '本を返す']);
    expect(r.skipped).toBe(0);
    expect(r.lineCount).toBe(2);
  });

  it('#5 全部空なら0件', () => {
    expect(parseBulk('', [])).toEqual({ entries: [], skipped: 0, lineCount: 0, tooMany: false });
    expect(parseBulk('\n  \n\r\n', [])).toEqual({ entries: [], skipped: 0, lineCount: 0, tooMany: false });
  });

  const prefixes = ['・', '-', '*', '•', '□', '☐', '■', '●', '○', '✓', '1.', '1)', '１．', '2.', '10)', '- [ ]', '- [x]'];

  it.each(prefixes)('#5 行頭の記号「%s」を取り除く', (prefix) => {
    const r = parseBulk(`${prefix} 牛乳を買う`, []);
    expect(titles(r)).toEqual(['牛乳を買う']);
    expect(r.lineCount).toBe(1);
  });

  it('#5 記号のあとに空白が無くても取り除く', () => {
    const r = parseBulk('・牛乳を買う\n□本を返す\n1.メールを返す\n-洗濯する', []);
    expect(titles(r)).toEqual(['牛乳を買う', '本を返す', 'メールを返す', '洗濯する']);
  });

  it('#5 行頭の空白のあとにある記号も取り除く', () => {
    const r = parseBulk('   ・ 牛乳を買う\n  - 本を返す', []);
    expect(titles(r)).toEqual(['牛乳を買う', '本を返す']);
  });

  it('#5 行の途中の記号は取り除かない', () => {
    const r = parseBulk('牛乳-パン・卵を買う', []);
    expect(titles(r)).toEqual(['牛乳-パン・卵を買う']);
  });
});

describe('parseBulk：重なりを飛ばす', () => {
  // #6
  const existing: Item[] = [
    makeItem('e1', '牛乳を買う'),
    makeItem('e2', '本を返す', { active: false, lastDoneAt: new Date(2026, 10, 2).toISOString(), lastCompleteKind: 'once' }),
  ];

  it('#6 リストにある有効な項目と同じタイトルの行は飛ばし、飛ばした件数を返す', () => {
    const r = parseBulk('牛乳を買う\nメールを返す', existing);
    expect(titles(r)).toEqual(['メールを返す']);
    expect(r.skipped).toBe(1);
    expect(r.lineCount).toBe(2);
  });

  it('#6 完了済み（active=false）の項目と同じタイトルの行は飛ばさない', () => {
    const r = parseBulk('本を返す', existing);
    expect(titles(r)).toEqual(['本を返す']);
    expect(r.skipped).toBe(0);
  });

  it('#6 入力の中で重なった行は、最初の1行だけ残して飛ばす', () => {
    const r = parseBulk('洗濯する\nメールを返す\n洗濯する\n洗濯する', []);
    expect(titles(r)).toEqual(['洗濯する', 'メールを返す']);
    expect(r.skipped).toBe(2);
    expect(r.lineCount).toBe(4);
  });

  it('#6 記号と空白を取り除いたあとのタイトルで比べる', () => {
    const r = parseBulk('・ 牛乳を買う\n- 洗濯する\n  洗濯する  \n□ 洗濯する', existing);
    expect(titles(r)).toEqual(['洗濯する']);
    expect(r.skipped).toBe(3);
    expect(r.lineCount).toBe(4);
  });

  it('#6 リストとの重なりと入力内の重なりを合わせて数える', () => {
    const r = parseBulk('牛乳を買う\n掃除する\n掃除する\n本を返す\n牛乳を買う', existing);
    expect(titles(r)).toEqual(['掃除する', '本を返す']);
    expect(r.skipped).toBe(3);
    expect(r.lineCount).toBe(5);
  });
});

describe('parseBulk：URLを分ける', () => {
  // #7
  it('#7 「タイトル https://…」の行はタイトルとURLに分け、URLだけの行はURLを仮のタイトルにする', () => {
    const r = parseBulk('記事 https://example.com/a\nhttps://example.com/b\n牛乳を買う', []);
    expect(r.entries).toHaveLength(3);
    expect(r.entries[0]).toEqual({ title: '記事', url: 'https://example.com/a' });
    expect(r.entries[1]).toEqual({ title: 'https://example.com/b', url: 'https://example.com/b' });
    expect(r.entries[2].title).toBe('牛乳を買う');
    expect(r.entries[2].url).toBeUndefined();
  });

  it('#7 行頭の記号を取り除いてから分ける', () => {
    const r = parseBulk('・ 記事 https://example.com/a\n- [ ] https://example.com/b', []);
    expect(r.entries).toEqual([
      { title: '記事', url: 'https://example.com/a' },
      { title: 'https://example.com/b', url: 'https://example.com/b' },
    ]);
  });
});

describe('parseBulk：50行まで', () => {
  // #8
  const lines = (n: number) => Array.from({ length: n }, (_, i) => `項目${i + 1}`);

  it('#8 上限は50行（MAX_BULK_LINES=50）', () => {
    expect(MAX_BULK_LINES).toBe(50);
  });

  it('#8 50行は登録できる（tooMany=false で50件）', () => {
    const r = parseBulk(lines(50).join('\n'), []);
    expect(r.lineCount).toBe(50);
    expect(r.tooMany).toBe(false);
    expect(r.entries).toHaveLength(50);
    expect(r.entries[0].title).toBe('項目1');
    expect(r.entries[49].title).toBe('項目50');
  });

  it('#8 51行は多すぎる（tooMany=true）', () => {
    const r = parseBulk(lines(51).join('\n'), []);
    expect(r.lineCount).toBe(51);
    expect(r.tooMany).toBe(true);
  });

  it('#8 空の行は行数に数えないので、空行を挟んだ50行は多すぎない', () => {
    const r = parseBulk(lines(50).join('\n\n  \n'), []);
    expect(r.lineCount).toBe(50);
    expect(r.tooMany).toBe(false);
  });

  it('#8 飛ばす行も行数に数える（重なりを含む51行は多すぎる）', () => {
    const r = parseBulk([...lines(50), '項目1'].join('\n'), []);
    expect(r.lineCount).toBe(51);
    expect(r.skipped).toBe(1);
    expect(r.tooMany).toBe(true);
  });
});
