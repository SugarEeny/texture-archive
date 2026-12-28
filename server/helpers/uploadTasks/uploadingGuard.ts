import { HttpError } from '../HttpError';
import type { PrismaClient } from '../prismaClient';

/**
 * アップロードが終わっていない作品の削除（ゴミ箱移動・完全削除・重複整理の統合）を止める。
 *
 * 閲覧の制限（busyContents）と違い、編集の上げ直しも数える。消すと仕上げ（finalize）の
 * 行き先が無くなり、キューに戻せない失敗が残るため。
 * 削除は子バリアントも巻き込むので、子へのアップロードも本体の削除を止める。
 * 一括でも部分適用しない（lenderGuard と同じ方針）。
 */
const ACTIVE_STATUSES = ['queued', 'uploading', 'paused', 'finalizing'];

export async function assertNotUploading(db: PrismaClient, ids: readonly number[]): Promise<void> {
  if (ids.length === 0) return;
  const active = { some: { status: { in: ACTIVE_STATUSES } } };
  const uploading = await db.content.findMany({
    where: {
      id: { in: [...ids] },
      OR: [{ uploadTasks: active }, { childVariants: { some: { uploadTasks: active } } }]
    },
    select: { id: true, title: true },
    orderBy: { id: 'asc' }
  });
  if (uploading.length === 0) return;
  throw new HttpError(409, 'アップロードが終わっていない作品は削除できません', { uploading });
}
