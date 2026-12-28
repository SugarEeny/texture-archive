import path from 'path';
import { logger } from '../logger';
import { removeEntityIcons } from '../entityIcon';
import { removeIfEmpty } from '../storage';

/**
 * タグ削除・統合で不要になったタグ画像（`<dataDir>/tags/<id>/`）を掃除する。
 * DB は既に確定済みなので、掃除の失敗で API を失敗させない（警告だけ残す）。
 */
export async function removeTagIcons(dataDir: string, tagIds: readonly number[]): Promise<void> {
  await Promise.all(
    tagIds.map(async (id) => {
      try {
        await removeEntityIcons(dataDir, 'tags', id);
        await removeIfEmpty(path.join(dataDir, 'tags', String(id)));
      } catch (err) {
        logger.warn('tags', `Failed to clean up tag images: tag=${id}`, { err });
      }
    })
  );
}
