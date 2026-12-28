import type { PrismaClient, Prisma } from './prismaClient';
import { resolveCreator } from './entityResolver';
import { resolveUniqueTagIds, type TagInput } from './tagResolver';

type CreatorInput = { id?: number | null; name?: string; roleId?: string };

// 採録の一括反映（applyContentUpdate 経由）がトランザクションクライアントで呼ぶため、
// 両方を受けられるようにする（entityResolver.ts / tagResolver.ts と同じ Db 型）
type Db = PrismaClient | Prisma.TransactionClient;

export async function syncCreators(
  contentId: number,
  creators: CreatorInput[],
  db: Db
): Promise<void> {
  await db.contentCreatorAssignment.deleteMany({ where: { contentId } });

  for (const creator of creators) {
    if (!creator.roleId) continue;
    const creatorId = await resolveCreator(creator, db);
    if (!creatorId) continue;

    const creatorType =
      (await db.creatorType.findFirst({ where: { id: creator.roleId } })) ??
      (await db.creatorType.findFirst({ where: { id: 'other' } })) ??
      (await db.creatorType.findFirst());

    if (creatorType) {
      await db.contentCreatorAssignment.create({
        data: { contentId, creatorId, creatorTypeId: creatorType.id }
      });
    }
  }
}

/**
 * 購入の作者・サブスク / SNS の主著者を、著者（author）ロールのクレジットへ足す。既にいれば何もしない。
 * 作成時と、編集の保存でクレジットや作者を書いた後に呼ぶ（applyContentUpdate）
 */
export async function addAuthorAssignmentIfMissing(
  contentId: number,
  authorId: number,
  db: Db
): Promise<void> {
  const existing = await db.contentCreatorAssignment.findFirst({
    where: { contentId, creatorId: authorId, creatorTypeId: 'author' }
  });
  if (!existing) {
    await db.contentCreatorAssignment.create({
      data: { contentId, creatorId: authorId, creatorTypeId: 'author' }
    });
  }
}

export async function syncTags(contentId: number, tags: TagInput[], db: Db): Promise<void> {
  await db.contentTagAssignment.deleteMany({ where: { contentId } });

  // 別名は 1 入力 → N タグに解決されるため入力同士で ID が重複し得る。
  // 直前に全消ししており既存行は無いので、重複を潰せば createMany で流し込める
  const tagIds = await resolveUniqueTagIds(tags, db);
  if (tagIds.length === 0) return;
  await db.contentTagAssignment.createMany({
    data: tagIds.map((tagId) => ({ contentId, tagId }))
  });
}

/** ページ/位置単位注釈のタグを同期する（ContentAnnotation ベース）。 */
export async function syncAnnotationTags(
  annotationId: number,
  tags: TagInput[],
  db: PrismaClient
): Promise<void> {
  await db.contentAnnotationTag.deleteMany({ where: { annotationId } });

  // syncTags と同じ理由で Set 済みの ID をまとめて流し込む
  const tagIds = await resolveUniqueTagIds(tags, db);
  if (tagIds.length === 0) return;
  await db.contentAnnotationTag.createMany({
    data: tagIds.map((tagId) => ({ annotationId, tagId }))
  });
}
