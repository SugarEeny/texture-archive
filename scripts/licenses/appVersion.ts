/**
 * 画面に出す版とコミットを決める。Docker のビルドには git も .git も無いので、
 * 環境変数（Dockerfile の ARG。GitHub Actions が渡す）を先に見て、無ければ git に聞く。
 */
import { execFileSync } from 'node:child_process';

export interface AppVersion {
  /** `v` で始まるタグ。無ければ空（画面は「開発版」と出す） */
  version: string;
  commit: string;
}

type Env = Record<string, string | undefined>;
type RunGit = (args: readonly string[]) => string | null;

const COMMIT_LENGTH = 8;

export function gitIn(root: string): RunGit {
  return (args) => {
    try {
      return execFileSync('git', [...args], {
        cwd: root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore']
      });
    } catch {
      return null;
    }
  };
}

export function resolveAppVersion(env: Env, git: RunGit): AppVersion {
  const version = env.APP_VERSION || git(['describe', '--tags', '--exact-match'])?.trim() || '';
  const commit = env.APP_COMMIT || git(['rev-parse', 'HEAD'])?.trim() || '';
  return { version: /^v\d/.test(version) ? version : '', commit: commit.slice(0, COMMIT_LENGTH) };
}
