import type { PrismaClient } from '../../prismaClient';
import { saveEntityIcon, removeEntityIcons } from '../../entityIcon';
import { logger } from '../../logger';
import {
  fillEmptyEntityImage,
  type FillEmptyImageResult
} from '../creatorProfiles/fillEmptyEntityImage';
import { readPublisherProfileImage } from './publisherProfileStore';
import { planReadingFill } from './planReadingFill';

/**
 * 受け皿（CollectedPublisherProfile）の 1 行を Publisher へ反映するまとめ役
 * （`docs/inbox-extension.md` §21）。アイコンも読みも**空のときだけ**埋め、埋めた値を受け皿の行に
 * 覚える（reflected*）。覚えた値は reflectedPublisherId と組で、反映先が違えば無いものとして扱う。
 * **throw しない**（受け皿の保存は成功させる）。
 */

const LOG_MOD = 'inbox/reflectPublisherProfiles';

type Db = Pick<PrismaClient, 'publisher' | 'collectedPublisherProfile' | 'collectedSitePublisher'>;

/** 反映に使う受け皿の行の列 */
export interface PublisherProfileRowForReflection {
  id: number;
  nameReading: string | null;
  iconPath: string | null;
  reflectedPublisherId: number | null;
  reflectedIconHash: string | null;
  reflectedNameReading: string | null;
}

export interface ReflectReadingResult {
  /** written = 埋めた / kept = 触らなかった / none = 受け皿に読みが無い / failed = 例外 */
  status: 'written' | 'kept' | 'none' | 'failed';
  /** 受け皿へ印として残す読み。埋めたとき以外は覚えていた値のまま */
  nextValue: string | null;
}

export interface ReflectPublisherRowResult {
  icon: FillEmptyImageResult;
  nameReading: ReflectReadingResult;
}

async function reflectIcon(
  db: Db,
  dataDir: string,
  profile: PublisherProfileRowForReflection,
  publisherId: number,
  rememberedHash: string | null
): Promise<FillEmptyImageResult> {
  const isEmpty = { OR: [{ iconPath: null }, { iconPath: '' }] };
  return fillEmptyEntityImage(
    {
      dataDir,
      profileImagePath: profile.iconPath,
      rememberedHash,
      logContext: { publisherId, rowId: profile.id }
    },
    {
      readSource: (relPath) => readPublisherProfileImage(dataDir, relPath),
      readCurrent: async () =>
        (
          await db.publisher.findUnique({
            where: { id: publisherId },
            select: { iconPath: true }
          })
        )?.iconPath,
      write: (bytes) => saveEntityIcon(dataDir, 'publishers', publisherId, bytes),
      fillIfEmpty: async (written) =>
        (
          await db.publisher.updateMany({
            where: { id: publisherId, ...isEmpty },
            data: { iconPath: written }
          })
        ).count,
      cleanup: (keep) => removeEntityIcons(dataDir, 'publishers', publisherId, { keep })
    }
  );
}

async function reflectReading(
  db: Db,
  profile: PublisherProfileRowForReflection,
  publisherId: number,
  remembered: string | null
): Promise<ReflectReadingResult> {
  const unchanged = (status: 'kept' | 'none' | 'failed'): ReflectReadingResult => ({
    status,
    nextValue: remembered
  });
  try {
    const current = await db.publisher.findUnique({
      where: { id: publisherId },
      select: { nameReading: true }
    });
    if (current === null) return unchanged('kept');
    const plan = planReadingFill({
      incoming: profile.nameReading,
      current: current.nameReading,
      remembered
    });
    if (plan !== 'write') return unchanged(plan);
    // 「空なら書く」を原子的に。読んだ後に人が入れた場合は 0 件になる
    const { count } = await db.publisher.updateMany({
      where: { id: publisherId, OR: [{ nameReading: null }, { nameReading: '' }] },
      data: { nameReading: profile.nameReading }
    });
    return count === 1 ? { status: 'written', nextValue: profile.nameReading } : unchanged('kept');
  } catch (err) {
    logger.warn(LOG_MOD, 'Failed to apply the name reading', {
      publisherId,
      rowId: profile.id,
      error: String(err)
    });
    return unchanged('failed');
  }
}

export async function reflectPublisherProfileRow(
  db: Db,
  dataDir: string,
  profile: PublisherProfileRowForReflection,
  publisherId: number
): Promise<ReflectPublisherRowResult> {
  const sameTarget = profile.reflectedPublisherId === publisherId;
  // 同じ Publisher の別々の欄なので並列でよい
  const [icon, nameReading] = await Promise.all([
    reflectIcon(db, dataDir, profile, publisherId, sameTarget ? profile.reflectedIconHash : null),
    reflectReading(db, profile, publisherId, sameTarget ? profile.reflectedNameReading : null)
  ]);
  try {
    await db.collectedPublisherProfile.update({
      where: { id: profile.id },
      data: {
        reflectedPublisherId: publisherId,
        reflectedIconHash: icon.nextHash,
        reflectedNameReading: nameReading.nextValue
      }
    });
  } catch (err) {
    logger.warn(LOG_MOD, 'Failed to save the applied state', {
      rowId: profile.id,
      error: String(err)
    });
  }
  return { icon, nameReading };
}

/**
 * Publisher に対応づいたサイト上の ID の受け皿の行を、id 昇順に直列で反映する
 * （空のときだけ埋めるので、最初の行が勝つ）。行の取得は対応 1 + 受け皿 1 の 2 クエリ。throw しない。
 */
export async function reflectProfilesForPublisher(
  db: Db,
  dataDir: string,
  publisherId: number
): Promise<ReflectPublisherRowResult[]> {
  try {
    const links = await db.collectedSitePublisher.findMany({
      where: { publisherId },
      select: { platformId: true, publisherExternalId: true }
    });
    if (links.length === 0) return [];
    const rows = await db.collectedPublisherProfile.findMany({
      where: {
        OR: links.map((l) => ({
          platformId: l.platformId,
          publisherExternalId: l.publisherExternalId
        }))
      },
      orderBy: { id: 'asc' }
    });
    const results: ReflectPublisherRowResult[] = [];
    for (const row of rows) {
      results.push(await reflectPublisherProfileRow(db, dataDir, row, publisherId));
    }
    return results;
  } catch (err) {
    logger.warn(LOG_MOD, 'Failed to apply a publisher profile', {
      publisherId,
      error: String(err)
    });
    return [];
  }
}
