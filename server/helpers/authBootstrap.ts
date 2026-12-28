import type { PrismaClient } from './prismaClient';
import { logger } from './logger';
import { ensureSetupToken, clearSetupToken, setupTokenPath } from './setupToken';

const MOD = 'authBootstrap';

/**
 * 起動時の認証まわりの初期化。
 *
 * users が0件でも admin を自動生成しない。生成パスワードをログへ平文で出す方式は、
 * ログの閲覧経路（Docker logs / 転送先）に資格情報が残り続けるため廃止した。
 * 代わりにワンタイムのセットアップトークンだけを発行し、web の /setup で
 * 「トークン + 任意のユーザー名 + 任意のパスワード」を入力して初回 admin を作る。
 * トークンの所持＝サーバー本体にアクセスできることの証明なので、/setup が公開でも
 * 第三者に先を越されて乗っ取られる窓は開かない。
 */
export async function runAuthBootstrap(db: PrismaClient, dataDir: string): Promise<void> {
  const count = await db.user.count();
  if (count > 0) {
    await promoteLegacyAdmin(db);
    // auth:reset 等 web 以外の経路でユーザーが作られた場合に古いトークンを残さない
    await clearSetupToken(dataDir);
    return;
  }

  // 既存ファイルがあれば同じ値を再利用する（再起動をまたいでトークンが変わらない）
  const token = await ensureSetupToken(dataDir);
  logger.warn(MOD, 'setup_token_issued', { token, file: setupTokenPath(dataDir) });
}

/**
 * マルチユーザー化以前に作られた DB の救済。role カラム追加時に既存ユーザーは
 * 全員 @default("user") で埋まるため、admin 不在のまま起動させないための移行処理。
 *
 * 「admin が0人なら最古を昇格」を無条件に恒久実行すると、admin が自分を誤って降格
 * させた後の再起動で無関係なユーザーが黙って昇格する**権限昇格経路**になる。
 * そのため users が1人だけの DB（＝マルチユーザー化前から使っている DB）に限定する。
 */
export async function promoteLegacyAdmin(db: PrismaClient): Promise<void> {
  const adminCount = await db.user.count({ where: { role: 'admin' } });
  if (adminCount > 0) return;

  const total = await db.user.count();
  if (total !== 1) {
    // 複数ユーザーが居るのに admin が0人 = 運用ミス。自動で権限を配らず警告に留める
    logger.warn(MOD, 'no_admin_user_found', { userCount: total });
    return;
  }

  const only = await db.user.findFirst({ orderBy: { createdAt: 'asc' } });
  if (!only) return;
  await db.user.update({ where: { id: only.id }, data: { role: 'admin' } });
  logger.warn(MOD, 'legacy_user_promoted_to_admin', { username: only.username });
}
