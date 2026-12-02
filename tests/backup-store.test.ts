import { describe, it, expect, vi } from 'vitest';
import { STORAGE_KEY, createStore, initialState, loadState } from '../src/state/store';
import type { AppState } from '../src/domain/types';
import { FakeStorage } from './helpers/fakeStorage';

// 設計 24：バックアップ（書き出し・読み込み）の store 側。
// 承認済みテスト項目 #3：
// - replaceAll で保存データが置き換わり、元に戻す先は捨てられ（canUndo が false）、通知が来る
// - ほかのアプリのキー（yaruzo-list: で始まらないもの）と、壊れたデータの退避キー（yaruzo-list:data-broken-*）は残る
// - Prefs.lastBackupAt の読み込み（正しい値は残る、変な値は欄ごと捨てる、ほかのデータはそのまま）。setPrefs で変えられる

const NOW = new Date(2026, 11, 1, 12, 0, 0);

function makeStore(storage: Storage) {
  let n = 0;
  return createStore(storage, { now: () => NOW, newId: () => `id-${++n}` });
}

const saved = (storage: FakeStorage): Record<string, unknown> => JSON.parse(storage.getItem(STORAGE_KEY) as string);

const ITEM_A = { id: 'a', title: '本を読む', tags: ['読書'], area: 'private', size: 'short', active: true, createdAt: '2026-11-01T01:00:00.000Z', when: 'any' };
const ITEM_B = { id: 'b', title: '資料を作る', tags: [], area: 'work', size: 'long', minutes: 45, active: true, createdAt: '2026-11-02T01:00:00.000Z', when: 'weekday' };
const LOGS = [{ id: 'l1', itemId: 'a', titleSnapshot: '本を読む', size: 'short', doneAt: '2026-11-30T03:00:00.000Z', kind: 'repeat' }];
const THEMES = [{ id: 'w1', area: 'work', text: '定時で帰る' }];
const THEME_LOG = [{ area: 'work', text: '定時で帰る', from: '2026-11-20' }];
const AVOIDS = [{ id: 'v1', title: '二度寝', createdAt: '2026-11-01T01:00:00.000Z', days: ['2026-11-29'] }];
const VISIT = { days: ['2026-11-29', '2026-11-30'] };
/** この機能より前の形の設定（lastBackupAt が無い） */
const OLD_PREFS = {
  area: 'all',
  sizeFilter: 'all',
  sort: 'size',
  lastArea: 'private',
  lastSize: 'short',
  dockOpen: true,
  palette: 'vivid',
  installGuideDone: true,
  collapsed: { short: false, long: true },
  dayStartHour: 5,
  weekStart: 1,
  themeBarCollapsed: true,
  recentTags: [],
  tutorialDone: true,
  checkHintDone: true,
  shareWorkOn: false,
  shareMode: 'image',
  favoriteTags: [],
  origin: 'tokyo',
};

/** 今の保存データ（prefs だけ差し替えられる）。extra でほかのキーも置ける */
function current(prefs: Record<string, unknown> = {}, extra: Record<string, string> = {}): FakeStorage {
  return new FakeStorage({
    ...extra,
    [STORAGE_KEY]: JSON.stringify({
      version: 1,
      items: [ITEM_A, ITEM_B],
      logs: LOGS,
      themes: THEMES,
      themeLog: THEME_LOG,
      avoids: AVOIDS,
      visit: VISIT,
      prefs: { ...OLD_PREFS, ...prefs },
    }),
  });
}

/** バックアップから戻す状態（今のデータとは別の内容） */
function restored(): AppState {
  return {
    version: 1,
    items: [{ id: 'x', title: '海へ行く', tags: [], area: 'private', size: 'long', minutes: 120, active: true, createdAt: '2026-10-01T01:00:00.000Z', when: 'holiday' }],
    logs: [{ id: 'lx', itemId: 'x', titleSnapshot: '海へ行く', size: 'long', minutes: 120, doneAt: '2026-10-10T03:00:00.000Z', kind: 'repeat', photoId: 'bp1' }],
    themes: [{ id: 'p1', area: 'private', text: '毎日歩く' }],
    themeLog: [{ area: 'private', text: '毎日歩く', from: '2026-10-01' }],
    avoids: [{ id: 'vx', title: '夜ふかし', createdAt: '2026-10-01T01:00:00.000Z', days: ['2026-10-09'] }],
    visit: { days: ['2026-10-09', '2026-10-10'] },
    prefs: { ...initialState().prefs, palette: 'natural', tutorialDone: true, checkHintDone: true, lastBackupAt: '2026-10-11T01:00:00.000Z' },
  };
}

// ---- #3 replaceAll ----

describe('#3 replaceAll：保存データを置き換える', () => {
  it('#3 状態と保存データが渡した状態に置き換わり、読み直しても同じ', () => {
    const storage = current();
    const store = makeStore(storage);

    store.replaceAll(restored());

    expect(store.getState()).toEqual(restored());
    expect(saved(storage)).toEqual(JSON.parse(JSON.stringify(restored())));
    expect(loadState(storage, NOW)).toEqual(restored());
    expect(makeStore(storage).getState()).toEqual(restored());
  });

  it('#3 元に戻す先は捨てる（canUndo が false。undo しても置き換えた状態のまま）', () => {
    const storage = current();
    const store = makeStore(storage);
    store.dispatch({ type: 'complete', itemId: 'a', kind: 'repeat' });
    expect(store.canUndo()).toBe(true); // 前提

    store.replaceAll(restored());

    expect(store.canUndo()).toBe(false);
    store.undo();
    expect(store.getState()).toEqual(restored());
    expect(saved(storage)).toEqual(JSON.parse(JSON.stringify(restored())));
  });

  it('#3 通知が1回来て、置き換えた状態が渡る', () => {
    const store = makeStore(current());
    const fn = vi.fn();
    store.subscribe(fn);

    store.replaceAll(restored());

    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn.mock.calls[0][0]).toEqual(restored());
  });

  it('#3 使っている写真のIDは、置き換えた状態の記録のもの', () => {
    const store = makeStore(current());

    store.replaceAll(restored());

    expect(store.photoIdsInUse()).toEqual(['bp1']);
  });
});

describe('#3 replaceAll：ほかのアプリのキーと退避キーには触らない', () => {
  it('#3 ほかのアプリのキー（yaruzo-list: で始まらないもの）と yaruzo-list:data-broken-* は値ごと残る。clear・removeItem は呼ばず、書くのは保存データのキーだけ', () => {
    const extra = {
      'other-app:x': 'たま',
      'neko-wakai:records': '[1,2,3]',
      'yaruzo-list-other': 'よく似た名前の別アプリ',
      'yaruzo-list:data-broken-1764500000000': '{broken',
    };
    const storage = current({}, extra);
    const store = makeStore(storage);
    const callsBefore = storage.calls.length;

    store.replaceAll(restored());

    for (const [k, v] of Object.entries(extra)) expect(storage.getItem(k)).toBe(v);
    expect(storage.keys().sort()).toEqual([...Object.keys(extra), STORAGE_KEY].sort());
    expect(storage.calls.slice(callsBefore)).toEqual([{ method: 'setItem', key: STORAGE_KEY }]);
  });

  it('#3 保存データが壊れていて退避したあとでも、replaceAll で保存でき、退避キーは残る', () => {
    const storage = new FakeStorage({ [STORAGE_KEY]: '{broken', 'other-app:x': 'たま' });
    const store = makeStore(storage);
    const brokenKeys = storage.keys().filter((k) => k.startsWith('yaruzo-list:data-broken-'));
    expect(brokenKeys).toHaveLength(1); // 前提：起動時に退避された
    expect(store.getState()).toEqual(initialState()); // 前提

    store.replaceAll(restored());

    expect(store.getState()).toEqual(restored());
    expect(loadState(storage, NOW)).toEqual(restored());
    expect(storage.getItem(brokenKeys[0])).toBe('{broken');
    expect(storage.getItem('other-app:x')).toBe('たま');
  });
});

// ---- #3 lastBackupAt の読み込み ----

/** lastBackupAt 以外のデータがそのまま読めていること */
function expectOtherDataKept(s: AppState) {
  expect(s.items).toEqual([ITEM_A, ITEM_B]);
  expect(s.logs).toEqual(LOGS);
  expect(s.themes).toEqual(THEMES);
  expect(s.themeLog).toEqual(THEME_LOG);
  expect(s.avoids).toEqual(AVOIDS);
  expect(s.visit).toEqual(VISIT);
}

describe('#3 lastBackupAt の読み込み', () => {
  it('#3 initialState() には lastBackupAt が無い', () => {
    expect(initialState().prefs.lastBackupAt).toBeUndefined();
  });

  it('#3 lastBackupAt の無い古いデータ → lastBackupAt は無いまま。ほかの設定・データはそのまま。退避キーは作らない', () => {
    const storage = current();

    for (const s of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(s.prefs.lastBackupAt).toBeUndefined();
      expect(s.prefs).toEqual(OLD_PREFS);
      expectOtherDataKept(s);
    }
    expect(storage.keys()).toEqual([STORAGE_KEY]);
  });

  it('#3 正しい日時（ISO）はそのまま残る', () => {
    const storage = current({ lastBackupAt: '2026-11-30T12:34:56.000Z' });

    for (const s of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(s.prefs.lastBackupAt).toBe('2026-11-30T12:34:56.000Z');
      expect(s.prefs).toEqual({ ...OLD_PREFS, lastBackupAt: '2026-11-30T12:34:56.000Z' });
      expectOtherDataKept(s);
    }
  });

  it.each([
    ['日時でない文字列', 'きのう'],
    ['空の文字列', ''],
    ['数', 1764500000000],
    ['null', null],
    ['true', true],
    ['オブジェクト', {}],
    ['配列', ['2026-11-30T12:34:56.000Z']],
  ])('#3 lastBackupAt が %s → 欄ごと捨てる。ほかの設定・データはそのまま。退避キーは作らない', (_label, v) => {
    const storage = current({ lastBackupAt: v });

    for (const s of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(s.prefs.lastBackupAt).toBeUndefined();
      expect(s.prefs).toEqual(OLD_PREFS);
      expectOtherDataKept(s);
    }
    expect(storage.keys()).toEqual([STORAGE_KEY]);
  });
});

describe('#3 setPrefs で lastBackupAt を変える', () => {
  it('#3 setPrefs で保存され、読み直しても残る。ほかの設定はそのまま', () => {
    const storage = current();
    const store = makeStore(storage);

    store.dispatch({ type: 'setPrefs', patch: { lastBackupAt: '2026-12-01T03:00:00.000Z' } });

    expect(store.getState().prefs.lastBackupAt).toBe('2026-12-01T03:00:00.000Z');
    expect((saved(storage).prefs as Record<string, unknown>).lastBackupAt).toBe('2026-12-01T03:00:00.000Z');
    expect(loadState(storage, NOW).prefs).toEqual({ ...OLD_PREFS, lastBackupAt: '2026-12-01T03:00:00.000Z' });
    expectOtherDataKept(loadState(storage, NOW));

    store.dispatch({ type: 'setPrefs', patch: { lastBackupAt: '2026-12-02T03:00:00.000Z' } });

    expect(loadState(storage, NOW).prefs.lastBackupAt).toBe('2026-12-02T03:00:00.000Z');
  });
});
