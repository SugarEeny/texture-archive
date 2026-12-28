/**
 * プラットフォームの統合差分（`EntityMergeKindOps`）。
 *
 * Platform へ FK を張るモデルは onDelete が Cascade / SetNull / Restrict 混在なので、
 * from の削除前に全部 to へ付け替える（moveRefs）。
 * - 付け替え: Content / SubscriptionContract / PlatformDomain / CreatorLink / PublisherLink
 *   （domain は全体で一意なので衝突しない）
 * - 対応表 4 つ: to 優先（UPDATE OR IGNORE → 残りを DELETE）
 * - 採録系の受け皿 5 表: `platformInbox.ts`（衝突は純粋関数 planInboxCollisions で決める）
 *
 * 旧名で届く投函・人の操作が to に当たるよう、from の name / sourceName / 別名を to の別名にする。
 * 「Platform.name と別名に同じ文字列を置かない」不変条件を守るため、第三者の name と
 * 同じ名前は別名にしない。
 *
 * お気に入りは Platform に無い。作品の externalId 衝突・種別違いの 409 は下見（findConflicts）で止める。
 */
import { HttpError } from '../../HttpError';
import { logger } from '../../logger';
import type { EntityMergeCounts, EntityMergeSide } from '../types';
import { assertPlatformTypeMergeable } from '../platformCollisions';
import type { EntityMergeConflictContext, EntityMergeDb, EntityMergeKindOps } from './index';
import { movePlatformRedirects } from '../../platformRedirect';
import { countInbox, moveInbox } from './platformInbox';

const MOD = 'entityMerge.platform';
const MAX_TITLES = 5;

async function load(db: EntityMergeDb, id: number): Promise<EntityMergeSide | null> {
  const row = await db.platform.findUnique({ where: { id }, select: { id: true, name: true } });
  if (row === null) return null;
  return { id: row.id, name: row.name, distinguishingText: null };
}

async function assertNoExternalIdCollision(
  db: EntityMergeDb,
  fromId: number,
  toId: number
): Promise<void> {
  // ゴミ箱の作品も (platformId, externalId) の unique には効くので含める
  const [titles, totals] = await Promise.all([
    db.$queryRaw<Array<{ title: string }>>`
      SELECT f.title AS title FROM contents f
      JOIN contents t ON t.platform_id = ${toId} AND t.external_id = f.external_id
      WHERE f.platform_id = ${fromId} AND f.external_id IS NOT NULL
      ORDER BY f.id LIMIT ${MAX_TITLES}`,
    db.$queryRaw<Array<{ n: number | bigint }>>`
      SELECT COUNT(*) AS n FROM contents f
      JOIN contents t ON t.platform_id = ${toId} AND t.external_id = f.external_id
      WHERE f.platform_id = ${fromId} AND f.external_id IS NOT NULL`
  ]);
  const total = Number(totals[0]?.n ?? 0);
  if (total === 0) return;
  const names = titles.map((r) => `「${r.title}」`).join('、');
  const more = total > titles.length ? ` ほか${total - titles.length}件` : '';
  throw new HttpError(
    409,
    `統合先に同じ作品 ID の作品があります（${names}${more}）。重複整理か作品 ID の修正をしてから統合してください`
  );
}

async function findConflicts(db: EntityMergeDb, ctx: EntityMergeConflictContext): Promise<void> {
  const fromId = ctx.from.id;
  const [from, to, fromContents, fromContracts] = await Promise.all([
    db.platform.findUnique({ where: { id: fromId }, select: { type: true } }),
    db.platform.findUnique({ where: { id: ctx.to.id }, select: { type: true } }),
    db.content.count({ where: { platformId: fromId } }),
    db.subscriptionContract.count({ where: { platformId: fromId } })
  ]);
  assertPlatformTypeMergeable({
    fromType: from?.type ?? '',
    toType: to?.type ?? '',
    fromContents,
    fromContracts
  });
  await assertNoExternalIdCollision(db, fromId, ctx.to.id);
  // name と別名は全体で一意なので、名前の第三者衝突は起きない
}

async function count(db: EntityMergeDb, fromId: number, toId: number): Promise<EntityMergeCounts> {
  const [contents, contracts, domains, aliases, inbox] = await Promise.all([
    db.content.count({ where: { platformId: fromId } }),
    db.subscriptionContract.count({ where: { platformId: fromId } }),
    db.platformDomain.count({ where: { platformId: fromId } }),
    db.platformAlias.count({ where: { platformId: fromId } }),
    countInbox(db, fromId, toId)
  ]);
  return { contents, contracts, domains, aliases, ...inbox };
}

/** 対応表: to に同じ鍵があれば to を残し、from の重複分は捨てる */
const MAPPING_TABLES = [
  'collected_payee_creators',
  'collected_site_publishers',
  'creator_role_aliases',
  'site_term_aliases'
] as const;

async function moveMappingTable(
  db: EntityMergeDb,
  table: (typeof MAPPING_TABLES)[number],
  fromId: number,
  toId: number
): Promise<void> {
  await db.$executeRawUnsafe(
    `UPDATE OR IGNORE ${table} SET platform_id = ? WHERE platform_id = ?`,
    toId,
    fromId
  );
  await db.$executeRawUnsafe(`DELETE FROM ${table} WHERE platform_id = ?`, fromId);
}

async function moveRefs(db: EntityMergeDb, fromId: number, toId: number): Promise<void> {
  const where = { platformId: fromId };
  const data = { platformId: toId };
  await db.content.updateMany({ where, data });
  await db.subscriptionContract.updateMany({ where, data });
  await db.platformDomain.updateMany({ where, data });
  await db.creatorLink.updateMany({ where, data });
  await db.publisherLink.updateMany({ where, data });
  for (const table of MAPPING_TABLES) await moveMappingTable(db, table, fromId, toId);
  await moveInbox(db, fromId, toId);
  // from の name を引くので、削除前のここで記録する
  await movePlatformRedirects(db, fromId, toId);
}

/**
 * 既存の Platform の name か sourceName と同じ文字列は別名にしない。名前解決は
 * name → sourceName → 別名の順なので、その別名は永遠に当たらない（不変条件
 * 「name・sourceName と別名に同じ文字列を置かない」を守る。to 自身の sourceName と同じ名前も
 * ここで落ちる＝sourceName で既に当たる）
 */
async function nameTakenByPlatform(
  db: EntityMergeDb,
  name: string,
  exceptId?: number
): Promise<boolean> {
  const hit = await db.platform.findFirst({
    where: {
      OR: [{ name }, { sourceName: name }],
      ...(exceptId !== undefined && { id: { not: exceptId } })
    },
    select: { id: true }
  });
  return hit !== null;
}

async function moveAliases(db: EntityMergeDb, fromId: number, toId: number): Promise<void> {
  await db.$executeRaw`
    UPDATE OR IGNORE platform_aliases SET platform_id = ${toId} WHERE platform_id = ${fromId}`;
  await db.$executeRaw`DELETE FROM platform_aliases WHERE platform_id = ${fromId}`;

  // from 行は後で消える。拡張が旧 sourceName で投函しても to に当たるよう別名に残す
  const from = await db.platform.findUnique({
    where: { id: fromId },
    select: { sourceName: true }
  });
  const source = from?.sourceName;
  if (source && !(await nameTakenByPlatform(db, source, fromId))) {
    await db.$executeRaw`INSERT OR IGNORE INTO platform_aliases (name, platform_id) VALUES (${source}, ${toId})`;
  }
}

/**
 * アイコンは to 優先（to が null なら from を引き継ぐ。ファイルは動かさない）。
 * to の provisional もここで false にする（人が「こちらが正しい」と選んだので確認済みとみなす。
 * adoptIcon は「to の見た目・属性の引き継ぎ」の段で、applyMerge に専用の段が無いためここに置いた）
 */
async function adoptIcon(db: EntityMergeDb, fromId: number, toId: number): Promise<void> {
  const [from, to] = await Promise.all([
    db.platform.findUnique({ where: { id: fromId }, select: { iconPath: true } }),
    db.platform.findUnique({ where: { id: toId }, select: { iconPath: true } })
  ]);
  const data: { provisional: false; iconPath?: string } = { provisional: false };
  if (to?.iconPath == null && from?.iconPath != null) data.iconPath = from.iconPath;
  await db.platform.update({ where: { id: toId }, data });
}

async function deleteFrom(db: EntityMergeDb, fromId: number): Promise<void> {
  await db.platform.delete({ where: { id: fromId } });
}

async function rename(db: EntityMergeDb, toId: number, finalName: string): Promise<void> {
  await db.platform.update({ where: { id: toId }, data: { name: finalName } });
}

async function addAliases(
  db: EntityMergeDb,
  toId: number,
  finalName: string,
  names: string[]
): Promise<void> {
  await db.$executeRaw`
    DELETE FROM platform_aliases WHERE platform_id = ${toId} AND name = ${finalName}`;
  // sourceName で既に当たる別名は重複
  const to = await db.platform.findUnique({ where: { id: toId }, select: { sourceName: true } });
  if (to?.sourceName) {
    await db.$executeRaw`
      DELETE FROM platform_aliases WHERE platform_id = ${toId} AND name = ${to.sourceName}`;
  }
  for (const name of names) {
    if (await nameTakenByPlatform(db, name)) {
      logger.info(MOD, 'alias_skipped_name_in_use', { name, toId });
      continue;
    }
    await db.$executeRaw`INSERT OR IGNORE INTO platform_aliases (name, platform_id) VALUES (${name}, ${toId})`;
  }
}

export const platformMergeOps: EntityMergeKindOps = {
  load,
  findConflicts,
  count,
  moveRefs,
  moveAliases,
  adoptIcon,
  delete: deleteFrom,
  rename,
  addAliases,
  // schema.prisma で Platform へ @relation(fields:...) を張っているモデル一覧（relationCoverage.test.ts）
  handledRelations: [
    'CollectedCreatorProfile',
    'CollectedMetadata',
    'CollectedPayeeCreator',
    'CollectedPayment',
    'CollectedPlan',
    'CollectedPublisherProfile',
    'CollectedSitePublisher',
    'Content',
    'CreatorLink',
    'CreatorRoleAlias',
    'PlatformAlias',
    'PlatformDomain',
    'PlatformRedirect',
    'PublisherLink',
    'SiteTermAlias',
    'SubscriptionContract'
  ]
};
