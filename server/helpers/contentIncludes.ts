import { Prisma } from '../helpers/prismaClient';
import { CARD_VARIANT_SELECT } from './variantGroup';
import { maturityWhere, type AccessScope } from './contentScope';
import { assignmentVisibleWhere } from './tagScope';

/**
 * 進捗・ブックマークはユーザー単位なので include に `where: { userId }` を仕込む。
 *
 * **include の外に出して別クエリ化しないこと**。Prisma のネストした include は
 * 親行をまとめて1クエリで引くが、ルートごとに findMany を分けると N+1 になる。
 *
 * `where` は payload 型に影響しないため、型は下の定数から導出したままでよい。
 */
const LIST_INCLUDE_SHAPE = {
  platform: true,
  contentType: true,
  maturityRating: true,
  series: true,
  contentPurchase: { include: { publisher: true, author: true } },
  contentSubscription: { include: { author: true, plan: true } },
  contentSocialMedia: { include: { author: true } },
  contentCreatorAssignments: { include: { creator: true, creatorType: true } },
  contentTagAssignments: { include: { tag: { include: { primaryParent: true } } } },
  priceRecords: { where: { priceType: 'paid' }, orderBy: { acquiredAt: 'desc' }, take: 1 },
  contentFiles: true,
  contentProgress: true,
  // 一覧は常に本体行（parentContentId: null）を返すため、自身の childVariants がそのまま variantGroup の材料になる
  childVariants: { where: { deletedAt: null }, select: CARD_VARIANT_SELECT, orderBy: { id: 'asc' } }
} satisfies Prisma.ContentInclude;

const DETAIL_INCLUDE_SHAPE = {
  platform: true,
  contentType: true,
  maturityRating: true,
  series: true,
  contentPurchase: { include: { publisher: true, author: true } },
  contentSubscription: { include: { author: true, plan: true } },
  contentSocialMedia: { include: { author: true } },
  contentCreatorAssignments: { include: { creator: true, creatorType: true } },
  contentTagAssignments: {
    include: { tag: { include: { primaryParent: true, category: true } } }
  },
  contentFiles: { orderBy: { fileIndex: 'asc' } },
  contentProgress: true,
  contentBookmarks: { orderBy: { createdAt: 'desc' } },
  // collectedMetadata は CollectedMetadata.priceRecordId が @unique なので追加クエリ1本で済む。
  // 「採録由来か」を詳細 DTO で言うために要る（削除確認の文言・formatContentDetail 参照）
  priceRecords: {
    orderBy: { acquiredAt: 'desc' },
    include: {
      subscriptionPlan: true,
      collectedMetadata: { select: { id: true, title: true, externalId: true } }
    }
  },
  childVariants: {
    include: {
      contentType: true,
      maturityRating: true,
      contentCreatorAssignments: { include: { creator: true, creatorType: true } },
      contentTagAssignments: { include: { tag: { include: { primaryParent: true } } } },
      contentFiles: { orderBy: { fileIndex: 'asc' } }
    }
  },
  // platformType の判定（resolvePlatformType）に要る 1:1 行の id だけ取る
  parentContent: {
    select: {
      id: true,
      title: true,
      contentPurchase: { select: { contentId: true } },
      contentSubscription: { select: { contentId: true } },
      contentSocialMedia: { select: { contentId: true } }
    }
  },
  // 実体の貸し元。借り手は自分のファイルを持たないので、閲覧はこちらへ向ける
  fileSource: { select: { id: true, title: true } }
} satisfies Prisma.ContentInclude;

export function contentListInclude(userId: string, scope?: AccessScope) {
  const maturity = scope ? maturityWhere(scope) : undefined;
  const tagWhere = scope ? assignmentVisibleWhere(scope) : undefined;
  return {
    ...LIST_INCLUDE_SHAPE,
    // R18 タグを見られない人には付与ごと落とす（scope 未指定は内部・admin 経路）
    contentTagAssignments: {
      ...LIST_INCLUDE_SHAPE.contentTagAssignments,
      ...(tagWhere ? { where: tagWhere } : {})
    },
    contentProgress: { where: { userId } },
    // カードのバリアント切替に制限作品が出ないようにする
    childVariants: {
      where: maturity ? { deletedAt: null, AND: [maturity] } : { deletedAt: null },
      // 進捗はユーザーごとなので、本体と同じく自分のぶんだけに絞る（絞らないと他人の進捗が混ざる）
      select: { ...CARD_VARIANT_SELECT, contentProgress: { where: { userId } } },
      orderBy: { id: 'asc' as const }
    }
  } satisfies Prisma.ContentInclude;
}

/**
 * 作品詳細の include。`scope` を渡すと見えないバリアントを `childVariants` から落とす
 * （`variantGroup` と同じ制限。渡さないと題名・ファイル名が制限のある利用者にも届く）
 */
export function contentDetailInclude(userId: string, scope?: AccessScope) {
  const maturity = scope ? maturityWhere(scope) : undefined;
  const tagWhere = scope ? assignmentVisibleWhere(scope) : undefined;
  const tagsInclude = <T extends { include: object }>(shape: T) => ({
    ...shape,
    ...(tagWhere ? { where: tagWhere } : {})
  });
  return {
    ...DETAIL_INCLUDE_SHAPE,
    contentTagAssignments: tagsInclude(DETAIL_INCLUDE_SHAPE.contentTagAssignments),
    childVariants: {
      ...DETAIL_INCLUDE_SHAPE.childVariants,
      include: {
        ...DETAIL_INCLUDE_SHAPE.childVariants.include,
        contentTagAssignments: tagsInclude(
          DETAIL_INCLUDE_SHAPE.childVariants.include.contentTagAssignments
        )
      },
      ...(maturity ? { where: maturity } : {}),
      orderBy: { id: 'asc' as const }
    },
    contentProgress: { where: { userId } },
    contentBookmarks: { where: { userId }, orderBy: { createdAt: 'desc' as const } }
  } satisfies Prisma.ContentInclude;
}

export type ContentListRow = Prisma.ContentGetPayload<{ include: typeof LIST_INCLUDE_SHAPE }>;
export type ContentDetailRow = Prisma.ContentGetPayload<{
  include: typeof DETAIL_INCLUDE_SHAPE;
}>;
