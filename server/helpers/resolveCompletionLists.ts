import type { PrismaClient, Prisma } from './prismaClient';
import type { CompletionList } from './appSettings';
import { buildVariantGroup } from './variantGroup';
import { withMaturity, isContentVisible, type AccessScope } from './contentScope';

export interface CompletionListItem {
  id: number;
  title: string;
  thumbnailUrl: string | null;
  contentTypeId: string;
  volNumber: number | null;
}

export interface ResolvedCompletionList {
  id: string;
  name: string;
  relation: string;
  items: CompletionListItem[];
}

type ContentRow = {
  id: number;
  title: string;
  thumbnailPath: string | null;
  contentTypeId: string;
  volNumber: number | null;
};

const toItem = (row: ContentRow): CompletionListItem => ({
  id: row.id,
  title: row.title,
  thumbnailUrl: row.thumbnailPath ? `/api/media/${row.id}/thumbnail` : null,
  contentTypeId: row.contentTypeId,
  volNumber: row.volNumber
});

const ITEM_SELECT = {
  id: true,
  title: true,
  thumbnailPath: true,
  contentTypeId: true,
  volNumber: true
} as const;

async function resolveVariants(
  db: PrismaClient,
  content: { id: number; parentContentId: number | null },
  limit: number,
  scope: AccessScope
): Promise<CompletionListItem[]> {
  const members = await buildVariantGroup(db, content);
  return (
    members
      .filter((m) => m.id !== content.id)
      // バリアントは buildVariantGroup が where を持たないためメモリ上で除外する
      .filter((m) => isContentVisible(scope, m.maturityRatingId ?? null))
      .slice(0, limit)
      .map((m) => ({
        id: m.id,
        title: m.title,
        thumbnailUrl: m.thumbnailUrl,
        contentTypeId: m.contentTypeId,
        volNumber: null
      }))
  );
}

/** シリーズ内の並び。「次の巻」の解決（contentRelations）と同じ規則なので共有する */
export const SERIES_ORDER_BY = [
  { volNumber: { sort: 'asc', nulls: 'last' } },
  { releaseDate: { sort: 'asc', nulls: 'last' } },
  { title: 'asc' },
  { createdAt: 'asc' }
] satisfies Prisma.ContentOrderByWithRelationInput[];

/**
 * 同一シリーズの兄弟作品を巻数順で返す（シリーズ未設定なら空配列）。
 *
 * 並び順は「巻数 → 発売日 → タイトル → 作成日」で、いずれも `nulls: 'last'`。
 * 巻数未設定が 1 巻より前に出ないようにするため。
 * 読了オーバーレイの series リストと作品詳細の「同じシリーズの作品」が同じ規則で並ぶ必要があるので、
 * 規則はこの1箇所だけに置く（以前は routes/contents/detail.ts に複製されていた）。
 */
export async function resolveSeries(
  db: PrismaClient,
  content: { id: number; seriesId: number | null },
  limit: number,
  scope: AccessScope,
  /**
   * 今開いている巻も含めるか。既定は除く（読了オーバーレイの「次はこれ」は
   * 読み終えた巻を並べても意味が無い）。作品詳細のシリーズタブだけ含める側で、
   * あちらは棚として並べるので自分がシリーズのどこにいるかが要る。
   */
  opts: { includeSelf?: boolean } = {}
): Promise<CompletionListItem[]> {
  if (!content.seriesId) return [];
  const rows = await db.content.findMany({
    where: withMaturity(
      {
        seriesId: content.seriesId,
        ...(opts.includeSelf ? {} : { id: { not: content.id } }),
        deletedAt: null,
        parentContentId: null
      },
      scope
    ),
    orderBy: SERIES_ORDER_BY,
    take: limit,
    select: ITEM_SELECT
  });
  return rows.map(toItem);
}

async function resolvePublisher(
  db: PrismaClient,
  content: { id: number },
  limit: number,
  scope: AccessScope
): Promise<CompletionListItem[]> {
  const purchase = await db.contentPurchase.findUnique({
    where: { contentId: content.id },
    select: { publisherId: true }
  });
  // 作者から買った作品はサークルを持たない。null のまま引くと null 同士が全部一致する
  if (!purchase || purchase.publisherId === null) return [];
  const rows = await db.content.findMany({
    where: withMaturity(
      {
        contentPurchase: { publisherId: purchase.publisherId },
        id: { not: content.id },
        deletedAt: null,
        parentContentId: null
      },
      scope
    ),
    take: limit,
    select: ITEM_SELECT
  });
  return rows.map(toItem);
}

async function resolveCreator(
  db: PrismaClient,
  content: { id: number },
  limit: number,
  scope: AccessScope
): Promise<CompletionListItem[]> {
  const assignments = await db.contentCreatorAssignment.findMany({
    where: { contentId: content.id },
    select: { creatorId: true }
  });
  if (assignments.length === 0) return [];
  const creatorIds = assignments.map((a) => a.creatorId);
  const rows = await db.content.findMany({
    where: withMaturity(
      {
        contentCreatorAssignments: { some: { creatorId: { in: creatorIds } } },
        id: { not: content.id },
        deletedAt: null,
        parentContentId: null
      },
      scope
    ),
    take: limit,
    select: ITEM_SELECT
  });
  return rows.map(toItem);
}

type PlatformType = 'purchase' | 'subscription' | 'social_media' | 'other';

function resolvePlatformType(c: {
  contentPurchase: unknown;
  contentSubscription: unknown;
  contentSocialMedia: unknown;
}): PlatformType {
  if (c.contentPurchase) return 'purchase';
  if (c.contentSubscription) return 'subscription';
  if (c.contentSocialMedia) return 'social_media';
  return 'other';
}

export async function resolveCompletionLists(
  db: PrismaClient,
  contentId: number,
  lists: CompletionList[],
  scope: AccessScope
): Promise<ResolvedCompletionList[]> {
  const content = await db.content.findUnique({
    where: { id: contentId },
    select: {
      id: true,
      seriesId: true,
      parentContentId: true,
      contentPurchase: { select: { publisherId: true } },
      contentSubscription: { select: { authorId: true } },
      contentSocialMedia: { select: { authorId: true } }
    }
  });
  if (!content) return [];

  const platformType = resolvePlatformType(content);

  // 各リストは独立して解決できるため並列実行（出力順は lists の順序を維持）
  const resolved = await Promise.all(
    lists.map(async (list): Promise<ResolvedCompletionList | null> => {
      if (!list.enabled) return null;
      // showWhen が空でない場合、現在の作品の platformType がリストに含まれないと非表示
      if (list.showWhen.length > 0 && !list.showWhen.includes(platformType as never)) return null;

      let items: CompletionListItem[] = [];
      switch (list.relation) {
        case 'variants':
          items = await resolveVariants(db, content, list.limit, scope);
          break;
        case 'series':
          items = await resolveSeries(db, content, list.limit, scope);
          break;
        case 'publisher':
          items = await resolvePublisher(db, content, list.limit, scope);
          break;
        case 'creator':
          items = await resolveCreator(db, content, list.limit, scope);
          break;
      }

      if (list.hideIfEmpty && items.length === 0) return null;

      return { id: list.id, name: list.name, relation: list.relation, items };
    })
  );

  return resolved.filter((r): r is ResolvedCompletionList => r !== null);
}
