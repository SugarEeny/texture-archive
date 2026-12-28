import { Router } from 'express';
import type { PrismaClient } from '../helpers/prismaClient';
import { asyncHandler } from '../helpers/asyncHandler';
import { HttpError } from '../helpers/HttpError';
import { mapPrismaError } from '../helpers/prismaErrorHandler';
import { invalidateUserScope } from '../middleware/accessScope';
import { invalidateApiKeysForUser } from '../middleware/apiKeyAuth';
import {
  hashPassword,
  deleteAllUserSessions,
  isValidRole,
  createRequireAdmin
} from '../helpers/auth';

const MIN_PASSWORD_LENGTH = 8;

/** レスポンスに載せてよいフィールド。passwordHash を絶対に含めない */
const USER_SELECT = {
  id: true,
  username: true,
  role: true,
  disabledAt: true,
  allowUnratedContent: true,
  createdAt: true,
  updatedAt: true,
  maturityAllows: { select: { maturityRatingId: true } }
} as const;

/** 管理画面が扱いやすいよう maturityAllows を id 配列へ均す */
type UserRow = { maturityAllows: { maturityRatingId: string }[] };
const toResponse = <T extends UserRow>(u: T) => ({
  ...u,
  maturityAllows: u.maturityAllows.map((a) => a.maturityRatingId)
});

function assertPassword(password: unknown): asserts password is string {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    throw new HttpError(400, `パスワードは${MIN_PASSWORD_LENGTH}文字以上で入力してください`);
  }
}

/**
 * admin が0人になる操作を拒否する。降格・無効化・削除の3経路すべてで通す。
 * 1経路でも塞ぎ忘れると「誰も管理操作できない DB」が作れてしまう。
 */
async function assertNotLastAdmin(db: PrismaClient, targetId: string): Promise<void> {
  const target = await db.user.findUnique({ where: { id: targetId } });
  if (!target || target.role !== 'admin' || target.disabledAt) return;

  const activeAdmins = await db.user.count({ where: { role: 'admin', disabledAt: null } });
  if (activeAdmins <= 1) {
    throw new HttpError(409, '最後の管理者は降格・無効化・削除できません');
  }
}

export function createUsersRouter(db: PrismaClient) {
  const router = Router();

  // GET も含め全操作が admin 限定。パスを '/users' に限定するのが要点で、
  // router.use(createRequireAdmin()) と書くと本ルータを素通りする他の /api
  // リクエストまで 403 になる（Express の router.use はマッチしない要求も通る）
  router.use('/users', createRequireAdmin());

  router.get(
    '/users',
    asyncHandler(async (_req, res) => {
      const users = await db.user.findMany({
        select: USER_SELECT,
        orderBy: { createdAt: 'asc' }
      });
      res.json(users.map(toResponse));
    })
  );

  router.post(
    '/users',
    asyncHandler(async (req, res) => {
      const { username, password, role } = req.body ?? {};
      if (typeof username !== 'string' || !username.trim()) {
        throw new HttpError(400, 'username は必須です');
      }
      assertPassword(password);
      if (role !== undefined && !isValidRole(role)) {
        throw new HttpError(400, 'role は admin / user のいずれかです');
      }

      try {
        const user = await db.user.create({
          data: {
            username: username.trim(),
            passwordHash: await hashPassword(password),
            role: role ?? 'user'
          },
          select: USER_SELECT
        });
        res.status(201).json(toResponse(user));
      } catch (e) {
        mapPrismaError(e, { duplicate: '同名のユーザーが既に存在します' });
      }
    })
  );

  router.put(
    '/users/:id',
    asyncHandler(async (req, res) => {
      const id = req.params.id as string;
      // ホワイトリスト方式。id / passwordHash / createdAt を直接書き換えられないようにする
      const { username, password, role, disabled, allowUnratedContent, maturityAllows } =
        req.body ?? {};

      if (role !== undefined && !isValidRole(role)) {
        throw new HttpError(400, 'role は admin / user のいずれかです');
      }
      if (password !== undefined) assertPassword(password);
      if (maturityAllows !== undefined) {
        if (!Array.isArray(maturityAllows) || maturityAllows.some((v) => typeof v !== 'string')) {
          throw new HttpError(400, 'maturityAllows は文字列の配列です');
        }
      }

      const existing = await db.user.findUnique({ where: { id } });
      if (!existing) throw new HttpError(404, 'ユーザーが見つかりません');

      // 自分自身の無効化・降格は拒否する（誤操作で自分を締め出す / 管理権限を失うのを防ぐ。削除と同じ並び）。
      // admin が複数居ても止めるので、assertNotLastAdmin より先に判定する。
      // req.user は Cookie セッションでも API キーでも操作している本人（キーの持ち主）を指す
      if (req.user?.id === id) {
        if (disabled === true) {
          throw new HttpError(409, '自分自身は無効化できません');
        }
        if (role === 'user' && existing.role === 'admin') {
          throw new HttpError(409, '自分自身は降格できません');
        }
      }

      // admin を実質0人にする操作（降格 / 無効化）は拒否する
      if (role === 'user' || disabled === true) {
        await assertNotLastAdmin(db, id);
      }

      const data: Record<string, unknown> = {};
      if (typeof username === 'string' && username.trim()) data.username = username.trim();
      if (role !== undefined) data.role = role;
      if (typeof allowUnratedContent === 'boolean') {
        data.allowUnratedContent = allowUnratedContent;
      }
      if (disabled !== undefined) data.disabledAt = disabled ? new Date() : null;
      if (password !== undefined) data.passwordHash = await hashPassword(password);

      try {
        const user = await db.user.update({ where: { id }, data, select: USER_SELECT });

        // 許可レーティングは丸ごと置き換える（空配列 = 制限なしに戻す）
        if (maturityAllows !== undefined) {
          await db.userMaturityAllow.deleteMany({ where: { userId: id } });
          if (maturityAllows.length > 0) {
            await db.userMaturityAllow.createMany({
              data: (maturityAllows as string[]).map((maturityRatingId) => ({
                userId: id,
                maturityRatingId
              }))
            });
          }
        }

        // パスワード変更・無効化はセッションを残すと変更が無意味になる。
        // Cookie 破棄ではなく Session 行の削除で失効させる（validateSession が毎回 DB を引く）
        if (password !== undefined || disabled === true) {
          await deleteAllUserSessions(db, id);
        }
        // 視聴制限のスコープはキャッシュされるため、変更したら明示的に捨てる
        invalidateUserScope(id);
        // API キーの検証結果も role / disabledAt をキャッシュしている。
        // 捨てないと降格・無効化が最大 CACHE_TTL_MS のあいだ効かない
        // （パスワード変更ではキーを失効させない。PAT と同じく独立した資格情報のため）
        if (role !== undefined || disabled !== undefined) invalidateApiKeysForUser(id);
        // maturityAllows を更新した場合は最新値で返し直す
        const fresh =
          maturityAllows === undefined
            ? user
            : ((await db.user.findUnique({ where: { id }, select: USER_SELECT })) ?? user);
        res.json(toResponse(fresh));
      } catch (e) {
        mapPrismaError(e, {
          duplicate: '同名のユーザーが既に存在します',
          notFound: 'ユーザーが見つかりません'
        });
      }
    })
  );

  router.delete(
    '/users/:id',
    asyncHandler(async (req, res) => {
      const id = req.params.id as string;

      const existing = await db.user.findUnique({ where: { id } });
      if (!existing) throw new HttpError(404, 'ユーザーが見つかりません');

      // 誤操作で自分のアカウントを消すと、その場でログイン不能になる
      if (req.user?.id === id) {
        throw new HttpError(409, '自分自身は削除できません');
      }
      await assertNotLastAdmin(db, id);

      // Session / ApiKey / ContentProgress / ContentBookmark / UserSetting /
      // UserMaturityAllow は schema 側の onDelete: Cascade で連鎖削除される
      await db.user.delete({ where: { id } });
      // 行が消えてもキャッシュに残ったキーは通ってしまうため明示的に捨てる
      invalidateApiKeysForUser(id);
      res.json({ success: true });
    })
  );

  return router;
}
