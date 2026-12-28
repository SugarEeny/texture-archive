import fs from 'fs';
import path from 'path';
import type { PrismaClient } from '../../prismaClient';
import { HttpError } from '../../HttpError';
import {
  MAX_PROFILE_IMAGE_BYTES,
  validateCollectedThumbnail,
  type ValidatedThumbnail
} from '../collectedThumbnail';
import { ensureInboxPlatform } from '../ensureInboxPlatform';
import type { PublisherProfileEnvelope } from './publisherProfilesSchema';
import type { SavePublisherProfileResultDto } from './publisherProfileDtoTypes';
import {
  removeStalePublisherProfileImages,
  savePublisherProfileImage
} from './publisherProfileStore';
import { reflectPublisherProfileRow } from './reflectPublisherProfiles';

/**
 * 投函されたパブリッシャーのプロフィール（`publisherProfileEnvelopeSchema` で検証済み）を受け皿
 * （CollectedPublisherProfile）へ保存し、サイト上の ID → Publisher の対応が分かっていれば反映する
 * （`docs/inbox-extension.md` §21）。手本は `creatorProfiles/saveCreatorProfile.ts`。
 *
 * 順序: **画像を先に検証**（駄目なら 400 で何も書かない）→ プラットフォーム解決 → 受け皿側へ画像を保存 →
 * 1 トランザクションで行を upsert して対応表を引く → コミット後に古い画像を掃除 → 反映。
 * 文字の項目は後勝ちで丸ごと上書き（読みの省略は null）。**画像だけは省略なら前のパスを残す**。
 * Publisher は作らない。反映の失敗は応答の `reflection` で知らせ、投函は成功させる。
 */

export type { SavePublisherProfileResultDto as SavePublisherProfileResult } from './publisherProfileDtoTypes';

/** 画像を検証する。どの欄が悪いか分かるようにエラー文言の前へ欄名を付ける */
function validateIcon(
  publisher: PublisherProfileEnvelope['publisher']
): ValidatedThumbnail | undefined {
  if (publisher.icon === undefined) return undefined;
  try {
    return validateCollectedThumbnail(publisher.icon, MAX_PROFILE_IMAGE_BYTES);
  } catch (err) {
    if (err instanceof HttpError) {
      throw new HttpError(400, `publisher.icon: ${err.message}`, {
        path: ['publisher', 'icon']
      });
    }
    throw err;
  }
}

async function unlinkQuietly(dataDir: string, relPath: string): Promise<void> {
  await fs.promises.unlink(path.join(dataDir, relPath)).catch(() => undefined);
}

export async function savePublisherProfile(
  db: PrismaClient,
  dataDir: string,
  envelope: PublisherProfileEnvelope
): Promise<SavePublisherProfileResultDto> {
  const { publisher } = envelope;
  const validated = validateIcon(publisher);
  const platform = await ensureInboxPlatform(db, {
    name: envelope.platform,
    type: 'purchase',
    declaredType: envelope.platformType
  });
  const platformId = platform.id;
  const provisionalFlag = platform.provisional ? { platformProvisional: true as const } : {};
  const publisherExternalId = publisher.externalId;
  const now = new Date();

  const savedIcon =
    validated === undefined
      ? undefined
      : (
          await savePublisherProfileImage(
            dataDir,
            platformId,
            publisherExternalId,
            'icon',
            validated
          )
        ).path;

  const where = { platformId_publisherExternalId: { platformId, publisherExternalId } };
  let txResult;
  try {
    txResult = await db.$transaction(async (tx) => {
      const prev = await tx.collectedPublisherProfile.findUnique({ where });
      const next = {
        name: publisher.name,
        nameReading: publisher.nameReading ?? null,
        // 画像は省略なら前のパスを残す
        iconPath: savedIcon ?? prev?.iconPath ?? null
      };
      // updatedAt / lastSeenAt は比べない（毎回動くので、比べると必ず updated になる）
      const outcome: SavePublisherProfileResultDto['outcome'] =
        prev === null
          ? 'created'
          : (Object.keys(next) as (keyof typeof next)[]).every((k) => prev[k] === next[k])
            ? 'unchanged'
            : 'updated';
      const row = await tx.collectedPublisherProfile.upsert({
        where,
        create: { platformId, publisherExternalId, ...next, lastSeenAt: now },
        update: { ...next, lastSeenAt: now }
      });
      const mapping = await tx.collectedSitePublisher.findUnique({
        where,
        select: { publisherId: true }
      });
      return {
        outcome,
        row,
        prevIconPath: prev?.iconPath,
        publisherId: mapping?.publisherId ?? null
      };
    });
  } catch (err) {
    // 今回新しく書いた画像（今の行が指していないもの）を片付けてから再 throw
    if (savedIcon) {
      const current = await db.collectedPublisherProfile
        .findUnique({ where, select: { iconPath: true } })
        .catch(() => null);
      if (current?.iconPath !== savedIcon) await unlinkQuietly(dataDir, savedIcon);
    }
    throw err;
  }

  const { outcome, row, prevIconPath, publisherId } = txResult;
  if (savedIcon && savedIcon !== prevIconPath) {
    await removeStalePublisherProfileImages(
      dataDir,
      platformId,
      publisherExternalId,
      'icon',
      savedIcon
    );
  }

  if (publisherId === null) {
    return { outcome, publisherId: null, reflection: null, ...provisionalFlag };
  }
  const reflection = await reflectPublisherProfileRow(db, dataDir, row, publisherId);
  return {
    outcome,
    publisherId,
    reflection: { icon: reflection.icon.status, nameReading: reflection.nameReading.status },
    ...provisionalFlag
  };
}
