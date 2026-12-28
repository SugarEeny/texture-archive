import type { PrismaClient } from './prismaClient';
import { logger } from './logger';
import {
  CONTENT_TYPES,
  ARCHIVE_TYPES,
  archiveTypeAssignmentRows,
  MATURITY_RATINGS,
  CREATOR_TYPES,
  TAG_CATEGORIES
} from '../config/masterData';

const MOD = 'masterDataBootstrap';

/**
 * 新規インストール向けにマスタデータ（作品種別・格納形式・視聴制限など）を投入する。
 *
 * **テーブルが空のときだけ**入れる。毎回 upsert すると、ユーザーが消した行が再起動の
 * たびに復活し、改名した TagCategory も元に戻ってしまう
 * （`userSettingsBootstrap` が既存の個人設定を上書きしないのと同じ理由）。
 *
 * その帰結として、`server/config/masterData.ts` へ行を足しても **既存インストールには
 * 届かない**。配布したい場合はマイグレーションに INSERT を書くこと
 * （`docs/db-operations.md`）。
 *
 * @returns 実際に投入したテーブル名（何もしなければ空配列）
 */
export async function runMasterDataBootstrap(db: PrismaClient): Promise<string[]> {
  const seeded: string[] = [];

  // ArchiveTypeAssignment が FK で参照するため、先に種別と形式を入れる
  await seedIfEmpty(
    'contentType',
    () => db.contentType.count(),
    () => db.contentType.createMany({ data: CONTENT_TYPES }),
    seeded
  );
  await seedIfEmpty(
    'archiveType',
    () => db.archiveType.count(),
    () => db.archiveType.createMany({ data: ARCHIVE_TYPES }),
    seeded
  );
  await seedAssignmentsIfEmpty(db, seeded);

  await seedIfEmpty(
    'maturityRating',
    () => db.maturityRating.count(),
    () => db.maturityRating.createMany({ data: MATURITY_RATINGS }),
    seeded
  );
  await seedIfEmpty(
    'creatorType',
    () => db.creatorType.count(),
    () => db.creatorType.createMany({ data: CREATOR_TYPES }),
    seeded
  );
  // Platform は投入しない。動作に必須ではないので、既定値を配らずユーザーが
  // `/master/platforms` から自分で登録する（`server/config/masterData.ts` 参照）
  await seedIfEmpty(
    'tagCategory',
    () => db.tagCategory.count(),
    () => db.tagCategory.createMany({ data: TAG_CATEGORIES }),
    seeded
  );

  if (seeded.length > 0) logger.info(MOD, 'master_data_seeded', { tables: seeded });
  return seeded;
}

async function seedIfEmpty(
  name: string,
  count: () => Promise<number>,
  insert: () => Promise<unknown>,
  seeded: string[]
): Promise<void> {
  if ((await count()) > 0) return;
  await insert();
  seeded.push(name);
}

/**
 * 対応表は参照先が実在する組み合わせだけ入れる。
 *
 * 「種別は入っているが対応表だけ空」という中途半端な DB（古い DB の手直しなど）で
 * 定義をそのまま流すと FK 違反で **起動ごと落ちる**。ここは起動を止めてよい場所では
 * ないので、実在する id に絞ってから入れる。
 */
async function seedAssignmentsIfEmpty(db: PrismaClient, seeded: string[]): Promise<void> {
  if ((await db.archiveTypeAssignment.count()) > 0) return;

  const [types, archives] = await Promise.all([
    db.contentType.findMany({ select: { id: true } }),
    db.archiveType.findMany({ select: { id: true } })
  ]);
  const typeIds = new Set(types.map((t) => t.id));
  const archiveIds = new Set(archives.map((a) => a.id));

  const rows = archiveTypeAssignmentRows().filter(
    (r) => typeIds.has(r.contentTypeId) && archiveIds.has(r.archiveTypeId)
  );
  if (rows.length === 0) return;

  const skipped = archiveTypeAssignmentRows().length - rows.length;
  if (skipped > 0) logger.warn(MOD, 'assignments_partially_skipped', { skipped });

  await db.archiveTypeAssignment.createMany({ data: rows });
  seeded.push('archiveTypeAssignment');
}
