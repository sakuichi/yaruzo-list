import { describe, it, expect } from 'vitest';
import { CARD_MAX_LINES, cardContent } from '../src/domain/shareCard';
import { shareLine, type ShareRow } from '../src/domain/shareText';
import { formatTotal } from '../src/domain/trip';

// 設計 21：段階8-2b 画像カードでシェア（要件 S-6。決めごと F〜I は案1）。
// 承認済みテスト項目 #1〜#3（単体。画像カードに載せる中身 cardContent）。
// 描くこと（canvas → PNG）は happy-dom に canvas が無いため、E2E（e2e/share-card.spec.ts）で確かめる。

const FOOTER = 'やるぞリスト　https://sakuichi.github.io/yaruzo-list/';

function row(over: Partial<ShareRow> & { key: string; title: string }): ShareRow {
  return { kind: 'repeat', area: 'private', count: 1, checked: true, photoIds: [], ...over };
}

/** ✓の付いた行を n 行（「やったこと1」〜） */
const checkedRows = (n: number): ShareRow[] => Array.from({ length: n }, (_, i) => row({ key: `item:c${i + 1}`, title: `やったこと${i + 1}` }));
/** checkedRows(n) を描いたときの lines（先頭 k 行） */
const linesOf = (k: number) => Array.from({ length: k }, (_, i) => ({ text: `↻ やったこと${i + 1}`, area: 'private' }));

// ---- #1 title・date・lines・more ----

describe('#1 cardContent：title・date・lines・more', () => {
  it('#1 CARD_MAX_LINES は 8', () => {
    expect(CARD_MAX_LINES).toBe(8);
  });

  it('#1 title は「今日やったこと」、date は 2026-12-01 → 2026/12/1（月・日はゼロ埋めなし）', () => {
    const c = cardContent([row({ key: 'item:a', title: '本を読む' })], '2026-12-01', 0, 0);

    expect(c.title).toBe('今日やったこと');
    expect(c.date).toBe('2026/12/1');
  });

  it('#1 date は 2027-01-05 → 2027/1/5', () => {
    expect(cardContent([row({ key: 'item:a', title: '本を読む' })], '2027-01-05', 0, 0).date).toBe('2027/1/5');
  });

  it('#1 lines は✓の付いた行だけ・並びのまま。text は shareLine と同じ文字（✓ 〜／↻ 〜 ×2）、area は行の分野', () => {
    const rows: ShareRow[] = [
      row({ key: 'item:b', title: 'ストレッチ', kind: 'repeat', count: 2 }),
      row({ key: 'item:w', title: '資料を作る', kind: 'once', area: 'work' }),
      row({ key: 'item:x', title: '病院に行く', checked: false }),
      row({ key: 'item:a', title: '本を読む', kind: 'once' }),
      row({ key: 'item:w2', title: '会議の準備', area: 'work', checked: false }),
      row({ key: 'avoid:v1', title: '間食', kind: 'avoid', area: 'avoid' }),
    ];

    const c = cardContent(rows, '2026-12-01', 0, 0);

    expect(c.lines).toEqual([
      { text: '↻ ストレッチ ×2', area: 'private' },
      { text: '✓ 資料を作る', area: 'work' },
      { text: '✓ 本を読む', area: 'private' },
      { text: '− 間食（しなかった）', area: 'avoid' },
    ]);
    expect(c.lines.map((l) => l.text)).toEqual(rows.filter((r) => r.checked).map(shareLine));
  });

  it('#1 行が0行なら lines は []・more は 0', () => {
    const c = cardContent([], '2026-12-01', 0, 0);

    expect(c.lines).toEqual([]);
    expect(c.more).toBe(0);
  });

  it('#1 ✓の行が8行なら8行とも lines に入り、more は 0', () => {
    const c = cardContent(checkedRows(8), '2026-12-01', 0, 0);

    expect(c.lines).toEqual(linesOf(8));
    expect(c.more).toBe(0);
  });

  it('#1 ✓の行が9行なら lines は先頭8行、more は 1', () => {
    const c = cardContent(checkedRows(9), '2026-12-01', 0, 0);

    expect(c.lines).toEqual(linesOf(8));
    expect(c.more).toBe(1);
  });

  it('#1 ✓の行が12行なら lines は先頭8行、more は 4', () => {
    const c = cardContent(checkedRows(12), '2026-12-01', 0, 0);

    expect(c.lines).toEqual(linesOf(8));
    expect(c.more).toBe(4);
  });

  it('#1 ✓の無い行は more に数えない（✓8行＋未チェック5行なら more は 0）', () => {
    const unchecked = Array.from({ length: 5 }, (_, i) => row({ key: `item:u${i + 1}`, title: `やらなかった${i + 1}`, checked: false }));
    // 未チェックの行を先頭・あいだ・最後に混ぜる
    const rows = [unchecked[0], ...checkedRows(4), unchecked[1], unchecked[2], ...checkedRows(8).slice(4), unchecked[3], unchecked[4]];

    const c = cardContent(rows, '2026-12-01', 0, 0);

    expect(c.lines).toEqual(linesOf(8));
    expect(c.more).toBe(0);
  });

  it('#1 ✓9行＋未チェック3行なら more は 1（未チェックは数えない）', () => {
    const rows = [...checkedRows(9), ...Array.from({ length: 3 }, (_, i) => row({ key: `item:u${i + 1}`, title: `やらなかった${i + 1}`, checked: false }))];

    const c = cardContent(rows, '2026-12-01', 0, 0);

    expect(c.lines).toEqual(linesOf(8));
    expect(c.more).toBe(1);
  });
});

// ---- #2 stats ----

describe('#2 cardContent：stats（今日の積み上げ・連続日数の文）', () => {
  const rows = [row({ key: 'item:a', title: '本を読む' })];
  const stats = (min: number, streak: number) => cardContent(rows, '2026-12-01', min, streak).stats;

  it('#2 分も連続も1以上なら「今日 1時間5分・連続3日目」', () => {
    expect(stats(65, 3)).toBe('今日 1時間5分・連続3日目');
  });

  it('#2 今日の分が0なら「連続3日目」だけ', () => {
    expect(stats(0, 3)).toBe('連続3日目');
  });

  it('#2 連続が0なら「今日 45分」だけ', () => {
    expect(stats(45, 0)).toBe('今日 45分');
  });

  it('#2 両方0なら空文字', () => {
    expect(stats(0, 0)).toBe('');
  });

  it.each([
    [45, '今日 45分・連続1日目'],
    [60, '今日 1時間・連続1日目'],
    [65, '今日 1時間5分・連続1日目'],
    [125, '今日 2時間5分・連続1日目'],
  ])('#2 分の書き方は formatTotal と同じ（%i分 → %s）', (min, expected) => {
    expect(stats(min, 1)).toBe(expected);
    expect(stats(min, 1)).toBe(`今日 ${formatTotal(min)}・連続1日目`);
  });
});

// ---- #3 footer・受け取った行を変えない・やらないことの行 ----

describe('#3 cardContent：footer・受け取った行を変えない・やらないことの行', () => {
  it('#3 footer は「やるぞリスト　https://sakuichi.github.io/yaruzo-list/」（間は全角スペース1つ）', () => {
    expect(cardContent([row({ key: 'item:a', title: '本を読む' })], '2026-12-01', 0, 0).footer).toBe(FOOTER);
  });

  it('#3 受け取った行を変えない（✓の有無・写真・noShare・9行を超える行があっても）', () => {
    const rows: ShareRow[] = [
      ...checkedRows(9),
      row({ key: 'item:p', title: '散歩する', photoIds: ['p1', 'p2'] }),
      row({ key: 'item:n', title: '病院に行く', checked: false, noShare: true }),
      row({ key: 'avoid:v1', title: '二度寝', kind: 'avoid', area: 'avoid' }),
    ];
    const before = JSON.parse(JSON.stringify(rows));

    cardContent(rows, '2026-12-01', 65, 3);

    expect(rows).toEqual(before);
  });

  it('#3 やらないことの行は「− 二度寝（しなかった）」・area は avoid。中身全体はこの形', () => {
    const rows: ShareRow[] = [row({ key: 'item:a', title: '本を読む', kind: 'once' }), row({ key: 'avoid:v1', title: '二度寝', kind: 'avoid', area: 'avoid' })];

    expect(cardContent(rows, '2026-12-01', 65, 3)).toEqual({
      title: '今日やったこと',
      date: '2026/12/1',
      lines: [
        { text: '✓ 本を読む', area: 'private' },
        { text: '− 二度寝（しなかった）', area: 'avoid' },
      ],
      more: 0,
      stats: '今日 1時間5分・連続3日目',
      footer: FOOTER,
    });
  });
});
