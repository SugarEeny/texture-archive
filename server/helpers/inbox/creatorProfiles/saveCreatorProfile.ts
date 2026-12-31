import fs from 'fs';
import path from 'path';
import type { PrismaClient } from '../../prismaClient';
import { HttpError } from '../../HttpError';
import { logger } from '../../logger';
import {
  MAX_PROFILE_IMAGE_BYTES,
  validateCollectedThumbnail,
  type ValidatedThumbnail
} from '../collectedThumbnail';
import { ensureInboxPlatform } from '../ensureInboxPlatform';
import { linkAccounts, reflectLinkedAccounts } from '../accounts/linkAccounts';
import { replaceProfileAccounts } from '../accounts/profileAccounts';
import type { CreatorProfileEnvelope } from './creatorProfilesSchema';
import {
  removeStaleProfileImages,
  saveProfileImage,
  type ProfileImageSlot
} from './profileImageStore';
import { reflectProfileRow, type ReflectProfileRowResult } from './reflectCreatorProfiles';

/**
 * 投函されたクリエイターのプロフィール（`creatorProfileEnvelopeSchema` で検証済み）を受け皿
 * （CollectedCreatorProfile）へ保存し、支払先 → クリエイターの対応が分かっていれば Creator へ反映する
 * （`docs/inbox-extension.md` §20）。手本は `plans/savePlans.ts`。
 *
 * 順序: **画像を全部先に検証**（1 枚でも駄目なら 400 で何も書かない）→ プラットフォーム解決 →
 * 受け皿側へ画像を保存 → 1 トランザクションで行を upsert → コミット後に古い画像を掃除 → 反映。
 * 文字の項目は後勝ちで丸ごと上書き（省略は null）。**画像だけは省略なら前のパスを残す**。
 * 反映の失敗は応答の `reflection` で知らせ、投函は成功させる。
 */

/**
 * 応答の `reflection`（§20 の契約）。画像の欄は状態の文字列だけを返し、
 * 受け皿に覚える画像の印（`nextHash`）はサーバーの内側に留める
 */
export interface CreatorProfileReflection {
  icon: ReflectProfileRowResult['icon']['status'];
  cover: ReflectProfileRowResult['cover']['status'];
  adult: ReflectProfileRowResult['adult'];
  links: ReflectProfileRowResult['links'];
}

export interface SaveCreatorProfileResult {
  outcome: 'created' | 'updated' | 'unchanged';
  /** 対応するクリエイター。null なら対応が無いので受け皿で待つ */
  creatorId: number | null;
  reflection: CreatorProfileReflection | null;
  /** 解決したプラットフォームが仮登録のときだけ true（それ以外はキーごと出さない） */
  platformProvisional?: true;
}

const SLOTS: readonly ProfileImageSlot[] = ['icon', 'cover'];

/** 画像を全部検証する。どの欄が悪いか分かるようにエラー文言の前へ欄名を付ける */
function validateImages(
  creator: CreatorProfileEnvelope['creator']
): Partial<Record<ProfileImageSlot, ValidatedThumbnail>> {
  const out: Partial<Record<ProfileImageSlot, ValidatedThumbnail>> = {};
  for (const slot of SLOTS) {
    const raw = creator[slot];
    if (raw === undefined) continue;
    try {
      out[slot] = validateCollectedThumbnail(raw, MAX_PROFILE_IMAGE_BYTES);
    } catch (err) {
      if (err instanceof HttpError) {
        throw new HttpError(400, `creator.${slot}: ${err.message}`, {
          path: ['creator', slot]
        });
      }
      throw err;
    }
  }
  return out;
}

async function unlinkQuietly(dataDir: string, relPath: string): Promise<void> {
  await fs.promises.unlink(path.join(dataDir, relPath)).catch(() => undefined);
}

export async function saveCreatorProfile(
  db: PrismaClient,
  dataDir: string,
  envelope: CreatorProfileEnvelope
): Promise<SaveCreatorProfileResult> {
  const { creator } = envelope;
  const validated = validateImages(creator);
  // creator.links は作者の外部リンクなので、プラットフォームのドメイン照合には使わない
  const platform = await ensureInboxPlatform(db, {
    name: envelope.platform,
    type: 'subscription',
    declaredType: envelope.platformType
  });
  const platformId = platform.id;
  const provisionalFlag = platform.provisional ? { platformProvisional: true as const } : {};
  const creatorExternalId = creator.externalId;
  const now = new Date();

  const saved: Partial<Record<ProfileImageSlot, string>> = {};
  for (const slot of SLOTS) {
    const v = validated[slot];
    if (v)
      saved[slot] = (await saveProfileImage(dataDir, platformId, creatorExternalId, slot, v)).path;
  }

  const where = { platformId_creatorExternalId: { platformId, creatorExternalId } };
  let txResult;
  try {
    txResult = await db.$transaction(async (tx) => {
      const prev = await tx.collectedCreatorProfile.findUnique({ where });
      const next = {
        name: creator.name,
        userId: creator.userId ?? null,
        description: creator.description ?? null,
        links: creator.links === undefined ? null : JSON.stringify(creator.links),
        adult: creator.adult ?? null,
        category: creator.category ?? null,
        // 画像は省略なら前のパスを残す
        iconPath: saved.icon ?? prev?.iconPath ?? null,
        coverPath: saved.cover ?? prev?.coverPath ?? null
      };
      // updatedAt / lastSeenAt は比べない（毎回動くので、比べると必ず updated になる）
      const isSame =
        prev !== null &&
        (Object.keys(next) as (keyof typeof next)[]).every((k) => prev[k] === next[k]);
      const row = await tx.collectedCreatorProfile.upsert({
        where,
        create: { platformId, creatorExternalId, ...next, lastSeenAt: now },
        update: { ...next, lastSeenAt: now }
      });
      const accountsChanged = await replaceProfileAccounts(tx, row.id, creator.accounts ?? []);
      const outcome: SaveCreatorProfileResult['outcome'] =
        prev === null ? 'created' : isSame && !accountsChanged ? 'unchanged' : 'updated';
      const mapping = await tx.collectedPayeeCreator.findUnique({
        where: { platformId_payeeExternalId: { platformId, payeeExternalId: creatorExternalId } },
        select: { creatorId: true }
      });
      return {
        outcome,
        row,
        prevPaths: { icon: prev?.iconPath, cover: prev?.coverPath },
        creatorId: mapping?.creatorId ?? null
      };
    });
  } catch (err) {
    // 今回新しく書いた画像（今の行が指していないもの）を片付けてから再 throw
    const current = await db.collectedCreatorProfile
      .findUnique({ where, select: { iconPath: true, coverPath: true } })
      .catch(() => null);
    for (const slot of SLOTS) {
      const p = saved[slot];
      if (p && current?.[slot === 'icon' ? 'iconPath' : 'coverPath'] !== p) {
        await unlinkQuietly(dataDir, p);
      }
    }
    throw err;
  }

  const { outcome, row, prevPaths } = txResult;
  for (const slot of SLOTS) {
    const p = saved[slot];
    if (p && p !== prevPaths[slot]) {
      await removeStaleProfileImages(dataDir, platformId, creatorExternalId, slot, p);
    }
  }

  // 届いた「同じ人のアカウント」で、この人にも、つながった別のサイトの人にも対応が付くことがある
  const linked = await linkAccounts(db);
  const own = linked.find((a) => a.platformId === platformId && a.externalId === creatorExternalId);
  const creatorId = txResult.creatorId ?? own?.creatorId ?? null;
  const reflection =
    creatorId === null ? null : await reflectProfileRow(db, dataDir, row, creatorId);
  await reflectLinkedAccounts(db, dataDir, linked);
  if (creatorId === null || reflection === null) {
    return { outcome, creatorId: null, reflection: null, ...provisionalFlag };
  }
  if (reflection.links.failed) {
    logger.warn('inbox/saveCreatorProfile', 'Some creator profile fields could not be applied', {
      creatorId
    });
  }
  return {
    outcome,
    creatorId,
    reflection: {
      icon: reflection.icon.status,
      cover: reflection.cover.status,
      adult: reflection.adult,
      links: reflection.links
    },
    ...provisionalFlag
  };
}
