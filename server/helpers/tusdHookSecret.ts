import fs from 'fs';
import path from 'path';
import { randomBytes } from 'crypto';

export type TusdHookSecretResult =
  { ok: true; secret: string | undefined } | { ok: false; message: string };

/**
 * 自動生成したシークレットの置き場所（data/ 直下）。tusd のコンテナは同じ data/ をマウントしており、
 * docker-compose.yml の起動コマンドがこのファイルを待って読み、hooks-http の URL に載せる。
 * 名前を変えるときは compose 側も合わせて直す
 */
export const TUSD_HOOK_SECRET_FILE = '.tusd-hook-secret';

const FILE_MODE = 0o600;

/** URL のパスの 1 区切りにそのまま載せられる文字（RFC 3986 の unreserved） */
const URL_SAFE = /^[A-Za-z0-9._~-]+$/;

/**
 * tusd → Express の post-finish フックを認証する共有シークレットを決める。
 *
 * フックの口は認証の外にあり Express のポートは公開されているので、本番では必ず照合する。
 * 決める順: 環境変数 `TUSD_HOOK_SECRET` → `data/.tusd-hook-secret` → 無ければ（空でも）作って保存。
 * 利用者が .env に何も書かなくても認証付きになるようにするため。開発は環境変数だけを見て、
 * 空なら照合を飛ばす（開発用の tusd は package.json の dev:tusd で環境変数から起動するため）。
 *
 * 起動時に 1 回だけ呼ぶので同期 fs を使う（リクエストの経路ではない）。
 */
export function loadTusdHookSecret(
  dataDir: string,
  env: { NODE_ENV?: string; TUSD_HOOK_SECRET?: string }
): TusdHookSecretResult {
  const fromEnv = env.TUSD_HOOK_SECRET?.trim() ?? '';
  if (fromEnv.length > 0) {
    return URL_SAFE.test(fromEnv)
      ? { ok: true, secret: fromEnv }
      : {
          ok: false,
          message: 'TUSD_HOOK_SECRET に使えるのは英数字と . _ ~ - だけです（URL のパスに載るため）'
        };
  }
  if (env.NODE_ENV !== 'production') return { ok: true, secret: undefined };
  return loadOrCreateSecretFile(dataDir);
}

function loadOrCreateSecretFile(dataDir: string): TusdHookSecretResult {
  const file = path.join(dataDir, TUSD_HOOK_SECRET_FILE);
  try {
    const saved = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim() : '';
    if (saved.length > 0) {
      // 人が置いた値かもしれないので、使えなくても書き換えずに知らせる
      return URL_SAFE.test(saved)
        ? { ok: true, secret: saved }
        : {
            ok: false,
            message: `${TUSD_HOOK_SECRET_FILE} の値に使えない文字があります（英数字と . _ ~ - のみ）。ファイルを消して再起動すると作り直します`
          };
    }
    const secret = randomBytes(32).toString('hex');
    // .tmp へ書いて rename する。tusd 側は「ファイルがある＝書き終わっている」として読むため
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, secret, { encoding: 'utf8', mode: FILE_MODE });
    fs.renameSync(tmp, file);
    // writeFile の mode は新規作成時しか効かない（緩い権限の .tmp が残っていた場合）ため締め直す
    fs.chmodSync(file, FILE_MODE);
    return { ok: true, secret };
  } catch (err) {
    return {
      ok: false,
      message: `${TUSD_HOOK_SECRET_FILE} を作れませんでした（${(err as Error).message}）。TUSD_HOOK_SECRET を設定するか、data/ に書き込めるようにしてください`
    };
  }
}
