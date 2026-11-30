// ビルドしたファイルの一覧と版を Service Worker（src/pwa/sw.js）に書き込み、dist/sw.js として出力する Vite プラグイン。
// ライブラリは使わない（要件 N-8：Service Worker は手書き）。
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import type { Plugin } from 'vite';

/** キャッシュするファイルの一覧。先頭は './'（画面）。sw.js と .map は除く */
export function precacheList(fileNames: string[]): string[] {
  const files = [...new Set(fileNames)].filter((f) => f !== 'sw.js' && !f.endsWith('.map') && f !== './').sort();
  return ['./', ...files];
}

/** テンプレートに一覧と版を書き込む */
export function renderSw(template: string, files: string[], version: string): string {
  return template.split('self.__PRECACHE__').join(JSON.stringify(files)).split('__VERSION__').join(version);
}

function listFiles(dir: string, root = dir): string[] {
  let out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out = out.concat(listFiles(p, root));
    else out.push(relative(root, p).split(sep).join('/'));
  }
  return out;
}

export function swPlugin(opts: { template?: string } = {}): Plugin {
  let template = '';
  let publicDir = '';
  return {
    name: 'yaruzo-list-sw',
    apply: 'build',
    // index.html は Vite がこの段階の最後に出力するので、それより後に動かす（index.html を一覧と版に入れるため）
    enforce: 'post',
    configResolved(config) {
      // 起動した場所（カレントディレクトリ）によらず、プロジェクトの場所から探す
      template = resolve(config.root, opts.template ?? 'src/pwa/sw.js');
      publicDir = config.publicDir;
    },
    generateBundle(_options, bundle) {
      // public が読めないときは黙って続けず、ビルドを止める（manifest・アイコンがオフラインで使えなくなるため）
      const publicFiles = publicDir ? listFiles(publicDir) : [];
      const files = precacheList([...Object.keys(bundle), ...publicFiles]);
      // 版：出力したファイルの中身から作る（中身が変わったときだけ新しい版になる）
      const hash = createHash('sha256');
      for (const [name, out] of Object.entries(bundle).sort(([a], [b]) => (a < b ? -1 : 1))) {
        hash.update(name);
        hash.update(out.type === 'chunk' ? out.code : typeof out.source === 'string' ? out.source : Buffer.from(out.source));
      }
      for (const f of publicFiles.sort()) hash.update(f).update(readFileSync(join(publicDir, f)));
      const version = hash.digest('hex').slice(0, 12);
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: renderSw(readFileSync(template, 'utf8'), files, version) });
    },
  };
}
