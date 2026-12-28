import type { PrismaClient } from '../prismaClient';
import {
  createCreatorCoverCleanup,
  createEntityIconCleanup
} from '../entityIcon/cleanupEntityIcons';
import { removeCollectedThumbnailFile } from '../inbox/collectedThumbnail';
import { removeFileSetDir } from '../inbox/files/fileSetDisk';
import { planDroppedInbox } from './kinds/platformInbox';
import type { EntityMergeKind } from './types';

interface DroppedCollected {
  id: number;
  thumbnailPath: string | null;
  fileSetIds: number[];
}

/**
 * 統合で捨てる予定の採録（CollectedMetadata）の行を、サムネと束の id 付きで読む。
 * 捨てる行の決め方は `planDroppedInbox`（実行と同じ計画関数）を使う。
 */
async function readDroppedCollected(
  db: PrismaClient,
  fromId: number,
  toId: number
): Promise<DroppedCollected[]> {
  const plans = await planDroppedInbox(db, fromId, toId);
  const plan = plans.find((p) => p.table === 'collected_metadata');
  const ids = [...(plan?.dropToIds ?? []), ...(plan?.dropFromIds ?? [])];
  if (ids.length === 0) return [];
  const rows = await db.collectedMetadata.findMany({
    where: { id: { in: ids } },
    select: { id: true, thumbnailPath: true, fileSets: { select: { id: true } } }
  });
  return rows.map((r) => ({
    id: r.id,
    thumbnailPath: r.thumbnailPath,
    fileSetIds: r.fileSets.map((s) => s.id)
  }));
}

/**
 * 統合の後に、読んでおいた採録のうち「本当に消えた行」の分だけ実体を消す。
 * 統合が失敗した・計画が変わって行が残った場合は消さない
 */
async function removeDroppedCollectedFiles(
  db: PrismaClient,
  dataDir: string,
  dropped: DroppedCollected[]
): Promise<void> {
  if (dropped.length === 0) return;
  const alive = await db.collectedMetadata.findMany({
    where: { id: { in: dropped.map((d) => d.id) } },
    select: { id: true }
  });
  const aliveIds = new Set(alive.map((r) => r.id));
  await Promise.all(
    dropped
      .filter((d) => !aliveIds.has(d.id))
      .flatMap((d) => [
        removeCollectedThumbnailFile(dataDir, d.thumbnailPath),
        ...d.fileSetIds.map((id) => removeFileSetDir(dataDir, id))
      ])
  );
}

/**
 * 統合で使われなくなった消える側の画像（アイコン・クリエイターのカバー）を消す準備をする。
 *
 * 残す側に画像が無ければ、消える側のパスを文字列のまま引き継ぐ（`kinds/*.ts` の adoptIcon）。
 * 引き継いだ画像は参照が残るので消えず、引き継がなかった画像だけが消える。
 * 消える側のパスは統合で行ごと消えるので、統合の前に読んでおく（別 id のディレクトリから引き継いだ画像かもしれない）。
 *
 * @returns 統合の後に呼ぶ掃除（投げない）。シリーズは画像を持たないので何もしない
 */
export async function prepareMergedImageCleanup(
  db: PrismaClient,
  dataDir: string,
  kind: EntityMergeKind,
  fromId: number,
  /** platform だけが使う（捨てる採録行の決定に両側が要る） */
  toId?: number
): Promise<() => Promise<void>> {
  if (kind === 'publisher') {
    const from = await db.publisher.findUnique({
      where: { id: fromId },
      select: { iconPath: true }
    });
    const cleanupIcons = createEntityIconCleanup(db, dataDir, 'publishers');
    return () => cleanupIcons(fromId, [from?.iconPath ?? null]);
  }
  if (kind === 'creator') {
    const from = await db.creator.findUnique({
      where: { id: fromId },
      select: { iconPath: true, coverPath: true }
    });
    const cleanupIcons = createEntityIconCleanup(db, dataDir, 'creators');
    const cleanupCover = createCreatorCoverCleanup(db, dataDir);
    return async () => {
      await Promise.all([
        cleanupIcons(fromId, [from?.iconPath ?? null]),
        cleanupCover(fromId, [from?.coverPath ?? null])
      ]);
    };
  }
  if (kind === 'platform') {
    if (toId === undefined) throw new Error('platform の統合の掃除には toId が要ります');
    const [from, dropped] = await Promise.all([
      db.platform.findUnique({ where: { id: fromId }, select: { iconPath: true } }),
      readDroppedCollected(db, fromId, toId)
    ]);
    const cleanupIcons = createEntityIconCleanup(db, dataDir, 'platforms');
    // プロフィール・プランの受け皿の画像は統合では消さない（小さいので既存の孤児掃除に任せる）
    return async () => {
      await Promise.all([
        cleanupIcons(fromId, [from?.iconPath ?? null]),
        removeDroppedCollectedFiles(db, dataDir, dropped)
      ]);
    };
  }
  return async () => {};
}
