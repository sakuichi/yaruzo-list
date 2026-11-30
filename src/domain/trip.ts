// 積み上げ時間を「東京からどこまで行けたか」の文にする（要件 H-4）。
// 所要時間は 2026-11-30 に時刻表サイトで確かめた目安（docs/architecture.html の 9章）。

/** 山手線：1周 約60分・30駅なので、2分で1駅 */
const YAMANOTE_MIN_PER_STATION = 2;
/** 東海道・山陽新幹線（のぞみ）の、東京からの所要分 */
const SHINKANSEN: readonly [string, number][] = [
  ['名古屋', 97],
  ['京都', 132],
  ['新大阪', 147],
  ['岡山', 193],
  ['広島', 234],
  ['博多', 297],
];
/** 飛行機（羽田から片道）の所要分 */
const FLIGHTS: readonly [string, number][] = [
  ['ホノルル', 420],
  ['ロサンゼルス', 600],
  ['ニューヨーク', 780],
];
const SHINKANSEN_FROM = 60;
const FLIGHT_FROM = 300;
/** 東京とニューヨークの往復 */
const NY_ROUND_TRIP = 780 * 2;

/** 「25分」「3時間」「3時間25分」 */
export function formatTotal(min: number): string {
  if (min < 60) return `${min}分`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `${h}時間` : `${h}時間${m}分`;
}

function shinkansen(min: number): string {
  const head = '新幹線なら、東京から';
  const exact = SHINKANSEN.find(([, t]) => t === min);
  if (exact) return `${head}${exact[0]}に着きました。`;
  const [first, firstT] = SHINKANSEN[0];
  if (min < firstT) return `${head}${first}の手前まで来ました。`;
  const [last, lastT] = SHINKANSEN[SHINKANSEN.length - 1];
  if (min > lastT) return `${head}${last}に着きました。`;
  // 2駅のあいだ：前半は「前の駅を過ぎました」、中間点からは「次の駅の手前まで来ました」
  const next = SHINKANSEN.findIndex(([, t]) => t > min);
  const [prev, prevT] = SHINKANSEN[next - 1];
  const [nextName, nextT] = SHINKANSEN[next];
  return min < (prevT + nextT) / 2 ? `${head}${prev}を過ぎました。` : `${head}${nextName}の手前まで来ました。`;
}

function flight(min: number): string {
  if (min >= NY_ROUND_TRIP) return `飛行機なら、東京とニューヨークを${Math.floor(min / NY_ROUND_TRIP)}往復できました。`;
  const reached = FLIGHTS.filter(([, t]) => t <= min).pop();
  if (!reached) return `飛行機なら、東京から${FLIGHTS[0][0]}へ向かう途中です。`;
  return `飛行機なら、東京から${reached[0]}まで行けました。`;
}

/** 積み上げ時間（分）を乗り物の文にする。0以下は null（文を出さない） */
export function tripSentence(min: number): string | null {
  if (min <= 0) return null;
  if (min < SHINKANSEN_FROM) {
    const n = Math.floor(min / YAMANOTE_MIN_PER_STATION);
    return n >= 1 ? `山手線なら、${n}駅分進みました。` : '山手線なら、もうすぐ次の駅です。';
  }
  if (min < FLIGHT_FROM) return shinkansen(min);
  return flight(min);
}
