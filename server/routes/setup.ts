import { Router } from 'express';
import type { RequestHandler } from 'express';
import type { PrismaClient } from '../helpers/prismaClient';
import { asyncHandler } from '../helpers/asyncHandler';
import { HttpError } from '../helpers/HttpError';
import { mapPrismaError } from '../helpers/prismaErrorHandler';
import {
  hashPassword,
  createSession,
  getCookieOptions,
  createLoginRateLimiter,
  COOKIE_NAME
} from '../helpers/auth';
import { readSetupToken, verifySetupToken, clearSetupToken } from '../helpers/setupToken';
import { runUserSettingsBootstrap } from '../helpers/userSettingsBootstrap';
import { logger } from '../helpers/logger';

const MOD = 'setup';
const MIN_PASSWORD_LENGTH = 8;

/**
 * 「users が0件か判定 → admin 作成 → トークン破棄」を直列化するためのチェーン。
 *
 * 並行 POST が2本とも user.count() === 0 を読むと admin が2人できる（片方は
 * セットアップ画面を知っている第三者かもしれない）。texture-archive は app.listen 1本の
 * 単一プロセスなので、プロセス内の Promise チェーンで排他すれば十分。
 * 複数プロセス構成に変えるなら DB のユニーク制約かロック行に置き換えること。
 */
let setupChain: Promise<unknown> = Promise.resolve();

function serialize<T>(task: () => Promise<T>): Promise<T> {
  // 直前の結果（成功/失敗どちらでも）を待ってから走らせる。
  // チェーン自体は常に解決させ、1本の失敗で以後が詰まらないようにする
  const next = setupChain.then(task, task);
  setupChain = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function parseBody(body: unknown): { token: string; username: string; password: string } {
  const { token, username, password } = (body ?? {}) as Record<string, unknown>;
  if (typeof token !== 'string' || !token.trim()) {
    throw new HttpError(400, 'セットアップトークンは必須です');
  }
  if (typeof username !== 'string' || !username.trim()) {
    throw new HttpError(400, 'ユーザー名は必須です');
  }
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    throw new HttpError(400, `パスワードは${MIN_PASSWORD_LENGTH}文字以上で入力してください`);
  }
  return { token: token.trim(), username: username.trim(), password };
}

/**
 * 初回セットアップ（ワンタイムトークン方式）。
 *
 * users が0件のときだけ開く公開ルート。トークンの所持＝サーバー本体（起動ログ /
 * data ディレクトリ）にアクセスできることの証明なので、この経路が公開されても
 * 第三者が先に admin を作って乗っ取ることはできない。
 */
export function createSetupRouter(
  db: PrismaClient,
  dataDir: string,
  rateLimiter?: RequestHandler
): Router {
  // 未認証で叩ける以上、総当たりを抑える。login と同じ IP+ユーザー名キーの実装を流用する
  const limiter = rateLimiter ?? createLoginRateLimiter({ max: 10 });
  const router = Router();

  router.get(
    '/status',
    asyncHandler(async (_req, res) => {
      res.json({ needsSetup: (await db.user.count()) === 0 });
    })
  );

  router.post(
    '/',
    limiter,
    asyncHandler(async (req, res) => {
      const { id, username, role, expiresAt, sessionId } = await serialize(async () => {
        // ① 済み判定が先。セットアップ済みの環境では入力の形もトークンの正否も
        //    一切返さない（「このサーバーは未セットアップか」以外を漏らさない）
        if ((await db.user.count()) > 0) {
          throw new HttpError(409, '既にセットアップは完了しています');
        }

        // ② 入力検証。トークン照合の前に済ませて、無効な入力で argon2 を回さない
        const input = parseBody(req.body);

        // ③ トークン照合
        const stored = await readSetupToken(dataDir);
        if (!stored || !verifySetupToken(stored, input.token)) {
          logger.warn(MOD, 'setup_token_mismatch');
          throw new HttpError(403, 'セットアップトークンが正しくありません');
        }

        // ④ ここで初めてハッシュ化する。argon2 は1回 50〜100ms かかるため、
        //    トークン照合より前に置くと未認証の CPU 枯渇攻撃の的になる
        const passwordHash = await hashPassword(input.password);

        // ⑤ 初回ユーザーは必ず admin（管理操作できない DB を作らせない）
        const user = await db.user
          .create({
            data: { username: input.username, passwordHash, role: 'admin' },
            select: { id: true, username: true, role: true }
          })
          .catch((e) => mapPrismaError(e, { duplicate: '同名のユーザーが既に存在します' }));

        const session = await createSession(db, user.id, req);

        // ⑥ 成功したときだけトークンを破棄する。失敗時に消すと打ち間違い1回で
        //    セットアップ不能になるため、ここより前では絶対に消さない
        await clearSetupToken(dataDir);
        logger.warn(MOD, 'initial_admin_created', { username: user.username });

        return { ...user, expiresAt: session.expiresAt, sessionId: session.id };
      });

      // 起動時（server/index.ts）は admin 不在で保留された settings.json の移送を、
      // 初代 admin が生まれた今ここで走らせる。次の再起動まで待つと、その間に
      // ユーザーがビューア設定を触った時点で移送先が埋まり（upsert は既存を上書き
      // しない）、旧設定が二度と拾われなくなる。
      // 失敗してもユーザー作成とセッション発行は済んでいるのでレスポンスは返す
      try {
        await runUserSettingsBootstrap(db, dataDir);
      } catch (e) {
        logger.error(MOD, 'user_settings_bootstrap_failed', e);
      }

      res.cookie(COOKIE_NAME, sessionId, getCookieOptions(expiresAt, req));
      res.status(201).json({ user: { id, username, role } });
    })
  );

  return router;
}
