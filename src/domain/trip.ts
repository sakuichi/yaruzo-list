// 積み上げ時間を「出発地からどこまで行けたか」の文にする（要件 H-4。出発地は 30章）。
// 所要時間は 2026-11-30・2026-12-02 に時刻表サイトで確かめた目安（docs/architecture.html の 9章・30章）。

export type Origin = 'tokyo' | 'nagoya' | 'kyoto' | 'osaka' | 'okayama' | 'hiroshima' | 'fukuoka';

/** 設定で選べる出発地（並びのまま出す） */
export const ORIGINS: readonly { id: Origin; label: string }[] = [
  { id: 'tokyo', label: '東京' },
  { id: 'nagoya', label: '名古屋' },
  { id: 'kyoto', label: '京都' },
  { id: 'osaka', label: '大阪（新大阪駅）' },
  { id: 'okayama', label: '岡山' },
  { id: 'hiroshima', label: '広島' },
  { id: 'fukuoka', label: '福岡（博多駅）' },
];

/** 環状線は 2分で1駅（山手線：1周 約60分・30駅。大阪環状線：1周 約40分・19駅） */
const LOOP_MIN_PER_STATION = 2;
/** 東海道・山陽新幹線（のぞみ）の駅と、東京からの所要分。ほかの出発地からの分は、この差で求める */
const LINE: readonly [string, number][] = [
  ['東京', 0],
  ['名古屋', 97],
  ['京都', 132],
  ['新大阪', 147],
  ['岡山', 193],
  ['広島', 234],
  ['博多', 297],
];
/** 出発地の駅（LINE の名前） */
const STATION: Record<Origin, string> = {
  tokyo: '東京',
  nagoya: '名古屋',
  kyoto: '京都',
  osaka: '新大阪',
  okayama: '岡山',
  hiroshima: '広島',
  fukuoka: '博多',
};
/** 1時間より前の環状線（無い出発地は 1分から新幹線で数える） */
const LOOP: Partial<Record<Origin, string>> = { tokyo: '山手線', osaka: '大阪環状線' };

/** 飛行機：出発地に近い空港と、行き先までの片道の所要分（目安）。往復は最後の行き先と */
interface Airport {
  /** 文の「◯◯から」 */
  from: string;
  flights: readonly [string, number][];
}
const HANEDA: Airport = { from: '東京', flights: [['ホノルル', 420], ['ロサンゼルス', 600], ['ニューヨーク', 780]] };
const CHUBU: Airport = { from: '中部', flights: [['ホノルル', 470]] };
const KANSAI: Airport = { from: '関西', flights: [['ホノルル', 460], ['ロサンゼルス', 670]] };
const FUKUOKA: Airport = { from: '福岡', flights: [['ホノルル', 470]] };
const AIRPORT: Record<Origin, Airport> = {
  tokyo: HANEDA,
  nagoya: CHUBU,
  kyoto: KANSAI,
  osaka: KANSAI,
  okayama: FUKUOKA,
  hiroshima: FUKUOKA,
  fukuoka: FUKUOKA,
};

const SHINKANSEN_FROM = 60;
const FLIGHT_FROM = 300;

/** 「25分」「3時間」「3時間25分」 */
export function formatTotal(min: number): string {
  if (min < 60) return `${min}分`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `${h}時間` : `${h}時間${m}分`;
}

/** 出発地から遠い方の終点へ向かう、途中の駅と所要分（出発地は含まない） */
function route(origin: Origin): [string, number][] {
  const at = LINE.findIndex(([name]) => name === STATION[origin]);
  const t0 = LINE[at][1];
  const toWest = LINE[LINE.length - 1][1] - t0 >= t0; // 博多までの方が遠い（同じなら博多へ）
  const stops = toWest ? LINE.slice(at + 1) : LINE.slice(0, at).reverse();
  return stops.map(([name, t]) => [name, Math.abs(t - t0)]);
}

function shinkansen(min: number, origin: Origin): string {
  const stops = route(origin);
  const head = `新幹線なら、${STATION[origin]}から`;
  const exact = stops.find(([, t]) => t === min);
  if (exact) return `${head}${exact[0]}に着きました。`;
  const [first, firstT] = stops[0];
  if (min < firstT) return `${head}${first}の手前まで来ました。`;
  const [last, lastT] = stops[stops.length - 1];
  if (min > lastT) return `${head}${last}に着きました。`;
  // 2駅のあいだ：前半は「前の駅を過ぎました」、中間点からは「次の駅の手前まで来ました」
  const next = stops.findIndex(([, t]) => t > min);
  const [prev, prevT] = stops[next - 1];
  const [nextName, nextT] = stops[next];
  return min < (prevT + nextT) / 2 ? `${head}${prev}を過ぎました。` : `${head}${nextName}の手前まで来ました。`;
}

function flight(min: number, origin: Origin): string {
  const { from, flights } = AIRPORT[origin];
  const [farthest, farT] = flights[flights.length - 1];
  const roundTrip = farT * 2;
  if (min >= roundTrip) return `飛行機なら、${from}と${farthest}を${Math.floor(min / roundTrip)}往復できました。`;
  const reached = flights.filter(([, t]) => t <= min).pop();
  if (!reached) return `飛行機なら、${from}から${flights[0][0]}へ向かう途中です。`;
  return `飛行機なら、${from}から${reached[0]}まで行けました。`;
}

/** 積み上げ時間（分）を乗り物の文にする。0以下は null（文を出さない）。出発地を省くと東京から */
export function tripSentence(min: number, origin: Origin = 'tokyo'): string | null {
  if (min <= 0) return null;
  const loop = LOOP[origin];
  if (loop && min < SHINKANSEN_FROM) {
    const n = Math.floor(min / LOOP_MIN_PER_STATION);
    return n >= 1 ? `${loop}なら、${n}駅分進みました。` : `${loop}なら、もうすぐ次の駅です。`;
  }
  if (min < FLIGHT_FROM) return shinkansen(min, origin);
  return flight(min, origin);
}
