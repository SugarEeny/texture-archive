import type { Prisma } from '../../prismaClient';
import { saveEntityIcon, removeEntityIcons } from '../../entityIcon';
import { writeEntityBanner, removeEntityBanners, CREATOR_COVER_KIND } from '../../entityBanner';
import { readProfileImage, type ProfileImageSlot } from './profileImageStore';
import { fillEmptyEntityImage, type FillEmptyImageResult } from './fillEmptyEntityImage';

/**
 * 受け皿に保存したプロフィール画像（アイコン / カバー）を、**空のときだけ** Creator へ埋める
 * （`docs/inbox-extension.md` §20-2）。受け皿の行は書かない（呼び出し側のまとめ役が `nextHash` を書く）。
 *
 * 前に埋めた画像（`rememberedHash`）と同じなら、人が消していても埋め直さない。
 * 失敗しても throw しない（受け皿の保存は成功させる前提）。核は `fillEmptyEntityImage`（§21 と共有）。
 */

export type ReflectProfileImageResult = FillEmptyImageResult;

export interface ReflectProfileImageInput {
  slot: ProfileImageSlot;
  /** 受け皿の画像（data 相対）。無ければ null */
  profileImagePath: string | null;
  /** 受け皿の反映先が今回の creatorId のときだけ、前に埋めた画像の sha256。違えば null */
  rememberedHash: string | null;
  creatorId: number;
}

type Db = Pick<Prisma.TransactionClient, 'creator'>;

const SLOT_CONFIG = {
  icon: {
    column: 'iconPath',
    write: (dataDir: string, id: number, bytes: Buffer) =>
      saveEntityIcon(dataDir, 'creators', id, bytes),
    cleanup: (dataDir: string, id: number, keep: string) =>
      removeEntityIcons(dataDir, 'creators', id, { keep })
  },
  cover: {
    column: 'coverPath',
    write: (dataDir: string, id: number, bytes: Buffer) =>
      writeEntityBanner(dataDir, CREATOR_COVER_KIND, id, bytes),
    cleanup: (dataDir: string, id: number, keep: string) =>
      removeEntityBanners(dataDir, CREATOR_COVER_KIND, id, { keep })
  }
} as const;

export async function reflectProfileImage(
  db: Db,
  dataDir: string,
  input: ReflectProfileImageInput
): Promise<ReflectProfileImageResult> {
  const { slot, profileImagePath, rememberedHash, creatorId } = input;
  const cfg = SLOT_CONFIG[slot];
  const isEmpty = { OR: [{ [cfg.column]: null }, { [cfg.column]: '' }] };
  return fillEmptyEntityImage(
    { dataDir, profileImagePath, rememberedHash, logContext: { creatorId, slot } },
    {
      readSource: (relPath) => readProfileImage(dataDir, relPath),
      readCurrent: async () => {
        const creator = await db.creator.findUnique({
          where: { id: creatorId },
          select: { iconPath: true, coverPath: true }
        });
        return creator === null ? undefined : creator[cfg.column];
      },
      write: (bytes) => cfg.write(dataDir, creatorId, bytes),
      fillIfEmpty: async (written) =>
        (
          await db.creator.updateMany({
            where: { id: creatorId, ...isEmpty },
            data: { [cfg.column]: written }
          })
        ).count,
      cleanup: (keep) => cfg.cleanup(dataDir, creatorId, keep)
    }
  );
}
