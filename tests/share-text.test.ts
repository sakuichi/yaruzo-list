import { describe, it, expect } from 'vitest';
import { SHARE_TAG, SHARE_URL, nextShareWorkOn, shareRows, shareText, type ShareRow } from '../src/domain/shareText';
import { logicalDay } from '../src/domain/day';
import { initialState } from '../src/state/store';
import type { AppState, Avoid, Item, Log, Prefs } from '../src/domain/types';

// 設計 19：段階7 今日やったことのシェア（要件 S-1〜S-5・S-8・A-8・E-15）。
// 承認済みテスト項目 #1（シェア文の形）・#2（今日は1日の区切りで分ける）・#3（最初の✓）・#4（shareWorkOn の次の値）。
// 時刻はローカル時刻のコンストラクタで作る。2026-12-01 は火曜。1日の区切りの初期値は朝4時。

const NOW = new Date(2026, 11, 1, 12, 0, 0);
const at = (d: number, h: number, m = 0): string => new Date(2026, 11, d, h, m, 0).toISOString();
const atNov = (d: number, h: number, m = 0): string => new Date(2026, 10, d, h, m, 0).toISOString();

const FOOTER = `\n\n#やるぞリスト\nhttps://sakuichi.github.io/yaruzo-list/`;

function makeItem(over: Partial<Item> & { id: string; title: string }): Item {
  return {
    tags: [],
    area: 'private',
    size: 'short',
    active: true,
    createdAt: atNov(1, 9),
    when: 'any',
    ...over,
  };
}

let logSeq = 0;
function makeLog(item: { id: string; title: string }, doneAt: string, kind: Log['kind'] = 'once', titleSnapshot = item.title): Log {
  return { id: `l${++logSeq}`, itemId: item.id, titleSnapshot, size: 'short', doneAt, kind };
}

function makeAvoid(over: Partial<Avoid> & { id: string; title: string }): Avoid {
  return { createdAt: atNov(1, 9), days: [], ...over };
}

type ShareState = Pick<AppState, 'items' | 'logs' | 'avoids' | 'prefs'>;

function makeState(over: { items?: Item[]; logs?: Log[]; avoids?: Avoid[]; prefs?: Partial<Prefs> } = {}): ShareState {
  return {
    items: over.items ?? [],
    logs: over.logs ?? [],
    avoids: over.avoids ?? [],
    prefs: { ...initialState().prefs, shareWorkOn: false, ...over.prefs },
  };
}

const row = (over: Partial<ShareRow> & { key: string; title: string }): ShareRow => ({
  kind: 'once',
  area: 'private',
  count: 1,
  checked: true,
  photoIds: [],
  ...over,
});

// ---- 定数 ----

describe('#1 シェア文に付けるハッシュタグと URL', () => {
  it('#1 SHARE_TAG は「#やるぞリスト」、SHARE_URL はアプリの公開 URL', () => {
    expect(SHARE_TAG).toBe('#やるぞリスト');
    expect(SHARE_URL).toBe('https://sakuichi.github.io/yaruzo-list/');
  });
});

// ---- #1 シェア文の形 ----

describe('#1 shareText：シェア文の形', () => {
  it('#1 見出しの日付・✓（完了）・↻（またやる）・×2・やらないこと・空行・ハッシュタグ・URL。末尾に改行なし', () => {
    const rows: ShareRow[] = [
      row({ key: 'item:a', kind: 'once', title: '確定申告の書類を集める' }),
      row({ key: 'item:b', kind: 'repeat', title: 'ストレッチ', count: 2 }),
      row({ key: 'avoid:v1', kind: 'avoid', title: '二度寝', area: 'avoid' }),
    ];

    expect(shareText(rows, '2026-12-01')).toBe(
      '今日やったこと（2026/12/1）\n✓ 確定申告の書類を集める\n↻ ストレッチ ×2\n− 二度寝（しなかった）\n\n#やるぞリスト\nhttps://sakuichi.github.io/yaruzo-list/',
    );
  });

  it('#1 やらないことの印は U+2212（−）、回数の印は U+00D7（×）', () => {
    const text = shareText(
      [row({ key: 'item:b', kind: 'repeat', title: 'ストレッチ', count: 3 }), row({ key: 'avoid:v1', kind: 'avoid', title: '間食', area: 'avoid' })],
      '2026-12-01',
    );
    const lines = text.split('\n');
    expect(lines[1]).toBe('↻ ストレッチ ×3');
    expect(lines[2]).toBe('− 間食（しなかった）');
  });

  it('#1 見出しの日付は年/月/日で、月・日はゼロ埋めしない（2027年1月5日 → 2027/1/5、2026年12月31日 → 2026/12/31。2026-12-01 のユーザーの依頼）', () => {
    const rows = [row({ key: 'item:a', title: '本を読む' })];
    expect(shareText(rows, '2027-01-05')).toBe(`今日やったこと（2027/1/5）\n✓ 本を読む${FOOTER}`);
    expect(shareText(rows, '2026-12-31')).toBe(`今日やったこと（2026/12/31）\n✓ 本を読む${FOOTER}`);
  });

  it('#1 ✓の外れた行（checked: false）は入らない。並びは rows の順のまま', () => {
    const rows: ShareRow[] = [
      row({ key: 'item:a', kind: 'once', title: '確定申告の書類を集める' }),
      row({ key: 'item:b', kind: 'repeat', title: 'ストレッチ', count: 2, checked: false }),
      row({ key: 'item:c', kind: 'once', title: '資料を作る', area: 'work', checked: false }),
      row({ key: 'item:d', kind: 'repeat', title: '散歩する' }),
      row({ key: 'avoid:v1', kind: 'avoid', title: '二度寝', area: 'avoid', checked: false }),
      row({ key: 'avoid:v2', kind: 'avoid', title: '間食', area: 'avoid' }),
    ];

    expect(shareText(rows, '2026-12-01')).toBe(`今日やったこと（2026/12/1）\n✓ 確定申告の書類を集める\n↻ 散歩する\n− 間食（しなかった）${FOOTER}`);
  });

  it('#1 count が1なら ×1 は付けない。単発（✓）でも count が2以上なら ×N が付く', () => {
    const rows: ShareRow[] = [row({ key: 'item:a', kind: 'once', title: '本を読む', count: 2 }), row({ key: 'item:b', kind: 'repeat', title: '散歩する', count: 1 })];
    expect(shareText(rows, '2026-12-01')).toBe(`今日やったこと（2026/12/1）\n✓ 本を読む ×2\n↻ 散歩する${FOOTER}`);
  });

  it('#1 やらないことには count が2以上でも ×N を付けない', () => {
    const rows: ShareRow[] = [row({ key: 'avoid:v1', kind: 'avoid', title: '二度寝', area: 'avoid', count: 2 })];
    expect(shareText(rows, '2026-12-01')).toBe(`今日やったこと（2026/12/1）\n− 二度寝（しなかった）${FOOTER}`);
  });
});

describe('#1 shareRows → shareText：メモ・タグ・URL・所要時間は入らない。同じ項目は1行にまとまる', () => {
  it('#1 メモ・タグ・URL・所要時間を持つ項目でも、文に出るのは項目の名前だけ', () => {
    const item = makeItem({
      id: 'a',
      title: '部屋の片付け',
      tags: ['家事', '週末'],
      url: 'https://example.com/kataduke',
      memo: '棚の上から\n順番に',
      size: 'long',
      minutes: 45,
    });
    const state = makeState({ items: [item], logs: [{ ...makeLog(item, at(1, 9), 'repeat'), size: 'long', minutes: 45 }] });

    const text = shareText(shareRows(state, NOW), '2026-12-01');

    expect(text).toBe(`今日やったこと（2026/12/1）\n↻ 部屋の片付け${FOOTER}`);
    for (const s of ['家事', '週末', 'example.com', '棚の上から', '順番に', '45']) expect(text).not.toContain(s);
  });

  it('#1 今日同じ項目を2回やると、1行にまとまり「↻ ストレッチ ×2」になる', () => {
    const a = makeItem({ id: 'a', title: '確定申告の書類を集める', active: false, lastCompleteKind: 'once', lastDoneAt: at(1, 8) });
    const b = makeItem({ id: 'b', title: 'ストレッチ', lastCompleteKind: 'repeat', lastDoneAt: at(1, 10) });
    const state = makeState({
      items: [a, b],
      logs: [makeLog(b, at(1, 7), 'repeat'), makeLog(a, at(1, 8), 'once'), makeLog(b, at(1, 10), 'repeat')],
    });

    expect(shareText(shareRows(state, NOW), '2026-12-01')).toBe(`今日やったこと（2026/12/1）\n↻ ストレッチ ×2\n✓ 確定申告の書類を集める${FOOTER}`);
  });
});

describe('#1 shareRows：行のまとめ方（key・count・kind・title・並び）', () => {
  it('#1 項目ごとに1行。key は item:<itemId>、count は今日の記録の数、並びはその項目の今日いちばん早い記録の順（logs の並びではなく doneAt の順）', () => {
    const a = makeItem({ id: 'a', title: '本を読む' });
    const b = makeItem({ id: 'b', title: 'ストレッチ' });
    const c = makeItem({ id: 'c', title: '散歩する' });
    const state = makeState({
      items: [a, b, c],
      logs: [
        makeLog(a, at(1, 11), 'repeat'),
        makeLog(c, at(1, 9), 'repeat'),
        makeLog(b, at(1, 10), 'repeat'),
        makeLog(c, at(1, 11, 30), 'repeat'),
        makeLog(b, at(1, 6), 'repeat'),
        makeLog(b, at(1, 11, 45), 'repeat'),
      ],
    });

    expect(shareRows(state, NOW)).toEqual([
      { key: 'item:b', kind: 'repeat', title: 'ストレッチ', area: 'private', count: 3, checked: true, photoIds: [] },
      { key: 'item:c', kind: 'repeat', title: '散歩する', area: 'private', count: 2, checked: true, photoIds: [] },
      { key: 'item:a', kind: 'repeat', title: '本を読む', area: 'private', count: 1, checked: true, photoIds: [] },
    ]);
  });

  it('#1 kind はその項目の今日いちばん遅い記録の kind（またやる → 完了 なら once、完了 → またやる なら repeat）', () => {
    const a = makeItem({ id: 'a', title: '本を読む', active: false });
    const b = makeItem({ id: 'b', title: '散歩する' });
    const state = makeState({
      items: [a, b],
      logs: [makeLog(a, at(1, 7), 'repeat'), makeLog(b, at(1, 8), 'once'), makeLog(a, at(1, 9), 'once'), makeLog(b, at(1, 10), 'repeat')],
    });

    expect(shareRows(state, NOW)).toEqual([
      { key: 'item:a', kind: 'once', title: '本を読む', area: 'private', count: 2, checked: true, photoIds: [] },
      { key: 'item:b', kind: 'repeat', title: '散歩する', area: 'private', count: 2, checked: true, photoIds: [] },
    ]);
  });

  it('#1 title は今の項目の名前（記録のあとで名前を変えていても、記録の titleSnapshot ではなく今の名前）', () => {
    const a = makeItem({ id: 'a', title: '文庫を読む' });
    const state = makeState({ items: [a], logs: [makeLog(a, at(1, 9), 'repeat', '本を読む')] });

    expect(shareRows(state, NOW)).toEqual([{ key: 'item:a', kind: 'repeat', title: '文庫を読む', area: 'private', count: 1, checked: true, photoIds: [] }]);
  });

  it('#1 削除した項目は、いちばん遅い記録の titleSnapshot で出し、分野は private、✓は外れる（2026-12-01 承認：仕事だったかもしれないため）', () => {
    const gone = { id: 'x', title: '' };
    const state = makeState({
      items: [],
      logs: [makeLog(gone, at(1, 7), 'repeat', '古い名前'), makeLog(gone, at(1, 9), 'once', '新しい名前')],
    });

    expect(shareRows(state, NOW)).toEqual([{ key: 'item:x', kind: 'once', title: '新しい名前', area: 'private', count: 2, checked: false, photoIds: [] }]);
  });

  it('#1 今日の記録もやらないことも無ければ空の配列', () => {
    const a = makeItem({ id: 'a', title: '本を読む' });
    const state = makeState({ items: [a], logs: [makeLog(a, atNov(30, 9))], avoids: [makeAvoid({ id: 'v1', title: '二度寝', days: ['2026-11-30'] })] });
    expect(shareRows(state, NOW)).toEqual([]);
  });
});

// ---- #2 「今日」は1日の区切りで分ける ----

describe('#2 「今日」は1日の区切り（prefs.dayStartHour）で分ける', () => {
  const a = makeItem({ id: 'a', title: '夜ふかしして読む' });
  const b = makeItem({ id: 'b', title: '朝の散歩' });
  const c = makeItem({ id: 'c', title: '昼の片付け' });

  it('#2 初期値（朝4時）：今日の朝4時より前の記録は前の日なので入らない。4時ちょうどからは入る', () => {
    const state = makeState({
      items: [a, b, c],
      logs: [makeLog(a, at(1, 3, 59), 'repeat'), makeLog(b, at(1, 4, 0), 'repeat'), makeLog(c, at(1, 11), 'repeat'), makeLog(c, atNov(30, 23), 'repeat')],
      prefs: { dayStartHour: 4 },
    });

    expect(shareRows(state, NOW)).toEqual([
      { key: 'item:b', kind: 'repeat', title: '朝の散歩', area: 'private', count: 1, checked: true, photoIds: [] },
      { key: 'item:c', kind: 'repeat', title: '昼の片付け', area: 'private', count: 1, checked: true, photoIds: [] },
    ]);
  });

  it('#2 夜中（12/2 の2時）に開くと、まだ 12/1 の続き。12/1 の朝4時以降と 12/2 の2時前の記録が入り、見出しは 12/1', () => {
    const lateNight = new Date(2026, 11, 2, 2, 0, 0);
    const state = makeState({
      items: [a, b, c],
      logs: [makeLog(c, at(1, 3, 0), 'repeat'), makeLog(b, at(1, 9), 'repeat'), makeLog(a, at(2, 1, 30), 'repeat')],
      avoids: [makeAvoid({ id: 'v1', title: '二度寝', days: ['2026-12-01'], share: true }), makeAvoid({ id: 'v2', title: '間食', days: ['2026-12-02'], share: true })],
      prefs: { dayStartHour: 4 },
    });

    const rows = shareRows(state, lateNight);

    expect(rows.map((r) => r.key)).toEqual(['item:b', 'item:a', 'avoid:v1']);
    expect(shareText(rows, logicalDay(lateNight, state.prefs.dayStartHour))).toBe(
      `今日やったこと（2026/12/1）\n↻ 朝の散歩\n↻ 夜ふかしして読む\n− 二度寝（しなかった）${FOOTER}`,
    );
  });

  it('#2 区切りを0時にした設定：12/1 の0時30分の記録は今日に入り、11/30 の23時は入らない', () => {
    const state = makeState({
      items: [a, b],
      logs: [makeLog(b, atNov(30, 23), 'repeat'), makeLog(a, at(1, 0, 30), 'repeat')],
      prefs: { dayStartHour: 0 },
    });

    expect(shareRows(state, NOW).map((r) => r.key)).toEqual(['item:a']);
  });

  it('#2 区切りを朝6時にした設定：12/1 の5時は前の日なので入らず、6時は入る', () => {
    const state = makeState({
      items: [a, b],
      logs: [makeLog(a, at(1, 5, 0), 'repeat'), makeLog(b, at(1, 6, 0), 'repeat')],
      prefs: { dayStartHour: 6 },
    });

    expect(shareRows(state, NOW).map((r) => r.key)).toEqual(['item:b']);
  });

  it('#2 区切りを朝6時にした設定で、12/2 の5時に開くと 12/1 の扱い。やらないことも 12/1 の印のものが入る', () => {
    const early = new Date(2026, 11, 2, 5, 0, 0);
    const state = makeState({
      items: [a, b],
      logs: [makeLog(a, at(1, 5, 59), 'repeat'), makeLog(b, at(2, 4, 0), 'repeat')],
      avoids: [makeAvoid({ id: 'v1', title: '二度寝', days: ['2026-11-30', '2026-12-01'] }), makeAvoid({ id: 'v2', title: '間食', days: ['2026-12-02'] })],
      prefs: { dayStartHour: 6 },
    });

    const rows = shareRows(state, early);

    expect(rows.map((r) => r.key)).toEqual(['item:b', 'avoid:v1']);
    expect(shareText(rows, logicalDay(early, 6)).split('\n')[0]).toBe('今日やったこと（2026/12/1）');
  });
});

// ---- #3 最初の✓ ----

describe('#3 shareRows：最初の✓（checked）', () => {
  const priv = makeItem({ id: 'p', title: '本を読む', area: 'private' });
  const work = makeItem({ id: 'w', title: '資料を作る', area: 'work' });
  const privNo = makeItem({ id: 'pn', title: '病院に行く', area: 'private', noShare: true });
  const workNo = makeItem({ id: 'wn', title: '評価面談の準備', area: 'work', noShare: true });
  const logs = [makeLog(priv, at(1, 7), 'repeat'), makeLog(work, at(1, 8), 'once'), makeLog(privNo, at(1, 9), 'repeat'), makeLog(workNo, at(1, 10), 'once')];

  it('#3 shareWorkOn が false：プライベートは付く、仕事は外れる、シェアしない設定の項目は外れる。分野は item.area', () => {
    const state = makeState({ items: [priv, work, privNo, workNo], logs, prefs: { shareWorkOn: false } });

    expect(shareRows(state, NOW)).toEqual([
      { key: 'item:p', kind: 'repeat', title: '本を読む', area: 'private', count: 1, checked: true, photoIds: [] },
      { key: 'item:w', kind: 'once', title: '資料を作る', area: 'work', count: 1, checked: false, photoIds: [] },
      { key: 'item:pn', kind: 'repeat', title: '病院に行く', area: 'private', count: 1, checked: false, noShare: true, photoIds: [] },
      { key: 'item:wn', kind: 'once', title: '評価面談の準備', area: 'work', count: 1, checked: false, noShare: true, photoIds: [] },
    ]);
  });

  it('#3 shareWorkOn が true：仕事も付く。シェアしない設定の項目は仕事でも外れたまま', () => {
    const state = makeState({ items: [priv, work, privNo, workNo], logs, prefs: { shareWorkOn: true } });

    expect(shareRows(state, NOW).map((r) => [r.key, r.checked])).toEqual([
      ['item:p', true],
      ['item:w', true],
      ['item:pn', false],
      ['item:wn', false],
    ]);
  });

  it.each([true, false])('#3 削除した項目の記録は、shareWorkOn が %s でも✓が外れる（分野が分からないため。2026-12-01 承認）', (shareWorkOn) => {
    const gone = { id: 'x', title: '会議の資料' };
    const state = makeState({ items: [], logs: [makeLog(gone, at(1, 9), 'once')], prefs: { shareWorkOn } });

    expect(shareRows(state, NOW)).toEqual([{ key: 'item:x', kind: 'once', title: '会議の資料', area: 'private', count: 1, checked: false, photoIds: [] }]);
  });

  it('#3 noShare は「シェアに出さない」の項目の行にだけ付く（仕事・プライベートとも）', () => {
    const state = makeState({ items: [priv, work, privNo, workNo], logs });
    expect(shareRows(state, NOW).map((r) => [r.key, r.noShare])).toEqual([
      ['item:p', undefined],
      ['item:w', undefined],
      ['item:pn', true],
      ['item:wn', true],
    ]);
  });

  it('#3 やらないことは、今日の印があるものだけ項目のあとに avoids の並びで入る。初期値（share 無し）は外れ、share: true なら付く。卒業したものも入る', () => {
    const avoids = [
      makeAvoid({ id: 'v1', title: '二度寝', days: ['2026-11-30', '2026-12-01'] }),
      makeAvoid({ id: 'v2', title: '間食', days: ['2026-11-30'], share: true }),
      makeAvoid({ id: 'v3', title: '夜更かし', days: ['2026-12-01'], share: true }),
      makeAvoid({ id: 'v4', title: 'SNS を見すぎる', days: ['2026-12-01'], graduatedAt: atNov(30, 20) }),
      makeAvoid({ id: 'v5', title: '寝る前のスマホ', days: ['2026-12-01'], graduatedAt: atNov(30, 21), share: true }),
    ];
    const state = makeState({ items: [priv], logs: [makeLog(priv, at(1, 11), 'repeat')], avoids });

    expect(shareRows(state, NOW)).toEqual([
      { key: 'item:p', kind: 'repeat', title: '本を読む', area: 'private', count: 1, checked: true, photoIds: [] },
      { key: 'avoid:v1', kind: 'avoid', title: '二度寝', area: 'avoid', count: 1, checked: false, photoIds: [] },
      { key: 'avoid:v3', kind: 'avoid', title: '夜更かし', area: 'avoid', count: 1, checked: true, photoIds: [] },
      { key: 'avoid:v4', kind: 'avoid', title: 'SNS を見すぎる', area: 'avoid', count: 1, checked: false, photoIds: [] },
      { key: 'avoid:v5', kind: 'avoid', title: '寝る前のスマホ', area: 'avoid', count: 1, checked: true, photoIds: [] },
    ]);
  });

  it('#3 やらないことは shareWorkOn に左右されない（true でも share が無ければ外れる）', () => {
    const state = makeState({
      avoids: [makeAvoid({ id: 'v1', title: '二度寝', days: ['2026-12-01'] })],
      prefs: { shareWorkOn: true },
    });

    expect(shareRows(state, NOW)).toEqual([{ key: 'avoid:v1', kind: 'avoid', title: '二度寝', area: 'avoid', count: 1, checked: false, photoIds: [] }]);
  });

  it('#3 shareRows → shareText：最初の✓のままなら、外れた行（仕事・シェアしない・やらないこと）は文に入らない', () => {
    const state = makeState({
      items: [priv, work, privNo],
      logs: [makeLog(priv, at(1, 7), 'repeat'), makeLog(work, at(1, 8), 'once'), makeLog(privNo, at(1, 9), 'repeat')],
      avoids: [makeAvoid({ id: 'v1', title: '二度寝', days: ['2026-12-01'] })],
      prefs: { shareWorkOn: false },
    });

    expect(shareText(shareRows(state, NOW), '2026-12-01')).toBe(`今日やったこと（2026/12/1）\n↻ 本を読む${FOOTER}`);
  });

  it('#3 shareRows は受け取った状態を変えない', () => {
    const state = makeState({
      items: [priv, work],
      logs: [makeLog(work, at(1, 8), 'once'), makeLog(priv, at(1, 7), 'repeat')],
      avoids: [makeAvoid({ id: 'v1', title: '二度寝', days: ['2026-12-01'] })],
    });
    const before = JSON.parse(JSON.stringify(state));

    shareRows(state, NOW);

    expect(state).toEqual(before);
  });
});

// ---- #4 シェアしたときの shareWorkOn ----

describe('#4 nextShareWorkOn：シェアしたときの shareWorkOn の次の値', () => {
  const p = (checked: boolean) => row({ key: 'item:p', title: '本を読む', area: 'private', checked });
  const w = (key: string, checked: boolean) => row({ key, title: '資料を作る', area: 'work', checked });
  const v = (checked: boolean) => row({ key: 'avoid:v1', kind: 'avoid', title: '二度寝', area: 'avoid', checked });

  it.each([true, false])('#4 仕事の行が1つも無ければ、今の値（%s）のまま変わらない（プライベート・やらないことの✓に関係なく）', (current) => {
    expect(nextShareWorkOn([], current)).toBe(current);
    expect(nextShareWorkOn([p(true), v(true)], current)).toBe(current);
    expect(nextShareWorkOn([p(false), v(false)], current)).toBe(current);
  });

  it('#4 仕事の行があり、1つでも✓が付いていれば true（今の値が false でも）', () => {
    expect(nextShareWorkOn([p(false), w('item:w1', true)], false)).toBe(true);
    expect(nextShareWorkOn([w('item:w1', false), w('item:w2', true), v(false)], false)).toBe(true);
    expect(nextShareWorkOn([w('item:w1', true)], true)).toBe(true);
  });

  it('#4 仕事の行があり、どれも✓が外れていれば false（今の値が true でも。プライベート・やらないことに✓があっても）', () => {
    expect(nextShareWorkOn([p(true), w('item:w1', false), v(true)], true)).toBe(false);
    expect(nextShareWorkOn([w('item:w1', false), w('item:w2', false)], true)).toBe(false);
    expect(nextShareWorkOn([w('item:w1', false)], false)).toBe(false);
  });

  it.each([true, false])('#4 「シェアに出さない」仕事の行（noShare）は判定に入れない。それしか無ければ今の値（%s）のまま（2026-12-01 承認）', (current) => {
    const wn = (checked: boolean) => row({ key: 'item:wn', title: '評価面談の準備', area: 'work', checked, noShare: true });
    expect(nextShareWorkOn([wn(false)], current)).toBe(current);
    expect(nextShareWorkOn([wn(true)], current)).toBe(current);
    expect(nextShareWorkOn([p(true), wn(false), v(true)], current)).toBe(current);
  });

  it('#4 noShare の仕事の行があっても、ふつうの仕事の行の✓で決まる', () => {
    const wn = (checked: boolean) => row({ key: 'item:wn', title: '評価面談の準備', area: 'work', checked, noShare: true });
    expect(nextShareWorkOn([wn(false), w('item:w1', true)], false)).toBe(true);
    expect(nextShareWorkOn([wn(true), w('item:w1', false)], true)).toBe(false);
  });

  it('#4 受け取った行を変えない', () => {
    const rows = [p(true), w('item:w1', false)];
    const before = JSON.parse(JSON.stringify(rows));
    nextShareWorkOn(rows, true);
    expect(rows).toEqual(before);
  });
});
