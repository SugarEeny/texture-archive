import type { PrismaClient } from '../prismaClient';
import { hashPassword } from '../auth';

/** パスワードの最小長（setup / パスワード変更ルートと同じ規則） */
export const MIN_PASSWORD_LENGTH = 8;

/**
 * 管理者パスワードのリセット（CLI から使う）。
 * - 既存ユーザーならハッシュを差し替え、無効化も解除する
 * - 居なければ admin で作る（admin が全滅した時の復旧手段なので 'user' にしない）
 * - そのユーザーの既存セッションは全て削除する
 */
export async function resetUserPassword(
  db: PrismaClient,
  { username, password }: { username: string; password: string }
): Promise<{ username: string }> {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`パスワードは${MIN_PASSWORD_LENGTH}文字以上で入力してください`);
  }
  const passwordHash = await hashPassword(password);
  const user = await db.user.upsert({
    where: { username },
    update: { passwordHash, disabledAt: null },
    create: { username, passwordHash, role: 'admin' }
  });
  await db.session.deleteMany({ where: { userId: user.id } });
  return { username: user.username };
}
