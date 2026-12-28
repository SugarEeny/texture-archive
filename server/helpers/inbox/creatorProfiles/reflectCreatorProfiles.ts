import type { PrismaClient } from '../../prismaClient';
import { logger } from '../../logger';
import { planProfileLinks } from './planProfileLinks';
import { reflectProfileImage, type ReflectProfileImageResult } from './reflectProfileImages';

/**
 * 受け皿（CollectedCreatorProfile）の 1 行をクリエイターへ反映するまとめ役
 * （`docs/inbox-extension.md` §20）。画像は空のときだけ埋め、リンクはサイトで増えた URL だけを
 * 末尾へ足す。成人向けは未設定（null）のときだけ書く。反映の印（reflected*）は受け皿の行に覚える。**throw しない**（受け皿の保存は成功させる）。
 */

const LOG_MOD = 'inbox/reflectCreatorProfiles';

type Db = Pick<
  PrismaClient,
  'creator' | 'creatorLink' | 'collectedCreatorProfile' | 'collectedPayeeCreator' | '$transaction'
>;

/** 反映に使う受け皿の行の列 */
export interface ProfileRowForReflection {
  id: number;
  links: string | null;
  iconPath: string | null;
  coverPath: string | null;
  adult: boolean | null;
  reflectedCreatorId: number | null;
  reflectedLinks: string | null;
  reflectedIconHash: string | null;
  reflectedCoverHash: string | null;
}

/** none = 届いた値が無い / written = 未設定だったので書いた / kept = 既に値があるので触らない */
export type ReflectProfileAdultStatus = 'written' | 'kept' | 'none' | 'failed';

export interface ReflectProfileRowResult {
  icon: ReflectProfileImageResult;
  cover: ReflectProfileImageResult;
  adult: ReflectProfileAdultStatus;
  links: { added: number; skipped: number; failed: boolean };
}

/** URL の JSON 配列を読む。null・壊れた JSON・配列でないものは空扱い（壊れていたら warn） */
export function parseUrlList(raw: string | null, field: string, rowId: number): string[] {
  if (raw === null) return [];
  try {
    const v: unknown = JSON.parse(raw);
    if (Array.isArray(v)) return v.filter((x): x is string => typeof x === 'string');
  } catch {
    // 下の warn へ
  }
  logger.warn(LOG_MOD, `Could not parse ${field}, treating it as empty`, { rowId });
  return [];
}

/**
 * 届いた成人向けを、クリエイターが未設定（null）のときだけ書く。画像と違い「前に埋めた印」は
 * 持たない（人が未設定に戻したら次の取り込みで埋まる）。throw しない。
 */
export async function reflectProfileAdult(
  db: Pick<PrismaClient, 'creator'>,
  adult: boolean | null,
  creatorId: number
): Promise<ReflectProfileAdultStatus> {
  if (adult === null) return 'none';
  try {
    const { count } = await db.creator.updateMany({
      where: { id: creatorId, adult: null },
      data: { adult }
    });
    return count > 0 ? 'written' : 'kept';
  } catch (err) {
    logger.warn(LOG_MOD, 'Failed to apply the adult flag', { creatorId, error: String(err) });
    return 'failed';
  }
}

export async function reflectProfileRow(
  db: Db,
  dataDir: string,
  profile: ProfileRowForReflection,
  creatorId: number
): Promise<ReflectProfileRowResult> {
  const sameTarget = profile.reflectedCreatorId === creatorId;
  const [icon, cover, adult] = await Promise.all([
    reflectProfileImage(db, dataDir, {
      slot: 'icon',
      profileImagePath: profile.iconPath,
      rememberedHash: sameTarget ? profile.reflectedIconHash : null,
      creatorId
    }),
    reflectProfileImage(db, dataDir, {
      slot: 'cover',
      profileImagePath: profile.coverPath,
      rememberedHash: sameTarget ? profile.reflectedCoverHash : null,
      creatorId
    }),
    reflectProfileAdult(db, profile.adult, creatorId)
  ]);

  const incoming = parseUrlList(profile.links, 'links', profile.id);
  const reflectedUrls = parseUrlList(profile.reflectedLinks, 'reflectedLinks', profile.id);

  try {
    const added = await db.$transaction(async (tx) => {
      const existing = await tx.creatorLink.findMany({
        where: { creatorId },
        select: { url: true, sortOrder: true }
      });
      const plan = planProfileLinks({
        incoming,
        reflected: { creatorId: profile.reflectedCreatorId, urls: reflectedUrls },
        targetCreatorId: creatorId,
        existing
      });
      if (plan.toAdd.length > 0) {
        await tx.creatorLink.createMany({
          data: plan.toAdd.map((l) => ({
            creatorId,
            url: l.url,
            sortOrder: l.sortOrder,
            label: null,
            platformId: null
          }))
        });
      }
      await tx.collectedCreatorProfile.update({
        where: { id: profile.id },
        data: {
          reflectedCreatorId: creatorId,
          reflectedLinks: JSON.stringify(plan.nextReflected),
          reflectedIconHash: icon.nextHash,
          reflectedCoverHash: cover.nextHash
        }
      });
      return plan.toAdd.length;
    });
    return {
      icon,
      cover,
      adult,
      links: { added, skipped: incoming.length - added, failed: false }
    };
  } catch (err) {
    logger.warn(LOG_MOD, 'Failed to apply profile links', {
      rowId: profile.id,
      error: String(err)
    });
    // 画像の印だけでも残す（覚えないと、次回に人が消した画像を埋め直してしまう）
    try {
      await db.collectedCreatorProfile.update({
        where: { id: profile.id },
        data: {
          reflectedCreatorId: creatorId,
          reflectedIconHash: icon.nextHash,
          reflectedCoverHash: cover.nextHash,
          reflectedLinks: sameTarget ? profile.reflectedLinks : null
        }
      });
    } catch (err2) {
      logger.warn(LOG_MOD, 'Failed to save the applied state as well', {
        rowId: profile.id,
        error: String(err2)
      });
    }
    return { icon, cover, adult, links: { added: 0, skipped: 0, failed: true } };
  }
}

/**
 * クリエイターに対応づいた支払先の受け皿の行を、id 昇順に直列で反映する（アイコン・成人向けは、値のある最初の行が勝つ）。
 * 行の取得は支払先 1 + 受け皿 1 の 2 クエリ（行数に比例しない）。throw しない。
 */
export async function reflectProfilesForCreator(
  db: Db,
  dataDir: string,
  creatorId: number
): Promise<ReflectProfileRowResult[]> {
  try {
    const payees = await db.collectedPayeeCreator.findMany({
      where: { creatorId },
      select: { platformId: true, payeeExternalId: true }
    });
    if (payees.length === 0) return [];
    const rows = await db.collectedCreatorProfile.findMany({
      where: {
        OR: payees.map((p) => ({
          platformId: p.platformId,
          creatorExternalId: p.payeeExternalId
        }))
      },
      orderBy: { id: 'asc' }
    });
    const results: ReflectProfileRowResult[] = [];
    for (const row of rows) {
      results.push(await reflectProfileRow(db, dataDir, row, creatorId));
    }
    return results;
  } catch (err) {
    logger.warn(LOG_MOD, 'Failed to apply a creator profile', {
      creatorId,
      error: String(err)
    });
    return [];
  }
}
