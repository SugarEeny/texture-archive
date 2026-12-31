/**
 * クリエイターの統合差分（`EntityMergeKindOps`）。3種の中で参照が最も多い
 * （付与・サブスク・SNS・購読プラン・お気に入り・リンク・別名・「別の人」の印）。
 *
 * Creator だけ「他人の本名・別名と同じ文字列を持てる」（distinguishingText 込みで
 * 一意なだけ）ため、統合で名前を入れ替えると別名が正の名前と衝突しうる。
 * `addAliases` の「正の名前と同じ別名を削除」（計画 D5 ⑥）は series/publisher と違い
 * 実際に起こりうる操作なので、掃除を省略できない。
 *
 * 下見の時点で 409 にする条件（`findConflicts`、計画 D5）:
 * - from と to が同じ name の SubscriptionPlan を持つ（`@@unique([authorId, name])`）
 * - keepName='from' の改名後、`(finalName, to.distinguishingText)` が第三者と衝突する
 *   （`@@unique([name, distinguishingText])`。keepName='to' や同名同士の統合では
 *   to の (name, distinguishingText) が変わらないため起こらない）
 */
import { toMatchKey } from '../../matchKey';
import { HttpError } from '../../HttpError';
import type { EntityMergeCounts, EntityMergeSide } from '../types';
import type { EntityMergeConflictContext, EntityMergeDb, EntityMergeKindOps } from './index';
import { planLinkMerge } from './links';

const LINK_SELECT = { id: true, url: true, sortOrder: true } as const;

async function load(db: EntityMergeDb, id: number): Promise<EntityMergeSide | null> {
  return db.creator.findUnique({
    where: { id },
    select: { id: true, name: true, distinguishingText: true }
  });
}

async function findConflicts(db: EntityMergeDb, ctx: EntityMergeConflictContext): Promise<void> {
  const [fromPlans, toPlans] = await Promise.all([
    db.subscriptionPlan.findMany({ where: { authorId: ctx.from.id }, select: { name: true } }),
    db.subscriptionPlan.findMany({ where: { authorId: ctx.to.id }, select: { name: true } })
  ]);
  const toPlanNames = new Set(toPlans.map((p) => p.name));
  const duplicate = fromPlans.find((p) => toPlanNames.has(p.name));
  if (duplicate) {
    throw new HttpError(
      409,
      `同じ名前の購読プラン「${duplicate.name}」が両方にあります。先にどちらかを改名してください`
    );
  }

  // to の (name, distinguishingText) は keepName='from' の改名時だけ変わる。
  // from 自身は削除済み（存在しなくなる）ので、衝突判定から除外する
  if (ctx.keepName === 'from') {
    const conflict = await db.creator.findFirst({
      where: {
        name: ctx.finalName,
        distinguishingText: ctx.to.distinguishingText,
        NOT: { id: { in: [ctx.from.id, ctx.to.id] } }
      },
      select: { id: true }
    });
    if (conflict) {
      throw new HttpError(
        409,
        `名前「${ctx.finalName}」・識別情報が同じクリエイターが既に存在するため改名できません`
      );
    }
  }
}

async function count(db: EntityMergeDb, fromId: number): Promise<EntityMergeCounts> {
  const [assignments, purchases, subscriptions, socialMedias, favorites, links, plans, aliases] =
    await Promise.all([
      db.contentCreatorAssignment.findMany({
        where: { creatorId: fromId },
        select: { contentId: true }
      }),
      db.contentPurchase.findMany({ where: { authorId: fromId }, select: { contentId: true } }),
      db.contentSubscription.findMany({ where: { authorId: fromId }, select: { contentId: true } }),
      db.contentSocialMedia.findMany({ where: { authorId: fromId }, select: { contentId: true } }),
      db.userFavoriteCreator.count({ where: { creatorId: fromId } }),
      db.creatorLink.count({ where: { creatorId: fromId } }),
      db.subscriptionPlan.count({ where: { authorId: fromId } }),
      db.creatorAlias.count({ where: { creatorId: fromId } })
    ]);

  // 付与（ContentCreatorAssignment）・サブスク・SNS は別テーブルだが、下見の「作品 N 件」は
  // ユーザーには「この人が関わる作品がいくつ動くか」という1つの数字に見える。
  // 素直に件数を足すと、同じ作品が複数役割で付与されている場合に実際の作品数より多く出るため、
  // 作品 id の和集合で数える（実運用では assignment とサブスク/SNS の author は排他だが、念のため）
  const contentIds = new Set<number>();
  for (const a of assignments) contentIds.add(a.contentId);
  for (const p of purchases) contentIds.add(p.contentId);
  for (const s of subscriptions) contentIds.add(s.contentId);
  for (const s of socialMedias) contentIds.add(s.contentId);

  return { contents: contentIds.size, favorites, links, plans, aliases };
}

async function moveLinks(db: EntityMergeDb, fromId: number, toId: number): Promise<void> {
  const [toLinks, fromLinks] = await Promise.all([
    db.creatorLink.findMany({ where: { creatorId: toId }, select: LINK_SELECT }),
    db.creatorLink.findMany({ where: { creatorId: fromId }, select: LINK_SELECT })
  ]);
  for (const { id, sortOrder } of planLinkMerge(toLinks, fromLinks)) {
    await db.creatorLink.update({ where: { id }, data: { creatorId: toId, sortOrder } });
  }
}

async function moveRefs(db: EntityMergeDb, fromId: number, toId: number): Promise<void> {
  // ContentCreatorAssignment は PK (content_id, creator_id, creator_type_id)。
  // 同じ作品・同じ役割の付与が両方にあると UPDATE が主キー衝突して IGNORE され、1行に畳まれる
  await db.$executeRaw`
    UPDATE OR IGNORE content_creator_assignment SET creator_id = ${toId} WHERE creator_id = ${fromId}`;
  await db.$executeRaw`DELETE FROM content_creator_assignment WHERE creator_id = ${fromId}`;

  // authorId は単値の FK（Restrict）で @@unique を挟まないため、単純な updateMany で済む
  await db.contentPurchase.updateMany({ where: { authorId: fromId }, data: { authorId: toId } });
  await db.contentSubscription.updateMany({
    where: { authorId: fromId },
    data: { authorId: toId }
  });
  await db.contentSocialMedia.updateMany({
    where: { authorId: fromId },
    data: { authorId: toId }
  });

  // SubscriptionPlan.authorId は @@unique([authorId, name])。同名プランは findConflicts が
  // 下見の時点で 409 にしているため、ここに到達した時点で衝突は起こらない
  await db.subscriptionPlan.updateMany({ where: { authorId: fromId }, data: { authorId: toId } });
  // 決済の支払先 → クリエイターの対応表（§16）。unique は (platformId, payeeExternalId) で
  // creatorId を含まないので、付け替えで衝突しない
  await db.collectedPayeeCreator.updateMany({
    where: { creatorId: fromId },
    data: { creatorId: toId }
  });
  // プロフィールの受け皿の反映先（§20）。反映済みの URL・画像の印は反映先と組なので、組ごと to へ移す
  // （移さないと SetNull で印が無効になり、人が消したリンク・画像が次の投函で戻る）
  await db.collectedCreatorProfile.updateMany({
    where: { reflectedCreatorId: fromId },
    data: { reflectedCreatorId: toId }
  });

  await db.$executeRaw`
    UPDATE OR IGNORE user_favorite_creators SET creator_id = ${toId} WHERE creator_id = ${fromId}`;
  await db.$executeRaw`DELETE FROM user_favorite_creators WHERE creator_id = ${fromId}`;

  await moveSeparatePairs(db, fromId, toId);
  await moveLinks(db, fromId, toId);
}

/**
 * 「別の人」と決めた組を to へ移す。行は (小さい id, 大きい id) なので、相手ごとに並べ直して入れる。
 * from と to の組は、統合で同じ人と決めたので捨てる
 */
async function moveSeparatePairs(db: EntityMergeDb, fromId: number, toId: number): Promise<void> {
  await db.$executeRaw`
    INSERT OR IGNORE INTO separate_creator_pairs (low_id, high_id, created_at)
    SELECT min(other_id, ${toId}), max(other_id, ${toId}), created_at
    FROM (
      SELECT CASE WHEN low_id = ${fromId} THEN high_id ELSE low_id END AS other_id, created_at
      FROM separate_creator_pairs WHERE low_id = ${fromId} OR high_id = ${fromId}
    )
    WHERE other_id <> ${toId}`;
  await db.$executeRaw`
    DELETE FROM separate_creator_pairs WHERE low_id = ${fromId} OR high_id = ${fromId}`;
}

async function moveAliases(db: EntityMergeDb, fromId: number, toId: number): Promise<void> {
  // CreatorAlias.name は creatorId との複合 PK（TagAlias と同じ鍵。全体で一意ではない）。
  // INSERT OR IGNORE ... SELECT ではなく UPDATE OR IGNORE → 残り DELETE で統一する
  await db.$executeRaw`
    UPDATE OR IGNORE creator_aliases SET creator_id = ${toId} WHERE creator_id = ${fromId}`;
  await db.$executeRaw`DELETE FROM creator_aliases WHERE creator_id = ${fromId}`;
}

async function adoptIcon(db: EntityMergeDb, fromId: number, toId: number): Promise<void> {
  const select = { iconPath: true, coverPath: true, adult: true } as const;
  const [from, to] = await Promise.all([
    db.creator.findUnique({ where: { id: fromId }, select }),
    db.creator.findUnique({ where: { id: toId }, select })
  ]);
  // カバーもアイコンと同じ規則（to に無ければ from を文字列のまま引き継ぐ）。3 つは独立に決める。
  // 成人向けは false も「なし」という判断なので、未設定（null）のときだけ引き継ぐ
  const data: { iconPath?: string; coverPath?: string; adult?: boolean } = {};
  if (to?.iconPath == null && from?.iconPath != null) data.iconPath = from.iconPath;
  if (to?.coverPath == null && from?.coverPath != null) data.coverPath = from.coverPath;
  if (to?.adult == null && from?.adult != null) data.adult = from.adult;
  if (Object.keys(data).length > 0) {
    await db.creator.update({ where: { id: toId }, data });
  }
}

async function deleteFrom(db: EntityMergeDb, fromId: number): Promise<void> {
  await db.creator.delete({ where: { id: fromId } });
}

async function rename(db: EntityMergeDb, toId: number, finalName: string): Promise<void> {
  await db.creator.update({ where: { id: toId }, data: { name: finalName } });
}

async function addAliases(
  db: EntityMergeDb,
  toId: number,
  finalName: string,
  names: string[]
): Promise<void> {
  // Creator は他人の本名・別名と同じ文字列を持てるため、from の別名を移した後や rename の後に
  // 「自分の名前と同じ別名」が実際に残りうる（series/publisher と違い防御ではなく実際に起こる）
  await db.$executeRaw`
    DELETE FROM creator_aliases WHERE creator_id = ${toId} AND name = ${finalName}`;
  for (const name of names) {
    await db.$executeRaw`
      INSERT OR IGNORE INTO creator_aliases (name, name_key, creator_id)
      VALUES (${name}, ${toMatchKey(name)}, ${toId})`;
  }
}

export const creatorMergeOps: EntityMergeKindOps = {
  load,
  findConflicts,
  count,
  moveRefs,
  moveAliases,
  adoptIcon,
  delete: deleteFrom,
  rename,
  addAliases,
  // schema.prisma で Creator へ @relation(fields:...) を張っているモデル一覧（relationCoverage.test.ts）
  handledRelations: [
    'CollectedCreatorProfile',
    'CollectedPayeeCreator',
    'ContentCreatorAssignment',
    'ContentPurchase',
    'ContentSocialMedia',
    'ContentSubscription',
    'CreatorAlias',
    'CreatorLink',
    'SeparateCreatorPair',
    'SubscriptionPlan',
    'UserFavoriteCreator'
  ]
};
