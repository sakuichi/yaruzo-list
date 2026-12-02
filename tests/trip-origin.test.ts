import { describe, it, expect } from 'vitest';
import { ORIGINS, tripSentence, type Origin } from '../src/domain/trip';
import { STORAGE_KEY, createStore, initialState, loadState } from '../src/state/store';
import { FakeStorage } from './helpers/fakeStorage';

// 設計 30：積み上げの「出発地」を選べるようにする（要件 2.4。決めごとはすべて案1）。
// 承認済みテスト項目 #1〜#4（trip.ts の入出力）と #5（prefs.origin のデータ互換。ファイルの後半）。
// 東京の文は tests/trip.test.ts が今までどおりであることを確かめる。
//
// 新幹線（東海道・山陽。東京からの分：東京0・名古屋97・京都132・新大阪147・岡山193・広島234・博多297）。
// 出発地から遠い方の終点へ向かう：名古屋・京都・大阪 → 博多へ／岡山・広島・福岡 → 東京へ。途中の駅までは差を使う。
//   名古屋から：京都35・新大阪50・岡山96・広島137・博多200
//   京都から：新大阪15・岡山61・広島102・博多165
//   新大阪から：岡山46・広島87・博多150
//   岡山から：新大阪46・京都61・名古屋96・東京193
//   広島から：岡山41・新大阪87・京都102・名古屋137・東京234
//   博多から：広島63・岡山104・新大阪150・京都165・名古屋200・東京297
// 2駅のあいだは、中間点より前は「前の駅を過ぎました」、中間点からは「次の駅の手前まで来ました」。
// 終点を越えたら（300分未満）、東京と同じく「◯◯から（終点）に着きました。」。
// 1時間より前：東京は山手線、大阪は大阪環状線（2分で1駅）、それ以外は1分から新幹線。
// 飛行機（300分から）：東京＝羽田（「東京から」）／名古屋＝中部 ホノルル470／京都・大阪＝関西 ホノルル460・ロサンゼルス670
// ／岡山・広島・福岡＝福岡 ホノルル470。往復は最後の行き先の往復の時間から（N は切り捨て）。

type Case = [number, string];

function each(origin: Origin, cases: Case[]) {
  it.each<Case>(cases)(`${origin}：%i 分 → 「%s」`, (min, text) => {
    expect(tripSentence(min, origin)).toBe(text);
  });
}

// ---- #4 出発地の一覧 ----

describe('#4 ORIGINS：出発地の並びと表示名', () => {
  it('#4 東京・名古屋・京都・大阪（新大阪駅）・岡山・広島・福岡（博多駅）の順で、id と表示名が対になっている', () => {
    expect(ORIGINS).toEqual([
      { id: 'tokyo', label: '東京' },
      { id: 'nagoya', label: '名古屋' },
      { id: 'kyoto', label: '京都' },
      { id: 'osaka', label: '大阪（新大阪駅）' },
      { id: 'okayama', label: '岡山' },
      { id: 'hiroshima', label: '広島' },
      { id: 'fukuoka', label: '福岡（博多駅）' },
    ]);
  });
});

// ---- #4 省略は東京・0分以下は null ----

describe('#4 origin を省略すると東京と同じ文', () => {
  it.each([1, 2, 59, 60, 97, 115, 298, 299, 300, 420, 600, 780, 1560, 3120])('#4 %i 分：省略したときと tokyo を渡したときが同じ', (min) => {
    expect(tripSentence(min)).toBe(tripSentence(min, 'tokyo'));
  });

  it.each<Case>([
    [2, '山手線なら、1駅分進みました。'],
    [97, '新幹線なら、東京から名古屋に着きました。'],
    [420, '飛行機なら、東京からホノルルまで行けました。'],
  ])("#4 'tokyo' を渡しても今までの文：%i 分 → 「%s」", (min, text) => {
    expect(tripSentence(min, 'tokyo')).toBe(text);
  });
});

describe('#4 どの出発地でも、0分以下は文を出さない', () => {
  const origins: Origin[] = ['tokyo', 'nagoya', 'kyoto', 'osaka', 'okayama', 'hiroshima', 'fukuoka'];
  it.each(origins.flatMap((o) => [0, -1, -60].map((min) => [o, min] as const)))('#4 %s：%i 分 → null', (origin, min) => {
    expect(tripSentence(min, origin)).toBeNull();
  });
});

// ---- #2 1時間より前 ----

describe('#2 1時間より前：東京は山手線（今までどおり）', () => {
  each('tokyo', [
    [1, '山手線なら、もうすぐ次の駅です。'],
    [2, '山手線なら、1駅分進みました。'],
    [59, '山手線なら、29駅分進みました。'],
  ]);
});

describe('#2 1時間より前：大阪は大阪環状線（2分で1駅）', () => {
  each('osaka', [
    [1, '大阪環状線なら、もうすぐ次の駅です。'],
    [2, '大阪環状線なら、1駅分進みました。'],
    [3, '大阪環状線なら、1駅分進みました。'],
    [59, '大阪環状線なら、29駅分進みました。'],
  ]);
});

describe('#2 1時間より前：名古屋・京都・岡山・広島・福岡は1分から新幹線', () => {
  each('nagoya', [
    [1, '新幹線なら、名古屋から京都の手前まで来ました。'],
    [10, '新幹線なら、名古屋から京都の手前まで来ました。'],
  ]);
  each('kyoto', [[1, '新幹線なら、京都から新大阪の手前まで来ました。']]);
  each('okayama', [[1, '新幹線なら、岡山から新大阪の手前まで来ました。']]);
  each('hiroshima', [[1, '新幹線なら、広島から岡山の手前まで来ました。']]);
  each('fukuoka', [
    [1, '新幹線なら、博多から広島の手前まで来ました。'],
    [59, '新幹線なら、博多から広島の手前まで来ました。'],
  ]);
});

// ---- #1 新幹線 ----

describe('#1 新幹線：大阪（新大阪）から博多へ（岡山46・広島87・博多150）', () => {
  each('osaka', [
    // 60分からは新幹線。岡山（46）と広島（87）のあいだ。中間点 66.5
    [60, '新幹線なら、新大阪から岡山を過ぎました。'],
    [66, '新幹線なら、新大阪から岡山を過ぎました。'],
    [67, '新幹線なら、新大阪から広島の手前まで来ました。'],
    [86, '新幹線なら、新大阪から広島の手前まで来ました。'],
    // 駅ちょうど
    [87, '新幹線なら、新大阪から広島に着きました。'],
    // 広島（87）と博多（150）のあいだ。中間点 118.5
    [88, '新幹線なら、新大阪から広島を過ぎました。'],
    [90, '新幹線なら、新大阪から広島を過ぎました。'],
    [118, '新幹線なら、新大阪から広島を過ぎました。'],
    [119, '新幹線なら、新大阪から博多の手前まで来ました。'],
    [149, '新幹線なら、新大阪から博多の手前まで来ました。'],
    [150, '新幹線なら、新大阪から博多に着きました。'],
    // 終点（博多）を越えて300分未満
    [151, '新幹線なら、新大阪から博多に着きました。'],
    [299, '新幹線なら、新大阪から博多に着きました。'],
  ]);
});

describe('#1 新幹線：福岡（博多）から東京へ（広島63・岡山104・新大阪150・京都165・名古屋200・東京297）', () => {
  each('fukuoka', [
    // 最初の駅（広島63）の前
    [62, '新幹線なら、博多から広島の手前まで来ました。'],
    // 駅ちょうど
    [63, '新幹線なら、博多から広島に着きました。'],
    [104, '新幹線なら、博多から岡山に着きました。'],
    [150, '新幹線なら、博多から新大阪に着きました。'],
    [165, '新幹線なら、博多から京都に着きました。'],
    [200, '新幹線なら、博多から名古屋に着きました。'],
    [297, '新幹線なら、博多から東京に着きました。'],
    // 広島（63）と岡山（104）のあいだ。中間点 83.5
    [64, '新幹線なら、博多から広島を過ぎました。'],
    [83, '新幹線なら、博多から広島を過ぎました。'],
    [84, '新幹線なら、博多から岡山の手前まで来ました。'],
    [103, '新幹線なら、博多から岡山の手前まで来ました。'],
    // 岡山（104）と新大阪（150）のあいだ。中間点 127
    [126, '新幹線なら、博多から岡山を過ぎました。'],
    [127, '新幹線なら、博多から新大阪の手前まで来ました。'],
    // 新大阪（150）と京都（165）のあいだ。中間点 157.5
    [157, '新幹線なら、博多から新大阪を過ぎました。'],
    [158, '新幹線なら、博多から京都の手前まで来ました。'],
    // 京都（165）と名古屋（200）のあいだ。中間点 182.5
    [182, '新幹線なら、博多から京都を過ぎました。'],
    [183, '新幹線なら、博多から名古屋の手前まで来ました。'],
    // 名古屋（200）と東京（297）のあいだ。中間点 248.5
    [248, '新幹線なら、博多から名古屋を過ぎました。'],
    [249, '新幹線なら、博多から東京の手前まで来ました。'],
    [296, '新幹線なら、博多から東京の手前まで来ました。'],
    // 終点（東京）を越えて300分未満
    [298, '新幹線なら、博多から東京に着きました。'],
    [299, '新幹線なら、博多から東京に着きました。'],
  ]);
});

describe('#1 新幹線：名古屋から博多へ（京都35・新大阪50・岡山96・広島137・博多200）', () => {
  each('nagoya', [
    [34, '新幹線なら、名古屋から京都の手前まで来ました。'],
    [35, '新幹線なら、名古屋から京都に着きました。'],
    // 京都（35）と新大阪（50）のあいだ。中間点 42.5
    [42, '新幹線なら、名古屋から京都を過ぎました。'],
    [43, '新幹線なら、名古屋から新大阪の手前まで来ました。'],
    [50, '新幹線なら、名古屋から新大阪に着きました。'],
    [96, '新幹線なら、名古屋から岡山に着きました。'],
    [137, '新幹線なら、名古屋から広島に着きました。'],
    [200, '新幹線なら、名古屋から博多に着きました。'],
    [201, '新幹線なら、名古屋から博多に着きました。'],
    [299, '新幹線なら、名古屋から博多に着きました。'],
  ]);
});

describe('#1 新幹線：京都から博多へ（新大阪15・岡山61・広島102・博多165）', () => {
  each('kyoto', [
    [14, '新幹線なら、京都から新大阪の手前まで来ました。'],
    [15, '新幹線なら、京都から新大阪に着きました。'],
    // 新大阪（15）と岡山（61）のあいだ。中間点 38
    [37, '新幹線なら、京都から新大阪を過ぎました。'],
    [38, '新幹線なら、京都から岡山の手前まで来ました。'],
    [61, '新幹線なら、京都から岡山に着きました。'],
    [102, '新幹線なら、京都から広島に着きました。'],
    [165, '新幹線なら、京都から博多に着きました。'],
    [166, '新幹線なら、京都から博多に着きました。'],
  ]);
});

describe('#1 新幹線：岡山から東京へ（新大阪46・京都61・名古屋96・東京193）', () => {
  each('okayama', [
    [45, '新幹線なら、岡山から新大阪の手前まで来ました。'],
    [46, '新幹線なら、岡山から新大阪に着きました。'],
    [61, '新幹線なら、岡山から京都に着きました。'],
    [96, '新幹線なら、岡山から名古屋に着きました。'],
    // 名古屋（96）と東京（193）のあいだ。中間点 144.5
    [144, '新幹線なら、岡山から名古屋を過ぎました。'],
    [145, '新幹線なら、岡山から東京の手前まで来ました。'],
    [193, '新幹線なら、岡山から東京に着きました。'],
    [194, '新幹線なら、岡山から東京に着きました。'],
  ]);
});

describe('#1 新幹線：広島から東京へ（岡山41・新大阪87・京都102・名古屋137・東京234）', () => {
  each('hiroshima', [
    [40, '新幹線なら、広島から岡山の手前まで来ました。'],
    [41, '新幹線なら、広島から岡山に着きました。'],
    // 岡山（41）と新大阪（87）のあいだ。中間点 64
    [63, '新幹線なら、広島から岡山を過ぎました。'],
    [64, '新幹線なら、広島から新大阪の手前まで来ました。'],
    [87, '新幹線なら、広島から新大阪に着きました。'],
    [102, '新幹線なら、広島から京都に着きました。'],
    [137, '新幹線なら、広島から名古屋に着きました。'],
    [234, '新幹線なら、広島から東京に着きました。'],
    [235, '新幹線なら、広島から東京に着きました。'],
  ]);
});

// ---- #3 飛行機 ----

describe('#3 飛行機：東京（羽田）は今までと同じ', () => {
  each('tokyo', [
    [300, '飛行機なら、東京からホノルルへ向かう途中です。'],
    [419, '飛行機なら、東京からホノルルへ向かう途中です。'],
    [420, '飛行機なら、東京からホノルルまで行けました。'],
    [600, '飛行機なら、東京からロサンゼルスまで行けました。'],
    [780, '飛行機なら、東京からニューヨークまで行けました。'],
    [1559, '飛行機なら、東京からニューヨークまで行けました。'],
    [1560, '飛行機なら、東京とニューヨークを1往復できました。'],
    [3120, '飛行機なら、東京とニューヨークを2往復できました。'],
  ]);
});

describe('#3 飛行機：名古屋は中部から（ホノルル470。往復940）', () => {
  each('nagoya', [
    [300, '飛行機なら、中部からホノルルへ向かう途中です。'],
    [469, '飛行機なら、中部からホノルルへ向かう途中です。'],
    [470, '飛行機なら、中部からホノルルまで行けました。'],
    [939, '飛行機なら、中部からホノルルまで行けました。'],
    [940, '飛行機なら、中部とホノルルを1往復できました。'],
    [1879, '飛行機なら、中部とホノルルを1往復できました。'],
    [1880, '飛行機なら、中部とホノルルを2往復できました。'],
  ]);
});

describe('#3 飛行機：京都・大阪は関西から（ホノルル460・ロサンゼルス670。往復1340）', () => {
  for (const origin of ['kyoto', 'osaka'] as const) {
    each(origin, [
      [300, '飛行機なら、関西からホノルルへ向かう途中です。'],
      [459, '飛行機なら、関西からホノルルへ向かう途中です。'],
      [460, '飛行機なら、関西からホノルルまで行けました。'],
      [669, '飛行機なら、関西からホノルルまで行けました。'],
      [670, '飛行機なら、関西からロサンゼルスまで行けました。'],
      [1339, '飛行機なら、関西からロサンゼルスまで行けました。'],
      [1340, '飛行機なら、関西とロサンゼルスを1往復できました。'],
      [2679, '飛行機なら、関西とロサンゼルスを1往復できました。'],
      [2680, '飛行機なら、関西とロサンゼルスを2往復できました。'],
    ]);
  }
});

describe('#3 飛行機：岡山・広島・福岡は福岡から（ホノルル470。往復940）', () => {
  for (const origin of ['okayama', 'hiroshima', 'fukuoka'] as const) {
    each(origin, [
      [300, '飛行機なら、福岡からホノルルへ向かう途中です。'],
      [469, '飛行機なら、福岡からホノルルへ向かう途中です。'],
      [470, '飛行機なら、福岡からホノルルまで行けました。'],
      [939, '飛行機なら、福岡からホノルルまで行けました。'],
      [940, '飛行機なら、福岡とホノルルを1往復できました。'],
      [1880, '飛行機なら、福岡とホノルルを2往復できました。'],
    ]);
  }
});

// ---- #5 prefs.origin（src/state/store.ts。データ互換） ----
// 書き方は tests/share-mode-store.test.ts（shareMode のデータ互換）に合わせる。

const NOW = new Date(2026, 11, 2, 12, 0, 0);

function makeStore(storage: Storage) {
  let n = 0;
  return createStore(storage, { now: () => NOW, newId: () => `id-${++n}` });
}

type SavedJson = { prefs: Record<string, unknown> };
const saved = (storage: FakeStorage): SavedJson => JSON.parse(storage.getItem(STORAGE_KEY) as string);

const ITEM_A = {
  id: 'a',
  title: '本を読む',
  tags: ['読書'],
  area: 'private',
  size: 'short',
  active: true,
  createdAt: '2026-11-01T01:00:00.000Z',
  when: 'any',
};
const LOGS = [{ id: 'l1', itemId: 'a', titleSnapshot: '本を読む', size: 'short', doneAt: '2026-11-30T01:00:00.000Z', kind: 'repeat' }];
const THEMES = [{ id: 'w1', area: 'work', text: '定時で帰る' }];
const THEME_LOG = [{ area: 'work', text: '定時で帰る', from: '2026-11-20' }];
const AVOIDS = [{ id: 'v1', title: '二度寝', createdAt: '2026-11-01T01:00:00.000Z', days: ['2026-11-29'] }];
const VISIT = { days: ['2026-11-29', '2026-11-30'] };
/** この機能より前の形の設定（origin が無い。初期値と違う値を入れて、ほかの設定が残ることを確かめる） */
const OLD_PREFS = {
  area: 'work',
  sizeFilter: 'short',
  sort: 'created',
  lastArea: 'work',
  lastSize: 'long',
  dockOpen: false,
  palette: 'standard',
  installGuideDone: true,
  collapsed: { short: true, long: false },
  dayStartHour: 6,
  weekStart: 0,
  themeBarCollapsed: false,
  recentTags: ['散歩'],
  tutorialDone: true,
  checkHintDone: true,
  shareWorkOn: true,
  shareMode: 'both',
  favoriteTags: ['読書'],
};

/** この機能より前の形の保存データ。prefs を差し替えられる。prefs: null なら prefs そのものを持たない */
function oldData(over: { prefs?: Record<string, unknown> | null } = {}): FakeStorage {
  const data: Record<string, unknown> = {
    version: 1,
    items: [ITEM_A],
    logs: LOGS,
    themes: THEMES,
    themeLog: THEME_LOG,
    avoids: AVOIDS,
    visit: VISIT,
  };
  if (over.prefs !== null) data.prefs = { ...OLD_PREFS, ...over.prefs };
  return new FakeStorage({ [STORAGE_KEY]: JSON.stringify(data) });
}

/** prefs 以外のデータがそのまま読めていること */
function expectOtherDataKept(state: ReturnType<typeof loadState>) {
  expect(state.items).toEqual([ITEM_A]);
  expect(state.logs).toEqual(LOGS);
  expect(state.themes).toEqual(THEMES);
  expect(state.themeLog).toEqual(THEME_LOG);
  expect(state.avoids).toEqual(AVOIDS);
  expect(state.visit).toEqual(VISIT);
}

describe('#5 origin の初期値', () => {
  it("#5 initialState() の prefs は origin: 'tokyo'", () => {
    expect(initialState().prefs.origin).toBe('tokyo');
  });

  it("#5 保存データが無いときの loadState・createStore も origin: 'tokyo'", () => {
    const storage = new FakeStorage();
    expect(loadState(storage, NOW).prefs.origin).toBe('tokyo');
    expect(makeStore(storage).getState().prefs.origin).toBe('tokyo');
  });
});

describe('#5 origin の無い古いデータ', () => {
  it("#5 origin は 'tokyo' で読み、ほかの設定・データはそのまま。退避キーは作らない", () => {
    const storage = oldData();

    for (const s of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(s.prefs).toEqual({ ...OLD_PREFS, origin: 'tokyo' });
      expectOtherDataKept(s);
    }
    expect(storage.keys()).toEqual([STORAGE_KEY]);
  });

  it("#5 prefs そのものが無い古いデータでも origin は 'tokyo'。ほかのデータはそのまま。退避キーは作らない", () => {
    const storage = oldData({ prefs: null });

    const s = loadState(storage, NOW);

    expect(s.prefs.origin).toBe('tokyo');
    expectOtherDataKept(s);
    expect(storage.keys()).toEqual([STORAGE_KEY]);
  });
});

describe('#5 正しい値はそのまま読む', () => {
  it.each(['tokyo', 'nagoya', 'kyoto', 'osaka', 'okayama', 'hiroshima', 'fukuoka'])("#5 origin が '%s' ならそのまま。ほかの設定・データもそのまま", (v) => {
    const storage = oldData({ prefs: { origin: v } });

    for (const s of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(s.prefs).toEqual({ ...OLD_PREFS, origin: v });
      expectOtherDataKept(s);
    }
    expect(storage.keys()).toEqual([STORAGE_KEY]);
  });
});

describe("#5 変な値は 'tokyo' にして読む（ほかのデータは失わない）", () => {
  it.each([
    ['大文字 "Osaka"', 'Osaka'],
    ['表示名 "大阪（新大阪駅）"', '大阪（新大阪駅）'],
    ['選べない都市 "sapporo"', 'sapporo'],
    ['空白つき " osaka"', ' osaka'],
    ['空文字', ''],
    ['数 1', 1],
    ['true', true],
    ['null', null],
    ['オブジェクト', { id: 'osaka' }],
    ['配列', ['osaka']],
  ])("#5 origin が %s → 'tokyo'。ほかの設定・データはそのまま。退避キーは作らない", (_label, v) => {
    const storage = oldData({ prefs: { origin: v } });

    for (const s of [loadState(storage, NOW), makeStore(storage).getState()]) {
      expect(s.prefs).toEqual({ ...OLD_PREFS, origin: 'tokyo' });
      expectOtherDataKept(s);
    }
    expect(storage.keys()).toEqual([STORAGE_KEY]);
  });
});

describe('#5 setPrefs で origin を変える', () => {
  it("#5 'osaka' → 'fukuoka' → 'tokyo' と変えると、そのたびに保存され、読み直しても残る。ほかの設定はそのまま", () => {
    const storage = oldData();
    const store = makeStore(storage);

    store.dispatch({ type: 'setPrefs', patch: { origin: 'osaka' } });

    expect(store.getState().prefs.origin).toBe('osaka');
    expect(saved(storage).prefs.origin).toBe('osaka');
    expect(loadState(storage, NOW).prefs).toEqual({ ...OLD_PREFS, origin: 'osaka' });
    expect(makeStore(storage).getState().prefs.origin).toBe('osaka');

    store.dispatch({ type: 'setPrefs', patch: { origin: 'fukuoka' } });

    expect(store.getState().prefs.origin).toBe('fukuoka');
    expect(saved(storage).prefs.origin).toBe('fukuoka');
    expect(loadState(storage, NOW).prefs).toEqual({ ...OLD_PREFS, origin: 'fukuoka' });

    store.dispatch({ type: 'setPrefs', patch: { origin: 'tokyo' } });

    expect(store.getState().prefs.origin).toBe('tokyo');
    expect(saved(storage).prefs.origin).toBe('tokyo');
    expect(loadState(storage, NOW).prefs).toEqual({ ...OLD_PREFS, origin: 'tokyo' });
    expectOtherDataKept(loadState(storage, NOW));
    expect(storage.keys()).toEqual([STORAGE_KEY]);
  });

  it("#5 ほかの設定だけ setPrefs しても origin は変わらない（'hiroshima' のまま保存される）", () => {
    const storage = oldData({ prefs: { origin: 'hiroshima' } });
    const store = makeStore(storage);

    store.dispatch({ type: 'setPrefs', patch: { shareWorkOn: false } });

    expect(saved(storage).prefs.origin).toBe('hiroshima');
    expect(loadState(storage, NOW).prefs).toEqual({ ...OLD_PREFS, shareWorkOn: false, origin: 'hiroshima' });
  });
});
