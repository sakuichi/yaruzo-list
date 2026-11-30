// 端末の判定（要件 O-1）。iPhone・iPad の Safari で、ホーム画面から開いていないときだけ、ホーム画面追加の案内を出す。
export interface PlatformEnv {
  userAgent: string;
  maxTouchPoints: number;
  /** navigator.standalone。iOS の Safari にだけある（ホーム画面から開くと true）。ほかの環境では undefined */
  standalone: boolean | undefined;
}

/** iOS のほかのブラウザ・アプリ内ブラウザ（ホーム画面に追加する手順が Safari と違う、またはできない） */
const NOT_SAFARI = /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|YaBrowser|DuckDuckGo|GSA\/|Line\/|FBAN|FBAV|Instagram|Twitter|MicroMessenger/i;

export function shouldShowInstallGuide(env: PlatformEnv): boolean {
  if (env.standalone !== false) return false;
  const ua = env.userAgent;
  const iOS = /iPhone|iPod|iPad/.test(ua) || (/Macintosh/.test(ua) && env.maxTouchPoints > 1);
  if (!iOS) return false;
  return /Safari\//.test(ua) && !NOT_SAFARI.test(ua);
}
