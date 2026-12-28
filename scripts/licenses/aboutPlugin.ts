/**
 * 「このアプリについて」の材料を画面へ渡す Vite のプラグイン。
 * - 版とコミットを `import.meta.env.VITE_APP_VERSION` / `VITE_APP_COMMIT` に埋め込む
 * - ライセンスの一覧と全文を `/assets/licenses/` に出す。生成物は git に入れない。
 *   開発サーバーでは、最初に開かれたときに集めて同じ URL で返す
 */
import path from 'node:path';
import type { Plugin } from 'vite';
import { LICENSES_PATH } from '../../src/types/licenses';
import { gitIn, resolveAppVersion } from './appVersion';
import { readLicenseAssets } from './licenseAssets';

interface Options {
  root: string;
  env?: Record<string, string | undefined>;
}

const contentType = (file: string) =>
  `${path.extname(file) === '.json' ? 'application/json' : 'text/plain'}; charset=utf-8`;

export function aboutPlugin({ root, env = process.env }: Options): Plugin {
  return {
    name: 'ta-about',
    config() {
      const { version, commit } = resolveAppVersion(env, gitIn(root));
      return {
        define: {
          'import.meta.env.VITE_APP_VERSION': JSON.stringify(version),
          'import.meta.env.VITE_APP_COMMIT': JSON.stringify(commit)
        }
      };
    },
    generateBundle() {
      for (const [file, source] of readLicenseAssets(root)) {
        this.emitFile({
          type: 'asset',
          fileName: `${LICENSES_PATH.slice(1)}/${file}`,
          source
        });
      }
    },
    configureServer(server) {
      let files: Map<string, string> | null = null;
      server.middlewares.use(LICENSES_PATH, (req, res) => {
        files ??= readLicenseAssets(root);
        const file = (req.url ?? '').split('?')[0].slice(1);
        const body = files.get(file);
        if (body === undefined) {
          res.statusCode = 404;
          res.end();
          return;
        }
        res.setHeader('Content-Type', contentType(file));
        res.end(body);
      });
    }
  };
}
