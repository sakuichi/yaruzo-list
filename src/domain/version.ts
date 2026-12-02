// 設定画面に出すバージョンの文（38章 案1）。ビルドした日時（日本時間）とコミットの先頭7文字。
// ビルドのときに vite.config.ts が __APP_BUILD__ として埋め込む。開発中・テストでは null。

export interface AppBuild {
  /** ビルドした日時（ISO） */
  time: string;
  /** git の短いハッシュ（読めなければ 'unknown'） */
  commit: string;
}

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
const pad = (n: number) => String(n).padStart(2, '0');

/** 日本時間の「YYYY.MM.DD HH:mm」。端末のタイムゾーンに左右されないよう、UTC に9時間足して読む */
function jstLabel(iso: string): string | null {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  const d = new Date(t + JST_OFFSET_MS);
  return `${d.getUTCFullYear()}.${pad(d.getUTCMonth() + 1)}.${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** 例：{ time: '2026-12-02T13:59:00Z', commit: '6d4f4ea' } → '2026.12.02 22:59（6d4f4ea）'。null（開発中）→ '開発中' */
export function versionLabel(build: AppBuild | null): string {
  if (!build) return '開発中';
  const time = jstLabel(build.time) ?? '不明';
  const commit = build.commit && build.commit !== 'unknown' ? build.commit : '不明';
  return `${time}（${commit}）`;
}
