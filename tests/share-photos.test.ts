import { describe, it, expect } from 'vitest';
import { photoNote, shareRows } from '../src/domain/shareText';
import { initialState } from '../src/state/store';
import type { AppState, Avoid, Item, Log, Prefs } from '../src/domain/types';

// 設計 21：段階8-2a 写真付きのシェア（要件 P-8。決めごと A〜E は案1）。
// 承認済みテスト項目 #1（shareRows の photoIds）・#2（受け取った状態を変えない）と、
// 写真の枚数の注記の境目（photoNote。X の写真の上限が20枚になったための仕様変更）。
// 時刻はローカル時刻のコンストラクタで作る。2026-12-01 は火曜。1日の区切りの初期値は朝4時。

const NOW = new Date(2026, 11, 1, 12, 0, 0);
const at = (d: number, h: number, m = 0): string => new Date(2026, 11, d, h, m, 0).toISOString();
const atNov = (d: number, h: number, m = 0): string => new Date(2026, 10, d, h, m, 0).toISOString();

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
function makeLog(item: { id: string; title: string }, doneAt: string, photoId?: string, kind: Log['kind'] = 'repeat'): Log {
  const log: Log = { id: `l${++logSeq}`, itemId: item.id, titleSnapshot: item.title, size: 'short', doneAt, kind };
  if (photoId) log.photoId = photoId;
  return log;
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

// ---- #1 shareRows の photoIds ----

describe('#1 shareRows：行の photoIds（その行の今日の記録の写真のID。記録の古い順）', () => {
  const a = makeItem({ id: 'a', title: '本を読む' });
  const b = makeItem({ id: 'b', title: 'ストレッチ' });

  it('#1 写真の無い記録だけの行は photoIds が []。ほかの値は今までどおり', () => {
    const state = makeState({ items: [a], logs: [makeLog(a, at(1, 9))] });

    expect(shareRows(state, NOW)).toEqual([{ key: 'item:a', kind: 'repeat', title: '本を読む', area: 'private', count: 1, checked: true, photoIds: [] }]);
  });

  it('#1 写真のある記録が1件なら、その写真のIDが1つ入る', () => {
    const state = makeState({ items: [a, b], logs: [makeLog(a, at(1, 8), 'p-a1'), makeLog(b, at(1, 9))] });

    expect(shareRows(state, NOW)).toEqual([
      { key: 'item:a', kind: 'repeat', title: '本を読む', area: 'private', count: 1, checked: true, photoIds: ['p-a1'] },
      { key: 'item:b', kind: 'repeat', title: 'ストレッチ', area: 'private', count: 1, checked: true, photoIds: [] },
    ]);
  });

  it('#1 同じ項目を今日2回やって2回とも写真があれば、記録の古い順に2つ入る（logs の並びではなく doneAt の順）', () => {
    const state = makeState({ items: [a], logs: [makeLog(a, at(1, 11), 'p-late'), makeLog(a, at(1, 7), 'p-early')] });

    expect(shareRows(state, NOW)).toEqual([{ key: 'item:a', kind: 'repeat', title: '本を読む', area: 'private', count: 2, checked: true, photoIds: ['p-early', 'p-late'] }]);
  });

  it('#1 同じ項目を今日2回やって片方だけ写真があれば、その1つだけ入る（count は2のまま）', () => {
    const state = makeState({ items: [a], logs: [makeLog(a, at(1, 7)), makeLog(a, at(1, 11), 'p-late')] });

    expect(shareRows(state, NOW)).toEqual([{ key: 'item:a', kind: 'repeat', title: '本を読む', area: 'private', count: 2, checked: true, photoIds: ['p-late'] }]);
  });

  it('#1 昨日（1日の区切りより前）の記録の写真は入らない', () => {
    const state = makeState({
      items: [a, b],
      logs: [
        makeLog(a, atNov(30, 21), 'p-yesterday'),
        // 朝4時より前は前の日
        makeLog(a, at(1, 3, 30), 'p-before-4'),
        makeLog(a, at(1, 9)),
        makeLog(b, atNov(30, 22), 'p-b-yesterday'),
        makeLog(b, at(1, 10), 'p-b-today'),
      ],
    });

    expect(shareRows(state, NOW)).toEqual([
      { key: 'item:a', kind: 'repeat', title: '本を読む', area: 'private', count: 1, checked: true, photoIds: [] },
      { key: 'item:b', kind: 'repeat', title: 'ストレッチ', area: 'private', count: 1, checked: true, photoIds: ['p-b-today'] },
    ]);
  });

  it('#1 やらないことの行は常に []', () => {
    const state = makeState({
      items: [a],
      logs: [makeLog(a, at(1, 9), 'p-a1')],
      avoids: [makeAvoid({ id: 'v1', title: '二度寝', days: ['2026-12-01'] }), makeAvoid({ id: 'v2', title: '間食', days: ['2026-12-01'], share: true })],
    });

    expect(shareRows(state, NOW)).toEqual([
      { key: 'item:a', kind: 'repeat', title: '本を読む', area: 'private', count: 1, checked: true, photoIds: ['p-a1'] },
      { key: 'avoid:v1', kind: 'avoid', title: '二度寝', area: 'avoid', count: 1, checked: false, photoIds: [] },
      { key: 'avoid:v2', kind: 'avoid', title: '間食', area: 'avoid', count: 1, checked: true, photoIds: [] },
    ]);
  });

  it('#1 削除した項目の記録の写真も入る（行は記録の名前・private・✓は外れる、は今までどおり）', () => {
    const gone = { id: 'x', title: '会議の資料' };
    const state = makeState({ items: [], logs: [makeLog(gone, at(1, 8), 'p-x1', 'once'), makeLog(gone, at(1, 9), 'p-x2', 'once')] });

    expect(shareRows(state, NOW)).toEqual([{ key: 'item:x', kind: 'once', title: '会議の資料', area: 'private', count: 2, checked: false, photoIds: ['p-x1', 'p-x2'] }]);
  });

  it('#1 仕事の行・「シェアに出さない」の行も、写真のIDは同じように入る（✓・noShare は今までどおり）', () => {
    const w = makeItem({ id: 'w', title: '資料を作る', area: 'work' });
    const pn = makeItem({ id: 'pn', title: '病院に行く', noShare: true });
    const state = makeState({ items: [w, pn], logs: [makeLog(w, at(1, 8), 'p-w'), makeLog(pn, at(1, 9), 'p-pn')], prefs: { shareWorkOn: false } });

    expect(shareRows(state, NOW)).toEqual([
      { key: 'item:w', kind: 'repeat', title: '資料を作る', area: 'work', count: 1, checked: false, photoIds: ['p-w'] },
      { key: 'item:pn', kind: 'repeat', title: '病院に行く', area: 'private', count: 1, checked: false, noShare: true, photoIds: ['p-pn'] },
    ]);
  });
});

// ---- #2 受け取った状態を変えない ----

describe('#2 shareRows は受け取った状態を変えない（写真のある記録があっても）', () => {
  it('#2 写真のある記録・無い記録・やらないことがあっても、state はそのまま', () => {
    const a = makeItem({ id: 'a', title: '本を読む' });
    const state = makeState({
      items: [a],
      logs: [makeLog(a, at(1, 11), 'p-late'), makeLog(a, at(1, 7), 'p-early'), makeLog(a, at(1, 9))],
      avoids: [makeAvoid({ id: 'v1', title: '二度寝', days: ['2026-12-01'] })],
    });
    const before = JSON.parse(JSON.stringify(state));

    shareRows(state, NOW);

    expect(state).toEqual(before);
  });
});

// ---- 写真の枚数の注記（決めごと B の変更：X の上限が20枚になったため、21枚以上のときだけ出す） ----

describe('photoNote：✓を付けた写真の枚数の注記', () => {
  const NOTE = 'X など一部のアプリでは、20枚までになることがあります';

  it.each([0, 1, 20])('写真が %i 枚（20枚以下）なら null', (count) => {
    expect(photoNote(count)).toBeNull();
  });

  it.each([21, 50])('写真が %i 枚（21枚以上）なら「X など一部のアプリでは、20枚までになることがあります」', (count) => {
    expect(photoNote(count)).toBe(NOTE);
  });
});
