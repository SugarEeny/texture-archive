import type { Prisma } from './prismaClient';

type OrderBy = Prisma.ContentOrderByWithRelationInput;

/** 1 つのソート項目 → orderBy。同じ日の中を時刻で並べる releaseDate のように、複数の列に開くものは配列 */
export function buildOrderByItem(field: string, order: string): OrderBy | OrderBy[] | null {
  const o = order === 'asc' ? 'asc' : 'desc';
  switch (field) {
    case 'date':
      return { createdAt: o }; // 取得日は PriceRecord へ移行済み、createdAt で代替
    // 同じ日の中は時刻で並べる。時刻の無い作品は「その日の始まり」扱いにして、
    // 新しい順が古い順のちょうど逆になるよう nulls も向きで反転する
    case 'releaseDate':
      return [
        { releaseDate: o },
        { releasedAt: { sort: o, nulls: o === 'asc' ? 'first' : 'last' } }
      ];
    case 'price':
      return null; // PriceRecord 集計ソートは未実装
    case 'rating':
      return { score: o };
    case 'accessedAt':
      return { accessedAt: o };
    case 'title':
      return { title: o };
    // シリーズ個別ページの既定ソート。巻数未設定（null）は常に末尾へ回す
    case 'volNumber':
      return { volNumber: { sort: o, nulls: 'last' } };
    case 'createdAt':
      return { createdAt: o };
    case 'updatedAt':
      return { updatedAt: o };
    // ゴミ箱一覧（trash=true）の既定ソート軸。通常一覧では deletedAt が全件 null になるため
    // 並び順は実質 id 順に縮退する（候補として出さないのは sortConfig 側の責務）
    case 'deletedAt':
      return { deletedAt: o };
    // マイリストの追加順。Prisma は to-many リレーションのスカラ
    // （ContentListItem.createdAt）を Content.orderBy に指定できない（受け付けるのは _count のみ）
    // ため、routes/contents/listByListOrder.ts が中間テーブル起点の逆向きクエリで担当する。
    // ここで null を返すことで、list 未指定のまま listOrder が来ても既定の id:desc に落ちる
    case 'listOrder':
      return null;
    default:
      return null;
  }
}

/**
 * 「リスト追加順」ソートかを判定し、向きを返す。
 *
 * **先頭セグメントのみ有効**。逆向きクエリは中間テーブルの orderBy で並べるため、
 * `title:asc,listOrder:desc` のような第2キー以降の listOrder は合成できない。
 * その場合は通常経路（listOrder は無視されて title で並ぶ）に倒す。
 */
export function isListOrderSort(sortParam: string): { order: 'asc' | 'desc' } | null {
  const [field, order] = (sortParam.split(',')[0] ?? '').split(':');
  if (field !== 'listOrder') return null;
  return { order: order === 'asc' ? 'asc' : 'desc' };
}

export function parseSortParam(sortParam: string): OrderBy | OrderBy[] {
  const parsed = sortParam
    .split(',')
    .filter(Boolean)
    .flatMap((segment) => {
      const [field, order] = segment.split(':');
      return (field && order ? buildOrderByItem(field, order) : null) ?? [];
    });

  return parsed.length > 0 ? parsed : { id: 'desc' };
}
