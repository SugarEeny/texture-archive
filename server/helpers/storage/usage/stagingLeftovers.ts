import * as fs from 'fs';
import * as path from 'path';
import type { PrismaClient } from '../../prismaClient';
import { listActiveTusContentIds, TUSD_UPLOAD_DIR_NAME } from '../../tusInfo';
import { measureTree, ScanSemaphore, SCAN_CONCURRENCY } from './walk';

/** data 直下のアップロード中間ディレクトリ名 */
export const STAGING_DIR_NAME = '.staging';

/** 残骸と判定した理由。UI でそのまま説明に使う */
export type StagingLeftoverReason = 'no-content' | 'finalized';

export interface StagingLeftover {
  contentId: number;
  bytes: number;
  reason: StagingLeftoverReason;
}

/**
 * .staging/<id> が消してよい残骸かを判定する純粋関数。
 * 進行中のアップロードを消すとユーザーの作業が壊れるため、少しでも怪しければ null を返す。
 */
export function judgeStagingEntry(input: {
  hasActiveTusUpload: boolean;
  content: { path: string | null } | undefined;
}): StagingLeftoverReason | null {
  // tusd が受信中なら他の条件を見るまでもなく触らない
  if (input.hasActiveTusUpload) return null;
  if (!input.content) return 'no-content';
  // path が入っている＝finalize 済みで contents/ 側へ移動済み
  if (input.content.path !== null) return 'finalized';
  // Content 行はあるが未 finalize ＝アップロード途中
  return null;
}

/**
 * .staging 配下の残骸候補。
 * 判定に必要な DB 参照と tusd 走査はそれぞれ 1 回だけ行う。
 */
export async function listStagingLeftovers(
  dataDir: string,
  db: PrismaClient
): Promise<{ items: StagingLeftover[]; activeCount: number }> {
  const root = path.join(dataDir, STAGING_DIR_NAME);
  const entries = await fs.promises.readdir(root, { withFileTypes: true }).catch(() => null);
  if (!entries) return { items: [], activeCount: 0 };

  const ids = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => Number(entry.name))
    .filter((id) => Number.isInteger(id) && id > 0);
  if (ids.length === 0) return { items: [], activeCount: 0 };

  const [rows, activeTusIds] = await Promise.all([
    db.content.findMany({ where: { id: { in: ids } }, select: { id: true, path: true } }),
    listActiveTusContentIds(path.join(dataDir, TUSD_UPLOAD_DIR_NAME))
  ]);
  const byId = new Map(rows.map((row) => [row.id, row]));

  const sem = new ScanSemaphore(SCAN_CONCURRENCY);
  const judged = await Promise.all(
    ids.map(async (id) => {
      const reason = judgeStagingEntry({
        hasActiveTusUpload: activeTusIds.has(id),
        content: byId.get(id)
      });
      if (reason === null) return null;
      // measureTree が内部で acquire するため、ここで保持したまま呼ぶとデッドロックする
      const bytes = await measureTree(path.join(root, String(id)), sem);
      return { contentId: id, bytes, reason };
    })
  );

  const items = judged.filter((item): item is StagingLeftover => item !== null);
  return { items, activeCount: ids.length - items.length };
}
