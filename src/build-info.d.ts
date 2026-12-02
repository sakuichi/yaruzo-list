// ビルドのときに vite.config.ts の define が埋め込む値（38章）。開発サーバー・テストでは null
declare const __APP_BUILD__: import('./domain/version').AppBuild | null;
