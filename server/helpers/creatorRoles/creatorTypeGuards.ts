import { HttpError } from '../HttpError';
import type { PrismaClient } from '../prismaClient';
import { BUILTIN_CREATOR_TYPE_IDS } from '../../config/masterData';

/** CreatorType.id の長さ上限。パターンと別に持つのは zod のメッセージに数を出すため */
export const CREATOR_TYPE_ID_MAX_LENGTH = 32;

/**
 * CreatorType.id の形式: 小文字英数字とハイフンのみ。
 * URL のパス（`/creator-types/:id`）にそのまま載る id なので、`/` や `.` や空白を紛れ込ませない。
 * `apiScopeRules.ts` の専用ルール `^/creator-types(/[a-z0-9-]+)?$` と同じ文字クラスにしておくこと
 * （こちらが緩いと、作れるのに認可表で捕まらない id ができる）。
 */
export const CREATOR_TYPE_ID_PATTERN = new RegExp(`^[a-z0-9-]{1,${CREATOR_TYPE_ID_MAX_LENGTH}}$`);

/**
 * 役割を消してよいかを確かめる。**必ず delete より前に呼ぶ。**
 *
 * `ContentCreatorAssignment.creatorType` は onDelete: Cascade（schema 参照）なので、
 * このガードを抜けて delete すると作品の割当が黙って消える。`CreatorRoleAlias` 側は
 * Restrict だが、DB エラーで止めるのではなく件数を返して画面に理由を出す。
 *
 * ①起動時投入（`BUILTIN_CREATOR_TYPE_IDS`）は使用の有無に関わらず 409 `{ builtin: true }`
 * ②割当・対応表のどちらかで使われていれば 409 `{ usageCount, aliasCount }`
 */
export async function assertCreatorTypeDeletable(db: PrismaClient, id: string): Promise<void> {
  if (BUILTIN_CREATOR_TYPE_IDS.has(id)) {
    throw new HttpError(409, '起動時に投入される役割は削除できません', { builtin: true });
  }
  const [usageCount, aliasCount] = await Promise.all([
    db.contentCreatorAssignment.count({ where: { creatorTypeId: id } }),
    db.creatorRoleAlias.count({ where: { creatorTypeId: id } })
  ]);
  if (usageCount > 0 || aliasCount > 0) {
    throw new HttpError(
      409,
      `${usageCount}件の作品割当と${aliasCount}件の役割対応表で使われているため削除できません`,
      { usageCount, aliasCount }
    );
  }
}
