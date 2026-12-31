import type { Prisma, PrismaClient } from '../prismaClient';
import { resolveCreator } from '../entityResolver';
import { resolvePurchaseOwner, type PurchaseOwner } from './purchaseOwner';
import { resolveUniqueTagIds } from '../tagResolver';
import { addAuthorAssignmentIfMissing } from '../syncAssignments';
import { HttpError } from '../HttpError';
import { mapPrismaError } from '../prismaErrorHandler';
import { addRelation } from '../contentRelations/relationWrite';
import type { RelationInput } from '../contentRelations/types';

/** トランザクションの中からも外からも呼べるようにする（entityResolver と同じ） */
type Db = PrismaClient | Prisma.TransactionClient;

interface EntityRef {
  id?: number | null;
  name?: string;
}

/** 作品の行に付ける、入手経路・クレジット・タグ */
export interface ContentDetailsInput {
  /** サークルか作者のどちらか 1 つ（排他） */
  purchase?: { publisher?: EntityRef; author?: EntityRef } | null;
  subscription?: {
    authorId?: number | null;
    authorName?: string;
    planId?: number | null;
  } | null;
  socialMedia?: { authorId?: number | null; authorName?: string } | null;
  creators?: (EntityRef & { roleId?: string })[] | null;
  tags?: EntityRef[] | null;
}

// 先読み（assertExternalIdNotTaken）と P2002 catch（createContentRow）の両方から使う。
// 同じ「作品IDが重複している」状況で、どちらを通ったかによって応答が変わってはならないので
// 文字列は 1 箇所にだけ持つ
const DUPLICATE_EXTERNAL_ID_MESSAGE = '同じプラットフォームに同じ作品IDの作品が既にあります';

/**
 * (platformId, externalId) が既存作品と衝突するなら、マスタを作る前に 409 で弾く。
 *
 * **これは正しさの根拠ではない。** check-then-act なので、同じ作品IDの POST が同時に来れば
 * すり抜ける窓がある。重複を最終的に止めるのは DB の複合 unique であり、その P2002 を 409 に
 * するのが createContentRow の catch。先読みはあくまで「よくある失敗を、シリーズ等の
 * マスタを作る前に安く弾く」ためのものなので、**先読みを足しても P2002 の catch は消せない**。
 * （resolveSeries は find-or-create で、後段が 409 で落ちても作ったシリーズは巻き戻らない。
 * 作品IDの重複はブラウザ拡張の再投函で日常的に起きるため、放置するとマスタがゴミで増える）
 *
 * - **どちらかが NULL なら引かない**: SQLite の複合 UNIQUE は NULL を互いに別物として扱うので
 *   制約がそもそも発火しない。ここで引くと、作品ID 未設定の作品同士を誤って弾いてしまう
 * - **論理削除（deletedAt）は除外しない**: 複合 unique は deletedAt を見ないのでゴミ箱の行とも
 *   衝突する。除外すると先読みを素通りして P2002 に落ち、同じ状況なのに経路が変わる
 */
export async function assertExternalIdNotTaken(
  db: Db,
  platformId: number | null,
  externalId: string | null
) {
  if (platformId == null || externalId == null) return;
  const existing = await db.content.findFirst({
    where: { platformId, externalId },
    select: { id: true }
  });
  if (existing) {
    throw new HttpError(409, DUPLICATE_EXTERNAL_ID_MESSAGE);
  }
}

/**
 * Content 行と、指定された関連付けを作る。
 *
 * (platformId, externalId) の複合 unique に当たったときの P2002 を 409 へ落とすのが目的。
 * 後続の contentPurchase / 作者・タグの紐付けまで同じ try で包むと、それらの一意制約
 * まで「作品IDが重複」というメッセージにすり替わるので、ここは Content 行と関連付けだけに閉じる。
 *
 * **トランザクションの中から呼ぶ**。関連付けも同じトランザクションに入れる
 * （検証後に相手が消えても、関連だけ欠けた作品を残さない）。
 * 関連付けの失敗は addRelation が HttpError にするので、ここの変換は通り抜ける。
 *
 * 先読みで弾き切れなかった競合を止める最後の砦でもある（assertExternalIdNotTaken 参照）。
 */
export async function createContentRow(
  tx: Prisma.TransactionClient,
  data: Prisma.ContentUncheckedCreateInput,
  relations: RelationInput[] = []
) {
  try {
    const content = await tx.content.create({ data });
    for (const input of relations) await addRelation(tx, content.id, input);
    return content;
  } catch (e) {
    mapPrismaError(e, {
      duplicate: DUPLICATE_EXTERNAL_ID_MESSAGE
    });
  }
}

/**
 * 作った作品の行に、入手経路・クレジット・タグを付ける。
 *
 * 画面からの登録（POST /contents）はトランザクションの外で呼ぶ。better-sqlite3 の接続は 1 本で、
 * 巻き戻すと**同じ間に別の要求が書いた行まで消える**ため、トランザクションは短く保つ。
 */
export async function attachContentDetails(
  db: Db,
  contentId: number,
  input: ContentDetailsInput
): Promise<void> {
  const { purchase, subscription, socialMedia, creators, tags } = input;

  let purchaseOwner: PurchaseOwner | null = null;
  if (purchase) {
    const owner = await resolvePurchaseOwner(purchase, db);
    purchaseOwner = owner;
    await db.contentPurchase.create({ data: { contentId, ...owner } });
  }

  // 主著者ID収集（creators ループ後に重複チェック付きで追加するため）
  const autoAuthorIds: number[] = [];
  // 作者から買った作品は、その作者を主著者としてクレジットする（サブスクと同じ扱い）
  if (purchaseOwner?.authorId != null) autoAuthorIds.push(purchaseOwner.authorId);

  if (subscription?.authorName || subscription?.authorId) {
    const authorId = await resolveCreator(
      { id: subscription.authorId, name: subscription.authorName },
      db
    );
    if (authorId) {
      await db.contentSubscription.create({
        data: {
          contentId,
          authorId,
          planId: subscription.planId ?? null
        }
      });
      autoAuthorIds.push(authorId);
    }
  }

  if (socialMedia) {
    const socialMediaAuthorId = await resolveCreator(
      { id: socialMedia.authorId, name: socialMedia.authorName },
      db
    );
    await db.contentSocialMedia.create({
      data: {
        contentId,
        authorId: socialMediaAuthorId!
      }
    });
    if (socialMediaAuthorId) autoAuthorIds.push(socialMediaAuthorId);
  }

  if (creators && Array.isArray(creators)) {
    for (const creator of creators) {
      const creatorId = await resolveCreator(creator, db);
      if (creatorId && creator.roleId) {
        await db.contentCreatorAssignment.create({
          data: { contentId, creatorId, creatorTypeId: creator.roleId }
        });
      }
    }
  }

  // creators ループ後に主著者を追加（手動追加済みの場合は重複しない）
  for (const authorId of autoAuthorIds) {
    await addAuthorAssignmentIfMissing(contentId, authorId, db);
  }

  if (tags && Array.isArray(tags)) {
    // 別名は 1 入力 → N タグに解決されるため入力同士で ID が重複し得る。
    // 作ったばかりの content なので既存行は無く、重複を潰せば createMany で流し込める
    const tagIds = await resolveUniqueTagIds(tags, db);
    if (tagIds.length > 0) {
      await db.contentTagAssignment.createMany({
        data: tagIds.map((tagId) => ({ contentId, tagId }))
      });
    }
  }
}
