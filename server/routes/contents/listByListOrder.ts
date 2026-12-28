import type { PrismaClient, Prisma } from '../../helpers/prismaClient';
import { contentListInclude } from '../../helpers/contentIncludes';
import type { AccessScope } from '../../helpers/contentScope';

/**
 * 「リスト追加順」ソート専用の取得経路。
 *
 * Prisma は to-many リレーションのスカラ（ContentListItem.createdAt）を Content の
 * orderBy に指定できない（受け付けるのは _count のみ）。raw query に落とさず、
 * **中間テーブル側を起点にして content をネストで引く**ことで、並び替えもページングも
 * SQL に任せる。ContentListItem は @@id([listId, contentId]) なので
 * 1 content = 1 行が保証され、重複や取りこぼしは起きない。
 *
 * where には buildContentsWhere + withMaturity を適用済みのものを渡す。
 * ネストした `content: where` として効くので、絞り込み条件は通常経路と完全に同じ。
 */
export async function fetchContentsInListOrder(
  db: PrismaClient,
  params: {
    listId: number;
    where: Prisma.ContentWhereInput;
    order: 'asc' | 'desc';
    userId: string;
    scope: AccessScope;
    /** ページング。再生キューへの展開のように「先頭から上限まで」取る場合は省略して take を渡す */
    page?: number;
    pageSize?: number;
    /** page / pageSize を省略したときの取得件数 */
    take?: number;
  }
) {
  const { listId, where, order, page, pageSize, userId, scope } = params;
  const paged = page !== undefined && pageSize !== undefined;
  const skip = paged ? (page - 1) * pageSize : 0;
  const take = paged ? pageSize : (params.take ?? 0);
  const itemWhere: Prisma.ContentListItemWhereInput = { listId, content: where };

  // 件数取得と一覧取得は独立しているため並列実行する
  const [totalCount, rows] = await Promise.all([
    db.contentListItem.count({ where: itemWhere }),
    db.contentListItem.findMany({
      where: itemWhere,
      // 一括追加は createdAt が同時刻に並ぶので contentId でタイブレークする
      // （これが無いとページ境界で取りこぼし・重複が起きる）
      orderBy: [{ createdAt: order }, { contentId: order }],
      include: { content: { include: contentListInclude(userId, scope) } },
      skip,
      take
    })
  ]);

  return { totalCount, contents: rows.map((r) => r.content) };
}
