// Vitest の起動用。
// Windows では、ドライブ文字が小文字（c:\）のフォルダ（VS Code のターミナルなど）から Vitest を起動すると、
// 同じファイルが別物として二重に読み込まれ、全テストが失敗する。
// 実際のフォルダ名（C:\）に正してから Vitest を起動して避ける。
import { realpathSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const cwd = realpathSync.native(process.cwd());
const vitest = join(cwd, 'node_modules', 'vitest', 'vitest.mjs');
const result = spawnSync(process.execPath, [vitest, ...process.argv.slice(2)], { cwd, stdio: 'inherit' });
process.exit(result.status ?? 1);
