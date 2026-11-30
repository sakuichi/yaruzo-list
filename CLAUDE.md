# やるぞリスト（yaruzo-list）
隙間時間に使う、ブラウザだけで動くやりたいことリスト（PWA）。

## コマンド
- 開発サーバー：`npm run dev`（PowerShellでは `npm.cmd run dev`）→ http://localhost:5173/yaruzo-list/
- テスト：`npm test`（Vitest。テストは `tests/` に置く）
- 型チェック＋ビルド：`npm run build`（出力先は `dist/`）
- E2E：`npm run test:e2e`（Playwright。毎回ビルドして vite preview で配信。PC＝Chromium、iPhone相当＝WebKit）
- iPhone実機で確認：`npm run dev -- --host`（PowerShellでは `npm.cmd run dev -- --host`。`--host` がないとスマホから開けない）→ iPhone（同じWi-Fi）のSafariで、Network のURLのうち「Wi-Fi」と書かれた行（192.168.… のもの）を開く。Tailscale の行（169.254.…）は開けない。同じWi-Fiの他の端末からも見えるので、家のWi-Fiでだけ使い、終わったら止める
- `npm test` は scripts/vitest.mjs 経由（ドライブ文字が小文字の c:\ から Vitest を起動すると全テストが失敗する Windows の問題を避けるため）

## ドキュメント（docs/。ブラウザで開く）
- 要件：docs/requirements.html（IDで参照する。例：E-1）
- 構成図：docs/architecture.html（構成が変わったら必ず更新する）
- 配置：docs/wireframe.html ／ 見た目：docs/design.html（こちらが正）

## このプロジェクトの決まりごと
- データは端末の中だけ。アプリから外部へ通信しない（CDN・外部フォント・解析ツールも使わない）
- localStorage のキーは `yaruzo-list:` で始める。`localStorage.clear()` は使わない
- ロジックは `src/domain/` の純粋関数（状態と入力を受け取り、新しい状態を返す）。localStorage に読み書きするのは `src/state/store.ts` だけ
- 「1日」の区切りの初期値は朝4時、週の始まりの初期値は月曜。どちらも設定で変えられる（`src/domain/day.ts` に集約。区切りは prefs から渡す）
- 配色は色弱への配慮の基準（要件 N-11）を満たすものだけ
- GitHub リポジトリは機能ができるまで非公開。公開はユーザーの承認を得てから

## skillの使いどころ
- 機能の追加・改修：`/feature` の手順で進める
- 画面の見た目を作る・変える：frontend-design を使い、docs/design.html の方針（ワイヤーの配置、分野の色、色弱への配慮）に合わせる。作ったらスクショで点検する
