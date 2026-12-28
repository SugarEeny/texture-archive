/**
 * パブリッシャー（サークル）の統合差分（`EntityMergeKindOps`）。
 *
 * 参照は ContentPurchase.publisherId（onDelete: Restrict）だけ。Restrict は
 * 「参照が残っていると親を消せない」だけなので、from を削除する前に必ず to へ
 * 付け替える（単純な updateMany で済む。複合キーや unique が絡まないため）。
 *
 * UserFavoritePublisher（複合 PK: userId+publisherId）と PublisherAlias（単独 PK: name）は
 * series.ts と同じく `UPDATE OR IGNORE` → 残りを `DELETE` で統一する。
 *
 * リンクの重複判定・並び替えは `kinds/links.ts`（純粋関数）に委譲する。
 *
 * アイコン・読みは to 優先。to が iconPath を持たなければ from の文字列をそのまま引き継ぐ
 * （ファイルは動かさない）。DELETE /publishers/:id はアイコンファイルを消さない
 * （`server/routes/publishers.ts` を確認済み）ため、from を消してもアイコンの実体は
 * 残り続け、引き継いだ iconPath は今まで通り配信できる。
 *
 * 改名も Series と同じ理由（Publisher.name が本名・別名を合わせて全体で一意）で
 * 第三者と衝突しない（findConflicts は何もしない）。
 */
import { toMatchKey } from '../../matchKey';
import type { EntityMergeCounts, EntityMergeSide } from '../types';
import type { EntityMergeDb, EntityMergeKindOps } from './index';
import { planLinkMerge } from './links';

const LINK_SELECT = { id: true, url: true, sortOrder: true } as const;

async function load(db: EntityMergeDb, id: number): Promise<EntityMergeSide | null> {
  const row = await db.publisher.findUnique({ where: { id }, select: { id: true, name: true } });
  if (row === null) return null;
  return { id: row.id, name: row.name, distinguishingText: null };
}

async function findConflicts(): Promise<void> {
  // Publisher.name は全体で一意（本名・別名を合わせて重複しない）ため 409 になる余地が無い
}

async function count(db: EntityMergeDb, fromId: number): Promise<EntityMergeCounts> {
  const [contents, favorites, links, aliases] = await Promise.all([
    db.contentPurchase.count({ where: { publisherId: fromId } }),
    db.userFavoritePublisher.count({ where: { publisherId: fromId } }),
    db.publisherLink.count({ where: { publisherId: fromId } }),
    db.publisherAlias.count({ where: { publisherId: fromId } })
  ]);
  return { contents, favorites, links, aliases };
}

async function moveLinks(db: EntityMergeDb, fromId: number, toId: number): Promise<void> {
  const [toLinks, fromLinks] = await Promise.all([
    db.publisherLink.findMany({ where: { publisherId: toId }, select: LINK_SELECT }),
    db.publisherLink.findMany({ where: { publisherId: fromId }, select: LINK_SELECT })
  ]);
  // 残す分だけ to へ付け替える。捨てる分は from に残したままにし、from 削除時の
  // Cascade（CreatorLink/PublisherLink.onDelete: Cascade）に任せる
  for (const { id, sortOrder } of planLinkMerge(toLinks, fromLinks)) {
    await db.publisherLink.update({ where: { id }, data: { publisherId: toId, sortOrder } });
  }
}

async function moveRefs(db: EntityMergeDb, fromId: number, toId: number): Promise<void> {
  await db.contentPurchase.updateMany({
    where: { publisherId: fromId },
    data: { publisherId: toId }
  });

  await db.$executeRaw`
    UPDATE OR IGNORE user_favorite_publishers SET publisher_id = ${toId} WHERE publisher_id = ${fromId}`;
  // 同じユーザーが両方をお気に入りにしていると UPDATE が主キー衝突して IGNORE され、
  // from を指したまま残る。付け替えられなかった重複分はそのまま捨てる
  await db.$executeRaw`DELETE FROM user_favorite_publishers WHERE publisher_id = ${fromId}`;

  // サイト上の ID の対応表（§21）。unique は (platformId, publisherExternalId) で publisherId を含まないので衝突しない
  await db.collectedSitePublisher.updateMany({
    where: { publisherId: fromId },
    data: { publisherId: toId }
  });
  // プロフィールの受け皿の反映先。反映済みの画像・読みの印は反映先と組なので、組ごと to へ移す
  // （移さないと SetNull で印が無効になり、人が消した値が次の投函で戻る）
  await db.collectedPublisherProfile.updateMany({
    where: { reflectedPublisherId: fromId },
    data: { reflectedPublisherId: toId }
  });

  await moveLinks(db, fromId, toId);
}

async function moveAliases(db: EntityMergeDb, fromId: number, toId: number): Promise<void> {
  // PublisherAlias.name は単独主キー（全体で一意）。INSERT OR IGNORE ... SELECT だと
  // 自分自身の行と衝突して消えるだけになるため使わない（docs/lessons.md 参照）
  await db.$executeRaw`
    UPDATE OR IGNORE publisher_aliases SET publisher_id = ${toId} WHERE publisher_id = ${fromId}`;
  await db.$executeRaw`DELETE FROM publisher_aliases WHERE publisher_id = ${fromId}`;
}

async function adoptIcon(db: EntityMergeDb, fromId: number, toId: number): Promise<void> {
  const select = { iconPath: true, nameReading: true } as const;
  const [from, to] = await Promise.all([
    db.publisher.findUnique({ where: { id: fromId }, select }),
    db.publisher.findUnique({ where: { id: toId }, select })
  ]);
  // 読みもアイコンと同じ規則（to に無ければ from を引き継ぐ）。2 つは独立に決める
  const data: { iconPath?: string; nameReading?: string } = {};
  if (to?.iconPath == null && from?.iconPath != null) data.iconPath = from.iconPath;
  if (!to?.nameReading && from?.nameReading) data.nameReading = from.nameReading;
  if (data.iconPath !== undefined || data.nameReading !== undefined) {
    await db.publisher.update({ where: { id: toId }, data });
  }
}

async function deleteFrom(db: EntityMergeDb, fromId: number): Promise<void> {
  await db.publisher.delete({ where: { id: fromId } });
}

async function rename(db: EntityMergeDb, toId: number, finalName: string): Promise<void> {
  await db.publisher.update({ where: { id: toId }, data: { name: finalName } });
}

async function addAliases(
  db: EntityMergeDb,
  toId: number,
  finalName: string,
  names: string[]
): Promise<void> {
  await db.$executeRaw`
    DELETE FROM publisher_aliases WHERE publisher_id = ${toId} AND name = ${finalName}`;
  for (const name of names) {
    await db.$executeRaw`
      INSERT OR IGNORE INTO publisher_aliases (name, name_key, publisher_id)
      VALUES (${name}, ${toMatchKey(name)}, ${toId})`;
  }
}

export const publisherMergeOps: EntityMergeKindOps = {
  load,
  findConflicts,
  count,
  moveRefs,
  moveAliases,
  adoptIcon,
  delete: deleteFrom,
  rename,
  addAliases,
  // schema.prisma で Publisher へ @relation(fields:...) を張っているモデル一覧（relationCoverage.test.ts）
  handledRelations: [
    'CollectedPublisherProfile',
    'CollectedSitePublisher',
    'ContentPurchase',
    'PublisherAlias',
    'PublisherLink',
    'UserFavoritePublisher'
  ]
};
